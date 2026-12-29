import { auditar, lerConsumo, lerPlanos, pedidoDePlano, pedirPlano } from "@licita/db";
import { z } from "zod";
import { comSessao, corpo, ErroApi, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s) => Response.json(await comSessao(s, async (db) => ({ plano: s.plano, assinatura: s.assinatura, periodoAte: s.periodo_ate, limites: s.limites, consumo: await lerConsumo(db), planos: await lerPlanos(db), pedido: await pedidoDePlano(db) ?? null }))));
/** Registra o interesse. Não há cobrança: a troca é feita pela administração da plataforma. */
export const POST = rotaPrivada(async (s, req) => {
  const { plano } = z.object({ plano: z.string().max(30) }).parse(await corpo(req, 500));
  const r = await comSessao(s, async (db) => { const x = await pedirPlano(db, plano); if (x === "ok") await auditar(db, s.tenant_id, s.user_id, "plano.pedido", { plano }); return x; });
  if (r !== "ok") throw new ErroApi(r === "inexistente" ? 404 : 403, { sem_permissao: "Só o dono da conta pode pedir a troca de plano.", demonstracao: "A conta de demonstração não troca de plano.", inexistente: "Plano não encontrado.", atual: "Este já é o seu plano." }[r]);
  return Response.json({ ok: true }, { status: 201 });
});
