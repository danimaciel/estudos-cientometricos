"""Coleta no SIDRA das tabelas de produção do IBGE (rodar da raiz do repositório).

Tabelas em config/ibge_tabelas.csv: PAM 5457, PPM 74, 3940 e 3939, PEVS 289 e 291.
Território: Brasil, Grandes Regiões e UFs, já agregados pelo IBGE. Anos 2014-2025, um pedido por tabela e ano,
todas as categorias da classificação de produto (o recorte por produto é feito depois, pelo nome que a API
devolve, em 07_producao_produto_uf.py).

Saídas:
  dados/ibge/sidra_{tabela}.csv.gz     uma por tabela, formato longo (ver comum/ibge/sidra.py)
  dados/ibge/situacao_coleta.csv       situação de cada tabela nesta rodada

Uma base nova só substitui a anterior se não vier vazia e não encolher mais de 20%.
Depois de duas falhas seguidas de conexão, a coleta para e mantém o que já existe.
"""
import os, sys
from datetime import datetime, timedelta, timezone
import pandas as pd

sys.path.insert(0, "comum/ibge")
from sidra import coletar, ErroPedido  # noqa: E402

EST = "estudos/2026-producao-cientifica-agro"
SAIDA = f"{EST}/dados/ibge"
ANOS = range(2014, 2026)
TERRITORIO = "n1/all/n2/all/n3/all"
os.makedirs(SAIDA, exist_ok=True)

tabelas = pd.read_csv(f"{EST}/config/ibge_tabelas.csv", dtype=str)
brasilia = timezone(timedelta(hours=-3))
situacao, falhas_conexao = [], 0

for t in tabelas.itertuples():
    arq = f"{SAIDA}/sidra_{t.tabela}.csv.gz"
    partes, problema = [], ""
    for ano in ANOS:
        if falhas_conexao >= 2:
            problema = "coleta interrompida: IBGE fora do ar"
            break
        try:
            df = coletar(t.tabela, TERRITORIO, t.variaveis, str(ano), f"c{t.classificacao}/all")
            falhas_conexao = 0
            if df.empty:
                print(f"{t.tabela} {ano}: sem dados")
            else:
                partes.append(df)
                print(f"{t.tabela} {ano}: {len(df)} linhas")
        except ErroPedido as e:
            print(f"{t.tabela} {ano}: pedido recusado ({e})")
            problema += f"{ano} recusado; "
        except ConnectionError as e:
            falhas_conexao += 1
            print(f"{t.tabela} {ano}: falha de conexão ({e})")
            problema += f"{ano} sem conexão; "

    nova = pd.concat(partes, ignore_index=True) if partes else pd.DataFrame()
    anterior = len(pd.read_csv(arq)) if os.path.exists(arq) else 0
    if nova.empty:
        estado = "mantida versão anterior"
        problema = problema or "base nova vazia"
    elif anterior and len(nova) < 0.8 * anterior:
        estado = "mantida versão anterior"
        problema += f"base nova encolheu de {anterior} para {len(nova)} linhas"
    else:
        tmp = arq + ".tmp"
        nova.to_csv(tmp, index=False, encoding="utf-8", compression="gzip")
        os.replace(tmp, arq)
        estado = "atualizada" if len(nova) != anterior else "sem mudança no tamanho"
    situacao.append({
        "fonte": f"{t.pesquisa} {t.tabela}", "arquivo": os.path.basename(arq), "situacao": estado,
        "detalhe": problema.strip("; "), "linhas": len(nova) if not nova.empty else anterior,
        "anos": f"{nova.ano.min()}-{nova.ano.max()}" if not nova.empty else "",
        "quando": datetime.now(brasilia).strftime("%Y-%m-%d %H:%M"),
    })

pd.DataFrame(situacao).to_csv(f"{SAIDA}/situacao_coleta.csv", index=False, encoding="utf-8")
print(pd.DataFrame(situacao).to_string(index=False))
