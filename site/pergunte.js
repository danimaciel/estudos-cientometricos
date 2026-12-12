// "Pergunte ao Atlas": busca semântica nos artigos e resposta escrita por um modelo que roda no navegador.
// Mesmo motor do iAgro Conversa: WebLLM (Gemma ou Qwen) para escrever e multilingual-e5-base (transformers.js)
// para a busca. Os vetores dos artigos foram calculados antes (scripts/02_vetores_pergunte.py); os resumos dos
// artigos escolhidos vêm da própria OpenAlex na hora da pergunta.

import { $, html, abrirBase, montarFiltros, linhas, onde, filtro, artigosPorLinha, linhasFiltradas, relevo } from "./base.js";
import { prepararNumeros, produtosNaPergunta, quadroProduto, quadroProximos } from "./numeros.js";

const MODELOS_MLC = { f16: "-q4f16_1-MLC", f32: "-q4f32_1-MLC" };
const N_FONTES = 6, CANDIDATOS = 300, N_PROXIMOS = 50;
const API = "https://api.openalex.org/works";

const POP = new Uint8Array(256).map((_, i) => { let c = 0, x = i; while (x) { c += x & 1; x >>= 1; } return c; });

let info, bits, extrator, motor, motorId, promptBase;
let ultimas = [], mostradas = 0;
let vetorUltima, atual = null;
const N_FRASES = 4;
const PASSO_MAIS = 20;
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
  estado(`Pronto. A busca cobre ${info.n.toLocaleString("pt-BR")} artigos e respeita o recorte escolhido. Na primeira pergunta ela é baixada (cerca de 140 MB, uma vez só; prefira Wi-Fi).`, true);
  $("p-enviar").disabled = false;
  $("p-form").onsubmit = (e) => { e.preventDefault(); perguntar(); };
  if (!navigator.gpu) {
    $("p-modelo").disabled = true;
    $("p-aviso-gpu").hidden = false;
  }
}

// A busca (vetores e modelo de vetores) só é baixada na primeira pergunta, e uma vez só.
let preparo = null;
function prepararBusca() {
  if (!preparo) {
    preparo = (async () => {
      estado("Baixando a busca (só na primeira pergunta, cerca de 140 MB)...");
      const [p, b, mod] = await Promise.all([
        fetch("prompt.txt").then((r) => r.text()),
        fetch("dados/pergunte/bits.bin").then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }),
        import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1"),
      ]);
      promptBase = p;
      bits = new Uint8Array(b);
      mod.env.allowLocalModels = false;
      extrator = await mod.pipeline("feature-extraction", "Xenova/multilingual-e5-base", { dtype: "q8" });
    })();
    preparo.catch(() => { preparo = null; });
  }
  return preparo;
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
  vetorUltima = v;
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
    artigos.forEach((a) => (a.resumo = (mapa[a.id] || "").slice(0, 700)));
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
  if (motor) { try { await motor.unload(); } catch (e) { /* segue */ } motor = null; motorId = null; }
  // Janela de contexto menor, para usar menos memória de vídeo.
  motor = await webllm.CreateWebWorkerMLCEngine(
    new Worker(new URL("llm-worker.js", import.meta.url), { type: "module" }), id,
    { appConfig, initProgressCallback: (p) => estado(`${acao}: ${Math.round((p.progress || 0) * 100)}%`) },
    { context_window_size: 2048 });
  motorId = id;
  return motor;
}

function fontesHtml(artigos, desde = 0) {
  return artigos.map((a, i) => {
    const link = a.doi ? `https://doi.org/${a.doi}` : `https://openalex.org/${a.id}`;
    const onde = a.uf_origem?.length ? ` · ${a.uf_origem.join(", ")}` : "";
    return `<li${desde ? "" : ` id="fonte-${i + 1}"`}><span class="n">${i + 1 + desde}</span><a href="${html(link)}" target="_blank" rel="noopener">${html(a.titulo)}</a>
            <span class="meta">${a.ano}${html(onde)}${a.fonte ? " · " + html(a.fonte) : ""}</span></li>`;
  }).join("");
}

function citar(texto) {
  return html(texto).replace(/\[(\d+)\]/g, (m, n) => `<a class="cita" href="#fonte-${n}">[${n}]</a>`).replace(/\n/g, "<br>");
}

// Resposta rápida: as frases dos títulos e resumos dos artigos encontrados mais parecidas com a pergunta.
function frasesDe(a, n) {
  const texto = (a.resumo || "").replace(/\s+/g, " ").trim();
  const frases = texto ? texto.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9(])/) : [];
  return [a.titulo, ...frases]
    .map((f) => f.trim()).filter((f) => f.length >= 40 && f.length <= 450 && !/^(abstract|resumo)\b/i.test(f))
    .slice(0, 14).map((f) => ({ f, n }));
}

async function respostaRapida(artigos) {
  const cands = artigos.flatMap((a, i) => frasesDe(a, i + 1));
  if (!cands.length) return [];
  const t = await extrator(cands.map((c) => "passage: " + c.f), { pooling: "mean", normalize: true });
  const dim = t.dims[1];
  cands.forEach((c, k) => {
    let s = 0;
    for (let d = 0; d < dim; d++) s += t.data[k * dim + d] * vetorUltima[d];
    c.nota = s;
  });
  const escolhidas = [], porArtigo = {}, vistas = new Set();
  for (const c of cands.sort((a, b) => b.nota - a.nota)) {
    const chave = c.f.toLowerCase();
    if ((porArtigo[c.n] || 0) >= 2 || vistas.has(chave)) continue;
    vistas.add(chave);
    porArtigo[c.n] = (porArtigo[c.n] || 0) + 1;
    escolhidas.push(c);
    if (escolhidas.length === N_FRASES) break;
  }
  return escolhidas;
}

function rapidaHtml(frases) {
  return frases.map((c) => `<li>${html(c.f)} <a class="cita" href="#fonte-${c.n}">${c.n}</a></li>`).join("");
}

function limparSaida() {
  $("p-saida").hidden = true;
  $("p-rapida").innerHTML = ""; $("p-resposta").innerHTML = ""; $("p-resposta").hidden = true;
  $("p-fontes").innerHTML = ""; $("p-mais").innerHTML = "";
  $("p-numeros").hidden = true; $("p-mais-bloco").hidden = true;
  $("p-ia-botao").hidden = true; $("p-ia-aviso").hidden = true;
  $("p-compartilhar").hidden = true;
  atual = null;
}

async function perguntar() {
  const q = $("p-texto").value.trim();
  if (!q) return;
  limparSaida();
  $("p-enviar").disabled = true;
  $("p-pergunta-eco").textContent = q;
  $("p-saida").hidden = false;
  const rapida = $("p-rapida");
  try {
    // Resultados imediatos: contagem exata quando a pergunta cita um produto (ou há produto no filtro).
    const citados = produtosNaPergunta(q);
    const produto = citados[0] || filtro.produto;
    if (produto) await quadroProduto(produto, citados.filter((p) => p !== produto)).catch(console.error);
    rapida.innerHTML = `<li class="carregando">${extrator ? "Procurando os artigos mais próximos..." : "Baixando a busca (só na primeira pergunta) e procurando os artigos mais próximos..."}</li>`;
    await prepararBusca();
    estado("Procurando artigos...");
    const linhas = await linhasFiltradas();
    if (!linhas.length) { rapida.innerHTML = `<li>Nenhum artigo passa nos filtros atuais.</li>`; return; }
    const notas = await buscar(q, linhas);
    if (!produto) await quadroProximos(notas.slice(0, N_PROXIMOS).map((x) => x[0])).catch(console.error);
    const artigos = await artigosPorLinha(notas.slice(0, N_FONTES).map((x) => x[0]));
    $("p-fontes").innerHTML = fontesHtml(artigos);
    ultimas = notas.slice(0, 100); mostradas = N_FONTES;
    $("p-mais-bloco").hidden = notas.length <= N_FONTES;
    $("p-mais-botao").hidden = false;
    $("p-mais-titulo").hidden = true;
    $("p-mais-botao").textContent = `Mostrar mais ${PASSO_MAIS} artigos próximos`;

    estado("Lendo os resumos...");
    await textos(artigos);
    const frases = await respostaRapida(artigos);
    rapida.innerHTML = frases.length ? rapidaHtml(frases) : `<li>Os artigos encontrados não têm resumo disponível. Veja a lista abaixo.</li>`;
    atual = { q, artigos, frases, ia: "" };
    $("p-compartilhar").hidden = false;
    $("p-ia-botao").hidden = false;
    $("p-ia-botao").disabled = !navigator.gpu;
    $("p-ia-aviso").hidden = !!navigator.gpu;
    estado("Pronto. Confira sempre nos artigos citados.", true);
  } catch (e) {
    console.error(e);
    rapida.innerHTML = `<li>Não consegui responder agora: ${html(e.message)}</li>`;
    estado("Algo deu errado. Recarregue a página e tente de novo.");
  } finally {
    $("p-enviar").disabled = false;
  }
}

// Resposta escrita pelo modelo de linguagem, só quando a pessoa pede.
async function escreverComIA() {
  if (!atual) return;
  const { q, artigos } = atual;
  const resp = $("p-resposta"), botao = $("p-ia-botao");
  botao.disabled = true; $("p-enviar").disabled = true;
  resp.hidden = false; resp.innerHTML = "";
  try {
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
    if (atual?.q === q) atual.ia = texto;
    botao.hidden = true;
    estado("Pronto. Confira sempre nos artigos citados.", true);
  } catch (e) {
    console.error(e);
    resp.textContent = "Não consegui escrever a resposta: " + e.message;
    estado("O modelo não carregou. Tente um modelo mais leve ou outro navegador.");
    botao.disabled = false;
  } finally {
    $("p-enviar").disabled = false;
  }
}

function textoParaCompartilhar() {
  const { q, artigos, frases, ia } = atual;
  const ref = (a) => (a.doi ? `https://doi.org/${a.doi}` : `https://openalex.org/${a.id}`);
  let t = `Pergunta: ${q}\n\n`;
  if (ia) t += `Resposta:\n${ia.trim()}\n\n`;
  if (frases.length) t += `Frases dos artigos mais próximos:\n${frases.map((c) => `- ${c.f} [${c.n}]`).join("\n")}\n\n`;
  t += `Artigos:\n${artigos.map((a, i) => `[${i + 1}] ${a.titulo} (${a.ano}). ${ref(a)}`).join("\n")}\n\n`;
  return t + `Atlas da Ciência Agrícola: ${location.origin + location.pathname}`;
}

function compartilhar(como) {
  if (!atual) return;
  const t = textoParaCompartilhar();
  if (como === "copiar") {
    navigator.clipboard.writeText(t).then(() => {
      const b = $("p-copiar"); b.textContent = "Copiado!"; setTimeout(() => (b.textContent = "Copiar"), 1500);
    });
  } else if (como === "email") {
    location.href = `mailto:?subject=${encodeURIComponent("Atlas da Ciência Agrícola: " + atual.q)}&body=${encodeURIComponent(t)}`;
  } else if (como === "whatsapp") {
    window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, "_blank", "noopener");
  }
}

// Mais artigos próximos da pergunta, além dos usados na resposta (sem resumo, só a lista).
async function mostrarMais() {
  const proximas = ultimas.slice(mostradas, mostradas + PASSO_MAIS).map((x) => x[0]);
  const artigos = await artigosPorLinha(proximas);
  const ol = $("p-mais");
  ol.insertAdjacentHTML("beforeend", fontesHtml(artigos, mostradas));
  mostradas += proximas.length;
  $("p-mais-titulo").hidden = false;
  $("p-mais-botao").hidden = mostradas >= ultimas.length;
  $("p-mais-botao").textContent = "Mostrar mais " + Math.min(PASSO_MAIS, ultimas.length - mostradas) + " artigos próximos";
}

async function contarRecorte() {
  const [{ n }] = await linhas(`select count(*)::int n from a ${onde()}`);
  $("p-recorte").textContent = `${n.toLocaleString("pt-BR")} artigos no recorte`;
}

async function iniciarPagina() {
  relevo();
  $("p-mais-botao").onclick = () => mostrarMais().catch(console.error);
  $("p-ia-botao").onclick = () => escreverComIA();
  $("p-copiar").onclick = () => compartilhar("copiar");
  $("p-email").onclick = () => compartilhar("email");
  $("p-whatsapp").onclick = () => compartilhar("whatsapp");
  $("p-nova").onclick = () => { limparSaida(); $("p-texto").value = ""; $("p-texto").focus(); };
  document.querySelectorAll(".sugestoes button").forEach((b) => (b.onclick = () => { $("p-texto").value = b.textContent; $("p-texto").focus(); }));
  await abrirBase();
  await prepararNumeros();
  montarFiltros(contarRecorte);
  await contarRecorte();
  await iniciarPergunte();
}

iniciarPagina().catch((e) => { console.error(e); estado("Não foi possível preparar a busca. Recarregue a página."); });
