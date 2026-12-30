// Monta a amostra de editais REAIS já lidos pelo worker. Precisa do banco. Uso: npm run validar:preparar -- <início do id> ...
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { criarPool } from "@licita/db";
import { texto } from "../../apps/worker/src/documentos";
import { AMOSTRA, PASTA, type Edital } from "./comum";

const ids = process.argv.slice(2);
if (!ids.length || ids.some((i) => !/^[0-9a-f-]{8,36}$/.test(i))) throw new Error("Informe os ids das licitações (ao menos os 8 primeiros caracteres).");
const pool = criarPool(process.env.DATABASE_WORKER_URL!), editais: Edital[] = [];
for (const i of ids) {
  const r = (await pool.query("select id, numero_controle_pncp, orgao_nome, municipio, uf, modalidade, objeto, link_oficial from opportunities where id::text like $1 and not is_demo", [`${i}%`])).rows;
  if (r.length !== 1) throw new Error(`${i}: ${r.length} licitações reais encontradas`);
  const o = r[0], paginas = (await texto({ pool }, o.id)).map(({ documento, arquivo, unidade, numero, texto: t, ocr }) => ({ documento, arquivo, unidade, numero, texto: t, ocr }));
  if (!paginas.length) throw new Error(`${i}: sem documento lido`);
  editais.push({ id: o.numero_controle_pncp.replace(/\W/g, "-"), orgao: o.orgao_nome, local: `${o.municipio}/${o.uf}`, modalidade: o.modalidade, objeto: o.objeto, link: o.link_oficial, paginas });
}
mkdirSync(PASTA, { recursive: true }); writeFileSync(AMOSTRA, gzipSync(JSON.stringify(editais)));
console.log(`${editais.length} editais, ${editais.reduce((s, e) => s + e.paginas.length, 0)} páginas em ${AMOSTRA}`);
await pool.end();
