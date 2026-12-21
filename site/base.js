// Partes comuns às duas páginas do Atlas: base no navegador (DuckDB-WASM), filtros e cabeçalho.
import * as duckdb from "https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.32.0/+esm";

export const NOMES = {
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
export const nome = (p) => NOMES[p] || p;

// Grade de UFs: [coluna, linha]
export const GRADE = {
  RR: [2, 0], AP: [4, 0],
  AM: [1, 1], PA: [3, 1], MA: [4, 1], CE: [5, 1], RN: [6, 1],
  AC: [0, 2], RO: [1, 2], TO: [3, 2], PI: [4, 2], PE: [5, 2], PB: [6, 2],
  MT: [2, 3], GO: [3, 3], BA: [4, 3], SE: [5, 3], AL: [6, 3],
  MS: [2, 4], DF: [3, 4], MG: [4, 4], ES: [5, 4],
  SP: [3, 5], RJ: [4, 5],
  PR: [3, 6], SC: [3, 7], RS: [3, 8],
};

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s).replace(/'/g, "''");
export const html = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export let conn;
export const catProdutos = {};
// Período da base: lido dos próprios dados (a atualização mensal pode acrescentar um ano, marcado como parcial).
export const ANOS = { ini: 2014, fim: 2025, parcial: null };
export const rotuloAno = (y) => (y === ANOS.parcial ? `${y} (parcial)` : String(y));

export async function linhas(sql) {
  const t = await conn.query(sql);
  return t.toArray().map((r) => r.toJSON());
}

// Raiz do site, a partir deste arquivo: vale também nas páginas em subpastas (produto/cafe/, uf/ba/).
export const RAIZ = new URL("./", import.meta.url).href;

// Abre a base uma vez só por página (a página e o chat lateral podem pedir ao mesmo tempo).
let abrindo;
export function abrirBase() {
  abrindo ||= abrirBaseAgora();
  return abrindo;
}

async function abrirBaseAgora() {
  const bundle = await duckdb.selectBundle(duckdb.getJsDelivrBundles());
  const workerUrl = URL.createObjectURL(new Blob([`importScripts("${bundle.mainWorker}");`], { type: "text/javascript" }));
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(workerUrl));
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  URL.revokeObjectURL(workerUrl);
  conn = await db.connect();
  const base = new URL("dados/brasil/", RAIZ).href;
  await conn.query(`create view artigos as select * from read_parquet('${base}artigos.parquet')`);
  await conn.query(`create table pc as select * from read_csv('${base}produto_categoria.csv')`);
  await conn.query(`create table a as select linha, id, doi, ano, titulo, fonte, is_oa, internacional, citacoes,
                    produtos, categorias, uf_origem, uf_aplicacao, biomas, paises from artigos`);
  const [p] = await linhas("select min(ano)::int ini, max(ano)::int fim from a");
  Object.assign(ANOS, p);
  try {
    const r = await fetch(`${base}resumo.json`);
    if (r.ok) ANOS.parcial = (await r.json()).ano_parcial ?? null;
  } catch { /* sem resumo: nenhum ano marcado como parcial */ }
  filtro.anoIni = ANOS.ini; filtro.anoFim = ANOS.fim;
  for (const r of await linhas("select categoria, produto from pc order by categoria, produto")) {
    (catProdutos[r.categoria] ||= []).push(r.produto);
  }
}

// Filtros (categoria, produto, período). Lê e escreve os mesmos parâmetros na URL nas duas páginas.
export const filtro = { categoria: "", produto: "", anoIni: ANOS.ini, anoFim: ANOS.fim };

export function onde() {
  const w = [`ano between ${filtro.anoIni} and ${filtro.anoFim}`];
  if (filtro.produto) w.push(`list_contains(produtos, '${esc(filtro.produto)}')`);
  else if (filtro.categoria) w.push(`list_contains(categorias, '${esc(filtro.categoria)}')`);
  return "where " + w.join(" and ");
}

export function parametros() {
  const p = new URLSearchParams();
  if (filtro.categoria) p.set("categoria", filtro.categoria);
  if (filtro.produto) p.set("produto", filtro.produto);
  if (filtro.anoIni !== ANOS.ini) p.set("de", filtro.anoIni);
  if (filtro.anoFim !== ANOS.fim) p.set("ate", filtro.anoFim);
  const s = p.toString();
  return s ? "?" + s : "";
}

function preencherProdutos() {
  const sel = $("f-produto");
  sel.length = 1;
  const lista = filtro.categoria ? catProdutos[filtro.categoria] : Object.values(catProdutos).flat();
  for (const p of [...lista].sort((x, y) => nome(x).localeCompare(nome(y), "pt"))) sel.add(new Option(nome(p), p));
  sel.value = filtro.produto;
}

export function montarFiltros(aoMudar) {
  const u = new URLSearchParams(location.search);
  if (catProdutos[u.get("categoria")]) filtro.categoria = u.get("categoria");
  const prod = u.get("produto");
  if (prod && Object.values(catProdutos).flat().includes(prod)) {
    filtro.produto = prod;
    if (!filtro.categoria) filtro.categoria = Object.keys(catProdutos).find((c) => catProdutos[c].includes(prod));
  }
  const ano = (v, pad) => (v >= ANOS.ini && v <= ANOS.fim ? v : pad);
  filtro.anoIni = ano(+u.get("de"), ANOS.ini); filtro.anoFim = ano(+u.get("ate"), ANOS.fim);

  const selCat = $("f-categoria");
  for (const c of Object.keys(catProdutos).sort((x, y) => x.localeCompare(y, "pt"))) selCat.add(new Option(c, c));
  selCat.value = filtro.categoria;
  preencherProdutos();
  for (const id of ["f-ano-ini", "f-ano-fim"]) for (let y = ANOS.ini; y <= ANOS.fim; y++) $(id).add(new Option(rotuloAno(y), y));
  $("f-ano-ini").value = filtro.anoIni; $("f-ano-fim").value = filtro.anoFim;

  const mudou = () => {
    if (filtro.anoIni > filtro.anoFim) [filtro.anoIni, filtro.anoFim] = [filtro.anoFim, filtro.anoIni];
    history.replaceState(null, "", location.pathname + parametros());
    document.querySelectorAll("a[data-leva-filtros]").forEach((a) => (a.href = a.dataset.levaFiltros + parametros()));
    aoMudar();
  };
  selCat.onchange = () => { filtro.categoria = selCat.value; filtro.produto = ""; preencherProdutos(); mudou(); };
  $("f-produto").onchange = (e) => { filtro.produto = e.target.value; mudou(); };
  $("f-ano-ini").onchange = (e) => { filtro.anoIni = +e.target.value; mudou(); };
  $("f-ano-fim").onchange = (e) => { filtro.anoFim = +e.target.value; mudou(); };
  document.querySelectorAll("a[data-leva-filtros]").forEach((a) => (a.href = a.dataset.levaFiltros + parametros()));
}

export async function artigosPorLinha(ls) {
  if (!ls.length) return [];
  const rs = await linhas(`select linha::int linha, id, doi, ano::int ano, titulo, fonte, uf_origem from a where linha in (${ls.map(Number).join(",")})`);
  const porLinha = Object.fromEntries(rs.map((r) => [r.linha, { ...r, uf_origem: r.uf_origem?.toArray?.() ?? r.uf_origem }]));
  return ls.map((l) => porLinha[l]).filter(Boolean);
}

export async function linhasFiltradas() {
  const t = await conn.query(`select linha::int linha from a ${onde()}`);
  return Int32Array.from(t.getChildAt(0).toArray());
}

export function relevo() {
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
