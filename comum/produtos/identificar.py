"""Identifica produtos agrícolas em artigos da OpenAlex (título, resumo e palavras-chave) com o dicionário produtos.csv.

Multirrótulo: um artigo pode citar vários produtos. Para cada par artigo x produto grava se o produto aparece no
título (sinal forte, "foco") ou só nas palavras-chave e no resumo, e quantas menções há.
As palavras-chave da OpenAlex são geradas automaticamente e trazem termos de passagem (por exemplo "mango" num
artigo sobre mamão): por isso não contam como foco.

Uso:
  python -I comum/produtos/identificar.py --base <pasta com artigos_<ano>.csv.gz> --saida <arquivo .csv.gz>
"""
import argparse, csv, glob, gzip, os, re, sys
from multiprocessing import Pool

csv.field_size_limit(10**8)


def carregar_dicionario(caminho):
    with open(caminho, encoding="utf-8") as f:
        return [(r["produto"], re.compile(r["regex"], re.IGNORECASE)) for r in csv.DictReader(f)]


def processar_ano(args):
    arq, dic_path, tmp = args
    dic = carregar_dicionario(dic_path)
    n_art = n_com = 0
    linhas = []
    with gzip.open(arq, "rt", encoding="utf-8", newline="") as fe:
        for r in csv.DictReader(fe):
            n_art += 1
            tit, res, kw = r["titulo"], r["resumo"], r["palavras_chave"].replace("|", " ; ")
            achou = False
            for prod, rx in dic:
                mt, mr, mk = len(rx.findall(tit)), len(rx.findall(res)), len(rx.findall(kw))
                if mt or mr or mk:
                    achou = True
                    linhas.append([r["id"], r["ano"], prod, int(mt > 0), int(mk > 0), mt, mr, int(mt > 0)])
            n_com += achou
    return arq, n_art, n_com, linhas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True); ap.add_argument("--saida", required=True)
    ap.add_argument("--dicionario", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "produtos.csv"))
    ap.add_argument("--processos", type=int, default=os.cpu_count() or 1)
    a = ap.parse_args()
    arqs = sorted(glob.glob(os.path.join(a.base, "artigos_*.csv.gz")))
    with Pool(a.processos) as pool:
        res = pool.map(processar_ano, [(f, a.dicionario, None) for f in arqs])
    n_art = sum(r[1] for r in res); n_com = sum(r[2] for r in res); n_lin = sum(len(r[3]) for r in res)
    tmp = a.saida + ".tmp"
    with gzip.open(tmp, "wt", encoding="utf-8", newline="") as fs:
        w = csv.writer(fs)
        w.writerow(["id", "ano", "produto", "no_titulo", "nas_palavras_chave", "mencoes_titulo", "mencoes_resumo", "foco"])
        for r in res: w.writerows(r[3])
    os.replace(tmp, a.saida)
    print(f"artigos lidos: {n_art} | com algum produto: {n_com} ({100*n_com/max(n_art,1):.1f}%) | pares artigo x produto: {n_lin}")


if __name__ == "__main__":
    main()
