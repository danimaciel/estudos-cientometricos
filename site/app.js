import { $, nome, esc, html, linhas, abrirBase, montarFiltros, onde, parametros, filtro as estado, relevo, GRADE, ANOS } from "./base.js";
import { abrirAutores } from "./assistente.js";

relevo();



const fmt = new Intl.NumberFormat("pt-BR");
const pct = (x) => (x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 }) + "%";
const css = (v) => getComputedStyle(document.querySelector(".viz-root")).getPropertyValue(v).trim();

let papel = "origem";
let temMalha = false;
const graficos = {};

// Filtros por clique (ano, UF, periódico, área técnica, depositante), por cima dos filtros do topo.
// Cada gráfico ignora o próprio filtro para continuar mostrando as outras opções, com a escolhida em destaque.
const cruz = { ano: null, uf: null, ufPapel: "origem", fonte: null, area: null, dep: null };
const PAPEL_UF = { origem: 1, aplicacao: 1, producao: 1, patentes: 1 };

function idsDep() {
  return (cruz.dep?.ids || []).map((i) => `'${esc(i)}'`).join(",");
}

// Recorte dos artigos (tabela a), sem o filtro indicado em "sem".
function ondeA(sem) {
  let w = onde();
  if (cruz.ano && sem !== "ano") w += ` and ano = ${cruz.ano}`;
  if (cruz.uf && sem !== "uf") w += ` and list_contains(${cruz.ufPapel === "aplicacao" ? "uf_aplicacao" : "uf_origem"}, '${esc(cruz.uf)}')`;
  if (cruz.fonte && sem !== "fonte") w += ` and fonte = '${esc(cruz.fonte)}'`;
  if (cruz.dep && sem !== "dep" && idsDep()) w += ` and id in (select id from ai where instituicao_id in (${idsDep()}))`;
  return w;
}

// Recorte dos pedidos de patente (tabela pt), sem o filtro indicado em "sem".
function ondeP(sem) {
  let w = onde();
  if (cruz.ano && sem !== "ano") w += ` and ano = ${cruz.ano}`;
  if (cruz.uf && sem !== "uf") w += ` and list_contains(ufs, '${esc(cruz.uf)}')`;
  if (cruz.area && sem !== "area") w += ` and list_contains(areas, '${esc(cruz.area)}')`;
  if (cruz.dep && sem !== "dep") w += ` and pedido in (select pedido from pd where chave = '${esc(cruz.dep.chave)}')`;
  return w;
}

function alternar(chave, valor, extra = {}) {
  cruz[chave] = cruz[chave] === valor ? null : valor;
  Object.assign(cruz, extra);
  atualizar();
}

const DICA = "Clique numa barra, numa UF do mapa ou num depositante para filtrar o painel.";

function desenharEtiquetas() {
  const itens = [];
  if (cruz.ano) itens.push(["ano", `Ano: <b>${cruz.ano}</b>`]);
  if (cruz.uf) itens.push(["uf", `UF: <b>${html(cruz.uf)}</b> <small>(${cruz.ufPapel === "aplicacao" ? "aplicação" : "origem"} nos artigos${temPatentes ? ", depositante nas patentes" : ""})</small>`]);
  if (cruz.fonte) itens.push(["fonte", `Periódico: <b>${html(cruz.fonte)}</b> <small>(só artigos)</small>`]);
  if (cruz.area) itens.push(["area", `Área técnica: <b>${html(cruz.area)}</b> <small>(só patentes)</small>`]);
  if (cruz.dep) itens.push(["dep", `Depositante: <b>${html(cruz.dep.nome)}</b>${cruz.dep.ids?.length ? " <small>(artigos pelas instituições ligadas)</small>" : " <small>(só patentes)</small>"}`]);
  const el = $("etiquetas");
  el.hidden = !itens.length;
  el.innerHTML = itens.length ? `<span class="rot">Filtrado por clique:</span>` +
    itens.map(([k, t]) => `<span class="etq">${t}<button type="button" data-tira="${k}" aria-label="Tirar este filtro" title="Tirar este filtro">×</button></span>`).join("") +
    (itens.length > 1 ? `<button type="button" class="limpar" data-tira="tudo">Limpar todos</button>` : "") : "";
  el.querySelectorAll("button[data-tira]").forEach((b) => b.onclick = () => {
    const k = b.dataset.tira;
    if (k === "tudo") Object.assign(cruz, { ano: null, uf: null, fonte: null, area: null, dep: null });
    else cruz[k] = null;
    if (k === "dep" || k === "tudo") fecharGaveta();
    atualizar();
  });
}

// Os filtros por clique vão para a URL junto com os do topo, para o link levar ao mesmo recorte.
function gravarUrl() {
  const u = new URLSearchParams(parametros().slice(1));
  if (cruz.ano) u.set("ano", cruz.ano);
  if (cruz.uf) { u.set("uf", cruz.uf); if (cruz.ufPapel !== "origem") u.set("papel_uf", cruz.ufPapel); }
  if (cruz.fonte) u.set("periodico", cruz.fonte);
  if (cruz.area) u.set("area", cruz.area);
  if (cruz.dep) u.set("depositante", cruz.dep.chave);
  const q = u.toString();
  history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
}

async function lerUrl() {
  const u = new URLSearchParams(location.search);
  const ano = +u.get("ano");
  if (ano >= ANOS.ini && ano <= ANOS.fim) cruz.ano = ano;
  if (GRADE[u.get("uf")]) { cruz.uf = u.get("uf"); cruz.ufPapel = PAPEL_UF[u.get("papel_uf")] ? u.get("papel_uf") : "origem"; }
  if (u.get("periodico")) cruz.fonte = u.get("periodico");
  if (temPatentes && u.get("area")) cruz.area = u.get("area");
  if (temPatentes && u.get("depositante")) cruz.dep = await depositante(u.get("depositante"));
}

// Mapa de verdade com a malha das UFs do IBGE; sem a malha, fica o mapa em grade.
async function carregarMalha() {
  try {
    const r = await fetch("dados/brasil/uf.geojson");
    if (!r.ok) return;
    echarts.registerMap("BR", await r.json());
    $("mapa").className = "mapa-geo";
    graficos.mapa = echarts.init($("mapa"));
    temMalha = true;
  } catch (e) { console.warn("Malha das UFs indisponível; usando a grade.", e); }
}

async function iniciar() {
  await abrirBase();
  montarFiltros(atualizar);
  document.querySelectorAll(".alternar button").forEach((b) => b.onclick = () => {
    papel = b.dataset.papel;
    document.querySelectorAll(".alternar button").forEach((x) => {
      x.classList.toggle("ativo", x === b); x.setAttribute("aria-pressed", x === b);
    });
    desenharMapa();
  });
  $("busca").onsubmit = (e) => { e.preventDefault(); buscar(); };
  $("mais-artigos").onclick = () => buscar(true);
  $("busca-pes").onsubmit = (e) => { e.preventDefault(); listarPesquisadores(); };
  $("mais-pes").onclick = () => listarPesquisadores(true);
  vigiarPesquisadores();

  await carregarMalha();
  await carregarProducao();
  await carregarPatentes();
  graficos.anos = echarts.init($("g-anos"));
  graficos.ranking = echarts.init($("g-ranking"));
  if (temPatentes) {
    graficos.patAnos = echarts.init($("g-pat-anos"));
    graficos.patAreas = echarts.init($("g-pat-areas"));
    $("mais-patentes").onclick = () => listarPatentes(true);
    cliqueCategoria(graficos.patAnos, "x", (ano) => alternar("ano", +ano));
    cliqueCategoria(graficos.patAreas, "y", (area) => alternar("area", area));
    montarBuscaDepositante();
  }
  cliqueCategoria(graficos.anos, "x", (ano) => alternar("ano", +ano));
  cliqueCategoria(graficos.ranking, "y", clicouRanking);
  if (temMalha) graficos.mapa.on("click", (p) => clicouUf(p.name));
  $("fechar-gaveta").onclick = fecharGaveta;
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("gaveta").hidden) fecharGaveta(); });
  addEventListener("resize", () => Object.values(graficos).forEach((g) => g.resize()));
  $("status").textContent = "";
  await lerUrl();
  await atualizar();
  if (cruz.dep) abrirGaveta(cruz.dep.chave);
  if (location.hash === "#artigos") $("artigos").scrollIntoView();
  if (location.hash === "#pesquisadores") { await listarPesquisadores(); $("pesquisadores").scrollIntoView(); }
}

async function atualizar() {
  $("status").textContent = "Atualizando...";
  if (!estado.produto) cruz.fonte = null;
  desenharEtiquetas();
  gravarUrl();
  const w = ondeA();
  const [k] = await linhas(`select count(*)::int n, avg(is_oa::int) oa, avg(internacional::int) inter,
                            avg((uf_aplicacao is not null)::int) aplic from a ${w}`);
  $("k-artigos").textContent = fmt.format(k.n);
  $("k-oa").textContent = k.n ? pct(k.oa) : "-";
  $("k-int").textContent = k.n ? pct(k.inter) : "-";
  $("k-aplic").textContent = k.n ? pct(k.aplic) : "-";

  const anos = await linhas(`select ano::int ano, count(*)::int n from a ${ondeA("ano")} group by ano order by ano`);
  desenharAnos(anos);

  let rank, titulo, sel = null;
  if (estado.produto) {
    titulo = `Periódicos com mais artigos sobre ${nome(estado.produto).toLowerCase()}`;
    rank = await linhas(`select fonte rotulo, fonte chave, count(*)::int n from a ${ondeA("fonte")} and fonte is not null group by fonte order by n desc limit 15`);
    if (cruz.fonte && !rank.some((r) => r.chave === cruz.fonte)) rank.push({ rotulo: cruz.fonte, chave: cruz.fonte, n: (await linhas(`select count(*)::int n from a ${ondeA()}`))[0].n });
    rankModo = "fonte"; sel = cruz.fonte;
  } else if (estado.categoria) {
    titulo = `Artigos por produto | ${estado.categoria}`;
    rank = await linhas(`select p chave, count(*)::int n from (select unnest(produtos) p, categorias from a ${w})
                         where p in (select produto from pc where categoria = '${esc(estado.categoria)}')
                         group by p order by n desc`);
    rank.forEach((r) => r.rotulo = nome(r.chave));
    rankModo = "produto";
  } else {
    titulo = "Artigos por categoria de produto";
    rank = await linhas(`select c rotulo, c chave, count(*)::int n from (select unnest(categorias) c from a ${w}) group by c order by n desc`);
    rankModo = "categoria";
  }
  rankDados = rank;
  $("t-ranking").textContent = titulo;
  desenharRanking(rank, sel);
  await desenharMapa();
  if (temPatentes) await atualizarPatentes(anos);
  $("status").textContent = DICA;
  pesquisadoresMudaram();
  await buscar();
}

function eixoBase() {
  const sec = css("--text-secondary"), grid = css("--grid");
  return { axisLine: { lineStyle: { color: grid } }, axisTick: { show: false },
           axisLabel: { color: sec, fontSize: 11 }, splitLine: { lineStyle: { color: grid } } };
}

function tooltipBase() {
  return { trigger: "axis", axisPointer: { type: "shadow" }, backgroundColor: css("--surface-1"),
           borderColor: css("--border"), textStyle: { color: css("--text-primary"), fontSize: 12 },
           valueFormatter: (v) => fmt.format(v) };
}

// Barra apagada quando há outra escolhida no mesmo gráfico.
const destaque = (v, sel) => (sel != null && String(v) !== String(sel) ? { itemStyle: { opacity: 0.35 } } : {});

// Clique em qualquer ponto da faixa de uma categoria: a barra, o vão acima dela ou, no eixo vertical, o rótulo.
function cliqueCategoria(g, eixo, aoClicar) {
  g.getZr().on("click", (ev) => {
    const cats = g.getOption()[eixo + "Axis"][0].data;
    if (!cats?.length) return;
    const pt = [ev.offsetX, ev.offsetY];
    if (eixo === "x" && !g.containPixel({ gridIndex: 0 }, pt)) return;
    const i = Math.round(g.convertFromPixel({ [eixo + "AxisIndex"]: 0 }, eixo === "x" ? pt[0] : pt[1]));
    if (eixo === "y") {
      const passo = Math.abs(g.convertToPixel({ yAxisIndex: 0 }, 1) - g.convertToPixel({ yAxisIndex: 0 }, 0)) || 20;
      if (Math.abs(g.convertToPixel({ yAxisIndex: 0 }, i) - pt[1]) > passo / 2) return;
    }
    if (i >= 0 && i < cats.length) aoClicar(typeof cats[i] === "object" ? cats[i].value : cats[i]);
  });
}

let rankModo = "categoria", rankDados = [];
function clicouRanking(rotulo) {
  const r = rankDados.find((x) => x.rotulo === rotulo);
  if (!r) return;
  if (rankModo === "fonte") return alternar("fonte", r.chave);
  const id = rankModo === "categoria" ? "f-categoria" : "f-produto";
  $(id).value = r.chave;
  $(id).dispatchEvent(new Event("change"));
}

function clicouUf(uf) {
  if (!GRADE[uf]) return;
  const mesmo = cruz.uf === uf && cruz.ufPapel === papel;
  cruz.uf = mesmo ? null : uf;
  cruz.ufPapel = papel;
  atualizar();
}

function desenharAnos(dados) {
  const e = eixoBase();
  graficos.anos.setOption({
    animation: false,
    grid: { left: 48, right: 12, top: 12, bottom: 28 },
    tooltip: tooltipBase(),
    xAxis: { type: "category", data: dados.map((d) => d.ano), ...e, splitLine: { show: false } },
    yAxis: { type: "value", ...e, axisLabel: { ...e.axisLabel, formatter: (v) => fmt.format(v) } },
    series: [{ type: "bar", name: "Artigos", data: dados.map((d) => ({ value: d.n, ...destaque(d.ano, cruz.ano) })), barMaxWidth: 28,
               itemStyle: { color: css("--series-1"), borderRadius: [4, 4, 0, 0] } }],
  }, true);
}

function desenharRanking(dados, sel = null) {
  const e = eixoBase();
  const d = [...dados].reverse();
  graficos.ranking.setOption({
    animation: false,
    grid: { left: 8, right: 56, top: 4, bottom: 4, containLabel: true },
    tooltip: tooltipBase(),
    xAxis: { type: "value", show: false },
    yAxis: { type: "category", data: d.map((x) => x.rotulo), ...e, splitLine: { show: false },
             axisLabel: { ...e.axisLabel, color: css("--text-primary"), width: 190, overflow: "truncate" } },
    series: [{ type: "bar", name: "Artigos", data: d.map((x) => ({ value: x.n, ...destaque(x.chave, sel) })), barMaxWidth: 18,
               itemStyle: { color: css("--series-1"), borderRadius: [0, 4, 4, 0] },
               label: { show: true, position: "right", color: css("--text-secondary"), fontSize: 11,
                        formatter: (p) => fmt.format(p.value) } }],
  }, true);
}

// Produção do IBGE (PAM, PPM, PEVS) por produto, UF e ano; só aparece no mapa quando há produto escolhido.
let temProducao = false;
const produtosComProducao = new Set();

async function carregarProducao() {
  try {
    const base = new URL("dados/brasil/", location.href).href;
    await linhas(`create table prod as select * from read_csv('${base}producao_uf.csv',
                  types={'valor_mil_reais':'DOUBLE','efetivo_cabecas':'DOUBLE','ano':'INTEGER'})`);
    for (const r of await linhas("select distinct produto from prod")) produtosComProducao.add(r.produto);
    temProducao = produtosComProducao.size > 0;
  } catch (e) { console.warn("Produção do IBGE indisponível.", e); }
}

function ajustarBotaoProducao() {
  const b = document.querySelector('.alternar button[data-papel="producao"]');
  if (!b) return;
  const pode = temProducao && estado.produto && produtosComProducao.has(estado.produto);
  b.hidden = !pode;
  const bp = document.querySelector('.alternar button[data-papel="patentes"]');
  if (bp) bp.hidden = !temPatentes;
  if ((!pode && papel === "producao") || (!temPatentes && papel === "patentes")) {
    papel = "origem";
    document.querySelectorAll(".alternar button").forEach((x) => {
      const on = x.dataset.papel === "origem";
      x.classList.toggle("ativo", on); x.setAttribute("aria-pressed", on);
    });
  }
}

const fmt1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
function valorTxt(n, rebanho) {
  if (rebanho) return n >= 1e6 ? `${fmt1.format(n / 1e6)} mi de cabeças` : `${fmt.format(Math.round(n))} cabeças`;
  const reais = n * 1000;
  return reais >= 1e9 ? `R$ ${fmt1.format(reais / 1e9)} bi` : reais >= 1e6 ? `R$ ${fmt1.format(reais / 1e6)} mi` : `R$ ${fmt.format(Math.round(reais))}`;
}

async function desenharMapa() {
  ajustarBotaoProducao();
  const producao = papel === "producao";
  let dados, total, rotuloN, legenda, nota, artPorUf = {}, totalArt = 0, rebanho = false;
  if (producao) {
    const p = esc(estado.produto);
    const [{ v }] = await linhas(`select count(valor_mil_reais)::int v from prod where produto = '${p}'`);
    rebanho = v === 0;
    const medida = rebanho ? "avg(efetivo_cabecas)" : "sum(valor_mil_reais)";
    const [{ fim }] = await linhas(`select max(ano)::int fim from prod where produto = '${p}'`);
    const anoFim = Math.min(estado.anoFim, fim);
    dados = (await linhas(`select uf, ${medida}::double n from prod where produto = '${p}' and ano between ${estado.anoIni} and ${anoFim}
                           group by uf having n > 0`));
    total = dados.reduce((s, d) => s + d.n, 0);
    const art = await linhas(`select uf, count(*)::int n from (select unnest(uf_origem) uf from a ${ondeA("uf")}) group by uf`);
    artPorUf = Object.fromEntries(art.map((d) => [d.uf, d.n]));
    const [{ t }] = await linhas(`select count(*)::int t from a ${ondeA("uf")} and uf_origem is not null`);
    totalArt = t;
    const periodo = estado.anoIni === anoFim ? `${anoFim}` : `${estado.anoIni} a ${anoFim}`;
    const fonte = rebanho ? "efetivo médio de cabeças, IBGE (PPM)" : "valor da produção somado, IBGE (PAM, PPM ou PEVS)";
    legenda = `${rebanho ? "Rebanho" : "Valor da produção"} de ${html(nome(estado.produto).toLowerCase())} por UF, ${periodo} (escala de raiz quadrada)`;
    rotuloN = (n) => valorTxt(n, rebanho);
    nota = `Produção: ${fonte}, em reais correntes. A lista compara a participação de cada UF na produção com a participação nos artigos (UF de origem dos autores). A produção indica uma demanda potencial por pesquisa, não mostra se a pesquisa atendeu essa demanda.`;
  } else if (papel === "patentes") {
    dados = await linhas(`select uf, count(*)::int n from (select unnest(ufs) uf from pt ${ondeP("uf")}) group by uf`);
    [{ total }] = await linhas(`select count(*)::int total from pt ${ondeP("uf")} and ufs is not null`);
    legenda = "Pedidos de patente agrícola por UF do depositante (escala de raiz quadrada)";
    rotuloN = (n) => `${fmt.format(n)} pedidos`;
    nota = "Patentes: UF dos depositantes com endereço no Brasil (INPI). Um pedido conta em cada UF dos seus depositantes. Pedido de patente não é, sozinho, prova de inovação em uso nem de impacto.";
  } else {
    const col = papel === "origem" ? "uf_origem" : "uf_aplicacao";
    dados = await linhas(`select uf, count(*)::int n from (select unnest(${col}) uf from a ${ondeA("uf")}) group by uf`);
    [{ total }] = await linhas(`select count(*)::int total from a ${ondeA("uf")} and ${col} is not null`);
    legenda = "Artigos por UF (escala de raiz quadrada)";
    rotuloN = (n) => `${fmt.format(n)} artigos`;
    nota = papel === "origem"
      ? "Origem: UF das instituições dos autores. Contagem inteira: um artigo conta em cada UF das suas instituições. Pode ser a sede da instituição, e não o lugar onde a pesquisa foi feita."
      : "Aplicação: UF, município ou \"Cidade, UF\" citados no título ou no resumo. Só cerca de um quarto dos artigos cita o lugar. Citar um estado não garante que a pesquisa foi feita para ele.";
  }
  const porUf = Object.fromEntries(dados.map((d) => [d.uf, d.n]));
  const max = Math.max(1, ...dados.map((d) => d.n));
  const passos = [1, 2, 3, 4, 5, 6, 7].map((i) => css(`--seq-${i}`));
  const cor = (n) => !n ? css("--seq-0") : passos[Math.min(6, Math.floor(Math.sqrt(n / max) * 7))];
  const claro = (n) => n && Math.sqrt(n / max) * 7 >= 3.5;
  const partes = (uf) => {
    const n = porUf[uf] || 0;
    let t = rotuloN(n);
    if (producao) t += ` (${pct(n / Math.max(1, total))} do Brasil)<br>${fmt.format(artPorUf[uf] || 0)} artigos (${pct((artPorUf[uf] || 0) / Math.max(1, totalArt))})`;
    return t;
  };

  if (temMalha) {
    const nomes = Object.fromEntries(echarts.getMap("BR").geoJSON.features.map((f) => [f.properties.sigla, f.properties.nome]));
    graficos.mapa.setOption({
      tooltip: { trigger: "item", formatter: (p) => `<b>${html(nomes[p.name] || p.name)}</b><br>${partes(p.name)}` },
      series: [{
        type: "map", map: "BR", nameProperty: "sigla", roam: false, aspectScale: 0.95, layoutCenter: ["50%", "50%"], layoutSize: "98%",
        selectedMode: false,
        itemStyle: { borderColor: "#ffffff", borderWidth: 1 },
        label: { show: true, fontSize: 10, fontWeight: 600, formatter: (p) => p.name },
        labelLayout: { hideOverlap: true },
        emphasis: { itemStyle: { borderColor: css("--text-primary"), borderWidth: 2 }, label: { show: true } },
        data: Object.keys(GRADE).map((uf) => {
          const n = porUf[uf] || 0;
          const tinta = claro(n) ? "#ffffff" : css("--text-primary");
          const borda = cruz.uf === uf ? { borderColor: css("--text-primary"), borderWidth: 2.5 } : {};
          const fora = cruz.uf && cruz.uf !== uf ? { opacity: 0.55 } : {};
          return { name: uf, value: n, itemStyle: { areaColor: cor(n), ...borda, ...fora }, label: { color: tinta },
                   emphasis: { itemStyle: { areaColor: cor(n), ...borda }, label: { color: tinta } } };
        }),
      }],
    }, true);
  } else {
    const mapa = $("mapa");
    mapa.innerHTML = "";
    for (const [uf, [c, l]] of Object.entries(GRADE)) {
      const n = porUf[uf] || 0;
      const el = document.createElement("div");
      el.className = cruz.uf === uf ? "uf sel" : "uf";
      el.onclick = () => clicouUf(uf);
      el.style.gridColumn = c + 1; el.style.gridRow = l + 1;
      el.style.background = cor(n);
      el.style.color = claro(n) ? "#ffffff" : css("--text-primary");
      el.innerHTML = `${uf}<small>${producao ? pct(n / Math.max(1, total)) : fmt.format(n)}</small>`;
      el.setAttribute("aria-label", `${uf}: ${rotuloN(n)}`);
      el.onmousemove = (ev) => dica(ev, `<b>${uf}</b><br>${partes(uf)}`);
      el.onmouseleave = () => ($("tooltip").hidden = true);
      mapa.appendChild(el);
    }
  }
  const top = [...dados].sort((x, y) => y.n - x.n).slice(0, 5);
  const resumo = producao
    ? `Participação na produção e nos artigos<ol>${top.map((t) => `<li>${t.uf}: ${pct(t.n / Math.max(1, total))} da produção · ${pct((artPorUf[t.uf] || 0) / Math.max(1, totalArt))} dos artigos</li>`).join("")}</ol>`
    : `${fmt.format(total)} ${papel === "patentes" ? "pedidos" : "artigos"} com UF identificada<ol>${top.map((t) => `<li>${t.uf}: ${fmt.format(t.n)}</li>`).join("")}</ol>`;
  $("mapa-legenda").innerHTML = `${legenda}
    <div class="barra">${passos.map((p) => `<span style="background:${p}"></span>`).join("")}</div>
    <div class="extremos"><span>${producao ? "pouco" : "poucos"}</span><span>${producao ? rotuloN(max) : fmt.format(max)}</span></div>
    <div class="top-ufs">${resumo}</div>`;
  $("nota-mapa").textContent = nota;
}

function dica(ev, conteudo) {
  const t = $("tooltip");
  t.innerHTML = conteudo; t.hidden = false;
  t.style.left = ev.clientX + 14 + "px"; t.style.top = ev.clientY + 14 + "px";
}

// As duas listas se preenchem sozinhas a cada mudança de filtro: começam curtas e crescem no botão "Mostrar mais".
// "vez" descarta a resposta de um recorte que já mudou enquanto a consulta rodava.
const PRIMEIROS = 20;

let vezArt = 0;
async function buscar(mais = false) {
  const minha = ++vezArt;
  const q = $("q").value.trim();
  const tab = $("resultados"), tbody = tab.querySelector("tbody");
  const pula = mais ? tbody.rows.length : 0;
  if (!mais) $("mais-artigos").hidden = true;
  const termos = q.split(/\s+/).filter(Boolean).map((t) => `and titulo ilike '%${esc(t)}%'`).join(" ");
  const w = `${ondeA()} ${termos}`;
  const [{ n }] = await linhas(`select count(*)::int n from a ${w}`);
  const res = await linhas(`select ano::int ano, titulo, doi, id, produtos, uf_origem, citacoes::int citacoes
                            from a ${w} order by citacoes desc nulls last, ano desc, id limit ${mais ? 100 : PRIMEIROS} offset ${pula}`);
  if (minha !== vezArt) return;
  const mostrados = pula + res.length;
  $("busca-info").textContent = `${fmt.format(n)} artigos${q ? ` com "${q}" no título` : " no recorte"}; mostrando ${fmt.format(mostrados)}, os mais citados primeiro.`;
  const corpo = res.map((r) => {
    const link = r.doi ? `https://doi.org/${r.doi}` : `https://openalex.org/${r.id}`;
    const prods = (r.produtos?.toArray?.() ?? r.produtos ?? []).map(nome).join(", ");
    const ufs = (r.uf_origem?.toArray?.() ?? r.uf_origem ?? []).join(", ");
    return `<tr><td>${r.ano}</td><td><a href="${html(link)}" target="_blank" rel="noopener">${html(r.titulo)}</a></td>
            <td>${html(prods)}</td><td>${html(ufs)}</td><td class="num">${fmt.format(r.citacoes ?? 0)}</td></tr>`;
  }).join("");
  tbody.innerHTML = mais ? tbody.innerHTML + corpo : corpo;
  tab.hidden = n === 0;
  $("mais-artigos").hidden = mostrados >= n;
}


// Pesquisadores do recorte: autores com afiliação no Brasil (OpenAlex), cerca de 10 MB
// baixados só quando a pessoa chega perto da seção, para não pesar na abertura do painel.
let pesPerto = false, pesPendente = false;

function vigiarPesquisadores() {
  new IntersectionObserver(([e]) => {
    pesPerto = e.isIntersecting;
    if (pesPerto && pesPendente) listarPesquisadores();
  }, { rootMargin: "1000px 0px" }).observe($("pesquisadores"));
}

function pesquisadoresMudaram() {
  vezPes++;
  pesPendente = true;
  $("pes-info").textContent = "Carregando os pesquisadores do recorte...";
  $("pes-tabela").hidden = $("mais-pes").hidden = true;
  if (pesPerto) listarPesquisadores();
}

let vezPes = 0;
async function listarPesquisadores(mais = false) {
  const minha = ++vezPes;
  const info = $("pes-info"), tab = $("pes-tabela"), tbody = tab.querySelector("tbody");
  const pula = mais ? tbody.rows.length : 0;
  if (!mais) { pesPendente = false; info.textContent = "Carregando os pesquisadores do recorte..."; $("mais-pes").hidden = true; }
  const abriu = await abrirAutores();
  if (minha !== vezPes) return;
  if (!abriu) { pesPendente = true; info.textContent = "A lista de pesquisadores não carregou agora. Tente de novo em instantes."; return; }
  const q = $("q-pes").value.trim();
  const filtroQ = q ? `where strip_accents(lower(au.autor)) like strip_accents(lower('%${esc(q)}%'))
      or strip_accents(lower(s.inst)) like strip_accents(lower('%${esc(q)}%'))` : "";
  const base = `with r as (select id, ano, citacoes from a ${ondeA()}),
    p as (select aa.autor_id, aa.instituicoes, r.* from aa join r using (id)),
    s as (select autor_id, count(*)::int n, sum(citacoes)::int cit, min(ano)::int a0, max(ano)::int a1,
          mode(instituicoes[1]) inst from p group by autor_id),
    homo as (select lower(autor) k, count(*) c from autores group by 1)
    select s.*, au.autor, au.orcid, coalesce(h.c, 1) > 1 homonimo from s join autores au using (autor_id)
    left join homo h on h.k = lower(au.autor) ${filtroQ}`;
  const [{ n }] = await linhas(`select count(*)::int n from (${base})`);
  const rs = await linhas(`${base} order by n desc, cit desc, autor, autor_id limit ${mais ? 50 : PRIMEIROS} offset ${pula}`);
  if (minha !== vezPes) return;
  const mostrados = pula + rs.length;
  info.textContent = `${fmt.format(n)} pesquisadores${q ? ` com "${q}" no nome ou na instituição` : " no recorte"}; mostrando ${fmt.format(mostrados)}, de quem mais publicou para quem menos.`;
  const corpo = rs.map((r) => `<tr><td><a href="https://openalex.org/${html(r.autor_id)}" target="_blank" rel="noopener">${html(r.autor)}</a>${r.homonimo ? " *" : ""}</td>
      <td>${html(r.inst ?? "")}</td><td class="num">${fmt.format(r.n)}</td><td class="num">${fmt.format(r.cit ?? 0)}</td>
      <td>${r.a0 === r.a1 ? r.a0 : `${r.a0} a ${r.a1}`}</td>
      <td>${r.orcid ? `<a href="https://orcid.org/${html(r.orcid)}" target="_blank" rel="noopener">${html(r.orcid)}</a>` : ""}</td></tr>`).join("");
  tbody.innerHTML = mais ? tbody.innerHTML + corpo : corpo;
  tab.hidden = n === 0;
  $("mais-pes").hidden = mostrados >= n;
}

// Patentes: pedidos de patente agrícola do INPI (BADEPI) com depositante no Brasil.
let temPatentes = false;

async function carregarPatentes() {
  try {
    const base = new URL("dados/brasil/", location.href).href;
    await linhas(`create table pt as select * from read_parquet('${base}patentes.parquet')`);
    await linhas(`create table pd as select * from read_parquet('${base}patente_depositante.parquet')`);
    await linhas(`create table ai as select id, instituicao_id from read_parquet('${base}artigo_instituicao.parquet')`);
    temPatentes = true;
    $("patentes").hidden = false;
  } catch (e) { console.warn("Patentes do INPI indisponíveis.", e); }
}

async function atualizarPatentes(anosArtigos) {
  const w = ondeP();
  const [k] = await linhas(`select count(*)::int n,
      count(*) filter (where list_contains(tipos_depositante, 'Universidade ou instituto federal'))::int univ,
      count(*) filter (where list_contains(tipos_depositante, 'Pesquisa pública e fomento'))::int pesq,
      count(*) filter (where list_contains(tipos_depositante, 'Empresa e outras'))::int emp from pt ${w}`);
  $("k-pat").textContent = fmt.format(k.n);
  $("k-pat-univ").textContent = fmt.format(k.univ);
  $("k-pat-pesq").textContent = fmt.format(k.pesq);
  $("k-pat-emp").textContent = fmt.format(k.emp);

  const pat = Object.fromEntries((await linhas(`select ano::int ano, count(*)::int n from pt ${ondeP("ano")} group by ano`)).map((d) => [d.ano, d.n]));
  const anos = [];
  for (let y = estado.anoIni; y <= estado.anoFim; y++) anos.push(y);
  const art = Object.fromEntries(anosArtigos.map((d) => [d.ano, d.n]));
  const e = eixoBase();
  graficos.patAnos.setOption({
    animation: false,
    legend: { bottom: 0, left: "center", textStyle: { color: css("--text-secondary"), fontSize: 11 } },
    grid: { left: 48, right: 48, top: 28, bottom: 52 },
    tooltip: tooltipBase(),
    xAxis: { type: "category", data: anos, ...e, splitLine: { show: false } },
    yAxis: [
      { type: "value", name: "artigos", ...e, nameTextStyle: { color: css("--text-secondary"), fontSize: 11 },
        axisLabel: { ...e.axisLabel, formatter: (v) => fmt.format(v) } },
      { type: "value", name: "pedidos", ...e, splitLine: { show: false }, nameTextStyle: { color: css("--text-secondary"), fontSize: 11 },
        axisLabel: { ...e.axisLabel, formatter: (v) => fmt.format(v) } },
    ],
    series: [
      { type: "bar", name: "Artigos", data: anos.map((y) => ({ value: art[y] || 0, ...destaque(y, cruz.ano) })), barMaxWidth: 28,
        itemStyle: { color: css("--seq-2"), borderRadius: [4, 4, 0, 0] } },
      { type: "line", name: "Pedidos de patente", yAxisIndex: 1, data: anos.map((y) => pat[y] || 0), symbolSize: (v, p) => (cruz.ano === anos[p.dataIndex] ? 12 : 6),
        itemStyle: { color: css("--series-2") }, lineStyle: { color: css("--series-2"), width: 2.5 } },
    ],
  }, true);

  const areas = await linhas(`select a rotulo, count(*)::int n from (select unnest(areas) a from pt ${ondeP("area")}) group by a order by n desc`);
  const d = [...areas].reverse();
  graficos.patAreas.setOption({
    animation: false,
    grid: { left: 8, right: 48, top: 4, bottom: 4, containLabel: true },
    tooltip: tooltipBase(),
    xAxis: { type: "value", show: false },
    yAxis: { type: "category", data: d.map((x) => x.rotulo), ...e, splitLine: { show: false },
             axisLabel: { ...e.axisLabel, color: css("--text-primary"), width: 200, overflow: "truncate" } },
    series: [{ type: "bar", name: "Pedidos", data: d.map((x) => ({ value: x.n, ...destaque(x.rotulo, cruz.area) })), barMaxWidth: 18,
               itemStyle: { color: css("--series-2"), borderRadius: [0, 4, 4, 0] },
               label: { show: true, position: "right", color: css("--text-secondary"), fontSize: 11, formatter: (p) => fmt.format(p.value) } }],
  }, true);

  const deps = await linhas(`
    with dep as (
      select chave, any_value(nome) nome, any_value(tipo) tipo, count(distinct pedido)::int n, any_value(instituicao_ids) ids
      from pd where pedido in (select pedido from pt ${ondeP("dep")}) group by chave order by n desc, nome limit 15),
    ids as (select chave, unnest(ids) iid from dep),
    art as (select i.chave, count(distinct x.id)::int art from ids i join ai x on x.instituicao_id = i.iid
            join (select id from a ${ondeA("dep")}) f on f.id = x.id group by i.chave)
    select dep.chave, nome, tipo, n, ids is not null ligado, coalesce(art.art, 0)::int art
    from dep left join art using (chave) order by n desc, nome`);
  if (cruz.dep && !deps.some((r) => r.chave === cruz.dep.chave)) {
    const [n] = await linhas(`select count(*)::int n from pt ${ondeP()}`);
    const [art] = await linhas(`select count(*)::int n from a ${ondeA()}`);
    deps.push({ chave: cruz.dep.chave, nome: cruz.dep.nome, tipo: cruz.dep.tipo, n: n.n, ligado: !!cruz.dep.ids?.length, art: art.n });
  }
  const tb = $("pat-depositantes").querySelector("tbody");
  tb.innerHTML = deps.map((r) => `<tr${cruz.dep?.chave === r.chave ? ' class="sel"' : ""}><td>${r.chave === "pf" ? html(r.nome)
      : `<button type="button" class="nome-dep" data-chave="${html(r.chave)}" title="Ver tudo o que pediu e filtrar o painel">${html(r.nome)}</button>`}</td><td><small>${html(r.tipo)}</small></td>
      <td class="num">${fmt.format(r.n)}</td><td class="num">${r.ligado ? fmt.format(r.art) : "-"}</td></tr>`).join("")
    || `<tr><td colspan="4">Nenhum pedido no recorte.</td></tr>`;
  tb.querySelectorAll("button.nome-dep").forEach((b) => b.onclick = () => escolherDepositante(b.dataset.chave));
  await listarPatentes();
}

let paginaPat = 0;
async function listarPatentes(mais = false) {
  paginaPat = mais ? paginaPat + 1 : 0;
  const w = ondeP();
  const [{ n }] = await linhas(`select count(*)::int n from pt ${w}`);
  const res = await linhas(`select pedido, ano::int ano, titulo, areas, ufs from pt ${w} order by ano desc, pedido desc limit 50 offset ${paginaPat * 50}`);
  const corpo = res.map((r) => {
    const link = `https://patents.google.com/?q=(BR${encodeURIComponent(r.pedido)})`;
    const areas = (r.areas?.toArray?.() ?? r.areas ?? []).join(", ");
    const ufs = (r.ufs?.toArray?.() ?? r.ufs ?? []).join(", ");
    const t = r.titulo || "";
    const tit = t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
    return `<tr><td>${r.ano}</td><td><a href="${html(link)}" target="_blank" rel="noopener">${html(tit)}</a></td>
            <td><small>${html(areas)}</small></td><td>${html(ufs)}</td></tr>`;
  }).join("");
  const tbody = $("pat-lista").querySelector("tbody");
  tbody.innerHTML = mais ? tbody.innerHTML + corpo : corpo;
  $("mais-patentes").hidden = (paginaPat + 1) * 50 >= n;
}


// Depositantes: busca, filtro e janela lateral com tudo o que cada um pediu desde 2000.
const lista = (v) => v?.toArray?.() ?? v ?? [];
const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

async function depositante(chave) {
  const [r] = await linhas(`select chave, any_value(nome) nome, any_value(tipo) tipo, any_value(instituicao_ids) ids
                            from pd where chave = '${esc(chave)}' and chave <> 'pf' group by chave`);
  return r ? { chave: r.chave, nome: r.nome, tipo: r.tipo, ids: lista(r.ids) } : null;
}

async function escolherDepositante(chave) {
  const d = await depositante(chave);
  if (!d) return;
  cruz.dep = d;
  atualizar();
  abrirGaveta(chave);
}

function fecharGaveta() {
  $("gaveta").hidden = true;
}

let paginaGaveta = 0;
async function abrirGaveta(chave, mais = false) {
  const d = cruz.dep?.chave === chave ? cruz.dep : await depositante(chave);
  if (!d) return;
  const k = esc(chave);
  const seus = `pedido in (select pedido from pd where chave = '${k}')`;
  paginaGaveta = mais ? paginaGaveta + 1 : 0;
  const corpo = $("gaveta-corpo");
  const pedidos = await linhas(`select pedido, ano::int ano, titulo, areas from pt where ${seus} order by ano desc, pedido desc
                                limit 50 offset ${paginaGaveta * 50}`);
  const linhasPed = pedidos.map((r) => {
    const t = r.titulo || "";
    const tit = t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
    return `<tr><td>${r.ano}</td><td><a href="https://patents.google.com/?q=(BR${encodeURIComponent(r.pedido)})" target="_blank" rel="noopener">${html(tit)}</a>
            <br><small>${html(r.pedido)} · ${html(lista(r.areas).join(", "))}</small></td></tr>`;
  }).join("");
  if (mais) {
    corpo.querySelector("#g-ped tbody").insertAdjacentHTML("beforeend", linhasPed);
    corpo.querySelector("#g-mais").hidden = (paginaGaveta + 1) * 50 >= +corpo.dataset.total;
    return;
  }
  const [t] = await linhas(`select count(*)::int n, count(*) filter (where ano >= 2014)::int recente, min(ano)::int ini, max(ano)::int fim from pt where ${seus}`);
  const ufs = (await linhas(`select distinct uf from pd where chave = '${k}' and uf is not null order by uf`)).map((r) => r.uf);
  const porAno = Object.fromEntries((await linhas(`select ano::int ano, count(*)::int n from pt where ${seus} group by ano`)).map((r) => [r.ano, r.n]));
  const areas = await linhas(`select a rotulo, count(*)::int n from (select unnest(areas) a from pt where ${seus}) group by a order by n desc`);
  const prods = await linhas(`select p rotulo, count(*)::int n from (select unnest(produtos) p from pt where ${seus}) group by p order by n desc limit 8`);
  const parceiros = await linhas(`select chave, any_value(nome) nome, count(distinct pedido)::int n from pd
                                  where ${seus} and chave <> '${k}' group by chave order by n desc, nome limit 8`);
  let art = null;
  if (d.ids.length) {
    [{ n: art }] = await linhas(`select count(distinct id)::int n from ai where instituicao_id in (${d.ids.map((i) => `'${esc(i)}'`).join(",")})`);
  }
  const barras = (itens, total, rotulo = (r) => html(r.rotulo)) => itens.length
    ? `<ul class="barras">${itens.map((r) => `<li><span class="b">${rotulo(r)}<i style="width:${Math.max(2, (r.n / total) * 100)}%"></i></span><span class="num">${fmt.format(r.n)}</span></li>`).join("")}</ul>`
    : `<p class="nota">Nenhum.</p>`;
  const nomeBusca = d.nome.replace(/\s*\(.*\)\s*/g, " ").trim();
  corpo.dataset.total = t.n;
  corpo.innerHTML = `
    <h2>${html(d.nome)}</h2>
    <p class="meta">${html(d.tipo)}${ufs.length ? ` · ${ufs.join(", ")}` : ""}</p>
    <div class="tiles">
      <div class="tile"><span class="tile-num">${fmt.format(t.n)}</span><span class="tile-rot">pedidos de patente agrícola de ${t.ini ?? 2000} a ${t.fim ?? 2025}</span></div>
      <div class="tile"><span class="tile-num">${fmt.format(t.recente)}</span><span class="tile-rot">desde 2014</span></div>
      <div class="tile"><span class="tile-num">${art == null ? "-" : fmt.format(art)}</span><span class="tile-rot">artigos de ${ANOS.ini} a ${ANOS.fim} ${art == null ? "(sem ligação com a OpenAlex)" : "pelas instituições ligadas"}</span></div>
    </div>
    <div class="acoes">
      <a href="#patentes" id="g-ver-painel">Ver o painel filtrado por ${html(d.nome.length > 40 ? "este depositante" : d.nome)}</a>
      <a href="https://patents.google.com/?assignee=${encodeURIComponent(nomeBusca)}&country=BR" target="_blank" rel="noopener">Buscar no Google Patents</a>
    </div>
    <h3>Pedidos por ano</h3>
    <div id="g-dep-anos" class="grafico"></div>
    <h3>Áreas técnicas</h3>${barras(areas, t.n)}
    <h3>Produtos no título</h3>${barras(prods, t.n, (r) => html(nome(r.rotulo)))}
    <h3>Pediu junto com</h3>${barras(parceiros, t.n, (r) => r.chave === "pf" ? html(r.nome) : `<button type="button" data-chave="${html(r.chave)}">${html(r.nome)}</button>`)}
    <h3>Pedidos</h3>
    <table id="g-ped"><tbody>${linhasPed}</tbody></table>
    <button type="button" id="g-mais" class="mais" ${t.n > 50 ? "" : "hidden"}>Mostrar mais 50</button>
    <p class="nota">Fonte: INPI, BADEPI v12. Áreas e produtos contam mais de uma vez quando o pedido tem mais de uma. O título leva à busca do pedido no Google Patents.</p>`;
  $("gaveta").hidden = false;
  $("gaveta").scrollTop = 0;
  corpo.querySelector("#g-mais").onclick = () => abrirGaveta(chave, true);
  corpo.querySelector("#g-ver-painel").onclick = (e) => { e.preventDefault(); fecharGaveta(); $("patentes").scrollIntoView({ behavior: "smooth" }); };
  corpo.querySelectorAll("button[data-chave]").forEach((b) => b.onclick = () => escolherDepositante(b.dataset.chave));

  graficos.depAnos?.dispose();
  graficos.depAnos = echarts.init($("g-dep-anos"));
  const anos = [];
  for (let y = 2000; y <= 2025; y++) anos.push(y);
  const e = eixoBase();
  graficos.depAnos.setOption({
    animation: false,
    grid: { left: 32, right: 8, top: 8, bottom: 24 },
    tooltip: tooltipBase(),
    xAxis: { type: "category", data: anos, ...e, splitLine: { show: false }, axisLabel: { ...e.axisLabel, interval: 4 } },
    yAxis: { type: "value", minInterval: 1, ...e },
    series: [{ type: "bar", name: "Pedidos", data: anos.map((y) => porAno[y] || 0), barMaxWidth: 12,
               itemStyle: { color: css("--series-2"), borderRadius: [3, 3, 0, 0] } }],
  });
}

function montarBuscaDepositante() {
  const ent = $("q-dep"), sug = $("sug-dep");
  let itens = [], ativo = -1, vez = 0;
  const fechar = () => { sug.hidden = true; ent.setAttribute("aria-expanded", "false"); ativo = -1; };
  const marcar = () => sug.querySelectorAll("li[data-chave]").forEach((li, i) => li.setAttribute("aria-selected", i === ativo));
  const escolher = (i) => {
    const it = itens[i];
    if (!it) return;
    fechar();
    ent.value = "";
    escolherDepositante(it.chave);
  };
  ent.oninput = async () => {
    const termos = semAcento(ent.value).split(/\s+/).filter((x) => x.length > 1);
    const minha = ++vez;
    if (!termos.length) return fechar();
    const cond = termos.map((x) => `strip_accents(lower(nome)) like '%${esc(x)}%'`).join(" and ");
    const r = await linhas(`select chave, any_value(nome) nome, any_value(tipo) tipo, count(distinct pedido)::int n
                            from pd where chave <> 'pf' and ${cond} group by chave order by n desc, nome limit 10`);
    if (minha !== vez) return;
    itens = r; ativo = r.length ? 0 : -1;
    sug.innerHTML = r.length
      ? r.map((x, i) => `<li role="option" data-chave="${html(x.chave)}" data-i="${i}"><span>${html(x.nome)}</span><small>${fmt.format(x.n)} ${x.n === 1 ? "pedido" : "pedidos"}</small></li>`).join("")
      : `<li class="vazio">Nenhum depositante com esse nome. Pessoas físicas não aparecem pelo nome.</li>`;
    sug.querySelectorAll("li[data-chave]").forEach((li) => li.onmousedown = (e) => { e.preventDefault(); escolher(+li.dataset.i); });
    sug.hidden = false; ent.setAttribute("aria-expanded", "true");
    marcar();
  };
  ent.onkeydown = (e) => {
    if (sug.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      ativo = (ativo + (e.key === "ArrowDown" ? 1 : -1) + itens.length) % Math.max(1, itens.length);
      marcar();
    } else if (e.key === "Enter") { e.preventDefault(); escolher(Math.max(0, ativo)); }
    else if (e.key === "Escape") fechar();
  };
  ent.onblur = () => setTimeout(fechar, 100);
}

iniciar().catch((e) => { $("status").textContent = "Erro ao carregar a base: " + e.message; console.error(e); });
