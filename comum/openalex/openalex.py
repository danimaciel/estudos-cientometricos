#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Coleta sob pedido da OpenAlex via API. Apenas biblioteca padrao do Python.

Subcomandos:
  listar   lista entidades da taxonomia (fields, subfields, topics, ...) com contagem de trabalhos
  sondar   conta registros (e agrupa) SEM baixar nada: use antes de qualquer coleta
  coletar  baixa registros completos, uma particao por ano, em JSONL, com conferencia de contagem
  status   mostra o que ja foi coletado em um destino

Chave da API: variavel OPENALEX_API_KEY, ou .Renviron da pasta atual/do usuario (nunca e impressa nem gravada).
E-mail opcional: variavel OPENALEX_MAILTO. Codigos de saida: 0 ok, 2 coleta incompleta, 3 orcamento da API esgotado, 4 uso incorreto.
"""
import argparse, datetime, gzip, hashlib, json, shutil, os, pathlib, re, sys, time, urllib.error, urllib.parse, urllib.request

BASE = "https://api.openalex.org"
SEGURO = ":,|*!<>-_.~"
ESPERA_ENTRE_PAGINAS = 0.15
LIMITE_VOLUME_PADRAO = 300_000


class OrcamentoEsgotado(Exception): pass


_CHAVE = {"valor": None, "origem": ""}


def achar_chave():
    """Chave da API: 1) variavel de ambiente OPENALEX_API_KEY; 2) arquivo .Renviron na pasta atual ou nas 3 acima;
    3) .Renviron na pasta do usuario. O valor nunca e impresso nem gravado; so a ORIGEM pode ser mostrada."""
    if _CHAVE["valor"] is not None: return _CHAVE["valor"]
    v, origem = os.environ.get("OPENALEX_API_KEY", ""), "variavel de ambiente"
    if not v:
        cand, p = [], pathlib.Path.cwd().resolve()
        for _ in range(4): cand.append(p / ".Renviron"); p = p.parent
        cand += [pathlib.Path.home() / ".Renviron", pathlib.Path.home() / "Documents" / ".Renviron"]
        for f in cand:
            try:
                for linha in open(f, encoding="utf-8", errors="replace"):
                    m = re.match(r"\s*OPENALEX_API_KEY\s*=\s*(.+?)\s*$", linha)
                    if m: v, origem = m.group(1).strip().strip('"').strip("'"), str(f); break
            except OSError: continue
            if v: break
    _CHAVE["valor"], _CHAVE["origem"] = v, (origem if v else "")
    return v


def montar_url(entidade, params):
    p = {k: v for k, v in params.items() if v not in (None, "")}
    chave = achar_chave()
    if chave: p["api_key"] = chave
    mail = os.environ.get("OPENALEX_MAILTO", "")
    if mail: p["mailto"] = mail
    return f"{BASE}/{entidade}?" + urllib.parse.urlencode(p, safe=SEGURO, quote_via=urllib.parse.quote)


def sem_chave(texto):
    chave = achar_chave()
    return texto.replace(chave, "***") if chave else texto


def obter(entidade, params, tentativas=6):
    url = montar_url(entidade, params)
    req = urllib.request.Request(url, headers={"User-Agent": "openalex-skill/1.0 (coleta sob demanda)"})
    espera = 2
    for t in range(tentativas):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            corpo = ""
            try: corpo = e.read().decode("utf-8", "replace")[:300]
            except Exception: pass
            baixo = corpo.lower()
            if e.code in (402, 403, 429) and any(k in baixo for k in ("budget", "credit", "quota", "limit exceeded", "insufficient")):
                raise OrcamentoEsgotado(sem_chave(corpo))
            if e.code == 429 or e.code >= 500:
                ra = e.headers.get("Retry-After")
                time.sleep(float(ra) if ra and ra.replace(".", "").isdigit() else espera); espera = min(espera * 2, 60); continue
            raise SystemExit(f"Erro HTTP {e.code} da OpenAlex: {sem_chave(corpo)}")
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            time.sleep(espera); espera = min(espera * 2, 60)
    raise SystemExit("A OpenAlex nao respondeu depois de varias tentativas. Tente de novo mais tarde.")


def parse_anos(txt):
    if not txt: return []
    out = []
    for parte in txt.split(","):
        parte = parte.strip()
        if "-" in parte:
            a, b = parte.split("-"); out += list(range(int(a), int(b) + 1))
        elif parte: out.append(int(parte))
    return sorted(set(out))


def juntar_filtro(filtro, extra):
    return ",".join(x for x in (filtro, extra) if x)


# ------------------------------------------------------------------ listar
def cmd_listar(a):
    pagina, linhas = 1, []
    while True:
        d = obter(a.entidade, {"filter": a.filtro, "per-page": 200, "page": pagina, "sort": "works_count:desc" if a.entidade != "works" else None, "select": "id,display_name,works_count"})
        linhas += d.get("results", [])
        if len(d.get("results", [])) < 200 or len(linhas) >= a.max: break
        pagina += 1
    for r in linhas[: a.max]:
        print(f"{r['id'].rsplit('/', 1)[-1]}\t{r.get('works_count', '')}\t{r['display_name']}")
    print(f"# {min(len(linhas), a.max)} registros listados", file=sys.stderr)


# ------------------------------------------------------------------ sondar
def cmd_sondar(a):
    d = obter(a.entidade, {"filter": a.filtro, "search": a.pesquisa, "per-page": 1})
    total = d["meta"]["count"]
    print(f"entidade: {a.entidade} | filtro: {a.filtro or '(nenhum)'}" + (f" | busca: {a.pesquisa}" if a.pesquisa else ""))
    print(f"total de registros: {total:,}".replace(",", "."))
    if a.agrupar:
        g = obter(a.entidade, {"filter": a.filtro, "search": a.pesquisa, "group_by": a.agrupar, "per-page": 200})
        grupos = g.get("group_by", [])
        if a.agrupar in ("publication_year",): grupos = sorted(grupos, key=lambda x: x["key"])
        else: grupos = sorted(grupos, key=lambda x: -x["count"])
        print(f"\nagrupado por {a.agrupar} ({len(grupos)} grupos):")
        for x in grupos[: a.max_grupos]:
            print(f"  {x.get('key_display_name') or x['key']}\t{x['count']:,}".replace(",", "."))
        if a.saida:
            json.dump({"filtro": a.filtro, "agrupar": a.agrupar, "total": total, "grupos": grupos}, open(a.saida, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("\n(nada foi baixado; esta e apenas uma contagem)")


# ------------------------------------------------------------------ coletar
def ler_manifesto(destino):
    p = os.path.join(destino, "manifesto.json")
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {"particoes": {}}


def gravar_manifesto(destino, m):
    json.dump(m, open(os.path.join(destino, "manifesto.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


def log(destino, msg):
    linha = f"[{datetime.datetime.now():%Y-%m-%d %H:%M:%S}] {msg}"
    print(linha, flush=True)
    with open(os.path.join(destino, "_coleta_log.txt"), "a", encoding="utf-8") as f: f.write(linha + "\n")


def sha1_arquivo(caminho):
    h = hashlib.sha1()
    with open(caminho, "rb") as f:
        for bloco in iter(lambda: f.read(1 << 20), b""): h.update(bloco)
    return h.hexdigest()


def cmd_coletar(a):
    os.makedirs(a.destino, exist_ok=True)
    anos = parse_anos(a.anos)
    parts = [(str(ano), f"publication_year:{ano}") for ano in anos] if anos else [("tudo", "")]
    # 1) contagem esperada por particao
    esperado = {}
    for rot, extra in parts:
        d = obter(a.entidade, {"filter": juntar_filtro(a.filtro, extra), "search": a.pesquisa, "per-page": 1})
        esperado[rot] = d["meta"]["count"]
    total = sum(esperado.values())
    print(f"registros esperados: {total:,} em {len(parts)} particao(oes)".replace(",", "."))
    for rot, n in esperado.items(): print(f"  {rot}: {n:,}".replace(",", "."))
    if total == 0:
        raise SystemExit("A contagem deu zero: confira o filtro antes de coletar (nada foi baixado).")
    if total > a.limite_volume and not a.aceito_volume:
        print(f"\nVolume acima de {a.limite_volume:,} registros. Confirme com a usuaria e rode de novo com --aceito-volume.".replace(",", "."))
        sys.exit(4)
    if a.so_contar:
        print("\n(--so-contar: nada foi baixado)"); return
    man = ler_manifesto(a.destino)
    man.update({"entidade": a.entidade, "filtro": a.filtro, "pesquisa": a.pesquisa, "select": a.select, "nome": a.nome})
    incompleto = False
    for rot, extra in parts:
        arq = os.path.join(a.destino, f"{a.nome}_{rot}.jsonl")
        parc, cur = arq + ".part", arq + ".cursor"
        ja = man["particoes"].get(rot)
        if ja and ja.get("completo") and (os.path.exists(arq) or os.path.exists(arq + ".gz")) and not a.forcar:
            log(a.destino, f"{rot}: ja coletado ({ja['coletado']} registros), pulando"); continue
        cursor, coletado, modo = "*", 0, "w"
        if os.path.exists(parc) and os.path.exists(cur) and not a.forcar:
            cursor = open(cur, encoding="utf-8").read().strip() or "*"
            coletado = sum(1 for _ in open(parc, encoding="utf-8")); modo = "a"
            log(a.destino, f"{rot}: retomando de {coletado} registros")
        else:
            for f in (parc, cur):
                if os.path.exists(f): os.remove(f)
        log(a.destino, f"{rot}: inicio (esperado {esperado[rot]})")
        parcial = False
        try:
            with open(parc, modo, encoding="utf-8") as saida:
                while cursor:
                    d = obter(a.entidade, {"filter": juntar_filtro(a.filtro, extra), "search": a.pesquisa, "select": a.select, "per-page": 200, "cursor": cursor})
                    for r in d.get("results", []):
                        saida.write(json.dumps(r, ensure_ascii=False) + "\n"); coletado += 1
                    saida.flush()
                    cursor = d["meta"].get("next_cursor")
                    open(cur, "w", encoding="utf-8").write(cursor or "")
                    if a.max_registros and coletado >= a.max_registros:
                        parcial = True; break
                    if not d.get("results"): break
                    time.sleep(ESPERA_ENTRE_PAGINAS)
        except OrcamentoEsgotado as e:
            log(a.destino, f"{rot}: ORCAMENTO DA API ESGOTADO apos {coletado} registros ({e}). Retome depois; o que foi baixado fica salvo.")
            gravar_manifesto(a.destino, man); sys.exit(3)
        dif = abs(coletado - esperado[rot]) / max(esperado[rot], 1)
        completo = (not parcial) and dif <= 0.005
        if completo:
            os.replace(parc, arq)
            if os.path.exists(cur): os.remove(cur)
        else:
            incompleto = True
        man["particoes"][rot] = {"arquivo": os.path.basename(arq) if completo else os.path.basename(parc), "esperado": esperado[rot], "coletado": coletado,
                                 "completo": completo, "parcial_por_limite": parcial, "coletado_em": datetime.datetime.now().isoformat(timespec="seconds"),
                                 "sha1": sha1_arquivo(arq) if completo else None}
        gravar_manifesto(a.destino, man)
        log(a.destino, f"{rot}: {'COMPLETO' if completo else 'INCOMPLETO'} ({coletado} de {esperado[rot]})")
        if completo and a.comprimir:
            comprimir_particao(a.destino, man, rot)
    print()
    if incompleto:
        print("Ha particoes incompletas (veja manifesto.json). Nao use esses dados como se estivessem completos."); sys.exit(2)
    print(f"Coleta concluida em {a.destino}")


def contar_linhas_gz(caminho):
    with gzip.open(caminho, "rt", encoding="utf-8") as f: return sum(1 for _ in f)


def comprimir_particao(destino, man, rot):
    """Comprime <arquivo>.jsonl para .jsonl.gz, confere o numero de linhas e so entao apaga o .jsonl.
    Se o .jsonl ja nao existe e o .gz existe (comprimido fora do script), so confere e atualiza o manifesto."""
    p = man["particoes"][rot]
    if not p.get("completo"): return
    base = p["arquivo"][:-3] if p["arquivo"].endswith(".gz") else p["arquivo"]
    arq, gz = os.path.join(destino, base), os.path.join(destino, base + ".gz")
    if os.path.exists(arq):
        p["sha1_jsonl"] = sha1_arquivo(arq)
        with open(arq, "rb") as ent, gzip.open(gz + ".tmp", "wb", compresslevel=6) as sai: shutil.copyfileobj(ent, sai, 1 << 20)
        os.replace(gz + ".tmp", gz)
    if not os.path.exists(gz):
        log(destino, f"{rot}: nem {base} nem {base}.gz encontrados; manifesto nao alterado"); return
    linhas = contar_linhas_gz(gz)
    if linhas != p["coletado"]:
        log(destino, f"{rot}: ERRO na compressao ({linhas} linhas no .gz, {p['coletado']} no manifesto); .jsonl mantido")
        return
    if os.path.exists(arq): os.remove(arq)
    p.update({"arquivo": base + ".gz", "sha1": sha1_arquivo(gz), "comprimido": True})
    gravar_manifesto(destino, man)
    log(destino, f"{rot}: comprimido ({linhas} linhas conferidas) -> {base}.gz")


def cmd_comprimir(a):
    man = ler_manifesto(a.destino)
    if not man["particoes"]: print("Nada coletado neste destino."); return
    for rot in sorted(man["particoes"]): comprimir_particao(a.destino, man, rot)


def cmd_status(a):
    man = ler_manifesto(a.destino)
    if not man["particoes"]: print("Nada coletado neste destino."); return
    print(f"nome: {man.get('nome')} | entidade: {man.get('entidade')} | filtro: {man.get('filtro')}")
    for rot, p in sorted(man["particoes"].items()):
        print(f"  {rot}: {'completo' if p['completo'] else 'INCOMPLETO'} | {p['coletado']} de {p['esperado']} | {p['coletado_em']}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("listar"); s.add_argument("--entidade", default="subfields"); s.add_argument("--filtro", default=""); s.add_argument("--max", type=int, default=100); s.set_defaults(f=cmd_listar)
    s = sub.add_parser("sondar"); s.add_argument("--entidade", default="works"); s.add_argument("--filtro", default=""); s.add_argument("--pesquisa", default="")
    s.add_argument("--agrupar", default=""); s.add_argument("--max-grupos", type=int, default=60); s.add_argument("--saida", default=""); s.set_defaults(f=cmd_sondar)
    s = sub.add_parser("coletar"); s.add_argument("--entidade", default="works"); s.add_argument("--filtro", default=""); s.add_argument("--pesquisa", default="")
    s.add_argument("--anos", default="", help="ex.: 2014-2024 ou 2019,2021 (so para works)"); s.add_argument("--nome", required=True, help="rotulo dos arquivos")
    s.add_argument("--destino", required=True); s.add_argument("--select", default=""); s.add_argument("--max-registros", type=int, default=0, help="limite por particao (so para testes)")
    s.add_argument("--limite-volume", type=int, default=LIMITE_VOLUME_PADRAO); s.add_argument("--aceito-volume", action="store_true"); s.add_argument("--so-contar", action="store_true"); s.add_argument("--forcar", action="store_true")
    s.add_argument("--comprimir", action="store_true", help="grava cada particao completa como .jsonl.gz (conferida) e apaga o .jsonl"); s.set_defaults(f=cmd_coletar)
    s = sub.add_parser("comprimir", help="comprime as particoes completas de um destino (ou reconcilia o manifesto com .gz ja existentes)"); s.add_argument("--destino", required=True); s.set_defaults(f=cmd_comprimir)
    s = sub.add_parser("status"); s.add_argument("--destino", required=True); s.set_defaults(f=cmd_status)
    a = ap.parse_args()
    if a.cmd != "status":
        if achar_chave(): print(f"(chave da API encontrada em: {_CHAVE['origem']})", file=sys.stderr)
        else: print("AVISO: chave OPENALEX_API_KEY nao encontrada (variavel de ambiente ou .Renviron da pasta atual/do usuario). A OpenAlex exige chave desde 13/02/2026; a consulta pode ser limitada ou falhar.", file=sys.stderr)
    a.f(a)


if __name__ == "__main__":
    main()
