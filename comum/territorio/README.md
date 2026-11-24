# comum/territorio

Localização territorial das afiliações. Ponto de partida: o método já usado no apc_agro
(`R/48_territorio_extrai_instituicoes.R`, `R/49_territorio_consulta_ror.py`, `R/50_territorio_categoria.R`,
`R/53_territorio_recortes.R`, doc `docs/06_recorte_territorial.md`): instituição da OpenAlex > ROR > UF e
município; para a Embrapa, unidade pelo texto da afiliação (`R/52`).

A ideia é trazer para cá uma versão genérica dessas funções (entrada: registros da OpenAlex; saída: uma linha
por artigo x instituição com UF, região e município), sem mexer no apc_agro.

Distinção que os estudos precisam manter:
- **origem**: onde estão as instituições dos autores (afiliação);
- **aplicação**: para onde o estudo é (local estudado), extraído do título/resumo. Não é a mesma coisa.
