#!/usr/bin/env bash
# Atualiza o corpus OpenAlex do estudo ate 2025 (mesmo recorte do apc_agro).
# Rodar a partir da raiz do repositorio, com OPENALEX_API_KEY no ambiente ou num .Renviron.
set -euo pipefail
OA="python -I comum/openalex/openalex.py"
EST="estudos/2026-producao-cientifica-agro"
FILTRO="primary_topic.field.id:11,authorships.institutions.country_code:BR"

mkdir -p "$EST/dados/processed" "$EST/dados/raw/openalex"

# 1) Sondagem 2014-2025 por ano: compara com as contagens da coleta do apc_agro (2014-2024).
$OA sondar --filtro "$FILTRO,publication_year:2014-2025" --agrupar publication_year \
  --saida "$EST/dados/processed/sondagem_por_ano.json"

# 2) Coleta de 2025 (registro completo, uma particao conferida).
$OA coletar --filtro "$FILTRO" --anos 2025 --nome agro_br --destino "$EST/dados/raw/openalex/agro_br"

$OA status --destino "$EST/dados/raw/openalex/agro_br"
