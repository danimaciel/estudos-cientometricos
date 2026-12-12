"""Produção do IBGE por produto do dicionário, território e ano (rodar da raiz do repositório).

Lê dados/ibge/sidra_*.csv.gz (06_coleta_ibge.py) e config/ibge_produtos.csv, que diz quais categorias de cada
tabela formam cada produto (expressão sobre o nome que a API devolve, sem o número de item da PEVS).

Medida principal: valor da produção, em mil reais correntes. Os rebanhos (bovinos, suínos, frango, ovinos,
caprinos) não têm valor no IBGE; para eles vai o efetivo em cabeças (PPM 3939), e a coluna de valor fica vazia.

Regras de soma: categoria em sigilo (X) deixa o total vazio e marcado como sigilo; categoria sem dado ('..',
'...') não entra (por exemplo, açaí cultivado antes de a PAM o pesquisar); '-' é zero.
Brasil e Grandes Regiões vêm direto do SIDRA, nunca somados de UFs.

Saídas:
  dados/ibge/producao_produto_territorio_ano.csv.gz   produto x nível x território x ano
  dados/ibge/categorias_por_produto.csv               categorias que formaram cada produto, por tabela e ano
"""
import glob, re, warnings
import pandas as pd

warnings.filterwarnings("ignore", message="This pattern is interpreted")
pd.set_option("future.no_silent_downcasting", True)

EST = "estudos/2026-producao-cientifica-agro"
D = f"{EST}/dados/ibge"

VAR_VALOR = {215, 145, 143}
VAR_QUANT = {214, 106, 4146, 144, 142}
VAR_AREA = {216}
VAR_EFETIVO = {105}

sidra = pd.concat([pd.read_csv(f, dtype={"cod_territorio": str, "categoria_cod": str, "valor_bruto": str})
                   for f in sorted(glob.glob(f"{D}/sidra_*.csv.gz"))], ignore_index=True)
sidra["sigilo"] = sidra.sigilo.astype(bool)
sidra["nome"] = sidra.categoria.str.replace(r"^[\d.]+ - ", "", regex=True).str.strip()

cfg = pd.read_csv(f"{EST}/config/ibge_produtos.csv", dtype={"tabela": int})

partes, cats = [], []
for c in cfg.itertuples():
    t = sidra[sidra.tabela == c.tabela]
    sel = t[t.nome.str.contains(c.regex_categoria, regex=True, flags=re.IGNORECASE)].copy()
    if sel.empty:
        raise SystemExit(f"nenhuma categoria casou: {c.produto} na tabela {c.tabela} ({c.regex_categoria})")
    for ano, g in sel.groupby("ano"):
        cats.append({"produto": c.produto, "tabela": c.tabela, "ano": ano,
                     "categorias": " | ".join(sorted(g.categoria.unique()))})
    sel["produto"] = c.produto
    partes.append(sel)
sel = pd.concat(partes, ignore_index=True)
cats = pd.DataFrame(cats)


def medida(v):
    if v in VAR_VALOR:
        return "valor_mil_reais"
    if v in VAR_QUANT:
        return "quantidade"
    if v in VAR_AREA:
        return "area_colhida_ha"
    if v in VAR_EFETIVO:
        return "efetivo_cabecas"
    return None


sel["medida"] = sel.variavel_cod.map(medida)
sel = sel[sel.medida.notna()]

chave = ["produto", "nivel", "cod_territorio", "territorio", "ano", "medida"]


def somar(g):
    sigilo = g.sigilo.any()
    com_dado = g[g.valor.notna() | g.sigilo]
    unidades = g.loc[g.valor.notna(), "unidade"].unique()
    return pd.Series({
        "valor": None if sigilo or com_dado.empty else g.valor.sum(min_count=1),
        "sigilo": sigilo,
        "n_categorias": len(com_dado),
        "unidade": unidades[0] if len(unidades) == 1 else ("várias" if len(unidades) > 1 else ""),
        "fontes": " + ".join(sorted({f"{t}" for t in g.tabela.unique()})),
    })


ag = sel.groupby(chave).apply(somar, include_groups=False).reset_index()
# quantidade só vale quando todas as parcelas têm a mesma unidade
ag.loc[(ag.medida == "quantidade") & (ag.unidade == "várias"), "valor"] = None

larga = ag.pivot_table(index=chave[:-1], columns="medida", values="valor", aggfunc="first", dropna=False)
sig = ag.pivot_table(index=chave[:-1], columns="medida", values="sigilo", aggfunc="first", dropna=False)
uni = ag[ag.medida == "quantidade"].set_index(chave[:-1]).unidade.rename("unidade_quantidade")
fontes = ag.groupby(chave[:-1]).fontes.first()
out = larga.join(sig.add_prefix("sigilo_")).join(uni).join(fontes).reset_index()

colunas = ["produto", "nivel", "cod_territorio", "territorio", "ano", "valor_mil_reais", "sigilo_valor_mil_reais",
           "efetivo_cabecas", "sigilo_efetivo_cabecas", "quantidade", "unidade_quantidade", "sigilo_quantidade",
           "area_colhida_ha", "sigilo_area_colhida_ha", "fontes"]
for col in colunas:
    if col not in out:
        out[col] = None
out = out[colunas]
out = out[~(out.valor_mil_reais.isna() & out.efetivo_cabecas.isna() & out.quantidade.isna()
            & out.area_colhida_ha.isna() & ~out.sigilo_valor_mil_reais.fillna(False).astype(bool)
            & ~out.sigilo_efetivo_cabecas.fillna(False).astype(bool))]
ordem_nivel = {"Brasil": 0, "Grande Região": 1, "UF": 2}
out = out.sort_values(["produto", "ano", "nivel", "cod_territorio"], key=lambda s: s.map(ordem_nivel) if s.name == "nivel" else s)
out.to_csv(f"{D}/producao_produto_territorio_ano.csv.gz", index=False, encoding="utf-8", compression="gzip")
cats.to_csv(f"{D}/categorias_por_produto.csv", index=False, encoding="utf-8")
print(f"{len(out)} linhas, {out.produto.nunique()} produtos, anos {out.ano.min()}-{out.ano.max()}")
