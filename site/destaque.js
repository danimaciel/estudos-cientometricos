// Destaque do mês na capa. Lê dados/destaques.json (gerado por 04_paginas_em_numeros.py): usa a página marcada
// para o mês em site/destaques.csv; sem marcação, gira entre os produtos mais estudados conforme o mês.
const caixa = document.getElementById("destaque");
if (caixa) {
  fetch("dados/destaques.json").then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (!d) return;
    const hoje = new Date();
    const mes = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
    const manual = d.manual?.[mes];
    const pagina = manual && d.paginas[manual.pagina] ? manual.pagina : d.rotacao[hoje.getMonth() % d.rotacao.length];
    const item = d.paginas[pagina];
    if (!item) return;
    const nomeMes = hoje.toLocaleDateString("pt-BR", { month: "long" });
    caixa.href = pagina + "/";
    caixa.querySelector("img").src = pagina + "/cartao.jpg";
    caixa.querySelector(".rotulo").textContent = `Destaque de ${nomeMes}`;
    caixa.querySelector("h2").textContent = item.titulo;
    caixa.querySelector("p").textContent = manual?.texto || item.texto;
    caixa.hidden = false;
  }).catch(() => {});
}
