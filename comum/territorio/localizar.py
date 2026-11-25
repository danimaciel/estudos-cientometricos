"""Localização territorial dos artigos: origem (UF das instituições brasileiras) e aplicação (lugar estudado).

ORIGEM, por par artigo x instituição brasileira:
  1. Embrapa genérica ou instituição com multi_uf = 1: procura no texto bruto da afiliação, nesta ordem,
     a unidade da Embrapa (embrapa_unidades_uf.csv), a sigla da UF (", SP", "-SP", "/SP", " SP,"),
     o nome da UF e o nome de município de nome único no país. Se nada achar, fica sem UF.
  2. Demais instituições: UF da tabela instituicoes_br.csv (sede pelo ROR/apc_agro). Para as multicampi de uma
     só UF a UF é a mesma; só a cidade pode variar.
  Saída: artigo_uf_origem.csv.gz (id, ano, uf, n_pares, metodo) e, por artigo, a fração 1/n_ufs (contagem
  fracionada) além da inteira.

APLICAÇÃO, sobre título e resumo:
  nomes das UFs (com e sem acento, pt/en), "Federal District", e municípios citados como
  "município/municipality/city/cidade de X" (só nomes únicos no país). Biomas e recortes à parte
  (Amazônia, Cerrado, Caatinga, Mata Atlântica, Pampa, Pantanal, Matopiba, Semiárido).
  Saídas: artigo_uf_aplicacao.csv.gz (id, ano, uf, onde: titulo|resumo, via: uf|municipio) e
  artigo_bioma.csv.gz.

Uso:
  python -I comum/territorio/localizar.py --base <pasta da base> --saida <pasta de derivados>
"""
import argparse, collections, csv, glob, gzip, os, re, unicodedata

csv.field_size_limit(10**8)
AQUI = os.path.dirname(os.path.abspath(__file__))
EMBRAPA_GENERICA = "I199691007"


def sem_acento(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def ler(caminho):
    with open(caminho, encoding="utf-8") as f: return list(csv.DictReader(f))


UF_EXTRAS = {"DF": ["Federal District", "Distrito Federal"], "PA": ["Pará"], "SP": ["São Paulo", "Sao Paulo"]}


def padroes_uf(ufs):
    """Nome da UF -> regex. Sensível a maiúsculas, para não confundir 'Pará' com 'para' ou 'Acre' com 'acre'."""
    pads = []
    for u in ufs:
        nomes = {u["nome"], sem_acento(u["nome"])} | set(UF_EXTRAS.get(u["sigla"], []))
        if u["sigla"] == "PA": nomes = {"Pará", "Para State", "State of Para", "state of Para", "Pará State"}
        for n in sorted(nomes, key=len, reverse=True):
            pads.append((u["sigla"], n))
    # nomes compostos antes dos curtos (Mato Grosso do Sul antes de Mato Grosso, Rio Grande do Norte/Sul)
    pads.sort(key=lambda x: -len(x[1]))
    return pads


REGIOES = {
    "Nordeste": r"north-?eastern (region of )?brazil|northeast(ern)? (region of )?brazil|nordeste (brasileiro|do brasil)|regi[ãa]o nordeste",
    "Norte": r"northern (region of )?brazil|north (region of )?brazil|regi[ãa]o norte\b|norte do brasil",
    "Sudeste": r"south-?eastern (region of )?brazil|southeast (region of )?brazil|sudeste (brasileiro|do brasil)|regi[ãa]o sudeste",
    "Sul": r"southern (region of )?brazil|south (region of )?brazil|sul do brasil|regi[ãa]o sul\b",
    "Centro-Oeste": r"(mid-?west|center-?west|central-?west|west-?central) (region of )?brazil|centro-oeste|regi[ãa]o central do brasil",
}


BIOMAS = {
    "Amazônia": r"\bamaz[ôo]ni|\bamazon(ia|ian|\b)|\bamaz[ôo]nica",
    "Cerrado": r"\bcerrados?\b",
    "Caatinga": r"\bcaatinga",
    "Mata Atlântica": r"mata atl[âa]ntica|atlantic (rain ?)?forest",
    "Pampa": r"\bpampas?\b",
    "Pantanal": r"\bpantanal",
    "Matopiba": r"\bmatopiba",
    "Semiárido": r"semi-?[áa]rid|semiarid|semi-arid",
}


PARADA = {"estado", "state", "brasil", "brazil", "regiao", "region", "microrregiao", "mesorregiao",
          "municipio", "county"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True); ap.add_argument("--saida", required=True)
    a = ap.parse_args()
    os.makedirs(a.saida, exist_ok=True)
    inst = {r["instituicao_id"]: r for r in ler(os.path.join(AQUI, "instituicoes_br.csv"))}
    ufs = ler(os.path.join(AQUI, "ufs.csv"))
    siglas = {u["sigla"] for u in ufs}
    mun = ler(os.path.join(AQUI, "municipios_ibge.csv"))
    emb = ler(os.path.join(AQUI, "embrapa_unidades_uf.csv"))

    cont = collections.Counter(sem_acento(m["municipio"]).lower() for m in mun)
    mun_unico = {sem_acento(m["municipio"]).lower(): m["uf"] for m in mun if cont[sem_acento(m["municipio"]).lower()] == 1}
    # só municípios de nome único e com 5+ letras, para a afiliação
    rx_mun_afil = {n: uf for n, uf in mun_unico.items() if len(n) >= 5}
    rx_sigla = re.compile(r"(?:[,\-/]\s*|\s)(" + "|".join(sorted(siglas)) + r")(?=\s*(?:,|\.|;|-|$|\d|\s+brazil|\s+brasil))")
    pads_uf = padroes_uf(ufs)
    rx_uf_nome = [(s, re.compile(r"\b" + re.escape(n) + r"\b")) for s, n in pads_uf]
    rx_emb = [(e["uf"], re.compile(e["regex_texto"], re.I)) for e in emb]
    rx_mun_txt = re.compile(r"(?i:munic[íi]pios?|municipality|city|cidade|county)\s+(?i:of|de|do|da)\s+([A-ZÀ-Ú][\wÀ-ú'\-]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ú][\wÀ-ú'\-]+){0,6})")
    rx_bio = [(b, re.compile(p, re.I)) for b, p in BIOMAS.items()]
    rx_reg = [(g, re.compile(p, re.I)) for g, p in REGIOES.items()]
    # "Viçosa, MG", "Areia – PB", "Maceió-AL", "Campinas (SP)": nome capitalizado seguido da sigla da UF
    rx_cidade_uf = re.compile(r"([A-ZÀ-Ú][\wÀ-ú'\-]*(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ú][\wÀ-ú'\-]*){0,4})\s*(?:,|-|–|/|\()\s*("
                              + "|".join(sorted(siglas)) + r")\b")
    mun_ufs = collections.defaultdict(set)
    for m in mun: mun_ufs[sem_acento(m["municipio"]).lower()].add(m["uf"])
    rx_sigla_depois = re.compile(r"^\s*(?:[-–/,(]\s*)(" + "|".join(sorted(siglas)) + r")\b")

    def municipio_para_uf(capturado, depois):
        """Nome capturado depois de 'município de' -> UF. Tenta o nome inteiro e encurta pela direita, mas para no
        primeiro nome que existe como município: se é único, usa; se é ambíguo, só usa com a sigla da UF logo depois."""
        resto = re.sub(r"[-–/(].*$", "", capturado).strip()
        sufixo = capturado[len(resto):] + depois
        ms = rx_sigla_depois.match(sufixo)
        sigla = ms.group(1) if ms else None
        partes = sem_acento(resto).lower().split()
        # tira do fim só palavras que não fazem parte de nome de município (Estado, Brasil, região...)
        while partes and partes[-1] in PARADA: partes.pop()
        if partes and partes[-1] in ("do", "da", "de", "dos", "das"): partes.pop()
        cand = " ".join(partes)
        if cand not in mun_ufs: return None
        u = mun_ufs[cand]
        if sigla: return sigla if sigla in u else None
        return next(iter(u)) if len(u) == 1 else None

    def uf_por_texto(t):
        if not t: return None, None
        for uf, rx in rx_emb:
            if "embrapa" in t.lower() and rx.search(sem_acento(t).lower()): return uf, "texto_embrapa"
        m = rx_sigla.search(t)
        if m: return m.group(1), "texto_sigla"
        for s, rx in rx_uf_nome:
            if rx.search(t): return s, "texto_nome_uf"
        tl = sem_acento(t).lower()
        for parte in re.split(r"[,;|]", tl):
            p = parte.strip()
            if p in rx_mun_afil: return rx_mun_afil[p], "texto_municipio"
        return None, None

    # ---------- ORIGEM
    origem = collections.defaultdict(collections.Counter)  # (id, ano) -> uf -> n pares
    metodo = collections.Counter()
    sem_uf = 0
    for arq in sorted(glob.glob(os.path.join(a.base, "artigo_instituicao_*.csv.gz"))):
        with gzip.open(arq, "rt", encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                if r["pais"] != "BR": continue
                i = inst.get(r["instituicao_id"], {})
                if r["instituicao_id"] == EMBRAPA_GENERICA or i.get("multi_uf") == "1":
                    uf, met = uf_por_texto(r["afiliacao_texto"])
                else:
                    uf, met = (i.get("uf") or None), "tabela"
                    if not uf: uf, met = uf_por_texto(r["afiliacao_texto"])
                if uf:
                    origem[(r["id"], r["ano"])][uf] += 1; metodo[met] += 1
                else:
                    sem_uf += 1; metodo["sem_uf"] += 1
    with gzip.open(os.path.join(a.saida, "artigo_uf_origem.csv.gz"), "wt", encoding="utf-8", newline="") as f:
        w = csv.writer(f); w.writerow(["id", "ano", "uf", "n_pares", "fracao"])
        for (wid, ano), c in origem.items():
            for uf, n in sorted(c.items()): w.writerow([wid, ano, uf, n, round(1 / len(c), 6)])
    print("ORIGEM: pares por metodo:", dict(metodo))
    print(f"ORIGEM: artigos com alguma UF: {len(origem)}")

    # ---------- APLICAÇÃO e BIOMA
    n_art = n_apl = n_bio = n_reg = 0
    fr = gzip.open(os.path.join(a.saida, "artigo_regiao_aplicacao.csv.gz"), "wt", encoding="utf-8", newline="")
    wr = csv.writer(fr); wr.writerow(["id", "ano", "regiao", "onde"])
    fa = gzip.open(os.path.join(a.saida, "artigo_uf_aplicacao.csv.gz"), "wt", encoding="utf-8", newline="")
    fb = gzip.open(os.path.join(a.saida, "artigo_bioma.csv.gz"), "wt", encoding="utf-8", newline="")
    wa, wb = csv.writer(fa), csv.writer(fb)
    wa.writerow(["id", "ano", "uf", "onde", "via"]); wb.writerow(["id", "ano", "bioma", "onde"])
    for arq in sorted(glob.glob(os.path.join(a.base, "artigos_*.csv.gz"))):
        with gzip.open(arq, "rt", encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                n_art += 1
                achados, biomas, regioes = {}, {}, {}
                for onde, txt in (("titulo", r["titulo"]), ("resumo", r["resumo"])):
                    if not txt: continue
                    for s, rx in rx_uf_nome:
                        if s not in achados and rx.search(txt): achados[s] = (onde, "uf")
                    for m in rx_mun_txt.finditer(txt):
                        uf = municipio_para_uf(m.group(1), txt[m.end():m.end() + 8])
                        if uf and uf not in achados: achados[uf] = (onde, "municipio")
                    for m in rx_cidade_uf.finditer(txt):
                        sigla, ws = m.group(2), sem_acento(m.group(1)).lower().split()
                        for k in range(len(ws)):
                            if " ".join(ws[k:]) in mun_ufs and sigla in mun_ufs[" ".join(ws[k:])]:
                                if sigla not in achados: achados[sigla] = (onde, "cidade_uf")
                                break
                    for b, rx in rx_bio:
                        if b not in biomas and rx.search(txt): biomas[b] = onde
                    for g, rx in rx_reg:
                        if g not in regioes and rx.search(txt): regioes[g] = onde
                kw = r["palavras_chave"]
                for b, rx in rx_bio:
                    if b not in biomas and kw and rx.search(kw): biomas[b] = "palavras_chave"
                for uf, (onde, via) in achados.items(): wa.writerow([r["id"], r["ano"], uf, onde, via])
                for b, onde in biomas.items(): wb.writerow([r["id"], r["ano"], b, onde])
                for g, onde in regioes.items(): wr.writerow([r["id"], r["ano"], g, onde])
                n_apl += bool(achados); n_bio += bool(biomas); n_reg += bool(achados or regioes)
    fa.close(); fb.close(); fr.close()
    print(f"APLICACAO: {n_apl} de {n_art} artigos citam alguma UF ({100*n_apl/n_art:.1f}%); com UF ou regiao: {n_reg} ({100*n_reg/n_art:.1f}%); {n_bio} citam bioma ({100*n_bio/n_art:.1f}%)")


if __name__ == "__main__":
    main()
