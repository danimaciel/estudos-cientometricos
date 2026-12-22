// Quadro "Em números" da página de perguntas: resultados imediatos da base.
// Se a pergunta cita um produto do dicionário, mostra a contagem exata desse produto (mesmo critério da página
// de indicadores: produto no título). Se não cita, resume os artigos que a busca encontrou.

import { $, html, esc, nome, linhas, filtro, GRADE, artigosPorLinha, ANOS, RAIZ } from "./base.js";

const fmt = new Intl.NumberFormat("pt-BR");
const pct = (x) => (x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 }) + "%";
const css = (v) => getComputedStyle(document.querySelector(".viz-root")).getPropertyValue(v).trim();
const semAcento = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

let padroes = [];
let instPronta;

export async function prepararNumeros() {
  const texto = await fetch(new URL("dados/brasil/produtos.csv", RAIZ)).then((r) => (r.ok ? r.text() : ""));
  for (const linha of texto.split(/\r?\n/).slice(1)) {
    if (!linha.trim()) continue;
    const partes = linha.split(",");
    const produto = partes[0], regex = partes.slice(4).join(",");
    if (!regex) continue;
    try { padroes.push([produto, new RegExp(regex, "i")]); } catch (e) { /* padrão inválido no navegador */ }
  }
}

export function abrirInstituicoes() {
  instPronta ||= linhas(`create view inst as select id, instituicao, instituicao_id from
    read_parquet('${new URL("dados/brasil/artigo_instituicao.parquet", RAIZ).href}')`).catch(() => null);
  return instPronta;
}

// Produtos citados na pergunta, na ordem em que aparecem.
export function produtosNaPergunta(q) {
  const textos = [q.toLowerCase(), semAcento(q.toLowerCase())];
  const achados = [];
  for (const [produto, re] of padroes) {
    let pos = Infinity;
    for (const t of textos) { const m = re.exec(t); if (m) pos = Math.min(pos, m.index); }
    if (pos < Infinity) achados.push([pos, produto]);
  }
  return achados.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

function linhaDoTempo(anos) {
  const L = 240, A = 150, m = { e: 8, d: 8, t: 18, b: 18 };
  const xs = anos.map((d) => d.ano), ys = anos.map((d) => d.n);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), yMax = Math.max(1, ...ys);
  const px = (x) => m.e + ((x - x0) / Math.max(1, x1 - x0)) * (L - m.e - m.d);
  const py = (y) => A - m.b - (y / yMax) * (A - m.t - m.b);
  const caminho = anos.map((d, i) => `${i ? "L" : "M"}${px(d.ano).toFixed(1)} ${py(d.n).toFixed(1)}`).join(" ");
  const pico = anos.reduce((a, b) => (b.n > a.n ? b : a), anos[0]);
  const pontos = anos.map((d) => `<g class="ponto"><rect x="${px(d.ano) - 12}" y="0" width="24" height="${A}" fill="transparent"/>
      <circle cx="${px(d.ano)}" cy="${py(d.n)}" r="4"/><title>${d.ano}: ${fmt.format(d.n)} artigos</title></g>`).join("");
  return `<svg class="linha-tempo" viewBox="0 0 ${L} ${A}" role="img" aria-label="Artigos por ano, de ${x0} a ${x1}">
    <line x1="${m.e}" x2="${L - m.d}" y1="${A - m.b}" y2="${A - m.b}" class="base"/>
    <path d="${caminho}"/>${pontos}
    <text x="${px(pico.ano)}" y="${py(pico.n) - 7}" text-anchor="middle" class="rot-pico">${fmt.format(pico.n)}</text>
    <text x="${m.e}" y="${A - 3}" class="rot-eixo">${x0}</text>
    <text x="${L - m.d}" y="${A - 3}" text-anchor="end" class="rot-eixo">${x1}</text></svg>`;
}

function mapinha(porUf) {
  const max = Math.max(1, ...Object.values(porUf));
  const passos = [1, 2, 3, 4, 5, 6, 7].map((i) => css(`--seq-${i}`));
  const cor = (n) => (!n ? css("--seq-0") : passos[Math.min(6, Math.floor(Math.sqrt(n / max) * 7))]);
  const celulas = Object.entries(GRADE).map(([uf, [c, l]]) => {
    const n = porUf[uf] || 0, escuro = n && Math.sqrt(n / max) * 7 >= 3.5;
    return `<div class="uf-mini" style="grid-column:${c + 1};grid-row:${l + 1};background:${cor(n)};color:${escuro ? "#fff" : "var(--text-primary)"}"
      title="${uf}: ${fmt.format(n)} artigos">${uf}</div>`;
  }).join("");
  return `<div class="mapinha" role="img" aria-label="Artigos por UF de origem" data-uf='${JSON.stringify(porUf)}'>${celulas}</div>`;
}

// Mapa pequeno com a malha das UFs (ECharts); sem a malha, fica a grade de quadrados.
let malha;
function carregarMalha() {
  malha ||= (window.echarts ? fetch("dados/brasil/uf.geojson").then((r) => (r.ok ? r.json() : null))
    .then((g) => { if (g) echarts.registerMap("BR", g); return !!g; }).catch(() => false) : Promise.resolve(false));
  return malha;
}

async function desenharMapinhas(el) {
  if (!(await carregarMalha())) return;
  el.querySelectorAll(".mapinha").forEach((div) => {
    const porUf = JSON.parse(div.dataset.uf);
    const max = Math.max(1, ...Object.values(porUf));
    const passos = [1, 2, 3, 4, 5, 6, 7].map((i) => css(`--seq-${i}`));
    const cor = (n) => (!n ? css("--seq-0") : passos[Math.min(6, Math.floor(Math.sqrt(n / max) * 7))]);
    div.innerHTML = ""; div.className = "mapinha-geo";
    const g = echarts.init(div);
    g.setOption({
      tooltip: { trigger: "item", formatter: (p) => `<b>${p.name}</b>: ${fmt.format(porUf[p.name] || 0)} artigos` },
      series: [{ type: "map", map: "BR", nameProperty: "sigla", roam: false, aspectScale: 0.95, selectedMode: false,
        layoutCenter: ["50%", "50%"], layoutSize: "100%", label: { show: false },
        itemStyle: { borderColor: "#ffffff", borderWidth: 0.6 },
        emphasis: { label: { show: false }, itemStyle: { borderColor: css("--text-primary"), borderWidth: 1.5 } },
        data: Object.keys(GRADE).map((uf) => ({ name: uf, value: porUf[uf] || 0, itemStyle: { areaColor: cor(porUf[uf] || 0) },
          emphasis: { itemStyle: { areaColor: cor(porUf[uf] || 0) } } })) }],
    });
  });
}

function topLista(itens, rotulo) {
  if (!itens.length) return `<p class="nota">Sem dados.</p>`;
  return `<ol class="top">${itens.map((t) => `<li><span>${html(t[rotulo])}</span><b>${fmt.format(t.n)}</b></li>`).join("")}</ol>`;
}

async function porUf(where) {
  const r = await linhas(`select uf, count(*)::int n from (select unnest(uf_origem) uf from a ${where}) group by uf order by n desc`);
  return [Object.fromEntries(r.map((d) => [d.uf, d.n])), r.slice(0, 5)];
}

async function porAno(where, ini = filtro.anoIni, fim = filtro.anoFim) {
  const r = await linhas(`select ano::int ano, count(*)::int n from a ${where} group by ano order by ano`);
  const mapa = Object.fromEntries(r.map((d) => [d.ano, d.n]));
  const anos = [];
  for (let y = ini; y <= fim; y++) anos.push({ ano: y, n: mapa[y] || 0 });
  return anos;
}

export async function quadroProduto(produto, outros, ini = filtro.anoIni, fim = filtro.anoFim) {
  const el = $("p-numeros");
  const periodo = `ano between ${ini} and ${fim}`;
  const where = `where ${periodo} and list_contains(produtos, '${esc(produto)}')`;
  const [[k], [{ total }], anos, [mapa, ufs]] = await Promise.all([
    linhas(`select count(*)::int n, avg(is_oa::int) oa, avg(internacional::int) inter,
            avg((uf_aplicacao is not null)::int) aplic from a ${where}`),
    linhas(`select count(*)::int total from a where ${periodo}`),
    porAno(where, ini, fim), porUf(where),
  ]);
  const p = new URLSearchParams({ produto });
  if (ini !== ANOS.ini) p.set("de", ini);
  if (fim !== ANOS.fim) p.set("ate", fim);
  const periodoTxt = ini === fim ? `em ${ini}` : `de ${ini} a ${fim}`;
  const chips = outros.length
    ? `<p class="tambem">Também na pergunta: ${outros.map((o) => `<button type="button" data-produto="${html(o)}">${html(nome(o))}</button>`).join(" ")}</p>` : "";
  el.innerHTML = `
    <div class="num-cab">
      <div><h3>${html(nome(produto))} em números</h3>
        <p class="num-total"><b>${fmt.format(k.n)}</b> artigos ${periodoTxt}</p>
        <p class="nota">${(k.n / Math.max(1, total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% dos artigos agrícolas com autoria brasileira no período. Conta os artigos com o produto no título, como na página de indicadores.</p></div>
      <div class="num-links"><a class="botao-perguntar" href="indicadores.html?${p}#artigos">Ver os ${fmt.format(k.n)} artigos →</a>
        <a class="link-sec" href="indicadores.html?${p}">Todos os indicadores de ${html(nome(produto).toLowerCase())}</a></div>
    </div>${chips}
    <div class="num-tiles">
      <div><span class="tile-num">${k.n ? pct(k.oa) : "-"}</span><span class="tile-rot">em acesso aberto</span></div>
      <div><span class="tile-num">${k.n ? pct(k.inter) : "-"}</span><span class="tile-rot">com coautoria estrangeira</span></div>
      <div><span class="tile-num">${k.n ? pct(k.aplic) : "-"}</span><span class="tile-rot">citam o lugar onde se aplicam</span></div>
    </div>
    <div class="num-grade">
      <figure><figcaption>Artigos por ano</figcaption>${linhaDoTempo(anos)}</figure>
      <figure><figcaption>Onde estão os autores (UF)</figcaption><div class="mapa-top">${mapinha(mapa)}${topLista(ufs, "uf")}</div></figure>
      <figure><figcaption>Instituições que mais publicam</figcaption><div id="p-inst"><p class="nota">Carregando...</p></div></figure>
    </div>`;
  el.hidden = false;
  desenharMapinhas(el);
  el.querySelectorAll(".tambem button").forEach((b) => (b.onclick = () =>
    quadroProduto(b.dataset.produto, [produto, ...outros.filter((o) => o !== b.dataset.produto)], ini, fim)));
  instituicoes(`select id from a ${where}`);
}

async function instituicoes(sub) {
  const alvo = $("p-inst");
  const ok = await abrirInstituicoes();
  if (ok === null) { alvo.innerHTML = `<p class="nota">Lista de instituições indisponível.</p>`; return; }
  // A OpenAlex registra a sede e cada unidade da Embrapa como instituições separadas: somamos em "Embrapa"
  // (cada artigo conta uma vez) e as unidades abrem logo abaixo.
  const r = await linhas(`select case when instituicao ilike 'embrapa%' then 'Embrapa' else instituicao end inst,
                          count(distinct id)::int n from inst where id in (${sub}) and instituicao is not null
                          group by 1 order by n desc limit 5`);
  const unidades = await linhas(`select instituicao, count(distinct id)::int n from inst where id in (${sub})
                                 and instituicao ilike 'embrapa%' group by 1 order by n desc`);
  if ($("p-inst") !== alvo) return;
  if (!r.length) { alvo.innerHTML = `<p class="nota">Sem dados.</p>`; return; }
  const nomeUnidade = (u) => (u === "Embrapa" ? "Embrapa (sem unidade informada)" : u.replace(/^Embrapa /, ""));
  alvo.innerHTML = `<ol class="top">${r.map((t) => t.inst === "Embrapa" && unidades.length > 1
    ? `<li class="embrapa"><details><summary><span>Embrapa <small>(${unidades.length} unidades)</small></span><b>${fmt.format(t.n)}</b></summary>
        <ul>${unidades.map((u) => `<li><span>${html(nomeUnidade(u.instituicao))}</span><b>${fmt.format(u.n)}</b></li>`).join("")}</ul></details></li>`
    : `<li><span>${html(t.inst)}</span><b>${fmt.format(t.n)}</b></li>`).join("")}</ol>
    <p class="nota">Embrapa somada: sede e unidades, cada artigo conta uma vez.</p>`;
}

export async function quadroProximos(ls, ini = filtro.anoIni, fim = filtro.anoFim) {
  const el = $("p-numeros");
  const where = `where linha in (${ls.map(Number).join(",")})`;
  const [anos, [mapa, ufs], fontes, citados] = await Promise.all([
    porAno(where, ini, fim), porUf(where),
    linhas(`select fonte, count(*)::int n from a ${where} and fonte is not null group by fonte order by n desc limit 5`),
    linhas(`select linha::int linha, citacoes::int citacoes from a ${where} order by citacoes desc nulls last limit 3`),
  ]);
  const top = await artigosPorLinha(citados.map((c) => c.linha));
  const cit = Object.fromEntries(citados.map((c) => [c.linha, c.citacoes]));
  el.innerHTML = `
    <div class="num-cab"><div><h3>Os ${fmt.format(ls.length)} artigos que a busca achou primeiro</h3>
      <p class="nota">A pergunta não cita um produto do dicionário, então não há um total exato: o quadro resume os artigos mais relevantes que a busca encontrou.</p></div></div>
    <div class="num-grade">
      <figure><figcaption>Artigos por ano</figcaption>${linhaDoTempo(anos)}</figure>
      <figure><figcaption>Onde estão os autores (UF)</figcaption><div class="mapa-top">${mapinha(mapa)}${topLista(ufs, "uf")}</div></figure>
      <figure><figcaption>Periódicos mais frequentes</figcaption>${topLista(fontes, "fonte")}</figure>
    </div>
    <figure class="mais-citados"><figcaption>Mais citados entre eles</figcaption><ol>${top.map((a) => {
      const link = a.doi ? `https://doi.org/${a.doi}` : `https://openalex.org/${a.id}`;
      return `<li><a href="${html(link)}" target="_blank" rel="noopener">${html(a.titulo)}</a> <span class="meta">${a.ano} · ${fmt.format(cit[a.linha] ?? 0)} citações</span></li>`;
    }).join("")}</ol></figure>`;
  el.hidden = false;
  desenharMapinhas(el);
}
