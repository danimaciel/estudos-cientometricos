"""Gera a base de trabalho enxuta a partir dos brutos da OpenAlex (<nome>_<ano>.jsonl.gz ou .jsonl).

Só biblioteca padrão. Para cada ano grava, em --saida:
  artigos_<ano>.csv.gz             uma linha por artigo (dedup por id)
  artigo_instituicao_<ano>.csv.gz  uma linha por artigo x instituição (dedup), com o texto bruto da afiliação
  artigo_autor_<ano>.csv.gz        uma linha por artigo x autor (id da OpenAlex, nome, ORCID, posição e instituições)
e um resumo_base_trabalho.json com as contagens por ano (conferidas contra o manifesto do bruto). Anos que já
estavam no resumo e não vêm neste bruto são mantidos.

Uso:
  python -I comum/openalex/base_trabalho.py --bruto <pasta do bruto> --saida <pasta da base>
"""
import argparse, csv, gzip, json, os, sys

COLS_ART = ["id", "doi", "ano", "data_publicacao", "tipo", "idioma", "titulo", "resumo",
            "topico_id", "topico", "subfield_id", "subfield", "field_id", "field", "dominio",
            "topicos_ids", "palavras_chave", "conceitos_nivel0_1",
            "fonte_id", "fonte", "fonte_issn_l", "fonte_tipo", "oa_status", "is_oa",
            "citacoes", "fwci", "n_autores", "n_instituicoes", "paises", "instituicoes_br_ids"]
COLS_INST = ["id", "ano", "instituicao_id", "ror", "instituicao", "pais", "tipo_instituicao",
             "n_autores_na_instituicao", "afiliacao_texto"]
COLS_AUT = ["id", "ano", "autor_id", "autor", "orcid", "posicao", "correspondente", "instituicoes_ids", "paises"]


def resumo(inv):
    if not inv: return ""
    pos = {}
    for palavra, idxs in inv.items():
        for i in idxs: pos[i] = palavra
    return " ".join(pos[i] for i in sorted(pos))


def sid(x):
    return (x or "").rsplit("/", 1)[-1]


def g(d, *ks):
    for k in ks:
        if not isinstance(d, dict): return None
        d = d.get(k)
    return d


def abrir(caminho):
    return gzip.open(caminho, "rt", encoding="utf-8") if caminho.endswith(".gz") else open(caminho, encoding="utf-8")


def processar(arq, ano, saida):
    vistos = set()
    n_lidos = 0
    fa = gzip.open(os.path.join(saida, f"artigos_{ano}.csv.gz"), "wt", encoding="utf-8", newline="")
    fi = gzip.open(os.path.join(saida, f"artigo_instituicao_{ano}.csv.gz"), "wt", encoding="utf-8", newline="")
    fu = gzip.open(os.path.join(saida, f"artigo_autor_{ano}.csv.gz"), "wt", encoding="utf-8", newline="")
    wa, wi, wu = csv.writer(fa), csv.writer(fi), csv.writer(fu)
    wa.writerow(COLS_ART); wi.writerow(COLS_INST); wu.writerow(COLS_AUT)
    n_inst_linhas = n_aut_linhas = 0
    with abrir(arq) as f:
        for linha in f:
            n_lidos += 1
            w = json.loads(linha)
            wid = sid(w.get("id"))
            if wid in vistos: continue
            vistos.add(wid)
            pt = w.get("primary_topic") or {}
            src = g(w, "primary_location", "source") or {}
            insts, paises = {}, set()
            auth = w.get("authorships") or []
            autores_vistos = set()
            for a in auth:
                for c in a.get("countries") or []: paises.add(c)
                aid = sid(g(a, "author", "id"))
                if aid and aid not in autores_vistos:
                    autores_vistos.add(aid)
                    wu.writerow([wid, w.get("publication_year"), aid, g(a, "author", "display_name") or a.get("raw_author_name") or "",
                                 sid(g(a, "author", "orcid")), a.get("author_position") or "", bool(a.get("is_corresponding")),
                                 "|".join(sid(i.get("id")) for i in a.get("institutions") or [] if i.get("id")),
                                 "|".join(a.get("countries") or [])])
                    n_aut_linhas += 1
                brutos = a.get("raw_affiliation_strings") or []
                for inst in a.get("institutions") or []:
                    iid = sid(inst.get("id"))
                    if not iid: continue
                    r = insts.setdefault(iid, {"ror": sid(inst.get("ror")), "nome": inst.get("display_name") or "",
                                               "pais": inst.get("country_code") or "", "tipo": inst.get("type") or "",
                                               "n": 0, "texto": ""})
                    r["n"] += 1
                    if not r["texto"] and brutos: r["texto"] = " | ".join(brutos)
            conceitos = [c.get("display_name") for c in (w.get("concepts") or []) if (c.get("level") or 0) <= 1 and c.get("display_name")]
            wa.writerow([
                wid, (w.get("doi") or "").replace("https://doi.org/", ""), w.get("publication_year"), w.get("publication_date"),
                w.get("type"), w.get("language"), (w.get("title") or w.get("display_name") or "").replace("\n", " "),
                resumo(w.get("abstract_inverted_index")).replace("\n", " "),
                sid(pt.get("id")), pt.get("display_name"), sid(g(pt, "subfield", "id")), g(pt, "subfield", "display_name"),
                sid(g(pt, "field", "id")), g(pt, "field", "display_name"), g(pt, "domain", "display_name"),
                "|".join(sid(t.get("id")) for t in (w.get("topics") or [])),
                "|".join(k.get("display_name") or "" for k in (w.get("keywords") or [])),
                "|".join(conceitos),
                sid(src.get("id")), src.get("display_name"), src.get("issn_l"), src.get("type"),
                g(w, "open_access", "oa_status"), g(w, "open_access", "is_oa"),
                w.get("cited_by_count"), w.get("fwci"), len(auth), len(insts), "|".join(sorted(paises)),
                "|".join(i for i, r in insts.items() if r["pais"] == "BR"),
            ])
            for iid, r in insts.items():
                wi.writerow([wid, w.get("publication_year"), iid, r["ror"], r["nome"], r["pais"], r["tipo"], r["n"], r["texto"]])
                n_inst_linhas += 1
    fa.close(); fi.close(); fu.close()
    return {"lidos": n_lidos, "artigos": len(vistos), "artigo_instituicao": n_inst_linhas, "artigo_autor": n_aut_linhas}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bruto", required=True); ap.add_argument("--saida", required=True)
    a = ap.parse_args()
    os.makedirs(a.saida, exist_ok=True)
    man = json.load(open(os.path.join(a.bruto, "manifesto.json"), encoding="utf-8"))
    res, erro = {}, False
    for ano, p in sorted(man["particoes"].items()):
        if not p.get("completo"):
            print(f"{ano}: particao incompleta no bruto, pulada"); erro = True; continue
        arq = os.path.join(a.bruto, p["arquivo"])
        if not os.path.exists(arq) and os.path.exists(arq + ".gz"): arq += ".gz"
        r = processar(arq, ano, a.saida)
        r["coletado_no_manifesto"] = p["coletado"]
        r["confere"] = r["lidos"] == p["coletado"]
        erro |= not r["confere"]
        res[ano] = r
        print(f"{ano}: {r['lidos']} lidos | {r['artigos']} artigos unicos | {r['artigo_instituicao']} artigo x instituicao | {r['artigo_autor']} artigo x autor | confere: {r['confere']}")
    # anos que não estão neste bruto continuam no resumo (atualização só de alguns anos)
    arq_resumo = os.path.join(a.saida, "resumo_base_trabalho.json")
    anos = json.load(open(arq_resumo, encoding="utf-8")).get("anos", {}) if os.path.exists(arq_resumo) else {}
    anos.update(res)
    json.dump({"filtro": man.get("filtro"), "anos": dict(sorted(anos.items()))}, open(arq_resumo, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    if erro: sys.exit(2)


if __name__ == "__main__":
    main()
