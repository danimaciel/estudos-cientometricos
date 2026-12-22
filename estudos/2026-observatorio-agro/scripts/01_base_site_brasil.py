"""Base enxuta do Brasil para o site do Atlas da Ciência Agrícola.

Lê a base de trabalho e os derivados do estudo 2026-producao-cientifica-agro e grava, em
dados/site/brasil/, um Parquet de artigos (só article e review, sem resumo) e um de artigo x instituição.
Produtos contam como foco só no título (mesma regra do estudo). Uso, da raiz do repositório:

    python -I estudos/2026-observatorio-agro/scripts/01_base_site_brasil.py
"""
import csv
import datetime as dt
import json
import re
import unicodedata
from pathlib import Path

import duckdb

RAIZ = Path(__file__).resolve().parents[3]
ESTUDO = RAIZ / "estudos/2026-producao-cientifica-agro/dados"
PRODUTOS = RAIZ / "comum/produtos"
TERRIT = RAIZ / "comum/territorio"
SAIDA = RAIZ / "estudos/2026-observatorio-agro/dados/site/brasil"
SAIDA.mkdir(parents=True, exist_ok=True)

EMBRAPA_GENERICA = "I199691007"


def sem_acento(t):
    return "".join(ch for ch in unicodedata.normalize("NFD", t) if unicodedata.category(ch) != "Mn").lower()


def unidades_embrapa(con):
    """Unidade da Embrapa quando a OpenAlex registra só "Embrapa": procura no texto bruto da afiliação o nome da
    unidade (em português, inglês ou sigla antiga) e, sem isso, a cidade-sede de uma unidade única. Cidade com
    várias unidades (Brasília, Campinas, São Carlos, Rio de Janeiro) dá só a UF. Sem pista, fica sem unidade e
    sem UF, em vez de cair na sede (DF)."""
    tab = list(csv.DictReader((TERRIT / "embrapa_unidades_uf.csv").open(encoding="utf-8")))
    regras = [(u, re.compile(u["regex_texto"])) for u in tab]
    por_cidade = {}
    for u in tab:
        por_cidade.setdefault(sem_acento(u["cidade_sede"]), []).append(u)
    cidades = [(re.compile(r"\b" + re.escape(k) + r"\b"), v) for k, v in por_cidade.items()]
    pares = con.execute(f"""select id, afiliacao_texto from read_csv('{ESTUDO}/base/artigo_instituicao_*.csv.gz',
                            union_by_name = true) where instituicao_id = '{EMBRAPA_GENERICA}'""").fetchall()
    saida = []
    for wid, texto in pares:
        t = sem_acento(texto or "")
        achado = next((u for u, rx in regras if rx.search(t)), None)
        if achado:
            saida.append((wid, "Embrapa " + achado["unidade"], achado["cidade_sede"], achado["uf"], "nome"))
            continue
        uni = next((v for rx, v in cidades if rx.search(t)), None)
        if uni and len(uni) == 1:
            saida.append((wid, "Embrapa " + uni[0]["unidade"], uni[0]["cidade_sede"], uni[0]["uf"], "cidade"))
        elif uni:
            saida.append((wid, "Embrapa", uni[0]["cidade_sede"], uni[0]["uf"], "cidade_varias_unidades"))
        else:
            saida.append((wid, "Embrapa", None, None, "sem_pista"))
    con.execute("create table emb (id varchar, instituicao varchar, cidade varchar, uf varchar, via varchar)")
    con.executemany("insert into emb values (?, ?, ?, ?, ?)", saida)


c = duckdb.connect()
unidades_embrapa(c)
c.execute(f"""
create table artigos as
select id, doi, ano, tipo, idioma, titulo, fonte, fonte_issn_l, oa_status, is_oa, citacoes, fwci,
       n_autores, n_instituicoes, paises, subfield, topico,
       paises is not null and paises <> 'BR' as internacional
from read_csv('{ESTUDO}/base/artigos_*.csv.gz', union_by_name = true)
where tipo in ('article', 'review');

create table prod as
select p.id, list(distinct p.produto order by p.produto) as produtos,
       list(distinct pc.categoria order by pc.categoria) as categorias
from read_csv('{ESTUDO}/derivados/artigo_produto.csv.gz') p
join read_csv('{PRODUTOS}/produto_categoria.csv') pc using (produto)
where p.foco = 1
group by p.id;

create table origem as
select id, list(distinct uf order by uf) as uf_origem
from read_csv('{ESTUDO}/derivados/artigo_uf_origem.csv.gz') group by id;

create table aplic as
select id, list(distinct uf order by uf) as uf_aplicacao
from read_csv('{ESTUDO}/derivados/artigo_uf_aplicacao.csv.gz') group by id;

create table regiao as
select id, list(distinct regiao order by regiao) as regiao_aplicacao
from read_csv('{ESTUDO}/derivados/artigo_regiao_aplicacao.csv.gz') group by id;

create table bioma as
select id, list(distinct bioma order by bioma) as biomas
from read_csv('{ESTUDO}/derivados/artigo_bioma.csv.gz') group by id;

create table site as
select (row_number() over (order by a.ano, a.id) - 1)::int as linha, a.*, prod.produtos, prod.categorias, origem.uf_origem, aplic.uf_aplicacao,
       regiao.regiao_aplicacao, bioma.biomas
from artigos a
left join prod using (id) left join origem using (id) left join aplic using (id)
left join regiao using (id) left join bioma using (id)
order by ano, id;

create table inst as
select ai.id, ai.ano, ai.instituicao_id, ai.ror,
       case when ai.instituicao_id = '{EMBRAPA_GENERICA}' then e.instituicao else ai.instituicao end as instituicao,
       ai.tipo_instituicao,
       case when ai.instituicao_id = '{EMBRAPA_GENERICA}' then e.cidade else ib.cidade end as cidade,
       case when ai.instituicao_id = '{EMBRAPA_GENERICA}' then e.uf else ib.uf end as uf
from read_csv('{ESTUDO}/base/artigo_instituicao_*.csv.gz', union_by_name = true) ai
left join read_csv('{TERRIT}/instituicoes_br.csv') ib using (instituicao_id)
left join (select distinct * exclude (via) from emb) e on ai.instituicao_id = '{EMBRAPA_GENERICA}' and e.id = ai.id
where ai.pais = 'BR' and ai.id in (select id from artigos)
order by ai.ano, ai.id;
""")

# artigo x autor: só autores com afiliação no Brasil; a instituição do autor usa os mesmos nomes da tabela inst
# (Embrapa genérica vira a unidade achada para o artigo, quando há uma só). Sem a base de autores, não grava.
TEM_AUTORES = any((ESTUDO / "base").glob("artigo_autor_*.csv.gz"))
if TEM_AUTORES:
    c.execute(f"""
    create table aut as
    with au as (
      select id, autor_id, autor, orcid, unnest(string_split(coalesce(instituicoes_ids, ''), '|')) as instituicao_id
      from read_csv('{ESTUDO}/base/artigo_autor_*.csv.gz', union_by_name = true, all_varchar = true, header = true, delim = ',', quote = '"', escape = '"')
      where id in (select id from artigos)
    ), nomes as (
      select id, instituicao_id, case when count(distinct instituicao) = 1 then min(instituicao) else 'Embrapa' end as instituicao
      from inst group by id, instituicao_id
    )
    select au.id, au.autor_id, any_value(au.autor) as autor, nullif(any_value(au.orcid), '') as orcid,
           list(distinct n.instituicao order by n.instituicao) as instituicoes
    from au join nomes n on n.id = au.id and n.instituicao_id = au.instituicao_id
    group by au.id, au.autor_id
    order by au.id;
    """)

c.execute(f"copy site to '{SAIDA}/artigos.parquet' (format parquet, compression zstd, row_group_size 20000)")
c.execute(f"copy inst to '{SAIDA}/artigo_instituicao.parquet' (format parquet, compression zstd)")
if TEM_AUTORES:
    # nomes à parte (autores.parquet) para o par artigo x autor ficar leve; o site só baixa os dois numa pergunta sobre autores
    c.execute(f"copy (select id, autor_id, instituicoes from aut order by id) to '{SAIDA}/artigo_autor.parquet' (format parquet, compression zstd)")
    c.execute(f"""copy (select autor_id, any_value(autor) as autor, any_value(orcid) as orcid, count(*)::int as artigos
                       from aut group by autor_id order by artigos desc, autor_id) to '{SAIDA}/autores.parquet' (format parquet, compression zstd)""")

ano_ini, ano_fim = c.execute("select min(ano)::int, max(ano)::int from site").fetchone()
hoje = dt.date.today()
resumo = {
    "ano_ini": ano_ini,
    "ano_fim": ano_fim,
    # o ano da atualização ainda recebe artigos na OpenAlex; o site o marca como parcial
    "ano_parcial": ano_fim if ano_fim >= hoje.year else None,
    "atualizado_em": hoje.isoformat(),
    "artigos": c.execute("select count(*) from site").fetchone()[0],
    "com_produto_no_titulo": c.execute("select count(*) from site where produtos is not null").fetchone()[0],
    "com_uf_origem": c.execute("select count(*) from site where uf_origem is not null").fetchone()[0],
    "com_uf_aplicacao": c.execute("select count(*) from site where uf_aplicacao is not null").fetchone()[0],
    "pares_artigo_instituicao_br": c.execute("select count(*) from inst").fetchone()[0],
    "embrapa_generica_por_via": dict(c.execute("select via, count(*) from emb group by via order by 2 desc").fetchall()),
    "mb_artigos": round((SAIDA / "artigos.parquet").stat().st_size / 1e6, 1),
    "pares_artigo_autor_br": c.execute("select count(*) from aut").fetchone()[0] if TEM_AUTORES else None,
    "autores_br": c.execute("select count(distinct autor_id) from aut").fetchone()[0] if TEM_AUTORES else None,
    "mb_artigo_autor": round((SAIDA / "artigo_autor.parquet").stat().st_size / 1e6, 1) if TEM_AUTORES else None,
    "mb_autores": round((SAIDA / "autores.parquet").stat().st_size / 1e6, 1) if TEM_AUTORES else None,
    "mb_artigo_instituicao": round((SAIDA / "artigo_instituicao.parquet").stat().st_size / 1e6, 1),
}
(SAIDA / "resumo.json").write_text(json.dumps(resumo, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(resumo, ensure_ascii=False, indent=2))
