# Bateria de perguntas do assistente

`perguntas.json` tem as perguntas e o que cada uma deve ser entendida (tipo de resposta, instituição, produto, UF,
região, bioma, pessoa, termos de assunto e período). É gerado por `gerar_perguntas.py`: parte por modelos de frase,
parte escrita à mão com casos ambíguos e erros já vistos. Ao achar uma leitura errada no site, acrescente a pergunta
em `gerar_perguntas.py` e rode de novo.

`rodar.js` abre o site num navegador (Playwright), lê cada pergunta com o assistente e mostra o percentual de leituras
corretas. Confere a leitura, não os números da resposta. O workflow do site roda a bateria a cada publicação e mostra
o resultado no resumo da execução.

    python -I testes/assistente/gerar_perguntas.py
    node testes/assistente/rodar.js http://localhost:8765/ --minimo 95
