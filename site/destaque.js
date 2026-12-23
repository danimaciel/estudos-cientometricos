// Destaque do mês na capa. Lê dados/destaques.json (gerado por 04_paginas_em_numeros.py): usa a página marcada
// para o mês em site/destaques.csv; sem marcação, gira entre os produtos mais estudados conforme o mês.
// A ilustração do cabeçalho acompanha o destaque: produtos com desenho próprio entram em DESENHOS; os demais usam a de
// várias culturas (desenhos gerados por 07_ilustracoes_capa.py). No celular ela não aparece nem é baixada.
const DESENHOS = { "produto/cafe": "cafe" };
const ilustrar = (pagina) => {
  const img = document.getElementById("ilustracao");
  if (!img || !matchMedia("(min-width: 1000px)").matches) return;
  img.src = `ilustracao-${DESENHOS[pagina] || "culturas"}.svg`;
  img.hidden = false;
};
const caixa = document.getElementById("destaque");
if (caixa) {
  fetch("dados/destaques.json").then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (!d) return;
    const hoje = new Date();
    const mes = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
    const manual = d.manual?.[mes];
    const pagina = manual && d.paginas[manual.pagina] ? manual.pagina : d.rotacao[hoje.getMonth() % d.rotacao.length];
    const item = d.paginas[pagina];
    ilustrar(pagina);
    if (!item) return;
    const nomeMes = hoje.toLocaleDateString("pt-BR", { month: "long" });
    caixa.querySelector(".ir").href = pagina + "/";
    caixa.querySelector(".rotulo").textContent = `Destaque de ${nomeMes}`;
    caixa.querySelector("h2").textContent = item.titulo;
    caixa.querySelector(".frase").textContent = manual?.texto || item.frase || item.texto;
    caixa.querySelector("dl").replaceChildren(...(item.numeros || []).map(([n, rotulo]) => {
      const div = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = rotulo;
      dd.textContent = n;
      div.append(dt, dd);
      return div;
    }));
    caixa.hidden = false;
  }).catch(() => ilustrar());
}
