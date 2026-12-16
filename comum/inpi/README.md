# comum/inpi

Dados abertos de patentes do INPI.

`badepi.py --saida <pasta> [--zip <arquivo>]`: baixa o pacote de patentes da BADEPI (Base de Dados Estatísticos de
Propriedade Intelectual, versão 12, pedidos de 2000 a 2025) e grava em Parquet as tabelas `deposito` (número,
ano e data de entrada, título), `depositante` (nome, CPF ou CNPJ, país, UF e município IBGE) e `ipc_campo_tec`
(classes IPC e campo tecnológico), mais `coleta.json` com a data e o número de linhas. Os CSV do INPI vêm em
Windows-1252 e separados por ponto e vírgula. Página da base:
https://www.gov.br/inpi/pt-br/inpi-data/dados-e-series-temporais/badepi

- O INPI publica a BADEPI como dado aberto (Decreto 8.777/2016), sem licença Creative Commons explícita: citar a
  fonte ("INPI, BADEPI v12").
- A cada versão nova da BADEPI, trocar `VERSAO` e `URL` em `badepi.py` (o link do INPI Drive muda).
- Pedidos ficam 18 meses em sigilo e só ganham classe IPC na publicação: os dois anos mais recentes vêm incompletos.
- Os nomes dos depositantes não são padronizados (a Embrapa aparece com mais de 20 grafias): agrupar pela raiz do
  CNPJ (8 dígitos). O CNPJ do Estado de São Paulo é o mesmo para IAC, ITAL, Instituto Biológico e outros da APTA.

`depositante_openalex.csv`: ligação conferida à mão entre a raiz do CNPJ do depositante e as instituições da
OpenAlex (`comum/territorio/instituicoes_br.csv`) nos casos em que o nome não bate. `EMBRAPA` quer dizer todas as
instituições da OpenAlex cujo nome começa com Embrapa.
