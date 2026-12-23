// Assistente de perguntas do site, sem modelo de linguagem: entende a pergunta por palavras-chave e sinônimos
// (produto, UF, região, bioma, período e o tipo de pergunta) e responde com números da própria base, com a fonte.
// Para perguntas de assunto, procura as palavras no título dos artigos, em português e em inglês (glossario.js).

import { esc, html, nome, linhas, filtro, ANOS, catProdutos, RAIZ } from "./base.js";
import { produtosNaPergunta, abrirInstituicoes } from "./numeros.js";
import { TERMOS, PRODUTO_EN } from "./glossario.js";

const fmt = new Intl.NumberFormat("pt-BR");
const pct = (x, d = 0) => (x * 100).toLocaleString("pt-BR", { maximumFractionDigits: d }) + "%";
export const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export const UFS = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais",
  PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};
const GENTILICOS = {
  mineiro: "MG", mineira: "MG", paulista: "SP", gaucho: "RS", gaucha: "RS", baiano: "BA", baiana: "BA", capixaba: "ES",
  paranaense: "PR", catarinense: "SC", goiano: "GO", goiana: "GO", cearense: "CE", pernambucano: "PE", paraense: "PA",
  amazonense: "AM", maranhense: "MA", piauiense: "PI", potiguar: "RN", paraibano: "PB", alagoano: "AL", sergipano: "SE",
  tocantinense: "TO", rondoniense: "RO", acreano: "AC", roraimense: "RR", amapaense: "AP", fluminense: "RJ", carioca: "RJ",
  "mato grossense": "MT", "sul mato grossense": "MS", brasiliense: "DF",
};
// Nomes populares que o dicionário de produtos (feito para títulos de artigos) não pega.
const APELIDOS = { cana: "cana-de-acucar", canavial: "cana-de-acucar", canaviais: "cana-de-acucar", gado: "bovinos", boi: "bovinos",
  bois: "bovinos", pinheiro: "pinus", pinheiros: "pinus", peixe: "aquicultura", peixes: "aquicultura",
  mate: "erva-mate", castanha: "castanha-do-para", pimenta: "pimenta-do-reino", fumicultura: "fumo", tabaco: "fumo" };
const PREP = { BA: "na", PB: "na" };
["AC", "AM", "AP", "CE", "ES", "MA", "PA", "PI", "PR", "RN", "RS", "TO", "DF"].forEach((u) => (PREP[u] = "no"));
const emUF = (u) => `${PREP[u] || "em"} ${UFS[u]}`;
export const REGIOES = {
  "Norte": ["AC", "AM", "AP", "PA", "RO", "RR", "TO"], "Nordeste": ["AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE"],
  "Centro-Oeste": ["DF", "GO", "MS", "MT"], "Sudeste": ["ES", "MG", "RJ", "SP"], "Sul": ["PR", "RS", "SC"],
};
const BIOMA_EN = { "Cerrado": ["Cerrado", "savanna"], "Amazônia": ["Amazon", "Amazonia"], "Caatinga": ["Caatinga"],
  "Mata Atlântica": ["Atlantic Forest"], "Pampa": ["Pampa"], "Pantanal": ["Pantanal"], "Semiárido": ["semiarid", "semi-arid"], "Matopiba": ["Matopiba"] };
const BIOMAS = { "cerrado": "Cerrado", "amazonia": "Amazônia", "amazonica": "Amazônia", "caatinga": "Caatinga", "mata atlantica": "Mata Atlântica",
  "pampa": "Pampa", "pantanal": "Pantanal", "semiarido": "Semiárido", "matopiba": "Matopiba" };
const PAIS = { US: "Estados Unidos", PT: "Portugal", ES: "Espanha", FR: "França", GB: "Reino Unido", DE: "Alemanha", CA: "Canadá",
  AR: "Argentina", IT: "Itália", AU: "Austrália", NL: "Países Baixos", MX: "México", CN: "China", CO: "Colômbia", BE: "Bélgica",
  CL: "Chile", UY: "Uruguai", PE: "Peru", JP: "Japão", IN: "Índia", DK: "Dinamarca", CH: "Suíça", SE: "Suécia", NZ: "Nova Zelândia",
  ZA: "África do Sul", PY: "Paraguai", EC: "Equador", BO: "Bolívia", VE: "Venezuela", CR: "Costa Rica", KR: "Coreia do Sul",
  NO: "Noruega", FI: "Finlândia", AT: "Áustria", IE: "Irlanda", PL: "Polônia", CZ: "Tchéquia", IL: "Israel", EG: "Egito",
  SA: "Arábia Saudita", PK: "Paquistão", NG: "Nigéria", KE: "Quênia", ET: "Etiópia", CU: "Cuba" };

// Palavras que não ajudam a achar artigos (perguntas, verbos genéricos e as próprias palavras do site).
const VAZIAS = new Set(`a o as os um uma uns umas de da do das dos em no na nos nas ao aos à às e ou que qual quais quanto quanta
  quantos quantas como onde quando quem por para pra pelo pela pelos pelas com sem sobre entre ate desde ja mais menos muito muitos muita
  muitas mesmo tambem nao sim se seu sua seus suas meu minha este esta estes estas esse essa esses essas isso isto aquilo ha tem teve
  tinha sao foi foram era eram ser estar esta estao estava sido sendo pode podem deve devem existe existem houve fazer faz feito feitos
  feita feitas usado usados usada usadas usar utilizado utilizados metodo metodos forma formas tipo tipos principal principais maior
  maiores menor menores melhor melhores pior piores bom boa grande grandes novo novos nova novas atual atuais ultimo ultimos ultima
  ultimas ano anos periodo brasil brasileiro brasileira brasileiros brasileiras pais nacional pesquisa pesquisas pesquisou pesquisaram
  pesquisado pesquisada pesquisados pesquisadas pesquisar estudo estudos estudou estudaram estudado estudada estudados estudadas
  artigo artigos trabalho trabalhos publicacao publicacoes publicou publicaram publicado publicados ciencia cientifica cientificas
  cientifico cientificos producao literatura tema temas assunto assuntos area areas mostre mostra liste lista diga fale sabe saber
  quero gostaria queria me voce voces eu nos dados atlas agrociencia observatorio trata tratam tratando falam fala falando abordam aborda dizem diz efeito
  efeitos impacto impactos relacao influencia afeta afetam respeito acerca sei cerca total numero quantidade evolucao cresceu
  crescimento cresce aumentou caiu queda tendencia instituicao instituicoes universidade universidades periodico periodicos revista
  revistas citado citados citacoes acesso aberto coautoria estrangeira internacional parceria parcerias colaboracao estado estados
  uf ufs regiao regioes municipio produto produtos cultura culturas cadeia cadeias patente patentes edital editais chamada chamadas
  financiamento fomento consigo possivel existe algum alguma alguns algumas cada todo toda todos todas outro outra outros outras
  ainda depois antes durante contra apos segundo pesquisadores autores autor autora autoras pesquisador pesquisadora pesquisadoras cientista cientistas pessoa pessoas publica publicam publicar
  pesquisa pesquisam estuda estudam estudar trata tratar mostram mostrar evoluiu evoluir evoluindo mudou variou aumentou diminuiu
  feito fizeram fez desenvolvido desenvolvidos desenvolveram existentes vem vez vezes caso casos geral principalmente especialmente
  relacionado relacionados relacionada relacionadas ligado ligados ligada ligadas envolvendo envolve envolvem respeito anos uso usos neste nesse recorte filtro filtros unidade unidades quem paises colabora colaboram colaboracao colaboracoes parceiro parceiros parceria parcerias
  estrangeiros estrangeiras exterior acesso aberto aberta abertos gratuito gratuitos gratis citada citadas influente influentes
  relevante relevantes importante importantes publica publicada publicadas periodico periodicos instituicao empresa empresas
  orgao orgaos edital chamada patente pedidos pedido depositante depositantes inpi brasileiros evolucao ranking lider lideres compare comparar comparacao comparando versus diferenca`.split(/\s+/));

function intervalo(q) {
  const anos = [...q.matchAll(/\b(19|20)\d{2}\b/g)].map((m) => +m[0]);
  const ult = q.match(/ultimos? (\d+|dois|tres|quatro|cinco|seis|sete|oito|nove|dez) anos/);
  if (ult) {
    const n = { dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 }[ult[1]] || +ult[1];
    const fim = ANOS.parcial ? ANOS.parcial - 1 : ANOS.fim;
    return [Math.max(ANOS.ini, fim - n + 1), fim];
  }
  if (!anos.length) return null;
  if (anos.length >= 2) return [Math.min(...anos), Math.max(...anos)];
  if (/\b(desde|a partir de|depois de|apos)\s+(o ano de\s+)?\d{4}/.test(q)) return [anos[0], ANOS.fim];
  if (/\b(ate|antes de)\s+\d{4}/.test(q)) return [ANOS.ini, anos[0]];
  return [anos[0], anos[0]];
}

// Lê a pergunta: o que ela cita e o que ela quer saber.
export function interpretar(raw) {
  const q = " " + norm(raw).replace(/[?!.,;:()"“”]/g, " ").replace(/-/g, " ").replace(/\s+/g, " ") + " ";
  const o = { raw, q, ufs: [], regiao: null, bioma: null };
  let resto = q;
  // instituição (antes das UFs: "Universidade de São Paulo" não é a UF São Paulo)
  o.inst = null;
  let melhor = "";
  const nomesGente = nomesProprios(raw).map((n) => " " + norm(n) + " ");
  for (const e of INSTITUICOES) for (const c of e.chaves) if (c.length > melhor.length && resto.includes(" " + c + " ")) {
    // apelido de uma palavra de empresa dentro de um nome de pessoa ("Marco Antônio Nogueira") não é a empresa
    if (!c.includes(" ") && !e.ids.length && nomesGente.some((n) => n.includes(" " + c + " ") && n.trim() !== c)) continue;
    melhor = c; o.inst = e;
  }
  if (o.inst) resto = resto.replace(" " + melhor + " ", " ");
  // UFs pelo nome (os mais longos primeiro), pela sigla em maiúsculas e pelo gentílico
  for (const [s, n] of Object.entries(UFS).sort((a, b) => b[1].length - a[1].length)) {
    const k = " " + norm(n) + " ";
    if (s === "PA" && !/pará(?![a-zà-ú])/i.test(raw)) continue; // "para" sem acento é preposição
    if (resto.includes(k)) { o.ufs.push(s); resto = resto.replace(k, " "); }
  }
  for (const s of raw.match(/\b[A-Z]{2}\b/g) || []) if (UFS[s] && !o.ufs.includes(s)) { o.ufs.push(s); resto = resto.replace(" " + s.toLowerCase() + " ", " "); }
  for (const [g, s] of Object.entries(GENTILICOS)) if (resto.includes(" " + g + " ") || resto.includes(" " + g + "s ")) {
    if (!o.ufs.includes(s)) o.ufs.push(s);
    resto = resto.replace(new RegExp(` ${g}s? `), " ");
  }
  for (const r of Object.keys(REGIOES)) {
    const k = norm(r).replace("-", "[- ]");
    const re = new RegExp(`(regiao )?\\b${k}\\b(?! (de|do|da) )`);
    if (r === "Sul" && /(mato grosso|rio grande) do sul/.test(q)) continue;
    if (r === "Norte" && /rio grande do norte/.test(q)) continue;
    if (re.test(resto)) { o.regiao = r; resto = resto.replace(re, " "); break; }
  }
  for (const [k, b] of Object.entries(BIOMAS)) if (q.includes(" " + k + " ")) { o.bioma = b; break; }
  // nome de pessoa: duas ou mais palavras com inicial maiúscula que não são UF, instituição, produto nem bioma
  o.pessoa = null;
  for (const cand of nomesProprios(raw)) {
    const k = norm(cand);
    if (!resto.includes(" " + k + " ")) continue; // já virou UF ou instituição
    if (Object.keys(BIOMAS).some((b) => k.includes(b)) || produtosNaPergunta(cand).length) continue;
    o.pessoa = { texto: cand, chave: k };
    resto = resto.replace(" " + k + " ", " ");
    break;
  }
  o.anos = intervalo(q);
  resto = resto.replace(/\b(19|20)\d{2}\b/g, " ");
  o.produtos = produtosNaPergunta(raw);
  // "Embrapa Soja" é a unidade, não o produto soja
  if (o.inst) o.produtos = o.produtos.filter((p) => !norm(o.inst.nome).includes(norm(nome(p))));
  for (const [w, p] of Object.entries(APELIDOS)) if (q.includes(" " + w + " ") && !o.produtos.includes(p)) o.produtos.push(p);
  o.resto = resto;

  const t = (re) => re.test(q);
  o.fora = t(/\b(preco|precos|cotacao|cotacoes|bolsa|dolar|previsao do tempo|vai chover|quanto custa|onde (comprar|vender))\b/);
  o.financiamento = t(/\b(edita(l|is)|chamadas?|financiamento|financiar|fomento|bolsas? de|captar recursos|recursos para)\b/);
  o.patentes = t(/\b(patentes?|inpi|propriedade intelectual|depositantes?|pedidos? de patente)\b/);
  o.autores = !!o.pessoa || t(/\b(autor(a|es|as)?|pesquisador(a|es|as)?|cientistas?|pessoas?)\b/);
  o.instituicoes = t(/\b(instituic|universidades|quem (mais )?(publica|pesquisa|estuda)|centros? de pesquisa|grupos? de pesquisa|unidades|parceir|com quem|junto com)/);
  o.recorteDaPagina = t(/\b(neste|nesse|deste|desse|no|do) (recorte|filtro)/);
  o.periodicos = t(/\b(periodicos?|revistas?|journals?|onde (se )?(publica|publicam))\b/);
  o.citados = t(/\b(citad|citac|influentes?|mais importantes|referencias?|classicos?)/);
  o.internacional = t(/\b(estrangeir|internacion|exterior|outros paises|com que paises|quais paises|paises|parcerias?|colabora)/);
  o.acesso = t(/\b(acesso aberto|open access|gratuit|de graca|livre acesso)\b/);
  o.aplicacao = t(/\b(aplica|feitos? em|realizad|conduzid|estudad[oa]s? (em|no|na))/);
  o.estados = !o.ufs.length && t(/\b(estados?|ufs?|regi(ao|oes)|onde (se )?(pesquisa|estuda|produz)|que lugar|lugares)\b/);
  o.rankProdutos = !o.produtos.length && t(/\b(produtos?|culturas?|cadeias?|criac(ao|oes)|lavouras?)\b/) && t(/\b(mais|menos|principais|ranking|quais)\b/);
  o.evolucao = t(/\b(cresc|evolu|aument|diminu|caiu|queda|tendencia|por ano|ao longo|mudou|subiu|variou)/);
  o.pico = t(/\b(em que ano|qual (foi o )?ano|quando (foi|houve|teve))\b/);
  o.contagem = t(/\b(quant[oa]s?|numero de|total de|volume de)\b/);
  o.comparar = t(/\b(compar|versus|vs|diferenca entre)/) || o.ufs.length > 1;
  o.menos = t(/\b(menos|menor|menores)\b/) && !t(/\bmais\b/);
  // termos de assunto: o que sobra depois de tirar entidades e palavras vazias
  o.termos = termosDeAssunto(o);
  // grafia original das palavras, para mostrar na resposta
  o.orig = {};
  for (const w of raw.toLowerCase().split(/[^\p{L}\p{N}]+/u)) if (w) o.orig[norm(w)] = w;
  o.numerica = o.autores || o.contagem || o.comparar || o.evolucao || o.pico || o.instituicoes || o.periodicos || o.citados || o.internacional
    || o.acesso || o.estados || o.rankProdutos || o.patentes || o.financiamento;
  return o;
}

// Sequências de palavras com inicial maiúscula (com "de", "da", "dos"... no meio), fora a palavra que abre a frase.
const LIGA = new Set(["de", "da", "do", "das", "dos", "e"]);
function nomesProprios(raw) {
  const ws = raw.replace(/[?!.,;:()"“”]/g, " ").split(/\s+/).filter(Boolean);
  const saida = [];
  let atual = [];
  const fecha = () => {
    while (atual.length && LIGA.has(atual.at(-1).toLowerCase())) atual.pop();
    if (atual.filter((w) => !LIGA.has(w.toLowerCase())).length >= 2) saida.push(atual.join(" "));
    atual = [];
  };
  ws.forEach((w, i) => {
    const maiuscula = /^\p{Lu}[\p{Ll}'’.-]+$|^\p{Lu}\.?$/u.test(w) && !(i === 0 && VAZIAS.has(norm(w)));
    if (maiuscula && !VAZIAS.has(norm(w)) || maiuscula && atual.length) atual.push(w);
    else if (atual.length && LIGA.has(w.toLowerCase())) atual.push(w);
    else fecha();
  });
  fecha();
  return saida.sort((a, b) => b.length - a.length);
}

// Divide o resto da pergunta em grupos de busca: cada grupo junta o termo em português e as traduções.
const SUBSTANTIVOS_AR = new Set("pomar pomares mulher solar celular molecular lugar nuclear familiar escolar vulgar alimentar".split(" "));
function termosDeAssunto(o) {
  let r = " " + o.resto + " ";
  // o bioma já filtra pela coluna biomas (citado no título ou resumo): não entra de novo como palavra do título
  for (const k of Object.keys(BIOMAS)) r = r.replace(new RegExp(`\\b${k}\\b`, "g"), " ");
  const grupos = [];
  // termos de várias palavras do glossário (antes de tirar os produtos: "bovinos leiteiros", "broca do café")
  for (const k of Object.keys(TERMOS).filter((k) => k.includes(" ")).sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`\\b${k.replace(/ /g, " (?:de |do |da |dos |das |a |o |e )?")}\\b`);
    if (re.test(r)) { grupos.push({ pt: k, en: TERMOS[k], conhecido: true }); r = r.replace(re, " "); }
  }
  // tira os produtos citados (eles entram como grupo próprio, com os nomes em inglês)
  for (const p of o.produtos) {
    for (const parte of norm(nome(p)).split(/[- ]/)) if (parte.length > 2) r = r.replace(new RegExp(`\\b${parte}s?\\b`, "g"), " ");
    for (const [w, q] of Object.entries(APELIDOS)) if (q === p) r = r.replace(new RegExp(`\\b${w}\\b`, "g"), " ");
  }
  for (let w of r.split(/\s+/)) {
    if (!w || w.length < 3 || VAZIAS.has(w) || /^\d+$/.test(w)) continue;
    // verbos no infinitivo (detectar, controlar, avaliar) quase nunca estão no título: não entram na busca
    if (w.length >= 5 && /(ar|er|ir)$/.test(w) && !SUBSTANTIVOS_AR.has(w)) continue;
    let en = TERMOS[w] || TERMOS[w.replace(/s$/, "")] || TERMOS[w.replace(/es$/, "")];
    grupos.push({ pt: w, en: en || [], conhecido: !!en });
  }
  for (const p of o.produtos) grupos.unshift({ pt: norm(nome(p)), en: PRODUTO_EN[p] || [], produto: p, conhecido: true });
  // sem repetir
  const vistos = new Set();
  return grupos.filter((g) => !vistos.has(g.pt) && vistos.add(g.pt));
}

// Recorte da resposta: o que a pergunta cita vale mais que os filtros da página.
export function recorte(o) {
  const [ini, fim] = o.anos || (o.semPagina ? [ANOS.ini, ANOS.fim] : [filtro.anoIni, filtro.anoFim]);
  return {
    ini: Math.max(ANOS.ini, ini), fim: Math.min(ANOS.fim, fim),
    produto: o.produtos[0] || (o.semPagina || o.semProduto ? "" : filtro.produto),
    categoria: o.produtos.length || o.semPagina || o.semProduto ? "" : filtro.categoria,
    ufs: o.ufs, regiao: o.regiao, bioma: o.bioma, papel: o.aplicacao ? "uf_aplicacao" : "uf_origem",
    termos: o.termos.filter((g) => !g.produto), orig: o.orig, inst: o.inst, pessoa: o.pessoa,
  };
}

export function ondeRecorte(r, extra = {}) {
  const w = [`ano between ${r.ini} and ${r.fim}`];
  const produto = extra.produto ?? r.produto;
  if (produto) w.push(`list_contains(produtos, '${esc(produto)}')`);
  else if (r.categoria) w.push(`list_contains(categorias, '${esc(r.categoria)}')`);
  const ufs = extra.uf ? [extra.uf] : r.ufs.length ? r.ufs : r.regiao ? REGIOES[r.regiao] : [];
  if (ufs.length) w.push(`list_has_any(${r.papel}, [${ufs.map((u) => `'${u}'`).join(",")}])`);
  if (r.bioma) w.push(`list_contains(biomas, '${esc(r.bioma)}')`);
  for (const g of r.termos || []) w.push(condTitulo(g));
  if (r.inst) w.push(`id in (select id from inst where ${condInst(r.inst)})`);
  if (r.extra) w.push(r.extra);
  return "where " + w.join(" and ");
}

// Assunto: cada grupo de termos (em português e as traduções) precisa aparecer no título.
const limpa = (t) => norm(t).replace(/[^a-z0-9 -]/g, " ").replace(/-/g, " ").replace(/\s+/g, " ").trim();
function condTitulo(g) {
  // radical simples: tira o plural para aceitar singular e plural (pragas, praga; nematodes, nematode)
  const raiz = (t) => (t.length > 4 ? t.replace(/(oes|aes)$/, "").replace(/(es|s)$/, "") : t);
  const ts = [...new Set([g.pt, ...g.en].map(limpa).filter((t) => t.length >= 3).map(raiz))];
  const alt = ts.map((t) => t.split(" ").join("[ -]")).join("|");
  return `regexp_matches(strip_accents(lower(titulo)), '\\b(${alt})(s|es|oes|aes|e)?\\b')`;
}
const mostraTermo = (g, orig = {}) => g.pt.split(" ").map((w) => orig[w] || w).join(" ");
export const termosTexto = (r) => r.termos.map((g) => `“${mostraTermo(g, r.orig)}”`).join(" e ");

function descreve(r, { semProduto = false } = {}) {
  const partes = [];
  if (r.inst) partes.push(`com autores ${r.inst.de}`);
  if (r.termos?.length) partes.push(`com ${termosTexto(r)} no título`);
  if (r.produto && !semProduto) partes.push(`sobre ${nome(r.produto).toLowerCase()}`);
  else if (r.categoria && !semProduto) partes.push(`da categoria ${r.categoria.toLowerCase()}`);
  const verbo = r.papel === "uf_aplicacao" ? "com estudo feito" : "com autores";
  if (r.ufs.length) partes.push(`${verbo} ${r.ufs.map(emUF).join(", ")}`);
  else if (r.regiao) partes.push(`${verbo} na região ${r.regiao}`);
  if (r.bioma) partes.push(`que citam ${r.bioma === "Semiárido" || r.bioma === "Matopiba" ? "o" : "o bioma"} ${r.bioma}`);
  partes.push(r.ini === r.fim ? `em ${r.ini}` : `de ${r.ini} a ${r.fim}`);
  return partes.join(", ");
}

export function linkPainel(r, extra = {}, ancora = "") {
  const p = new URLSearchParams();
  if (r.produto) p.set("produto", r.produto); else if (r.categoria) p.set("categoria", r.categoria);
  if (r.ini !== ANOS.ini) p.set("de", r.ini);
  if (r.fim !== ANOS.fim) p.set("ate", r.fim);
  if (r.ufs.length === 1) { p.set("uf", r.ufs[0]); if (r.papel === "uf_aplicacao") p.set("papel_uf", "aplicacao"); }
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const s = p.toString();
  return `${RAIZ}indicadores.html${s ? "?" + s : ""}${ancora}`;
}

// ---------- instituições (Embrapa e unidades, universidades, empresas que pedem patente) ----------

// Siglas mais usadas, pelo nome que a OpenAlex dá à instituição.
const SIGLAS = {
  "Universidade de São Paulo": ["usp", "esalq"], "Universidade Federal de Viçosa": ["ufv"], "Universidade Federal de Lavras": ["ufla"],
  "Universidade Federal do Paraná": ["ufpr"], "Universidade Federal de Santa Maria": ["ufsm"], "Universidade Federal Rural de Pernambuco": ["ufrpe"],
  "Universidade Federal do Rio Grande do Sul": ["ufrgs"], "Universidade Federal de Pernambuco": ["ufpe"], "Universidade Federal da Paraíba": ["ufpb"],
  "Universidade Federal de Minas Gerais": ["ufmg"], "Universidade Federal de Pelotas": ["ufpel"], "Universidade Federal do Rio de Janeiro": ["ufrj"],
  "Universidade Federal do Ceará": ["ufc"], "Universidade Federal de Goiás": ["ufg"], "Universidade Federal de Campina Grande": ["ufcg"],
  "Universidade Federal de Santa Catarina": ["ufsc"], "Universidade Estadual de Maringá": ["uem"], "Universidade de Brasília": ["unb"],
  "Universidade Federal de Mato Grosso": ["ufmt"], "Universidade Federal Rural do Rio de Janeiro": ["ufrrj"], "Universidade Federal do Espírito Santo": ["ufes"],
  "Universidade Federal de Mato Grosso do Sul": ["ufms"], "Universidade Federal de Uberlândia": ["ufu"], "Universidade Estadual de Londrina": ["uel"],
  "Universidade Federal de São Carlos": ["ufscar"], "Universidade Federal do Pará": ["ufpa"], "Universidade Federal do Piauí": ["ufpi"],
  "Instituto Nacional de Pesquisas da Amazônia": ["inpa"], "Universidade do Estado de Santa Catarina": ["udesc"], "Universidade Tecnológica Federal do Paraná": ["utfpr"],
  "Universidade Federal da Grande Dourados": ["ufgd"], "Universidade Federal Rural do Semi-Árido": ["ufersa"], "Universidade Federal Rural da Amazônia": ["ufra"],
  "Universidade Federal da Bahia": ["ufba"], "Universidade Federal da Fronteira Sul": ["uffs"], "Universidade Estadual do Oeste do Paraná": ["unioeste"],
  "Universidade Federal de Sergipe": [], "Universidade Federal do Recôncavo da Bahia": ["ufrb"], "Universidade Federal de Alagoas": ["ufal"],
  "Universidade Federal do Rio Grande do Norte": ["ufrn"], "Universidade Federal de Roraima": ["ufrr"], "Universidade Federal do Amazonas": ["ufam"],
  "Universidade Federal do Tocantins": ["uft"], "Universidade Federal do Maranhão": ["ufma"], "Universidade Federal de Rondônia": ["unir"],
  "Universidade Federal do Acre": ["ufac"], "Universidade Federal do Amapá": ["unifap"], "Universidade Estadual de Ponta Grossa": ["uepg"],
  "Universidade Estadual do Norte Fluminense Darcy Ribeiro": ["uenf"], "Universidade Estadual de Santa Cruz": ["uesc"],
  "Universidade Estadual do Sudoeste da Bahia": ["uesb"], "Universidade Estadual de Feira de Santana": ["uefs"], "Universidade Federal de Jataí": ["ufj"],
  "Universidade Federal do Triângulo Mineiro": ["uftm"], "Universidade Federal de Juiz de Fora": ["ufjf"], "Universidade Federal Fluminense": ["uff"],
  "Universidade Federal dos Vales do Jequitinhonha e Mucuri": ["ufvjm"], "Universidade Federal de Alfenas": ["unifal"],
  "Universidade Federal do Vale do São Francisco": ["univasf"], "Universidade Federal do Cariri": ["ufca"], "Universidade Estadual do Maranhão": ["uema"],
  "Universidade Estadual de Goiás": ["ueg"], "Universidade do Estado de Mato Grosso": ["unemat"], "Universidade Estadual de Mato Grosso do Sul": ["uems"],
  "Universidade Estadual do Piauí": ["uespi"], "Universidade Estadual da Paraíba": ["uepb"], "Universidade do Estado da Bahia": ["uneb"],
  "Universidade Estadual do Ceará": ["uece"], "Universidade Federal Rural do Semiárido": ["ufersa"], "Instituto Agronômico": ["iac"],
  "Instituto Agronômico de Campinas": ["iac"], "Empresa de Pesquisa Agropecuária de Minas Gerais": ["epamig"], "Instituto Biológico": ["instituto biologico"],
  "Fundação Oswaldo Cruz": ["fiocruz"], "Universidade Federal do Oeste do Pará": ["ufopa"], "Instituto Federal Goiano": ["if goiano"],
};
const SUFIXOS = /\b(ltda|s ?a|eireli|me|epp|industria|comercio|e|de|do|da|dos|das|brasil|brazil|the)\b/g;
const GENERICAS = new Set(`alta jorge antonio robert industrial industrias comissao instituto conselho fundacao amparo nucleo secretaria
  centro maquinas fabrica implementos implement equipamentos equip pecas insumos quimica reunidas big ecoagricola mineracao america latin
  vale latina costa agropecuarios agropecuaria canavieira fortaleza brasilia campinas curitiba recife salvador manaus belem goiania`.split(/\s+/));
const COMUNS = new Set("universidade instituto fundacao empresa companhia centro associacao cooperativa servico secretaria agencia ministerio maquinas implementos industrias agricola agricolas agro".split(" "));
export let INSTITUICOES = [];
// Palavra que já tem outro sentido no site (produto, apelido de produto, termo do glossário, UF, bioma, região) não vira
// apelido de instituição: "café" é o produto, não a empresa Café Brasil. Nomes longos (3 palavras ou mais) passam.
function reservada(c) {
  if (c.split(" ").length > 2) return false;
  if (APELIDOS[c] || GENERICAS.has(c) || TERMOS[c] || TERMOS[c.replace(/s$/, "")] || BIOMAS[c] || GENTILICOS[c] || VAZIAS.has(c)) return true;
  if (c.includes(" ") ? produtosNaPergunta(c).some((p) => norm(nome(p)).replace(/-/g, " ") === c) : produtosNaPergunta(c).length) return true;
  if (Object.values(UFS).some((n) => norm(n) === c || !c.includes(" ") && norm(n).split(" ").includes(c))) return true; // "paulo", "santa"
  if (Object.keys(REGIOES).some((r) => norm(r) === c)) return true;
  return false;
}
// Pelo nome: a OpenAlex dá o mesmo código à sede da Embrapa e a artigos que o site atribuiu a cada unidade.
const condInst = (e) => (e.nome === "Embrapa" ? "instituicao ilike 'embrapa%'" : e.ids.length ? `instituicao = '${esc(e.nome)}'` : "false");
let instPreparadas;

const artigo = (n) => (/^embrapa/i.test(n) ? "da" : /^(universidade|fundação|empresa|companhia|associação|cooperativa|secretaria|agência)/i.test(n) ? "da" : /^(instituto|centro|serviço|ministério)/i.test(n) ? "do" : "de");

export function prepararInstituicoes() {
  instPreparadas ||= (async () => {
    await abrirInstituicoes();
    const porNome = new Map();
    const add = (nome, chaves, ids = [], deps = [], siglas = []) => {
      const e = porNome.get(nome) || { nome, chaves: new Set(), ids: new Set(), deps: new Set() };
      chaves.forEach((c) => c && c.length >= 3 && !reservada(c) && e.chaves.add(c));
      siglas.forEach((c) => c && e.chaves.add(c)); ids.forEach((i) => e.ids.add(i)); deps.forEach((d) => e.deps.add(d));
      porNome.set(nome, e);
    };
    // instituições dos artigos com ao menos 20 artigos
    const rs = await linhas(`select instituicao, list(distinct instituicao_id) ids from inst where instituicao is not null
      group by 1 having count(distinct id) >= 20`);
    const embrapa = [];
    for (const r of rs) {
      const n = r.instituicao, ids = r.ids?.toArray?.() ?? r.ids;
      const ch = [norm(n).replace(/-/g, " ").replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim()];
      const par = n.match(/\(([^)]{2,12})\)/); if (par && !/bra[sz]il/i.test(par[1]) && !/\s/.test(par[1])) ch.push(norm(par[1]));
      if (/^embrapa/i.test(n)) embrapa.push(...ids);
      add(n, ch, ids, [], SIGLAS[n] || []);
    }
    add("Embrapa", ["embrapa", "empresa brasileira de pesquisa agropecuaria"], embrapa);
    // depositantes de patente (pessoa jurídica com ao menos 3 pedidos), ligados às instituições dos artigos quando dá
    if (await abrirPatentes()) {
      const ds = await linhas(`select chave, any_value(nome) nome, flatten(list(instituicao_ids)) ids, count(distinct pedido)::int n
        from patdep where chave <> 'pf' group by chave having count(distinct pedido) >= 3`);
      for (const d of ds) {
        const ids = (d.ids?.toArray?.() ?? d.ids ?? []).filter(Boolean);
        const dono = ids.length && [...porNome.values()].find((e) => ids.some((i) => e.ids.has(i)) && e.nome !== "Embrapa");
        if (d.chave === "00348003") { add("Embrapa", [], [], [d.chave]); continue; }
        if (dono) { add(dono.nome, [], [], [d.chave]); continue; }
        const limpo = norm(d.nome).replace(/[^a-z0-9 ]/g, " ").replace(SUFIXOS, " ").replace(/\s+/g, " ").trim();
        // apelido de uma palavra (a primeira que distingue) só para quem tem muitos pedidos (Semeato, Jacto, Stara)
        const boa = (w) => w.length >= 4 && !COMUNS.has(w) && !TERMOS[w] && !VAZIAS.has(w) && !GENERICAS.has(w);
        const primeira = d.n >= 10 ? limpo.split(" ").slice(0, 3).find(boa) : "";
        const distinta = !!primeira;
        add(d.nome.replace(/\s+(LTDA|S\/?A|S\.A)\.?$/i, "").trim(), [limpo, distinta ? primeira : ""], [], [d.chave]);
      }
    }
    INSTITUICOES = [...porNome.values()].map((e) => ({ nome: e.nome, chaves: [...e.chaves].sort((a, b) => b.length - a.length),
      ids: [...e.ids], deps: [...e.deps], de: `${artigo(e.nome)} ${e.nome}` }))
      .sort((a, b) => b.chaves[0]?.length - a.chaves[0]?.length);
    // a busca usa a chave mais longa primeiro, entre todas as instituições
    INSTITUICOES.sort((a, b) => Math.max(...b.chaves.map((c) => c.length)) - Math.max(...a.chaves.map((c) => c.length)));
  })().catch((e) => { console.error(e); instPreparadas = null; });
  return instPreparadas;
}

const FONTE = "OpenAlex (CC0), artigos e revisões do campo Agricultural and Biological Sciences com ao menos uma afiliação no Brasil";
const nomeInst = (i) => (/^embrapa/i.test(i) ? "Embrapa" : i);

async function contar(where) {
  const [k] = await linhas(`select count(*)::int n, avg(is_oa::int) oa, avg(internacional::int) inter from a ${where}`);
  return k;
}

// ---------- respostas com números ----------

async function respContagem(o, r) {
  const where = ondeRecorte(r);
  const alvos = o.ufs.length > 1 ? o.ufs.map((u) => ({ rot: UFS[u], w: ondeRecorte(r, { uf: u }) }))
    : o.produtos.length > 1 ? o.produtos.map((p) => ({ rot: nome(p), w: ondeRecorte(r, { produto: p }) })) : null;
  if (alvos) {
    const rs = await Promise.all(alvos.map(async (a) => ({ ...a, k: await contar(a.w) })));
    rs.sort((x, y) => y.k.n - x.k.n);
    const rr = { ...r, ufs: o.ufs.length > 1 ? [] : r.ufs, produto: o.produtos.length > 1 ? "" : r.produto };
    return `<p>Comparando ${descreve(rr)}:</p><ul>${rs.map((x) => `<li><b>${html(x.rot)}</b>: ${fmt.format(x.k.n)} artigos`
      + (x.k.n ? ` (${pct(x.k.inter)} com coautoria estrangeira, ${pct(x.k.oa)} em acesso aberto)` : "") + `</li>`).join("")}</ul>`;
  }
  // participação no total do mesmo lugar e período (sem o produto)
  const r0 = { ...r, produto: "", categoria: "" };
  const [k, [{ total }]] = await Promise.all([contar(where), linhas(`select count(*)::int total from a ${ondeRecorte(r0)}`)]);
  if (!k.n) return `<p>Não há artigos ${html(descreve(r))} na base.</p>`;
  let s = `<p>Há <b>${fmt.format(k.n)}</b> artigos ${html(descreve(r))}`;
  if (k.n < total) s += `, ${pct(k.n / total, 1)} dos ${fmt.format(total)} artigos agrícolas ${html(descreve(r0))}`;
  s += `. Deles, ${pct(k.inter)} têm coautoria estrangeira e ${pct(k.oa)} estão em acesso aberto.</p>`;
  if (r.produto) s += `<p class="nota">Conta os artigos com ${html(nome(r.produto).toLowerCase())} no título, como na página de indicadores.</p>`;
  return s;
}

async function respEvolucao(o, r) {
  const where = ondeRecorte(r);
  const anos = await linhas(`select ano::int ano, count(*)::int n from a ${where} group by ano order by ano`);
  if (!anos.length) return `<p>Não há artigos ${html(descreve(r))} na base.</p>`;
  const completos = anos.filter((d) => d.ano !== ANOS.parcial);
  const a = completos[0], b = completos.at(-1);
  const pico = completos.reduce((x, y) => (y.n > x.n ? y : x), completos[0]);
  const baixo = completos.reduce((x, y) => (y.n < x.n ? y : x), completos[0]);
  if (o.pico && !o.evolucao) {
    const alvo = o.menos ? baixo : pico;
    return `<p>O ano com ${o.menos ? "menos" : "mais"} artigos ${html(descreve(r))} foi <b>${alvo.ano}</b>, com ${fmt.format(alvo.n)}.</p>`;
  }
  const varia = a && b && a.ano !== b.ano && a.n ? b.n / a.n - 1 : null;
  let s = `<p>Os artigos ${html(descreve(r))} passaram de <b>${fmt.format(a.n)}</b> em ${a.ano} para <b>${fmt.format(b.n)}</b> em ${b.ano}`;
  if (varia !== null) s += ` (${varia >= 0 ? "+" : "−"}${pct(Math.abs(varia))})`;
  s += `. O pico foi em ${pico.ano}, com ${fmt.format(pico.n)}.</p>`;
  if (ANOS.parcial && anos.at(-1).ano === ANOS.parcial) s += `<p class="nota">${ANOS.parcial} ficou de fora da comparação porque ainda está incompleto.</p>`;
  return s;
}

async function respInstituicoes(o, r) {
  await abrirInstituicoes();
  if (r.inst) {
    // instituição citada: unidades (Embrapa) ou parceiras mais frequentes
    const where = ondeRecorte(r);
    if (r.inst.nome === "Embrapa") {
      const un = await linhas(`select instituicao i, count(distinct id)::int n from inst where id in (select id from a ${where})
          and instituicao ilike 'embrapa%' group by 1 order by n desc limit 8`);
      return `<p>Unidades da Embrapa com mais artigos${html(descreve({ ...r, inst: null }).replace(/^/, " "))}:</p><ol>${un.map((x) => `<li><b>${html(x.i === "Embrapa" ? "Embrapa (sem unidade informada)" : x.i)}</b>: ${fmt.format(x.n)}</li>`).join("")}</ol>`;
    }
    const ps = await linhas(`select case when instituicao ilike 'embrapa%' then 'Embrapa' else instituicao end p, count(distinct id)::int n from inst
        where id in (select id from a ${where}) and not (${condInst(r.inst)}) and instituicao is not null group by 1 order by n desc limit 5`);
    return `<p>Instituições brasileiras que mais assinam artigos junto ${html(r.inst.de.replace(/^de /, "de ").replace(/^da /, "com a ").replace(/^do /, "com o "))}${html(descreve({ ...r, inst: null }).replace(/^/, ", "))}:</p><ol>${ps.map((x) => `<li><b>${html(x.p)}</b>: ${fmt.format(x.n)}</li>`).join("")}</ol>`;
  }
  const where = ondeRecorte(r);
  const rs = await linhas(`select case when instituicao ilike 'embrapa%' then 'Embrapa' else instituicao end inst,
      count(distinct id)::int n from inst where id in (select id from a ${where}) and instituicao is not null
      group by 1 order by n desc limit 5`).catch(() => null);
  if (!rs) return `<p>A lista de instituições não carregou agora. Veja no <a href="${linkPainel(r)}">painel de indicadores</a>.</p>`;
  if (!rs.length) return `<p>Não há artigos ${html(descreve(r))} na base.</p>`;
  let s = `<p>Instituições brasileiras que mais publicaram ${html(descreve(r))}:</p><ol>${rs.map((x) => `<li><b>${html(x.inst)}</b>: ${fmt.format(x.n)} artigos</li>`).join("")}</ol>`;
  if (rs.some((x) => x.inst === "Embrapa")) s += `<p class="nota">Embrapa somada: sede e unidades, cada artigo conta uma vez.</p>`;
  if (/embrapa/.test(o.q)) {
    const un = await linhas(`select instituicao i, count(distinct id)::int n from inst where id in (select id from a ${where})
        and instituicao ilike 'embrapa%' group by 1 order by n desc limit 5`).catch(() => []);
    if (un.length) s += `<p>Unidades da Embrapa com mais artigos:</p><ol>${un.map((x) => `<li>${html(x.i)}: ${fmt.format(x.n)}</li>`).join("")}</ol>`;
  }
  return s;
}

async function respPeriodicos(o, r) {
  const rs = await linhas(`select fonte, count(*)::int n from a ${ondeRecorte(r)} and fonte is not null group by fonte order by n desc limit 5`);
  if (!rs.length) return `<p>Não há artigos ${html(descreve(r))} na base.</p>`;
  return `<p>Periódicos com mais artigos ${html(descreve(r))}:</p><ol>${rs.map((x) => `<li><b>${html(x.fonte)}</b>: ${fmt.format(x.n)}</li>`).join("")}</ol>`;
}

async function respCitados(o, r) {
  const rs = await linhas(`select id, doi, titulo, ano::int ano, fonte, citacoes::int c from a ${ondeRecorte(r)} order by citacoes desc nulls last limit 5`);
  if (!rs.length) return `<p>Não há artigos ${html(descreve(r))} na base.</p>`;
  return `<p>Artigos mais citados ${html(descreve(r))}:</p><ol>${rs.map((x) => {
    const link = x.doi ? `https://doi.org/${x.doi}` : `https://openalex.org/${x.id}`;
    return `<li><a href="${html(link)}" target="_blank" rel="noopener">${html(x.titulo)}</a> <span class="meta">${x.ano}${x.fonte ? " · " + html(x.fonte) : ""} · ${fmt.format(x.c)} citações</span></li>`;
  }).join("")}</ol>`;
}

async function respInternacional(o, r) {
  const where = ondeRecorte(r);
  const [k, ps] = await Promise.all([contar(where),
    linhas(`select p, count(*)::int n from (select unnest(string_split(paises, '|')) p from a ${where} and internacional) where p <> 'BR' group by p order by n desc limit 6`)]);
  if (!k.n) return `<p>Não há artigos ${html(descreve(r))} na base.</p>`;
  return `<p>Dos ${fmt.format(k.n)} artigos ${html(descreve(r))}, <b>${pct(k.inter)}</b> têm coautoria estrangeira.`
    + (ps.length ? ` Os países parceiros mais frequentes são ${ps.map((x) => `${PAIS[x.p] || x.p} (${fmt.format(x.n)})`).join(", ")}.` : "") + `</p>`;
}

async function respAcesso(o, r) {
  const k = await contar(ondeRecorte(r));
  if (!k.n) return `<p>Não há artigos ${html(descreve(r))} na base.</p>`;
  return `<p>Dos ${fmt.format(k.n)} artigos ${html(descreve(r))}, <b>${pct(k.oa)}</b> estão em acesso aberto, isto é, podem ser lidos de graça.</p>`;
}

async function respEstados(o, r) {
  const col = o.aplicacao ? "uf_aplicacao" : "uf_origem";
  const rr = { ...r, papel: col };
  const rs = await linhas(`select uf, count(*)::int n from (select unnest(${col}) uf from a ${ondeRecorte(rr)}) group by uf order by n ${o.menos ? "asc" : "desc"} limit 5`);
  if (!rs.length) return `<p>Não há artigos ${html(descreve(r))} com UF identificada.</p>`;
  const como = col === "uf_aplicacao" ? "onde os estudos se aplicam (UF citada no título ou resumo)" : "das instituições dos autores";
  return `<p>Estados com ${o.menos ? "menos" : "mais"} artigos ${html(descreve(r))}, pela UF ${como}:</p>
    <ol>${rs.map((x) => `<li><b>${UFS[x.uf] || x.uf}</b>: ${fmt.format(x.n)}</li>`).join("")}</ol>
    <p class="nota">Um artigo conta em cada UF${col === "uf_origem" ? " das suas instituições" : " que cita"}.</p>`;
}

async function respProdutos(o, r) {
  const rs = await linhas(`select p, count(*)::int n from (select unnest(produtos) p from a ${ondeRecorte({ ...r, produto: "" })}) group by p order by n ${o.menos ? "asc" : "desc"} limit 5`);
  if (!rs.length) return `<p>Não há artigos com produto identificado ${html(descreve(r))}.</p>`;
  return `<p>Produtos ${o.menos ? "menos" : "mais"} estudados ${html(descreve(r, { semProduto: true }))}, pelo número de artigos com o produto no título:</p>
    <ol>${rs.map((x) => `<li><b>${html(nome(x.p))}</b>: ${fmt.format(x.n)}</li>`).join("")}</ol>`;
}

// ---------- autores (só os com afiliação no Brasil; baixados na primeira pergunta sobre autores) ----------

let autoresProntos;
export function abrirAutores() {
  autoresProntos ||= (async () => {
    const base = new URL("dados/brasil/", RAIZ).href;
    await linhas(`create table if not exists aa as select * from read_parquet('${base}artigo_autor.parquet')`);
    await linhas(`create table if not exists autores as select * from read_parquet('${base}autores.parquet')`);
    return true;
  })().catch((e) => { console.error(e); autoresProntos = null; return false; });
  return autoresProntos;
}

const linkAutor = (id, nome) => `<a href="https://openalex.org/${html(id)}" target="_blank" rel="noopener">${html(nome)}</a>`;
const condInstAutor = (e) => (e.nome === "Embrapa" ? "len(list_filter(instituicoes, x -> x ilike 'embrapa%')) > 0" : `list_contains(instituicoes, '${esc(e.nome)}')`);
const AVISO_AUTOR = `<p class="nota">Conta por registro de autor da OpenAlex, só com afiliação no Brasil. A OpenAlex às vezes divide uma pessoa em dois registros ou junta homônimos: trate os números como aproximados.</p>`;

// Acha a pessoa citada: nome igual (somando os registros com o mesmo nome) ou, sem isso, todas as palavras do nome.
async function acharPessoa(p) {
  const igual = await linhas(`select autor_id, autor, artigos from autores where strip_accents(lower(autor)) = '${esc(p.chave)}' order by artigos desc`);
  if (igual.length) return { ids: igual.map((x) => x.autor_id), nome: igual[0].autor, registros: igual.length, outros: [] };
  const ws = p.chave.split(" ").filter((w) => w.length > 2 && !LIGA.has(w));
  const parecidos = await linhas(`select autor_id, autor, artigos from autores where ${ws.map((w) => `strip_accents(lower(autor)) like '%${esc(w)}%'`).join(" and ")}
    order by artigos desc limit 4`);
  if (!parecidos.length) return null;
  return { ids: [parecidos[0].autor_id], nome: parecidos[0].autor, registros: 1, outros: parecidos.slice(1) };
}

async function respAutores(o, r) {
  if (!(await abrirAutores())) return `<p>A lista de autores não carregou agora. Tente de novo em instantes.</p>`;
  const where = ondeRecorte({ ...r, pessoa: null });
  if (r.pessoa) {
    const p = await acharPessoa(r.pessoa);
    if (!p) return `<p>Não encontrei ${html(r.pessoa.texto)} entre os autores com afiliação no Brasil. Confira a grafia do nome, como aparece nos artigos.</p>`;
    r.pessoaAchada = p;
    const ids = p.ids.map((i) => `'${esc(i)}'`).join(",");
    const sub = `select distinct id from aa where autor_id in (${ids})`;
    const w = `${where} and id in (${sub})`;
    const [k, anos, prods, insts] = await Promise.all([contar(w),
      linhas(`select min(ano)::int i, max(ano)::int f from a ${w}`),
      linhas(`select p, count(*)::int n from (select unnest(produtos) p from a ${w}) group by p order by n desc limit 3`),
      linhas(`select i, count(*)::int n from (select unnest(instituicoes) i from aa where autor_id in (${ids}) and id in (select id from a ${w})) group by i order by n desc limit 2`)]);
    if (!k.n) return `<p>${linkAutor(p.ids[0], p.nome)} não tem artigos ${html(descreve(r))} na base.</p>`;
    let s = `<p><b>${linkAutor(p.ids[0], p.nome)}</b> assina <b>${fmt.format(k.n)}</b> ${k.n === 1 ? "artigo" : "artigos"} ${html(descreve(r))}`;
    if (insts.length) s += `, com afiliação ${insts.map((x) => html(x.i)).join(" e ")}`;
    s += ".";
    if (anos[0].i !== anos[0].f && (anos[0].i !== r.ini || anos[0].f !== r.fim)) s += ` O primeiro é de ${anos[0].i} e o mais recente, de ${anos[0].f}.`;
    if (k.inter) s += ` ${pct(k.inter)} têm coautoria estrangeira.`;
    if (prods.length && !r.produto) s += ` Produtos mais frequentes nos títulos: ${prods.map((x) => `${html(nome(x.p).toLowerCase())} (${fmt.format(x.n)})`).join(", ")}.`;
    s += `</p>`;
    if (p.registros > 1) s += `<p class="nota">Somei ${p.registros} registros da OpenAlex com esse mesmo nome.</p>`;
    if (p.outros.length) s += `<p class="nota">Nomes parecidos: ${p.outros.map((x) => `${linkAutor(x.autor_id, x.autor)} (${fmt.format(x.artigos)})`).join(", ")}.</p>`;
    return s + await maisCitados({ ...r, extra: `id in (${sub})` }) + AVISO_AUTOR;
  }
  const cond = r.inst ? condInstAutor(r.inst) : "true";
  const top = await linhas(`with s as (select autor_id, id, instituicoes from aa where id in (select id from a ${where}) and ${cond})
    , t as (select autor_id, count(distinct id)::int n from s group by 1 order by n desc, autor_id limit 10)
    select t.autor_id, au.autor, t.n, (select mode(i) from (select unnest(s.instituicoes) i from s where s.autor_id = t.autor_id)) inst
    from t join autores au using (autor_id) order by t.n desc, au.autor`);
  if (!top.length) return `<p>Não há artigos ${html(descreve(r))} na base.</p>`;
  const quem = r.inst ? `Autores ${html(r.inst.de)} que mais publicaram` : "Autores com afiliação no Brasil que mais publicaram";
  return `<p>${quem} ${html(descreve({ ...r, inst: null }))}:</p><ol>${top.map((x) =>
    `<li><b>${linkAutor(x.autor_id, x.autor)}</b>: ${fmt.format(x.n)} ${x.n === 1 ? "artigo" : "artigos"}${x.inst ? ` <span class="meta">${html(x.inst)}</span>` : ""}</li>`).join("")}</ol>` + AVISO_AUTOR;
}

let patentesProntas;
function abrirPatentes() {
  patentesProntas ||= (async () => {
    const base = new URL("dados/brasil/", RAIZ).href;
    await linhas(`create view pat as select * from read_parquet('${base}patentes.parquet')`);
    await linhas(`create view patdep as select * from read_parquet('${base}patente_depositante.parquet')`);
    return true;
  })().catch(() => false);
  return patentesProntas;
}

async function respPatentes(o, r) {
  if (!(await abrirPatentes())) return `<p>A base de patentes não carregou agora. Veja a seção Patentes no <a href="${RAIZ}indicadores.html#patentes">painel</a>.</p>`;
  const [{ ini, fim }] = await linhas(`select min(ano)::int ini, max(ano)::int fim from pat`);
  const anos = o.anos || (o.recorteDaPagina ? [r.ini, r.fim] : null);
  const a0 = anos ? Math.max(ini, anos[0]) : ini, a1 = anos ? Math.min(fim, anos[1]) : fim;
  r.patAnos = [a0, a1];
  const w = [`ano between ${a0} and ${a1}`];
  if (r.produto) w.push(`list_contains(produtos, '${esc(r.produto)}')`);
  const ufs = r.ufs.length ? r.ufs : r.regiao ? REGIOES[r.regiao] : [];
  if (ufs.length) w.push(`list_has_any(ufs, [${ufs.map((u) => `'${u}'`).join(",")}])`);
  let inst = r.inst, notaUnidade = "";
  // os pedidos da Embrapa saem no CNPJ da empresa, não da unidade
  if (inst && /^Embrapa /.test(inst.nome) && !inst.deps.length) {
    notaUnidade = `<p class="nota">Os pedidos de patente da Embrapa são feitos no CNPJ da empresa, sem indicar a unidade: a conta abaixo é da Embrapa toda.</p>`;
    inst = INSTITUICOES.find((e) => e.nome === "Embrapa") || inst;
  }
  if (inst) w.push(inst.deps.length ? `pedido in (select pedido from patdep where chave in (${inst.deps.map((d) => `'${esc(d)}'`).join(",")}))` : "false");
  const where = "where " + w.join(" and ");
  const sobre = [inst ? inst.de.replace(/^(da|do|de) /, (m) => m) : "", r.produto ? `ligados a ${nome(r.produto).toLowerCase()}` : inst ? "" : "da área agrícola",
    ufs.length ? `com depositante ${r.ufs.length ? r.ufs.map(emUF).join(", ") : "na região " + r.regiao}` : "",
    a0 === a1 ? `em ${a0}` : `de ${a0} a ${a1}`].filter(Boolean).join(", ");
  const [[k]] = await Promise.all([linhas(`select count(*)::int n from pat ${where}`)]);
  if (!k.n) return `<p>${inst ? "Não. " : ""}Não há pedidos de patente ${html(sobre)} na base do INPI.</p>`;
  if (inst) {
    const [porAno, areas, ultimos] = await Promise.all([
      linhas(`select ano::int ano, count(*)::int n from pat ${where} group by 1 order by n desc, ano desc limit 1`),
      linhas(`select a, count(*)::int n from (select unnest(areas) a from pat ${where}) group by 1 order by n desc limit 3`),
      linhas(`select ano::int ano, titulo from pat ${where} order by ano desc, pedido desc limit 3`),
    ]);
    return notaUnidade + `<p>Sim. Há <b>${fmt.format(k.n)}</b> ${k.n === 1 ? "pedido" : "pedidos"} de patente ${html(sobre)} na base do INPI.`
      + (k.n >= 5 && porAno.length ? ` O ano com mais pedidos foi ${porAno[0].ano} (${fmt.format(porAno[0].n)}).` : "")
      + (areas.length ? ` Áreas técnicas mais frequentes: ${areas.map((x) => `${x.a.toLowerCase()} (${fmt.format(x.n)})`).join(", ")}.` : "") + `</p>`
      + `<p>Pedidos mais recentes:</p><ol>${ultimos.map((x) => `<li>${html(x.titulo)} <span class="meta">${x.ano}</span></li>`).join("")}</ol>`;
  }
  const deps = await linhas(`select nome, count(distinct pedido)::int n from patdep where pedido in (select pedido from pat ${where})
            and chave <> 'pf' group by nome order by n desc limit 5`);
  return `<p>Há <b>${fmt.format(k.n)}</b> pedidos de patente ${html(sobre)} na base do INPI.</p>`
    + (deps.length ? `<p>Depositantes com mais pedidos:</p><ol>${deps.map((d) => `<li>${html(d.nome)}: ${fmt.format(d.n)}</li>`).join("")}</ol>` : "")
    + `<p class="nota">Pessoas físicas não aparecem pelo nome.</p>`;
}

function csvLinhas(texto) {
  const linhasCsv = [], campos = [];
  let campo = "", aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) { if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c; }
    else if (c === '"') aspas = true;
    else if (c === ",") { campos.push(campo); campo = ""; }
    else if (c === "\n") { campos.push(campo); linhasCsv.push(campos.splice(0)); campo = ""; }
    else if (c !== "\r") campo += c;
  }
  if (campo || campos.length) { campos.push(campo); linhasCsv.push(campos.splice(0)); }
  const [cab, ...rs] = linhasCsv;
  return rs.map((l) => Object.fromEntries(cab.map((k, i) => [k, l[i] ?? ""])));
}

async function respFinanciamento(o, r) {
  let eds = [];
  try { eds = csvLinhas(await fetch(new URL("dados/financiamento/editais.csv", RAIZ)).then((x) => (x.ok ? x.text() : ""))); } catch { /* sem dados */ }
  const hoje = new Date().toISOString().slice(0, 10);
  let abertos = eds.filter((e) => e.situacao === "aberto" && (!e.prazo || e.prazo >= hoje));
  const doProduto = r.produto ? abertos.filter((e) => e.produtos.split("|").includes(r.produto)) : [];
  const lista = (doProduto.length ? doProduto : abertos).sort((a, b) => (a.prazo || "9999").localeCompare(b.prazo || "9999")).slice(0, 5);
  if (!abertos.length) return `<p>Não achei chamadas abertas agora. Veja a página <a href="${RAIZ}financiamento.html">Financiamento</a>, que guarda também as chamadas passadas.</p>`;
  const data = (d) => d ? d.split("-").reverse().join("/") : "sem prazo informado";
  return `<p>Há <b>${fmt.format(abertos.length)}</b> chamadas abertas no monitor de financiamento${r.produto ? (doProduto.length ? `, ${doProduto.length} citando ${html(nome(r.produto).toLowerCase())}` : `, nenhuma citando ${html(nome(r.produto).toLowerCase())}`) : ""}. As que fecham primeiro:</p>
    <ul>${lista.map((e) => `<li><a href="${html(e.url)}" target="_blank" rel="noopener">${html(e.titulo)}</a> <span class="meta">${html(e.financiador)} · prazo ${data(e.prazo)}</span></li>`).join("")}</ul>`;
}

const AJUDA = `O Agrociência Brasil cobre artigos científicos agrícolas com autoria brasileira (OpenAlex, ${ANOS.ini} em diante), por produto, UF, instituição e periódico, pedidos de patente do INPI e chamadas de financiamento.`;

async function respAssunto(o, r) {
  const where = ondeRecorte(r);
  const r0 = { ...r, termos: [], produto: "", categoria: "" };
  const [k, [{ total }], anos, ufs] = await Promise.all([contar(where), linhas(`select count(*)::int total from a ${ondeRecorte(r0)}`),
    linhas(`select ano::int ano, count(*)::int n from a ${where} group by ano order by n desc limit 1`),
    linhas(`select uf, count(*)::int n from (select unnest(uf_origem) uf from a ${where}) group by uf order by n desc limit 3`)]);
  const parte = k.n / Math.max(1, total);
  let s = `<p>Há <b>${fmt.format(k.n)}</b> ${k.n === 1 ? "artigo" : "artigos"} ${html(descreve(r))}, ${parte < 0.0001 ? "menos de 0,01%" : pct(parte, 2)} do total.`;
  if (anos.length && k.n >= 10) s += ` O ano com mais artigos foi ${anos[0].ano} (${fmt.format(anos[0].n)}).`;
  if (ufs.length && !r.ufs.length) s += ` Os estados que mais publicam sobre isso são ${ufs.map((u) => `${UFS[u.uf]} (${fmt.format(u.n)})`).join(", ")}.`;
  return s + `</p>`;
}

async function maisCitados(r, n = 3) {
  const rs = await linhas(`select id, doi, titulo, ano::int ano, fonte, citacoes::int c from a ${ondeRecorte(r)} order by citacoes desc nulls last limit ${n}`);
  if (!rs.length) return "";
  return `<p>Os mais citados:</p><ol class="artigos">${rs.map((x) => {
    const link = x.doi ? `https://doi.org/${x.doi}` : `https://openalex.org/${x.id}`;
    return `<li><a href="${html(link)}" target="_blank" rel="noopener">${html(x.titulo)}</a> <span class="meta">${x.ano}${x.fonte ? " · " + html(x.fonte) : ""} · ${fmt.format(x.c)} citações</span></li>`;
  }).join("")}</ol>`;
}

// Monta a resposta. Devolve { html, fonte, link }, ou null quando não entende a pergunta.
// Tipo de resposta, na mesma ordem de prioridade de responder().
export function tipoDaPergunta(o) {
  return o.fora ? "fora" : o.financiamento ? "editais" : o.patentes ? "patentes" : o.autores ? (o.pessoa ? "artigos da pessoa" : "autores")
    : o.instituicoes ? (o.inst?.nome === "Embrapa" ? "unidades" : o.inst ? "parceiros" : "instituições")
    : o.periodicos ? "periódicos" : o.citados ? "mais citados" : o.internacional ? "coautoria estrangeira" : o.acesso ? "acesso aberto"
    : o.estados ? "estados" : o.rankProdutos ? "produtos" : o.evolucao ? "evolução" : o.pico ? "ano de pico" : o.comparar ? "comparação" : "artigos";
}

// "Entendi: ..." no começo da resposta, para a pessoa ver na hora o que o assistente levou em conta.
function entendi(o, r) {
  const tipo = tipoDaPergunta(o);
  // cada item, menos o tipo, tem um "×" que refaz a pergunta sem ele (para desfazer uma leitura errada)
  const itens = [[tipo]];
  if (r.pessoa) itens.push([r.pessoaAchada?.nome || r.pessoa.texto, "pessoa"]);
  if (r.inst) itens.push([r.inst.nome, "inst"]);
  if (r.produto) itens.push([nome(r.produto), "produto"]); else if (r.categoria) itens.push([r.categoria, "produto"]);
  if (r.ufs.length) itens.push([r.ufs.join(", "), "lugar"]); else if (r.regiao) itens.push([r.regiao, "lugar"]);
  if (r.bioma) itens.push([r.bioma, "bioma"]);
  for (const g of r.termos || []) itens.push([mostraTermo(g, r.orig), "termo:" + g.pt]);
  if (!o.financiamento) {
    const [a0, a1] = o.patentes && r.patAnos ? r.patAnos : [r.ini, r.fim];
    itens.push([a0 === a1 ? String(a0) : `${a0} a ${a1}`, o.anos ? "anos" : null]);
  }
  const daPagina = !o.semPagina && (!o.produtos.length && (filtro.produto || filtro.categoria) || !o.anos && (filtro.anoIni !== ANOS.ini || filtro.anoFim !== ANOS.fim));
  if (daPagina) itens.push(["filtros da página", "pagina"]);
  return `<p class="entendi">Entendi: ${itens.map(([t, k]) => `<span>${html(t)}${k ? `<button type="button" data-tirar="${html(k)}" title="Refazer sem ${html(t)}" aria-label="Refazer sem ${html(t)}">×</button>` : ""}</span>`).join(" · ")}</p>`;
}

// Mesma pergunta sem um dos itens do "Entendi" (o que a pessoa tirou com o "×").
export function semItem(o, k) {
  const n = { ...o, ufs: [...o.ufs], produtos: [...o.produtos], termos: [...o.termos] };
  if (k === "pessoa") { n.pessoa = null; n.autores = /\b(autor|pesquisador|cientista|pessoa)/.test(o.q); }
  else if (k === "inst") n.inst = null;
  else if (k === "produto") { n.produtos = []; n.termos = n.termos.filter((g) => !g.produto); n.semProduto = true; }
  else if (k === "lugar") { n.ufs = []; n.regiao = null; }
  else if (k === "bioma") n.bioma = null;
  else if (k === "anos") n.anos = null;
  else if (k === "pagina") n.semPagina = true;
  else if (k.startsWith("termo:")) n.termos = n.termos.filter((g) => g.pt !== k.slice(6));
  return n;
}

export async function responder(o) {
  const r = recorte(o);
  if (o.fora) return { html: `<p>Esse dado não está na base. ${AJUDA}</p>` };
  if (o.financiamento) return { o, html: entendi(o, r) + await respFinanciamento(o, r), fonte: "monitor diário de editais do Agrociência Brasil", link: [RAIZ + "financiamento.html", "Ver todas as chamadas"] };
  if (o.patentes) return { o, html: await respPatentes(o, r).then((h) => entendi(o, r) + h), fonte: "INPI, microdados BADEPI", link: [linkPainel(r, {}, "#patentes"), "Ver patentes no painel"] };
  // Termos de assunto: se nenhum artigo tem todos no título, fica só com os que o glossário conhece.
  let aviso = "";
  if (r.termos.length) {
    let { n } = await contar(ondeRecorte(r));
    const conhecidos = r.termos.filter((g) => g.conhecido);
    if (!n && conhecidos.length && conhecidos.length < r.termos.length) {
      const fora = r.termos.filter((g) => !g.conhecido).map((g) => `“${mostraTermo(g, r.orig)}”`).join(", ");
      r.termos = conhecidos; n = (await contar(ondeRecorte(r))).n;
      if (n) aviso = `<p class="nota">Nenhum título tem todas as palavras da pergunta; deixei de lado ${html(fora)}.</p>`;
    }
    if (!n) return { html: `<p>Não encontrei artigos ${html(descreve(r))}. Tente outras palavras (procuro no título, em português e em inglês) ou amplie os filtros.</p>` };
  }
  const tem = o.produtos.length || o.ufs.length || o.regiao || o.anos || o.bioma || o.inst;
  let corpo, lista = false;
  if (o.autores) corpo = await respAutores(o, r);
  else if (o.instituicoes) corpo = await respInstituicoes(o, r);
  else if (o.periodicos) corpo = await respPeriodicos(o, r);
  else if (o.citados) corpo = await respCitados(o, r);
  else if (o.internacional) corpo = await respInternacional(o, r);
  else if (o.acesso) corpo = await respAcesso(o, r);
  else if (o.estados) corpo = await respEstados(o, r);
  else if (o.rankProdutos) corpo = await respProdutos(o, r);
  else if (o.evolucao || o.pico) corpo = await respEvolucao(o, r);
  else if (o.contagem || o.comparar) { corpo = await respContagem(o, r); lista = !o.comparar; }
  else if (r.termos.length) { corpo = await respAssunto(o, r); lista = true; }
  else if (tem) { corpo = await respContagem(o, r); lista = true; }
  else return null;
  if (lista) corpo += await maisCitados(r);
  if (r.termos.length) corpo += `<p class="nota">Procuro as palavras no título dos artigos, em português e em inglês (${html(r.termos.map((g) => g.en.slice(0, 2).join(", ")).filter(Boolean).join("; ") || "sem tradução no glossário")}).</p>`;
  return { o, html: entendi(o, r) + aviso + corpo, fonte: FONTE, link: [linkPainel(r, {}, o.citados || lista ? "#artigos" : ""), "Ver no painel de indicadores"], produto: r.produto };
}

// Perguntas que o assistente sabe responder, para ajudar quando não entende.
export const EXEMPLOS = [
  "Quantos artigos sobre soja foram publicados em 2020?",
  "Quais instituições mais publicam sobre café em Minas Gerais?",
  "Como evoluiu a pesquisa sobre mandioca no Nordeste?",
  "Quais os artigos mais citados sobre eucalipto?",
  "Que estados mais pesquisam leite?",
  "Quantas patentes de café foram pedidas desde 2015?",
  "O que se pesquisou sobre ferrugem do café?",
  "Quantos artigos tratam de irrigação no Nordeste?",
];
export { AJUDA };
export const categorias = () => Object.keys(catProdutos);
