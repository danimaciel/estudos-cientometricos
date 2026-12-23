# site/

Versão beta do Agrociência Brasil, Observatório da Pesquisa Agropecuária, publicado no GitHub Pages pelo workflow `.github/workflows/site.yml`
a cada push no `main` que mude o site ou a base.

- Duas páginas: `index.html` (capa com o campo de pergunta, `pergunte.js`, `assistente.js`, `glossario.js` e `numeros.js`) e `indicadores.html` (indicadores, `app.js`), com
  partes comuns em `base.js`. `pergunte.html` só redireciona para a capa. Os filtros passam de uma página para a outra pelo endereço (`?categoria=&produto=&de=&ate=`).
  O assistente de perguntas é um chat lateral (`chat.js`, botão fixo no canto de todas as páginas, inclusive as "em números"), como o do Café em Números:
  `assistente.js` lê a pergunta por regras e sinônimos e responde com consultas na base; assuntos viram busca de
  palavras no título (português e inglês, pelo glossário de `glossario.js`). Não chama nenhum serviço externo.
- Página estática (HTML, CSS e JavaScript), sem servidor. As consultas rodam no navegador com DuckDB-WASM sobre
  `dados/brasil/artigos.parquet`, copiado de `estudos/2026-observatorio-agro/dados/site/brasil/` no build.
- Gráficos com ECharts. Mapa em grade de UFs (sem arquivo geográfico).
- Bibliotecas carregadas do jsDelivr; o DuckDB baixa a extensão de Parquet de extensions.duckdb.org na primeira
  consulta.

- Páginas "em números", geradas no build por `estudos/2026-observatorio-agro/scripts/04_paginas_em_numeros.py`: uma por
  produto (`produto/cafe/`) e uma por UF (`uf/ba/`), em HTML estático com link próprio e imagem de 1200 x 630 para redes
  sociais (`cartao.jpg`, fontes em `comum/fontes/`), mais o índice `em-numeros.html`. Saem de novo a cada atualização da base.
- Patentes (painel e páginas em números): `dados/brasil/patentes.parquet` e
  `patente_depositante.parquet`, copiados de `estudos/2026-observatorio-agro/dados/site/brasil/` no build e gerados por
  `estudos/2026-observatorio-agro/scripts/05_patentes_site.py` a partir dos microdados do INPI (`comum/inpi/`).
- Destaque do mês na capa (`destaque.js`, lê `dados/destaques.json`). Para escolher o destaque de um mês, acrescente uma
  linha em `destaques.csv` (`mes` como 2027-01, `pagina` como produto/soja ou uf/ba, `texto` opcional). Nos meses sem
  linha, a capa gira entre os 12 produtos mais estudados.

Para testar localmente, monte a mesma pasta que o workflow monta e sirva com `python -m http.server`.
