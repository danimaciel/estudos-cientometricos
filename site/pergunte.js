// "Pergunte ao Atlas": busca semântica nos artigos e resposta escrita por um modelo que roda no navegador.
// Mesmo motor do iAgro Conversa: WebLLM (Gemma ou Qwen) para escrever e multilingual-e5-base (transformers.js)
// para a busca. Os vetores dos artigos foram calculados antes (scripts/02_vetores_pergunte.py); os resumos dos
// artigos escolhidos vêm da própria OpenAlex na hora da pergunta.

import { $, html, abrirBase, montarFiltros, linhas, onde, filtro, parametros, artigosPorLinha, linhasFiltradas, relevo } from "./base.js";
import { prepararNumeros, produtosNaPergunta, quadroProduto, quadroProximos } from "./numeros.js";

const MODELOS_MLC = { f16: "-q4f16_1-MLC", f32: "-q4f32_1-MLC" };
const N_FONTES = 6, CANDIDATOS = 300, N_PROXIMOS = 50, N_MAIS = 20;
const API = "https://api.openalex.org/works";

const POP = new Uint8Array(256).map((_, i) => { let c = 0, x = i; while (x) { c += x & 1; x >>= 1; } return c; });

let info, bits, extrator, motor, motorId, promptBase;
let restantes = [], mostrados = 0;
const blocos = new Map();

function estado(texto, pronto = false) {
  const el = $("p-estado");
  el.textContent = texto;
  el.classList.toggle("pronto", pronto);
}

async function iniciarPergunte() {
  const sec = $("pergunte");
  try {
    info = await fetch("dados/pergunte/info.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  } catch (e) {
    sec.querySelector(".p-corpo").hidden = true;
    $("p-indisponivel").hidden = false;
    return;
  }
  estado("Preparando a busca (só na primeira visita, cerca de 140 MB)...");
  promptBase = await fetch("prompt.txt").then((r) => r.text());
  bits = new Uint8Array(await fetch("dados/pergunte/bits.bin").then((r) => r.arrayBuffer()));
  const { pipeline, env } = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1");
  env.allowLocalModels = false;
  extrator = await pipeline("feature-extraction", "Xenova/multilingual-e5-base", { dtype: "q8" });
  estado(`Pronto. A busca cobre ${info.n.toLocaleString("pt-BR")} artigos e respeita o recorte escolhido.`, true);
  $("p-enviar").disabled = false;
  $("p-form").onsubmit = (e) => { e.preventDefault(); perguntar(); };
  if (!navigator.gpu) {
    $("p-modelo").disabled = true;
    $("p-aviso-gpu").hidden = false;
  }
}

async function vetorPergunta(q) {
  const t = await extrator("query: " + q, { pooling: "mean", normalize: true });
  return Float32Array.from(t.data);
}

async function bloco(b) {
  if (!blocos.has(b)) {
    const nome = String(b).padStart(3, "0");
    blocos.set(b, fetch(`dados/pergunte/vet/${nome}.bin`).then((r) => r.arrayBuffer()).then((x) => new Int8Array(x)));
  }
  return blocos.get(b);
}

async function buscar(q, linhas) {
  const v = await vetorPergunta(q);
  const dim = info.dim, nb = dim / 8;
  const qb = new Uint8Array(nb);
  for (let i = 0; i < dim; i++) if (v[i] - info.media[i] > 0) qb[i >> 3] |= 128 >> (i & 7);

  // triagem pelos bits (distância de Hamming), só nas linhas que passam nos filtros
  const dist = new Uint16Array(linhas.length);
  for (let k = 0; k < linhas.length; k++) {
    const o = linhas[k] * nb;
    let d = 0;
    for (let j = 0; j < nb; j++) d += POP[bits[o + j] ^ qb[j]];
    dist[k] = d;
  }
  const ordem = Array.from(linhas.keys()).sort((a, b) => dist[a] - dist[b]).slice(0, CANDIDATOS).map((k) => linhas[k]);

  // reordena pelos vetores int8
  const porBloco = new Map();
  for (const l of ordem) {
    const b = Math.floor(l / info.bloco);
    (porBloco.get(b) || porBloco.set(b, []).get(b)).push(l);
  }
  const notas = [];
  await Promise.all([...porBloco].map(async ([b, ls]) => {
    const vet = await bloco(b);
    for (const l of ls) {
      const o = (l - b * info.bloco) * dim;
      let s = 0;
      for (let i = 0; i < dim; i++) s += vet[o + i] * v[i];
      notas.push([l, s * info.escala]);
    }
  }));
  return notas.sort((a, b) => b[1] - a[1]);
}

function resumo(inv) {
  if (!inv) return "";
  const pal = [];
  for (const [p, pos] of Object.entries(inv)) for (const i of pos) pal[i] = p;
  return pal.join(" ");
}

async function textos(artigos) {
  const ids = artigos.map((a) => a.id).join("|");
  try {
    const r = await fetch(`${API}?filter=openalex:${ids}&select=id,abstract_inverted_index&per_page=${artigos.length}`);
    const j = await r.json();
    const mapa = Object.fromEntries(j.results.map((w) => [w.id.split("/").pop(), resumo(w.abstract_inverted_index)]));
    artigos.forEach((a) => (a.resumo = (mapa[a.id] || "").slice(0, 1000)));
  } catch (e) {
    artigos.forEach((a) => (a.resumo = ""));
  }
}

async function carregarMotor() {
  const escolhido = $("p-modelo").value;
  const adaptador = await navigator.gpu.requestAdapter();
  const f16 = adaptador?.features?.has("shader-f16");
  const id = escolhido + (f16 ? MODELOS_MLC.f16 : MODELOS_MLC.f32);
  if (motor && motorId === id) return motor;
  const webllm = await import("https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.85/+esm");
  const appConfig = { ...webllm.prebuiltAppConfig, useIndexedDBCache: true };
  try { await navigator.storage?.persist?.(); } catch (e) { /* sem armazenamento persistente */ }
  const acao = motor ? "Trocando o modelo" : "Baixando o modelo (só na primeira vez)";
  if (motor) await motor.unload();
  motor = await webllm.CreateWebWorkerMLCEngine(
    new Worker(new URL("llm-worker.js", import.meta.url), { type: "module" }), id,
    { appConfig, initProgressCallback: (p) => estado(`${acao}: ${Math.round((p.progress || 0) * 100)}%`) });
  motorId = id;
  return motor;
}

function fontesHtml(artigos, inicio = 0) {
  return artigos.map((a, i) => {
    const link = a.doi ? `https://doi.org/${a.doi}` : `https://openalex.org/${a.id}`;
    const onde = a.uf_origem?.length ? ` · ${a.uf_origem.join(", ")}` : "";
    const n = inicio + i + 1;
    return `<li${inicio ? "" : ` id="fonte-${n}"`}><span class="n">${n}</span><a href="${html(link)}" target="_blank" rel="noopener">${html(a.titulo)}</a>
            <span class="meta">${a.ano}${html(onde)}${a.fonte ? " · " + html(a.fonte) : ""}</span></li>`;
  }).join("");
}

function citar(texto) {
  return html(texto).replace(/\[(\d+)\]/g, (m, n) => `<a class="cita" href="#fonte-${n}">[${n}]</a>`).replace(/\n/g, "<br>");
}

// Os demais artigos da busca (além dos usados na resposta), em páginas de N_MAIS.
function prepararMais(notas, produto) {
  restantes = notas.slice(N_FONTES).map((x) => x[0]);
  mostrados = 0;
  $("p-mais-lista").innerHTML = "";
  $("p-mais").hidden = !restantes.length;
  const ind = $("p-mais-indicadores");
  ind.href = "indicadores.html" + parametros();
  ind.hidden = false;
  $("p-mais-info").textContent = `A busca separa os ${notas.length.toLocaleString("pt-BR")} artigos mais parecidos com a pergunta, dentro do recorte escolhido, em ordem de proximidade. Os ${N_FONTES} primeiros foram usados na resposta; estes são os seguintes.`;
  return mostrarMais();
}

async function mostrarMais() {
  const lote = restantes.slice(mostrados, mostrados + N_MAIS);
  const artigos = await artigosPorLinha(lote);
  $("p-mais-lista").insertAdjacentHTML("beforeend", fontesHtml(artigos, N_FONTES + mostrados));
  mostrados += lote.length;
  const botao = $("p-mais-botao");
  const falta = restantes.length - mostrados;
  botao.hidden = falta <= 0;
  botao.textContent = `Mostrar mais ${Math.min(N_MAIS, falta)}`;
}

async function perguntar() {
  const q = $("p-texto").value.trim();
  if (!q) return;
  const resp = $("p-resposta"), fontes = $("p-fontes");
  $("p-enviar").disabled = true;
  resp.innerHTML = ""; fontes.innerHTML = "";
  $("p-numeros").hidden = true;
  $("p-mais").hidden = true;
  $("p-saida").hidden = false;
  try {
    // Resultados imediatos: contagem exata quando a pergunta cita um produto (ou há produto no filtro).
    const citados = produtosNaPergunta(q);
    const produto = citados[0] || filtro.produto;
    if (produto) await quadroProduto(produto, citados.filter((p) => p !== produto)).catch(console.error);
    estado("Procurando artigos...");
    const linhas = await linhasFiltradas();
    if (!linhas.length) { resp.textContent = "Nenhum artigo passa nos filtros atuais."; return; }
    const notas = await buscar(q, linhas);
    if (!produto) await quadroProximos(notas.slice(0, N_PROXIMOS).map((x) => x[0])).catch(console.error);
    const artigos = await artigosPorLinha(notas.slice(0, N_FONTES).map((x) => x[0]));
    await textos(artigos);
    fontes.innerHTML = fontesHtml(artigos);
    await prepararMais(notas, produto).catch(console.error);

    if (!navigator.gpu) {
      resp.textContent = "Seu navegador não tem WebGPU, então a resposta escrita não está disponível. Estes são os artigos mais próximos da pergunta.";
      estado("Pronto.", true);
      return;
    }
    const eng = await carregarMotor();
    estado("Escrevendo a resposta...");
    const trechos = artigos.map((a, i) => `[${i + 1}] ${a.titulo} (${a.ano}). ${a.resumo || "(sem resumo)"}`).join("\n\n");
    const mensagens = [
      { role: "system", content: promptBase },
      { role: "user", content: `TRECHOS:\n\n${trechos}\n\nPERGUNTA: ${q}\n\nResponda à pergunta usando os trechos acima e indique o número de cada trecho usado, como [1].` },
    ];
    let texto = "";
    const fluxo = await eng.chat.completions.create({ messages: mensagens, temperature: 0.2, max_tokens: 400, stream: true });
    for await (const parte of fluxo) {
      texto += parte.choices[0]?.delta?.content || "";
      resp.innerHTML = citar(texto);
    }
    estado("Pronto. Confira sempre nos artigos citados.", true);
  } catch (e) {
    console.error(e);
    resp.textContent = "Não consegui responder agora: " + e.message;
    estado("Algo deu errado. Recarregue a página e tente de novo.");
  } finally {
    $("p-enviar").disabled = false;
  }
}

async function contarRecorte() {
  const [{ n }] = await linhas(`select count(*)::int n from a ${onde()}`);
  $("p-recorte").textContent = `${n.toLocaleString("pt-BR")} artigos no recorte`;
}

async function iniciarPagina() {
  relevo();
  $("p-mais-botao").onclick = () => mostrarMais().catch(console.error);
  document.querySelectorAll(".sugestoes button").forEach((b) => (b.onclick = () => { $("p-texto").value = b.textContent; $("p-texto").focus(); }));
  await abrirBase();
  await prepararNumeros();
  montarFiltros(contarRecorte);
  await contarRecorte();
  await iniciarPergunte();
}

iniciarPagina().catch((e) => { console.error(e); estado("Não foi possível preparar a busca. Recarregue a página."); });
