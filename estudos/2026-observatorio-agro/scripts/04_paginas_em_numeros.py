"""Páginas "em números" do Agrociência Brasil: uma por produto e uma por UF, cada uma com endereço próprio e imagem para redes sociais.

Gera, dentro da pasta do site montada pelo workflow:
  produto/<produto>/index.html e cartao.jpg   (ex.: produto/cafe/)
  uf/<sigla>/index.html e cartao.jpg          (ex.: uf/ba/)
  em-numeros.html                             (índice de todas as páginas)
  dados/destaques.json                        (destaque do mês da capa)

As páginas são HTML estático, sem JavaScript, para que buscadores e redes sociais leiam o conteúdo e a imagem.
Os números seguem os critérios da página de indicadores: produto só quando está no título; UF de origem pela
afiliação (contagem inteira). Rodar a cada atualização da base (o workflow do site já roda).

Uso, da raiz do repositório:  python -I estudos/2026-observatorio-agro/scripts/04_paginas_em_numeros.py _site
"""
import csv
import datetime as dt
import gzip
import json
import math
import sys
import unicodedata
from html import escape
from pathlib import Path

import duckdb
from PIL import Image, ImageDraw, ImageFilter, ImageFont

RAIZ = Path(__file__).resolve().parents[3]
BASE = RAIZ / "estudos/2026-observatorio-agro/dados/site/brasil"
PRODUCAO = RAIZ / "estudos/2026-producao-cientifica-agro/dados/ibge/producao_produto_territorio_ano.csv.gz"
UFS = RAIZ / "comum/territorio/ufs.csv"
PRODUTO_CATEGORIA = RAIZ / "comum/produtos/produto_categoria.csv"
FONTES = RAIZ / "comum/fontes"
DESTAQUES = RAIZ / "site/destaques.csv"
URL = "https://danimaciel.github.io/estudos-cientometricos/"
# Período dos artigos lido da base (a atualização mensal pode acrescentar o ano corrente, ainda parcial);
# o dos pedidos de patente, da base do INPI, que termina antes.
ANO_INI, ANO_FIM = duckdb.connect().execute(f"select min(ano)::int, max(ano)::int from read_parquet('{BASE}/artigos.parquet')").fetchone()
PAT_FIM = (duckdb.connect().execute(f"select max(ano)::int from read_parquet('{BASE}/patentes.parquet')").fetchone()[0]
           if (BASE / "patentes.parquet").exists() else ANO_FIM)

NOMES = {
    "soja": "Soja", "milho": "Milho", "cana-de-acucar": "Cana-de-açúcar", "algodao": "Algodão", "arroz": "Arroz",
    "feijao": "Feijão", "mandioca": "Mandioca", "trigo": "Trigo", "fumo": "Fumo", "sorgo": "Sorgo", "aveia": "Aveia",
    "cevada": "Cevada", "amendoim": "Amendoim", "girassol": "Girassol", "tomate": "Tomate", "batata": "Batata-inglesa",
    "batata-doce": "Batata-doce", "cebola": "Cebola", "alho": "Alho", "melancia": "Melancia", "melao": "Melão",
    "abacaxi": "Abacaxi", "cafe": "Café", "citros": "Citros", "banana": "Banana", "uva": "Uva", "cacau": "Cacau",
    "maca": "Maçã", "mamao": "Mamão", "manga": "Manga", "maracuja": "Maracujá", "coco": "Coco",
    "pimenta-do-reino": "Pimenta-do-reino", "borracha": "Borracha", "dende": "Dendê", "erva-mate": "Erva-mate",
    "guarana": "Guaraná", "caju": "Caju", "acai": "Açaí", "bovinos": "Bovinos", "leite": "Leite", "suinos": "Suínos",
    "frango": "Frango", "ovos": "Ovos", "ovinos": "Ovinos", "caprinos": "Caprinos", "mel": "Mel",
    "aquicultura": "Aquicultura", "eucalipto": "Eucalipto", "pinus": "Pinus", "castanha-do-para": "Castanha-do-pará",
    "babacu": "Babaçu",
}
# Grade de UFs: [coluna, linha], a mesma do site.
GRADE = {
    "RR": (2, 0), "AP": (4, 0), "AM": (1, 1), "PA": (3, 1), "MA": (4, 1), "CE": (5, 1), "RN": (6, 1),
    "AC": (0, 2), "RO": (1, 2), "TO": (3, 2), "PI": (4, 2), "PE": (5, 2), "PB": (6, 2),
    "MT": (2, 3), "GO": (3, 3), "BA": (4, 3), "SE": (5, 3), "AL": (6, 3),
    "MS": (2, 4), "DF": (3, 4), "MG": (4, 4), "ES": (5, 4), "SP": (3, 5), "RJ": (4, 5),
    "PR": (3, 6), "SC": (3, 7), "RS": (3, 8),
}
SEQ = ["#f1efe6", "#dcebc9", "#bfdc9a", "#93c47a", "#5fa862", "#3a8a53", "#1f6b45", "#0d3b2a"]
MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro",
         "novembro", "dezembro"]
# Preposição antes do nome da UF ("na Bahia", "no Pará", "em Minas Gerais").
PREP_UF = {"AC": "no", "AL": "em", "AP": "no", "AM": "no", "BA": "na", "CE": "no", "DF": "no", "ES": "no",
           "GO": "em", "MA": "no", "MT": "em", "MS": "em", "MG": "em", "PA": "no", "PB": "na", "PR": "no",
           "PE": "em", "PI": "no", "RJ": "no", "RN": "no", "RS": "no", "RO": "em", "RR": "em", "SC": "em",
           "SP": "em", "SE": "em", "TO": "no"}


ARTIGO = {"na": "a ", "no": "o ", "em": ""}


def sem_acento(t):
    return "".join(ch for ch in unicodedata.normalize("NFD", t) if unicodedata.category(ch) != "Mn").lower()


def nome(p):
    return NOMES.get(p, p)


def num(n):
    return f"{n:,.0f}".replace(",", ".")


def pct(x):
    return f"{x * 100:.0f}%"


def ordinal(n, fem=False):
    return f"{n}ª" if fem else f"{n}º"


# ---------------------------------------------------------------- dados

def carregar():
    c = duckdb.connect()
    c.execute(f"""
        create table a as select id, doi, ano::int ano, titulo, fonte, is_oa, internacional, citacoes::int citacoes,
               coalesce(produtos, []) produtos, coalesce(uf_origem, []) uf_origem,
               coalesce(uf_aplicacao, []) uf_aplicacao
        from read_parquet('{BASE}/artigos.parquet') where ano between {ANO_INI} and {ANO_FIM};
        create table ai as select distinct id, instituicao, uf from read_parquet('{BASE}/artigo_instituicao.parquet')
        where instituicao is not null;
    """)
    if (BASE / "artigo_autor.parquet").exists():
        c.execute(f"""
            create table aa as select id, autor_id, unnest(instituicoes) instituicao from read_parquet('{BASE}/artigo_autor.parquet');
            create table autores as select autor_id, autor from read_parquet('{BASE}/autores.parquet');
        """)
    if (BASE / "patentes.parquet").exists():
        c.execute(f"""
            create table pt as select pedido, ano, coalesce(produtos, []) produtos, coalesce(ufs, []) ufs, areas
            from read_parquet('{BASE}/patentes.parquet') where ano between {ANO_INI} and {PAT_FIM};
            create table pd as select * from read_parquet('{BASE}/patente_depositante.parquet')
            where ano between {ANO_INI} and {PAT_FIM};
        """)
    return c


def patentes(c, onde, uf=None):
    """Pedidos de patente agrícolas (INPI) num recorte da tabela pt. None se a base de patentes não existe."""
    if not c.execute("select count(*) from information_schema.tables where table_name = 'pt'").fetchone()[0]:
        return None
    n = c.execute(f"select count(*) from pt where {onde}").fetchone()[0]
    anos = dict(c.execute(f"select ano, count(*) from pt where {onde} group by 1").fetchall())
    filtro_uf = f"and d.uf = '{uf}'" if uf else ""
    deps = c.execute(f"""select d.nome, count(distinct d.pedido) n from pd d join pt using (pedido)
                         where {onde} {filtro_uf} group by 1 order by n desc, d.nome limit 8""").fetchall()
    areas = c.execute(f"""select a, count(*) n from (select unnest(areas) a from pt where {onde})
                          group by 1 order by n desc""").fetchall()
    return {"n": n, "anos": [(a, anos.get(a, 0)) for a in range(ANO_INI, PAT_FIM + 1)], "dep": deps, "areas": areas}


def bloco_patentes(pt, assunto):
    """Seção de patentes das páginas em números."""
    if pt is None:
        return ""
    if not pt["n"]:
        return f"""<section class="cartao"><h2>Patentes</h2>
  <p class="nota">Nenhum pedido de patente agrícola com depositante no Brasil cita {assunto} no título entre {ANO_INI} e {PAT_FIM} (INPI).</p></section>"""
    return f"""<section class="grade">
  <figure class="cartao"><figcaption>{num(pt['n'])} {'pedido' if pt['n'] == 1 else 'pedidos'} de patente agrícola</figcaption>
  {barras_ano(pt['anos'], f'Pedidos de patente por ano, {assunto}', 'pedidos')}
  <p class="nota">Pedidos ao INPI com depositante no Brasil e classe agrícola (IPC A01, A23K, A23N, C05), por ano de depósito.
  Os pedidos ficam 18 meses em sigilo, por isso {PAT_FIM - 1} e {PAT_FIM} ainda estão incompletos.
  Fonte: INPI, BADEPI v12 (baixada em 16/12/2026); o Agrociência Brasil não tem endosso do INPI.</p></figure>
  <figure class="cartao"><figcaption>Quem mais pede patente</figcaption>{lista_barras(pt['dep'])}
  <p class="nota">Um pedido pode ter mais de um depositante. Pessoas físicas e firmas individuais aparecem juntas, sem nome.
  Áreas: {' · '.join(f'{escape(a.lower())} ({num(n)})' for a, n in pt['areas'][:4])}.</p></figure>
</section>"""


def producao():
    """Produção do IBGE por produto e UF no ano mais recente de cada produto: valor (mil R$) ou, para rebanhos, cabeças."""
    if not PRODUCAO.exists():
        return {}, {}
    linhas = {}
    with gzip.open(PRODUCAO, "rt", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["nivel"] != "UF":
                continue
            linhas.setdefault(r["produto"], []).append(r)
    sigla = {r["codigo_ibge"]: r["sigla"] for r in csv.DictReader(UFS.open(encoding="utf-8"))}
    por_produto, por_uf = {}, {}
    for p, rs in linhas.items():
        medida = "valor_mil_reais" if any(r["valor_mil_reais"] for r in rs) else "efetivo_cabecas"
        anos = [int(r["ano"]) for r in rs if r[medida]]
        if not anos:
            continue
        ano = max(anos)
        valores = {sigla[r["cod_territorio"]]: float(r[medida]) for r in rs if int(r["ano"]) == ano and r[medida]}
        por_produto[p] = {"ano": ano, "medida": medida, "uf": valores}
        if medida == "valor_mil_reais":
            for uf, v in valores.items():
                por_uf.setdefault(uf, {})[p] = (v, ano)
    return por_produto, por_uf


def resumo(c, onde, uf_inst=None):
    """Indicadores de um recorte (cláusula where sobre a tabela a)."""
    t = c.execute(f"""select count(*), avg(is_oa::int), avg(internacional::int), sum(citacoes),
                      count(*) filter (where len(uf_aplicacao) > 0)
                      from a where {onde}""").fetchone()
    anos = dict(c.execute(f"select ano, count(*) from a where {onde} group by 1").fetchall())
    ufs = c.execute(f"""select u, count(*) n from (select unnest(uf_origem) u from a where {onde})
                        group by 1 order by n desc, u""").fetchall()
    filtro_inst = f"and ai.uf = '{uf_inst}'" if uf_inst else ""
    inst = c.execute(f"""select ai.instituicao, count(distinct a.id) n from a join ai using (id)
                         where {onde} {filtro_inst} group by 1 order by n desc, 1 limit 10""").fetchall()
    pessoas = []
    if "aa" in {t[0] for t in c.execute("show tables").fetchall()}:
        # autores com afiliação no Brasil que mais assinam o recorte; na página de UF, só com instituição da UF
        filtro_uf = (f"and (aa.id, aa.instituicao) in (select id, instituicao from ai where uf = '{uf_inst}')" if uf_inst else "")
        pessoas = c.execute(f"""select aa.autor_id, any_value(au.autor), count(distinct aa.id) n, mode(aa.instituicao)
                                from aa join a using (id) join autores au using (autor_id)
                                where {onde} {filtro_uf}
                                group by aa.autor_id order by n desc, 2 limit 10""").fetchall()
    citados = c.execute(f"""select titulo, ano, fonte, doi, id, citacoes from a where {onde}
                            order by citacoes desc nulls last, ano desc limit 5""").fetchall()
    return {
        "n": t[0], "oa": t[1] or 0, "int": t[2] or 0, "cit": t[3] or 0, "aplic": t[4],
        "anos": [(y, anos.get(y, 0)) for y in range(ANO_INI, ANO_FIM + 1)],
        "ufs": ufs, "inst": inst, "citados": citados, "pessoas": pessoas,
    }


# ---------------------------------------------------------------- HTML

CABECA = """<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{titulo} · Agrociência Brasil</title>
<meta name="description" content="{descricao}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="article">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="Agrociência Brasil">
<meta property="og:title" content="{titulo}">
<meta property="og:description" content="{descricao}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{imagem}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{titulo}">
<meta name="twitter:description" content="{descricao}">
<meta name="twitter:image" content="{imagem}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,650&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{raiz}estilo.css">
<link rel="icon" href="{raiz}favicon.svg" type="image/svg+xml">
<link rel="icon" href="{raiz}favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="{raiz}apple-touch-icon.png">
</head>
<body>
<header class="hero">
  <div class="hero-wrap">
    <div class="marca"><a class="nome" href="{raiz}"><img src="{raiz}logo-folha.svg" alt="" width="34" height="34">Agrociência Brasil</a><nav class="abas" aria-label="Páginas do site"><a href="{raiz}">Pergunte</a><a href="{raiz}indicadores.html">Indicadores e mapa</a><a href="{raiz}em-numeros.html" aria-current="page">Em números</a><a href="{raiz}financiamento.html">Financiamento</a><a href="{raiz}sobre.html">Sobre</a></nav></div>
    <p class="trilha"><a href="{raiz}em-numeros.html">Em números</a> · {trilha}</p>
    {h1}
    <p class="sub">{sub}</p>
    <p class="fonte">Dados: <a href="https://openalex.org">OpenAlex</a> (CC0), artigos e revisões do campo Agricultural and Biological Sciences com ao menos uma afiliação no Brasil, {ano_ini} a {ano_fim}. Atualizado em {atualizado}.</p>
  </div>
</header>
<div class="viz-root em-numeros">
"""

RODAPE = """
<footer>
  <p class="pessoal">Versão beta. Projeto independente, feito com dados abertos da OpenAlex e do IBGE. <a href="{raiz}sobre.html">Sobre o projeto</a></p>
</footer>
</div>
<script>
document.querySelectorAll("[data-copiar]").forEach((b) => b.addEventListener("click", () => {{
  navigator.clipboard.writeText(b.dataset.copiar).then(() => {{ b.textContent = "Link copiado"; }});
}}));
</script>
<script type="module" src="{raiz}chat.js"></script>
</body>
</html>
"""


def tiles(itens):
    return '<section class="tiles" aria-label="Resumo">' + "".join(
        f'<div class="tile"><span class="tile-num">{v}</span><span class="tile-rot">{r}</span></div>' for v, r in itens
    ) + "</section>"


def barras_ano(anos, rotulo, unidade="artigos"):
    """Colunas por ano em SVG estático."""
    L, A, m = 640, 220, {"e": 6, "d": 6, "t": 22, "b": 24}
    vmax = max([n for _, n in anos] + [1])
    larg = (L - m["e"] - m["d"]) / len(anos)
    partes = []
    for i, (ano, n) in enumerate(anos):
        h = (n / vmax) * (A - m["t"] - m["b"])
        x = m["e"] + i * larg + larg * 0.14
        y = A - m["b"] - h
        partes.append(f'<g><rect x="{x:.1f}" y="{y:.1f}" width="{larg * 0.72:.1f}" height="{h:.1f}" rx="3"/>'
                      f'<title>{ano}: {num(n)} {unidade}</title>'
                      f'<text x="{x + larg * 0.36:.1f}" y="{y - 5:.1f}" class="v">{num(n)}</text>'
                      f'<text x="{x + larg * 0.36:.1f}" y="{A - 6}" class="a">{str(ano)[2:] if i else ano}</text></g>')
    return (f'<svg class="colunas" viewBox="0 0 {L} {A}" role="img" aria-label="{escape(rotulo)}">'
            + "".join(partes) + "</svg>")


def lista_barras(itens, total=None, formato=num, link=None):
    """Lista ordenada com barra proporcional. itens: [(rótulo, valor)]."""
    if not itens:
        return '<p class="nota">Sem dados.</p>'
    vmax = max(v for _, v in itens) or 1
    li = []
    for r, v in itens:
        rot = escape(r)
        if link and link(r):
            rot = f'<a href="{link(r)}">{rot}</a>'
        extra = f' <small>{pct(v / total)}</small>' if total else ""
        li.append(f'<li><span class="rot">{rot}</span><span class="barra"><i style="width:{100 * v / vmax:.1f}%"></i></span>'
                  f'<b>{formato(v)}{extra}</b></li>')
    return '<ol class="barras">' + "".join(li) + "</ol>"


def grade_ufs(por_uf, destaque=None, raiz=""):
    vmax = max(list(por_uf.values()) + [1])
    cel = []
    for uf, (col, lin) in GRADE.items():
        n = por_uf.get(uf, 0)
        k = 0 if not n else min(7, 1 + int(math.sqrt(n / vmax) * 6.99))
        cor = "#fff" if k >= 4 else "var(--ink)"
        cls = ' class="uf-g sel"' if uf == destaque else ' class="uf-g"'
        cel.append(f'<a{cls} href="{raiz}uf/{uf.lower()}/" style="grid-column:{col + 1};grid-row:{lin + 1};'
                   f'background:{SEQ[k]};color:{cor}" title="{uf}: {num(n)}">{uf}</a>')
    return '<div class="grade-ufs" role="img" aria-label="Mapa em grade das UFs">' + "".join(cel) + "</div>"


def bloco_pessoas(pessoas, painel):
    """Quem mais publica no recorte (autores da OpenAlex com afiliação no Brasil)."""
    if not pessoas:
        return ""
    vmax = max(n for _, _, n, _ in pessoas) or 1
    li = "".join(f'<li><span class="rot"><a href="https://openalex.org/{escape(aid)}">{escape(nm)}</a>'
                 f'{f" <small>{escape(inst)}</small>" if inst else ""}</span>'
                 f'<span class="barra"><i style="width:{100 * n / vmax:.1f}%"></i></span><b>{num(n)}</b></li>'
                 for aid, nm, n, inst in pessoas)
    return (f'<figure class="cartao"><figcaption>Quem mais publica</figcaption><ol class="barras pessoas">{li}</ol>'
            f'<p class="nota">Autores com afiliação no Brasil, pelo registro da OpenAlex (a OpenAlex às vezes divide uma pessoa em dois '
            f'registros ou junta homônimos). <a href="{painel}#pesquisadores">Ver a lista completa no painel</a>.</p></figure>')


def citados(lista):
    li = []
    for titulo, ano, fonte, doi, wid, cit in lista:
        href = f"https://doi.org/{doi}" if doi else f"https://openalex.org/{wid}"
        li.append(f'<li><a href="{escape(href)}">{escape(titulo or "(sem título)")}</a>'
                  f'<span class="meta">{ano} · {escape(fonte or "")} · {num(cit or 0)} citações</span></li>')
    return '<ol class="citados">' + "".join(li) + "</ol>"


def compartilhar(url, texto, raiz_rel):
    from urllib.parse import quote
    u, t = quote(url, safe=""), quote(texto + " " + url, safe="")
    return f"""<section class="cartao compartilhe">
  <div><h2>Compartilhe</h2><p class="nota">O link já abre com a imagem ao lado nas redes sociais e no WhatsApp.</p>
  <div class="botoes">
    <button type="button" data-copiar="{escape(url)}">Copiar link</button>
    <a href="https://wa.me/?text={t}">WhatsApp</a>
    <a href="https://www.linkedin.com/sharing/share-offsite/?url={u}">LinkedIn</a>
    <a href="https://x.com/intent/post?text={quote(texto, safe='')}&amp;url={u}">X</a>
    <a href="https://bsky.app/intent/compose?text={t}">Bluesky</a>
    <a href="mailto:?subject={quote(texto, safe='')}&amp;body={u}">E-mail</a>
    <a href="{raiz_rel}cartao.jpg" download>Baixar imagem</a>
  </div></div>
  <img src="{raiz_rel}cartao.jpg" alt="" width="1200" height="630" loading="lazy">
</section>"""


def pagina_produto(p, r, rank, total_prod, categoria, irmaos, prod_ibge, ufs_nome, hoje):
    raiz = "../../"
    url = f"{URL}produto/{p}/"
    lider = r["ufs"][0][0] if r["ufs"] else None
    titulo = f"{nome(p)} em números"
    descricao = (f"{num(r['n'])} artigos com autoria brasileira sobre {nome(p).lower()} de {ANO_INI} a {ANO_FIM}"
                 + (f"; {ufs_nome[lider]} lidera" if lider else "")
                 + f". {pct(r['int'])} com coautoria estrangeira, {pct(r['oa'])} em acesso aberto.")
    cab = CABECA.format(
        titulo=titulo, descricao=escape(descricao), url=url, imagem=url + "cartao.jpg",
        alt=escape(f"{titulo}: {num(r['n'])} artigos"), raiz=raiz, trilha=escape(categoria),
        h1=f"<h1>{escape(nome(p))} <em>em números</em></h1>",
        sub=f"O que a pesquisa agropecuária com autoria brasileira publicou sobre {escape(nome(p).lower())} de {ANO_INI} a {ANO_FIM}.",
        ano_ini=ANO_INI, ano_fim=ANO_FIM, atualizado=hoje)
    corpo = [tiles([
        (num(r["n"]), "artigos com o produto no título"),
        (ordinal(rank), f"produto mais estudado, entre {total_prod}"),
        (pct(r["int"]), "com coautoria estrangeira"),
        (pct(r["oa"]), "em acesso aberto"),
    ])]
    corpo.append(f"""<section class="grade">
  <figure class="cartao"><figcaption>Artigos por ano</figcaption>{barras_ano(r['anos'], f'Artigos sobre {nome(p)} por ano')}
  <p class="nota">{ANO_FIM}: a OpenAlex ainda pode receber artigos publicados no ano.</p></figure>
  <figure class="cartao"><figcaption>Onde se pesquisa (UF das instituições)</figcaption>
  <div class="mapa-lado">{grade_ufs(dict(r['ufs']), raiz=raiz)}
  {lista_barras([(ufs_nome[u], n) for u, n in r['ufs'][:8]], total=r["n"], formato=lambda v: '')}</div>
  <p class="nota">Percentual dos artigos com ao menos uma instituição da UF. Um artigo pode contar em mais de uma UF, por isso a soma passa de 100%.</p></figure>
</section>""")
    pi = prod_ibge.get(p)
    bloco_ibge = ""
    if pi:
        tot = sum(pi["uf"].values()) or 1
        top = sorted(pi["uf"].items(), key=lambda x: -x[1])[:8]
        medida = "valor da produção" if pi["medida"] == "valor_mil_reais" else "rebanho"
        bloco_ibge = f"""<figure class="cartao"><figcaption>Onde se produz ({medida}, IBGE {pi['ano']})</figcaption>
  <div class="mapa-lado">{grade_ufs(pi['uf'], raiz=raiz)}
  {lista_barras([(ufs_nome[u], v) for u, v in top], total=tot, formato=lambda v: '')}</div>
  <p class="nota">Participação de cada UF no {medida} do Brasil. Fonte: IBGE (PAM, PPM ou PEVS).</p></figure>"""
    corpo.append(f"""<section class="grade">
  {bloco_ibge}
  <figure class="cartao"><figcaption>Instituições que mais publicam</figcaption>{lista_barras(r['inst'])}</figure>
</section>
<section class="cartao"><h2>Artigos mais citados</h2>{citados(r['citados'])}</section>""")
    if r.get("pessoas"):
        corpo.append(f'<section class="grade grade-1">{bloco_pessoas(r["pessoas"], f"{raiz}indicadores.html?produto={p}")}</section>')
    corpo.append(bloco_patentes(r.get("patentes"), f"{nome(p).lower()}"))
    corpo.append(f"""<section class="cartao seguir">
  <a class="botao-perguntar" href="{raiz}?produto={p}" data-pergunta="O que se pesquisou sobre {escape(nome(p).lower())}?">Perguntar sobre {escape(nome(p).lower())} →</a>
  <a class="link-sec" href="{raiz}indicadores.html?produto={p}">Ver no painel de indicadores</a>
  <p class="nota">Também em {escape(categoria)}: {' · '.join(f'<a href="{raiz}produto/{q}/">{escape(nome(q))}</a>' for q in irmaos) or '—'}</p>
</section>""")
    corpo.append(compartilhar(url, titulo, ""))
    return cab + "\n".join(corpo) + RODAPE.format(raiz=raiz), descricao


def pagina_uf(uf, r, total_br, prods, prod_uf, ufs_nome, hoje, rank):
    raiz = "../../"
    url = f"{URL}uf/{uf.lower()}/"
    nm = ufs_nome[uf]
    titulo = f"{nm} em números"
    lider = prods[0][0] if prods else None
    descricao = (f"{num(r['n'])} artigos de pesquisa agropecuária com instituições {PREP_UF[uf]} {nm} de {ANO_INI} a {ANO_FIM}, "
                 f"{pct(r['n'] / total_br)} do Brasil." + (f" Produto mais estudado: {nome(lider).lower()}." if lider else ""))
    cab = CABECA.format(
        titulo=titulo, descricao=escape(descricao), url=url, imagem=url + "cartao.jpg",
        alt=escape(f"{titulo}: {num(r['n'])} artigos"), raiz=raiz, trilha="Unidades da Federação",
        h1=f"<h1>{escape(nm)} <em>em números</em></h1>",
        sub=f"O que a pesquisa agropecuária com instituições {PREP_UF[uf]} {escape(nm)} publicou de {ANO_INI} a {ANO_FIM}.",
        ano_ini=ANO_INI, ano_fim=ANO_FIM, atualizado=hoje)
    corpo = [tiles([
        (num(r["n"]), "artigos com instituição da UF"),
        (pct(r["n"] / total_br), f"dos artigos do Brasil ({ordinal(rank, True)} UF)"),
        (pct(r["int"]), "com coautoria estrangeira"),
        (num(r["aplic_uf"]), f"artigos de todo o país citam {ARTIGO[PREP_UF[uf]]}{nm} como local de estudo"),
    ])]
    corpo.append(f"""<section class="grade">
  <figure class="cartao"><figcaption>Artigos por ano</figcaption>{barras_ano(r['anos'], f'Artigos com instituições {PREP_UF[uf]} {nm} por ano')}
  <p class="nota">{ANO_FIM}: a OpenAlex ainda pode receber artigos publicados no ano.</p></figure>
  <figure class="cartao"><figcaption>Com quem a UF publica (coautoria com outras UFs)</figcaption>
  <div class="mapa-lado">{grade_ufs(dict(r['parceiras']), destaque=uf, raiz=raiz)}
  {lista_barras([(ufs_nome[u], n) for u, n in r['parceiras'][:8]])}</div>
  <p class="nota">Artigos da UF que também têm instituição de outra UF.</p></figure>
</section>""")
    tops_ibge = sorted(prod_uf.items(), key=lambda x: -x[1][0])[:8]
    ano_ibge = max((a for _, (_, a) in tops_ibge), default="")
    corpo.append(f"""<section class="grade">
  <figure class="cartao"><figcaption>Produtos mais pesquisados</figcaption>
  {lista_barras([(nome(p), n) for p, n in prods[:10]], link=lambda x: None)}
  <p class="nota">Produto no título do artigo. Veja cada um: {' · '.join(f'<a href="{raiz}produto/{p}/">{escape(nome(p))}</a>' for p, _ in prods[:10])}</p></figure>
  <figure class="cartao"><figcaption>Produtos de maior valor de produção (IBGE {ano_ibge})</figcaption>
  {lista_barras([(nome(p), v) for p, (v, _) in tops_ibge], formato=lambda v: 'R$ ' + num(v / 1000) + ' mi')}
  <p class="nota">Valor da produção em reais correntes (PAM, PPM e PEVS). Rebanhos entram pelos produtos (leite, ovos, mel).</p></figure>
</section>""")
    corpo.append(f"""<section class="grade">
  <figure class="cartao"><figcaption>Instituições da UF que mais publicam</figcaption>{lista_barras(r['inst'])}</figure>
  <figure class="cartao"><figcaption>Artigos mais citados</figcaption>{citados(r['citados'])}</figure>
</section>""")
    if r.get("pessoas"):
        corpo.append(f'<section class="grade grade-1">{bloco_pessoas(r["pessoas"], f"{raiz}indicadores.html?uf={uf}")}</section>')
    corpo.append(bloco_patentes(r.get("patentes"), f"depositante {PREP_UF[uf]} {nm}"))
    corpo.append(f"""<section class="cartao seguir">
  <a class="botao-perguntar" href="{raiz}indicadores.html">Explorar no painel de indicadores →</a>
  <a class="link-sec" href="{raiz}em-numeros.html">Ver as outras UFs e os produtos</a>
</section>""")
    corpo.append(compartilhar(url, titulo, ""))
    return cab + "\n".join(corpo) + RODAPE.format(raiz=raiz), descricao


def pagina_indice(produtos, por_cat, ufs, ufs_nome, hoje):
    raiz = "./"  # não pode ser vazio: href="" recarrega a própria página
    cab = CABECA.format(
        titulo="Em números", url=URL + "em-numeros.html", imagem=URL + "cartao.jpg",
        descricao="Uma página por produto e por UF com os números da pesquisa agropecuária brasileira de 2014 a 2025, prontas para compartilhar.",
        alt="Agrociência Brasil", raiz=raiz, trilha="todas as páginas",
        h1='<h1>Em números</h1>',
        sub="Uma página para cada produto e cada UF, com os principais números e um link próprio para compartilhar.",
        ano_ini=ANO_INI, ano_fim=ANO_FIM, atualizado=hoje).replace('<p class="trilha"><a href="./em-numeros.html">Em números</a> · todas as páginas</p>', "")
    blocos = []
    for cat in sorted(por_cat, key=lambda c: c.lower()):
        itens = sorted(por_cat[cat], key=lambda p: -produtos[p])
        blocos.append(f'<div class="cat"><h3>{escape(cat)}</h3><ul>' + "".join(
            f'<li><a href="produto/{p}/">{escape(nome(p))}</a> <small>{num(produtos[p])}</small></li>' for p in itens) + "</ul></div>")
    corpo = f"""<section class="cartao"><h2>Por produto</h2><div class="cats">{''.join(blocos)}</div>
  <p class="nota">Número de artigos com o produto no título, {ANO_INI} a {ANO_FIM}.</p></section>
<section class="cartao"><h2>Por UF</h2><div class="mapa-lado">{grade_ufs(ufs, raiz=raiz)}
  <ul class="lista-ufs">{''.join(f'<li><a href="uf/{u.lower()}/">{escape(ufs_nome[u])}</a> <small>{num(n)}</small></li>' for u, n in sorted(ufs.items(), key=lambda x: sem_acento(ufs_nome[x[0]])))}</ul></div>
  <p class="nota">Artigos com ao menos uma instituição da UF.</p></section>"""
    return cab + corpo + RODAPE.format(raiz=raiz)


# ---------------------------------------------------------------- imagem para redes sociais (1200 x 630)

def fonte(arquivo, tam, eixos):
    f = ImageFont.truetype(str(FONTES / arquivo), tam)
    f.set_variation_by_axes(eixos)
    return f


def serifa(tam, peso=650):
    return fonte("Fraunces.ttf", tam, [min(72, tam), peso, 0, 0])


def sans(tam, peso=450):
    return fonte("Inter.ttf", tam, [min(32, max(14, tam)), peso])


def fundo():
    W, H = 1200, 630
    img = Image.new("RGB", (W, H))
    px = img.load()
    for y in range(H):
        for x in range(0, W):
            d = math.hypot((x - 1020) / W, (y + 0) / H * 0.9)
            t = min(1, d / 1.05)
            if t < 0.55:
                k = t / 0.55
                c = [int(a + (b - a) * k) for a, b in zip((0x2a, 0x7a, 0x4f), (0x0d, 0x3b, 0x2a))]
            else:
                k = (t - 0.55) / 0.45
                c = [int(a + (b - a) * k) for a, b in zip((0x0d, 0x3b, 0x2a), (0x08, 0x26, 0x19))]
            px[x, y] = tuple(c)
    return img


_FUNDO = None


def cartao(caminho, titulo, numero, rotulo_numero, linhas_info, anos, selo):
    global _FUNDO
    _FUNDO = _FUNDO or fundo()
    img = _FUNDO.copy()
    d = ImageDraw.Draw(img, "RGBA")
    creme, folha = (243, 241, 230), (169, 207, 110)
    d.text((72, 64), "Agrociência Brasil", font=serifa(30), fill=creme)
    st = sans(22, 450)
    w = d.textlength(selo, font=st)
    d.rounded_rectangle((1128 - w - 44, 58, 1128, 102), radius=22, outline=folha + (120,), width=2)
    d.text((1128 - w - 22, 66), selo, font=st, fill=folha)
    # título: reduz até caber em 700 px
    partes = titulo.rsplit(" em números", 1)
    tam = 84
    while tam > 44:
        f = serifa(tam)
        if d.textlength(partes[0] + " em números", font=f) <= 1056:
            break
        tam -= 4
    d.text((72, 150), partes[0], font=f, fill=creme)
    d.text((72 + d.textlength(partes[0] + " ", font=f), 150), "em números", font=f, fill=folha)
    # número grande
    fn = serifa(120, 650)
    d.text((72, 270), numero, font=fn, fill=creme)
    d.text((72, 410), rotulo_numero, font=sans(28, 450), fill=creme + (220,))
    y = 456
    for linha in linhas_info:
        d.text((72, y), linha, font=sans(24, 500), fill=folha)
        y += 34
    # colunas por ano à direita
    x0, x1, yb, alt = 790, 1128, 520, 190
    vmax = max([n for _, n in anos] + [1])
    larg = (x1 - x0) / len(anos)
    for i, (ano, n) in enumerate(anos):
        h = max(2, n / vmax * alt)
        d.rounded_rectangle((x0 + i * larg + 4, yb - h, x0 + (i + 1) * larg - 4, yb), radius=4,
                            fill=folha + (235 if i == len(anos) - 1 else 170,))
    fa = sans(20, 450)
    d.text((x0 + 4, yb + 10), str(anos[0][0]), font=fa, fill=creme + (180,))
    t = str(anos[-1][0])
    d.text((x1 - 4 - d.textlength(t, font=fa), yb + 10), t, font=fa, fill=creme + (180,))
    d.text((x0 + 4, yb - alt - 34), "artigos por ano", font=fa, fill=creme + (180,))
    d.text((72, 572), "danimaciel.github.io/estudos-cientometricos · OpenAlex e IBGE", font=sans(22, 450), fill=folha)
    caminho.parent.mkdir(parents=True, exist_ok=True)
    img.save(caminho, "JPEG", quality=88, optimize=True, progressive=True)


# ---------------------------------------------------------------- destaque do mês

def destaques(itens, saida):
    """Destaque do mês: o que estiver em site/destaques.csv para o mês; nos meses sem linha, gira entre os 12 produtos
    mais estudados (a capa escolhe pelo mês do visitante, sem precisar publicar o site de novo)."""
    manuais = {}
    if DESTAQUES.exists():
        for r in csv.DictReader(DESTAQUES.open(encoding="utf-8")):
            if r.get("mes") and r.get("pagina"):
                manuais[r["mes"].strip()] = {"pagina": r["pagina"].strip().strip("/"), "texto": (r.get("texto") or "").strip()}
    rotacao = [k for k, v in itens.items() if k.startswith("produto/")][:12]
    saida.parent.mkdir(parents=True, exist_ok=True)
    saida.write_text(json.dumps({"paginas": itens, "manual": manuais, "rotacao": rotacao}, ensure_ascii=False, indent=1),
                     encoding="utf-8")


# ---------------------------------------------------------------- principal

def main():
    site = Path(sys.argv[1]).resolve()
    hoje_d = dt.date.today()
    hoje = f"{hoje_d.day} de {MESES[hoje_d.month - 1]} de {hoje_d.year}"
    c = carregar()
    ufs_nome = {r["sigla"]: r["nome"] for r in csv.DictReader(UFS.open(encoding="utf-8"))}
    categoria = {r["produto"]: r["categoria"] for r in csv.DictReader(PRODUTO_CATEGORIA.open(encoding="utf-8"))}
    prod_ibge, ibge_uf = producao()
    contagem = dict(c.execute("select p, count(*) from (select unnest(produtos) p from a) group by 1").fetchall())
    ordem = sorted(contagem, key=lambda p: -contagem[p])
    total_br = c.execute("select count(*) from a").fetchone()[0]
    por_cat = {}
    for p in contagem:
        por_cat.setdefault(categoria.get(p, "Outros"), []).append(p)
    itens = {}

    for rank, p in enumerate(ordem, 1):
        r = resumo(c, f"list_contains(produtos, '{p}')")
        r["patentes"] = patentes(c, f"list_contains(produtos, '{p}')")
        cat = categoria.get(p, "Outros")
        irmaos = sorted([q for q in por_cat[cat] if q != p], key=lambda q: -contagem[q])
        pagina, descricao = pagina_produto(p, r, rank, len(ordem), cat, irmaos, prod_ibge, ufs_nome, hoje)
        pasta = site / "produto" / p
        pasta.mkdir(parents=True, exist_ok=True)
        (pasta / "index.html").write_text(pagina, encoding="utf-8")
        lider = r["ufs"][0][0] if r["ufs"] else None
        info = [f"{pct(r['int'])} com coautoria estrangeira", f"{pct(r['oa'])} em acesso aberto"]
        if lider:
            info.append(f"{ufs_nome[lider]} lidera ({pct(r['ufs'][0][1] / r['n'])} dos artigos)")
        cartao(pasta / "cartao.jpg", f"{nome(p)} em números", num(r["n"]),
               f"artigos com autoria brasileira, {ANO_INI} a {ANO_FIM}", info, r["anos"],
               f"{ordinal(rank)} produto mais estudado")
        itens[f"produto/{p}"] = {
            "titulo": f"{nome(p)} em números", "texto": descricao,
            "frase": (f"{ufs_nome[lider]} lidera a pesquisa brasileira sobre {nome(p).lower()}, com {pct(r['ufs'][0][1] / r['n'])} dos artigos."
                      if lider else ""),
            "numeros": [[num(r["n"]), "artigos"], [pct(r["oa"]), "em acesso aberto"]],
            # mapa da capa: artigos por UF das instituições
            "ufs": dict(r["ufs"]),
            "legenda": f"{ufs_nome[lider]}: {pct(r['ufs'][0][1] / r['n'])} dos artigos sobre {nome(p).lower()}" if lider else ""}

    por_uf = dict(c.execute("select u, count(*) from (select unnest(uf_origem) u from a) group by 1").fetchall())
    ordem_uf = sorted(por_uf, key=lambda u: -por_uf[u])
    for rank, uf in enumerate(ordem_uf, 1):
        onde = f"list_contains(uf_origem, '{uf}')"
        r = resumo(c, onde, uf_inst=uf)
        r["patentes"] = patentes(c, f"list_contains(ufs, '{uf}')", uf=uf)
        r["aplic_uf"] = c.execute(f"select count(*) from a where list_contains(uf_aplicacao, '{uf}')").fetchone()[0]
        r["parceiras"] = c.execute(f"""select u, count(*) n from (select unnest(uf_origem) u from a where {onde})
                                       where u <> '{uf}' group by 1 order by n desc, u""").fetchall()
        prods = c.execute(f"""select p, count(*) n from (select unnest(produtos) p from a where {onde})
                              group by 1 order by n desc, p""").fetchall()
        pagina, descricao = pagina_uf(uf, r, total_br, prods, ibge_uf.get(uf, {}), ufs_nome, hoje, rank)
        pasta = site / "uf" / uf.lower()
        pasta.mkdir(parents=True, exist_ok=True)
        (pasta / "index.html").write_text(pagina, encoding="utf-8")
        info = [f"{pct(r['n'] / total_br)} dos artigos do Brasil", f"{pct(r['int'])} com coautoria estrangeira"]
        if prods:
            info.append(f"Mais estudados: {', '.join(nome(p).lower() for p, _ in prods[:3])}")
        cartao(pasta / "cartao.jpg", f"{ufs_nome[uf]} em números", num(r["n"]),
               f"artigos de pesquisa agropecuária, {ANO_INI} a {ANO_FIM}", info, r["anos"], f"{ordinal(rank, True)} UF em artigos")
        itens[f"uf/{uf.lower()}"] = {
            "titulo": f"{ufs_nome[uf]} em números", "texto": descricao,
            "frase": f"Produtos mais estudados: {', '.join(nome(p).lower() for p, _ in prods[:3])}." if prods else "",
            "numeros": [[num(r["n"]), "artigos"], [pct(r["oa"]), "em acesso aberto"]]}

    (site / "em-numeros.html").write_text(pagina_indice(contagem, por_cat, por_uf, ufs_nome, hoje), encoding="utf-8")
    destaques(itens, site / "dados" / "destaques.json")
    print(f"{len(ordem)} páginas de produto e {len(ordem_uf)} de UF em {site}")


if __name__ == "__main__":
    main()
