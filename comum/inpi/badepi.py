"""Microdados de patentes do INPI (BADEPI) em Parquet.

Baixa o pacote de patentes da BADEPI (Base de Dados Estatísticos de Propriedade Intelectual do INPI), descompacta
as tabelas de pedidos, depositantes e classificação IPC e grava cada uma em Parquet, em UTF-8 e com o número do
pedido sem espaços. Os CSV do INPI vêm em Windows-1252, separados por ponto e vírgula.

Uso:
  python -I comum/inpi/badepi.py --saida <pasta>            # baixa o zip do INPI
  python -I comum/inpi/badepi.py --zip <badepi_ptn.zip> --saida <pasta>

Página da base: https://www.gov.br/inpi/pt-br/inpi-data/dados-e-series-temporais/badepi
"""
import argparse
import io
import json
import shutil
import tempfile
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

import duckdb

VERSAO = "v12"
URL = "https://inpidrive.inpi.gov.br/index.php/s/G33ljb4puihwzDR/download"  # badepiv12_ptn.zip, série 2000-2025
TABELAS = ["deposito", "depositante", "ipc_campo_tec"]


def baixar(destino: Path):
    print(f"baixando {URL}")
    with urllib.request.urlopen(URL, timeout=600) as r, destino.open("wb") as f:
        shutil.copyfileobj(r, f)
    print(f"{destino.stat().st_size / 1e6:.1f} MB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", required=True)
    ap.add_argument("--zip", help="zip já baixado (badepiv12_ptn.zip)")
    a = ap.parse_args()
    saida = Path(a.saida)
    saida.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp())
    zp = Path(a.zip) if a.zip else tmp / "badepi_ptn.zip"
    if not a.zip:
        baixar(zp)
    con = duckdb.connect()
    registro = {"fonte": "INPI, BADEPI " + VERSAO, "url": URL, "data_coleta": date.today().isoformat(), "tabelas": {}}
    with zipfile.ZipFile(zp) as z:
        for t in TABELAS:
            nome = next(n for n in z.namelist() if n.endswith(f"_ptn_{t}.csv"))
            csv_utf8 = tmp / f"{t}.csv"
            with z.open(nome) as fe, csv_utf8.open("w", encoding="utf-8") as fs:
                fs.write(io.TextIOWrapper(fe, encoding="cp1252", errors="replace").read())
            destino = saida / f"{t}.parquet"
            con.execute(f"""copy (select * replace (trim(NO_PEDIDO) as NO_PEDIDO)
                             from read_csv('{csv_utf8}', delim=';', header=true, quote='"', all_varchar=true))
                            to '{destino}' (format parquet, compression zstd)""")
            n = con.execute(f"select count(*) from '{destino}'").fetchall()[0][0]
            registro["tabelas"][t] = {"arquivo_origem": nome, "linhas": n}
            print(f"{destino}: {n} linhas")
    (saida / "coleta.json").write_text(json.dumps(registro, ensure_ascii=False, indent=2), encoding="utf-8")
    shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
