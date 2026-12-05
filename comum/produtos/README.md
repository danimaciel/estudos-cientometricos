# comum/produtos

`produtos.csv`: dicionário de 52 produtos agrícolas (lavouras temporárias e permanentes, pecuária,
aquicultura, silvicultura e extrativismo), com a pesquisa do IBGE onde está a produção e uma expressão regular
(`regex`) com termos em inglês, português e espanhol, nomes científicos e derivados (por exemplo vinhaça para
cana, queijo para leite).

- `padrao_nome_ibge`: expressão aplicada ao nome do produto que a API do SIDRA devolve (os códigos mudam entre
  anos). **Conferir contra a API na primeira coleta.**
- `citros` junta laranja, limão e tangerina (no IBGE são três produtos).
- Termos ambíguos foram restringidos: "orange" só como fruta ou suco, "lime" fora (é calcário), "pig" sem
  "guinea pig", "egg" só em contexto de postura, "layer" só como galinha poedeira.

`identificar.py --base <base de trabalho> --saida <arquivo.csv.gz>`: multirrótulo, uma linha por artigo x
produto, com menções no título, nas palavras-chave e no resumo. **`foco = 1` quando o produto está no título.**
As palavras-chave da OpenAlex são geradas automaticamente e trazem termos de passagem, por isso não contam
como foco. Roda em paralelo, um processo por ano (cerca de 7 minutos para 274 mil artigos em 4 núcleos).

`complemento_sbert.py` e `calibrar_sbert.py`: teste de complemento por similaridade SBERT para artigos sem
produto no título. No estudo agro (dez/2026) o acerto foi de 19% e o complemento foi descartado; ver
`estudos/2026-producao-cientifica-agro/estado.md`. Leva cerca de 1h30 em CPU para 134 mil artigos.
