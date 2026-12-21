// "Pergunte ao Atlas": assistente em forma de conversa, como o do Café em Números. Sem modelo de linguagem e sem
// serviço externo: entende a pergunta por palavras-chave e sinônimos (assistente.js) e responde com consultas na base
// do Atlas (DuckDB no navegador), com a fonte e um link para o painel no mesmo recorte.

import { $, html, abrirBase, montarFiltros, linhas, onde, relevo, nome } from "./base.js";
import { prepararNumeros } from "./numeros.js";
import { interpretar, responder, EXEMPLOS, AJUDA } from "./assistente.js";

function estado(texto, pronto = false) {
  const el = $("p-estado");
  el.textContent = texto;
  el.classList.toggle("pronto", pronto);
}

const convo = () => $("p-convo");

function bolha(classe, conteudo) {
  const d = document.createElement("div");
  d.className = "msg " + classe;
  if (typeof conteudo === "string") d.innerHTML = conteudo; else d.append(conteudo);
  convo().append(d);
  d.scrollIntoView({ block: "nearest", behavior: "smooth" });
  return d;
}

function textoDe(el) {
  const c = el.cloneNode(true);
  c.querySelectorAll(".acoes").forEach((x) => x.remove());
  return c.innerText.trim();
}

function acoes(q, r, el) {
  const bs = [];
  if (r.link) bs.push(`<a class="ir" href="${html(r.link[0])}">${html(r.link[1])} →</a>`);
  if (r.produto) bs.push(`<a class="ir sec" href="produto/${html(r.produto)}/">${html(nome(r.produto))} em números</a>`);
  bs.push(`<button type="button" class="copiar">Copiar</button>`);
  el.insertAdjacentHTML("beforeend", `<div class="acoes">${bs.join("")}</div>`);
  el.querySelector(".copiar").onclick = (e) => {
    const t = `Pergunta: ${q}\n\n${textoDe(el)}\n\nAtlas da Ciência Agrícola: ${location.origin + location.pathname}`;
    navigator.clipboard.writeText(t).then(() => { e.target.textContent = "Copiado!"; setTimeout(() => (e.target.textContent = "Copiar"), 1500); });
  };
}

async function perguntar(q) {
  q = (q ?? $("p-texto").value).trim();
  if (!q) return;
  $("p-texto").value = "";
  $("p-enviar").disabled = true;
  const pq = document.createElement("p"); pq.textContent = q;
  bolha("q", pq);
  const a = bolha("a espera", "<p>Contando na base...</p>");
  try {
    const o = interpretar(q);
    const r = q.length < 3 ? { html: "<p>Escreva uma pergunta sobre a pesquisa agrícola.</p>" } : await responder(o);
    a.classList.remove("espera");
    if (!r) {
      a.innerHTML = `<p>Não entendi a pergunta. ${html(AJUDA)} Tente, por exemplo:</p>
        <div class="sugestoes">${EXEMPLOS.map((e) => `<button type="button">${html(e)}</button>`).join("")}</div>`;
      a.querySelectorAll(".sugestoes button").forEach((b) => (b.onclick = () => perguntar(b.textContent)));
    } else {
      a.innerHTML = r.html + (r.fonte ? `<p class="fonte-resp">Fonte: ${html(r.fonte)}.</p>` : "");
      acoes(q, r, a);
    }
    a.scrollIntoView({ block: "nearest", behavior: "smooth" });
  } catch (e) {
    console.error(e);
    a.classList.remove("espera");
    a.innerHTML = `<p>Não consegui montar a resposta para essa pergunta. Tente de outro jeito, citando o produto, o estado, o ano ou o assunto.</p>`;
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
  const inicial = convo().innerHTML;
  const ligarSugestoes = () => convo().querySelectorAll(".sugestoes button").forEach((b) => (b.onclick = () => perguntar(b.textContent)));
  ligarSugestoes();
  $("p-limpar").onclick = () => { convo().innerHTML = inicial; ligarSugestoes(); };
  $("p-form").onsubmit = (e) => { e.preventDefault(); perguntar(); };
  await abrirBase();
  await prepararNumeros();
  montarFiltros(contarRecorte);
  await contarRecorte();
  $("p-enviar").disabled = false;
  estado("Pronto. Os filtros abaixo valem para as respostas; o que a pergunta cita vale mais.", true);
}

iniciarPagina().catch((e) => { console.error(e); estado("Não foi possível abrir a base. Recarregue a página."); });
