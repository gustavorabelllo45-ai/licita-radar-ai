import { createHash, randomInt } from "node:crypto";
import { celular, CONSENTIMENTO_WHATSAPP } from "@licita/core";
import { iniciarWhatsapp, type InicioWhatsapp } from "@licita/db";
import { z } from "zod";
import { canaisAtivos, comSessao, corpo, ErroApi, infra, limitar, rotaPrivada } from "@/lib/server";
const RECUSA: Record<Exclude<InicioWhatsapp, "ok">, [number, string]> = {
  plano: [403, "Os alertas por WhatsApp fazem parte dos planos Pro e Premium."], demonstracao: [403, "A conta de demonstração não envia mensagens."],
  sem_permissao: [403, "Seu usuário não pode ativar o WhatsApp."], aguarde: [429, "Aguarde um minuto para pedir outro código."],
};
export const POST = rotaPrivada(async (s, req) => {
  const d = z.object({ telefone: z.string().max(30), consentimento: z.literal(true, "Marque a autorização para continuar") }).parse(await corpo(req, 2000));
  const tel = celular(d.telefone);
  if (!tel) throw new ErroApi(422, "Revise os campos destacados.", { telefone: "Informe um celular brasileiro com DDD" });
  if (!(await canaisAtivos()).whatsapp) throw new ErroApi(503, "O envio por WhatsApp está indisponível no momento.");
  // cada código é uma mensagem paga, e o número pode ser de outra pessoa
  await limitar(`zap:${s.user_id}`, 5, 86400);
  await limitar(`zap-tel:${tel}`, 3, 3600);
  const codigo = String(randomInt(1_000_000)).padStart(6, "0");
  const r = await comSessao(s, (db) => iniciarWhatsapp(db, tel, createHash("sha256").update(codigo).digest(), CONSENTIMENTO_WHATSAPP.versao));
  if (r !== "ok") throw new ErroApi(...RECUSA[r]);
  await infra().mensagens.add("codigo", { tipo: "codigo", para: tel, codigo }).catch(() => { throw new ErroApi(503, "Não foi possível enviar o código. Tente de novo em um minuto."); });
  return Response.json({ ok: true }, { status: 202 });
});
