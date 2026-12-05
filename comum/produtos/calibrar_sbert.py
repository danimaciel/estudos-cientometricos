"""Escolhe o corte de similaridade do complemento SBERT e grava os pares artigo x produto aceitos.

Lê sbert_validacao.csv.gz (artigos-foco com o nome do produto apagado, produto verdadeiro conhecido) e mede o
acerto do 1º produto por corte. O corte é o menor valor com acerto >= --precisao na validação. Também exige
margem mínima sobre o 2º produto (--margem), para não aceitar casos empatados.

A validação só tem artigos que SÃO sobre algum produto; entre os candidatos muitos não são sobre produto nenhum
(solo, economia, clima...). Por isso o acerto real é menor que o da validação: confira lendo uma amostra.

Uso:
  python -I comum/produtos/calibrar_sbert.py --derivados <pasta> [--precisao 0.9] [--margem 0.02] [--corte X]
Grava <pasta>/artigo_produto_sbert.csv.gz e imprime um resumo em JSON.
"""
import argparse, csv, gzip, json, os

import numpy as np


def ler(caminho):
    with gzip.open(caminho, "rt", encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--derivados", required=True)
    ap.add_argument("--precisao", type=float, default=0.9)
    ap.add_argument("--margem", type=float, default=0.02)
    ap.add_argument("--corte", type=float, default=None, help="fixa o corte em vez de calibrar")
    a = ap.parse_args()

    val = ler(os.path.join(a.derivados, "sbert_validacao.csv.gz"))
    s = np.array([float(r["similaridade"]) for r in val])
    mg = s - np.array([float(r["similaridade_2"]) for r in val])
    ok = np.array([r["produto"] == r["produto_verdadeiro"] for r in val])

    tabela = []
    for c in np.arange(0.30, 0.91, 0.025):
        sel = (s >= c) & (mg >= a.margem)
        if sel.sum():
            tabela.append({"corte": round(float(c), 3), "acerto": round(float(ok[sel].mean()), 3),
                           "cobertura": round(float(sel.mean()), 3)})
    corte = a.corte
    if corte is None:
        boas = [t["corte"] for t in tabela if t["acerto"] >= a.precisao]
        corte = min(boas) if boas else max(t["corte"] for t in tabela)

    cand = ler(os.path.join(a.derivados, "sbert_candidatos.csv.gz"))
    aceitos = [r for r in cand if float(r["similaridade"]) >= corte
               and float(r["similaridade"]) - float(r["similaridade_2"]) >= a.margem]
    saida = os.path.join(a.derivados, "artigo_produto_sbert.csv.gz")
    with gzip.open(saida, "wt", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["id", "ano", "produto", "similaridade", "produto_no_resumo"])
        for r in aceitos:
            w.writerow([r["id"], r["ano"], r["produto"], r["similaridade"], r["produto_no_resumo"]])

    por_prod = {}
    for r in aceitos:
        por_prod[r["produto"]] = por_prod.get(r["produto"], 0) + 1
    print(json.dumps({
        "corte": corte, "margem": a.margem, "acerto_validacao_alvo": a.precisao,
        "validacao_artigos": len(val), "validacao_acerto_top1_sem_corte": round(float(ok.mean()), 3),
        "candidatos": len(cand), "aceitos": len(aceitos),
        "aceitos_com_produto_no_resumo": sum(r["produto_no_resumo"] == "1" for r in aceitos),
        "aceitos_por_produto": dict(sorted(por_prod.items(), key=lambda x: -x[1])),
        "tabela_validacao": tabela,
    }, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
