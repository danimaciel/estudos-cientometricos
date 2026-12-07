"""Base enxuta do Brasil para o site do Atlas da Ciência Agrícola.

Lê a base de trabalho e os derivados do estudo 2026-producao-cientifica-agro e grava, em
dados/site/brasil/, um Parquet de artigos (só article e review, sem resumo) e um de artigo x instituição.
Produtos contam como foco só no título (mesma regra do estudo). Uso, da raiz do repositório:

    python -I estudos/2026-observatorio-agro/scripts/01_base_site_brasil.py
"""
import json
from pathlib import Path

import duckdb

RAIZ = Path(__file__).resolve().parents[3]
ESTUDO = RAIZ / "estudos/2026-producao-cientifica-agro/dados"
PRODUTOS = RAIZ / "comum/produtos"
TERRIT = RAIZ / "comum/territorio"
SAIDA = RAIZ / "estudos/2026-observatorio-agro/dados/site/brasil"
SAIDA.mkdir(parents=True, exist_ok=True)

c = duckdb.connect()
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
select ai.id, ai.ano, ai.instituicao_id, ai.ror, ai.instituicao, ai.tipo_instituicao, ib.cidade, ib.uf
from read_csv('{ESTUDO}/base/artigo_instituicao_*.csv.gz', union_by_name = true) ai
left join read_csv('{TERRIT}/instituicoes_br.csv') ib using (instituicao_id)
where ai.pais = 'BR' and ai.id in (select id from artigos)
order by ai.ano, ai.id;
""")

c.execute(f"copy site to '{SAIDA}/artigos.parquet' (format parquet, compression zstd, row_group_size 20000)")
c.execute(f"copy inst to '{SAIDA}/artigo_instituicao.parquet' (format parquet, compression zstd)")

resumo = {
    "artigos": c.execute("select count(*) from site").fetchone()[0],
    "com_produto_no_titulo": c.execute("select count(*) from site where produtos is not null").fetchone()[0],
    "com_uf_origem": c.execute("select count(*) from site where uf_origem is not null").fetchone()[0],
    "com_uf_aplicacao": c.execute("select count(*) from site where uf_aplicacao is not null").fetchone()[0],
    "pares_artigo_instituicao_br": c.execute("select count(*) from inst").fetchone()[0],
    "mb_artigos": round((SAIDA / "artigos.parquet").stat().st_size / 1e6, 1),
    "mb_artigo_instituicao": round((SAIDA / "artigo_instituicao.parquet").stat().st_size / 1e6, 1),
}
(SAIDA / "resumo.json").write_text(json.dumps(resumo, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(resumo, ensure_ascii=False, indent=2))
