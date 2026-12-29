// Exportação e exclusão de conta no navegador. Cria contas de teste e as exclui.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.APP_ORIGIN ?? "http://localhost:3000", dir = process.env.SCREENSHOTS, erros = [], ok = (t) => console.log("ok  ", t), n = Date.now(), senha = "senha-bem-longa-1", email = `lgpd-${n}@teste.invalid`, empresa = `Empresa LGPD ${n}`;
const b = await chromium.launch(), abrir = async (o = {}) => { const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: "pt-BR", acceptDownloads: true, ...o })).newPage(); p.on("pageerror", (e) => erros.push(e.message)); return p; };
const cadastrar = async (p) => { await p.goto(`${base}/cadastro`); await p.fill("#nome", "Lia Teste"); await p.fill("#empresa", empresa); await p.fill("#email", email); await p.fill("#senha", senha); await p.check("[name=termos]"); await p.click("button.botao"); await p.waitForURL("**/perfil"); };
try {
  const p = await abrir(); await p.goto(`${base}/privacidade`); await p.getByRole("heading", { name: "Política de privacidade" }).waitFor(); if (dir) await p.screenshot({ path: `${dir}/privacidade.png`, fullPage: true }); ok("política pública, sem entrar");
  assert.equal((await p.context().request.get(`${base}/api/v1/conta/dados?tipo=pessoa`)).status(), 401); ok("exportação exige sessão");
  await cadastrar(p); await p.goto(`${base}/conta`); if (dir) await p.screenshot({ path: `${dir}/conta.png`, fullPage: true });
  for (const [botao, contem] of [["Baixar meus dados", email], ["Baixar dados da empresa", empresa]]) { const [d] = await Promise.all([p.waitForEvent("download"), p.click(`text=${botao}`)]), t = readFileSync(await d.path(), "utf8"); JSON.parse(t); assert.ok(t.includes(contem)); assert.doesNotMatch(t, /scrypt|token/); } ok("baixa os dados, sem segredos");
  const f = p.locator("section[aria-label=Exclusão] > div").nth(1); await f.locator("summary").click(); await f.locator("#empresa-confirmacao").fill("outra"); await f.locator("#empresa-senha").fill(senha); await f.getByRole("button").click(); await f.getByText("exatamente como aparece").waitFor();
  await f.locator("#empresa-confirmacao").fill(empresa); await f.locator("#empresa-senha").fill("errada"); await f.getByRole("button").click(); await f.getByText("Senha incorreta").waitFor(); ok("exclusão exige o nome da empresa e a senha");
  await f.locator("#empresa-senha").fill(senha); await f.getByRole("button").click(); await p.waitForURL("**/entrar"); await p.goto(`${base}/painel`); assert.match(p.url(), /entrar/); ok("empresa excluída e sessão encerrada");
  await cadastrar(p); await p.goto(`${base}/conta`); const g = p.locator("section[aria-label=Exclusão] > div").first(); await g.locator("summary").click(); await g.locator("#pessoa-senha").fill(senha); await g.getByRole("button").click(); await p.waitForURL("**/entrar"); ok("mesmo e-mail pôde voltar; conta excluída");
  await p.fill("#email", email); await p.fill("#senha", senha); await p.click("button.botao"); await p.getByText("E-mail ou senha incorretos").waitFor(); ok("conta excluída não entra");
  const d = await abrir({ viewport: { width: 390, height: 844 } }); await d.goto(`${base}/entrar`); await d.fill("#email", process.env.DEMO_EMAIL ?? "demo@cadencia.example"); await d.fill("#senha", process.env.DEMO_SENHA); await d.click("button.botao"); await d.waitForURL("**/painel");
  assert.equal((await d.context().request.delete(`${base}/api/v1/conta`, { data: { tipo: "pessoa", senha: process.env.DEMO_SENHA }, headers: { origin: base } })).status(), 403);
  for (const u of ["conta", "privacidade"]) { await d.goto(`${base}/${u}`); assert.ok(await d.evaluate(() => document.documentElement.scrollWidth <= innerWidth), u); } ok("demonstração protegida; telas cabem no celular");
  assert.deepEqual(erros, []); ok("sem erros no navegador");
} finally { await b.close(); }
