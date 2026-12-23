// Mapa da capa, em traço de gravura: quanto mais fechada a hachura, maior a parte do estado nos artigos do produto.
// Começa pelo destaque do mês e alterna com outros produtos; clicar num nome para no escolhido. Só em telas largas:
// nas outras o mapa não aparece nem é baixado.
const ALTERNA = ["produto/soja", "produto/uva", "produto/acai"];
const ESPERA = 7000;
// distância entre as linhas da hachura, da mais aberta à mais fechada, e a parte (em relação ao primeiro estado) a partir da qual vale
const CLASSES = [[6.8, 0.02], [4.8, 0.08], [3.5, 0.2], [2.6, 0.4], [1.9, 0.75]];
const NS = "http://www.w3.org/2000/svg";
const criar = (tag, atributos = {}, pai) => {
  const e = document.createElementNS(NS, tag);
  Object.entries(atributos).forEach(([k, v]) => e.setAttribute(k, v));
  pai?.append(e);
  return e;
};

export async function mapaCapa(dados, inicial) {
  const figura = document.getElementById("mapa-capa");
  if (!figura || !matchMedia("(min-width: 1240px)").matches) return;
  const produtos = [inicial, ...ALTERNA].filter((p, i, l) => dados.paginas[p]?.ufs && l.indexOf(p) === i).slice(0, 4);
  if (!produtos.length) return;
  const r = await fetch("mapa-brasil.svg");
  if (!r.ok) return;
  const svg = document.importNode(new DOMParser().parseFromString(await r.text(), "image/svg+xml").documentElement, true);
  svg.setAttribute("aria-hidden", "true");

  // hachura levemente ondulada, como a do buril
  const defs = criar("defs");
  CLASSES.forEach(([passo], i) => {
    const p = criar("pattern", { id: `h${i}`, width: 24, height: passo, patternUnits: "userSpaceOnUse", patternTransform: "rotate(-38)" }, defs);
    const m = passo / 2;
    criar("path", { d: `M-1 ${m}Q6 ${m - .7} 12 ${m}T25 ${m}`, class: "traco", "stroke-width": 0.5 + i * 0.1 }, p);
  });
  svg.prepend(defs);

  const estados = svg.querySelector(".estados");
  const camadas = produtos.map((p) => {
    const ufs = dados.paginas[p].ufs, max = Math.max(...Object.values(ufs));
    const g = criar("g", { class: "hachura" });
    for (const e of estados.children) {
      const parte = (ufs[e.dataset.uf] || 0) / max;
      const c = CLASSES.findLastIndex(([, minimo]) => parte >= minimo);
      if (c >= 0) criar("path", { d: e.getAttribute("d"), fill: `url(#h${c})` }, g);
    }
    estados.after(g);
    return g;
  });

  const legenda = figura.querySelector("figcaption"), nomes = figura.querySelector(".mapa-nomes");
  const botoes = produtos.map((p, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = dados.paginas[p].titulo.replace(" em números", "");
    b.onclick = () => { clearInterval(relogio); mostrar(i); };
    nomes.append(b);
    return b;
  });
  let atual = 0;
  function mostrar(i) {
    atual = i;
    camadas.forEach((g, j) => g.classList.toggle("visivel", j === i));
    botoes.forEach((b, j) => b.setAttribute("aria-pressed", j === i));
    legenda.textContent = dados.paginas[produtos[i]].legenda;
  }
  figura.prepend(svg);
  mostrar(0);
  figura.hidden = false;
  let relogio;
  if (produtos.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    relogio = setInterval(() => { if (!figura.matches(":hover, :focus-within")) mostrar((atual + 1) % produtos.length); }, ESPERA);
  }
}
