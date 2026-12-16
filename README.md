# Estudos cientométricos

Repositório para guardar, num só lugar, estudos que cruzam a produção científica (OpenAlex) com dados
territoriais, produtivos e econômicos (IBGE, comércio exterior e outros). Cada estudo tem sua pasta; o que se
repete entre estudos fica em `comum/`, para o próximo estudo já começar com a base pronta.

## Estrutura

```
comum/                 funções e dicionários reutilizáveis
  openalex/            coleta na API da OpenAlex (contar antes, conferir depois, retomar)
  ibge/                coleta no SIDRA/IBGE (PAM, PPM, PEVS, Censo Agro)
  produtos/            dicionário de produtos agrícolas (termos pt/en para achar o produto no texto)
  territorio/          localização das afiliações (UF, região, município)
  inpi/                microdados de patentes do INPI (BADEPI)
estudos/
  <ano>-<tema>/        um estudo: README (pergunta, hipótese, método), estado.md, config/, scripts/,
                       dados/ (fora do git), figuras/
```

## Convenções

- Textos em português, sem travessão (usar "-" ou "|").
- Dados brutos e processados não vão para o git (`dados/raw/`, `dados/processed/`). Vão `config/`, scripts,
  figuras finais e o `estado.md` de cada estudo, que registra o que foi coletado, quando e com que filtro.
- Todo número publicado sai de um arquivo gerado por script, nunca digitado à mão.
- Chaves de API ficam em `.Renviron` (fora do git) e nunca são impressas.
- Contagens da OpenAlex mudam com o tempo: registre a data de cada coleta e não compare coletas de datas
  diferentes sem avisar.

## Estudos

| Pasta | Pergunta | Situação |
|---|---|---|
| [`estudos/2026-producao-cientifica-agro`](estudos/2026-producao-cientifica-agro) | A produção científica agrícola se reflete nos produtos de maior produção ou exportação do Brasil? | em andamento |
| [`estudos/2026-observatorio-agro`](estudos/2026-observatorio-agro) | Ambiente de consulta à ciência agrícola do Brasil e do mundo (OpenAlex, GitHub Pages) | escopo |

## Projetos relacionados (fora deste repositório)

- `danimaciel/apc_agro`: acesso aberto e APC na pesquisa agrícola brasileira (OpenAlex, field 11, afiliação BR,
  2014-2024, 193.202 artigos). Os dados brutos de 2014-2024 de lá são reaproveitados aqui só para leitura.
