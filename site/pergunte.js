// Capa do Atlas: apresentação, um campo de pergunta e atalhos. A resposta abre no chat lateral (chat.js), o mesmo
// de todas as páginas. A base só é aberta na primeira pergunta, então a capa carrega rápido.

import { $, relevo, RAIZ } from "./base.js";
import { perguntar } from "./chat.js";

relevo();
$("capa-pergunta").onsubmit = (e) => { e.preventDefault(); const q = $("p-texto").value; $("p-texto").value = ""; perguntar(q); };
document.querySelectorAll(".capa-sugestoes button").forEach((b) => (b.onclick = () => perguntar(b.textContent)));
// número de artigos da base, arredondado em milhares
fetch(new URL("dados/brasil/resumo.json", RAIZ)).then((r) => (r.ok ? r.json() : null)).then((j) => {
  if (j?.artigos) $("c-artigos").textContent = `${Math.floor(j.artigos / 1000).toLocaleString("pt-BR")} mil`;
}).catch(() => {});
