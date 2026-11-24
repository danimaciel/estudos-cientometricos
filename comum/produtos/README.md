# comum/produtos

`produtos.csv`: dicionário inicial de produtos agrícolas, com termos em inglês e português para achar o produto
no título, resumo e palavras-chave dos artigos, e a pesquisa do IBGE onde está a produção.

- `termos_en`, `termos_pt`: termos separados por `|`, comparados em minúsculas e por palavra inteira.
- `padrao_nome_ibge`: expressão aplicada ao nome do produto que a API do SIDRA devolve (os códigos mudam entre
  anos, então não fixamos código). **Conferir cada padrão contra a API na primeira coleta.**

É um ponto de partida: termos ambíguos ("corn", "orange", "citrus", "aves") precisam ser validados numa amostra
de artigos antes de valer como resultado. Exportação (Comex Stat, por NCM) entra numa coluna própria quando o
estudo precisar.
