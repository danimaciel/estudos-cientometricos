"""Complemento leve ao dicionário de produtos: similaridade SBERT para artigos sem produto no título.

O dicionário (identificar.py) continua sendo a base. Este script só olha os artigos que o dicionário NÃO marcou
como foco (sem produto no título) e mede, para cada um, a similaridade com cada produto. Não decide nada sozinho:
grava as notas, e o corte é escolhido depois (calibrar_sbert.py), com a validação e uma leitura de amostra.

Como cada produto é representado: média dos embeddings de até `--por_produto` artigos-foco desse produto, com os
termos do dicionário apagados do texto. Assim o protótipo capta o assunto (manejo, doenças, cultivares...) e não o
nome do produto, que é justamente o que falta nos artigos candidatos.

Validação: outros artigos-foco de um produto só, também com os termos apagados, recebem nota do mesmo jeito.
Como sabemos o produto verdadeiro, dá para medir acerto por faixa de similaridade.

Modelo padrão pequeno e multilíngue (títulos em português e inglês), texto truncado em 128 tokens: em CPU comum,
cerca de 140 mil textos levam de 15 a 30 minutos.

Uso:
  python comum/produtos/complemento_sbert.py --base <pasta artigos_<ano>.csv.gz> \
      --produtos <artigo_produto.csv.gz> --saida <pasta>
Grava em <pasta>: sbert_candidatos.csv.gz e sbert_validacao.csv.gz.
"""
import argparse, csv, glob, gzip, os, random, re, sys

import numpy as np

csv.field_size_limit(10**8)
AQUI = os.path.dirname(os.path.abspath(__file__))


def texto(r, n_resumo):
    return (r["titulo"] + ". " + r["resumo"][:n_resumo]).strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--produtos", required=True, help="artigo_produto.csv.gz do identificar.py")
    ap.add_argument("--saida", required=True)
    ap.add_argument("--dicionario", default=os.path.join(AQUI, "produtos.csv"))
    ap.add_argument("--modelo", default="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")
    ap.add_argument("--tipos", default="article,review")
    ap.add_argument("--por_produto", type=int, default=300)
    ap.add_argument("--validacao", type=int, default=60, help="artigos de validação por produto")
    ap.add_argument("--n_resumo", type=int, default=400, help="caracteres do resumo somados ao título")
    ap.add_argument("--lote", type=int, default=64)
    ap.add_argument("--semente", type=int, default=2026)
    ap.add_argument("--limite", type=int, default=0, help="só para teste: no máximo N candidatos")
    a = ap.parse_args()
    random.seed(a.semente)
    os.makedirs(a.saida, exist_ok=True)

    with open(a.dicionario, encoding="utf-8") as f:
        dic = {r["produto"]: re.compile(r["regex"], re.IGNORECASE) for r in csv.DictReader(f)}
    produtos = list(dic)

    foco, no_resumo = {}, {}
    with gzip.open(a.produtos, "rt", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if r["foco"] == "1":
                foco.setdefault(r["id"], set()).add(r["produto"])
            elif int(r["mencoes_resumo"]) > 0:
                no_resumo.setdefault(r["id"], set()).add(r["produto"])

    tipos = set(a.tipos.split(","))
    candidatos, por_prod = [], {p: [] for p in produtos}
    for arq in sorted(glob.glob(os.path.join(a.base, "artigos_*.csv.gz"))):
        with gzip.open(arq, "rt", encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                if r["tipo"] not in tipos:
                    continue
                fp = foco.get(r["id"])
                if not fp:
                    candidatos.append((r["id"], r["ano"], texto(r, a.n_resumo)))
                elif len(fp) == 1:
                    p = next(iter(fp))
                    por_prod[p].append((r["id"], dic[p].sub(" ", texto(r, a.n_resumo))))
    if a.limite:
        candidatos = random.sample(candidatos, min(a.limite, len(candidatos)))

    prot_txt, prot_lab, val = [], [], []
    for p in produtos:
        lst = por_prod[p]
        random.shuffle(lst)
        k_val = min(a.validacao, len(lst) // 3)
        val += [(i, p, t) for i, t in lst[:k_val]]
        for _, t in lst[k_val:k_val + a.por_produto]:
            prot_txt.append(t); prot_lab.append(p)
    print(f"candidatos (sem produto no título): {len(candidatos)} | textos de protótipo: {len(prot_txt)} | "
          f"validação: {len(val)}", flush=True)

    from sentence_transformers import SentenceTransformer
    m = SentenceTransformer(a.modelo, device="cpu")
    m.max_seq_length = 128
    enc = lambda xs: m.encode(xs, batch_size=a.lote, normalize_embeddings=True, show_progress_bar=True,
                              convert_to_numpy=True)

    E = enc(prot_txt)
    lab = np.array(prot_lab)
    C = np.stack([E[lab == p].mean(0) for p in produtos])
    C /= np.linalg.norm(C, axis=1, keepdims=True)

    def notas(textos):
        S = enc(textos) @ C.T
        o = np.argsort(-S, axis=1)[:, :2]
        return o, S[np.arange(len(S))[:, None], o]

    o, s = notas([t for _, _, t in val])
    with gzip.open(os.path.join(a.saida, "sbert_validacao.csv.gz"), "wt", encoding="utf-8", newline="") as f:
        w = csv.writer(f); w.writerow(["id", "produto_verdadeiro", "produto", "similaridade", "produto_2", "similaridade_2"])
        for (i, p, _), oo, ss in zip(val, o, s):
            w.writerow([i, p, produtos[oo[0]], f"{ss[0]:.4f}", produtos[oo[1]], f"{ss[1]:.4f}"])

    o, s = notas([t for _, _, t in candidatos])
    tmp = os.path.join(a.saida, "sbert_candidatos.csv.gz.tmp")
    with gzip.open(tmp, "wt", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["id", "ano", "produto", "similaridade", "produto_2", "similaridade_2", "produto_no_resumo"])
        for (i, ano, _), oo, ss in zip(candidatos, o, s):
            p = produtos[oo[0]]
            w.writerow([i, ano, p, f"{ss[0]:.4f}", produtos[oo[1]], f"{ss[1]:.4f}", int(p in no_resumo.get(i, ()))])
    os.replace(tmp, os.path.join(a.saida, "sbert_candidatos.csv.gz"))
    print("ok", flush=True)


if __name__ == "__main__":
    main()
