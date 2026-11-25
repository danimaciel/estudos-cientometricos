"""Tabelas-resumo de produto x território a partir dos derivados (rodar da raiz do repositório).

Saídas em estudos/2026-producao-cientifica-agro/resultados/:
  produtos_por_ano.csv          artigos com foco no produto (produto no título), por ano
  produto_uf_origem.csv         produto x UF de origem (contagem inteira e fracionada), artigos com foco
  produto_uf_aplicacao.csv      produto x UF de aplicação, artigos com foco, em duas medidas:
                                  explicita = UF citada no título ou resumo (nome da UF, município, "Cidade, UF")
                                  inferida  = explícita; se não houver, a UF de origem (marcada como inferida)
  resumo_produtos_territorio.json  números de cobertura usados no estado.md

Recorte: só tipo article e review (decisão de 2026-11-24; dissertações, datasets, capítulos e eventos ficam fora).
"""
import glob, json, os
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

tipos = pd.concat([pd.read_csv(f, usecols=["id", "tipo"], dtype=str) for f in sorted(glob.glob(f"{EST}/dados/base/artigos_*.csv.gz"))])
validos = set(tipos[tipos.tipo.isin(["article", "review"])].id)
n_artigos_recorte = len(validos)
prod, ori, apl = (d[d.id.isin(validos)] for d in (prod, ori, apl))
foco = prod[prod.foco == 1][["id", "ano", "produto"]].drop_duplicates()

por_ano = foco.pivot_table(index="produto", columns="ano", values="id", aggfunc="count", fill_value=0)
por_ano["total"] = por_ano.sum(axis=1)
por_ano.sort_values("total", ascending=False).to_csv(f"{R}/produtos_por_ano.csv")

po = foco.merge(ori[["id", "uf", "fracao"]], on="id")
t_ori = po.groupby(["produto", "uf"]).agg(artigos=("id", "nunique"), artigos_fracionados=("fracao", "sum")).reset_index()
t_ori["artigos_fracionados"] = t_ori.artigos_fracionados.round(2)
t_ori.sort_values(["produto", "artigos_fracionados"], ascending=[True, False]).to_csv(f"{R}/produto_uf_origem.csv", index=False)

pa = foco.merge(apl[["id", "uf"]].drop_duplicates(), on="id")
sem_explicita = foco[~foco.id.isin(set(apl.id))]
pi = pd.concat([pa.assign(medida="explicita"),
                sem_explicita.merge(ori[["id", "uf"]], on="id").assign(medida="inferida_origem")])
t_apl = pd.concat([
    pa.groupby(["produto", "uf"]).id.nunique().rename("explicita"),
    pi.groupby(["produto", "uf"]).id.nunique().rename("inferida"),
], axis=1).fillna(0).astype(int).reset_index()
t_apl.sort_values(["produto", "inferida"], ascending=[True, False]).to_csv(f"{R}/produto_uf_aplicacao.csv", index=False)

resumo = {
    "artigos_base": int(n_artigos),
    "artigos_recorte_article_review": int(n_artigos_recorte),
    "artigos_com_produto_qualquer_mencao": int(prod.id.nunique()),
    "artigos_com_produto_no_titulo": int(foco.id.nunique()),
    "artigos_com_uf_origem": int(ori.id.nunique()),
    "artigos_com_uf_aplicacao": int(apl.id.nunique()),
    "artigos_foco": int(foco.id.nunique()),
    "artigos_foco_com_uf_aplicacao_explicita": int(pa.id.nunique()),
    "artigos_foco_com_uf_aplicacao_inferida": int(pi.id.nunique()),
    "top_produtos_foco": foco.produto.value_counts().head(15).to_dict(),
}
json.dump(resumo, open(f"{R}/resumo_produtos_territorio.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(json.dumps(resumo, ensure_ascii=False, indent=1))
