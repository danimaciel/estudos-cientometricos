import * as duckdb from "https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.32.0/+esm";
import { iniciarPergunte } from "./pergunte.js";

const NOMES = {
  "soja": "Soja", "milho": "Milho", "cana-de-acucar": "Cana-de-açúcar", "algodao": "Algodão", "arroz": "Arroz",
  "feijao": "Feijão", "mandioca": "Mandioca", "trigo": "Trigo", "fumo": "Fumo", "sorgo": "Sorgo", "aveia": "Aveia",
  "cevada": "Cevada", "amendoim": "Amendoim", "girassol": "Girassol", "tomate": "Tomate", "batata": "Batata-inglesa",
  "batata-doce": "Batata-doce", "cebola": "Cebola", "alho": "Alho", "melancia": "Melancia", "melao": "Melão",
  "abacaxi": "Abacaxi", "cafe": "Café", "citros": "Citros", "banana": "Banana", "uva": "Uva", "cacau": "Cacau",
  "maca": "Maçã", "mamao": "Mamão", "manga": "Manga", "maracuja": "Maracujá", "coco": "Coco",
  "pimenta-do-reino": "Pimenta-do-reino", "borracha": "Borracha", "dende": "Dendê", "erva-mate": "Erva-mate",
  "guarana": "Guaraná", "caju": "Caju", "acai": "Açaí", "bovinos": "Bovinos", "leite": "Leite", "suinos": "Suínos",
  "frango": "Frango", "ovos": "Ovos", "ovinos": "Ovinos", "caprinos": "Caprinos", "mel": "Mel",
  "aquicultura": "Aquicultura", "eucalipto": "Eucalipto", "pinus": "Pinus", "castanha-do-para": "Castanha-do-pará",
  "babacu": "Babaçu",
};
const nome = (p) => NOMES[p] || p;

// Grade de UFs: [coluna, linha]
const GRADE = {
  RR: [2, 0], AP: [4, 0],
  AM: [1, 1], PA: [3, 1], MA: [4, 1], CE: [5, 1], RN: [6, 1],
  AC: [0, 2], RO: [1, 2], TO: [3, 2], PI: [4, 2], PE: [5, 2], PB: [6, 2],
  MT: [2, 3], GO: [3, 3], BA: [4, 3], SE: [5, 3], AL: [6, 3],
  MS: [2, 4], DF: [3, 4], MG: [4, 4], ES: [5, 4],
  SP: [3, 5], RJ: [4, 5],
  PR: [3, 6], SC: [3, 7], RS: [3, 8],
};

const $ = (id) => document.getElementById(id);
const fmt = new Intl.NumberFormat("pt-BR");
const pct = (x) => (x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 }) + "%";
const css = (v) => getComputedStyle(document.querySelector(".viz-root")).getPropertyValue(v).trim();
const esc = (s) => String(s).replace(/'/g, "''");
const html = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const estado = { categoria: "", produto: "", anoIni: 2014, anoFim: 2025, papel: "origem" };
let conn, catProdutos = {};
const graficos = {};

async function iniciar() {
  const bundle = await duckdb.selectBundle(duckdb.getJsDelivrBundles());
  const workerUrl = URL.createObjectURL(new Blob([`importScripts("${bundle.mainWorker}");`], { type: "text/javascript" }));
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(workerUrl));
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  URL.revokeObjectURL(workerUrl);
  conn = await db.connect();
  const base = new URL("dados/brasil/", location.href).href;
  await conn.query(`create view artigos as select * from read_parquet('${base}artigos.parquet')`);
  await conn.query(`create table pc as select * from read_csv('${base}produto_categoria.csv')`);
  await conn.query(`create table a as select linha, id, doi, ano, titulo, fonte, is_oa, internacional, citacoes,
                    produtos, categorias, uf_origem, uf_aplicacao from artigos`);

  for (const r of await linhas("select categoria, produto from pc order by categoria, produto")) {
    (catProdutos[r.categoria] ||= []).push(r.produto);
  }
  const selCat = $("f-categoria");
  for (const c of Object.keys(catProdutos).sort((x, y) => x.localeCompare(y, "pt"))) selCat.add(new Option(c, c));
  preencherProdutos();
  for (const id of ["f-ano-ini", "f-ano-fim"]) {
    for (let y = 2014; y <= 2025; y++) $(id).add(new Option(y, y));
  }
  $("f-ano-ini").value = 2014; $("f-ano-fim").value = 2025;

  selCat.onchange = () => { estado.categoria = selCat.value; estado.produto = ""; preencherProdutos(); atualizar(); };
  $("f-produto").onchange = (e) => { estado.produto = e.target.value; atualizar(); };
  $("f-ano-ini").onchange = (e) => { estado.anoIni = +e.target.value; atualizar(); };
  $("f-ano-fim").onchange = (e) => { estado.anoFim = +e.target.value; atualizar(); };
  document.querySelectorAll(".alternar button").forEach((b) => b.onclick = () => {
    estado.papel = b.dataset.papel;
    document.querySelectorAll(".alternar button").forEach((x) => {
      x.classList.toggle("ativo", x === b); x.setAttribute("aria-pressed", x === b);
    });
    desenharMapa();
  });
  $("busca").onsubmit = (e) => { e.preventDefault(); buscar(); };

  graficos.anos = echarts.init($("g-anos"));
  graficos.ranking = echarts.init($("g-ranking"));
  addEventListener("resize", () => Object.values(graficos).forEach((g) => g.resize()));
  $("status").textContent = "";
  await atualizar();
  window.atlasArtigos = async (ls) => {
    if (!ls.length) return [];
    const rs = await linhas(`select linha::int linha, id, doi, ano::int ano, titulo, fonte, uf_origem from a where linha in (${ls.map(Number).join(",")})`);
    const porLinha = Object.fromEntries(rs.map((r) => [r.linha, { ...r, uf_origem: r.uf_origem?.toArray?.() ?? r.uf_origem }]));
    return ls.map((l) => porLinha[l]).filter(Boolean);
  };
  iniciarPergunte(async () => {
    const t = await conn.query(`select linha::int linha from a ${onde()}`);
    return Int32Array.from(t.getChildAt(0).toArray());
  }).catch((e) => { console.error(e); document.getElementById("p-estado").textContent = "Não foi possível preparar a busca. Recarregue a página."; });
}

function preencherProdutos() {
  const sel = $("f-produto");
  sel.length = 1;
  const lista = estado.categoria ? catProdutos[estado.categoria] : Object.values(catProdutos).flat();
  for (const p of [...lista].sort((x, y) => nome(x).localeCompare(nome(y), "pt"))) sel.add(new Option(nome(p), p));
  sel.value = estado.produto;
}

async function linhas(sql) {
  const t = await conn.query(sql);
  return t.toArray().map((r) => r.toJSON());
}

function onde() {
  const w = [`ano between ${estado.anoIni} and ${estado.anoFim}`];
  if (estado.produto) w.push(`list_contains(produtos, '${esc(estado.produto)}')`);
  else if (estado.categoria) w.push(`list_contains(categorias, '${esc(estado.categoria)}')`);
  return "where " + w.join(" and ");
}

async function atualizar() {
  if (estado.anoIni > estado.anoFim) [estado.anoIni, estado.anoFim] = [estado.anoFim, estado.anoIni];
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
  if ($("q").value.trim()) buscar();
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
  const col = estado.papel === "origem" ? "uf_origem" : "uf_aplicacao";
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
  $("nota-mapa").textContent = estado.papel === "origem"
    ? "Origem: UF das instituições dos autores. Contagem inteira: um artigo conta em cada UF das suas instituições."
    : "Aplicação: UF, município ou \"Cidade, UF\" citados no título ou no resumo. Só cerca de um quarto dos artigos cita o lugar.";
}

function dica(ev, conteudo) {
  const t = $("tooltip");
  t.innerHTML = conteudo; t.hidden = false;
  t.style.left = ev.clientX + 14 + "px"; t.style.top = ev.clientY + 14 + "px";
}

async function buscar() {
  const q = $("q").value.trim();
  const tab = $("resultados");
  if (!q) { tab.hidden = true; return; }
  const termos = q.split(/\s+/).filter(Boolean).map((t) => `titulo ilike '%${esc(t)}%'`).join(" and ");
  const w = `${onde()} and ${termos}`;
  const [{ n }] = await linhas(`select count(*)::int n from a ${w}`);
  const res = await linhas(`select ano::int ano, titulo, doi, id, produtos, uf_origem, citacoes::int citacoes
                            from a ${w} order by citacoes desc nulls last limit 100`);
  $("busca-info").textContent = `${fmt.format(n)} artigos com "${q}" no título${n > 100 ? "; mostrando os 100 mais citados" : ""}.`;
  tab.querySelector("tbody").innerHTML = res.map((r) => {
    const link = r.doi ? `https://doi.org/${r.doi}` : `https://openalex.org/${r.id}`;
    const prods = (r.produtos?.toArray?.() ?? r.produtos ?? []).map(nome).join(", ");
    const ufs = (r.uf_origem?.toArray?.() ?? r.uf_origem ?? []).join(", ");
    return `<tr><td>${r.ano}</td><td><a href="${html(link)}" target="_blank" rel="noopener">${html(r.titulo)}</a></td>
            <td>${html(prods)}</td><td>${html(ufs)}</td><td class="num">${fmt.format(r.citacoes ?? 0)}</td></tr>`;
  }).join("");
  tab.hidden = res.length === 0;
}

function relevo() {
  const svg = $("relevo");
  if (!svg) return;
  let linhasSvg = "";
  for (let k = 0; k < 14; k++) {
    const base = 30 + k * 28, amp = 10 + (k % 4) * 6, fase = k * 0.7;
    let d = `M -20 ${base}`;
    for (let x = 0; x <= 1200; x += 50) {
      const y = base + amp * Math.sin(x / 170 + fase) + (amp / 2) * Math.sin(x / 63 + fase * 2);
      d += ` S ${x - 25} ${y.toFixed(1)} ${x} ${y.toFixed(1)}`;
    }
    linhasSvg += `<path d="${d}" fill="none" stroke="#cfe8b0" stroke-width="1.4"/>`;
  }
  svg.innerHTML = linhasSvg;
}
relevo();

iniciar().catch((e) => { $("status").textContent = "Erro ao carregar a base: " + e.message; console.error(e); });
