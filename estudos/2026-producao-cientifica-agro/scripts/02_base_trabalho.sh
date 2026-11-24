#!/usr/bin/env bash
# Gera a base de trabalho enxuta (versionada) a partir dos brutos comprimidos.
# Rodar a partir da raiz do repositorio, na maquina onde estao os brutos.
set -euo pipefail
EST="estudos/2026-producao-cientifica-agro"
python -I comum/openalex/openalex.py comprimir --destino "$EST/dados/raw/openalex/agro_br"
python -I comum/openalex/base_trabalho.py --bruto "$EST/dados/raw/openalex/agro_br" --saida "$EST/dados/base"
