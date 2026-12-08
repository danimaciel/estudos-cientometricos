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
    artigos.forEach((a) => (a.resumo = (mapa[a.id] || "").slice(0, 3000)));
  } catch (e) {
    artigos.forEach((a) => (a.resumo = ""));
  }
}

async function carregarMotor(progresso) {
  const escolhido = $("p-modelo").value;
  const adaptador = await navigator.gpu.requestAdapter();
  if (!adaptador) throw new Error("sem acesso à placa de vídeo");
  const f16 = adaptador.features.has("shader-f16");
  const id = escolhido + (f16 ? MODELOS_MLC.f16 : MODELOS_MLC.f32);
  if (motor && motorId === id) return motor;
  const webllm = await import("https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.85/+esm");
  // Armazenamento persistente evita que o navegador apague o modelo para liberar espaço.
  const appConfig = { ...webllm.prebuiltAppConfig, useIndexedDBCache: true };
  try { await navigator.storage?.persist?.(); } catch (e) { /* sem armazenamento persistente */ }
  const acao = motor ? "Trocando o modelo" : "Baixando o modelo (só na primeira vez)";
  if (motor) { try { await motor.unload(); } catch (e) { /* segue */ } motor = null; motorId = null; }
  // Janela de contexto menor, para usar menos memória de vídeo.
  const janela = { context_window_size: 2048 };
  motor = await webllm.CreateWebWorkerMLCEngine(
    new Worker(new URL("llm-worker.js", import.meta.url), { type: "module" }), id,
    { appConfig, initProgressCallback: (p) => { estado(`${acao}: ${Math.round((p.progress || 0) * 100)}%`); progresso?.(p); } },
    janela);
  motorId = id;
  return motor;
}

function linkArtigo(a) {
  return a.doi ? `https://doi.org/${a.doi}` : `https://openalex.org/${a.id}`;
}

function fontesHtml(artigos, inicio = 0) {
  return artigos.map((a, i) => {
    const onde = a.uf_origem?.length ? ` · ${a.uf_origem.join(", ")}` : "";
    const n = inicio + i + 1;
    ARTIGOS.set(a.id, a);
    return `<li${inicio ? "" : ` id="fonte-${n}"`}><span class="n">${n}</span><a href="${html(linkArtigo(a))}" target="_blank" rel="noopener">${html(a.titulo)}</a>
            <span class="meta">${a.ano}${html(onde)}${a.fonte ? " · " + html(a.fonte) : ""} ${caixaSel("a:" + a.id)}</span></li>`;
  }).join("");
}

function citar(texto, n) {
  return html(texto).replace(/\[(\d+)\]/g, (m, k) => (+k >= 1 && +k <= n ? `<a class="cita" href="#fonte-${k}">${k}</a>` : m))
    .split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
}

/* ---------- seleção e envio (como no iAgro Conversa) */
const SEL = new Map(), ARTIGOS = new Map();
let respostaAtual = null;

function caixaSel(chave, rotulo = "Selecionar") {
  return `<label class="sel"><input type="checkbox" data-chave="${html(chave)}" ${SEL.has(chave) ? "checked" : ""}> ${rotulo}</label>`;
}

function textoSelecao() {
  const l = ["Atlas da Ciência Agrícola · Pergunte ao Atlas", ""];
  for (const [k, r] of SEL) {
    if (!k.startsWith("r:")) continue;
    l.push(`Pergunta: ${r.q}`, `Resposta (${r.ia ? "escrita por modelo de linguagem" : "frases dos resumos dos artigos"}; confira nos artigos): ${r.texto.replace(/\s+/g, " ").trim()}`);
    if (r.artigos.length) {
      l.push("Artigos citados:");
      r.artigos.forEach((a, i) => l.push(`[${i + 1}] ${a.titulo} (${a.ano}). ${linkArtigo(a)}`));
    }
    l.push("");
  }
  const arts = [...SEL].filter(([k]) => k.startsWith("a:")).map(([, a]) => a);
  if (arts.length) {
    l.push("Artigos selecionados:");
    arts.forEach((a, i) => l.push(`${i + 1}. ${a.titulo} (${a.ano}${a.fonte ? ", " + a.fonte : ""})`, `   ${linkArtigo(a)}`));
    l.push("");
  }
  l.push(`Encontrado no Atlas da Ciência Agrícola: ${location.origin}${location.pathname}`);
  return l.join("\n");
}

function atualizarSelecao() {
  $("selecao").hidden = SEL.size === 0;
  document.body.classList.toggle("com-selecao", SEL.size > 0);
  $("n-sel").textContent = SEL.size;
  const texto = textoSelecao();
  $("sel-email").href = "mailto:?subject=" + encodeURIComponent("Artigos do Atlas da Ciência Agrícola") + "&body=" + encodeURIComponent(texto);
  $("sel-whats").href = "https://wa.me/?text=" + encodeURIComponent(texto);
  $("sel-compartilhar").hidden = !navigator.share;
  document.querySelectorAll(".sel input").forEach((c) => { c.checked = SEL.has(c.dataset.chave); });
}

function prepararSelecao() {
  document.addEventListener("change", (e) => {
    const c = e.target.closest(".sel input");
    if (!c) return;
    const k = c.dataset.chave;
    if (!c.checked) SEL.delete(k);
    else if (k.startsWith("a:")) SEL.set(k, ARTIGOS.get(k.slice(2)));
    else if (respostaAtual?.chave === k) SEL.set(k, { ...respostaAtual });
    atualizarSelecao();
  });
  $("sel-copiar").onclick = async () => {
    try { await navigator.clipboard.writeText(textoSelecao()); $("sel-copiar").textContent = "Copiado!"; }
    catch (e) { $("sel-copiar").textContent = "Não foi possível copiar"; }
    setTimeout(() => { $("sel-copiar").textContent = "Copiar"; }, 2000);
  };
  $("sel-compartilhar").onclick = () => navigator.share({ title: "Artigos do Atlas da Ciência Agrícola", text: textoSelecao() }).catch(() => {});
  $("sel-limpar").onclick = () => { SEL.clear(); atualizarSelecao(); };
}

/* ---------- resposta rápida: as frases dos resumos mais próximas da pergunta (sem modelo de linguagem) */
const FRASE = /(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9("“])/;
const semAcento = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const PARADAS = new Set(("a o as os de da do das dos e em no na nos nas um uma para por com sem que qual quais como onde tem existe sobre ao aos se sua seu ou mais menos ser sao foi pode podem esta este essa esse isso " +
  "the of and in on for with from what which how are was were this that these those does about").split(" "));
const palavras = (t) => new Set((semAcento(t).match(/[a-z0-9]+/g) || []).filter((w) => w.length > 3 && !PARADAS.has(w)));

async function respostaRapida(q, artigos) {
  const pq = palavras(q), frases = [];
  artigos.forEach((a, k) => {
    const cand = (a.resumo || "").split(FRASE).map((x) => x.trim().replace(/^(resumo|abstract)\s*:\s*/i, ""))
      .filter((x) => x.length >= 40 && x.length <= 450)
      .map((x, ordem) => ({ k, x, ordem, lex: [...palavras(x)].filter((w) => pq.has(w)).length }));
    // pré-seleção barata por palavras em comum: só as 4 melhores de cada resumo vão para o modelo de vetores
    cand.sort((a1, b1) => b1.lex - a1.lex || a1.ordem - b1.ordem).slice(0, 4).forEach((c) => frases.push(c));
  });
  if (!frases.length) return { itens: [], contexto: artigos.map((a) => a.resumo || "") };
  const vq = await vetorPergunta(q);
  const vs = await extrator(frases.map((f) => "passage: " + f.x), { pooling: "mean", normalize: true });
  const D = vs.dims[1], dados = vs.data;
  frases.forEach((f, i) => { let c = 0; for (let j = 0; j < D; j++) c += vq[j] * dados[i * D + j]; f.nota = c; });
  const ordenadas = [...frases].sort((a1, b1) => b1.nota - a1.nota), porArtigo = new Map(), vistas = new Set(), itens = [];
  for (const f of ordenadas) {
    const chave = semAcento(f.x).replace(/[^a-z0-9]+/g, " ").trim().slice(0, 120);
    const n = porArtigo.get(f.k) || 0;
    if (n >= 2 || vistas.has(chave)) continue;
    vistas.add(chave); porArtigo.set(f.k, n + 1); itens.push(f);
    if (itens.length === 4) break;
  }
  // para o modelo: de cada resumo, as 3 frases mais relevantes, na ordem do texto (leitura bem menor)
  const contexto = artigos.map((a, k) => {
    const doArtigo = frases.filter((x) => x.k === k);
    if (!doArtigo.length) return (a.resumo || "").slice(0, 500);
    return [...doArtigo].sort((a1, b1) => b1.nota - a1.nota).slice(0, 3).sort((a1, b1) => a1.ordem - b1.ordem).map((x) => x.x).join(" ");
  });
  return { itens, contexto };
}

/* ---------- resposta escrita pelo modelo de linguagem, só quando a pessoa pede */
let gerando = false, rodada = 0;

async function escreverComIA(botao) {
  const c = respostaAtual;
  if (!c || gerando) return;
  if (!navigator.gpu) { botao.disabled = true; botao.textContent = "Este navegador não tem WebGPU"; return; }
  const minha = rodada;
  gerando = true; botao.disabled = true;
  const alvo = $("p-resposta").querySelector(".texto-ia");
  try {
    botao.textContent = "Preparando o modelo...";
    const eng = await carregarMotor((p) => { botao.textContent = `Preparando o modelo: ${Math.round((p.progress || 0) * 100)}%`; });
    if (minha !== rodada) return;
    botao.textContent = "Escrevendo...";
    alvo.innerHTML = `<p class="espera">O modelo está lendo os resumos e escrevendo...</p>`;
    estado("Escrevendo a resposta...");
    const trechos = c.contexto.map((t, k) => `[${k + 1}] ${c.artigos[k].titulo} (${c.artigos[k].ano}). ${t || "(sem resumo)"}`).join("\n\n");
    const mensagens = [
      { role: "system", content: promptBase },
      { role: "user", content: `TRECHOS:\n\n${trechos}\n\nPERGUNTA: ${c.q}\n\nResponda à pergunta usando os trechos acima e indique o número de cada trecho usado, como [1].` },
    ];
    let texto = "";
    const t0 = performance.now();
    const fluxo = await eng.chat.completions.create({ messages: mensagens, temperature: 0.2, max_tokens: 400, stream: true });
    for await (const parte of fluxo) {
      if (minha !== rodada) return;
      texto += parte.choices[0]?.delta?.content || "";
      alvo.innerHTML = `<p class="rotulo">Resposta escrita pelo modelo de linguagem</p>${citar(texto, c.artigos.length)}`;
    }
    const seg = ((performance.now() - t0) / 1000).toFixed(0);
    alvo.innerHTML += `<p class="medida">Escrita no seu navegador em ${seg} s, a partir dos resumos dos artigos abaixo. Pode conter erros: confira nos artigos.</p>`;
    Object.assign(c, { texto, ia: true });
    if (SEL.has(c.chave)) { SEL.set(c.chave, { ...c }); atualizarSelecao(); }
    botao.remove();
    $("p-resposta").querySelector(".medida-ia")?.remove();
    estado("Pronto. Confira sempre nos artigos citados.", true);
  } catch (e) {
    console.error(e);
    if (minha !== rodada) return;
    alvo.innerHTML = `<p>Não consegui escrever o texto agora. A resposta rápida e os artigos continuam aqui. Se o computador for mais simples, experimente o modelo leve no topo da página.</p>`;
    botao.disabled = false; botao.textContent = "Tentar de novo";
    estado("Pronto.", true);
  } finally {
    if (minha === rodada) gerando = false;
  }
}

// Os demais artigos da busca (além dos usados na resposta), em páginas de N_MAIS.
function prepararMais(notas) {
  restantes = notas.slice(N_FONTES).map((x) => x[0]);
  mostrados = 0;
  $("p-mais-lista").innerHTML = "";
  $("p-mais").hidden = !restantes.length;
  $("p-mais-indicadores").href = "indicadores.html" + parametros();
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

function novaPergunta() {
  rodada++;
  if (gerando && motor) { try { motor.interruptGenerate(); } catch (e) { /* já terminou */ } }
  gerando = false; respostaAtual = null;
  $("p-saida").hidden = true;
  $("p-resposta").innerHTML = ""; $("p-fontes").innerHTML = ""; $("p-mais-lista").innerHTML = "";
  $("p-numeros").hidden = true;
  $("p-nova").hidden = true;
  $("p-texto").value = "";
  $("p-enviar").disabled = false;
  estado(`Pronto. A busca cobre ${info.n.toLocaleString("pt-BR")} artigos e respeita o recorte escolhido.`, true);
  $("pergunte").scrollIntoView({ behavior: "smooth", block: "start" });
  $("p-texto").focus();
}

async function perguntar() {
  const q = $("p-texto").value.trim();
  if (!q) return;
  const minha = ++rodada;
  if (gerando && motor) { try { motor.interruptGenerate(); } catch (e) { /* já terminou */ } }
  gerando = false;
  const valendo = () => minha === rodada;
  const resp = $("p-resposta"), fontes = $("p-fontes");
  $("p-enviar").disabled = true;
  resp.innerHTML = `<p class="espera">Procurando nos artigos...</p>`; fontes.innerHTML = "";
  $("p-numeros").hidden = true;
  $("p-mais").hidden = true;
  $("p-saida").hidden = false;
  $("p-nova").hidden = false;
  try {
    // Resultados imediatos: contagem exata quando a pergunta cita um produto (ou há produto no filtro).
    const citados = produtosNaPergunta(q);
    const produto = citados[0] || filtro.produto;
    if (produto) await quadroProduto(produto, citados.filter((p) => p !== produto)).catch(console.error);
    estado("Procurando artigos...");
    const linhas = await linhasFiltradas();
    if (!linhas.length) { resp.textContent = "Nenhum artigo passa nos filtros atuais."; return; }
    const notas = await buscar(q, linhas);
    if (!valendo()) return;
    if (!produto) await quadroProximos(notas.slice(0, N_PROXIMOS).map((x) => x[0])).catch(console.error);
    const artigos = await artigosPorLinha(notas.slice(0, N_FONTES).map((x) => x[0]));
    await textos(artigos);
    if (!valendo()) return;
    fontes.innerHTML = fontesHtml(artigos);
    estado("Separando as frases mais próximas da pergunta...");
    const rap = await respostaRapida(q, artigos);
    if (!valendo()) return;
    const chave = "r:" + minha;
    respostaAtual = { chave, q, artigos, contexto: rap.contexto, ia: false,
      texto: rap.itens.length ? rap.itens.map((f) => `${f.x} [${f.k + 1}]`).join(" ") : "" };
    const lista = rap.itens.length
      ? `<p class="rotulo">Resposta rápida · frases dos resumos mais próximas da sua pergunta</p>
         <ul class="rapida">${rap.itens.map((f) => `<li>${html(f.x)} <a class="cita" href="#fonte-${f.k + 1}">${f.k + 1}</a></li>`).join("")}</ul>`
      : `<p>Não achei frases nos resumos que respondam diretamente. Estes são os artigos mais próximos da pergunta.</p>`;
    const semGpu = !navigator.gpu;
    resp.innerHTML = `${lista}<div class="texto-ia"></div>
      <div class="p-acoes-resp">
        <button type="button" class="escrever-ia" ${semGpu ? "disabled" : ""}>${semGpu ? "Resposta escrita indisponível neste navegador" : "Escrever resposta com o modelo"}</button>
        ${respostaAtual.texto ? caixaSel(chave, "Selecionar esta resposta") : ""}
      </div>
      <p class="medida medida-ia">${semGpu ? "Para o modelo escrever um texto, use Chrome ou Edge atualizados (precisa de WebGPU)." : "O modelo lê os resumos e escreve um texto citando os artigos. Roda no seu computador; na primeira vez é baixado e pode levar alguns minutos."}</p>`;
    resp.querySelector(".escrever-ia").onclick = (e) => escreverComIA(e.currentTarget);
    await prepararMais(notas).catch(console.error);
    estado("Pronto. Confira sempre nos artigos citados.", true);
  } catch (e) {
    console.error(e);
    resp.textContent = "Não consegui responder agora: " + e.message;
    estado("Algo deu errado. Recarregue a página e tente de novo.");
  } finally {
    if (valendo()) $("p-enviar").disabled = false;
  }
}

async function contarRecorte() {
  const [{ n }] = await linhas(`select count(*)::int n from a ${onde()}`);
  $("p-recorte").textContent = `${n.toLocaleString("pt-BR")} artigos no recorte`;
}

async function iniciarPagina() {
  relevo();
  $("p-mais-botao").onclick = () => mostrarMais().catch(console.error);
  $("p-nova").onclick = novaPergunta;
  prepararSelecao();
  document.querySelectorAll(".sugestoes button").forEach((b) => (b.onclick = () => { $("p-texto").value = b.textContent; $("p-texto").focus(); }));
  await abrirBase();
  await prepararNumeros();
  montarFiltros(contarRecorte);
  await contarRecorte();
  await iniciarPergunte();
}

iniciarPagina().catch((e) => { console.error(e); estado("Não foi possível preparar a busca. Recarregue a página."); });
