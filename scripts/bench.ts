// Mede busca, painel e recálculo com volume nacional, no banco de TESTE. Uso: npx tsx scripts/bench.ts
import setup, { URLS } from "../tests/setup";
import { filtrosSchema, perfilSchema } from "@licita/core";
import { buscarOportunidades, cadastrar, comTenant, criarPool, painel, recalcular } from "@licita/db";
import pg from "pg";
await setup();
const owner = new pg.Client({ connectionString: URLS.owner }), app = criarPool(URLS.app), worker = criarPool(URLS.worker);
await owner.connect();
const N = 100_000;
await owner.query(`insert into opportunities (canonical_key, primary_source, orgao_nome, uf, municipio, modalidade_id, modalidade, objeto, valor_estimado, publicado_em, encerramento_propostas)
  select 'B-'||i, 'PNCP', 'Órgão '||(i%3000), (array['SP','RJ','MG','BA','PR','RS','PE','CE'])[1+i%8], 'Município '||(i%800), 6, 'Pregão - Eletrônico',
  (array['Transporte rodoviário de cargas','Aquisição de merenda','Serviços de armazenagem','Manutenção predial','Compra de medicamentos'])[1+i%5]||' lote '||i, 1000+i, now()-(i%90)*interval '1 day', now()+((i%60)-15)*interval '1 day' from generate_series(1,$1::int) i`, [N]);
const c = (await cadastrar(app, { email: "bench@teste.invalid", nome: "B", senha: "senha-de-teste-1", empresa: "B" }))!;
await owner.query("update company_profiles set dados=$1", [perfilSchema.parse({ servicos: ["transporte de cargas", "armazenagem"], estados: ["SP"] })]);
const medir = async (nome: string, fn: () => Promise<unknown>, n = 5) => { const t: number[] = []; for (let i = 0; i < n; i++) { const a = performance.now(); await fn(); t.push(performance.now() - a); } console.log(nome.padEnd(34), `mediana ${t.sort((x, y) => x - y)[n >> 1]!.toFixed(0)} ms`); };
await medir("recalcular 1 empresa (abertas)", () => recalcular(worker), 1);
await owner.query("analyze");
const b = (f: object) => () => comTenant(app, c.tenantId, (db) => buscarOportunidades(db, filtrosSchema.parse(f), true));
await medir("lista padrão (por score)", b({}));
await medir("busca textual + UF", b({ q: "armazenagem", uf: "SP" }));
await medir("filtro por órgão", b({ orgao: "Órgão 25" }));
await medir("painel completo", () => comTenant(app, c.tenantId, (db) => painel(db, true)));
await Promise.all([owner.end(), app.end(), worker.end()]);
