// Página Financiamento do Atlas: lê os CSV gravados pelo monitor diário (comum/financiamento/monitor.py).
(() => {
  const BASE = "dados/financiamento/";
  const POR_PAGINA = 30;
  const CLASSE = { direto: "Direta", indireto: "Indireta", amplo: "Qualquer área" };
  const DICA = { direto: "Cita a agropecuária ou suas cadeias no título ou no resumo",
                 indireto: "Tema vizinho: clima, bioeconomia, água, alimentos, biomas, florestas",
                 amplo: "Aberta a todas as áreas do conhecimento" };
  const SITUACAO = { aberto: "Aberta", previsto: "Prevista", encerrado: "Encerrada" };
  const EVENTO = { novo: "Nova", mudou: "Mudou", encerrou: "Encerrou", "saiu da lista": "Saiu da lista", voltou: "Voltou" };
  const $ = (id) => document.getElementById(id);
  const hoje = new Date().toISOString().slice(0, 10);

  function lerCSV(txt) {
    const linhas = []; let campo = "", linha = [], aspas = false;
    for (let i = 0; i < txt.length; i++) {
      const c = txt[i];
      if (aspas) {
        if (c === '"') { if (txt[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
        else campo += c;
      } else if (c === '"') aspas = true;
      else if (c === ",") { linha.push(campo); campo = ""; }
      else if (c === "\n") { linha.push(campo); linhas.push(linha); linha = []; campo = ""; }
      else if (c !== "\r") campo += c;
    }
    if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
    const [cab, ...resto] = linhas;
    return resto.filter((l) => l.length > 1).map((l) => Object.fromEntries(cab.map((k, j) => [k, l[j] ?? ""])));
  }
  const baixar = (nome) => fetch(BASE + nome).then((r) => { if (!r.ok) throw new Error(nome); return r.text(); }).then(lerCSV);

  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const dataBR = (iso) => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "";
  const dias = (iso) => Math.round((Date.parse(iso) - Date.parse(hoje)) / 864e5);
  const semAcento = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  let editais = [], filtrados = [], mostrando = POR_PAGINA;

  function prazoTexto(e) {
    if (!e.prazo) return e.situacao === "encerrado" ? "" : "prazo não informado na fonte";
    const d = dias(e.prazo);
    if (e.situacao === "encerrado" || d < 0) return `prazo ${dataBR(e.prazo)}`;
    if (d === 0) return `prazo hoje (${dataBR(e.prazo)})`;
    return `prazo ${dataBR(e.prazo)} · faltam ${d} dia${d === 1 ? "" : "s"}`;
  }

  function cartao(e) {
    const urgente = e.situacao !== "encerrado" && e.prazo && dias(e.prazo) <= 30 && dias(e.prazo) >= 0;
    const novo = dias(e.primeira_vez) >= -7;
    const meta = [e.financiador, e.ambito === "internacional" ? "internacional" : "nacional", e.valor].filter(Boolean).map(esc).join(" · ");
    const extra = [e.produtos && `Produtos do Atlas: ${esc(e.produtos.replaceAll("; ", ", "))}`,
                   e.termos && `Termos: ${esc(e.termos.replaceAll("; ", ", "))}`].filter(Boolean).join(" · ");
    return `<article class="cartao fin-item">
      <div class="fin-selos">
        <span class="fin-selo classe-${esc(e.classe)}" title="${esc(DICA[e.classe] || "")}">${CLASSE[e.classe] || esc(e.classe)}</span>
        <span class="fin-selo sit-${esc(e.situacao)}">${SITUACAO[e.situacao] || esc(e.situacao)}</span>
        ${novo ? '<span class="fin-selo novo">Nova</span>' : ""}
      </div>
      <h3><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.titulo)}</a></h3>
      <p class="fin-meta">${meta}</p>
      <p class="fin-prazo${urgente ? " urgente" : ""}">${esc(prazoTexto(e))}${e.abertura ? ` · abertura ${dataBR(e.abertura)}` : ""}</p>
      ${e.resumo ? `<details><summary>Resumo</summary><p>${esc(e.resumo)}</p></details>` : ""}
      ${extra ? `<p class="fin-termos">${extra}</p>` : ""}
      <p class="fin-visto">No monitor desde ${dataBR(e.primeira_vez)}; visto pela última vez em ${dataBR(e.ultima_vez)}.</p>
    </article>`;
  }

  function aplicar() {
    const busca = semAcento($("f-busca").value.trim());
    const sit = $("f-situacao").value, classe = $("f-classe").value, ambito = $("f-ambito").value, fin = $("f-financiador").value;
    filtrados = editais.filter((e) =>
      (sit === "" || (sit === "abertas" ? e.situacao !== "encerrado" : e.situacao === sit)) &&
      (!classe || e.classe === classe) && (!ambito || e.ambito === ambito) && (!fin || e.financiador === fin) &&
      (!busca || semAcento(`${e.titulo} ${e.resumo} ${e.financiador} ${e.termos} ${e.produtos}`).includes(busca)));
    const ordem = $("f-ordem").value;
    filtrados.sort(ordem === "novas"
      ? (a, b) => b.primeira_vez.localeCompare(a.primeira_vez) || a.titulo.localeCompare(b.titulo)
      : (a, b) => {
        const fa = a.situacao === "encerrado", fb = b.situacao === "encerrado";
        if (fa !== fb) return fa ? 1 : -1;  // abertas antes das encerradas
        const c = fa ? (b.prazo || "").localeCompare(a.prazo || "")  // encerradas: as mais recentes primeiro
                     : (a.prazo || "9999").localeCompare(b.prazo || "9999");  // abertas: prazo mais próximo primeiro
        return c || a.titulo.localeCompare(b.titulo);
      });
    mostrando = POR_PAGINA;
    desenhar();
  }

  function desenhar() {
    $("fin-lista").innerHTML = filtrados.length
      ? filtrados.slice(0, mostrando).map(cartao).join("")
      : '<p class="cartao fin-vazio">Nenhuma chamada com esses filtros.</p>';
    $("fin-mais").hidden = filtrados.length <= mostrando;
    $("f-status").textContent = `${filtrados.length.toLocaleString("pt-BR")} chamada${filtrados.length === 1 ? "" : "s"}`;
  }

  Promise.all([baixar("editais.csv"), baixar("eventos.csv").catch(() => []), baixar("fontes.csv").catch(() => [])])
    .then(([ed, ev, fo]) => {
      editais = ed;
      const abertas = ed.filter((e) => e.situacao !== "encerrado");
      $("t-abertas").textContent = abertas.filter((e) => e.situacao === "aberto").length.toLocaleString("pt-BR");
      $("t-vencem").textContent = abertas.filter((e) => e.prazo && dias(e.prazo) >= 0 && dias(e.prazo) <= 30).length.toLocaleString("pt-BR");
      $("t-novas").textContent = ed.filter((e) => dias(e.primeira_vez) >= -7).length.toLocaleString("pt-BR");
      $("t-historico").textContent = ed.length.toLocaleString("pt-BR");

      const fins = [...new Set(ed.map((e) => e.financiador).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
      $("f-financiador").insertAdjacentHTML("beforeend", fins.map((f) => `<option>${esc(f)}</option>`).join(""));

      const ultima = fo.map((f) => f.ultima_tentativa).sort().pop();
      const nomes = fo.filter((f) => f.fonte !== "manual").map((f) => f.nome.split(":")[0]);
      $("fin-fonte").textContent = `Fontes: ${nomes.join(", ")}.${ultima ? ` Última verificação em ${dataBR(ultima)}.` : ""}`;

      $("fin-fontes").innerHTML = "<thead><tr><th>Fonte</th><th>Última leitura</th><th>Itens lidos</th></tr></thead><tbody>" +
        fo.filter((f) => f.fonte !== "manual" || +f.itens > 0).map((f) => `<tr>
          <td>${f.url.startsWith("http") ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.nome)}</a>` : esc(f.nome)}</td>
          <td>${f.erro ? `<span class="fin-erro" title="${esc(f.erro)}">falhou em ${dataBR(f.ultima_tentativa)}</span>${f.ultima_ok ? ` (ok em ${dataBR(f.ultima_ok)})` : ""}` : dataBR(f.ultima_ok)}</td>
          <td>${esc(f.itens)}</td></tr>`).join("") + "</tbody>";

      const porId = Object.fromEntries(ed.map((e) => [e.id, e]));
      const recentes = ev.filter((e) => e.detalhe !== "carga inicial" && porId[e.id]).slice(-40).reverse();
      $("fin-eventos").innerHTML = recentes.length
        ? recentes.map((e) => `<li><span class="fin-data">${dataBR(e.data)}</span> <b>${EVENTO[e.evento] || esc(e.evento)}:</b> <a href="${esc(porId[e.id].url)}" target="_blank" rel="noopener">${esc(porId[e.id].titulo)}</a>${e.evento === "mudou" ? ` <small>(${esc(e.detalhe)})</small>` : ""}</li>`).join("")
        : `<li>O monitor começou em ${dataBR(ev[0]?.data)}. As mudanças aparecem aqui a partir das próximas verificações.</li>`;

      ["f-situacao", "f-classe", "f-ambito", "f-financiador", "f-ordem"].forEach((id) => $(id).addEventListener("change", aplicar));
      let t; $("f-busca").addEventListener("input", () => { clearTimeout(t); t = setTimeout(aplicar, 150); });
      $("fin-mais").addEventListener("click", () => { mostrando += POR_PAGINA; desenhar(); });
      aplicar();
    })
    .catch(() => { $("fin-lista").innerHTML = '<p class="cartao fin-vazio">Os dados de financiamento ainda não estão disponíveis.</p>'; });
})();
