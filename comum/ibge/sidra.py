"""Acesso à API de valores do SIDRA (apisidra.ibge.gov.br), segundo as regras de comum/ibge/README.md.

Uso típico:
    from sidra import coletar
    df = coletar(5457, "n1/all/n2/all/n3/all", "214,215", "2024", "c782/all")

Devolve um DataFrame longo com nomes fixos de coluna:
    tabela, nivel, cod_territorio, territorio, variavel_cod, variavel, unidade, ano,
    categoria_cod, categoria, valor, valor_bruto, sigilo
"""
import json, time, urllib.error, urllib.request
import pandas as pd

BASE = "https://apisidra.ibge.gov.br/values"
UA = "estudos-cientometricos/1.0 (coleta SIDRA)"
NIVEIS = {"1": "Brasil", "2": "Grande Região", "3": "UF", "6": "Município"}


class ErroPedido(Exception):
    """Erro 4xx: o pedido está errado e não adianta repetir."""


def _get(url, tentativas=5, timeout=180):
    espera = 5
    for i in range(tentativas):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if 400 <= e.code < 500 and e.code != 429:
                corpo = e.read().decode("utf-8", "replace")[:300]
                raise ErroPedido(f"HTTP {e.code} em {url}: {corpo}")
            erro = e
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            erro = e
        if i < tentativas - 1:
            time.sleep(espera)
            espera *= 2
    raise ConnectionError(f"falhou após {tentativas} tentativas: {url} ({erro})")


def _numero(v):
    """Converte o valor do SIDRA. 'X' é sigilo (vazio), '-' é zero, '..' e '...' são vazios."""
    v = (v or "").strip()
    if v == "-":
        return 0.0, False
    if v == "X":
        return None, True
    if v in ("", "..", "...") :
        return None, False
    try:
        return float(v), False
    except ValueError:
        return None, False


def coletar(tabela, territorio, variaveis, periodo, classificacao=""):
    caminho = f"t/{tabela}/{territorio}/v/{variaveis}/p/{periodo}"
    if classificacao:
        caminho += f"/{classificacao}"
    url = f"{BASE}/{caminho.replace(' ', '%20')}?formato=json"
    dados = _get(url)
    if not dados or len(dados) < 2:
        return pd.DataFrame()
    cab = dados[0]
    # D1 é o território; D2 a variável; D3 o ano; D4 em diante, classificações (aqui só uma)
    tem_cat = "D4C" in cab
    linhas = []
    for r in dados[1:]:
        valor, sigilo = _numero(r.get("V"))
        linhas.append({
            "tabela": int(tabela),
            "nivel": NIVEIS.get(r["NC"], r["NN"]),
            "cod_territorio": r["D1C"],
            "territorio": r["D1N"],
            "variavel_cod": int(r["D2C"]),
            "variavel": r["D2N"],
            "unidade": r.get("MN", ""),
            "ano": int(r["D3C"]),
            "categoria_cod": r["D4C"] if tem_cat else "",
            "categoria": r["D4N"] if tem_cat else "",
            "valor": valor,
            "valor_bruto": r.get("V"),
            "sigilo": sigilo,
        })
    return pd.DataFrame(linhas)
