# comum/ibge

Coleta no SIDRA (`https://apisidra.ibge.gov.br/values/...`), segundo a skill `ibge`. Tabelas mais usadas:

| Tabela | Pesquisa | Conteúdo | Classificação de produto |
|---|---|---|---|
| 5457 | PAM | área plantada/colhida, quantidade e valor da produção, lavouras | c782 |
| 3939 | PPM | efetivo dos rebanhos | c79 |
| 74 | PPM | produção de origem animal (leite, ovos, mel) | c80 |
| 3940 | PPM | aquicultura, quantidade e valor | c654 |
| 289 | PEVS | extração vegetal | c193 |
| 291 | PEVS | silvicultura | c194 |

Regras: selecionar produtos por expressão sobre o nome que a própria API devolve (códigos mudam entre anos);
`X` é sigilo (vazio, nunca zero), `-` é zero; regiões e UFs vêm já agregadas do SIDRA, nunca somadas de
municípios; municípios pedidos por UF (`n6/in n3 {uf}`); saída em `.csv.gz` com `valor`, `valor_bruto` e
`sigilo`.

Exportação não está no IBGE: vem do Comex Stat (MDIC), por NCM/SH4, e entra em `comum/` quando o primeiro
estudo precisar.

A coleta roda localmente ou no GitHub Actions; alguns ambientes de nuvem não alcançam o IBGE.

Acesso à API em `sidra.py` (função `coletar`), com novas tentativas para 5xx e queda de conexão e conversão
dos símbolos (`X`, `-`, `..`).
