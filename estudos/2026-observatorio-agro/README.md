# Agrociência Brasil, Observatório da Pesquisa Agropecuária

Antes chamado Atlas da Ciência Agrícola (nome trocado em 23/12/2026).

Ambiente simples de consulta à produção científica agrícola do Brasil, com o mundo como referência, feito só com
dados abertos da OpenAlex (CC0) e publicado no GitHub Pages. Reaproveita `comum/` (coleta OpenAlex, dicionário
de produtos, território) e a produção do IBGE do estudo `2026-producao-cientifica-agro`.

- [`escopo.md`](escopo.md): decisões, tamanho da base, arquitetura, fases e perguntas em aberto.
- [`estado.md`](estado.md): o que já foi feito.
- `resultados/`: sondagens e tabelas geradas.

## Atualização automática

O workflow `.github/workflows/atualizacao-atlas.yml` roda no dia 5 de cada mês (4h em Brasília) e pode ser chamado
à mão em Actions > "Atlas (atualização mensal da OpenAlex)" > Run workflow, com a opção de recoletar só alguns anos.
Precisa do segredo `OPENALEX_API_KEY` no repositório (Settings > Secrets and variables > Actions).

1. Recoleta na OpenAlex o recorte inteiro, de 2014 até o ano corrente (`comum/openalex/openalex.py coletar`).
   Assim entram os artigos novos, os indexados com atraso e as citações atualizadas.
2. Gera a base de trabalho dos anos coletados e junta à anterior (`scripts/00_juntar_base.py`), que para com erro
   se a coleta não bater com o manifesto ou se um ano encolher mais de 10%.
3. Refaz produtos e território (`comum/produtos/identificar.py`, `comum/territorio/localizar.py`) e a base do site
   (`scripts/01_base_site_brasil.py`). O período do site vem dos dados; o ano corrente aparece como parcial.
4. Vetores do Pergunte: reaproveita os da Release `pergunte-vetores` e só codifica os artigos novos
   (`scripts/02_vetores_pergunte.py --anterior`).
5. Tenta atualizar a produção do IBGE; se o SIDRA não responder ou a conferência falhar, mantém a versão anterior.
6. Publica: a base de trabalho (CSV por ano) vai para a Release `base-openalex`, que é substituída a cada rodada;
   a base do site, os derivados e o IBGE vão para o `main`; os vetores, para a Release `pergunte-vetores`. Por fim
   chama o workflow do site, que refaz as páginas em números.

A base de trabalho no git (`estudos/2026-producao-cientifica-agro/dados/base/`) fica como estava em dezembro de
2026; a mais recente está na Release `base-openalex`. Para trabalhar com ela no PC:
`gh release download base-openalex -D estudos/2026-producao-cientifica-agro/dados/base --clobber`.
Patentes (BADEPI do INPI) não entram na rotina: o INPI publica uma versão por ano.
