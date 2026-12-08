import { $, nome, esc, html, linhas, abrirBase, montarFiltros, onde, filtro as estado, relevo, GRADE } from "./base.js";

relevo();



const fmt = new Intl.NumberFormat("pt-BR");
const pct = (x) => (x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 }) + "%";
const css = (v) => getComputedStyle(document.querySelector(".viz-root")).getPropertyValue(v).trim();

let papel = "origem";
const graficos = {};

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

  graficos.anos = echarts.init($("g-anos"));
  graficos.ranking = echarts.init($("g-ranking"));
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

async function desenharMapa() {
  const col = papel === "origem" ? "uf_origem" : "uf_aplicacao";
  const dados = await linhas(`select uf, count(*)::int n from (select unnest(${col}) uf from a ${onde()}) group by uf`);
  const [{ total }] = await linhas(`select count(*)::int total from a ${onde()} and ${col} is not null`);
  const porUf = Object.fromEntries(dados.map((d) => [d.uf, d.n]));
  const max = Math.max(1, ...dados.map((d) => d.n));
  const passos = [1, 2, 3, 4, 5, 6, 7].map((i) => css(`--seq-${i}`));
  const cor = (n) => !n ? css("--seq-0") : passos[Math.min(6, Math.floor(Math.sqrt(n / max) * 7))];
  const claro = (n) => n && Math.sqrt(n / max) * 7 >= 3.5;

  const mapa = $("mapa");
  mapa.innerHTML = "";
  for (const [uf, [c, l]] of Object.entries(GRADE)) {
    const n = porUf[uf] || 0;
    const el = document.createElement("div");
    el.className = "uf";
    el.style.gridColumn = c + 1; el.style.gridRow = l + 1;
    el.style.background = cor(n);
    el.style.color = claro(n) ? "#ffffff" : css("--text-primary");
    el.innerHTML = `${uf}<small>${fmt.format(n)}</small>`;
    el.setAttribute("aria-label", `${uf}: ${fmt.format(n)} artigos`);
    el.onmousemove = (ev) => dica(ev, `<b>${uf}</b><br>${fmt.format(n)} artigos`);
    el.onmouseleave = () => ($("tooltip").hidden = true);
    mapa.appendChild(el);
  }
  const top = dados.sort((x, y) => y.n - x.n).slice(0, 5);
  $("mapa-legenda").innerHTML = `Artigos por UF (escala de raiz quadrada)
    <div class="barra">${passos.map((p) => `<span style="background:${p}"></span>`).join("")}</div>
    <div class="extremos"><span>poucos</span><span>${fmt.format(max)}</span></div>
    <div class="top-ufs">${fmt.format(total)} artigos com UF identificada<ol>${top.map((t) => `<li>${t.uf}: ${fmt.format(t.n)}</li>`).join("")}</ol></div>`;
  $("nota-mapa").textContent = papel === "origem"
    ? "Origem: UF das instituições dos autores. Contagem inteira: um artigo conta em cada UF das suas instituições."
    : "Aplicação: UF, município ou \"Cidade, UF\" citados no título ou no resumo. Só cerca de um quarto dos artigos cita o lugar.";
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

iniciar().catch((e) => { $("status").textContent = "Erro ao carregar a base: " + e.message; console.error(e); });
