import { agoraLocal, decidirEnvio } from "@licita/core";
import * as db from "@licita/db";
import { emailAlertas, emailConfirmacao, emailConvite, emailOperador, emailSenha, EnvioErro, whatsappAlertas, type Email, type WhatsApp } from "@licita/notify";
import type { Logger } from "pino";

export interface ContextoAlertas { pool: db.Pool; log: Logger; origem: string; email: Pick<Email, "enviar"> | null; whatsapp: Pick<WhatsApp, "alerta" | "codigo"> | null; whatsappMaxDia: number }
const MAX_TENTATIVAS = 5;
const contato = (d: db.Destinatario, c: db.Canal) => d.prefs[c] ? (c === "email" ? d.email : d.telefone) : null;
const canais = (ctx: ContextoAlertas) => (["email", "whatsapp"] as const).filter((c) => ctx[c]);

async function programar(ctx: ContextoAlertas, d: db.Destinatario, agora: Date) {
  for (const canal of canais(ctx)) {
    if (!contato(d, canal)) continue;
    const chave = `resumo:${agoraLocal(agora).dia}`;
    const { itens, resumo } = decidirEnvio(d.prefs, await db.pendentesDeEnvio(ctx.pool, d, canal), agora, d.prefs.frequencia === "diario" && await db.resumoFeito(ctx.pool, d, canal, chave.slice(7)));
    if (!itens.length) continue;
    if (canal === "whatsapp" && await db.enviosHoje(ctx.pool, d, canal) >= ctx.whatsappMaxDia) { ctx.log.info({ usuario: d.user_id }, "limite diário de WhatsApp atingido; alertas ficam para depois"); continue; }
    await db.criarEnvio(ctx.pool, d, canal, itens.map((i) => i.id), resumo ? chave : null);
  }
}
async function despachar(ctx: ContextoAlertas) {
  let enviados = 0, falhas = 0;
  for (let e; (e = await db.proximoEnvio(ctx.pool, canais(ctx)));) {
    // relê contato e consentimento: a pessoa pode ter cancelado desde que o envio foi programado
    const [d] = await db.destinatarios(ctx.pool, e), para = d && contato(d, e.canal), itens = await db.itensDoEnvio(ctx.pool, e);
    if (!d || !para || !itens.length) { await db.envioCancelado(ctx.pool, e.id, "Canal desativado antes do envio"); continue; }
    try {
      const id = e.canal === "email" ? await ctx.email!.enviar(para, emailAlertas({ nome: d.nome, itens, resumo: e.resumo, origem: ctx.origem, token: d.token_cancelamento, comScore: d.limites.score }), e.id)
        : await ctx.whatsapp!.alerta(para, whatsappAlertas(d.nome, itens));
      await db.envioFeito(ctx.pool, e.id, id);
      enviados++;
    } catch (x) {
      const repetir = x instanceof EnvioErro && x.repetir && e.tentativas < MAX_TENTATIVAS;
      await db.envioFalhou(ctx.pool, e.id, (x as Error).message, repetir ? 5 * 3 ** (e.tentativas - 1) : null);
      if (!repetir && e.canal === "email") await db.registrarFalhaEnvio(ctx.pool, para, x instanceof EnvioErro && x.inexistente, (x as Error).message);
      ctx.log.warn({ envio: e.id, canal: e.canal, tentativa: e.tentativas, repetir, erro: (x as Error).message }, "falha no envio de alerta");
      falhas++;
    }
  }
  return { enviados, falhas };
}
/** Um ciclo: cria os alertas internos, decide o que sai agora e envia. Repetir o ciclo não repete avisos. */
export async function varrerAlertas(ctx: ContextoAlertas, agora = new Date()) {
  let criados = 0;
  for (const d of await db.destinatarios(ctx.pool)) {
    try { criados += await db.gerarAlertas(ctx.pool, d); await programar(ctx, d, agora); }
    catch (e) { ctx.log.error({ usuario: d.user_id, erro: (e as Error).message }, "falha ao preparar alertas"); }
  }
  await db.limparAlertas(ctx.pool);
  const r = { criados, ...(canais(ctx).length ? await despachar(ctx) : { enviados: 0, falhas: 0 }) };
  if (r.criados || r.enviados || r.falhas) ctx.log.info(r, "alertas processados");
  return r;
}

export type MensagemAvulsa = { tipo: "senha" | "email"; para: string; nome: string; token: string } | { tipo: "convite"; para: string; empresa: string; quem: string; token: string } | { tipo: "codigo"; para: string; codigo: string };
export async function enviarMensagem(ctx: ContextoAlertas, m: MensagemAvulsa, ultima = false) {
  // a confirmação sai mesmo bloqueada: é como a pessoa prova que o endereço voltou. A web limita os pedidos
  if ((m.tipo === "senha" || m.tipo === "convite") && await db.emailBloqueado(ctx.pool, m.para, m.tipo === "senha")) { ctx.log.warn({ tipo: m.tipo }, "mensagem não enviada: endereço bloqueado"); return "bloqueada"; }
  try {
    if (m.tipo === "codigo") { if (!ctx.whatsapp) throw new EnvioErro("WhatsApp não configurado", false); await ctx.whatsapp.codigo(m.para, m.codigo); }
    else { if (!ctx.email) throw new EnvioErro("E-mail não configurado", false); await ctx.email.enviar(m.para, m.tipo === "convite" ? emailConvite(m.empresa, m.quem, ctx.origem, m.token) : (m.tipo === "senha" ? emailSenha : emailConfirmacao)(m.nome, ctx.origem, m.token)); }
  } catch (e) {
    const definitiva = e instanceof EnvioErro && !e.repetir;
    if (m.tipo !== "codigo" && ctx.email && (definitiva || ultima)) await db.registrarFalhaEnvio(ctx.pool, m.para, e instanceof EnvioErro && e.inexistente, (e as Error).message);
    if (definitiva) { ctx.log.error({ tipo: m.tipo, erro: e.message }, "mensagem não enviada"); return "falha"; }
    throw e;
  }
  return "enviada";
}

/** Coleta parada faz o cliente perder prazo sem perceber: registra erro e avisa quem opera. */
export async function avisarFontesParadas(ctx: ContextoAlertas, horas: number, operador: string | undefined, primeira: (fonte: string) => Promise<boolean>) {
  const paradas = await db.fontesParadas(ctx.pool, horas), novas: string[] = [];
  for (const p of paradas) {
    ctx.log.error({ fonte: p.source, ultima: p.ultima }, "fonte sem coleta concluída");
    if (operador && ctx.email && await primeira(p.source)) novas.push(`${p.source}: última coleta concluída em ${p.ultima ? p.ultima.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "nunca"}.`);
  }
  if (novas.length) await ctx.email!.enviar(operador!, emailOperador([...novas, `Limite: ${horas} h sem coleta concluída.`]));
  return paradas.length;
}
