"""Conferência da produção por produto contra os arquivos do SIDRA (rodar da raiz do repositório).

Refaz, de forma independente, o valor da produção (ou o efetivo, nos rebanhos) de cada produto, território e ano
a partir de dados/ibge/sidra_*.csv.gz e compara com producao_produto_territorio_ano.csv.gz. Também confere:
  - que cada produto tem os 12 anos para Brasil e as 27 UFs;
  - que todo valor vazio vem de sigilo ou de categoria sem dado na origem;
  - que a soma das UFs bate com o Brasil (tolerância de 0,1%, por arredondamento) quando não há sigilo.
Termina com erro se algo não bater. Grava o resumo em dados/ibge/conferencia.json.
"""
import glob, json, re, sys
import pandas as pd

EST = "estudos/2026-producao-cientifica-agro"
D = f"{EST}/dados/ibge"
erros = []

raw = pd.concat([pd.read_csv(f, dtype={"cod_territorio": str, "valor_bruto": str})
                 for f in glob.glob(f"{D}/sidra_*.csv.gz")], ignore_index=True)
raw["nome"] = raw.categoria.str.replace(r"^[\d.]+ - ", "", regex=True).str.strip()
out = pd.read_csv(f"{D}/producao_produto_territorio_ano.csv.gz", dtype={"cod_territorio": str})
cfg = pd.read_csv(f"{EST}/config/ibge_produtos.csv")

conferidos, ausencias = 0, {}  # ausencias: UF que a própria tabela do IBGE não publica (ex.: Acre na PEVS 291)
for produto, linhas in cfg.groupby("produto"):
    efetivo = (linhas.medida == "efetivo").all()
    var = {105} if efetivo else {215, 145, 143}
    col = "efetivo_cabecas" if efetivo else "valor_mil_reais"
    sel = pd.concat([raw[(raw.tabela == l.tabela) & raw.variavel_cod.isin(var)
                         & raw.nome.str.contains(l.regex_categoria, regex=True, flags=re.IGNORECASE)]
                     for l in linhas.itertuples()])
    esperado = {}
    for (nivel, cod, ano), g in sel.groupby(["nivel", "cod_territorio", "ano"]):
        brutos = g.valor_bruto.astype(str).str.strip()
        if (brutos == "X").any():
            esperado[(nivel, cod, ano)] = ("sigilo", None)
            continue
        nums = pd.to_numeric(brutos.replace("-", "0"), errors="coerce")
        esperado[(nivel, cod, ano)] = ("ok", nums.sum()) if nums.notna().any() else ("sem dado", None)

    o = out[out.produto == produto].set_index(["nivel", "cod_territorio", "ano"])[col]
    for k, (estado, v) in esperado.items():
        if estado == "sem dado":
            if k in o.index and pd.notna(o[k]):
                erros.append(f"{produto} {k}: origem sem dado, saída {o[k]}")
            continue
        if k not in o.index:
            erros.append(f"{produto} {k}: falta na saída")
            continue
        got = o[k]
        if estado == "sigilo":
            if pd.notna(got):
                erros.append(f"{produto} {k}: sigilo na origem, saída {got}")
        elif pd.isna(got) or abs(got - v) > 1e-6 * max(1, abs(v)):
            erros.append(f"{produto} {k}: esperado {v}, saída {got}")
        conferidos += 1

    for ano in range(2014, 2026):
        ufs = {c for (n, c, a) in esperado if n == "UF" and a == ano}
        if ("Brasil", "1", ano) not in esperado or len(ufs) < 26:
            erros.append(f"{produto} {ano}: Brasil ausente ou {len(ufs)} UFs")
        elif len(ufs) == 26:
            faltam = sorted(set(raw.loc[raw.nivel == "UF", "territorio"])
                            - set(raw.loc[(raw.nivel == "UF") & raw.cod_territorio.isin(ufs), "territorio"]))
            ausencias.setdefault(f"{produto}: {', '.join(faltam)}", []).append(ano)

    uf = out[(out.produto == produto) & (out.nivel == "UF")]
    br = out[(out.produto == produto) & (out.nivel == "Brasil")].set_index("ano")[col]
    for ano, g in uf.groupby("ano"):
        if g[f"sigilo_{col}"].fillna(False).astype(bool).any() or pd.isna(br.get(ano)):
            continue
        s, b = g[col].sum(), br[ano]
        if b and abs(s / b - 1) > 0.001:
            erros.append(f"{produto} {ano}: soma das UFs {s} x Brasil {b}")

resumo = {"valores_conferidos": conferidos, "produtos": int(cfg.produto.nunique()),
          "linhas_saida": len(out),
          "uf_fora_da_tabela_ibge": {k: f"{min(v)}-{max(v)}" for k, v in ausencias.items()}, "erros": len(erros), "exemplos_erro": erros[:20]}
json.dump(resumo, open(f"{D}/conferencia.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print(json.dumps(resumo, ensure_ascii=False, indent=2))
sys.exit(1 if erros else 0)
