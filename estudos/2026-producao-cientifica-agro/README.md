# Produção científica agrícola x produção e exportação

## Pergunta

A produção científica agrícola se reflete nos produtos de maior exportação nacional, ou mesmo de maior produção?

## Hipótese

Onde a agricultura nacional tem destaque é justamente onde a PD&I agrícola mais produziu.

## Dados

| Fonte | Recorte | Uso |
|---|---|---|
| OpenAlex | `primary_topic.field.id:11` (Agricultural and Biological Sciences), afiliação BR, 2014-2025 | produção científica por produto, origem e aplicação |
| apc_agro | mesmo filtro, 2014-2024, 193.202 artigos (coleta de 2026) | reaproveitado só para leitura |
| IBGE/SIDRA | PAM 5457, PPM 74, 3940 e 3939, PEVS 289 e 291; Brasil, regiões e UF, 2014-2025 | valor da produção (efetivo nos rebanhos) |
| Comex Stat (MDIC) | exportação por NCM, mesmos anos | exportação (a confirmar se entra) |

## Método

1. **Corpus OpenAlex.** Atualizar até 2025: coletar 2025 e sondar 2014-2024 para ver quanto a base mudou desde a
   coleta do apc_agro. Se a diferença for pequena, reaproveitar; se não, recoletar tudo nesta pasta.
2. **Produto agrícola de cada artigo.** Dicionário `comum/produtos/produtos.csv` sobre título, resumo e
   palavras-chave (e conceitos/tópicos da OpenAlex como apoio). Validar numa amostra antes de usar.
3. **Origem territorial.** UF/região das instituições dos autores (afiliação), pelo método do apc_agro
   (OpenAlex > ROR > UF). Ver `comum/territorio/`.
4. **Aplicação territorial.** Para onde o estudo é: menções a UF, bioma, região ou município no título e resumo.
5. **Produção (IBGE).** Valor da produção por produto, UF e ano (`scripts/06` a `08`); rebanhos só com efetivo.
6. **Cruzamento e visualizações.** Artigos por produto x produção/valor/exportação; por UF (origem e
   aplicação); evolução 2014-2025.
7. **Regressão.** Unidade: produto x UF x ano (ou produto x ano). Variável de controle a decidir.

## Decisões em aberto

- Confirmar o field 11 como recorte (e se entram artigos com o produto em tópico secundário).
- Exportação entra (Comex Stat) ou o estudo fica só com produção?
- Unidade da regressão e variável de controle (candidatas: valor da produção defasado, área colhida, número de
  instituições de pesquisa na UF, investimento público em P&D).
- Contagem de artigos: inteira (um artigo conta para cada UF) ou fracionada.

## Pastas

`config/` filtros e tabelas da coleta | `scripts/` numerados na ordem de execução | `dados/raw`, `dados/processed`
(fora do git) | `figuras/` | `estado.md` o que já foi feito.
