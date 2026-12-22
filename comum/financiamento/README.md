# Financiamento

Monitor diário das chamadas que financiam a pesquisa agrícola, direta ou indiretamente, para a página
Financiamento do Atlas (`site/financiamento.html`).

- `monitor.py`: lê as fontes, classifica e atualiza o histórico em
  `estudos/2026-observatorio-agro/dados/site/financiamento/` (`editais.csv`, `eventos.csv`, `fontes.csv`).
  Roda todo dia às 6h e às 18h de Brasília (o GitHub pode atrasar horas) pelo workflow `.github/workflows/financiamento.yml`, que grava o resultado no
  `main` e republica o site. Para rodar à mão: `python3 -I comum/financiamento/monitor.py` (só biblioteca padrão).
- `termos.csv`: expressões regulares de cada classe (direto, indireto, amplo, fora). Editar aqui muda a
  classificação a partir da próxima verificação.
- `manuais.csv`: chamadas incluídas à mão (fontes que o robô ainda não lê). Colunas: titulo, url, financiador,
  ambito (nacional ou internacional), resumo, abertura e prazo (AAAA-MM-DD), valor, classe (opcional).

## Fontes

| Fonte | Como é lida |
|---|---|
| CNPq | página "Chamadas abertas para submissão" (gov.br) |
| CAPES | lista "Editais Abertos" da página Editais e resultados (gov.br) |
| USP (AUCANI) | API do WordPress do escritório internacional, categorias "Edital aberto" e "Oportunidade aberta"; só entra o que é direto ou indireto; prazo e valor procurados no texto |
| Comissão Europeia | API pública de busca do portal Funding & Tenders (Horizonte Europa e outros); só entra o que é direto, e o Cluster 6 entra ao menos como indireto |

Para incluir uma fonte, escreva uma função que devolva a lista de chamadas (titulo, url e, se houver, resumo,
abertura, prazo, valor) e registre-a em `FONTES`.

## Regras do histórico

- Nada é apagado. Uma chamada vencida fica com situação `encerrado`.
- Uma chamada que some da página da fonte vira `encerrado` depois de faltar em 2 verificações seguidas em que a
  fonte respondeu. Se a fonte falhar num dia, nada do que ela já tinha muda, e o erro fica em `fontes.csv`.
- Chamadas que já chegam vencidas na primeira leitura não entram.

## Leitura por modelo de linguagem

As colunas `resumo_ia` e `elegibilidade_ia` estão vazias. A função `enriquecer()` em `monitor.py` é o ponto
para ligar um modelo (por exemplo a API do Claude, com a chave num segredo do GitHub).
