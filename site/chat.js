// Chat lateral de perguntas, como o do Café em Números: botão fixo no canto e janela lateral, em todas as
// páginas do site. Mesma lógica do assistente (assistente.js), sem modelo de linguagem e sem serviço externo:
// a base é aberta no navegador na primeira pergunta (ou reaproveitada, se a página já abriu).

import { html, abrirBase, nome, RAIZ } from "./base.js";
import { prepararNumeros } from "./numeros.js";
import { interpretar, responder, semItem, tipoDaPergunta, prepararInstituicoes, EXEMPLOS, AJUDA } from "./assistente.js";

const SUGESTOES = [
  "Quantos artigos sobre soja foram publicados em 2024?",
  "Quais instituições mais publicam sobre café em Minas Gerais?",
  "Quem são os autores da Embrapa que mais publicam sobre soja?",
  "Como evoluiu a pesquisa sobre mandioca no Nordeste?",
  "O que se pesquisou sobre ferrugem do café?",
  "Quantas patentes de café foram pedidas desde 2015?",
  "Tem edital aberto para pesquisa agropecuária?",
];

document.body.insertAdjacentHTML("beforeend", `
<button class="chat-fab" id="chat-fab" type="button" aria-controls="chat-gaveta"><i aria-hidden="true"></i>Faça uma pergunta</button>
<aside class="chat-gaveta" id="chat-gaveta" hidden aria-label="Faça uma pergunta">
  <header><h3>Faça uma pergunta</h3><button class="chat-x" id="chat-x" type="button" aria-label="Fechar">×</button></header>
  <div class="convo chat-convo" id="chat-convo" aria-live="polite">
    <div class="msg a"><p>Pergunte sobre a pesquisa agropecuária brasileira: artigos, produtos, estados, instituições, autores, periódicos, citações, patentes ou editais. As respostas saem direto da base do site, com a fonte de cada número.</p>
      <div class="sugestoes">${SUGESTOES.map((s) => `<button type="button">${html(s)}</button>`).join("")}</div></div>
  </div>
  <p class="chat-dica">Assistente próprio do site, sem inteligência artificial: entende a pergunta por palavras-chave e sinônimos. Se entender errado, clique no × do item no “Entendi” para refazer sem ele. <button type="button" class="link-botao" id="chat-limpar">Limpar</button></p>
  <form id="chat-form"><input id="chat-q" type="text" placeholder="Sua pergunta" autocomplete="off" aria-label="Sua pergunta"><button type="submit" id="chat-enviar">Enviar</button></form>
</aside>`);

const $ = (id) => document.getElementById(id);
const gaveta = $("chat-gaveta"), convo = $("chat-convo"), inicial = convo.innerHTML;
let pronta;

function preparar() {
  pronta ||= abrirBase().then(() => Promise.all([prepararNumeros(), prepararInstituicoes()]));
  pronta.catch(() => { pronta = null; });
  return pronta;
}

export function abrirChat() {
  gaveta.hidden = false;
  $("chat-fab").hidden = true;
  document.body.classList.add("chat-aberto");
  setTimeout(() => $("chat-q").focus(), 50);
  preparar();
}

function fecharChat() {
  gaveta.hidden = true;
  $("chat-fab").hidden = false;
  document.body.classList.remove("chat-aberto");
}

function bolha(classe, conteudo) {
  const d = document.createElement("div");
  d.className = "msg " + classe;
  if (typeof conteudo === "string") d.innerHTML = conteudo; else d.append(conteudo);
  convo.append(d);
  d.scrollIntoView({ block: "end", behavior: "smooth" });
  return d;
}

function acoes(q, r, el) {
  const bs = [];
  if (r.link) bs.push(`<a class="ir" href="${html(r.link[0])}">${html(r.link[1])} →</a>`);
  if (r.produto) bs.push(`<a class="ir sec" href="${RAIZ}produto/${html(r.produto)}/">${html(nome(r.produto))} em números</a>`);
  bs.push(`<button type="button" class="copiar">Copiar</button>`);
  el.insertAdjacentHTML("beforeend", `<div class="acoes">${bs.join("")}</div>`);
  el.querySelector(".copiar").onclick = (e) => {
    const c = el.cloneNode(true); c.querySelectorAll(".acoes").forEach((x) => x.remove());
    const t = `Pergunta: ${q}\n\n${c.innerText.trim()}\n\nAgrociência Brasil: ${RAIZ}`;
    navigator.clipboard.writeText(t).then(() => { e.target.textContent = "Copiado!"; setTimeout(() => (e.target.textContent = "Copiar"), 1500); });
  };
}

// oPronto: pergunta já interpretada (quando a pessoa tira um item do "Entendi"); rotulo: o que aparece no balão dela.
export async function perguntar(q, oPronto = null, rotulo = null) {
  q = String(q || "").trim();
  if (!q) return;
  abrirChat();
  $("chat-enviar").disabled = true;
  const pq = document.createElement("p"); pq.textContent = rotulo || q;
  bolha("q", pq);
  const a = bolha("a espera", `<p>${pronta ? "Contando na base..." : "Abrindo a base (só na primeira pergunta)..."}</p>`);
  try {
    await preparar();
    a.innerHTML = "<p>Contando na base...</p>";
    const r = q.length < 3 ? { html: "<p>Escreva uma pergunta sobre a pesquisa agropecuária.</p>" } : await responder(oPronto || interpretar(q));
    a.classList.remove("espera");
    if (!r) {
      a.innerHTML = `<p>Não entendi a pergunta. ${html(AJUDA)} Tente, por exemplo:</p>
        <div class="sugestoes">${EXEMPLOS.map((e) => `<button type="button">${html(e)}</button>`).join("")}</div>`;
      ligarSugestoes(a);
    } else {
      a.innerHTML = r.html + (r.fonte ? `<p class="fonte-resp">Fonte: ${html(r.fonte)}.</p>` : "");
      acoes(q, r, a);
      a._pergunta = { q, o: r.o };
    }
  } catch (e) {
    console.error(e);
    a.classList.remove("espera");
    a.innerHTML = `<p>Não consegui montar a resposta. Tente de outro jeito, citando o produto, o estado, o ano ou o assunto.</p>`;
  } finally {
    $("chat-enviar").disabled = false;
    a.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}

function ligarSugestoes(el) {
  el.querySelectorAll(".sugestoes button").forEach((b) => (b.onclick = () => perguntar(b.textContent)));
}

ligarSugestoes(convo);
$("chat-fab").onclick = abrirChat;
$("chat-x").onclick = fecharChat;
$("chat-limpar").onclick = () => { convo.innerHTML = inicial; ligarSugestoes(convo); };
addEventListener("keydown", (e) => { if (e.key === "Escape" && !gaveta.hidden) fecharChat(); });
$("chat-form").onsubmit = (e) => { e.preventDefault(); const q = $("chat-q").value; $("chat-q").value = ""; perguntar(q); };
// Qualquer elemento com data-pergunta abre o chat com essa pergunta (ex.: botões das páginas em números).
document.addEventListener("click", (e) => {
  // "×" num item do "Entendi": refaz a mesma pergunta sem ele
  const x = e.target.closest(".entendi [data-tirar]");
  const msg = x?.closest(".msg");
  if (x && msg?._pergunta?.o) {
    const item = x.parentElement.firstChild.textContent;
    perguntar(msg._pergunta.q, semItem(msg._pergunta.o, x.dataset.tirar), `${msg._pergunta.q} (sem ${item})`);
    return;
  }
  const el = e.target.closest("[data-pergunta]");
  if (el) { e.preventDefault(); perguntar(el.dataset.pergunta); }
});
window.atlasPerguntar = perguntar;
// para a bateria de perguntas de teste (testes/assistente): só lê a pergunta, sem consultar a base
window.atlasInterpretar = async (q) => {
  await preparar();
  const o = interpretar(q);
  return { tipo: tipoDaPergunta(o), inst: o.inst?.nome ?? null, produtos: o.produtos, ufs: o.ufs, regiao: o.regiao, bioma: o.bioma,
    pessoa: o.pessoa?.texto ?? null, termos: o.termos.filter((g) => !g.produto).map((g) => g.pt), anos: o.anos };
};
// Na capa, o botão do canto só aparece depois que o campo de pergunta do topo sai de vista.
const campoCapa = document.getElementById("capa-pergunta");
if (campoCapa && "IntersectionObserver" in window) {
  const fab = $("chat-fab");
  fab.classList.add("chat-fab-oculto");
  new IntersectionObserver(([e]) => fab.classList.toggle("chat-fab-oculto", e.isIntersecting)).observe(campoCapa);
}

// No celular o menu rola para o lado: deixa a página atual à vista.
const abaAtual = document.querySelector('.abas [aria-current="page"]');
if (abaAtual) abaAtual.parentElement.scrollLeft = abaAtual.offsetLeft - abaAtual.parentElement.offsetLeft - 60;
