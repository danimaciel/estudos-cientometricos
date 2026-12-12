"""Baixa a malha das UFs (API de malhas do IBGE) e grava um GeoJSON com sigla e nome de cada UF.

Uso: python comum/territorio/malha_uf.py <saida.geojson> [qualidade]
qualidade: minima (padrão), intermediaria ou maxima.
"""
import csv
import json
import sys
import time
import urllib.request
from pathlib import Path

URL = ("https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR"
       "?formato=application/vnd.geo+json&qualidade={q}&intrarregiao=UF")
UFS = Path(__file__).with_name("ufs.csv")


def baixar(qualidade):
    for tentativa in range(4):
        try:
            with urllib.request.urlopen(URL.format(q=qualidade), timeout=60) as r:
                return json.load(r)
        except Exception as e:  # rede instável: tenta de novo com espera crescente
            if tentativa == 3:
                raise
            print(f"tentativa {tentativa + 1} falhou: {e}", file=sys.stderr)
            time.sleep(5 * 2 ** tentativa)


def main():
    saida = Path(sys.argv[1])
    qualidade = sys.argv[2] if len(sys.argv) > 2 else "minima"
    ufs = {r["codigo_ibge"]: r for r in csv.DictReader(UFS.open(encoding="utf-8"))}
    geo = baixar(qualidade)
    for f in geo["features"]:
        uf = ufs[str(f["properties"]["codarea"])]
        f["properties"] = {"codigo": uf["codigo_ibge"], "sigla": uf["sigla"], "nome": uf["nome"], "regiao": uf["regiao"]}
    assert len(geo["features"]) == 27, f"esperava 27 UFs, vieram {len(geo['features'])}"
    saida.parent.mkdir(parents=True, exist_ok=True)
    saida.write_text(json.dumps(geo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{saida}: 27 UFs, {saida.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
