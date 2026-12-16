"""Pedidos de patente agrícolas com depositante no Brasil, para o site do Atlas (INPI, BADEPI).

Recorte: pedidos depositados no INPI com ao menos uma classe IPC agrícola (A01, A23K rações, A23N beneficiamento
de produtos colhidos, C05 fertilizantes) e ao menos um depositante com domicílio no Brasil. O ano é o da entrada
no INPI. Os pedidos ficam em sigilo por 18 meses e só ganham classe IPC na publicação, por isso os dois últimos
anos ainda estão incompletos.

Grava em estudos/2026-observatorio-agro/dados/site/brasil/:
- patentes.parquet: um pedido por linha, com título, áreas técnicas (pela IPC), produtos (dicionário
  comum/produtos/produtos.csv aplicado ao título), categorias e UFs dos depositantes do Brasil.
- patente_depositante.parquet: pedido x depositante do Brasil. Pessoas jurídicas agrupadas pela raiz do CNPJ
  (8 dígitos), com o nome mais usado e as instituições da OpenAlex correspondentes (para comparar artigos e
  patentes). Pessoas físicas e firmas individuais (tipo F, CPF, nome com CPF ou nome sem marca de empresa ou
  instituição) entram juntas, sem nome nem documento (LGPD).

Uso: python -I estudos/2026-observatorio-agro/scripts/05_patentes_site.py <pasta com os parquet da BADEPI>
     (a pasta sai de comum/inpi/badepi.py)
"""
import csv
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import duckdb

RAIZ = Path(__file__).resolve().parents[3]
SAIDA = RAIZ / "estudos/2026-observatorio-agro/dados/site/brasil"
PRODUTOS = RAIZ / "comum/produtos/produtos.csv"
PROD_CAT = RAIZ / "comum/produtos/produto_categoria.csv"
INSTITUICOES = RAIZ / "comum/territorio/instituicoes_br.csv"
MANUAL = RAIZ / "comum/inpi/depositante_openalex.csv"

# Áreas técnicas pela subclasse IPC (4 caracteres)
AREAS = [
    ("Máquinas e implementos", ("A01B", "A01C", "A01D", "A01F")),
    ("Defensivos e controle de pragas", ("A01N", "A01P", "A01M")),
    ("Plantas e melhoramento", ("A01H",)),
    ("Cultivo, horticultura e silvicultura", ("A01G",)),
    ("Criação animal, pesca e ordenha", ("A01K", "A01J", "A01L")),
    ("Rações", ("A23K",)),
    ("Fertilizantes e corretivos", ("C05B", "C05C", "C05D", "C05F", "C05G")),
    ("Beneficiamento de produtos colhidos", ("A23N",)),
]
AREA_DE = {s: a for a, subs in AREAS for s in subs}

UNIVERSIDADE = re.compile(r"univers|faculdade|instituto federal|centro universit|centro federal de educ|escola superior|escola de agronomia|\bunesp\b|\bunicamp\b|\busp\b", re.I)
PESQUISA = re.compile(r"embrapa|pesquisa agropecu|instituto (agronom|biolog|de pesquisa|nacional|de tecnologia de alimentos|de zootecnia|de pesca|de desenvolvimento rural)|amparo a pesquisa|cnpq|conselho nacional de desenvolvimento|fiocruz|oswaldo cruz|cnpem|energia e materiais|pesquisas tecnologicas|agencia paulista|secretaria d|epagri|epamig|pesagro|iapar|ministerio|governo do estado|estado de ", re.I)


# Marca de pessoa jurídica no nome, para depositantes sem CNPJ ou marcados como PJ com CPF.
MARCA_PJ = re.compile(r"\b(ltda|s\.?\s?a|s/a|me|epp|eireli|cia|companhia|ind|industri\w*|comerci\w*|empresa\w*|universi\w*|"
                      r"faculdade\w*|institut\w*|fundac\w*|foundation|embrapa|associa\w*|cooperativa|tecnolog\w*|technolog\w*|"
                      r"agricola\w*|agropecuari\w*|agro\w*|maquinas|implementos|metalurgica|biotecnologia|laborator\w*|centro|servic\w*|"
                      r"secretaria|ministerio|governo|estado|prefeitura|conselho|agencia|federal|estadual|nacional|grupo|"
                      r"holding|participac\w*|consultoria|engenharia|soluc\w*|sistemas|equipamentos|produtos|brasil|"
                      r"quimica|farmac\w*|nutric\w*|sementes|florest\w*|energia|trading|exporta\w*|importa\w*|projetos|"
                      r"pesquisa\w*|ciencia\w*|saude|alimentos|plasticos|correias|ferramentas|mineracao|limitada|museu|sociedade|"
                      r"clube|inova simples|construc\w*|mudas|controle|marketing|propaganda|s\.?\s?a\.?)\b", re.I)


RAIZES_MANUAIS = {r["cnpj_raiz"] for r in csv.DictReader(MANUAL.open(encoding="utf-8"))}


def pessoa_fisica(pf, doc, nome):
    """Pessoa física pelo tipo do INPI, pelo CPF (11 dígitos), por firma individual (nome só com ME, EPP ou EIRELI) ou,
    sem documento, pelo nome sem marca de pessoa jurídica."""
    if pf == "F" or (doc and len(doc) == 11):
        return True
    if doc and doc[:8] in RAIZES_MANUAIS:
        return False
    n = sem_acento(nome or "")
    if re.search(r"\d{8,}|\d{2}\.\d{3}\.\d{3}|\bcpf\b", n, re.I):
        return True  # MEI: o nome da firma traz o nome e o CPF da pessoa
    marcas = {m.lower() for m in MARCA_PJ.findall(n)}
    return marcas <= {"me", "epp", "eireli"}  # sem marca de empresa ou instituição: firma individual ou pessoa


def sem_acento(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()


def norm(s):
    s = sem_acento(s or "").lower().strip()
    s = re.sub(r"\s+-\s+[a-z]{2,10}\.?$", "", s)
    s = re.sub(r"\bfundacao\b|\b(s\.?\s?a\.?|s/a|ltda\.?|me|epp|eireli)\b", " ", s)
    s = re.sub(r"[^a-z ]", " ", s)
    return " ".join(s.split())


def tipo_pedido(p):
    if p.startswith(("PI", "PP", "10", "11", "12")):
        return "Patente de invenção"
    if p.startswith(("MU", "20", "21", "22")):
        return "Modelo de utilidade"
    return "Certificado de adição"


def tipo_depositante(pf, nome):
    if pf == "pf":
        return "Pessoa física"
    n = sem_acento(nome)
    if UNIVERSIDADE.search(n):
        return "Universidade ou instituto federal"
    if PESQUISA.search(n):
        return "Pesquisa pública e fomento"
    return "Empresa e outras"


def main():
    origem = Path(sys.argv[1])
    con = duckdb.connect()
    dep, depo, ipc = (f"'{origem / (t + '.parquet')}'" for t in ("deposito", "depositante", "ipc_campo_tec"))

    con.execute(f"""create table agro as select NO_PEDIDO pedido, list(distinct substr(CD_CLASSIF, 1, 4) order by substr(CD_CLASSIF, 1, 4)) subclasses
                    from {ipc} where regexp_matches(CD_CLASSIF, '^(A01|A23K|A23N|C05)') group by 1""")
    con.execute(f"""create table dbr as select d.NO_PEDIDO pedido, try_cast(d.NO_ORDEM as int) ordem, d.CD_TIPO_PFPJ pf, d.NO_CNPJ_CPF doc,
                    trim(d.NM_COMPLET_PFPJ) nome, d.CD_UF_PFPJ uf
                    from {depo} d join agro a on a.pedido = d.NO_PEDIDO where d.CD_PAIS_PFPJ = 'BR'""")
    pedidos = con.execute(f"""select a.pedido, try_cast(p.ANO as int) ano, trim(p.NM_TITULO_PATENTE) titulo, a.subclasses
                              from agro a join {dep} p on p.NO_PEDIDO = a.pedido
                              where a.pedido in (select pedido from dbr) order by 2, 1""").fetchall()
    deps = con.execute("select pedido, ordem, pf, doc, nome, uf from dbr order by pedido, ordem").fetchall()

    # Chave de cada pessoa jurídica: raiz do CNPJ; sem CNPJ, a raiz mais usada com o mesmo nome; senão o nome.
    raiz_por_nome = defaultdict(Counter)
    for _, _, pf, doc, nome, _ in deps:
        if not pessoa_fisica(pf, doc, nome) and doc and len(doc) == 14:
            raiz_por_nome[norm(nome)][doc[:8]] += 1

    def chave(pf, doc, nome):
        if pessoa_fisica(pf, doc, nome):
            return "pf"
        if doc and len(doc) == 14:
            return doc[:8]
        c = raiz_por_nome.get(norm(nome))
        return c.most_common(1)[0][0] if c else "nome:" + norm(nome)

    nomes = defaultdict(Counter)
    linhas_dep = []
    for ped, ordem, pf, doc, nome, uf in deps:
        k = chave(pf, doc, nome)
        if k != "pf":
            nomes[k][nome] += 1
        linhas_dep.append((ped, k, pf, nome, uf))

    # Nome de exibição e instituições da OpenAlex
    oa = list(csv.DictReader(INSTITUICOES.open(encoding="utf-8")))
    oa_por_nome = defaultdict(list)
    for r in oa:
        oa_por_nome[norm(r["instituicao"])].append(r["instituicao_id"])
    embrapa = [r["instituicao_id"] for r in oa if r["instituicao"].startswith("Embrapa")]
    manual = {r["cnpj_raiz"]: r for r in csv.DictReader(MANUAL.open(encoding="utf-8"))}
    exibir, ids_oa, como = {}, {}, Counter()
    for k, c in nomes.items():
        if k in manual:
            exibir[k] = manual[k]["nome"]
            ids = manual[k]["instituicao_ids"]
            ids_oa[k] = embrapa if ids == "EMBRAPA" else ids.split("|")
            como["manual"] += 1
            continue
        nome = c.most_common(1)[0][0]
        exibir[k] = nome
        for variante, _ in c.most_common():
            if norm(variante) in oa_por_nome:
                ids_oa[k] = oa_por_nome[norm(variante)]
                como["nome igual ao da OpenAlex"] += 1
                break

    prod = [(r["produto"], re.compile(r["regex"], re.I)) for r in csv.DictReader(PRODUTOS.open(encoding="utf-8"))]
    cat = {r["produto"]: r["categoria"] for r in csv.DictReader(PROD_CAT.open(encoding="utf-8"))}

    por_pedido = defaultdict(list)
    for ped, k, pf, nome, uf in linhas_dep:
        por_pedido[ped].append((k, pf, nome, uf))

    SAIDA.mkdir(parents=True, exist_ok=True)
    con.execute("""create table patentes (pedido varchar, ano int, tipo varchar, titulo varchar, ipc varchar[], areas varchar[],
                   produtos varchar[], categorias varchar[], ufs varchar[], tipos_depositante varchar[])""")
    con.execute("create table patente_depositante (pedido varchar, ano int, chave varchar, nome varchar, tipo varchar, uf varchar, instituicao_ids varchar[])")
    lp, ld = [], []
    for ped, ano, titulo, subs in pedidos:
        ps = sorted({p for p, rx in prod if rx.search(titulo or "")})
        cs = sorted({cat[p] for p in ps if p in cat})
        areas = sorted({AREA_DE[s] for s in subs if s in AREA_DE})
        vistos, ufs, tipos = set(), set(), set()
        for k, pf, nome, uf in por_pedido[ped]:
            t = tipo_depositante("pf" if k == "pf" else pf, exibir.get(k, nome))
            tipos.add(t)
            if uf:
                ufs.add(uf)
            if (k, uf) in vistos:
                continue
            vistos.add((k, uf))
            if k == "pf":
                ld.append((ped, ano, "pf", "Pessoas físicas e firmas individuais", t, uf, None))
            else:
                ld.append((ped, ano, k, exibir[k], t, uf, ids_oa.get(k)))
        lp.append((ped, ano, tipo_pedido(ped), titulo, list(subs), areas, ps or None, cs or None, sorted(ufs) or None, sorted(tipos)))
    con.executemany("insert into patentes values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", lp)
    con.executemany("insert into patente_depositante values (?, ?, ?, ?, ?, ?, ?)", ld)
    for t in ("patentes", "patente_depositante"):
        con.execute(f"copy (select * from {t} order by pedido) to '{SAIDA / (t + '.parquet')}' (format parquet, compression zstd)")

    resumo = {
        "fonte": json.loads((origem / "coleta.json").read_text(encoding="utf-8")) if (origem / "coleta.json").exists() else None,
        "pedidos": len(lp),
        "pedidos_2014_2025": sum(1 for p in lp if p[1] and 2014 <= p[1] <= 2025),
        "com_produto_no_titulo": sum(1 for p in lp if p[6]),
        "depositantes_pj": len(nomes),
        "depositantes_pj_com_openalex": len(ids_oa),
        "ligacao_openalex": dict(como),
        "por_ano": dict(sorted(Counter(p[1] for p in lp).items())),
    }
    (SAIDA / "patentes_resumo.json").write_text(json.dumps(resumo, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in resumo.items() if k != "fonte"}, ensure_ascii=False))


if __name__ == "__main__":
    main()
