// Roda a bateria de perguntas do assistente do Atlas num navegador (Playwright) e mostra o percentual de leituras
// corretas. Só confere a leitura da pergunta (tipo, instituição, produto, UF, região, bioma, pessoa, termos, anos),
// não os números da resposta. Uso, com o site servido em algum endereço (ex.: python -m http.server na pasta _site):
//
//   node testes/assistente/rodar.js http://localhost:8765/ [--minimo 95]
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const url = process.argv[2] || "http://localhost:8765/";
const iMin = process.argv.indexOf("--minimo");
const minimo = iMin > 0 ? +process.argv[iMin + 1] : 0;
const perguntas = JSON.parse(fs.readFileSync(path.join(__dirname, "perguntas.json"), "utf8"));

const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const conjunto = (a) => [...(a || [])].sort();

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(new URL("indicadores.html", url).href);
  await p.waitForFunction(() => window.atlasInterpretar, null, { timeout: 60000 });
  let ok = 0;
  const erros = [];
  for (const { q, esperado } of perguntas) {
    const lido = await p.evaluate((q) => window.atlasInterpretar(q), q);
    const dif = [];
    for (const [k, v] of Object.entries(esperado)) {
      const l = lido[k];
      const certo = Array.isArray(v) && k !== "anos" ? igual(conjunto(l), conjunto(v)) : igual(l, v);
      if (!certo) dif.push(`${k}: esperado ${JSON.stringify(v)}, veio ${JSON.stringify(l)}`);
    }
    if (dif.length) erros.push(`- ${q}\n    ${dif.join("\n    ")}`); else ok++;
  }
  await b.close();
  const taxa = (100 * ok) / perguntas.length;
  console.log(`${ok} de ${perguntas.length} perguntas lidas certo (${taxa.toFixed(1)}%)`);
  if (erros.length) console.log("\nLeituras erradas:\n" + erros.join("\n"));
  if (taxa < minimo) process.exit(1);
})();
