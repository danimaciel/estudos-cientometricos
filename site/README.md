# site/

Protótipo do Atlas da Ciência Agrícola, publicado no GitHub Pages pelo workflow `.github/workflows/site.yml`
a cada push no `main` que mude o site ou a base.

- Página estática (HTML, CSS e JavaScript), sem servidor. As consultas rodam no navegador com DuckDB-WASM sobre
  `dados/brasil/artigos.parquet`, copiado de `estudos/2026-observatorio-agro/dados/site/brasil/` no build.
- Gráficos com ECharts. Mapa em grade de UFs (sem arquivo geográfico).
- Bibliotecas carregadas do jsDelivr; o DuckDB baixa a extensão de Parquet de extensions.duckdb.org na primeira
  consulta.

Para testar localmente, monte a mesma pasta que o workflow monta e sirva com `python -m http.server`.
