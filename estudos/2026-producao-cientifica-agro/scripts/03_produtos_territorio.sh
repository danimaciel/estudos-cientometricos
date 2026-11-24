#!/usr/bin/env bash
# Produto agrícola e localização (origem e aplicação) de cada artigo, a partir da base de trabalho.
# Roda em qualquer máquina com o repositório (não precisa dos brutos nem de rede).
set -euo pipefail
EST="estudos/2026-producao-cientifica-agro"
mkdir -p "$EST/dados/derivados"
python -I comum/produtos/identificar.py --base "$EST/dados/base" --saida "$EST/dados/derivados/artigo_produto.csv.gz"
python -I comum/territorio/localizar.py --base "$EST/dados/base" --saida "$EST/dados/derivados"
