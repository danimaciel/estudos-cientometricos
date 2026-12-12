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
  Em ambientes onde `gh release download` não funciona; baixe cada arquivo pela API REST:
  `gh api repos/danimaciel/estudos-cientometricos/releases/tags/dados-brutos-2026-11-24 --jq '.assets[] | [.id,.name] | @tsv'`
  e depois `gh api -H "Accept: application/octet-stream" repos/danimaciel/estudos-cientometricos/releases/assets/<id> > <nome>`.

- Tabelas territoriais de referência em `comum/territorio/` (commit c6a61d2): 1.211 de 1.212 instituições BR
  com UF (99,9996% dos pares artigo x instituição), 156 multicampi, 42 em várias UFs; municípios e UFs do IBGE;
  43 unidades da Embrapa.
- Produto e território de cada artigo (`scripts/03_produtos_territorio.sh`, derivados em `dados/derivados/`,
  resumo em `resultados/`, `scripts/04_resumo_produtos_territorio.py`):
  - **Produto** (52 produtos, `comum/produtos/produtos.csv`): 129.572 artigos citam algum produto (47,2%) e
    93.488 têm o produto no título (foco). Leitura minha de 60 títulos sorteados: 58 corretos; os erros (maca
    peruana lida como maçã, caju em nome de comunidade) foram corrigidos no dicionário. Palavras-chave da
    OpenAlex não contam como foco, porque são automáticas e trazem termos de passagem.
  - **Origem**: 268.269 artigos (97,7%) com ao menos uma UF. 10.850 pares de instituições em várias UFs ficaram
    sem UF por falta de pista no texto da afiliação.
  - **Aplicação**: 61.561 artigos (22,4%) citam UF no título ou resumo; 35.290 citam bioma. Conferi 20
    municípios sorteados: 20 corretos.
  - **Atualização (noite de 24/11)**, aprovada pela Daniela: aplicação agora também reconhece "Cidade, UF"
    ("Viçosa, MG", "Areia – PB"; 15 de 15 corretos numa amostra) e região ("Nordeste brasileiro", arquivo
    `artigo_regiao_aplicacao.csv.gz`); bioma também nas palavras-chave. Base toda: 26,0% com UF, 28,9% com UF
    ou região, 13,8% com bioma.
  - **Recorte de tipo**: só `article` e `review` (205.577 de 274.600), decisão de 24/11. Nesse recorte,
    71.919 artigos têm produto no título; 17.324 (24%) com UF de aplicação **explícita** e 71.379 (99%) com a
    **inferida** (explícita ou, na falta, UF de origem). O modelo usa as duas, como robustez.
  - Primeira leitura (sem teste): a origem se concentra em SP e MG para quase todos os produtos, enquanto a
    aplicação acompanha mais onde o produto é produzido (soja: PR, RS, MT, GO; algodão: MT, PB, BA).

## Próximos passos

1. ~~Coletar a produção no IBGE (PAM, PPM, PEVS) por UF e ano~~ (feito em 05/12, 2014-2025). Decidir se entra
   exportação (Comex Stat) e como tratar os rebanhos, que não têm valor no IBGE.
2. Cruzar produção x artigos por produto e UF, visualizações, e o modelo.

## 2026-12-04

- **Complemento SBERT testado e descartado.** Modelo `paraphrase-multilingual-MiniLM-L12-v2`, só nos 133.658
  artigos article/review sem produto no título; cada produto representado pela média de 300 artigos-foco com o
  nome do produto apagado. Rodou no PC da Daniela (1h34, CPU). Validação com 3.007 artigos-foco de produto
  conhecido (nome apagado): o 1º produto acerta 19%; mesmo nos 20% com maior margem sobre o 2º, acerta 40%, e
  nenhum corte chega a 90% (`resultados/sbert_avaliacao.json`). Entre os candidatos, os produtos mais atribuídos
  foram borracha (20 mil) e guaraná (10 mil), sinal de ruído. Lendo 20 candidatos de nota alta, cerca de metade
  era do produto certo, e quase todos esses tinham termos que faltam no dicionário (vacas, abelhas,
  apicultores, pescado). **Decisão: produtos seguem só pelo dicionário.** As notas ficam em
  `dados/derivados/sbert_candidatos.csv.gz` e `sbert_validacao.csv.gz`, para consulta.

## 2026-12-05

- **Dicionário completado** com termos que a leitura dos candidatos do SBERT mostrou faltarem (pedido da Daniela):
  - bovinos: vaca(s)/cow(s), touro/bull, bezerro/calf/calves, bovine, búfalos (bubal-, buffal-). Artigos de
    vaca leiteira passam a contar também em bovinos (multirrótulo).
  - mel: apicultores (antes só "apicultura"), meliponicultura, apiários, abelhas africanizadas. Ficaram de fora
    própolis, "honey bees" e "abelhas sem ferrão" soltos: na amostra traziam farmacologia e ecologia de
    polinizadores, não produção de mel.
  - aquicultura: fish farm/culture, cultivo/criação de peixes, tanques-rede, aquaponia, pacu, tambacu, pirarucu.
    "Pescado" ficou de fora: é pesca de captura, que a PPM (aquicultura) não mede.
- Recorte article/review: artigos com produto no título passam de 71.919 para 73.625. Bovinos 6.449 -> 9.565,
  mel 1.285 -> 1.401, aquicultura 2.226 -> 2.606; demais produtos sem mudança. Amostras lidas: 12 de 12 em
  bovinos, 12 de 12 em aquicultura, 19 de 20 em mel corretos.

- **Produção do IBGE coletada** (`scripts/06_coleta_ibge.py`, `07_producao_produto_uf.py`, `08_conferencia_ibge.py`),
  no PC da Daniela às 19h16 (Brasília). PAM 2025 já está publicada, então a série vai de 2014 a 2025, igual à dos
  artigos. Tabelas: PAM 5457, PPM 74 (leite, ovos, mel), PPM 3940 (aquicultura), PPM 3939 (rebanhos), PEVS 289
  (extração vegetal) e 291 (silvicultura). Brasil, Grandes Regiões e UFs, já agregados pelo IBGE.
  - Brutos em `dados/ibge/sidra_*.csv.gz` (1,7 MB); produto x território x ano em
    `dados/ibge/producao_produto_territorio_ano.csv.gz` (20.528 linhas, 52 produtos); categorias usadas em
    `dados/ibge/categorias_por_produto.csv`; mapa produto -> categorias em `config/ibge_produtos.csv`.
  - **Medida**: valor da produção em mil reais correntes (sem deflacionar). Para as lavouras vão também
    quantidade e área colhida.
  - **Rebanhos sem valor**: bovinos, suínos, frango, ovinos e caprinos têm só efetivo em cabeças (PPM 3939); a
    PPM não publica valor dos rebanhos. Leite, ovos, mel e aquicultura têm valor.
  - Somas de categorias: café só o total (sem somar arábica e canephora); citros = laranja + limão + tangerina;
    algodão herbáceo + arbóreo; bovinos + bubalinos; erva-mate, castanha de caju e açaí = cultivo (PAM) +
    extrativismo (PEVS); eucalipto e pinus = carvão + lenha + tora (eucalipto também folha; resina fica fora).
  - Quebra de série: a PAM só pesquisa açaí cultivado a partir de 2015; em 2014 o açaí é só o extrativo.
  - Conferência refeita a partir dos brutos: 20.528 valores batem, nenhum sigilo (X) nos níveis Brasil e UF, e
    a soma das UFs bate com o Brasil em todos os produtos e anos. Acre não aparece na PEVS 291 (silvicultura).
