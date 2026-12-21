// Capa do Atlas: filtros e campo de pergunta. A conversa abre no chat lateral (chat.js), o mesmo de todas as páginas,
// como no Café em Números. O assistente não usa modelo de linguagem nem serviço externo (assistente.js).

import { $, abrirBase, montarFiltros, linhas, onde, relevo } from "./base.js";
import { perguntar } from "./chat.js";

function estado(texto, pronto = false) {
  const el = $("p-estado");
  el.textContent = texto;
  el.classList.toggle("pronto", pronto);
}

async function contarRecorte() {
  const [{ n }] = await linhas(`select count(*)::int n from a ${onde()}`);
  $("p-recorte").textContent = `${n.toLocaleString("pt-BR")} artigos no recorte`;
}

async function iniciarPagina() {
  relevo();
  $("p-form").onsubmit = (e) => { e.preventDefault(); const q = $("p-texto").value; $("p-texto").value = ""; perguntar(q); };
  document.querySelectorAll("#pergunte .sugestoes button").forEach((b) => (b.onclick = () => perguntar(b.textContent)));
  $("p-enviar").disabled = false;
  await abrirBase();
  montarFiltros(contarRecorte);
  await contarRecorte();
  estado("Pronto. Pergunte aqui ou no botão do canto da tela.", true);
}

iniciarPagina().catch((e) => { console.error(e); estado("Não foi possível abrir a base. Recarregue a página."); });
