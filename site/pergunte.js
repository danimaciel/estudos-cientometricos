// "Pergunte ao Atlas": assistente próprio, sem modelo de linguagem e sem nada para baixar além da base da página.
// Entende a pergunta por palavras-chave e sinônimos (assistente.js), responde com números da base (DuckDB no
// navegador) e, para perguntas de assunto, procura os artigos na busca da OpenAlex, restrita aos artigos do Atlas.
// As frases da resposta rápida saem dos resumos desses artigos, escolhidas pelas palavras da pergunta.

import { $, html, abrirBase, montarFiltros, linhas, onde, artigosPorLinha, relevo } from "./base.js";
import { prepararNumeros, quadroProduto, quadroProximos } from "./numeros.js";
import { interpretar, recorte, ondeRecorte, responderNumeros, buscarArtigos, radicais, norm, EXEMPLOS, AJUDA } from "./assistente.js";

const N_FONTES = 6, N_PROXIMOS = 50, N_FRASES = 4, PASSO_MAIS = 20;
const API = "https://api.openalex.org/works";

let ultimas = [], mostradas = 0, atual = null;

function estado(texto, pronto = false) {
  const el = $("p-estado");
  el.textContent = texto;
  el.classList.toggle("pronto", pronto);
}

function resumo(inv) {
  if (!inv) return "";
  const pal = [];
  for (const [p, pos] of Object.entries(inv)) for (const i of pos) pal[i] = p;
  return pal.join(" ");
}

async function textos(artigos) {
  if (!artigos.length) return;
  const ids = artigos.map((a) => a.id).join("|");
  try {
    const r = await fetch(`${API}?filter=openalex:${ids}&select=id,abstract_inverted_index&per_page=${artigos.length}`);
    const j = await r.json();
    const mapa = Object.fromEntries(j.results.map((w) => [w.id.split("/").pop(), resumo(w.abstract_inverted_index)]));
    artigos.forEach((a) => (a.resumo = (mapa[a.id] || "").slice(0, 1500)));
  } catch (e) {
    artigos.forEach((a) => (a.resumo = ""));
  }
}

function fontesHtml(artigos, desde = 0) {
  return artigos.map((a, i) => {
    const link = a.doi ? `https://doi.org/${a.doi}` : `https://openalex.org/${a.id}`;
    const ufs = a.uf_origem?.length ? ` · ${a.uf_origem.join(", ")}` : "";
    return `<li${desde ? "" : ` id="fonte-${i + 1}"`}><span class="n">${i + 1 + desde}</span><a href="${html(link)}" target="_blank" rel="noopener">${html(a.titulo)}</a>
            <span class="meta">${a.ano}${html(ufs)}${a.fonte ? " · " + html(a.fonte) : ""}</span></li>`;
  }).join("");
}

// Resposta rápida: as frases dos títulos e resumos que mais repetem as palavras da pergunta (em português e inglês).
function frasesDe(a, n) {
  const texto = (a.resumo || "").replace(/\s+/g, " ").trim();
  const frases = texto ? texto.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9(])/) : [];
  return [a.titulo, ...frases]
    .map((f) => f.trim()).filter((f) => f.length >= 40 && f.length <= 450 && !/^(abstract|resumo)\b/i.test(f))
    .map((f, k) => ({ f, n, k }));
}

function respostaRapida(artigos, raizes) {
  const cands = artigos.flatMap((a, i) => frasesDe(a, i + 1));
  for (const c of cands) {
    const t = norm(c.f);
    c.nota = raizes.filter((r) => t.includes(r)).length + (c.k ? 0 : 0.5) - c.k * 0.02 - (c.n - 1) * 0.05;
  }
  const escolhidas = [], porArtigo = {}, vistas = new Set();
  for (const c of cands.filter((c) => c.nota >= 1).sort((a, b) => b.nota - a.nota)) {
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
  for (const id of ["p-resposta", "p-rapida", "p-fontes", "p-mais"]) $(id).innerHTML = "";
  $("p-rapida-bloco").hidden = true;
  $("p-numeros").hidden = true; $("p-mais-bloco").hidden = true;
  $("p-fontes-bloco").hidden = true;
  $("p-compartilhar").hidden = true;
  atual = null;
}

function respostaHtml(n) {
  if (!n) return "";
  return n.html + (n.fonte ? `<p class="fonte-resp">Fonte: ${html(n.fonte)}.</p>` : "")
    + (n.link ? `<a class="ir-painel" href="${html(n.link[0])}">${html(n.link[1])} →</a>` : "");
}

async function perguntar() {
  const q = $("p-texto").value.trim();
  if (!q) return;
  limparSaida();
  $("p-enviar").disabled = true;
  $("p-pergunta-eco").textContent = q;
  $("p-saida").hidden = false;
  const resp = $("p-resposta");
  resp.innerHTML = `<p class="carregando">Procurando...</p>`;
  estado("Procurando...");
  try {
    const o = interpretar(q);
    const r = recorte(o);
    if (q.length < 3) { resp.innerHTML = `<p>Escreva uma pergunta sobre a pesquisa agrícola.</p>`; return; }

    // 1) resposta com números da base, quando a pergunta pede ou cita produto, UF, região ou ano
    const num = await responderNumeros(o).catch((e) => { console.error(e); return null; });
    resp.innerHTML = respostaHtml(num);
    const soNumeros = o.fora || o.financiamento || o.patentes;

    // quadro "em números" do produto citado (ou do filtro de produto)
    if (!soNumeros && r.produto) quadroProduto(r.produto, o.produtos.filter((p) => p !== r.produto), r.ini, r.fim).catch(console.error);

    // 2) artigos: busca de assunto na OpenAlex, ou os mais citados do recorte quando a pergunta é só de números
    let artigos = [], ls = [], busca = null;
    // pergunta de números com palavras soltas que o glossário não conhece não vira busca de assunto
    const assunto = o.numerica ? o.termos.some((g) => !g.produto && g.conhecido) : o.termos.length > 0;
    if (!soNumeros && assunto) {
      resp.insertAdjacentHTML("beforeend", `<p class="carregando" id="p-buscando">Procurando os artigos na OpenAlex...</p>`);
      busca = await buscarArtigos(o, r).catch((e) => { console.error(e); return { erro: e }; });
      $("p-buscando")?.remove();
      if (busca?.erro) {
        resp.insertAdjacentHTML("beforeend", `<p>A busca de artigos na OpenAlex não respondeu agora. Tente de novo em instantes.</p>`);
      } else {
        ls = busca.linhas;
        if (!num) {
          resp.innerHTML = ls.length
            ? `<p>A OpenAlex tem cerca de <b>${busca.total.toLocaleString("pt-BR")}</b> artigos agrícolas com autoria brasileira que tratam desses termos${r.ini === r.fim ? ` em ${r.ini}` : ` de ${r.ini} a ${r.fim}`}${busca.relaxada ? " (com parte das palavras da pergunta)" : ""}. Abaixo, os mais relevantes no recorte escolhido e as frases dos resumos que tocam na pergunta.</p>`
            : `<p>Não encontrei artigos que tratem disso no recorte escolhido. Tente outras palavras ou amplie os filtros.</p><p class="nota">${html(AJUDA)}</p>`;
        }
        if (num && ls.length) {
          resp.insertAdjacentHTML("afterbegin", `<p>Com todas as palavras da pergunta, a busca da OpenAlex acha cerca de <b>${busca.total.toLocaleString("pt-BR")}</b> artigos agrícolas com autoria brasileira${r.ini === r.fim ? ` em ${r.ini}` : ` de ${r.ini} a ${r.fim}`}. Os mais relevantes no recorte estão abaixo.</p>`);
        }
        if (!r.produto && ls.length) quadroProximos(ls.slice(0, N_PROXIMOS), r.ini, r.fim).catch(console.error);
      }
    } else if (!soNumeros && !o.citados && num) {
      const rs = await linhas(`select linha::int linha from a ${ondeRecorte(r)} order by citacoes desc nulls last limit 100`);
      ls = rs.map((x) => x.linha);
    }
    if (!num && !assunto && !soNumeros) {
      resp.innerHTML = `<p>Não entendi a pergunta. ${html(AJUDA)}</p><p>Tente, por exemplo:</p><ul class="exemplos">${EXEMPLOS.map((e) => `<li><button type="button">${html(e)}</button></li>`).join("")}</ul>`;
      resp.querySelectorAll(".exemplos button").forEach((b) => (b.onclick = () => { $("p-texto").value = b.textContent; perguntar(); }));
    }

    if (ls.length) {
      artigos = await artigosPorLinha(ls.slice(0, N_FONTES));
      $("p-fontes-titulo").textContent = assunto ? "Artigos encontrados" : "Artigos mais citados do recorte";
      $("p-fontes").innerHTML = fontesHtml(artigos);
      $("p-fontes-bloco").hidden = false;
      ultimas = ls.slice(0, 100); mostradas = Math.min(N_FONTES, ls.length);
      $("p-mais-bloco").hidden = ls.length <= N_FONTES;
      $("p-mais-titulo").hidden = true;
      $("p-mais-botao").hidden = false;
      $("p-mais-botao").textContent = `Mostrar mais ${Math.min(PASSO_MAIS, ultimas.length - mostradas)} artigos`;
    }
    let frases = [];
    if (assunto && artigos.length) {
      estado("Lendo os resumos...");
      await textos(artigos);
      frases = respostaRapida(artigos, radicais(o));
      if (frases.length) { $("p-rapida").innerHTML = rapidaHtml(frases); $("p-rapida-bloco").hidden = false; }
    }
    atual = { q, artigos, frases, resposta: resp.innerText.trim() };
    $("p-compartilhar").hidden = false;
    estado("Pronto. Confira sempre nos artigos citados.", true);
  } catch (e) {
    console.error(e);
    resp.innerHTML = `<p>Não consegui responder agora: ${html(e.message)}</p>`;
    estado("Algo deu errado. Recarregue a página e tente de novo.");
  } finally {
    $("p-enviar").disabled = false;
  }
}

function textoParaCompartilhar() {
  const { q, artigos, frases, resposta } = atual;
  const ref = (a) => (a.doi ? `https://doi.org/${a.doi}` : `https://openalex.org/${a.id}`);
  let t = `Pergunta: ${q}\n\n`;
  if (resposta) t += `Resposta:\n${resposta.replace(/\s*Ver [^\n]*→\s*$/, "").trim()}\n\n`;
  if (frases.length) t += `Frases dos artigos:\n${frases.map((c) => `- ${c.f} [${c.n}]`).join("\n")}\n\n`;
  if (artigos.length) t += `Artigos:\n${artigos.map((a, i) => `[${i + 1}] ${a.titulo} (${a.ano}). ${ref(a)}`).join("\n")}\n\n`;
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

async function mostrarMais() {
  const proximas = ultimas.slice(mostradas, mostradas + PASSO_MAIS);
  const artigos = await artigosPorLinha(proximas);
  $("p-mais").insertAdjacentHTML("beforeend", fontesHtml(artigos, mostradas));
  mostradas += proximas.length;
  $("p-mais-titulo").hidden = false;
  $("p-mais-botao").hidden = mostradas >= ultimas.length;
  $("p-mais-botao").textContent = "Mostrar mais " + Math.min(PASSO_MAIS, ultimas.length - mostradas) + " artigos";
}

async function contarRecorte() {
  const [{ n }] = await linhas(`select count(*)::int n from a ${onde()}`);
  $("p-recorte").textContent = `${n.toLocaleString("pt-BR")} artigos no recorte`;
}

async function iniciarPagina() {
  relevo();
  $("p-mais-botao").onclick = () => mostrarMais().catch(console.error);
  $("p-copiar").onclick = () => compartilhar("copiar");
  $("p-email").onclick = () => compartilhar("email");
  $("p-whatsapp").onclick = () => compartilhar("whatsapp");
  $("p-nova").onclick = () => { limparSaida(); $("p-texto").value = ""; $("p-texto").focus(); };
  document.querySelectorAll(".sugestoes button").forEach((b) => (b.onclick = () => { $("p-texto").value = b.textContent; perguntar(); }));
  $("p-form").onsubmit = (e) => { e.preventDefault(); perguntar(); };
  await abrirBase();
  await prepararNumeros();
  montarFiltros(contarRecorte);
  await contarRecorte();
  $("p-enviar").disabled = false;
  estado("Pronto. Pergunte sobre um produto, um estado, um período ou um assunto.", true);
}

iniciarPagina().catch((e) => { console.error(e); estado("Não foi possível abrir a base. Recarregue a página."); });
