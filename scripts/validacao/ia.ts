// Analisa a amostra com o modelo REAL e gera a ficha de conferência. Não precisa de banco. Gasta crédito da API.
// Só analisa o edital que você nomear. Sem --edital, mostra a lista e o custo, sem chamar a IA.
// Uso: npm run validar:ia -- --edital 58200015000183 [--modelo claude-sonnet-5-6] [--teto 2]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { AnaliseErro, custo, LicitaAi } from "@licita/ai";
import { AMOSTRA, PASTA, piorCaso, type Edital, type Resultado } from "./comum";
import { ficha } from "./ficha";
import { comparar, FUNCOES, lerGabarito } from "./gabarito";

const { values: a } = parseArgs({ options: { modelo: { type: "string" }, teto: { type: "string", default: "2" }, edital: { type: "string", multiple: true, default: [] } } });
const modelo = a.modelo ?? process.env.IA_MODELO ?? "claude-opus-5-6", teto = Number(a.teto), maxCaracteres = Number(process.env.IA_MAX_CARACTERES || 600_000);
const parar = (m: string): never => { console.error(m); process.exit(1); };
if (!(teto > 0)) parar("--teto precisa ser um número maior que zero.");
if (!/^[\w.-]+$/.test(modelo) || custo(modelo, 1, 1) == null) parar(`Não sei o preço de "${modelo}", então não consigo respeitar o teto de gasto.`);
if (!existsSync(AMOSTRA)) parar(`Coloque a amostra em ${AMOSTRA}`);

const editais: Edital[] = JSON.parse(gunzipSync(readFileSync(AMOSTRA)).toString()), pasta = path.join(PASTA, modelo); mkdirSync(pasta, { recursive: true });
const arquivo = (e: Edital) => path.join(pasta, `${e.id}.json`), ler = (e: Edital): Resultado | null => existsSync(arquivo(e)) ? JSON.parse(readFileSync(arquivo(e), "utf8")) : null;
const usd = (n: number) => `US$ ${n.toFixed(2)}`, preco = (x: number, y: number) => custo(modelo, x, y);
if (!a.edital.length) {
  console.log("Nada foi enviado à IA. Escolha um edital com --edital e o começo do código:\n");
  for (const e of editais) console.log(`${e.id}  ${ler(e)?.analise ? "já analisado" : `até ${usd(piorCaso(e, maxCaracteres, preco))}`}  ${e.orgao}, ${e.paginas.length} páginas: ${e.objeto.replace(/\s+/g, " ").slice(0, 70)}`);
  process.exit(0);
}
const escolhidos = a.edital.map((c) => { const m = editais.filter((e) => e.id.startsWith(c)); return m.length === 1 ? m[0]! : parar(`"${c}" corresponde a ${m.length} editais da amostra. Informe mais do código.`); });
if (!process.env.IA_API_KEY) parar("Preencha IA_API_KEY no arquivo .env");
const ia = new LicitaAi({ apiKey: process.env.IA_API_KEY, baseURL: process.env.IA_BASE_URL || undefined, modelo, maxCaracteres });
let gasto = editais.reduce((s, e) => s + (ler(e)?.uso?.custoUsd ?? 0), 0);
for (const e of escolhidos) {
  if (ler(e)?.analise) continue; // já pago: não repete
  const pior = piorCaso(e, maxCaracteres, preco);
  if (gasto + pior > teto) { console.log(`Parei antes de ${e.orgao}: já foram US$ ${gasto.toFixed(2)} e ele pode custar até US$ ${pior.toFixed(2)}, acima do teto de US$ ${teto}.`); break; }
  process.stdout.write(`${e.orgao} (${e.paginas.length} páginas)... `);
  const t = Date.now(), r: Resultado = { id: e.id, modelo, segundos: 0, uso: null, analise: null, erro: null }; let fatal = false;
  try { const x = await ia.analisar(e.paginas); r.analise = x.analise; r.uso = x.uso; }
  catch (x) { if (!(x instanceof AnaliseErro)) throw x; r.erro = x.message; r.uso = x.uso ?? null; fatal = x.tipo === "configuracao"; }
  r.segundos = Math.round((Date.now() - t) / 1000);
  const antes = ler(e)?.uso; if (antes) r.uso = r.uso ? { ...r.uso, entrada: r.uso.entrada + antes.entrada, saida: r.uso.saida + antes.saida, custoUsd: (r.uso.custoUsd ?? 0) + (antes.custoUsd ?? 0) } : antes;
  gasto += (r.uso?.custoUsd ?? 0) - (antes?.custoUsd ?? 0);
  if (!fatal) writeFileSync(arquivo(e), JSON.stringify(r));
  console.log(r.erro ? `FALHOU: ${r.erro}` : `ok, ${r.segundos} s, US$ ${(r.uso?.custoUsd ?? 0).toFixed(2)}`);
  if (fatal) process.exit(1);
  const g = r.analise && lerGabarito(e.id);
  if (g) { const c = comparar(g, r.analise!); for (const [f, nome] of Object.entries(FUNCOES)) { const k = g.itens.flatMap((x, n) => (x.funcao === f ? [c[n]!] : [])); console.log(`   ${nome}: ${k.filter(Boolean).length} de ${k.length} itens do gabarito (conferência automática, confirme na ficha)`); } }
}
const prontos = editais.flatMap((e) => { const r = ler(e); return r ? [{ e, r, g: lerGabarito(e.id) }] : []; });
if (!prontos.length) parar("Nenhum edital foi analisado.");
const saida = path.join(PASTA, `ficha-${modelo}.html`); writeFileSync(saida, ficha(modelo, prontos, editais.length));
console.log(`\n${prontos.length} de ${editais.length} editais. Gasto total estimado: US$ ${gasto.toFixed(2)}.\nAbra no navegador: ${saida}`);
