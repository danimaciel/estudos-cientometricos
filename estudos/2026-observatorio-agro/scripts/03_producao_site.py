"""Tabela de produção do IBGE para o site do Atlas: produto x UF x ano.

Lê a produção já tratada no estudo de produção científica (PAM 5457, PPM 74/3939/3940, PEVS 289/291) e grava
um CSV enxuto com a sigla da UF. Valor da produção em mil reais correntes; rebanhos só têm efetivo (cabeças).

Uso: python estudos/2026-observatorio-agro/scripts/03_producao_site.py <saida.csv>
"""
import csv
import gzip
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
ORIGEM = RAIZ / "estudos/2026-producao-cientifica-agro/dados/ibge/producao_produto_territorio_ano.csv.gz"
UFS = RAIZ / "comum/territorio/ufs.csv"


def numero(v):
    return "" if v in ("", None) else f"{float(v):.0f}"


def main():
    saida = Path(sys.argv[1])
    sigla = {r["codigo_ibge"]: r["sigla"] for r in csv.DictReader(UFS.open(encoding="utf-8"))}
    n = 0
    saida.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(ORIGEM, "rt", encoding="utf-8") as f, saida.open("w", newline="", encoding="utf-8") as g:
        w = csv.writer(g)
        w.writerow(["produto", "uf", "ano", "valor_mil_reais", "efetivo_cabecas"])
        for r in csv.DictReader(f):
            if r["nivel"] != "UF":
                continue
            w.writerow([r["produto"], sigla[r["cod_territorio"]], r["ano"], numero(r["valor_mil_reais"]), numero(r["efetivo_cabecas"])])
            n += 1
    print(f"{saida}: {n} linhas, {saida.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
