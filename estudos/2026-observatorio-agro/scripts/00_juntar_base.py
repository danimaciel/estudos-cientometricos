"""Junta os anos recém-coletados da OpenAlex à base de trabalho (atualização mensal do Atlas).

Recebe a pasta gerada por comum/openalex/base_trabalho.py com os anos recoletados e copia os arquivos de cada ano
para a base de trabalho, atualizando resumo_base_trabalho.json. Antes, confere cada ano: a coleta tem de bater com
o manifesto e um ano que já existia não pode encolher mais de 10% (sinal de coleta cortada ou mudança de recorte na
OpenAlex); nesses casos para com erro e não mexe na base. Uso, da raiz do repositório:

    python -I estudos/2026-observatorio-agro/scripts/00_juntar_base.py <pasta nova> <pasta da base>
"""
import json
import shutil
import sys
from pathlib import Path

nova, base = Path(sys.argv[1]), Path(sys.argv[2])
r_nova = json.loads((nova / "resumo_base_trabalho.json").read_text(encoding="utf-8"))
arq_base = base / "resumo_base_trabalho.json"
r_base = json.loads(arq_base.read_text(encoding="utf-8")) if arq_base.exists() else {"anos": {}}

erros = []
for ano, r in sorted(r_nova["anos"].items()):
    antes = r_base["anos"].get(ano, {}).get("artigos")
    if not r.get("confere"):
        erros.append(f"{ano}: coleta não bate com o manifesto")
    elif antes and r["artigos"] < 0.9 * antes:
        erros.append(f"{ano}: {r['artigos']} artigos, eram {antes} (encolheu mais de 10%)")
    print(f"{ano}: {antes if antes is not None else '-'} -> {r['artigos']} artigos")
if erros:
    sys.exit("Base não atualizada:\n  " + "\n  ".join(erros))

for ano in r_nova["anos"]:
    for prefixo in ("artigos", "artigo_instituicao", "artigo_autor"):
        if prefixo == "artigo_autor" and not (nova / f"{prefixo}_{ano}.csv.gz").exists():
            continue
        shutil.copy2(nova / f"{prefixo}_{ano}.csv.gz", base / f"{prefixo}_{ano}.csv.gz")
r_base["filtro"] = r_nova.get("filtro", r_base.get("filtro"))
r_base["anos"] = dict(sorted({**r_base["anos"], **r_nova["anos"]}.items()))
arq_base.write_text(json.dumps(r_base, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"base atualizada: {len(r_nova['anos'])} anos")
