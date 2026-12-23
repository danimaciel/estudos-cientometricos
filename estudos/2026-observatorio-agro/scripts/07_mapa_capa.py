"""Mapa do Brasil da capa, em traço de gravura: contorno real dos estados (malha do IBGE) e linhas de água no litoral.

Grava site/mapa-brasil.svg, com um caminho por UF (data-uf). A hachura de cada estado é escolhida no navegador
(site/mapa-capa.js) pela participação nos artigos do produto mostrado. Só precisa rodar de novo se a malha mudar. Uso
(precisa do shapely):

    python comum/territorio/malha_uf.py /tmp/uf.geojson
    python estudos/2026-observatorio-agro/scripts/07_mapa_capa.py /tmp/uf.geojson site/mapa-brasil.svg
"""
import json
import sys

from shapely import affinity
from shapely.geometry import LineString, Point, shape
from shapely.ops import substring, unary_union

E, X0, Y0, LADO = 11.2, -74.4, 5.9, 470
OIAPOQUE, CHUI = (-51.6, 4.4), (-53.4, -33.75)  # onde começa e termina o litoral


def para_tela(g):
    return affinity.affine_transform(g, [E, 0, 0, -E, -X0 * E + 8, Y0 * E + 4])


def aneis(g):
    return [a for p in getattr(g, "geoms", [g]) for a in [p.exterior, *p.interiors]]


def caminho(pontos, fecha=True):
    p = []
    for x, y in pontos:
        q = f"{x:.1f} {y:.1f}"
        if not p or p[-1] != q:
            p.append(q)
    return "M" + "L".join(p) + ("Z" if fecha else "") if len(p) > 2 else ""


ufs = {f["properties"]["sigla"]: para_tela(shape(f["geometry"]).buffer(0))
       for f in json.load(open(sys.argv[1], encoding="utf-8"))["features"]}
# Fernando de Noronha e ilhas distantes ficam fora: não cabem na escala
ufs = {u: unary_union([p for p in getattr(g, "geoms", [g]) if p.centroid.x < LADO]) for u, g in ufs.items()}
pais = unary_union([g.buffer(.15) for g in ufs.values()])
borda = max(getattr(pais, "geoms", [pais]), key=lambda p: p.area).exterior
a, b = sorted(borda.project(para_tela(Point(*c))) for c in (OIAPOQUE, CHUI))
trechos = [substring(borda, a, b), LineString([*substring(borda, b, borda.length).coords, *substring(borda, 0, a).coords])]
litoral = max(trechos, key=lambda t: t.centroid.x)

agua = []
for i, d in enumerate((3.2, 7, 11.5, 17, 23.5)):
    partes, atual = [], []
    for x, y in max(getattr(pais.buffer(d), "geoms", [pais.buffer(d)]), key=lambda p: p.area).exterior.simplify(.25).coords:
        if litoral.distance(Point(x, y)) < d + .6:
            atual.append((x, y))
        elif atual:
            partes.append(atual)
            atual = []
    partes.append(atual)
    agua.append(f'<path d="{"".join(caminho(p, False) for p in partes)}" stroke-width="{.9 - i * .1:.1f}" opacity="{.6 - i * .11:.2f}"/>')

estados = "".join(f'<path data-uf="{u}" d="{"".join(caminho(r.coords) for r in aneis(g))}"/>' for u, g in sorted(ufs.items()))
contorno = "".join(caminho(r.coords) for r in aneis(pais))
with open(sys.argv[2], "w", encoding="utf-8") as f:
    f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {LADO} 452" fill="none" stroke-linejoin="round">'
            f'<g class="agua">{"".join(agua)}</g><g class="estados">{estados}</g><path class="contorno" d="{contorno}"/></svg>\n')
print(len(ufs), "UFs")
