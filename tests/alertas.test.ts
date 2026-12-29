import { createHash } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import pino from "pino";
import { SMTPServer } from "smtp-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { celular, decidirEnvio, descreverMudanca, perfilSchema, preferenciasSchema, type Preferencias } from "@licita/core";
import * as db from "@licita/db";
import { Email, emailAlertas, EnvioErro, parametro, WhatsApp } from "@licita/notify";
import { normalizarPncp } from "@licita/sources";
import { assinaturaValida, lerEvento } from "../apps/web/src/lib/resend";
import { avisarFontesParadas, enviarMensagem, varrerAlertas, type ContextoAlertas } from "../apps/worker/src/alertas";
import { dono, emDias, limparBanco, pncp, poolApp, poolWorker } from "./fixtures";

const owner = dono(), app = poolApp(), worker = poolWorker(), hash = (s: string) => createHash("sha256").update(s).digest();
const brasilia = (dia: string, h: number) => new Date(`${dia}T${String(h).padStart(2, "0")}:30:00-03:00`);
const prefs = (p: Partial<Preferencias> = {}) => preferenciasSchema.parse(p);

describe("regras de envio", () => {
  const nova = { tipo: "nova" as const, dados: {} }, urg = { tipo: "urgencia" as const, dados: {} }, prazo = { tipo: "alteracao" as const, dados: { mudanca: "prazo" } };
  const todos = [nova, urg, prazo], qui = "2026-12-24", sab = "2026-12-26";
  it("resumo sai uma vez por dia, na hora escolhida; urgentes não esperam", () => {
    expect(decidirEnvio(prefs(), todos, brasilia(qui, 7), false)).toEqual({ itens: [urg, prazo], resumo: false });
    expect(decidirEnvio(prefs(), todos, brasilia(qui, 8), false)).toEqual({ itens: todos, resumo: true });
    expect(decidirEnvio(prefs(), todos, brasilia(qui, 10), true)).toEqual({ itens: [urg, prazo], resumo: false });
    expect(decidirEnvio(prefs({ urgentesNaHora: false }), todos, brasilia(qui, 10), true).itens).toEqual([]);
  });
  it("respeita horário e fim de semana no fuso de Brasília, mesmo para urgentes", () => {
    for (const h of [0, 6, 20, 23]) expect(decidirEnvio(prefs({ frequencia: "imediato" }), todos, brasilia(qui, h), false).itens, `${h}h`).toEqual([]);
    expect(decidirEnvio(prefs({ frequencia: "imediato" }), todos, brasilia(qui, 12), false).itens).toHaveLength(3);
    expect(decidirEnvio(prefs(), todos, brasilia(sab, 12), false).itens).toEqual([]);
    expect(decidirEnvio(prefs({ fimDeSemana: true }), todos, brasilia(sab, 12), false).itens).toHaveLength(3);
  });
  it("valida preferências e celular", () => {
    expect(preferenciasSchema.safeParse({ horaInicio: 10, horaFim: 9 }).success).toBe(false);
    expect(preferenciasSchema.safeParse({ horaResumo: 22 }).success).toBe(false);
    expect(celular("(11) 98765-4321")).toBe("5511987654321");
    expect(celular("+55 11 98765-4321")).toBe("5511987654321");
    for (const x of ["11 3456-7890", "123", "", "+1 202 555 0101", "00987654321"]) expect(celular(x), x).toBeNull();
  });
  it("descreve a mudança em português", () => {
    expect(descreverMudanca({ valorEstimado: { de: 10, para: 20 } })[0]).toMatch(/^Valor estimado: de R\$\s10,00 para R\$\s20,00$/);
    expect(descreverMudanca({ encerramentoPropostas: { de: null, para: "2026-12-29T12:00:00Z" } })[0]).toBe("Encerramento: 29/12/2026, 09:00");
  });
});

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
  it("só o definitivo conta", () => {
    const e = (type: string, bounce?: string) => lerEvento({ type, created_at: "2026-12-29T12:00:00Z", data: { to: ["a@b.c"], ...(bounce ? { bounce: { type: bounce } } : {}) } })?.tipo ?? null;
    expect([e("email.bounced", "Permanent"), e("email.suppressed"), e("email.complained")]).toEqual(["devolucao", "devolucao", "denuncia"]);
    expect([e("email.bounced", "Transient"), e("email.bounced", "Undetermined"), e("email.bounced"), e("email.delivered")]).toEqual([null, null, null, null]);
    expect(lerEvento(null as never)).toBeNull(); expect(lerEvento({ type: "email.suppressed", created_at: "x", data: { to: ["a"] } })).toBeNull();
  });
});

describe("mensagens", () => {
  const item = { tipo: "nova" as const, dados: {}, opportunity_id: "1", objeto: '<img src=x onerror=alert(1)>\r\nBcc: x@y.z "aspas"', orgao_nome: "<b>Órgão</b>", uf: "SP", municipio: "Santos", valor_estimado: 1, encerramento_propostas: null, score: 82 };
  it("texto da fonte não vira HTML nem cabeçalho", () => {
    const m = emailAlertas({ nome: "Ana", itens: [item], resumo: false, origem: "https://l.test", token: "t", comScore: true });
    expect(m.html).not.toMatch(/<img|<b>/);
    expect(m.assunto).not.toMatch(/[\r\n]/);
    expect(m.html).toContain("Nota 82");
    expect(emailAlertas({ nome: "Ana", itens: [item], resumo: false, origem: "https://l.test", token: "t", comScore: false }).html).not.toContain("Nota 82");
  });
  it("lista longa é cortada com a contagem do que ficou de fora; urgente vem primeiro", () => {
    const m = emailAlertas({ nome: "Ana", itens: [...Array(20).fill(item), { ...item, tipo: "situacao", objeto: "SUSPENSA AQUI" }], resumo: true, origem: "https://l.test", token: "t", comScore: true });
    expect(m.html).toContain("E mais 6 na plataforma");
    expect(m.html).toContain("SUSPENSA AQUI");
    expect(m.assunto).toBe("Resumo do dia: 1 suspensão ou cancelamento, 20 novas oportunidades");
  });
  it("parâmetro do WhatsApp não tem quebra de linha nem fica vazio", () => {
    expect(parametro("a\n\tb     c", 50)).toBe("a b c");
    expect(parametro(" ", 50)).toBe("não informado");
    expect(parametro("x".repeat(60), 50)).toHaveLength(50);
  });
});

describe("ciclo completo com SMTP e API da Meta locais", () => {
  const emails: string[] = [], zaps: any[] = [];
  let smtp: SMTPServer, meta: http.Server, ctx: ContextoAlertas, a: { tenantId: string; userId: string }, b: typeof a;
  let recusarSmtp: number | null = null, erroMeta: { status: number; code: number } | null = null, n = 0;
  const meioDia = brasilia("2026-12-29", 12);
  const eu = <T>(x: typeof a, fn: Parameters<typeof db.comTenant<T>>[2]) => db.comTenant(app, x.tenantId, fn, x.userId);
  const salvar = (p: Partial<Preferencias>, x = a) => eu(x, (c) => db.salvarPreferencias(c, prefs(p)));
  const alertas = (x = a) => eu(x, (c) => db.lerAlertas(c, true, { pagina: 1, porPagina: 100 }));
  const coletar = async (seq: number, mudar = {}) => { const r = await db.ingerir(worker, normalizarPncp(pncp(seq, mudar), "/x")); await db.recalcular(worker, { ids: [r.id] }); return r.id; };
  const ativarZap = async (x = a, tel = "5511987654321") => { await eu(x, (c) => db.iniciarWhatsapp(c, tel, hash("123456"), "v1")); return eu(x, (c) => db.confirmarWhatsapp(c, hash("123456"))); };
  const texto = (i: number) => Buffer.from(emails[i]!.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString();

  beforeAll(async () => {
    smtp = new SMTPServer({ authOptional: true, disabledCommands: ["STARTTLS"], onRcptTo: (_x, _s, cb) => recusarSmtp ? cb(Object.assign(new Error("recusado"), { responseCode: recusarSmtp })) : cb(),
      onData: (s, _x, cb) => { let t = ""; s.on("data", (d) => (t += d)); s.on("end", () => { emails.push(t); cb(); }); } });
    await new Promise<void>((ok) => smtp.listen(0, "127.0.0.1", ok));
    meta = http.createServer((req, res) => { let t = ""; req.on("data", (d) => (t += d)); req.on("end", () => {
      if (erroMeta) { res.writeHead(erroMeta.status); return res.end(JSON.stringify({ error: { code: erroMeta.code, message: "erro simulado" } })); }
      zaps.push({ url: req.url, auth: req.headers.authorization, ...JSON.parse(t) }); res.end(JSON.stringify({ messages: [{ id: `wamid.${++n}` }] })); }); });
    await new Promise<void>((ok) => meta.listen(0, "127.0.0.1", ok));
    ctx = { pool: worker, log: pino({ level: "silent" }), origem: "https://licita.test", whatsappMaxDia: 2,
      email: new Email({ url: `smtp://127.0.0.1:${(smtp.server.address() as AddressInfo).port}`, de: "Licita <alertas@licita.test>" }),
      whatsapp: new WhatsApp({ url: `http://127.0.0.1:${(meta.address() as AddressInfo).port}/v26.0`, token: "segredo", numeroId: "99", modeloAlerta: "licita_alerta", modeloCodigo: "licita_codigo" }) };
  });
  afterAll(async () => { await new Promise<void>((ok) => smtp.close(() => ok())); meta.close(); await Promise.all([owner.end(), app.end(), worker.end()]); });
  beforeEach(async () => {
    await limparBanco(owner); emails.length = zaps.length = 0; recusarSmtp = erroMeta = null;
    a = (await db.cadastrar(app, { email: "a@teste.invalid", nome: "Ana Lima", senha: "senha-de-teste-1", empresa: "Empresa A" }))!;
    b = (await db.cadastrar(app, { email: "b@teste.invalid", nome: "Bia", senha: "senha-de-teste-2", empresa: "Empresa B" }))!;
    await owner.query("update users set email_verificado_em = now() - interval '1 minute' where email='a@teste.invalid'");
    await eu(a, (c) => db.salvarPerfil(c, a.tenantId, 1, perfilSchema.parse({ servicos: ["transporte rodoviário de cargas"], estados: ["SP"] })));
  });

  it("nova compatível vira alerta interno e e-mail, uma única vez", async () => {
    await coletar(1); await coletar(2, { objetoCompra: "Aquisição de merenda escolar" });
    expect(await varrerAlertas(ctx, meioDia)).toMatchObject({ criados: 1, enviados: 1, falhas: 0 });
    expect(await varrerAlertas(ctx, meioDia)).toMatchObject({ criados: 0, enviados: 0 });
    expect((await alertas()).itens.map((i) => i.tipo)).toEqual(["nova"]);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatch(/^To: a@teste.invalid/m);
    expect(emails[0]).toMatch(/List-Unsubscribe-Post: List-Unsubscribe=One-Click/);
    expect(texto(0)).toContain("https://licita.test/oportunidades/");
    expect((await alertas(b)).total).toBe(0);
  });
  it("sem e-mail confirmado, só alerta interno; conta demo nunca envia", async () => {
    await owner.query("update users set email_verificado_em=null"); await coletar(1);
    expect(await varrerAlertas(ctx, meioDia)).toMatchObject({ criados: 1, enviados: 0 });
    await owner.query("update users set email_verificado_em=now()"); await owner.query("update tenants set is_demo=true");
    expect((await db.destinatarios(worker)).every((d) => !d.email && !d.telefone)).toBe(true);
  });
  it("confirmar o e-mail não despeja alertas antigos", async () => {
    await owner.query("update users set email_verificado_em=null"); await coletar(1); await varrerAlertas(ctx, meioDia);
    await owner.query("update users set email_verificado_em=now()");
    expect((await varrerAlertas(ctx, meioDia)).enviados).toBe(0);
  });
  it("retificação de prazo e suspensão avisam quem acompanhava, mesmo com a nota cortada", async () => {
    // um valor só: recalculado, mudaria na virada do segundo e contaria como outra alteração
    const prazo = emDias(20);
    await coletar(1); await varrerAlertas(ctx, meioDia); emails.length = 0;
    await coletar(1, { dataEncerramentoProposta: prazo, dataAtualizacao: emDias(0.01), dataAtualizacaoGlobal: emDias(0.01) });
    await varrerAlertas(ctx, meioDia);
    expect(emails).toHaveLength(1); expect(texto(0)).toContain("Prazo alterado");
    await coletar(1, { situacaoCompraId: "4", situacaoCompraNome: "Suspensa", dataEncerramentoProposta: prazo, dataAtualizacao: emDias(0.02), dataAtualizacaoGlobal: emDias(0.02) });
    await varrerAlertas(ctx, meioDia);
    expect(texto(1)).toContain("Suspensa");
    expect((await alertas()).itens.map((i) => i.tipo).sort()).toEqual(["alteracao", "nova", "situacao"]);
  });
  it("suspensão de licitação que nunca foi avisada ainda chega, pela nota sem o corte", async () => {
    await salvar({ tipos: ["situacao"] }); await coletar(1);
    await coletar(1, { situacaoCompraId: "4", situacaoCompraNome: "Suspensa", dataAtualizacao: emDias(0.02), dataAtualizacaoGlobal: emDias(0.02) });
    expect((await varrerAlertas(ctx, meioDia)).criados).toBe(1);
  });
  it("prazo perto do fim avisa uma vez e volta a avisar se o prazo mudar", async () => {
    const id = await coletar(1, { dataEncerramentoProposta: emDias(2) });
    await salvar({ tipos: ["urgencia"] });
    expect((await varrerAlertas(ctx, meioDia)).criados).toBe(1);
    await owner.query("update notifications set criado_em = now() - interval '2 days'");
    expect((await varrerAlertas(ctx, meioDia)).criados).toBe(0);
    await owner.query("update opportunities set encerramento_propostas = encerramento_propostas + interval '5 hours' where id=$1", [id]);
    expect((await varrerAlertas(ctx, meioDia)).criados).toBe(1);
  });
  it("filtros por estado, modalidade, valor e nota; valor não informado não é escondido", async () => {
    await coletar(1, { valorTotalEstimado: 1000 }); await coletar(2, { valorTotalEstimado: null }); await coletar(3, { valorTotalEstimado: 9e6 });
    await salvar({ estados: ["RJ"] }); expect((await varrerAlertas(ctx, meioDia)).criados).toBe(0);
    await salvar({ modalidades: [4] }); expect((await varrerAlertas(ctx, meioDia)).criados).toBe(0);
    await salvar({ scoreMinimo: 100 }); expect((await varrerAlertas(ctx, meioDia)).criados).toBe(0);
    await salvar({ valorMinimo: 5000 }); expect((await varrerAlertas(ctx, meioDia)).criados).toBe(2);
  });
  it("lido na tela não vai por e-mail", async () => {
    await coletar(1); await varrerAlertas({ ...ctx, email: null, whatsapp: null }, meioDia);
    expect(await eu(a, (c) => db.marcarLidos(c, null))).toBe(1);
    expect((await varrerAlertas(ctx, meioDia)).enviados).toBe(0);
  });
  it("dois workers ao mesmo tempo não duplicam", async () => {
    for (let i = 1; i <= 5; i++) await coletar(i);
    await Promise.all([1, 2, 3, 4].map(() => varrerAlertas(ctx, meioDia)));
    expect(emails).toHaveLength(1);
    expect((await alertas()).total).toBe(5);
  });
  it("devolução definitiva para os alertas até nova confirmação; aviso antigo não conta", async () => {
    await coletar(1); await salvar({ frequencia: "imediato" }); await varrerAlertas(ctx, meioDia); expect(emails).toHaveLength(1);
    const envio = async () => (await owner.query("select status, provider_id from deliveries order by criado_em limit 1")).rows[0], avisar = (em: Date, email = "A@teste.invalid") => envio().then((e) => db.emailDevolvido(app, { email, tipo: "devolucao", em, mensagem: e.provider_id }));
    const devolvido = () => eu(a, (c) => db.meuEmailDevolvido(c));
    expect(await avisar(new Date(Date.now() - 36e5))).toBe(true); expect(await devolvido()).toBe(false);
    expect(await avisar(new Date(), "ninguem@teste.invalid")).toBe(false);
    await avisar(new Date()); await avisar(new Date());
    expect(await devolvido()).toBe(true); expect((await envio()).status).toBe("falha"); expect(await eu(b, (c) => db.meuEmailDevolvido(c))).toBe(false);
    await coletar(2); expect(await varrerAlertas(ctx, meioDia)).toMatchObject({ criados: 1, enviados: 0 });
    expect((await app.query("select * from app.auth_token_criar('a@teste.invalid','email',$1,60)", [hash("t")])).rowCount).toBe(1);
    expect((await app.query("select app.auth_confirmar_email($1) r", [hash("t")])).rows[0].r).toBe(true);
    expect(await devolvido()).toBe(false);
    await coletar(3); expect((await varrerAlertas(ctx, meioDia)).enviados).toBe(1);
  });
  it("denúncia de spam desliga só o e-mail, uma vez, com registro; o worker não pode avisar", async () => {
    const d = { email: "a@teste.invalid", tipo: "denuncia" as const, em: new Date(Date.now() + 1000), mensagem: null };
    await db.emailDevolvido(app, d); await db.emailDevolvido(app, d);
    expect((await eu(a, (c) => db.lerPreferencias(c))).prefs.email).toBe(false); expect((await eu(b, (c) => db.lerPreferencias(c))).prefs.email).toBe(true);
    expect((await owner.query("select acao, origem from consents where canal='email'")).rows).toEqual([{ acao: "revogado", origem: "denúncia de spam" }]);
    await coletar(1); expect(await varrerAlertas(ctx, meioDia)).toMatchObject({ criados: 1, enviados: 0 });
    await expect(db.emailDevolvido(worker, d)).rejects.toThrow(/permission denied/);
  });
  it("falha passageira do e-mail é repetida depois; recusa definitiva não", async () => {
    await coletar(1); recusarSmtp = 451;
    expect(await varrerAlertas(ctx, meioDia)).toMatchObject({ enviados: 0, falhas: 1 });
    recusarSmtp = null;
    expect((await varrerAlertas(ctx, meioDia)).enviados).toBe(0);
    await owner.query("update deliveries set proxima_em=now()");
    expect((await varrerAlertas(ctx, meioDia)).enviados).toBe(1);
    await coletar(2); await salvar({ frequencia: "imediato" }); recusarSmtp = 550; await varrerAlertas(ctx, meioDia);
    expect((await owner.query("select status from deliveries order by criado_em desc limit 1")).rows[0].status).toBe("falha");
  });

  describe("WhatsApp", () => {
    beforeEach(() => salvar({ email: false, frequencia: "imediato" }));
    it("só envia a número confirmado, por modelo aprovado, e registra o consentimento", async () => {
      await eu(a, (c) => db.iniciarWhatsapp(c, "5511987654321", hash("123456"), "v1")); await coletar(1);
      expect((await varrerAlertas(ctx, meioDia)).enviados).toBe(0);
      expect(await eu(a, (c) => db.confirmarWhatsapp(c, hash("000000")))).toBe("errado");
      expect(await eu(a, (c) => db.confirmarWhatsapp(c, hash("123456")))).toBe("ok");
      await coletar(2); await varrerAlertas(ctx, meioDia);
      expect(zaps).toHaveLength(1);
      expect(zaps[0]).toMatchObject({ url: "/v26.0/99/messages", auth: "Bearer segredo", to: "5511987654321", type: "template", template: { name: "licita_alerta", language: { code: "pt_BR" } } });
      expect(zaps[0].template.components[0].parameters.map((p: any) => p.text).slice(0, 2)).toEqual(["Ana", "1 nova oportunidade"]);
      expect((await owner.query("select acao, origem, texto_versao, detalhe from consents")).rows).toEqual([{ acao: "concedido", origem: "tela", texto_versao: "v1", detalhe: "final 4321" }]);
    });
    it("código expira, bloqueia após 5 erros e tem intervalo entre pedidos", async () => {
      const pedir = () => eu(a, (c) => db.iniciarWhatsapp(c, "5511987654321", hash("123456"), "v1"));
      expect(await pedir()).toBe("ok"); expect(await pedir()).toBe("aguarde");
      for (let i = 0; i < 5; i++) expect(await eu(a, (c) => db.confirmarWhatsapp(c, hash("x")))).toBe("errado");
      expect(await eu(a, (c) => db.confirmarWhatsapp(c, hash("123456")))).toBe("bloqueado");
      await owner.query("update user_whatsapp set codigo_enviado_em=now()-interval '2 minutes'"); expect(await pedir()).toBe("ok");
      await owner.query("update user_whatsapp set codigo_expira=now()-interval '1 second'");
      expect(await eu(a, (c) => db.confirmarWhatsapp(c, hash("123456")))).toBe("expirado");
    });
    it("plano sem WhatsApp e conta demo são recusados; perder o plano interrompe o envio", async () => {
      expect(await ativarZap()).toBe("ok"); await owner.query("update tenants set plano='basico'");
      expect((await db.destinatarios(worker)).every((d) => !d.telefone)).toBe(true);
      expect(await eu(b, (c) => db.iniciarWhatsapp(c, "5511987654321", hash("1"), "v1"))).toBe("plano");
      await owner.query("update tenants set plano='pro', is_demo=true"); expect(await eu(b, (c) => db.iniciarWhatsapp(c, "5511987654321", hash("1"), "v1"))).toBe("demonstracao");
    });
    it("SAIR funciona pelo telefone, inclusive sem o nono dígito, pelo identificador da Meta ou pela mensagem respondida", async () => {
      await ativarZap(); expect(await db.pararWhatsapp(app, { telefone: "551187654321" })).toBe(1);
      for (const quem of [{ mensagem: "" }, { bsuid: "BR.1" }]) {
        await ativarZap(); await coletar(++n + 100); await varrerAlertas(ctx, meioDia);
        const id = `wamid.${n}`; await db.statusWhatsapp(app, id, "entregue", null, "BR.1");
        expect(await db.pararWhatsapp(app, "bsuid" in quem ? quem : { mensagem: id })).toBe(1);
      }
      expect(await db.pararWhatsapp(app, {})).toBe(0); expect(await db.pararWhatsapp(app, { telefone: "", bsuid: "", mensagem: "" })).toBe(0);
      expect((await owner.query("select count(*) n from consents where acao='revogado' and origem='mensagem'")).rows[0].n).toBe(3);
    });
    it("cancelar depois de programado impede o envio", async () => {
      await ativarZap(); await coletar(1); erroMeta = { status: 429, code: 130429 }; await varrerAlertas(ctx, meioDia); erroMeta = null;
      await eu(a, (c) => db.removerWhatsapp(c)); await owner.query("update deliveries set proxima_em=now()"); await varrerAlertas(ctx, meioDia);
      expect(zaps).toHaveLength(0);
      expect((await owner.query("select status from deliveries")).rows).toEqual([{ status: "cancelada" }]);
    });
    it("limite diário segura o custo; estado de entrega só avança", async () => {
      await ativarZap(); for (let i = 1; i <= 4; i++) { await coletar(i); await varrerAlertas(ctx, meioDia); }
      expect(zaps).toHaveLength(2);
      const id = (await owner.query("select provider_id from deliveries limit 1")).rows[0].provider_id, estado = async () => (await owner.query("select status from deliveries where provider_id=$1", [id])).rows[0].status;
      await db.statusWhatsapp(app, id, "lida", null, null); await db.statusWhatsapp(app, id, "entregue", null, null); expect(await estado()).toBe("lida");
    });
    it("sem resposta da Meta não repete, para não duplicar mensagem", async () => {
      const mudo = new WhatsApp({ url: "http://127.0.0.1:1", token: "x", numeroId: "1", modeloAlerta: "a", modeloCodigo: "b" });
      await expect(mudo.codigo("55", "1")).rejects.toMatchObject({ repetir: false });
      expect(await enviarMensagem({ ...ctx, whatsapp: mudo }, { tipo: "codigo", para: "55", codigo: "1" })).toBe("falha");
      await enviarMensagem(ctx, { tipo: "codigo", para: "5511987654321", codigo: "654321" });
      expect(zaps[0].template.components[1]).toEqual({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "654321" }] });
    });
  });

  it("alertas, preferências e telefone são da pessoa: colega e outra empresa não veem", async () => {
    await coletar(1); await varrerAlertas(ctx, meioDia); await ativarZap();
    await owner.query("insert into memberships values ($1,$2,'owner')", [a.tenantId, b.userId]);
    await db.comTenant(app, a.tenantId, async (c) => { for (const t of ["notifications", "deliveries", "user_whatsapp"]) expect((await c.query(`select tenant_id from ${t}`)).rows, t).toEqual([]);
      expect(await db.marcarLidos(c, null)).toBe(0); }, b.userId);
    for (const q of ["select * from auth_tokens", "select * from consents", "select codigo_hash from user_whatsapp", "select token_cancelamento from notification_preferences", "insert into notifications (tipo) values ('nova')", "select * from app.destinatarios()"])
      await expect(app.query(q), q).rejects.toThrow(/permission denied/);
    for (const q of ["select * from users", "select * from user_whatsapp", "select * from auth_tokens"]) await expect(worker.query(q), q).rejects.toThrow(/permission denied/);
  });
  it("link do e-mail cancela sem login e não volta sozinho", async () => {
    const [d] = await db.destinatarios(worker, { user_id: a.userId, tenant_id: a.tenantId });
    expect(await db.cancelarEmail(app, d!.token_cancelamento)).toBe(true); expect(await db.cancelarEmail(app, d!.token_cancelamento)).toBe(true);
    expect(await db.cancelarEmail(app, "00000000-0000-0000-0000-000000000000")).toBe(false);
    await coletar(1); expect((await varrerAlertas(ctx, meioDia)).enviados).toBe(0);
    expect((await owner.query("select count(*) n from consents")).rows[0].n).toBe(1);
  });
  it("recuperar senha: uso único, expira, derruba sessões e não revela quem tem conta", async () => {
    const s = (await db.entrar(app, "b@teste.invalid", "senha-de-teste-2")) as { token: string };
    expect(await db.criarToken(app, "ninguem@teste.invalid", "senha")).toBeNull();
    const t1 = (await db.criarToken(app, "B@teste.invalid", "senha"))!, t2 = (await db.criarToken(app, "b@teste.invalid", "senha"))!;
    expect(await db.redefinirSenha(app, t1.token, "outra-senha-boa-1")).toBe(false);
    expect(await db.confirmarEmail(app, t2.token)).toBe(false);
    expect(await db.redefinirSenha(app, t2.token, "outra-senha-boa-1")).toBe(true);
    expect(await db.redefinirSenha(app, t2.token, "outra-senha-boa-2")).toBe(false);
    expect(await db.lerSessao(app, s.token)).toBeNull();
    expect(await db.entrar(app, "b@teste.invalid", "senha-de-teste-2")).toBeNull();
    expect(await db.lerSessao(app, ((await db.entrar(app, "b@teste.invalid", "outra-senha-boa-1")) as { token: string }).token)).toMatchObject({ email_verificado: true });
    const t3 = (await db.criarToken(app, "b@teste.invalid", "senha"))!; await owner.query("update auth_tokens set expira_em=now()");
    expect(await db.redefinirSenha(app, t3.token, "outra-senha-boa-3")).toBe(false);
    expect((await owner.query("select encode(token_hash,'escape') t from auth_tokens")).rows.some((r) => r.t.includes(t3.token))).toBe(false);
  });
  it("e-mails de acesso levam o link certo", async () => {
    await enviarMensagem(ctx, { tipo: "senha", para: "a@teste.invalid", nome: "Ana", token: "TOKEN" });
    expect(texto(0)).toContain("https://licita.test/redefinir-senha#t=TOKEN");
    recusarSmtp = 451; await expect(enviarMensagem(ctx, { tipo: "email", para: "a@teste.invalid", nome: "Ana", token: "T" })).rejects.toBeInstanceOf(EnvioErro);
  });
  it("fonte parada avisa o operador uma vez", async () => {
    await owner.query("insert into collection_runs (source, stream, status, finalizado_em) values ('PNCP','x','sucesso',now()-interval '9 hours'),('PNCP','x','falha',now()),('COMPRAS_GOV','x','sucesso',now())");
    const vistos = new Set<string>(), primeira = async (f: string) => !vistos.has(f) && !!vistos.add(f);
    for (let i = 0; i < 2; i++) expect(await avisarFontesParadas(ctx, 6, "op@teste.invalid", primeira)).toBe(1);
    expect(emails).toHaveLength(1);
  });
});
