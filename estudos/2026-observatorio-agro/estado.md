# Estado do capítulo

## 2026-12-06

- Capítulo aberto. Escopo e arquitetura em `escopo.md`.
- Sondagem na API da OpenAlex (só contagens, sem coleta), arquivos em `resultados/sondagem_2026-12-06*.csv`:
  field 11, `article` e `review`, 2014-2025: 3.735.757 no mundo (30% sem país de afiliação) e 205.294 com
  afiliação brasileira. Os `dataset` do field 11 cresceram para 1,1 milhão em 2025 e 2,5 milhões em 2026 e ficam
  fora do recorte.
- Decisões: site num repositório público próprio (`atlas-ciencia-agricola`), só com base enxuta e agregados;
  nome Atlas da Ciência Agrícola; 18 categorias de produto (14 do Censo Agro 2017 e 4 pela CPC 2.1 para
  criações, produtos de origem animal, aquicultura e silvicultura), em `comum/produtos/`.
