#!/usr/bin/env bash
# Complemento SBERT ao dicionário de produtos (só artigos article/review sem produto no título).
# Precisa de rede na primeira vez (baixa o modelo, ~470 MB) e do pacote sentence-transformers.
# Roda no PC da Daniela; a nuvem do Claude não alcança o Hugging Face.
set -euo pipefail
EST="estudos/2026-producao-cientifica-agro"
python comum/produtos/complemento_sbert.py --base "$EST/dados/base" \
  --produtos "$EST/dados/derivados/artigo_produto.csv.gz" --saida "$EST/dados/derivados"
