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

## Tabelas de referência (geradas em 2026-11-24)

| arquivo | linhas | fonte |
|---|---|---|
| `instituicoes_br.csv` | 1.212 | instituições com `pais == BR` na base de trabalho 2014-2025 (`estudos/2026-producao-cientifica-agro/dados/base/artigo_instituicao_*.csv.gz`) |
| `municipios_ibge.csv` | 5.571 | API de localidades do IBGE (`servicodados.ibge.gov.br/api/v1/localidades/municipios`), baixada em 2026-11-24 |
| `ufs.csv` | 27 | derivada da mesma resposta do IBGE (sigla, nome, região, código) |
| `embrapa_unidades_uf.csv` | 43 | tabela `UNIDADES` de `apc_agro/R/52_embrapa_unidade_uf.py` (validada lá em out/2026), copiada só lendo |

### instituicoes_br.csv

Colunas: `instituicao_id` (OpenAlex), `ror`, `instituicao`, `tipo_instituicao`, `cidade`, `uf`, `fonte`,
`multicampi`, `multi_uf`, `n_pares` (pares artigo x instituição na base 2014-2025).

- **cidade/uf**: cidade-sede no ROR (geonames). `fonte = apc_agro`: veio de
  `apc_agro/data/processed/territorio/ror_geo.csv` (consulta ao ROR feita pelo `R/49`, jul/2026);
  `fonte = ror`: consultada na API v2 do ROR em 2026-11-24 (primeira `location`); `fonte = vazio`: o ROR
  não tem UF.
- **multicampi = 1**: instituição com rede formal de campi ou unidades em vários municípios (institutos
  federais, universidades estaduais e federais multicampi, Embrapa genérica, empresas estaduais de pesquisa
  e extensão, órgãos federais, grandes grupos privados). Nesses casos a cidade é a sede e pode não ser onde
  o autor está; para a Embrapa, use a unidade pelo texto da afiliação (`embrapa_unidades_uf.csv` e regras do
  `apc_agro/R/52`). Critério por nome, de julgamento, revisável.
- **multi_uf = 1**: subconjunto de `multicampi` presente em várias UFs (Embrapa genérica, ICMBio, Fiocruz
  genérica, ministérios e agências nacionais, UFFS, Univasf, Unilab, Ceplac, INPE, grupos privados nacionais).
  Para esses, nem a UF da sede é confiável: localizar pelo texto da afiliação.
- As unidades da Embrapa que a OpenAlex já separa (Embrapa Soja, Embrapa Cerrados...) têm ROR próprio e UF
  da unidade; só a "Embrapa" genérica (I199691007) fica com a sede em Brasília.

### embrapa_unidades_uf.csv

`unidade`, `cidade_sede` (sem acento, como no script de origem), `uf`, `regex_texto` (padrão buscado no
texto normalizado da afiliação, depois do prefixo
`embrapa|empresa brasileira de pesquisa agropecuaria|brazilian agricultural research corporation`).
Ordem de decisão no `R/52`: nome da unidade > cidade-sede no texto > sigla de UF explícita.

## localizar.py

`python -I comum/territorio/localizar.py --base <base de trabalho> --saida <derivados>` gera:

- `artigo_uf_origem.csv.gz`: artigo x UF das instituições brasileiras (`n_pares` = pares artigo x instituição
  naquela UF; `fracao` = 1/número de UFs do artigo, para contagem fracionada). Regra: UF da tabela para as
  instituições de uma só UF; para a Embrapa genérica e as `multi_uf = 1`, UF pelo texto da afiliação (unidade
  da Embrapa, sigla, nome da UF, município de nome único), e sem UF se nada for achado.
- `artigo_uf_aplicacao.csv.gz`: UF citada no título ou resumo, pelo nome da UF (sensível a maiúsculas, para
  não confundir "Pará" com "para") ou por "município/municipality/cidade de X", aceito só quando X é nome
  único de município ou vem com a sigla da UF logo depois.
- `artigo_bioma.csv.gz`: Amazônia, Cerrado, Caatinga, Mata Atlântica, Pampa, Pantanal, Matopiba e Semiárido
  citados no título ou resumo.

Limites conhecidos: a aplicação só existe quando o texto nomeia o lugar (cerca de 1 em 5 artigos); nomes de
UF que também são rio ou região ("Amazonas", "Paraná") podem gerar falso positivo; artigos sem resumo (17%)
só contam pelo título.
