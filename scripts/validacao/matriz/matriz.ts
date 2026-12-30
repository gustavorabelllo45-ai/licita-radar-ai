/** Matriz de qualidade sobre a amostra independente. Não chama IA nem rede. Uso: npm run validar:matriz */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { calcularScore, documentosExigidos } from "@licita/core";
import { localizarTrechos } from "@licita/docs";
import { constaNaPagina, perda, sorteador, wilson, type Estrato, type Rotulo } from "./calculo";
import { SEGMENTOS } from "./perfis";

type Pagina = Parameters<typeof documentosExigidos>[0][number];
const dir = new URL("./", import.meta.url), ler = (n: string) => JSON.parse(readFileSync(new URL(n, dir), "utf8"));
const taxa = (k: number, n: number) => ({ k, n, taxa: n ? k / n : null, faixa: wilson(k, n) });

const amostra = ler("amostra-score.json"), agora = new Date(), prazo = new Date(+agora + 15 * 864e5).toISOString();
const fora: { segmento: string; nota: number; objeto: string }[] = [], perdidas: typeof fora = [];
const segmentos = SEGMENTOS.map((s, ordem) => {
  const itens = amostra.itens.filter((x: any) => ["acaso", `${s.id}+`, `${s.id}?`].includes(x.sorteio)).map((x: any) => {
    const nota = calcularScore(s.perfil, { objeto: x.objeto, informacaoComplementar: x.complemento, uf: x.uf, municipio: null, valorEstimado: x.valor, encerramentoPropostas: prazo, situacao: "divulgada", documentosExigidos: null }, agora).score;
    // O estrato é o do sorteio, então a nota só vale para estimar enquanto a regra for a da coleta.
    const estrato = nota >= 60 ? "alta" : nota >= 40 ? "media" : s.amplo.test(x.objeto) ? "candidata" : "resto";
    return { objeto: x.objeto as string, nota, estrato, rotulo: (x.rotulos[s.id] ?? "nao") as Rotulo };
  });
  const est = (e: string): Estrato => { const l = itens.filter((x: any) => x.estrato === e); return { populacao: amostra.estratos[s.id][e], vistas: l.length, sim: l.filter((x: any) => x.rotulo === "sim").length }; };
  const altas = itens.filter((x: any) => x.nota >= 60), conta = (r: Rotulo) => altas.filter((x: any) => x.rotulo === r).length;
  for (const x of altas) if (x.rotulo === "nao") fora.push({ segmento: s.nome, nota: x.nota, objeto: x.objeto });
  for (const x of itens) if (x.rotulo === "sim" && x.nota < 40) perdidas.push({ segmento: s.nome, nota: x.nota, objeto: x.objeto });
  const p = perda([est("alta"), est("media")], [est("candidata"), est("resto")], sorteador(100 + ordem));
  // Chance de uma relevante receber nota maior que uma irrelevante, com o peso de cada estrato.
  const peso = (x: any) => amostra.estratos[s.id][x.estrato] / est(x.estrato).vistas;
  let ganho = 0, pares = 0;
  for (const a of itens) if (a.rotulo === "sim") for (const b of itens) if (b.rotulo === "nao") { const w = peso(a) * peso(b); pares += w; ganho += w * (a.nota > b.nota ? 1 : a.nota === b.nota ? 0.5 : 0); }
  return { id: s.id, nome: s.nome, rotuladas: itens.length, relevantesVistas: itens.filter((x: any) => x.rotulo === "sim").length, recomendadas: amostra.estratos[s.id].alta,
    precisao: taxa(conta("sim"), altas.length), falsos: taxa(conta("nao"), altas.length), parciais: conta("parcial"), perda: p, ordenacao: pares ? ganho / pares : null };
});
const soma = (f: (s: (typeof segmentos)[number]) => number) => segmentos.reduce((t, s) => t + f(s), 0), n60 = soma((s) => s.precisao.n);
const geral = { precisao: taxa(soma((s) => s.precisao.k), n60), falsos: taxa(soma((s) => s.falsos.k), n60), parciais: soma((s) => s.parciais),
  perda: soma((s) => s.perda.perdidas) / soma((s) => s.perda.relevantes), relevantes: soma((s) => s.perda.relevantes) };

const textos = new URL("../../../data/validacao/matriz-editais.json.gz", dir);
if (!existsSync(textos)) { console.log("Textos dos editais ausentes (data/validacao/matriz-editais.json.gz): só o score foi recalculado.\n", JSON.stringify(geral, null, 1)); process.exit(0); }
const gab = ler("gabarito-editais.json"), paginasDe = new Map<string, Pagina[]>(JSON.parse(gunzipSync(readFileSync(textos)).toString()).map((x: any) => [x.id, x.paginas]));
const TEMA = { sessao: "Sessão e prazo das propostas", pagamento: "Pagamento", contratual: "Prazo contratual" } as const, EXIBIDOS = 6;
let ligados = 0, citados = 0;
const editais = gab.editais.map((g: any) => {
  const paginas = paginasDe.get(g.id)!, docs = documentosExigidos(paginas), ids: string[] = docs.map((d) => d.id), fases = gab.faseDoTrecho[g.id] ?? {};
  const porDoc = new Map<string, Pagina[]>();
  for (const p of paginas) porDoc.set(p.documento ?? "", [...(porDoc.get(p.documento ?? "") ?? []), p]);
  const trechos = [...porDoc.values()].flatMap((l) => localizarTrechos(l).map((t) => ({ ...t, paginas: l })));
  const confere = (t: { trecho: string; numero: number; arquivo?: string }, l: Pagina[]) => { citados++; const ok = l.some((p) => p.numero === t.numero && constaNaPagina(t.trecho, p.texto)); if (ok) ligados++; else console.warn("Trecho fora da página citada:", g.id, t.numero, t.trecho.slice(0, 90)); };
  for (const d of docs) confere(d, d.documento ? porDoc.get(d.documento)! : paginas);
  for (const t of trechos) confere(t, t.paginas);
  const prazos = Object.fromEntries(Object.entries(TEMA).map(([c, tema]) => {
    if (!g.prazos[c]) return [c, null];
    const posicao = trechos.filter((t) => t.tema === tema).findIndex((t) => new RegExp(g.prazos[c], "i").test(t.trecho)) + 1;
    return [c, posicao > 0 && posicao <= EXIBIDOS ? posicao : 0];
  }));
  return { id: g.id, segmento: g.segmento, exigidos: g.habilitacao.length, certos: g.habilitacao.filter((h: string) => ids.includes(h)).length, faltou: g.habilitacao.filter((h: string) => !ids.includes(h)), sobrou: ids.filter((h) => !g.habilitacao.includes(h)),
    trechoForaDaHabilitacao: Object.fromEntries(ids.filter((h) => fases[h]).map((h) => [h, fases[h]])), apontados: ids.length, certidaoEmOutraFase: gab.certidoesForaDaHabilitacao[g.id] ?? null, prazos,
    pncp: g.sessaoData ? g.pncp.fecha.slice(0, 10) === g.sessaoData : null };
});
const total = (f: (e: any) => number) => editais.reduce((t: number, e: any) => t + f(e), 0), campo = (c: string) => { const l = editais.filter((e: any) => e.prazos[c] !== null); return { achou: taxa(l.filter((e: any) => e.prazos[c] > 0).length, l.length), primeiro: taxa(l.filter((e: any) => e.prazos[c] === 1).length, l.length) }; };
const apontados = total((e) => e.apontados), comPncp = editais.filter((e: any) => e.pncp !== null);
const fora2 = total((e) => Object.keys(e.trechoForaDaHabilitacao).length);
const resultado = {
  geradoEm: agora.toISOString().slice(0, 10), codigo: amostra.codigo, populacao: amostra.populacao, amostra: amostra.itens.length, publicadas: amostra.publicadas, score: { geral, segmentos, fora, perdidas },
  documentos: { recall: taxa(total((e) => e.certos), total((e) => e.exigidos)), precisao: taxa(total((e) => e.certos), apontados), completos: taxa(editais.filter((e: any) => !e.faltou.length && !e.sobrou.length).length, editais.length) },
  fases: { trechoDaHabilitacao: taxa(apontados - fora2, apontados), editaisComErro: taxa(editais.filter((e: any) => Object.keys(e.trechoForaDaHabilitacao).length).length, editais.length), exigemEmOutraFase: Object.keys(gab.certidoesForaDaHabilitacao).length, informadas: 0 },
  prazos: { pncp: taxa(comPncp.filter((e: any) => e.pncp).length, comPncp.length), sessao: campo("sessao"), pagamento: campo("pagamento"), contratual: campo("contratual") },
  fundamentacao: { literal: taxa(ligados, citados), sustenta: taxa(apontados - fora2, apontados) }, editais };
const json = JSON.stringify(resultado);
writeFileSync(new URL("resultado.json", dir), `${JSON.stringify(resultado, null, 1)}\n`);
if (existsSync(new URL("painel.html", dir))) writeFileSync(new URL("../../../docs/matriz-qualidade.html", dir), readFileSync(new URL("painel.html", dir), "utf8").replace("/*DADOS*/null", () => json.replace(/</g, "\\u003c")));
const pc = (x: any) => x?.taxa == null ? "—" : `${Math.round(x.taxa * 100)}% (${x.k}/${x.n}; ${x.faixa.map((f: number) => Math.round(f * 100)).join("–")}%)`, pp = (x: number | null) => x == null ? "—" : `${Math.round(x * 100)}%`;
console.table(segmentos.map((s) => ({ segmento: s.nome, precisao: pc(s.precisao), falsos: pc(s.falsos), perdidas: `${pp(s.perda.taxa)} (${s.perda.faixa.map((x) => pp(x)).join(" a ")})`, relevantes: Math.round(s.perda.relevantes), ordenacao: pp(s.ordenacao) })));
console.log("Geral", pc(geral.precisao), pc(geral.falsos), pp(geral.perda));
console.log("Documentos", pc(resultado.documentos.recall), pc(resultado.documentos.precisao), pc(resultado.documentos.completos));
console.log("Fases", pc(resultado.fases.trechoDaHabilitacao), pc(resultado.fases.editaisComErro));
for (const [k, v] of Object.entries(resultado.prazos)) console.log("Prazo", k, "achou" in v ? `${pc(v.achou)} | 1º ${pc(v.primeiro)}` : pc(v));
console.log("Fundamentação", pc(resultado.fundamentacao.literal), pc(resultado.fundamentacao.sustenta));
