"""Tabelas-resumo de produto x território a partir dos derivados (rodar da raiz do repositório).

Saídas em estudos/2026-producao-cientifica-agro/resultados/:
  produtos_por_ano.csv          artigos com foco no produto (produto no título), por ano
  produto_uf_origem.csv         produto x UF de origem (contagem inteira e fracionada), artigos com foco
  produto_uf_aplicacao.csv      produto x UF de aplicação (citada no título ou resumo), artigos com foco
  resumo_produtos_territorio.json  números de cobertura usados no estado.md
"""
import json, os
import pandas as pd

EST = "estudos/2026-producao-cientifica-agro"
D = f"{EST}/dados/derivados"
R = f"{EST}/resultados"
os.makedirs(R, exist_ok=True)

prod = pd.read_csv(f"{D}/artigo_produto.csv.gz", dtype={"id": str, "ano": int})
ori = pd.read_csv(f"{D}/artigo_uf_origem.csv.gz", dtype={"id": str, "ano": int})
apl = pd.read_csv(f"{D}/artigo_uf_aplicacao.csv.gz", dtype={"id": str, "ano": int})
n_artigos = sum(json.load(open(f"{EST}/dados/base/resumo_base_trabalho.json", encoding="utf-8"))["anos"][a]["artigos"]
                for a in json.load(open(f"{EST}/dados/base/resumo_base_trabalho.json", encoding="utf-8"))["anos"])

foco = prod[prod.foco == 1][["id", "ano", "produto"]].drop_duplicates()

por_ano = foco.pivot_table(index="produto", columns="ano", values="id", aggfunc="count", fill_value=0)
por_ano["total"] = por_ano.sum(axis=1)
por_ano.sort_values("total", ascending=False).to_csv(f"{R}/produtos_por_ano.csv")

po = foco.merge(ori[["id", "uf", "fracao"]], on="id")
t_ori = po.groupby(["produto", "uf"]).agg(artigos=("id", "nunique"), artigos_fracionados=("fracao", "sum")).reset_index()
t_ori["artigos_fracionados"] = t_ori.artigos_fracionados.round(2)
t_ori.sort_values(["produto", "artigos_fracionados"], ascending=[True, False]).to_csv(f"{R}/produto_uf_origem.csv", index=False)

pa = foco.merge(apl[["id", "uf"]].drop_duplicates(), on="id")
t_apl = pa.groupby(["produto", "uf"]).agg(artigos=("id", "nunique")).reset_index()
t_apl.sort_values(["produto", "artigos"], ascending=[True, False]).to_csv(f"{R}/produto_uf_aplicacao.csv", index=False)

resumo = {
    "artigos_base": int(n_artigos),
    "artigos_com_produto_qualquer_mencao": int(prod.id.nunique()),
    "artigos_com_produto_no_titulo": int(foco.id.nunique()),
    "artigos_com_uf_origem": int(ori.id.nunique()),
    "artigos_com_uf_aplicacao": int(apl.id.nunique()),
    "artigos_foco_com_uf_aplicacao": int(pa.id.nunique()),
    "top_produtos_foco": foco.produto.value_counts().head(15).to_dict(),
}
json.dump(resumo, open(f"{R}/resumo_produtos_territorio.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(json.dumps(resumo, ensure_ascii=False, indent=1))
