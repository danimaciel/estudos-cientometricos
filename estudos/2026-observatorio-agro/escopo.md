# Agrociência Brasil | escopo e arquitetura

Versão 1, 6 de dezembro de 2026. Documento de trabalho: as seções 8 e 9 listam o que ainda falta decidir.

## 1. O que é

Um ambiente simples de consulta à produção científica agrícola do Brasil, com o mundo como referência. Mostra o
que se pesquisa, sobre quais produtos, onde, quando e por quem, e compara a ciência com a produção agrícola
medida pelo IBGE. Público principal: pesquisadores e gestores de pesquisa.

Ponto de partida: o projeto v2.0 (rascunho de 12 páginas, usado só como guia) e o que já existe neste repositório
(coleta OpenAlex, dicionário de produtos, localização territorial e o estudo `2026-producao-cientifica-agro`).

## 2. Decisões já tomadas

| Tema | Decisão |
|---|---|
| Fonte | Só OpenAlex. Os dados são CC0 e podem ser guardados, exibidos e redistribuídos, inclusive em serviço novo, sem pedir licença; a citação "Data from OpenAlex (openalex.org), CC0" basta. Embrapa/Redape fica de fora (licença não comercial). |
| Recorte temático | `primary_topic.field.id:11` (Agricultural and Biological Sciences), 2014 até o presente. |
| Brasil | Base completa, artigo a artigo: ao menos uma afiliação no Brasil. |
| Mundo | Só indicadores agregados (país x ano x produto/subárea). O texto dos artigos do mundo não é guardado. |
| Hospedagem | GitHub e GitHub Pages, sem servidor próprio. |
| Perguntas em linguagem natural | Fase posterior, na linha do iAgro Conversa (Qwen e Gemma). |
| Ligação com o IBGE | Reaproveitar a produção (PAM, PPM, PEVS) do estudo `2026-producao-cientifica-agro` e a classificação de produtos do Censo Agro 2017. |
| Site | No próprio `estudos-cientometricos`, que passou a ser público em 06/12/2026; pasta `site/`, publicado pelo GitHub Actions. |
| Nome | Agrociência Brasil, Observatório da Pesquisa Agropecuária. |

## 3. Tamanho da base (sondagem de 06/12/2026)

Contagens da API da OpenAlex, sem baixar registros. Arquivos em `resultados/sondagem_2026-12-06*.csv`.

| Recorte (2014-2025) | Registros |
|---|---|
| Mundo, field 11, todos os tipos | 7,58 milhões |
| Mundo, field 11, só `article` e `review` | **3,74 milhões** (cerca de 300 mil por ano; 394 mil em 2025) |
| ... desses, com resumo | 2,83 milhões (76%) |
| ... desses, sem país em nenhuma afiliação | 1,11 milhão (30%) |
| Brasil, field 11, `article` e `review` | **205 mil** (171 mil com resumo, 84%) |
| Sobre o Brasil ("Brazil/Brasil" no título ou resumo) com alguma afiliação estrangeira | cerca de 17,7 mil (estimativa grosseira, a conferir) |

O que a sondagem mostra:

1. **O mundo inteiro não cabe no navegador, mas cabe no PC.** 3,74 milhões de artigos equivalem a uns 75 GB em
   JSON bruto (no Brasil foram 21 KB por registro). Coletando só os campos necessários, fica em poucos GB, e o
   que vai para o site são tabelas agregadas de alguns MB.
2. **É preciso filtrar o tipo.** Os `dataset` explodiram (1,1 milhão em 2025 e 2,5 milhões em 2026) e
   dobrariam a base sem serem artigos. Fica valendo o recorte do estudo 1: `article` e `review`.
3. **30% dos artigos do mundo não têm país de afiliação.** Indicadores por país cobrem só 70% do mundo; o site
   precisa mostrar essa cobertura junto de cada número.
4. **Brasil é o 5º país em volume** (205 mil), atrás de China (435 mil), Estados Unidos (287 mil), Índia (248 mil)
   e Indonésia (222 mil).
5. **2026 já tem 419 mil artigos no mundo e 18 mil do Brasil**, ainda incompletos (a OpenAlex indexa com atraso).

## 4. Custo da API

Desde 2026 a OpenAlex cobra o uso da API, com US$ 1 grátis por dia por conta
([preços](https://help.openalex.org/access/pricing/), [custos por operação](https://help.openalex.org/access/example-costs/)):

- listar com filtro: US$ 0,10 por mil chamadas, até 100 registros por página. O US$ 1 diário rende **1 milhão de
  registros por dia**;
- contar com `group_by` numa lista: US$ 0,0001 por chamada (praticamente grátis);
- busca textual (`search`, `title.search`): 10 vezes mais cara.

Consequências:

- **Mundo completo, uma vez: cerca de 4 dias** de cota grátis (3,74 milhões de registros). Viável no PC, com a
  retomada que o `openalex.py` já tem.
- **Indicadores do mundo por país, ano, subárea e tópico saem quase de graça** por `group_by`, sem baixar nada.
- **Atualização mensal:** o filtro "o que mudou desde a data X" é exclusivo de planos pagos. A saída grátis é
  recoletar uma janela móvel (ano corrente e anterior): no Brasil, umas 50 mil linhas (5% da cota de um dia); no mundo, umas 800 mil (menos de 1 dia).
- **Alternativa grátis para o histórico:** o snapshot trimestral completo da OpenAlex (CC0). É grande demais para
  o nosso caso; fica como plano B.

## 5. Como tratar o mundo sem guardar o texto

**Proposta:** coleta enxuta no PC, ano a ano, só com `id`, ano, tipo, título, países das afiliações, tópico
primário, acesso aberto e citações. O PC passa o dicionário de produtos no título (mesma regra do estudo 1:
produto conta como foco só no título) e grava só as tabelas agregadas:

- `mundo_pais_ano_produto` (artigos, inteira)
- `mundo_pais_ano_subarea` e `mundo_pais_ano_topico` (pelo `group_by`, sem coleta)
- `mundo_pais_ano_oa` (acesso aberto) e citações agregadas

O bruto do mundo fica comprimido no PC (e, se couber, numa Release privada), nunca no repositório nem no site.

**O dicionário precisa crescer para o mundo:** hoje tem 52 produtos com termos em português e inglês e nomes
científicos. Para o mundo, o inglês e o nome científico já cobrem a maioria dos títulos, mas faltam culturas
importantes fora do Brasil (centeio, lentilha, grão-de-bico, oliveira, canola, beterraba açucareira e outras,
boa parte delas já na classificação do Censo).

Plano B, mais barato e menos fiel: contar o mundo por produto com `title.search` + `group_by=país` (uma
consulta por produto e sinônimo). Serve para conferir a coleta enxuta, não para substituí-la.

## 6. Arquitetura só com GitHub

```
PC da Daniela (coleta e processamento)            repositório                    GitHub Pages (site)
openalex.py  -> brutos .jsonl.gz (fora do git)    estudos-cientometricos         HTML/CSS/JS estático
produtos, território, IBGE -> base enxuta  --->   dados/base, agregados  --->    painéis, mapas, busca
                                                  (Releases: brutos)             DuckDB-WASM lê Parquet
```

- **Coleta:** no PC (a nuvem não alcança a API) ou em GitHub Actions agendado, com a chave da OpenAlex num
  segredo do repositório. Actions alcança a API; isso permite a atualização mensal sem depender do PC ligado.
- **Base do site:** arquivos Parquet divididos por ano. Brasil: 205 mil artigos com id, DOI, título, ano,
  periódico, produtos, categorias, UF de origem e de aplicação, acesso aberto e citações, estimados em 20 a
  30 MB. Mundo: só agregados (poucos MB).
- **Consultas no navegador:** DuckDB-WASM faz SQL direto sobre os Parquet publicados no Pages, sem servidor.
  Filtros por produto, UF, ano, instituição e a busca por palavra no título funcionam assim.
- **Visual:** ECharts (gráficos) e MapLibre (mapas de UF e, depois, município).
- **Limites do GitHub Pages:** site publicado de até 1 GB, banda mensal flexível de 100 GB, arquivos do
  repositório de até 100 MB ([limites](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)).
  Cabemos com folga se só a base enxuta e os agregados forem publicados.
- **Repositório privado:** o Pages de repositório privado exige plano pago do GitHub e o site fica público de
  qualquer jeito. Ver pergunta 1 na seção 9.

### Perguntas em linguagem natural (fase posterior)

O Pages não roda Qwen nem Gemma. Há dois caminhos, a decidir quando chegarmos lá:

1. **Tudo no navegador:** modelo pequeno (Qwen ou Gemma de 1 a 3 bilhões de parâmetros) via WebGPU, com busca
   sobre a base do site. Continua 100% GitHub, mas o primeiro acesso baixa 1 a 2 GB e a qualidade é limitada.
2. **Usar o motor do iAgro Conversa** como serviço, com o site chamando uma API dele. Melhor resposta, mas sai
   do "só GitHub".

Em qualquer caso, números vêm de SQL sobre a base, nunca do modelo, e toda resposta cita os artigos (DOI/OpenAlex).

## 7. Produtos, território e IBGE

**Produtos:** o dicionário `comum/produtos/produtos.csv` (52 produtos) continua sendo a base. Cada produto ganha
a categoria da classificação do Censo Agro 2017 (124 produtos em 14 categorias, adaptada da CPC 2.1, com a
correspondência à PAM). A classificação do Censo cobre só lavouras; para pecuária, aquicultura e silvicultura
(bovinos, leite, frango, mel, eucalipto e outros que já estão no dicionário) proponho categorias pela própria
CPC 2.1 (divisões 02 e 03 e a parte de aquicultura da 04). Um artigo pode ter vários produtos; a categoria segue
o uso principal (milho forrageiro em Forrageiras), mas a busca por "milho" também o encontra.

**Território, Brasil:** mantemos os dois papéis do estudo 1, já prontos:

- **origem**: UF da afiliação (97,7% dos artigos), e município da instituição a partir da cidade já registrada
  em `comum/territorio/instituicoes_br.csv`;
- **aplicação**: UF, região, bioma ou "Cidade, UF" citados no título e resumo (26% explícita).

O rascunho separa "onde a pesquisa foi feita" de "território investigado". Proponho não separar: no título e
resumo os dois raramente se distinguem com segurança, e a validação custaria muito.

**Território, mundo:** só país da afiliação.

**IBGE:** a produção por produto, UF e ano (PAM, PPM, PEVS) do estudo 1 entra no ambiente "ciência x produção"
(publicações por R$ 1 bilhão produzido, participação na ciência menos participação na produção, IACP). A coleta do
IBGE ainda está pendente no estudo 1; o observatório usa o mesmo arquivo, sem coleta própria.

## 8. Fases

| Fase | Entrega | Depende de |
|---|---|---|
| 1 | Este escopo e a sondagem | concluída |
| 2 | Base Brasil do site: Parquet enxuto a partir do estudo 1, produtos com categorias do Censo/CPC | nada novo |
| 3 | Protótipo no Pages: visão geral, produtos, mapa por UF (origem e aplicação), busca por título | fase 2 e pergunta 1 |
| 4 | Mundo: coleta enxuta (4 dias de cota) e agregados; Brasil x mundo (participação, RCA) | dicionário ampliado |
| 5 | Ciência x produção (IBGE) | coleta IBGE do estudo 1 |
| 6 | Atualização mensal por GitHub Actions | fases 2 a 4 |
| 7 | Município de origem e aplicação; métodos de pesquisa | validação manual |
| 8 | Perguntas em linguagem natural | escolha do caminho (seção 6) |

Fica de fora por enquanto, do rascunho: tópicos e métodos por PLN próprio (usamos os tópicos da OpenAlex),
redes de coautoria e indicadores de emergência temática. Entram depois, se fizer falta.

## 9. Perguntas em aberto

1. **Onde fica o site.** Decidido em 06/12/2026: no próprio `estudos-cientometricos`, tornado público, na pasta
   `site/`.
2. **Categorias para pecuária, aquicultura e silvicultura.** Decidido em 06/12/2026: quatro categorias pela CPC
   2.1, em `comum/produtos/categorias.csv`.
3. **Nome.** Decidido em 06/12/2026: Atlas da Ciência Agrícola. Trocado em 23/12/2026 por Agrociência Brasil, Observatório
   da Pesquisa Agropecuária, porque há outros serviços semelhantes chamados Atlas.
