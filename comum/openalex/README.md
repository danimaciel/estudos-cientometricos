# comum/openalex

`openalex.py`: coleta na API da OpenAlex só com a biblioteca padrão do Python (cópia do script da skill
`openalex`). Fluxo: `listar` (taxonomia) > `sondar` (só conta) > `coletar` (por ano, com manifesto e
conferência esperado x coletado) > `status`.

```
python -I comum/openalex/openalex.py sondar \
  --filtro "primary_topic.field.id:11,authorships.institutions.country_code:BR,publication_year:2025" \
  --agrupar primary_topic.subfield.id

python -I comum/openalex/openalex.py coletar \
  --filtro "primary_topic.field.id:11,authorships.institutions.country_code:BR" \
  --anos 2025 --nome agro_br --destino estudos/<estudo>/dados/raw/openalex
```

Chave: `OPENALEX_API_KEY` na variável de ambiente ou num `.Renviron` (pasta atual, até 3 acima, ou pasta do
usuário). O valor nunca é impresso. Códigos de saída: 0 ok, 2 partição incompleta, 3 orçamento da API esgotado
(retome depois), 4 volume acima do limite sem `--aceito-volume`.

Saídas: `<nome>_<ano>.jsonl` (registro como a API devolve), `manifesto.json`, `_coleta_log.txt`.
Com `--comprimir` (ou depois, com `comprimir --destino <pasta>`), cada partição completa vira `.jsonl.gz`,
conferida linha a linha antes de apagar o `.jsonl`; o manifesto passa a apontar para o `.gz` (o registro completo
fica cerca de 6 vezes menor). Rodar `comprimir` de novo só reconfere. Uma nova `coletar` no mesmo destino reconhece
o `.gz` e pula a partição.

Para ler em R: `jsonlite::stream_in(gzfile("agro_br_2025.jsonl.gz"), verbose = FALSE)`.
Em Python: `gzip.open(caminho, "rt", encoding="utf-8")`.

Cuidados: o campo do artigo vem do tópico primário; deduplicar por `id`; não imprimir URLs com `api_key`.

## Base de trabalho

`base_trabalho.py --bruto <pasta> --saida <pasta>` gera, por ano, `artigos_<ano>.csv.gz` (uma linha por artigo:
título, resumo reconstruído, tópicos, palavras-chave, periódico, acesso aberto, citações, países) e
`artigo_instituicao_<ano>.csv.gz` (artigo x instituição, com ROR, país, tipo e o texto bruto da afiliação, que
serve para achar UF e município). Confere o total lido contra o manifesto do bruto. Essa base vai para o git
(`dados/base/`), para trabalhar sem depender da máquina onde está o bruto.
