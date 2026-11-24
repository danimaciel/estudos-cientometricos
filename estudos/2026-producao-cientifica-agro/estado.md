# Estado do estudo

## 2026-11-24

- Repositório e estrutura criados. Estudo aberto.
- Sondagem OpenAlex (`primary_topic.field.id:11,authorships.institutions.country_code:BR`): 274.609 registros
  em 2014-2025. Hoje a OpenAlex tem cerca de 20% a mais que a coleta do apc_agro (jul/2026) em quase todos os
  anos (2020 +74%, 2023 +33%, 2024 +42%). Por isso o corpus foi recoletado inteiro aqui, em vez de reaproveitar
  o apc_agro.
- Coleta completa, 12 de 12 partições, no PC da Daniela (2025 às 15h; 2014-2024 de 16h07 a 16h56, horário de
  Brasília). Diferenças de 1 ou 2 registros em 2016, 2017, 2020 e 2022, dentro da tolerância de 0,5%.

| ano | esperado | coletado | MB (.gz) |
|---|---|---|---|
| 2014 | 18.077 | 18.077 | 57,7 |
| 2015 | 19.290 | 19.290 | 61,5 |
| 2016 | 20.414 | 20.412 | 66,8 |
| 2017 | 21.321 | 21.322 | 69,5 |
| 2018 | 23.740 | 23.740 | 76,2 |
| 2019 | 24.499 | 24.499 | 80,0 |
| 2020 | 27.523 | 27.522 | 87,9 |
| 2021 | 23.955 | 23.955 | 80,7 |
| 2022 | 21.353 | 21.352 | 73,0 |
| 2023 | 25.105 | 25.105 | 82,0 |
| 2024 | 23.787 | 23.787 | 80,5 |
| 2025 | 25.545 | 25.545 | 83,5 |
| total | 274.609 | 274.606 | 899 |

- Brutos em `dados/raw/openalex/agro_br/` (fora do git), comprimidos de 5,7 GB para 899 MB, com
  `manifesto.json`, `compressao.json` e `_coleta_log.txt`. Linhas conferidas antes de apagar os `.jsonl`.
- Base de trabalho gerada e versionada em `dados/base/` (commit 2c84923): 274.600 artigos únicos (6 duplicatas
  por id removidas: 2 em 2015, 3 em 2017, 1 em 2021) e 600.906 linhas artigo x instituição; 205 MB em 25
  arquivos `.csv.gz` (maior: artigos_2020, 18 MB). Total lido confere com o manifesto nos 12 anos.
- Brutos completos guardados na Release privada `dados-brutos-2026-11-24` (12 `.jsonl.gz`, manifesto.json,
  compressao.json; sha1 conferidos).

## Onde ficam os dados

- **Base de trabalho**: `dados/base/` no repositório. Qualquer clone já tem.
- **Brutos completos**: PC da Daniela (`dados/raw/openalex/agro_br/`) e Release `dados-brutos-2026-11-24`.
  Numa sessão de nuvem do Claude, `gh release download` não funciona; baixe cada arquivo pela API REST:
  `gh api repos/danimaciel/estudos-cientometricos/releases/tags/dados-brutos-2026-11-24 --jq '.assets[] | [.id,.name] | @tsv'`
  e depois `gh api -H "Accept: application/octet-stream" repos/danimaciel/estudos-cientometricos/releases/assets/<id> > <nome>`.

## Próximos passos

1. Identificar o produto agrícola de cada artigo (`comum/produtos/produtos.csv`), validar numa amostra.
2. Localizar a origem (UF das instituições BR) e a aplicação (local estudado no título/resumo).
3. Coletar a produção no IBGE (PAM, PPM, PEVS) para 2014-2025 e decidir se entra exportação (Comex Stat).
