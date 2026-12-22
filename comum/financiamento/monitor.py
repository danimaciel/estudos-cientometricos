"""Monitor diário de oportunidades de financiamento para a pesquisa agrícola (área Financiamento do Atlas).

Visita as fontes, lê as chamadas abertas, classifica cada uma pela relação com a pesquisa agrícola e atualiza o
histórico. Nada é apagado: chamadas que fecham ou saem da página da fonte continuam no arquivo, com a situação
e as datas de quando foram vistas.

Grava em estudos/2026-observatorio-agro/dados/site/financiamento/:
- editais.csv: uma chamada por linha, com fonte, título, link, resumo, abertura, prazo, valor, classe
  (direto, indireto, amplo), termos que justificaram a classe, produtos do dicionário do Atlas citados,
  situação (aberto, encerrado) e as datas em que a chamada foi vista pela primeira e pela última vez.
- eventos.csv: o diário do monitor (novo, mudou, encerrou, saiu da lista, voltou), uma linha por evento.
- fontes.csv: a última tentativa de cada fonte, se deu certo, quantos itens vieram e o erro, se houve.

Classes, pelas expressões de comum/financiamento/termos.csv aplicadas ao título e ao resumo:
- direto: cita a agropecuária, as cadeias produtivas ou o meio rural.
- indireto: clima, bioeconomia, água, alimentos, biodiversidade, biomas, florestas e temas vizinhos.
- amplo: aberta a todas as áreas (Universal, bolsas, cooperação internacional), em que a pesquisa agrícola cabe.
  Nas agências nacionais de fomento (CNPq, CAPES), o que não cita tema nenhum também entra como amplo.
- fora: temas sem relação com a pesquisa agrícola (educação básica, áreas jurídicas etc.); não entra no arquivo,
  salvo se também citar um termo direto.
Nas fontes internacionais muito grandes (Comissão Europeia), só entra o que é direto.

Leitura por modelo de linguagem: as colunas resumo_ia e elegibilidade_ia ficam vazias por enquanto. A função
enriquecer() é o ponto para ligar um modelo depois (por exemplo a API do Claude com a chave num segredo do
GitHub); hoje ela não faz nada.

Uso: python -I comum/financiamento/monitor.py [--hoje AAAA-MM-DD] [--so fonte1,fonte2]
"""
import argparse
import csv
import datetime as dt
import hashlib
import html
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
PASTA = RAIZ / "estudos/2026-observatorio-agro/dados/site/financiamento"
TERMOS = RAIZ / "comum/financiamento/termos.csv"
MANUAIS = RAIZ / "comum/financiamento/manuais.csv"
PRODUTOS = RAIZ / "comum/produtos/produtos.csv"

CAMPOS = ["id", "fonte", "financiador", "ambito", "titulo", "url", "resumo", "abertura", "prazo", "valor",
          "classe", "termos", "produtos", "situacao", "primeira_vez", "ultima_vez", "atualizado_em",
          "ausencias", "assinatura", "resumo_ia", "elegibilidade_ia"]
CAMPOS_EVENTO = ["data", "id", "evento", "detalhe"]
CAMPOS_FONTE = ["fonte", "nome", "url", "ultima_tentativa", "ultima_ok", "itens", "erro"]

# Uma chamada que some da página da fonte só é dada como encerrada depois de faltar em tantas coletas seguidas
# em que a fonte respondeu (evita falso encerramento quando a página vem incompleta num dia).
AUSENCIAS_PARA_ENCERRAR = 2

AGENTE = "Mozilla/5.0 (compatible; AtlasCienciaAgricola-financiamento/1.0; +https://danimaciel.github.io/estudos-cientometricos/)"


# ---------------------------------------------------------------- utilidades

def baixar(url, dados=None, cabecalhos=None, tempo=60, tentativas=4):
    """Baixa com novas tentativas (30 s, 60 s, 120 s): falhas de rede passageiras não deixam a fonte sem leitura."""
    for n in range(tentativas):
        req = urllib.request.Request(url, data=dados, headers={"User-Agent": AGENTE, **(cabecalhos or {})})
        try:
            with urllib.request.urlopen(req, timeout=tempo) as r:
                return r.read().decode(r.headers.get_content_charset() or "utf-8", errors="replace")
        except urllib.error.HTTPError as e:
            if e.code < 500 or n == tentativas - 1:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError):
            if n == tentativas - 1:
                raise
        print(f"  nova tentativa em {30 * 2 ** n} s: {url[:80]}", file=sys.stderr)
        time.sleep(30 * 2 ** n)


def texto(fragmento):
    """HTML -> texto corrido."""
    t = re.sub(r"<(script|style)\b.*?</\1>", " ", fragmento or "", flags=re.S | re.I)
    t = re.sub(r"<br\s*/?>|</p>|</li>", "\n", t, flags=re.I)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t))
    return re.sub(r"[ \t\r\f\v]+", " ", re.sub(r"\s*\n\s*", "\n", t)).strip()


def sem_acento(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower()


def data_br(s):
    """'15/12/2026' -> '2026-12-15'."""
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", s.strip())
    return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}" if m else ""


def identificador(fonte, url, titulo):
    return hashlib.sha1(f"{fonte}|{url}|{titulo}".encode()).hexdigest()[:12]


# ---------------------------------------------------------------- fontes
# Cada coletor devolve uma lista de dicionários com: titulo, url, resumo, abertura, prazo, valor (opcionais
# os quatro últimos). Fonte, financiador e âmbito vêm do registro FONTES.

def cnpq():
    """Chamadas abertas para submissão (página Plone do gov.br; cada chamada é um div.item)."""
    pagina = baixar("https://www.gov.br/cnpq/pt-br/chamadas/abertas-para-submissao")
    itens = []
    for bloco in pagina.split('<div class="item visualIEFloatFix">')[1:]:
        m = re.search(r'<h2 class="headline">\s*<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', bloco, re.S)
        if not m:
            continue
        corpo = texto(re.sub(r'<div class="social-links">.*?</script>', " ", bloco, flags=re.S))
        resumo = re.sub(r"^.*?Publicado em \S+ \S+\s*", "", corpo, flags=re.S)
        resumo = re.sub(r"\s*Chamada\s+Inscrições:.*$", "", resumo, flags=re.S).strip()
        abertura = prazo = ""
        d = re.search(r"Inscri[çc][õo]es:\s*(\d{1,2}/\d{1,2}/\d{4})\s*a\s*(\d{1,2}/\d{1,2}/\d{4})", corpo)
        if d:
            abertura, prazo = data_br(d.group(1)), data_br(d.group(2))
            if prazo < abertura:  # erro de digitação comum na página (ano do prazo anterior ao da abertura)
                prazo = str(int(prazo[:4]) + 1) + prazo[4:]
        itens.append({"titulo": texto(m.group(2)), "url": m.group(1), "resumo": resumo,
                      "abertura": abertura, "prazo": prazo})
    return itens


def capes():
    """Lista 'Editais Abertos' da página Editais e resultados (links para os programas ou para o PDF)."""
    pagina = baixar("https://www.gov.br/capes/pt-br/assuntos/editais-e-resultados-capes")
    ini = pagina.find(">Editais Abertos<")
    fim = pagina.find(">Resultados de editais<", ini)
    if ini < 0 or fim < 0:
        raise RuntimeError("seção 'Editais Abertos' não encontrada na página da CAPES")
    itens, vistos = [], set()
    for href, rotulo in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', pagina[ini:fim], re.S):
        titulo = texto(rotulo)
        url = urllib.parse.urljoin("https://www.gov.br/capes/", href)
        base = re.sub(r"\s*-\s*Altera[çc][ãa]o.*$", "", titulo)  # retificações do mesmo edital ficam no original
        if len(titulo) < 6 or url in vistos or base in vistos:
            continue
        vistos.update((url, base))
        itens.append({"titulo": titulo, "url": url})
    return itens


EU_STATUS = {"31094501": "previsto", "31094502": "aberto"}


def comissao_europeia():
    """Portal Funding & Tenders da Comissão Europeia (Horizonte Europa e outros), pela API pública de busca."""
    base = "https://api.tech.ec.europa.eu/search-api/prod/rest/search?apiKey=SEDIA&text=***&pageSize=100&pageNumber={}"
    consulta = json.dumps({"bool": {"must": [{"terms": {"type": ["1", "2", "8"]}},
                                             {"terms": {"status": list(EU_STATUS)}}]}})
    itens, vistos, pagina_n = [], set(), 1
    while True:
        limite = "----atlas" + hashlib.md5(str(pagina_n).encode()).hexdigest()
        partes = []
        for nome, valor in (("query", consulta), ("languages", '["en"]')):
            partes.append(f'--{limite}\r\nContent-Disposition: form-data; name="{nome}"\r\n'
                          f"Content-Type: application/json\r\n\r\n{valor}\r\n")
        corpo = ("".join(partes) + f"--{limite}--\r\n").encode()
        d = json.loads(baixar(base.format(pagina_n), dados=corpo,
                              cabecalhos={"Content-Type": f"multipart/form-data; boundary={limite}"}))
        resultados = d.get("results") or []
        for r in resultados:
            m = r.get("metadata") or {}
            um = lambda k: (m.get(k) or [""])[0] if isinstance(m.get(k), list) else (m.get(k) or "")
            titulo = um("title")
            chamada = um("callTitle")
            if um("type") == "8" and chamada and chamada != titulo:  # chamadas em cascata: o nome útil é o da chamada
                titulo = f"{chamada} ({titulo})"
            ident = um("identifier")
            url = r.get("url") or um("url")
            if um("type") == "1" and ident:
                url = ("https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/"
                       f"topic-details/{ident.lower()}")
            chave = (url, titulo)
            if not titulo or chave in vistos:
                continue
            vistos.add(chave)
            hoje = dt.date.today().isoformat()
            prazos = sorted(p[:10] for p in (m.get("deadlineDate") or []) if p)
            futuros = [p for p in prazos if p >= hoje]
            resumo = texto(um("descriptionByte") or um("description") or um("furtherInformation"))[:1500]
            valor = um("budget")
            itens.append({"titulo": f"{ident} · {titulo}" if ident and ident not in titulo else titulo,
                          "url": url, "resumo": resumo,
                          "abertura": (um("startDate") or "")[:10],
                          "prazo": futuros[0] if futuros else (prazos[-1] if prazos else ""),
                          "valor": f"EUR {int(float(valor)):,}".replace(",", ".") if re.fullmatch(r"[\d.]+", valor or "") else "",
                          "situacao_fonte": EU_STATUS.get(um("status"), ""),
                          # o Cluster 6 do Horizonte Europa (alimentos, bioeconomia, agricultura e ambiente) entra
                          # ao menos como indireto, mesmo sem citar a agropecuária
                          "piso_classe": "indireto" if ident.startswith("HORIZON-CL6") else ""})
        total = d.get("totalResults") or 0
        if not resultados or pagina_n * 100 >= total:
            break
        pagina_n += 1
    return itens


MESES = {m: i for i, m in enumerate(["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto",
                                      "setembro", "outubro", "novembro", "dezembro"], 1)}


def prazo_no_texto(t):
    """Procura o prazo num texto corrido: a data mais tarde que aparece logo depois de 'prazo', 'inscrições',
    'submissão', 'candidaturas' ou 'até'. Aceita 15/12/2026 e 15 de dezembro de 2026."""
    t = sem_acento(t)
    datas = []
    for m in re.finditer(r"(prazo|inscric|submiss|candidatura|deadline|ate )[^\n]{0,120}", t):
        trecho = m.group(0)
        for d in re.finditer(r"(\d{1,2})/(\d{1,2})/(\d{4})", trecho):
            datas.append(f"{d.group(3)}-{int(d.group(2)):02d}-{int(d.group(1)):02d}")
        for d in re.finditer(r"(\d{1,2})(?:o|º)? de (" + "|".join(MESES) + r") de (\d{4})", trecho):
            datas.append(f"{d.group(3)}-{MESES[d.group(2)]:02d}-{int(d.group(1)):02d}")
    return max(datas) if datas else ""


def usp_internacional():
    """Escritório internacional da USP (AUCANI): posts nas categorias 'Edital aberto' e 'Oportunidade aberta',
    pela API do WordPress. Ali saem editais conjuntos com parceiros estrangeiros (INRAE, Lyon, Max Planck...)."""
    url = ("https://internationaloffice.usp.br/new/wp-json/wp/v2/posts?categories=36,40&per_page=100"
           "&_fields=date,link,title,content")
    itens = []
    for p in json.loads(baixar(url)):
        corpo = texto((p.get("content") or {}).get("rendered", ""))
        corpo = re.split(r"Compartilhe com um amigo", corpo)[0].strip()
        titulo = texto(p["title"]["rendered"])
        previsto = re.search(r"\bser[aá] lan[cç]ad|\blan[cç]ar[aã]o\b|\bem breve\b", f"{titulo} {corpo}", re.I)
        itens.append({"titulo": titulo, "url": p["link"], "resumo": corpo[:1500],
                      "abertura": p["date"][:10], "prazo": prazo_no_texto(corpo),
                      "valor": (re.search(r"(?:€|R\$|US\$|EUR)\s?[\d.,]+(?: mil| milh[õo]es)?", corpo) or [""])[0],
                      "situacao_fonte": "previsto" if previsto else ""})
    return itens


def manuais():
    """Chamadas incluídas à mão em comum/financiamento/manuais.csv (para fontes que o robô ainda não lê)."""
    if not MANUAIS.exists():
        return []
    with MANUAIS.open(encoding="utf-8") as f:
        return [{k: (v or "").strip() for k, v in linha.items()} for linha in csv.DictReader(f)
                if (linha.get("titulo") or "").strip()]


# fonte -> (nome, financiador, âmbito, página de referência, coletor, regra)
# regra: "amplo" = agência de fomento geral, o que não cita tema entra como amplo; "direto" = só guarda o que for
# agrícola de perto; "tema" = só guarda o que for direto ou indireto; "" = só guarda o que citar algum termo.
FONTES = {
    "cnpq": ("CNPq: chamadas abertas", "CNPq", "nacional",
             "https://www.gov.br/cnpq/pt-br/chamadas/abertas-para-submissao", cnpq, "amplo"),
    "capes": ("CAPES: editais abertos", "CAPES", "nacional",
              "https://www.gov.br/capes/pt-br/assuntos/editais-e-resultados-capes", capes, "amplo"),
    "ue": ("Comissão Europeia: Funding & Tenders", "Comissão Europeia", "internacional",
           "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/calls-for-proposals",
           comissao_europeia, "direto"),
    "usp": ("USP: escritório internacional (AUCANI)", "USP", "nacional",
            "https://internationaloffice.usp.br/new/category/oportunidade-aberta/", usp_internacional, "tema"),
    "manual": ("Inclusões manuais", "", "", "comum/financiamento/manuais.csv", manuais, ""),
}


# ---------------------------------------------------------------- classificação

def carregar_termos():
    with TERMOS.open(encoding="utf-8") as f:
        return [(l["classe"], re.compile(l["expressao"], re.I)) for l in csv.DictReader(f)]


def carregar_produtos():
    with PRODUTOS.open(encoding="utf-8") as f:
        return [(l["produto"], re.compile(l["regex"], re.I)) for l in csv.DictReader(f) if l.get("regex")]


def classificar(item, termos, produtos, regra):
    alvo = f"{item.get('titulo', '')}\n{item.get('resumo', '')}"
    achados = {}
    for classe, rx in termos:
        achados.setdefault(classe, set()).update(sem_acento(m.group(0)).strip() for m in rx.finditer(alvo))
    classe = item.get("forcar_classe") or item.get("classe") or ""
    if not classe:
        if achados.get("direto"):
            classe = "direto"
        elif achados.get("fora"):
            classe = ""
        else:
            classe = next((c for c in ("indireto", "amplo") if achados.get(c)), "")
            if not classe and regra == "amplo":
                classe = "amplo"
    if regra == "tema" and classe == "amplo":  # fontes com muita coisa fora de pesquisa: só entra o que cita tema
        classe = ""
    if regra == "direto" and classe != "direto":
        classe = item.get("piso_classe", "")
    elif not classe:
        classe = item.get("piso_classe", "")
    prods = sorted({p for p, rx in produtos if rx.search(alvo)})
    return classe, "; ".join(sorted(achados.get(classe, set()))[:8]), "; ".join(prods)


def enriquecer(item):
    """Ponto para ligar um modelo de linguagem (resumo e elegibilidade). Desligado: devolve as colunas vazias."""
    return item.get("resumo_ia", ""), item.get("elegibilidade_ia", "")


# ---------------------------------------------------------------- histórico

def ler(caminho, campos):
    if not caminho.exists():
        return []
    with caminho.open(encoding="utf-8", newline="") as f:
        return [{c: l.get(c, "") or "" for c in campos} for l in csv.DictReader(f)]


def gravar(caminho, campos, linhas):
    caminho.parent.mkdir(parents=True, exist_ok=True)
    with caminho.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=campos, lineterminator="\n")
        w.writeheader()
        w.writerows(linhas)


def situacao(prazo, hoje, situacao_fonte=""):
    if prazo and prazo < hoje:
        return "encerrado"
    return situacao_fonte or "aberto"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--hoje", default=dt.date.today().isoformat())
    ap.add_argument("--so", default="", help="fontes separadas por vírgula (padrão: todas)")
    a = ap.parse_args()
    hoje = a.hoje
    escolhidas = [f for f in (a.so.split(",") if a.so else FONTES) if f]

    termos, produtos = carregar_termos(), carregar_produtos()
    editais = {l["id"]: l for l in ler(PASTA / "editais.csv", CAMPOS)}
    eventos = ler(PASTA / "eventos.csv", CAMPOS_EVENTO)
    fontes = {l["fonte"]: l for l in ler(PASTA / "fontes.csv", CAMPOS_FONTE)}

    carga_inicial = not editais

    def evento(id_, nome, detalhe=""):
        eventos.append({"data": hoje, "id": id_, "evento": nome, "detalhe": detalhe})

    for chave in escolhidas:
        nome, financiador, ambito, url_fonte, coletor, regra = FONTES[chave]
        reg = fontes.setdefault(chave, {c: "" for c in CAMPOS_FONTE})
        reg.update(fonte=chave, nome=nome, url=url_fonte, ultima_tentativa=hoje)
        try:
            brutos = coletor()
        except Exception as e:  # uma fonte fora do ar não derruba as outras nem mexe no que ela já tinha
            reg.update(erro=f"{type(e).__name__}: {e}"[:300])
            print(f"[{chave}] falhou: {reg['erro']}", file=sys.stderr)
            continue
        reg.update(ultima_ok=hoje, itens=str(len(brutos)), erro="")
        vistos = set()
        for b in brutos:
            classe, achados, prods = classificar(b, termos, produtos, regra)
            if not classe:
                continue
            fin = b.get("financiador") or financiador
            id_ = identificador(chave, b["url"], b["titulo"])
            vistos.add(id_)
            novo = {"id": id_, "fonte": chave, "financiador": fin, "ambito": b.get("ambito") or ambito,
                    "titulo": b["titulo"], "url": b["url"], "resumo": (b.get("resumo") or "")[:1500],
                    "abertura": b.get("abertura", ""), "prazo": b.get("prazo", ""), "valor": b.get("valor", ""),
                    "classe": classe, "termos": achados, "produtos": prods}
            novo["situacao"] = situacao(novo["prazo"], hoje, b.get("situacao_fonte", ""))
            assinatura = hashlib.sha1("|".join(novo[c] for c in ("titulo", "resumo", "abertura", "prazo", "valor"))
                                      .encode()).hexdigest()[:10]
            antigo = editais.get(id_)
            if antigo is None:
                if novo["situacao"] == "encerrado":  # já chega vencida (a fonte às vezes mantém prazos passados)
                    continue
                novo.update(primeira_vez=hoje, ultima_vez=hoje, atualizado_em=hoje, ausencias="0",
                            assinatura=assinatura, resumo_ia="", elegibilidade_ia="")
                novo["resumo_ia"], novo["elegibilidade_ia"] = enriquecer(novo)
                editais[id_] = novo
                evento(id_, "novo", "carga inicial" if carga_inicial else novo["titulo"][:120])
                continue
            if antigo["situacao"] == "encerrado" and novo["situacao"] != "encerrado":
                evento(id_, "voltou", "a chamada reapareceu como aberta")
            if antigo["assinatura"] != assinatura:
                mudou = [c for c in ("titulo", "abertura", "prazo", "valor") if antigo[c] != novo[c]]
                evento(id_, "mudou", ", ".join(f"{c}: {antigo[c] or '—'} → {novo[c] or '—'}" for c in mudou)
                       or "resumo")
                antigo["atualizado_em"] = hoje
            if novo["situacao"] == "encerrado" and antigo["situacao"] != "encerrado":
                evento(id_, "encerrou", f"prazo {novo['prazo']}")
            antigo.update({k: v for k, v in novo.items() if k not in ("id",)},
                          ultima_vez=hoje, ausencias="0", assinatura=assinatura)

        # o que a fonte não mostrou hoje
        for id_, l in editais.items():
            if l["fonte"] != chave or id_ in vistos or l["situacao"] == "encerrado":
                continue
            l["ausencias"] = str(int(l["ausencias"] or 0) + 1)
            if int(l["ausencias"]) >= AUSENCIAS_PARA_ENCERRAR:
                l["situacao"] = "encerrado"
                l["atualizado_em"] = hoje
                evento(id_, "saiu da lista", "a chamada não aparece mais na página da fonte")

    # prazos que venceram sem a fonte avisar
    for id_, l in editais.items():
        if l["situacao"] != "encerrado" and l["prazo"] and l["prazo"] < hoje:
            l["situacao"] = "encerrado"
            l["atualizado_em"] = hoje
            evento(id_, "encerrou", f"prazo {l['prazo']}")

    ordem = sorted(editais.values(), key=lambda l: (l["situacao"] == "encerrado", l["prazo"] or "9999", l["titulo"]))
    gravar(PASTA / "editais.csv", CAMPOS, ordem)
    gravar(PASTA / "eventos.csv", CAMPOS_EVENTO, eventos)
    gravar(PASTA / "fontes.csv", CAMPOS_FONTE, sorted(fontes.values(), key=lambda l: l["fonte"]))
    abertos = sum(l["situacao"] != "encerrado" for l in editais.values())
    novos = sum(e["data"] == hoje and e["evento"] == "novo" for e in eventos)
    print(f"{hoje}: {len(editais)} chamadas no histórico, {abertos} abertas ou previstas, {novos} novas hoje")
    if any(fontes[f]["erro"] for f in escolhidas if f in fontes):
        print("Fontes com erro: " + ", ".join(f for f in escolhidas if fontes.get(f, {}).get("erro")))


if __name__ == "__main__":
    main()
