"""Vetores do "Pergunte ao Atlas": um vetor por artigo (título e resumo), modelo multilingual-e5-base.

Mesmo modelo da busca do iAgro Conversa; no navegador, a pergunta é codificada pelo Xenova/multilingual-e5-base
(transformers.js) com o prefixo "query: ". Os artigos seguem a ordem de artigos.parquet (ano, id), e a linha i do
vetor é a coluna `linha` = i da base do site.

Roda no PC (precisa do Hugging Face e de sentence-transformers). Retoma de onde parou. Uso, da raiz do repositório:

    python -I estudos/2026-observatorio-agro/scripts/02_vetores_pergunte.py --amostra 2000   # teste de tempo
    python -I estudos/2026-observatorio-agro/scripts/02_vetores_pergunte.py                  # base inteira

Saída em estudos/2026-observatorio-agro/dados/pergunte/ (fora do git; vai para uma Release):
    info.json        n, dim, bloco, escala, media, modelo, primeiro e último id
    bits.bin         n x 96 bytes: sinal de (vetor - media), para a triagem rápida
    vet/NNN.bin      blocos de `bloco` linhas x 768 int8 (vetor / escala), para reordenar os candidatos
"""
import argparse
import glob
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd

RAIZ = Path(__file__).resolve().parents[3]
BASE = RAIZ / "estudos/2026-producao-cientifica-agro/dados/base"
SAIDA = RAIZ / "estudos/2026-observatorio-agro/dados/pergunte"
PARCIAL = SAIDA / "_parcial"
MODELO = "intfloat/multilingual-e5-base"
BLOCO = 4096


def textos():
    partes = []
    for f in sorted(glob.glob(str(BASE / "artigos_*.csv.gz"))):
        d = pd.read_csv(f, usecols=["id", "ano", "tipo", "titulo", "resumo"], dtype=str)
        partes.append(d[d["tipo"].isin(["article", "review"])])
    d = pd.concat(partes)
    d["ano"] = d["ano"].astype(int)
    d = d.sort_values(["ano", "id"]).reset_index(drop=True)
    tit = d["titulo"].fillna("").str.strip()
    res = d["resumo"].fillna("").str.strip().str.slice(0, 1500)
    d["texto"] = "passage: " + tit + ". " + res
    return d[["id", "texto"]]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--amostra", type=int, default=0, help="só mede o tempo com N artigos")
    ap.add_argument("--lote", type=int, default=64)
    ap.add_argument("--tokens", type=int, default=128, help="tamanho máximo do texto em tokens")
    a = ap.parse_args()

    from sentence_transformers import SentenceTransformer

    d = textos()
    print(f"{len(d)} artigos", flush=True)
    modelo = SentenceTransformer(MODELO, device="cpu")
    modelo.max_seq_length = a.tokens

    if a.amostra:
        t0 = time.time()
        modelo.encode(d["texto"].iloc[: a.amostra].tolist(), batch_size=a.lote, normalize_embeddings=True)
        seg = time.time() - t0
        print(f"amostra de {a.amostra}: {seg:.0f} s; estimativa para {len(d)}: {seg / a.amostra * len(d) / 3600:.1f} h")
        return

    PARCIAL.mkdir(parents=True, exist_ok=True)
    nblocos = (len(d) + BLOCO - 1) // BLOCO
    t0 = time.time()
    for b in range(nblocos):
        arq = PARCIAL / f"{b:03d}.npy"
        if arq.exists():
            continue
        lote = d["texto"].iloc[b * BLOCO:(b + 1) * BLOCO].tolist()
        v = modelo.encode(lote, batch_size=a.lote, normalize_embeddings=True).astype(np.float32)
        np.save(arq, v)
        print(f"bloco {b + 1}/{nblocos} ({(time.time() - t0) / 60:.0f} min)", flush=True)

    v = np.concatenate([np.load(PARCIAL / f"{b:03d}.npy") for b in range(nblocos)])
    assert len(v) == len(d)
    media = v.mean(axis=0)
    bits = np.packbits((v - media) > 0, axis=1)
    escala = float(np.abs(v).max() / 127)
    q = np.clip(np.round(v / escala), -127, 127).astype(np.int8)

    (SAIDA / "vet").mkdir(parents=True, exist_ok=True)
    bits.tofile(SAIDA / "bits.bin")
    for b in range(nblocos):
        q[b * BLOCO:(b + 1) * BLOCO].tofile(SAIDA / "vet" / f"{b:03d}.bin")
    info = {"n": int(len(v)), "dim": int(v.shape[1]), "bloco": BLOCO, "escala": escala,
            "media": [round(float(x), 6) for x in media], "modelo": MODELO,
            "consulta": "Xenova/multilingual-e5-base (q8), prefixo 'query: '",
            "texto": f"passage: título. resumo, até {a.tokens} tokens",
            "primeiro_id": d["id"].iloc[0], "ultimo_id": d["id"].iloc[-1]}
    (SAIDA / "info.json").write_text(json.dumps(info, ensure_ascii=False), encoding="utf-8")
    print(f"pronto: {len(v)} vetores, {(time.time() - t0) / 60:.0f} min")


if __name__ == "__main__":
    main()
