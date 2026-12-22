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
- Base do Brasil para o site (`scripts/01_base_site_brasil.py`, saída em `dados/site/brasil/`), a partir da base de
  trabalho e dos derivados do estudo 2026-producao-cientifica-agro, sem coleta nova:
  - `artigos.parquet` (13,9 MB): 205.577 article/review, sem resumo; listas de produtos e categorias (só produto
    no título: 73.625 artigos), UF de origem (203.376), UF de aplicação explícita (52.498), região e bioma.
  - `artigo_instituicao.parquet` (3,0 MB): 388.429 pares artigo x instituição brasileira, com cidade e UF da
    sede (instituições multicampi ficam na UF da sede; a UF de origem do artigo, em `artigos.parquet`, já trata
    os campi).
  - Categorias com mais artigos: Criações (19.626), Cereais (11.681), Frutas (9.241), Produtos de origem animal
    (8.588), Oleaginosas (8.125).
- Repositório tornado público pela Daniela; o site fica nele (pasta `site/`), em vez de um repositório separado.
- Protótipo do site (`site/`): filtros de categoria, produto e período; números-resumo; artigos por ano; ranking por
  categoria, produto ou periódico; mapa em grade das UFs (origem e aplicação); busca por palavra no título. Consultas
  no navegador com DuckDB-WASM sobre o Parquet. Publicação pelo workflow `.github/workflows/site.yml`.
- Visual na linha do iAgro Conversa (cabeçalho verde, Fraunces e Inter, paleta verde).
- "Pergunte ao Atlas" (`site/pergunte.js`), mesmo motor do iAgro Conversa: busca semântica com multilingual-e5-base
  (vetores dos artigos calculados no PC por `scripts/02_vetores_pergunte.py`; a pergunta é codificada no navegador
  pelo transformers.js), triagem por bits e reordenação pelos vetores int8, respeitando os filtros do painel; os
  resumos dos 6 artigos escolhidos vêm da API da OpenAlex na hora; a resposta é escrita no navegador pela WebLLM
  (Gemma 2 2B, Gemma 3 1B, Qwen 2.5 3B ou 7B) citando os artigos. Os vetores ficam na Release `pergunte-vetores`
  (`pergunte.tar.gz`), baixada pelo workflow do site. `artigos.parquet` ganhou a coluna `linha` (posição do vetor).
- Site separado em duas páginas (pedido da Daniela): Indicadores (`index.html`) e Pergunte (`pergunte.html`), com abas
  no cabeçalho e os filtros levados pelo endereço; o painel deixou de baixar os vetores e o modelo de busca.

## 2026-12-16

- Patentes no Atlas ("Da ciência à patente"). Fonte: microdados de patentes da BADEPI v12 do INPI (2000 a 2025,
  pacote de 123 MB baixado em 16/12/2026 por `comum/inpi/badepi.py`; os Parquet brutos ficam fora do git).
- `scripts/05_patentes_site.py` grava em `dados/site/brasil/`: `patentes.parquet` (14.087 pedidos com classe IPC
  A01, A23K, A23N ou C05 e ao menos um depositante no Brasil; 7.376 de 2014 a 2025; 1.920 com produto no título)
  e `patente_depositante.parquet` (pessoas jurídicas pela raiz do CNPJ, pessoas físicas sem nome), mais
  `patentes_resumo.json`. 151 depositantes ligados a instituições da OpenAlex (122 pelo nome, 29 pela lista
  `comum/inpi/depositante_openalex.csv`).
- Site: seção "Da ciência à patente" no painel de indicadores (artigos e pedidos por ano, áreas técnicas, quem pede
  patente e quanto publica, lista de pedidos com busca no Google Patents), mapa por UF do depositante e bloco de
  patentes nas páginas em números de produto e de UF.
- Limites: os pedidos ficam 18 meses em sigilo, então 2024 e 2025 estão incompletos (2025 tem 208 pedidos). O
  produto só aparece quando está no título do pedido, o que é raro em patentes (soja tem 53 pedidos no total).
- LGPD (pedido da Daniela, mesmo dia): pessoas físicas e firmas individuais saem pelo nome. Além do tipo F do INPI,
  passam a contar como pessoa física os depositantes marcados como PJ com CPF, os MEI (nome com CPF) e os nomes de
  firma sem marca de empresa ou instituição. A chave de PJ só usa CNPJ de 14 dígitos (antes, um CPF de PJ mal
  marcado podia virar chave). 2.171 depositantes PJ pelo nome. Citação "INPI, BADEPI v12, baixada em 16/12/2026" e
  aviso de que o Atlas não tem endosso do INPI no painel, nas páginas em números e no Sobre.

## 2026-12-20

- Atualização automática pela OpenAlex (pedido da Daniela: algo que rode uma ou duas vezes por mês). Workflow
  `atualizacao-atlas.yml`, dia 5 de cada mês, descrito no README. Sondagem do dia: o recorte tem 26.102 registros
  de 2026 (19.131 article/review) e os anos antigos cresceram desde a coleta de novembro (2014: 18.077 para 19.515).
- O período do site deixou de ser fixo em 2014-2025: o painel, o Pergunte e as páginas em números leem o primeiro e o
  último ano da base, e `resumo.json` marca o ano corrente como parcial. As patentes seguem com o período da BADEPI.
