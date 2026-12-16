import { $, nome, esc, html, linhas, abrirBase, montarFiltros, onde, filtro as estado, relevo, GRADE } from "./base.js";

relevo();



const fmt = new Intl.NumberFormat("pt-BR");
const pct = (x) => (x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 }) + "%";
const css = (v) => getComputedStyle(document.querySelector(".viz-root")).getPropertyValue(v).trim();

let papel = "origem";
let temMalha = false;
const graficos = {};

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

  await carregarMalha();
  await carregarProducao();
  await carregarPatentes();
  graficos.anos = echarts.init($("g-anos"));
  graficos.ranking = echarts.init($("g-ranking"));
  if (temPatentes) {
    graficos.patAnos = echarts.init($("g-pat-anos"));
    graficos.patAreas = echarts.init($("g-pat-areas"));
    $("mais-patentes").onclick = () => listarPatentes(true);
  }
  addEventListener("resize", () => Object.values(graficos).forEach((g) => g.resize()));
  $("status").textContent = "";
  await atualizar();
  if (location.hash === "#artigos") { await buscar(); $("artigos").scrollIntoView(); }
}

async function atualizar() {
  $("status").textContent = "Atualizando...";
  const w = onde();
  const [k] = await linhas(`select count(*)::int n, avg(is_oa::int) oa, avg(internacional::int) inter,
                            avg((uf_aplicacao is not null)::int) aplic from a ${w}`);
  $("k-artigos").textContent = fmt.format(k.n);
  $("k-oa").textContent = k.n ? pct(k.oa) : "-";
  $("k-int").textContent = k.n ? pct(k.inter) : "-";
  $("k-aplic").textContent = k.n ? pct(k.aplic) : "-";

  const anos = await linhas(`select ano::int ano, count(*)::int n from a ${w} group by ano order by ano`);
  desenharAnos(anos);

  let rank, titulo;
  if (estado.produto) {
    titulo = `Periódicos com mais artigos sobre ${nome(estado.produto).toLowerCase()}`;
    rank = await linhas(`select fonte rotulo, count(*)::int n from a ${w} and fonte is not null group by fonte order by n desc limit 15`);
  } else if (estado.categoria) {
    titulo = `Artigos por produto | ${estado.categoria}`;
    rank = await linhas(`select p rotulo, count(*)::int n from (select unnest(produtos) p, categorias from a ${w})
                         where p in (select produto from pc where categoria = '${esc(estado.categoria)}')
                         group by p order by n desc`);
    rank.forEach((r) => r.rotulo = nome(r.rotulo));
  } else {
    titulo = "Artigos por categoria de produto";
    rank = await linhas(`select c rotulo, count(*)::int n from (select unnest(categorias) c from a ${w}) group by c order by n desc`);
  }
  $("t-ranking").textContent = titulo;
  desenharRanking(rank);
  await desenharMapa();
  if (temPatentes) await atualizarPatentes(anos);
  $("status").textContent = "";
  if (!$("resultados").hidden || $("q").value.trim()) await buscar();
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

function desenharAnos(dados) {
  const e = eixoBase();
  graficos.anos.setOption({
    animation: false,
    grid: { left: 48, right: 12, top: 12, bottom: 28 },
    tooltip: tooltipBase(),
    xAxis: { type: "category", data: dados.map((d) => d.ano), ...e, splitLine: { show: false } },
    yAxis: { type: "value", ...e, axisLabel: { ...e.axisLabel, formatter: (v) => fmt.format(v) } },
    series: [{ type: "bar", name: "Artigos", data: dados.map((d) => d.n), barMaxWidth: 28,
               itemStyle: { color: css("--series-1"), borderRadius: [4, 4, 0, 0] } }],
  }, true);
}

function desenharRanking(dados) {
  const e = eixoBase();
  const d = [...dados].reverse();
  graficos.ranking.setOption({
    animation: false,
    grid: { left: 8, right: 56, top: 4, bottom: 4, containLabel: true },
    tooltip: tooltipBase(),
    xAxis: { type: "value", show: false },
    yAxis: { type: "category", data: d.map((x) => x.rotulo), ...e, splitLine: { show: false },
             axisLabel: { ...e.axisLabel, color: css("--text-primary"), width: 190, overflow: "truncate" } },
    series: [{ type: "bar", name: "Artigos", data: d.map((x) => x.n), barMaxWidth: 18,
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
    const art = await linhas(`select uf, count(*)::int n from (select unnest(uf_origem) uf from a ${onde()}) group by uf`);
    artPorUf = Object.fromEntries(art.map((d) => [d.uf, d.n]));
    const [{ t }] = await linhas(`select count(*)::int t from a ${onde()} and uf_origem is not null`);
    totalArt = t;
    const periodo = estado.anoIni === anoFim ? `${anoFim}` : `${estado.anoIni} a ${anoFim}`;
    const fonte = rebanho ? "efetivo médio de cabeças, IBGE (PPM)" : "valor da produção somado, IBGE (PAM, PPM ou PEVS)";
    legenda = `${rebanho ? "Rebanho" : "Valor da produção"} de ${html(nome(estado.produto).toLowerCase())} por UF, ${periodo} (escala de raiz quadrada)`;
    rotuloN = (n) => valorTxt(n, rebanho);
    nota = `Produção: ${fonte}, em reais correntes. A lista compara a participação de cada UF na produção com a participação nos artigos (UF de origem dos autores).`;
  } else if (papel === "patentes") {
    dados = await linhas(`select uf, count(*)::int n from (select unnest(ufs) uf from pt ${onde()}) group by uf`);
    [{ total }] = await linhas(`select count(*)::int total from pt ${onde()} and ufs is not null`);
    legenda = "Pedidos de patente agrícola por UF do depositante (escala de raiz quadrada)";
    rotuloN = (n) => `${fmt.format(n)} pedidos`;
    nota = "Patentes: UF dos depositantes com endereço no Brasil (INPI). Um pedido conta em cada UF dos seus depositantes.";
  } else {
    const col = papel === "origem" ? "uf_origem" : "uf_aplicacao";
    dados = await linhas(`select uf, count(*)::int n from (select unnest(${col}) uf from a ${onde()}) group by uf`);
    [{ total }] = await linhas(`select count(*)::int total from a ${onde()} and ${col} is not null`);
    legenda = "Artigos por UF (escala de raiz quadrada)";
    rotuloN = (n) => `${fmt.format(n)} artigos`;
    nota = papel === "origem"
      ? "Origem: UF das instituições dos autores. Contagem inteira: um artigo conta em cada UF das suas instituições."
      : "Aplicação: UF, município ou \"Cidade, UF\" citados no título ou no resumo. Só cerca de um quarto dos artigos cita o lugar.";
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
          return { name: uf, value: n, itemStyle: { areaColor: cor(n) }, label: { color: tinta },
                   emphasis: { itemStyle: { areaColor: cor(n) }, label: { color: tinta } } };
        }),
      }],
    }, true);
  } else {
    const mapa = $("mapa");
    mapa.innerHTML = "";
    for (const [uf, [c, l]] of Object.entries(GRADE)) {
      const n = porUf[uf] || 0;
      const el = document.createElement("div");
      el.className = "uf";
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

let pagina = 0;
async function buscar(mais = false) {
  const q = $("q").value.trim();
  const tab = $("resultados");
  pagina = mais ? pagina + 1 : 0;
  const termos = q.split(/\s+/).filter(Boolean).map((t) => `and titulo ilike '%${esc(t)}%'`).join(" ");
  const w = `${onde()} ${termos}`;
  const [{ n }] = await linhas(`select count(*)::int n from a ${w}`);
  const res = await linhas(`select ano::int ano, titulo, doi, id, produtos, uf_origem, citacoes::int citacoes
                            from a ${w} order by citacoes desc nulls last, ano desc limit 100 offset ${pagina * 100}`);
  const mostrados = Math.min(n, (pagina + 1) * 100);
  $("busca-info").textContent = `${fmt.format(n)} artigos${q ? ` com "${q}" no título` : " no recorte"}; mostrando ${fmt.format(mostrados)}, os mais citados primeiro.`;
  const corpo = res.map((r) => {
    const link = r.doi ? `https://doi.org/${r.doi}` : `https://openalex.org/${r.id}`;
    const prods = (r.produtos?.toArray?.() ?? r.produtos ?? []).map(nome).join(", ");
    const ufs = (r.uf_origem?.toArray?.() ?? r.uf_origem ?? []).join(", ");
    return `<tr><td>${r.ano}</td><td><a href="${html(link)}" target="_blank" rel="noopener">${html(r.titulo)}</a></td>
            <td>${html(prods)}</td><td>${html(ufs)}</td><td class="num">${fmt.format(r.citacoes ?? 0)}</td></tr>`;
  }).join("");
  const tbody = tab.querySelector("tbody");
  tbody.innerHTML = mais ? tbody.innerHTML + corpo : corpo;
  tab.hidden = n === 0;
  $("mais-artigos").hidden = mostrados >= n;
}


// Da ciência à patente: pedidos de patente agrícola do INPI (BADEPI) com depositante no Brasil.
let temPatentes = false;

async function carregarPatentes() {
  try {
    const base = new URL("dados/brasil/", location.href).href;
    await linhas(`create table pt as select * from read_parquet('${base}patentes.parquet')`);
    await linhas(`create table pd as select * from read_parquet('${base}patente_depositante.parquet')`);
    await linhas(`create view ai as select id, instituicao_id from read_parquet('${base}artigo_instituicao.parquet')`);
    temPatentes = true;
    $("patentes").hidden = false;
  } catch (e) { console.warn("Patentes do INPI indisponíveis.", e); }
}

async function atualizarPatentes(anosArtigos) {
  const w = onde();
  const [k] = await linhas(`select count(*)::int n,
      count(*) filter (where list_contains(tipos_depositante, 'Universidade ou instituto federal'))::int univ,
      count(*) filter (where list_contains(tipos_depositante, 'Pesquisa pública e fomento'))::int pesq,
      count(*) filter (where list_contains(tipos_depositante, 'Empresa e outras'))::int emp from pt ${w}`);
  $("k-pat").textContent = fmt.format(k.n);
  $("k-pat-univ").textContent = fmt.format(k.univ);
  $("k-pat-pesq").textContent = fmt.format(k.pesq);
  $("k-pat-emp").textContent = fmt.format(k.emp);

  const pat = Object.fromEntries((await linhas(`select ano::int ano, count(*)::int n from pt ${w} group by ano`)).map((d) => [d.ano, d.n]));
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
      { type: "bar", name: "Artigos", data: anos.map((y) => art[y] || 0), barMaxWidth: 28,
        itemStyle: { color: css("--seq-2"), borderRadius: [4, 4, 0, 0] } },
      { type: "line", name: "Pedidos de patente", yAxisIndex: 1, data: anos.map((y) => pat[y] || 0), symbolSize: 6,
        itemStyle: { color: css("--series-2") }, lineStyle: { color: css("--series-2"), width: 2.5 } },
    ],
  }, true);

  const areas = await linhas(`select a rotulo, count(*)::int n from (select unnest(areas) a from pt ${w}) group by a order by n desc`);
  const d = [...areas].reverse();
  graficos.patAreas.setOption({
    animation: false,
    grid: { left: 8, right: 48, top: 4, bottom: 4, containLabel: true },
    tooltip: tooltipBase(),
    xAxis: { type: "value", show: false },
    yAxis: { type: "category", data: d.map((x) => x.rotulo), ...e, splitLine: { show: false },
             axisLabel: { ...e.axisLabel, color: css("--text-primary"), width: 200, overflow: "truncate" } },
    series: [{ type: "bar", name: "Pedidos", data: d.map((x) => x.n), barMaxWidth: 18,
               itemStyle: { color: css("--series-2"), borderRadius: [0, 4, 4, 0] },
               label: { show: true, position: "right", color: css("--text-secondary"), fontSize: 11, formatter: (p) => fmt.format(p.value) } }],
  }, true);

  const deps = await linhas(`
    with dep as (
      select chave, any_value(nome) nome, any_value(tipo) tipo, count(distinct pedido)::int n, any_value(instituicao_ids) ids
      from pd where pedido in (select pedido from pt ${w}) group by chave order by n desc, nome limit 15),
    ids as (select chave, unnest(ids) iid from dep),
    art as (select i.chave, count(distinct x.id)::int art from ids i join ai x on x.instituicao_id = i.iid
            join (select id from a ${w}) f on f.id = x.id group by i.chave)
    select dep.chave, nome, tipo, n, ids is not null ligado, coalesce(art.art, 0)::int art
    from dep left join art using (chave) order by n desc, nome`);
  $("pat-depositantes").querySelector("tbody").innerHTML = deps.map((r) => `<tr><td>${html(r.nome)}</td><td><small>${html(r.tipo)}</small></td>
      <td class="num">${fmt.format(r.n)}</td><td class="num">${r.ligado ? fmt.format(r.art) : "-"}</td></tr>`).join("")
    || `<tr><td colspan="4">Nenhum pedido no recorte.</td></tr>`;
  await listarPatentes();
}

let paginaPat = 0;
async function listarPatentes(mais = false) {
  paginaPat = mais ? paginaPat + 1 : 0;
  const w = onde();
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

iniciar().catch((e) => { $("status").textContent = "Erro ao carregar a base: " + e.message; console.error(e); });
