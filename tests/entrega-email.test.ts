import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import pino from "pino";
import { SMTPServer } from "smtp-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { preferenciasSchema } from "@licita/core";
import * as db from "@licita/db";
import { Email } from "@licita/notify";
import { normalizarPncp } from "@licita/sources";
import { assinaturaValida, lerEvento } from "../apps/web/src/lib/resend";
import { enviarMensagem, varrerAlertas, type ContextoAlertas } from "../apps/worker/src/alertas";
import { conferirOrigem } from "../packages/db/src/migrate";
import { dono, limparBanco, pncp, poolApp, poolWorker } from "./fixtures";

// DADOS FICTÍCIOS. Nada sai para a internet.
describe("webhook do Resend", () => {
  // vetor público da especificação Svix/Standard Webhooks
  const segredo = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", corpo = '{"test": 2432232314}', hora = 1614265330;
  const h = (x: Record<string, string> = {}) => new Headers({ "svix-id": "msg_p5jXN8AQM9LWM0D4loKWxJek", "svix-timestamp": String(hora), "svix-signature": "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=", ...x });
  it("aceita a assinatura certa e recusa corpo, segredo ou horário diferentes", () => {
    const ok = (c = corpo, s = segredo, x = h(), t = hora) => assinaturaValida(s, x, c, t * 1000);
    expect(ok()).toBe(true); expect(ok(corpo, segredo, h({ "svix-signature": `v1,errada ${h().get("svix-signature")}` }))).toBe(true);
    expect(ok(corpo + " ")).toBe(false); expect(ok(corpo, "whsec_AAAA")).toBe(false); expect(ok(corpo, "whsec_")).toBe(false);
    expect(ok(corpo, segredo, h(), hora + 301)).toBe(false); expect(ok(corpo, segredo, new Headers())).toBe(false);
  });
  it("classifica cada tipo de aviso", () => {
    const e = (type: string, d: object = {}) => lerEvento({ type, created_at: "2026-12-29T12:00:00Z", data: { to: ["a@b.c"], ...d } }, "m1")[0]?.tipo ?? null, b = (type: string, subType = "General") => e("email.bounced", { bounce: { type, subType, message: "x" } });
    expect([b("Permanent"), e("email.suppressed"), b("Transient"), b("Temporary", "MailboxFull"), b("Undetermined"), b("Transient", "MessageTooLarge"), e("email.complained"), e("email.delivery_delayed"), e("email.failed"), e("email.delivered")])
      .toEqual(["hard", "hard", "soft", "soft", "soft", "erro", "spam", "atraso", "erro", null]);
    expect(lerEvento({ type: "email.bounced", created_at: "2026-12-29T12:00:00Z", data: { to: ["a@b.c", 1, "x"], bounce: { type: "Permanent", subType: "General", message: "não existe" } } }, "m1")).toMatchObject([{ email: "a@b.c", motivo: "General: não existe", evento: "m1" }]);
    expect(lerEvento(null as never, "m")).toEqual([]); expect(lerEvento({ type: "email.suppressed", created_at: "x", data: { to: ["a@b.c"] } }, "m")).toEqual([]);
  });
});

describe("domínio", () => {
  it("recusa DOMINIO mal preenchido antes de publicar", () => {
    for (const d of ["licitaradar.com.br", "teste.licitaradar.com.br"]) expect(() => conferirOrigem(`https://${d}`), d).not.toThrow();
    for (const d of ["", "www.licitaradar.com.br", "https://licitaradar.com.br", "licitaradar.com.br/", "Licitaradar.com.br", "licitaradar", "a b.com"]) expect(() => conferirOrigem(`https://${d}`), d).toThrow(/DOMINIO/);
  });
});

describe("bloqueio e histórico", () => {
  const owner = dono(), app = poolApp(), worker = poolWorker(), hash = (s: string) => createHash("sha256").update(s).digest(), meioDia = new Date("2026-12-29T12:30:00-03:00"), dia = 864e5;
  const emails: string[] = []; let smtp: SMTPServer, ctx: ContextoAlertas, a: { tenantId: string; userId: string }, b: typeof a, recusa: { code: number; msg: string } | null = null, seq = 0;
  const eu = <T>(x: typeof a, fn: Parameters<typeof db.comTenant<T>>[2]) => db.comTenant(app, x.tenantId, fn, x.userId);
  const avisar = (tipo: db.TipoFalhaEmail, o: Partial<db.EventoEmail> = {}) => db.registrarEventoEmail(app, { evento: `m${++seq}`, email: "A@teste.invalid", tipo, motivo: "motivo", em: new Date(), mensagem: null, ...o });
  const devolvido = (x = a) => eu(x, db.meuEmailDevolvido), bloqueado = (e = "a@teste.invalid", pedido = true) => db.emailBloqueado(worker, e, pedido);
  const eventos = async () => (await owner.query("select tipo from email_events order by id")).rows.map((r) => r.tipo), consentimentos = async () => (await owner.query("select acao, origem from consents where canal='email' order by id")).rows;
  const coletar = async (n: number) => { const r = await db.ingerir(worker, normalizarPncp(pncp(n), "/x")); await db.recalcular(worker, { ids: [r.id] }); };
  const reconfirmar = async () => { await app.query("select * from app.auth_token_criar('a@teste.invalid','email',$1,60)", [hash("t")]); expect((await app.query("select app.auth_confirmar_email($1) r", [hash("t")])).rows[0].r).toBe(true); };
  beforeAll(async () => {
    smtp = new SMTPServer({ authOptional: true, disabledCommands: ["STARTTLS"], onRcptTo: (_x, _s, cb) => recusa ? cb(Object.assign(new Error(recusa.msg), { responseCode: recusa.code })) : cb(), onData: (s, x, cb) => { s.resume(); s.on("end", () => { emails.push((x.envelope.rcptTo[0]!).address); cb(); }); } });
    await new Promise<void>((ok) => smtp.listen(0, "127.0.0.1", ok));
    ctx = { pool: worker, log: pino({ level: "silent" }), origem: "https://licita.test", whatsappMaxDia: 2, whatsapp: null, email: new Email({ url: `smtp://127.0.0.1:${(smtp.server.address() as AddressInfo).port}`, de: "L <a@licita.test>" }) };
  });
  afterAll(async () => { await new Promise<void>((ok) => smtp.close(() => ok())); await Promise.all([owner.end(), app.end(), worker.end()]); });
  beforeEach(async () => {
    await limparBanco(owner); await owner.query("truncate email_events, email_blocks"); emails.length = 0; recusa = null;
    a = (await db.cadastrar(app, { email: "a@teste.invalid", nome: "Ana", senha: "senha-de-teste-1", empresa: "A" }))!; b = (await db.cadastrar(app, { email: "b@teste.invalid", nome: "Bia", senha: "senha-de-teste-2", empresa: "B" }))!;
    await owner.query("update users set email_verificado_em = now() - interval '30 days'"); await owner.query("update notification_preferences set alertas_desde = now() - interval '30 days', atualizado_em = now() - interval '30 days'");
    for (const x of [a, b]) await owner.query(`update company_profiles set dados = '{"servicos":["transporte rodoviário de cargas"],"estados":["SP"]}' where tenant_id=$1`, [x.tenantId]);
    await owner.query("update notification_preferences set dados='{\"frequencia\":\"imediato\"}'");
  });

  it("hard bounce bloqueia na hora, só aquele endereço, até nova confirmação", async () => {
    await coletar(1); await varrerAlertas(ctx, meioDia); expect(emails.sort()).toEqual(["a@teste.invalid", "b@teste.invalid"]);
    const mensagem = (await owner.query("select provider_id from deliveries where user_id=$1", [a.userId])).rows[0].provider_id;
    expect(await avisar("hard", { evento: "x", mensagem })).toBe("bloqueado"); expect(await avisar("hard", { evento: "x", mensagem })).toBe("repetido");
    expect((await owner.query("select status from deliveries where user_id=$1", [a.userId])).rows[0].status).toBe("falha");
    expect([await devolvido(), await devolvido(b), await bloqueado(), await bloqueado("b@teste.invalid")]).toEqual([true, false, true, false]);
    emails.length = 0; await coletar(2); await varrerAlertas(ctx, meioDia); expect(emails).toEqual(["b@teste.invalid"]);
    const senha = { tipo: "senha", para: "a@teste.invalid", nome: "Ana", token: "t" } as const;
    emails.length = 0; expect(await enviarMensagem(ctx, senha)).toBe("bloqueada"); expect(emails).toEqual([]);
    expect(await enviarMensagem(ctx, { ...senha, tipo: "email" })).toBe("enviada"); await reconfirmar();
    expect([await devolvido(), await bloqueado()]).toEqual([false, false]); expect(await eventos()).toEqual(["hard"]);
    emails.length = 0; await coletar(3); await varrerAlertas(ctx, meioDia); expect(emails).toContain("a@teste.invalid");
  });
  it("aviso anterior à confirmação só entra no histórico; data futura não vale", async () => {
    await owner.query("update users set email_verificado_em=null"); await reconfirmar();
    expect(await avisar("hard", { em: new Date(Date.now() - dia) })).toBe("registrado"); expect(await bloqueado()).toBe(false);
    await avisar("hard", { em: new Date(Date.now() + 30 * dia) }); expect(await bloqueado()).toBe(true);
    await reconfirmar(); expect(await devolvido()).toBe(false);
  });
  it("soft bounce só bloqueia ao falhar em 5 dias diferentes", async () => {
    for (let i = 0; i < 8; i++) expect(await avisar("soft", { em: new Date(Date.now() - i * 1000) })).toBe("registrado");
    for (const d of [1, 2, 3]) expect(await avisar("soft", { em: new Date(Date.now() - d * dia) })).toBe("registrado");
    expect(await avisar("soft", { em: new Date(Date.now() - 20 * dia) })).toBe("registrado"); expect(await bloqueado()).toBe(false);
    expect(await avisar("soft", { em: new Date(Date.now() - 5 * dia) })).toBe("bloqueado"); expect([await bloqueado(), await devolvido()]).toEqual([true, true]);
  });
  it("atraso e erro nosso nunca bloqueiam", async () => { for (let d = 0; d < 9; d++) for (const t of ["atraso", "erro"] as const) expect(await avisar(t, { em: new Date(Date.now() - d * dia) })).toBe("registrado"); expect(await bloqueado()).toBe(false); });
  it("spam desliga alertas e convites, mantém a senha pedida pela pessoa, e só ela religa", async () => {
    await avisar("spam"); await avisar("spam");
    expect((await eu(a, db.lerPreferencias)).prefs.email).toBe(false); expect((await eu(b, db.lerPreferencias)).prefs.email).toBe(true); expect(await consentimentos()).toEqual([{ acao: "revogado", origem: "denúncia de spam" }]);
    expect([await bloqueado(undefined, true), await bloqueado(undefined, false), await devolvido()]).toEqual([false, true, false]);
    expect(await enviarMensagem(ctx, { tipo: "convite", para: "a@teste.invalid", empresa: "B", quem: "Bia", token: "t" })).toBe("bloqueada");
    await eu(a, (c) => db.salvarPreferencias(c, preferenciasSchema.parse({ email: true }))); expect(await bloqueado(undefined, false)).toBe(false); expect((await consentimentos()).at(-1)).toEqual({ acao: "concedido", origem: "tela" });
  });
  it("convidado sem conta também é bloqueado", async () => { expect(await avisar("hard", { email: "novo@teste.invalid" })).toBe("bloqueado"); expect(await bloqueado("Novo@teste.invalid", false)).toBe(true); });
  it("todo descadastro fica registrado uma vez, pela tela ou pelo link", async () => {
    const salvar = (email: boolean) => eu(a, (c) => db.salvarPreferencias(c, preferenciasSchema.parse({ email })));
    await salvar(false); await salvar(false); await salvar(true);
    const t = (await owner.query("select token_cancelamento t from notification_preferences where user_id=$1", [a.userId])).rows[0].t;
    await db.cancelarEmail(app, t); await db.cancelarEmail(app, t);
    expect(await consentimentos()).toEqual([{ acao: "revogado", origem: "tela" }, { acao: "concedido", origem: "tela" }, { acao: "revogado", origem: "link do e-mail" }]);
  });
  it("recusa no envio entra no histórico; só caixa inexistente bloqueia", async () => {
    const m = { tipo: "email", para: "a@teste.invalid", nome: "Ana", token: "t" } as const;
    recusa = { code: 550, msg: "5.7.1 domain not verified" }; expect(await enviarMensagem(ctx, m)).toBe("falha"); expect(await bloqueado()).toBe(false);
    recusa = { code: 451, msg: "4.3.0 tente depois" }; await expect(enviarMensagem(ctx, m)).rejects.toThrow(); expect(await eventos()).toEqual(["erro"]);
    await expect(enviarMensagem(ctx, m, true)).rejects.toThrow(); expect(await eventos()).toEqual(["erro", "erro"]);
    recusa = { code: 550, msg: "5.1.1 user unknown" }; await coletar(1); await varrerAlertas(ctx, meioDia); expect(await bloqueado()).toBe(true);
    expect((await eu(a, db.minhasFalhasEmail)).map((f) => f.tipo)).toEqual(["hard", "erro", "erro"]);
  });
  it("histórico é da pessoa e da administração; desbloqueio fica registrado", async () => {
    await avisar("hard"); await avisar("spam", { email: "b@teste.invalid" });
    expect((await eu(b, db.minhasFalhasEmail)).map((f) => f.tipo)).toEqual(["spam"]);
    await expect(eu(a, db.adminEmail)).rejects.toThrow(/acesso negado/); await expect(eu(a, (c) => db.adminDesbloquear(c, "a@teste.invalid"))).rejects.toThrow(/acesso negado/);
    await owner.query("update users set admin_plataforma=true where id=$1", [b.userId]);
    expect(await eu(b, db.adminEmail)).toMatchObject({ totais: { hard: 1, spam: 1 }, descadastros: 1, total_bloqueados: 2 });
    expect(await eu(b, (c) => db.adminDesbloquear(c, "A@teste.invalid"))).toBe(true); expect(await eu(b, (c) => db.adminDesbloquear(c, "b@teste.invalid"))).toBe(false); expect((await eventos()).at(-1)).toBe("desbloqueio");
    expect(await devolvido()).toBe(true); // desbloquear não confirma por ela
  });
  it("exportação inclui as falhas; excluir a pessoa apaga tudo; o antigo vence", async () => {
    await avisar("hard"); await avisar("spam", { email: "b@teste.invalid" }); expect(await eu(a, db.exportarPessoa)).toMatchObject({ falhas_de_email: [{ tipo: "hard" }], bloqueio_de_email: { motivo: "hard" } });
    expect(await eu(a, db.excluirPessoa)).toBe("ok"); expect((await owner.query("select (select count(*) from email_events where email like 'a@%') + (select count(*) from email_blocks where email like 'a@%') n")).rows[0].n).toBe(0);
    await owner.query("update email_events set criado_em = now() - interval '181 days'"); await db.limparVencidos(worker); expect(await eventos()).toEqual([]);
  });
  it("cada papel só faz a sua parte", async () => {
    await expect(worker.query("select app.email_evento('x','a@b.c','hard',null,now(),null)")).rejects.toThrow(/permission denied/); await expect(app.query("select app.email_falha_envio('a@b.c',true,'')")).rejects.toThrow(/permission denied/);
    for (const p of [app, worker]) for (const t of ["email_events", "email_blocks"]) await expect(p.query(`select * from ${t}`)).rejects.toThrow(/permission denied/);
    await expect(eu(a, (c) => c.query("update notification_preferences set dados='{}'"))).rejects.toThrow(/permission denied/);
  });
});
