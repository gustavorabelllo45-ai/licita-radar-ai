// Inteligência comercial no navegador, com a conta de demonstração (dados FICTÍCIOS) e uma conta nova sem Premium. Requer DEMO_SENHA.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.APP_ORIGIN ?? "http://localhost:3000", erros = [], ok = (t) => console.log("ok  ", t), b = await chromium.launch();
const abrir = async (o = {}) => { const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: "pt-BR", ...o })).newPage(); p.on("pageerror", (e) => erros.push(e.message)); return p; };
try {
  const p = await abrir(); await p.goto(`${base}/entrar`); await p.fill("#email", process.env.DEMO_EMAIL ?? "demo@cadencia.example"); await p.fill("#senha", process.env.DEMO_SENHA); await p.click("button.botao"); await p.waitForURL("**/painel");
  await p.click("nav >> text=Inteligência comercial"); await p.getByRole("heading", { name: "Quem mais vence" }).waitFor(); await p.getByText("Baseado no seu perfil").waitFor(); ok("análise abre com os termos do perfil");
  const total = async () => Number((await p.locator("dl dd").first().innerText()).replace(/\D/g, "")), antes = await total();
  await p.getByRole("link", { name: "Remover Distribuição" }).click(); await p.waitForURL(/q=/); await p.waitForFunction((n) => Number(document.querySelector("dl dd").textContent.replace(/\D/g, "")) < n, antes); ok("remover um termo refina o resultado");
  await p.goto(`${base}/inteligencia?q=armazenagem&uf=SP`); const forn = p.locator("section", { hasText: "Quem mais vence" }).locator("ol a").first(), nome = await forn.innerText(); await forn.click(); await p.getByRole("link", { name: `Remover fornecedor ${nome}` }).waitFor(); assert.match(p.url(), /q=armazenagem.*uf=SP|uf=SP.*q=armazenagem/); ok("ranking aprofunda no fornecedor e mantém os filtros");
  const [d] = await Promise.all([p.waitForEvent("download"), p.click("text=Baixar planilha")]), csv = (await import("node:fs")).readFileSync(await d.path(), "utf8"); assert.match(csv, /DADOS FICTÍCIOS/); assert.ok(csv.trim().split("\n").length > 1); ok("planilha identifica os dados fictícios");
  await p.goto(`${base}/inteligencia/precos?q=armazenagem`); await p.getByText("não são o preço de mercado de hoje").waitFor(); await p.getByText("PALETE/MES").first().waitFor(); await p.getByText("Mediana").first().waitFor(); ok("preços por unidade, com ressalva");
  await p.goto(`${base}/oportunidades?q=armazenagem`); await p.locator("section[aria-label=Resultados] li a").first().click(); await p.getByText(/contratos com .* no objeto/).waitFor(); await p.getByText("Esta licitação:").waitFor(); ok("licitação comparada com contratos anteriores");
  const cel = await abrir({ viewport: { width: 390, height: 844 }, storageState: await p.context().storageState() }); for (const u of ["inteligencia", "inteligencia/precos?q=armazenagem"]) { await cel.goto(`${base}/${u}`); assert.ok(await cel.evaluate(() => document.documentElement.scrollWidth <= innerWidth), u); } ok("celular sem rolagem lateral");
  const n = await abrir(); await n.goto(`${base}/cadastro`); await n.fill("#nome", "Teste"); await n.fill("#empresa", "Empresa Pro E2E"); await n.fill("#email", `intel-${Date.now()}@teste.invalid`); await n.fill("#senha", "senha-bem-longa-1"); await n.check("[name=termos]"); await n.click("button.botao"); await n.waitForURL(/perfil|painel/);
  await n.goto(`${base}/inteligencia`); await n.getByText("Faz parte do plano Premium.").waitFor(); for (const u of ["", "/contratos", "/precos?q=x1"]) assert.equal((await n.context().request.get(`${base}/api/v1/inteligencia${u}`)).status(), 403); ok("plano Pro não acessa tela nem API");
  assert.deepEqual(erros, []); ok("sem erros no navegador");
} finally { await b.close(); }
