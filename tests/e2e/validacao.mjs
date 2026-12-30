// Ferramenta de validação com IA SIMULADA: prova o encaixe, o teto de gasto e a ficha, não a qualidade da IA. Não precisa de nada no ar.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
const { chromium } = createRequire(import.meta.url)("playwright"), ok = (t) => console.log("ok  ", t), dir = mkdtempSync(path.join(tmpdir(), "validacao-"));
const mau = `<img src=x onerror="window.invadido=1"></script><script>window.invadido=1</script>`, T = { valor: "O valor total estimado da contratação é de R$ 100.000,00 para doze meses", hab: `Prova de regularidade com o FGTS ${mau} exigida na habilitação` };
const nada = { identificado: false, texto: "", citacoes: [] }, resposta = { resumo: "Transporte de cargas.", habilitacao: [{ categoria: "fiscal", texto: `Regularidade com o FGTS ${mau}`, citacoes: [{ ref: "P2", trecho: T.hab }] }], documentos: [], exigencias_tecnicas: [], penalidades: [], riscos: [],
  fatos: { ...Object.fromEntries(["objeto", "orgao", "abertura", "prazo_propostas", "criterio_julgamento", "modalidade", "garantias", "pagamento", "local_execucao", "prazo_contratual"].map((k) => [k, nada])), valor_estimado: { identificado: true, texto: "R$ 100.000,00", citacoes: [{ ref: "P1", trecho: T.valor }] } } };
let chamadas = 0, status = 200;
const srv = createServer((q, r) => { q.resume(); q.on("end", () => { chamadas++; if (status !== 200) return r.writeHead(status, { "content-type": "application/json" }).end('{"type":"error","error":{"type":"x","message":"x"}}'); r.writeHead(200, { "content-type": "text/event-stream" });
  for (const e of [{ type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100_000, output_tokens: 0 } } }, { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: JSON.stringify(resposta) } }, { type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5000 } }, { type: "message_stop" }]) r.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`); r.end(); }); });
await new Promise((f) => srv.listen(0, "127.0.0.1", f));
const pag = (numero, texto) => ({ documento: "Edital", arquivo: "Edital", unidade: "página", numero, texto, ocr: false });
writeFileSync(path.join(dir, "amostra.json.gz"), gzipSync(JSON.stringify([1, 2, 3].map((n) => ({ id: `ed-${n}`, orgao: `Órgão fictício ${n} ${mau}`, local: "Teste/SP", modalidade: "Pregão", objeto: "Objeto fictício", link: n === 1 ? "javascript:alert(1)" : "https://exemplo.invalid/", paginas: [pag(1, T.valor), pag(2, T.hab)] })))));
const rodar = (args = [], env = {}) => new Promise((f) => execFile("npx", ["tsx", "scripts/validacao/ia.ts", ...args], { env: { ...process.env, VALIDACAO_DIR: dir, IA_API_KEY: "chave-de-teste", IA_MODELO: "claude-opus-5-6", IA_MAX_CARACTERES: "", IA_BASE_URL: `http://127.0.0.1:${srv.address().port}`, NO_PROXY: "127.0.0.1", ...env } }, (e, so, se) => f({ cod: e?.code ?? 0, t: so + se })));
const b = await chromium.launch();
try {
  let r = await rodar([], { IA_API_KEY: "" }); assert.equal(r.cod, 1); assert.match(r.t, /IA_API_KEY/); r = await rodar(["--modelo", "modelo-x"]); assert.equal(r.cod, 1); assert.match(r.t, /preço/); assert.equal(chamadas, 0); ok("sem chave ou com modelo sem preço, não chama a IA");
  r = await rodar(["--teto", "1"]); assert.equal(chamadas, 0); assert.match(r.t, /acima do teto/); r = await rodar(["--teto", "2"]); assert.equal(chamadas, 1, r.t); ok("para antes de poder passar do teto de gasto");
  status = 401; r = await rodar(["--teto", "15"]); assert.equal(r.cod, 1); assert.match(r.t, /Chave da API de IA recusada/); assert.equal(chamadas, 2); status = 200; ok("chave recusada para na primeira tentativa");
  r = await rodar(); assert.equal(r.cod, 0, r.t); assert.equal(chamadas, 4); assert.match(r.t, /3 de 3 editais.*US\$ 1\.50/); await rodar(); assert.equal(chamadas, 4); ok("retoma de onde parou sem pagar duas vezes");
  const p = await b.newPage({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true }), erros = []; p.on("pageerror", (e) => erros.push(e.message)); const kpi = (n) => p.locator("#kpis div", { hasText: n }).locator("b").textContent(), url = `file://${dir}/ficha-claude-opus-5-6.html`;
  await p.goto(url); assert.equal(await p.locator(".item").count(), 12); assert.equal(await p.evaluate(() => window.invadido), undefined); assert.equal(await p.locator("img").count(), 0); assert.equal(await p.getByText("Abrir edital original").count(), 0); ok("texto hostil do edital aparece como texto e não executa");
  for (let e = 0; e < 3; e++) { await p.locator("nav button").nth(e).click(); for (const v of await p.locator("[data-v=certo]").all()) await v.click(); } assert.equal(await kpi("Situação"), "Aprovada"); assert.equal(await kpi("Conferidos"), "36 de 36"); assert.equal(await kpi("Custo médio"), "US$ 0,50");
  await p.reload(); assert.equal(await kpi("Conferidos"), "36 de 36"); if (process.env.SCREENSHOTS) await p.screenshot({ path: `${process.env.SCREENSHOTS}/ficha.png` }); ok("conferência completa aprova, e as marcações ficam salvas");
  await p.locator(".item", { hasText: "Valor estimado" }).locator("[data-v=errado]").click(); assert.equal(await kpi("Situação"), "Reprovada"); assert.equal(await kpi("Erros críticos"), "1"); await p.fill("#omi", "garantia de 5%\nvistoria"); assert.equal(await kpi("Omissões"), "2");
  const [d] = await Promise.all([p.waitForEvent("download"), p.click("#baixar")]), j = JSON.parse(readFileSync(await d.path(), "utf8")); assert.equal(j.situacao, "Reprovada"); assert.equal(j.editais[0].problemas[0].rotulo, "Valor estimado"); ok("um erro crítico reprova e o resultado pode ser baixado");
  await p.setViewportSize({ width: 390, height: 844 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(erros, []); ok("cabe no celular e não tem erro no navegador");
} finally { await b.close(); srv.close(); rmSync(dir, { recursive: true, force: true }); }
