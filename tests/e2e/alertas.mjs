// Alertas de ponta a ponta com caixa de correio e API da Meta LOCAIS. Nada sai para a internet.
// Worker: SMTP_URL=smtp://127.0.0.1:2525 EMAIL_DE="Licita <alertas@licita.test>" WHATSAPP_TOKEN=x WHATSAPP_NUMERO_ID=1 WHATSAPP_API_URL=http://127.0.0.1:2526
// Web: WHATSAPP_APP_SECRET=segredo-e2e WHATSAPP_VERIFY_TOKEN=verifica-e2e RESEND_WEBHOOK_SECRET=whsec_c2VncmVkby1lMmU=
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import http from "node:http";
import { createRequire } from "node:module";
import { SMTPServer } from "smtp-server";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.APP_ORIGIN ?? "http://localhost:3000", dir = process.env.SCREENSHOTS, emails = [], zaps = [], ok = (t) => console.log("ok  ", t);
const decodificar = (t) => Buffer.from(t.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString();
const smtp = new SMTPServer({ authOptional: true, disabledCommands: ["STARTTLS"], onData: (s, x, cb) => { let t = ""; s.on("data", (d) => (t += d)); s.on("end", () => { emails.push({ para: x.envelope.rcptTo[0].address, bruto: t, texto: decodificar(t) }); cb(); }); } }).listen(2525, "127.0.0.1");
const meta = http.createServer((q, r) => { let t = ""; q.on("data", (d) => (t += d)); q.on("end", () => { zaps.push(JSON.parse(t)); r.end(JSON.stringify({ messages: [{ id: `wamid.e2e.${Date.now()}` }] })); }); }).listen(2526, "127.0.0.1");
const esperar = async (f, oque, ms = 15000) => { for (const fim = Date.now() + ms; Date.now() < fim; await new Promise((r) => setTimeout(r, 100))) { const v = f(); if (v) return v; } throw new Error(`não chegou: ${oque}`); };
const email = `alertas-${Date.now()}@teste.invalid`, meus = (t) => emails.filter((e) => e.para === email && e.texto.includes(t));
const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: "pt-BR" }), p = await ctx.newPage(), erros = [];
p.on("pageerror", (e) => erros.push(e.message));
try {
  await p.goto(`${base}/cadastro`); await p.fill("#nome", "Teste Alertas"); await p.fill("#empresa", "Empresa E2E Alertas"); await p.fill("#email", email); await p.fill("#senha", "senha-bem-longa-1"); await p.check("[name=termos]"); await p.click("button.botao"); await p.waitForURL("**/perfil");
  const link = (await esperar(() => meus("/confirmar-email#t=")[0], "confirmação")).texto.match(/http\S+\/confirmar-email#t=[\w-]+/)[0];
  await p.goto(link); await p.getByRole("button", { name: "Confirmar" }).click(); await p.getByRole("heading", { name: "E-mail confirmado" }).waitFor(); ok("cadastro envia link e o e-mail é confirmado");
  await p.goto(`${base}/alertas/preferencias`); await p.getByText("Confirmado", { exact: true }).waitFor();
  await p.selectOption("#horaInicio", "20"); await p.click("button:text('Salvar preferências')"); await p.getByText("O fim deve ser depois do início").waitFor(); await p.selectOption("#horaInicio", "7");
  await p.selectOption("#frequencia", "imediato"); await p.getByRole("button", { name: "SP", exact: true }).click(); await p.click("button:text('Salvar preferências')"); await p.getByText("Preferências salvas.").waitFor(); await p.reload(); assert.equal(await p.inputValue("#frequencia"), "imediato"); ok("preferências validam e ficam salvas");
  await p.fill("#telefone", "(11) 98765-4321"); await p.click("button:text('Receber código')"); await p.getByText("Marque a autorização").waitFor(); assert.equal(zaps.length, 0); await p.getByLabel(/Aceito receber/).check(); await p.click("button:text('Receber código')");
  const cod = (await esperar(() => zaps[0], "código")).template.components[0].parameters[0].text; await p.fill("#codigo", cod === "000000" ? "111111" : "000000"); await p.click("button:text('Confirmar')"); await p.getByText("Código incorreto.").waitFor(); await p.fill("#codigo", cod); await p.click("button:text('Confirmar')"); await p.getByText("Remover número").waitFor(); if (dir) await p.screenshot({ path: `${dir}/preferencias-contatos.png` }); ok("WhatsApp só ativa com autorização e código");
  const hook = `${base}/api/v1/webhooks/whatsapp`, corpo = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: "5511987654321", text: { body: "Sair." } }] } }] }] }), assinar = (s) => `sha256=${createHmac("sha256", s).update(corpo).digest("hex")}`;
  const chamar = (h) => ctx.request.post(hook, { data: corpo, headers: { "content-type": "application/json", ...h } }).then((r) => r.status());
  assert.equal(await chamar({}), 401); assert.equal(await chamar({ "x-hub-signature-256": assinar("outro") }), 401); await p.reload(); await p.getByText("Remover número").waitFor();
  assert.equal(await chamar({ "x-hub-signature-256": assinar("segredo-e2e") }), 200); await p.reload(); await p.locator("#telefone").waitFor();
  const v = (t) => ctx.request.get(`${hook}?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=42`); assert.equal((await v("errado")).status(), 403); assert.equal(await (await v("verifica-e2e")).text(), "42"); ok("webhook recusa assinatura falsa e SAIR desativa o número");
  await p.goto(`${base}/perfil`); await p.fill("#servicos", process.env.SERVICOS ?? "transporte de cargas"); await p.getByRole("button", { name: "SP", exact: true }).click(); await p.click("button:text('Salvar perfil')"); await p.getByText("estão sendo recalculadas").waitFor();
  if (process.env.AGUARDAR_ALERTA) { const m = await esperar(() => meus("/oportunidades/")[0], "alerta de licitação", Number(process.env.AGUARDAR_ALERTA) * 1000); ok(`alerta de licitação chegou: ${m.texto.match(/^Subject: (.*(?:\r?\n .*)*)/m)[1].slice(0, 120)}`); await p.goto(`${base}/alertas`); if (dir) await p.screenshot({ path: `${dir}/alertas-real.png` });
    const cancelar = m.bruto.match(/^List-Unsubscribe:\s*<([^>]+)>/m)[1]; assert.equal((await fetch(cancelar, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } })).status, 200); await p.goto(`${base}/alertas/preferencias`); assert.equal(await p.getByLabel("E-mail", { exact: true }).isChecked(), false); ok("cancelamento com um clique desliga o e-mail"); }
  const outra = await b.newContext(), q = await outra.newPage(), pedir = async (e) => { await q.goto(`${base}/recuperar-senha`); await q.fill("#email", e); await q.click("button.botao"); await q.getByText("Se houver uma conta").waitFor(); };
  await pedir(`ninguem-${Date.now()}@teste.invalid`); await pedir(email);
  const troca = (await esperar(() => meus("/redefinir-senha#t=")[0], "link de senha")).texto.match(/http\S+\/redefinir-senha#t=[\w-]+/)[0]; assert.equal(emails.filter((e) => e.para.startsWith("ninguem")).length, 0);
  await q.goto(troca); await q.fill("#senha", "curta"); await q.click("button.botao"); await q.getByText("Use ao menos 12").waitFor(); await q.fill("#senha", "nova-senha-longa-2"); await q.click("button.botao"); await q.getByText("Senha alterada").waitFor();
  await p.goto(`${base}/painel`); assert.match(p.url(), /entrar/); await q.goto(`${base}/entrar`); await q.goto(troca); await q.fill("#senha", "nova-senha-longa-3"); await q.click("button.botao"); await q.getByText("já foi usado").waitFor();
  await q.goto(`${base}/entrar`); await q.fill("#email", email); await q.fill("#senha", "nova-senha-longa-2"); await q.click("button.botao"); await q.waitForURL("**/painel"); ok("recuperação de senha: resposta igual para todos, uso único e sessões encerradas");
  const aviso = JSON.stringify({ type: "email.bounced", created_at: new Date().toISOString(), data: { to: [email], bounce: { type: "Permanent", subType: "General", message: "x" } } }), hora = String(Math.floor(Date.now() / 1000));
  const devolver = (s) => ctx.request.post(`${base}/api/v1/webhooks/resend`, { data: aviso, headers: { "content-type": "application/json", "svix-id": "msg_1", "svix-timestamp": hora, "svix-signature": `v1,${createHmac("sha256", s).update(`msg_1.${hora}.${aviso}`).digest("base64")}` } }).then((r) => r.status());
  await q.goto(`${base}/alertas/preferencias`); assert.equal(await devolver("outro"), 401); await q.reload(); await q.getByText("Confirmado", { exact: true }).waitFor();
  assert.equal(await devolver("segredo-e2e"), 200); await q.goto(`${base}/alertas`); await q.getByText("devolveu nossas mensagens").waitFor(); await q.getByRole("link", { name: "Resolver nas preferências" }).click(); await q.getByText("Devolvido", { exact: true }).waitFor(); if (dir) await q.screenshot({ path: `${dir}/email-devolvido.png` });
  const antes = meus("/confirmar-email#t=").length; await q.getByRole("button", { name: "Enviar link de confirmação" }).click(); await esperar(() => meus("/confirmar-email#t=").length > antes, "novo link");
  await q.goto(meus("/confirmar-email#t=").at(-1).texto.match(/http\S+\/confirmar-email#t=[\w-]+/)[0]); await q.getByRole("button", { name: "Confirmar" }).click(); await q.getByRole("heading", { name: "E-mail confirmado" }).waitFor(); await q.goto(`${base}/alertas`); assert.equal(await q.getByText("devolveu nossas mensagens").count(), 0); ok("devolução assinada para os alertas, avisa a pessoa e nova confirmação resolve");
  assert.deepEqual(erros, []);
} finally { await b.close(); smtp.close(); meta.close(); }
