"""Acerta o período dos artigos nos textos fixos das páginas do site montado (rodar no workflow do site).

As páginas dizem "2014 a 2025" e "2014 e 2025"; com a atualização mensal, o último ano vem da base. Também troca a
marca <!--atualizado--> pela data da última atualização da base (dados/site/brasil/resumo.json). Uso:

    python -I estudos/2026-observatorio-agro/scripts/06_periodo_site.py _site
"""
import datetime as dt
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
RESUMO = RAIZ / "estudos/2026-observatorio-agro/dados/site/brasil/resumo.json"

site = Path(sys.argv[1])
r = json.loads(RESUMO.read_text(encoding="utf-8"))
ini, fim = r.get("ano_ini", 2014), r.get("ano_fim", 2025)
marca = ""
if r.get("atualizado_em"):
    d = dt.date.fromisoformat(r["atualizado_em"])
    marca = f" Última atualização: {d.day:02d}/{d.month:02d}/{d.year}."
n = 0
for f in site.glob("*.html"):
    s = f.read_text(encoding="utf-8")
    novo = (s.replace("2014 a 2025", f"{ini} a {fim}").replace("2014 e 2025", f"{ini} e {fim}")
             .replace("<!--atualizado-->", marca))
    if novo != s:
        f.write_text(novo, encoding="utf-8")
        n += 1
print(f"período {ini} a {fim} em {n} páginas")
