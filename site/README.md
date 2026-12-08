# site/

Protótipo do Atlas da Ciência Agrícola, publicado no GitHub Pages pelo workflow `.github/workflows/site.yml`
a cada push no `main` que mude o site ou a base.

- Duas páginas: `index.html`, a capa, com o Pergunte ao Atlas (`pergunte.js`, `numeros.js` e `llm-worker.js`), e
  `indicadores.html` (indicadores e mapa, `app.js`), com partes comuns em `base.js`. `pergunte.html` só redireciona
  para a capa, para não quebrar links antigos. Os filtros passam de uma página para a outra pelo endereço (`?categoria=&produto=&de=&ate=`).
  A página de indicadores não baixa nada da busca.
- Página estática (HTML, CSS e JavaScript), sem servidor. As consultas rodam no navegador com DuckDB-WASM sobre
  `dados/brasil/artigos.parquet`, copiado de `estudos/2026-observatorio-agro/dados/site/brasil/` no build.
- Gráficos com ECharts. Mapa em grade de UFs (sem arquivo geográfico).
- Bibliotecas carregadas do jsDelivr; o DuckDB baixa a extensão de Parquet de extensions.duckdb.org na primeira
  consulta.

Para testar localmente, monte a mesma pasta que o workflow monta e sirva com `python -m http.server`.
