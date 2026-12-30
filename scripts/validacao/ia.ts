// Analisa a amostra com o modelo REAL e gera a ficha de conferência. Não precisa de banco. Gasta crédito da API.
// Uso: npm run validar:ia -- [--modelo claude-sonnet-5-6] [--teto 15] [--limite 1]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { AnaliseErro, custo, LicitaAi } from "@licita/ai";
import { AMOSTRA, PASTA, piorCaso, type Edital, type Resultado } from "./comum";
import { ficha } from "./ficha";

const { values: a } = parseArgs({ options: { modelo: { type: "string" }, teto: { type: "string", default: "15" }, limite: { type: "string", default: "99" } } });
const modelo = a.modelo ?? process.env.IA_MODELO ?? "claude-opus-5-6", teto = Number(a.teto), limite = Number(a.limite), maxCaracteres = Number(process.env.IA_MAX_CARACTERES || 600_000);
const parar = (m: string): never => { console.error(m); process.exit(1); };
if (!(teto > 0) || !(limite > 0)) parar("--teto e --limite precisam ser números maiores que zero.");
if (!/^[\w.-]+$/.test(modelo) || custo(modelo, 1, 1) == null) parar(`Não sei o preço de "${modelo}", então não consigo respeitar o teto de gasto.`);
if (!existsSync(AMOSTRA)) parar(`Coloque a amostra em ${AMOSTRA}`);
if (!process.env.IA_API_KEY) parar("Preencha IA_API_KEY no arquivo .env");

const editais: Edital[] = JSON.parse(gunzipSync(readFileSync(AMOSTRA)).toString()), pasta = path.join(PASTA, modelo); mkdirSync(pasta, { recursive: true });
const arquivo = (e: Edital) => path.join(pasta, `${e.id}.json`), ler = (e: Edital): Resultado | null => existsSync(arquivo(e)) ? JSON.parse(readFileSync(arquivo(e), "utf8")) : null;
const ia = new LicitaAi({ apiKey: process.env.IA_API_KEY, baseURL: process.env.IA_BASE_URL || undefined, modelo, maxCaracteres });
let gasto = editais.reduce((s, e) => s + (ler(e)?.uso?.custoUsd ?? 0), 0), feitos = 0;
for (const [i, e] of editais.entries()) {
  if (feitos >= limite) break;
  if (ler(e)?.analise) continue; // já pago: não repete
  const pior = piorCaso(e, maxCaracteres, (x, y) => custo(modelo, x, y));
  if (gasto + pior > teto) { console.log(`Parei no edital ${i + 1}: já foram US$ ${gasto.toFixed(2)} e ele pode custar até US$ ${pior.toFixed(2)}, acima do teto de US$ ${teto}.`); break; }
  process.stdout.write(`${i + 1}/${editais.length} ${e.orgao} (${e.paginas.length} páginas)... `);
  const t = Date.now(), r: Resultado = { id: e.id, modelo, segundos: 0, uso: null, analise: null, erro: null }; let fatal = false;
  try { const x = await ia.analisar(e.paginas); r.analise = x.analise; r.uso = x.uso; }
  catch (x) { if (!(x instanceof AnaliseErro)) throw x; r.erro = x.message; r.uso = x.uso ?? null; fatal = x.tipo === "configuracao"; }
  r.segundos = Math.round((Date.now() - t) / 1000); feitos++;
  const antes = ler(e)?.uso; if (antes) r.uso = r.uso ? { ...r.uso, entrada: r.uso.entrada + antes.entrada, saida: r.uso.saida + antes.saida, custoUsd: (r.uso.custoUsd ?? 0) + (antes.custoUsd ?? 0) } : antes;
  gasto += (r.uso?.custoUsd ?? 0) - (antes?.custoUsd ?? 0);
  if (!fatal) writeFileSync(arquivo(e), JSON.stringify(r));
  console.log(r.erro ? `FALHOU: ${r.erro}` : `ok, ${r.segundos} s, US$ ${(r.uso?.custoUsd ?? 0).toFixed(2)}`);
  if (fatal) process.exit(1);
}
const prontos = editais.flatMap((e) => { const r = ler(e); return r ? [{ e, r }] : []; });
if (!prontos.length) parar("Nenhum edital foi analisado.");
const saida = path.join(PASTA, `ficha-${modelo}.html`); writeFileSync(saida, ficha(modelo, prontos, editais.length));
console.log(`\n${prontos.length} de ${editais.length} editais. Gasto total estimado: US$ ${gasto.toFixed(2)}.\nAbra no navegador: ${saida}`);
