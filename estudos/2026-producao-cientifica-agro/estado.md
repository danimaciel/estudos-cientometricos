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
- Pendente: rodar `openalex.py comprimir` no destino para o manifesto apontar para os `.gz`; gerar a base de
  trabalho enxuta (versionada); backup dos `.gz` numa Release privada.

## Onde ficam os dados

- **Brutos completos**: PC da Daniela (`C:/Users/danie/Projetos R/estudos-cientometricos/.../dados/raw`) e,
  como backup, numa Release privada do repositório.
- **Base de trabalho**: arquivo enxuto com os campos do estudo, versionado no repositório, para trabalhar de
  qualquer lugar.
