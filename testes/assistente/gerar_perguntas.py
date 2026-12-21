"""Gera perguntas.json: a bateria de perguntas do assistente do Atlas, com o que cada uma deve ser entendida.

Parte é gerada por modelos (produto, UF, ano, instituição trocados em frases fixas), parte é escrita à mão
(casos ambíguos e erros já vistos). Uso: python -I testes/assistente/gerar_perguntas.py
"""
import json
from pathlib import Path

ANO_FIM = 2025
P = [("soja", "soja"), ("milho", "milho"), ("café", "cafe"), ("cana", "cana-de-acucar"), ("feijão", "feijao"),
     ("mandioca", "mandioca"), ("leite", "leite"), ("eucalipto", "eucalipto"), ("arroz", "arroz"), ("trigo", "trigo"),
     ("banana", "banana"), ("uva", "uva"), ("cacau", "cacau"), ("algodão", "algodao"), ("tomate", "tomate"),
     ("gado", "bovinos"), ("suínos", "suinos"), ("frango", "frango"), ("açaí", "acai"), ("laranja", "citros")]
U = [("Minas Gerais", "MG"), ("Bahia", "BA"), ("Paraná", "PR"), ("Rio Grande do Sul", "RS"), ("Pará", "PA"),
     ("Goiás", "GO"), ("São Paulo", "SP"), ("Mato Grosso", "MT"), ("Pernambuco", "PE"), ("Santa Catarina", "SC")]
R = [("Nordeste", "Nordeste"), ("Sul", "Sul"), ("Norte", "Norte"), ("Centro-Oeste", "Centro-Oeste"), ("Sudeste", "Sudeste")]
I = [("da Embrapa", "Embrapa"), ("da UFV", "Universidade Federal de Viçosa"), ("da USP", "Universidade de São Paulo"),
     ("da UFLA", "Universidade Federal de Lavras"), ("da Esalq", "Universidade de São Paulo"), ("da UFPR", "Universidade Federal do Paraná")]

perguntas = []
def add(q, **esp):
    perguntas.append({"q": q, "esperado": esp})

for i, (p, cod) in enumerate(P):
    uf, sig = U[i % len(U)]
    reg, rcod = R[i % len(R)]
    ano = 2015 + i % 10
    inst, inome = I[i % len(I)]
    add(f"Quantos artigos sobre {p} foram publicados em {ano}?", tipo="artigos", produtos=[cod], anos=[ano, ano], inst=None)
    add(f"Quais instituições mais publicam sobre {p} em {uf}?", tipo="instituições", produtos=[cod], ufs=[sig], inst=None)
    add(f"Como evoluiu a pesquisa sobre {p} no {reg}?", tipo="evolução", produtos=[cod], regiao=rcod)
    add(f"Quais os artigos mais citados sobre {p}?", tipo="mais citados", produtos=[cod], inst=None)
    add(f"Quantas patentes de {p} foram pedidas desde {ano}?", tipo="patentes", produtos=[cod], anos=[ano, ANO_FIM])
    add(f"Quem são os pesquisadores que mais publicam sobre {p} em {uf}?", tipo="autores", produtos=[cod], ufs=[sig], pessoa=None)
    add(f"Quantos artigos {inst} sobre {p}?", tipo="artigos", produtos=[cod], inst=inome)
    add(f"Quais periódicos publicam mais sobre {p}?", tipo="periódicos", produtos=[cod])
    add(f"Que estados mais pesquisam {p}?", tipo="estados", produtos=[cod])
    add(f"Quanto da pesquisa sobre {p} tem coautoria estrangeira?", tipo="coautoria estrangeira", produtos=[cod])
    add(f"Quais autores {inst} mais publicaram sobre {p}?", tipo="autores", produtos=[cod], inst=inome)

# à mão: ambiguidades e erros já vistos
add("O que se pesquisou sobre ferrugem do café?", tipo="artigos", produtos=["cafe"], inst=None, termos=["ferrugem"])
add("Quais instituições mais publicam sobre café em Minas Gerais?", tipo="instituições", produtos=["cafe"], ufs=["MG"], inst=None)
add("Café Brasil tem patente?", tipo="patentes", produtos=["cafe"], inst=None)
add("Quantos artigos sobre café no Brasil?", tipo="artigos", produtos=["cafe"], inst=None)
add("A embrapa tem patente neste recorte?", tipo="patentes", inst="Embrapa")
add("Quantos artigos da Embrapa sobre soja?", tipo="artigos", inst="Embrapa", produtos=["soja"])
add("Embrapa Soja publicou quantos artigos?", tipo="artigos", inst="Embrapa Soja", produtos=[])
add("Quais unidades da Embrapa mais publicam sobre café?", tipo="unidades", inst="Embrapa", produtos=["cafe"])
add("Com quem a UFLA mais publica?", tipo="parceiros", inst="Universidade Federal de Lavras")
add("A UFV tem patentes?", tipo="patentes", inst="Universidade Federal de Viçosa")
add("Patentes da Semeato", tipo="patentes", inst="Semeato S/A Indústria e Comércio")
add("quem foi o autor da embrapa que mais publicou sobre soja?", tipo="autores", inst="Embrapa", produtos=["soja"])
add("O que Tiago Olivoto publicou?", tipo="artigos da pessoa", pessoa="Tiago Olivoto")
add("Quantos artigos de Mariangela Hungria sobre soja?", tipo="artigos da pessoa", pessoa="Mariangela Hungria", produtos=["soja"])
add("Quais os artigos mais citados de Hans Raj Gheyi?", tipo="artigos da pessoa", pessoa="Hans Raj Gheyi")
add("Quais pesquisadoras mais publicam sobre leite em Minas Gerais?", tipo="autores", produtos=["leite"], ufs=["MG"])
add("Quantos artigos sobre soja em Mato Grosso do Sul?", tipo="artigos", produtos=["soja"], ufs=["MS"], pessoa=None)
add("Quantos artigos sobre milho no Rio Grande do Norte?", tipo="artigos", produtos=["milho"], ufs=["RN"], regiao=None)
add("Pesquisa sobre cacau no Pará e na Bahia", tipo="comparação", produtos=["cacau"], ufs=["PA", "BA"])
add("O que se estudou sobre integração lavoura-pecuária no Cerrado?", tipo="artigos", bioma="Cerrado")
add("Artigos sobre seca na Caatinga", tipo="artigos", bioma="Caatinga", termos=["seca"])
add("Como evoluiu a pesquisa sobre irrigação nos últimos 5 anos?", tipo="evolução", termos=["irrigacao"], anos=[2021, 2025])
add("Em que ano houve mais artigos sobre eucalipto?", tipo="ano de pico", produtos=["eucalipto"])
add("Quais produtos são mais estudados no Nordeste?", tipo="produtos", regiao="Nordeste", produtos=[])
add("Quais produtos menos estudados na Bahia?", tipo="produtos", ufs=["BA"])
add("Quanto da pesquisa sobre café está em acesso aberto?", tipo="acesso aberto", produtos=["cafe"])
add("Tem edital aberto para pesquisa agrícola?", tipo="editais")
add("Qual o preço da soja hoje?", tipo="fora")
add("Quantos artigos sobre boi em Goiás?", tipo="artigos", produtos=["bovinos"], ufs=["GO"])
add("Artigos sobre broca do café em Minas Gerais", tipo="artigos", produtos=["cafe"], ufs=["MG"])
add("Quantos artigos da Universidade de São Paulo sobre cana?", tipo="artigos", inst="Universidade de São Paulo", produtos=["cana-de-acucar"])
add("Quais instituições de São Paulo mais publicam sobre laranja?", tipo="instituições", ufs=["SP"], produtos=["citros"], inst=None)
add("Quem publica sobre mandioca no Nordeste?", tipo="instituições", produtos=["mandioca"], regiao="Nordeste")
add("Quantos artigos sobre soja entre 2018 e 2022?", tipo="artigos", produtos=["soja"], anos=[2018, 2022])
add("Pesquisas sobre bem-estar de bovinos leiteiros", tipo="artigos", inst=None)
add("Quais países mais colaboram com a pesquisa sobre soja?", tipo="coautoria estrangeira", produtos=["soja"])
add("Quantos artigos sobre açaí na Amazônia?", tipo="artigos", produtos=["acai"], bioma="Amazônia")
add("Quantos artigos sobre trigo em Santa Catarina?", tipo="artigos", produtos=["trigo"], ufs=["SC"], inst=None)
add("Quantos artigos sobre leite em São Paulo?", tipo="artigos", produtos=["leite"], ufs=["SP"], inst=None)
add("Quantos artigos sobre milho no Espírito Santo?", tipo="artigos", produtos=["milho"], ufs=["ES"], inst=None)
add("Quantos artigos sobre arroz no Rio de Janeiro?", tipo="artigos", produtos=["arroz"], ufs=["RJ"], inst=None)
add("O que Marco Antonio Nogueira publicou sobre soja?", tipo="artigos da pessoa", pessoa="Marco Antonio Nogueira", inst=None, produtos=["soja"])
add("Quantas patentes da Jacto?", tipo="patentes", inst="MÁQUINAS AGRÍCOLAS JACTO")
add("Pesquisa sobre plantar milho em alta densidade", tipo="artigos", inst=None, produtos=["milho"])
add("Quantos artigos sobre caju em Fortaleza?", tipo="artigos", inst=None, produtos=["caju"])
add("O que a Embrapa pesquisou sobre ferrugem?", tipo="artigos", inst="Embrapa", termos=["ferrugem"])

Path(__file__).with_name("perguntas.json").write_text(json.dumps(perguntas, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(perguntas), "perguntas")
