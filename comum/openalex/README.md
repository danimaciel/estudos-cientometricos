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
Para ler em R: `jsonlite::stream_in(file("agro_br_2025.jsonl"), verbose = FALSE)`.

Cuidados: o campo do artigo vem do tópico primário; deduplicar por `id`; não imprimir URLs com `api_key`.
