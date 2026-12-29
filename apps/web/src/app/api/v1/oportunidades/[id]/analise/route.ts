import { auditar, lerAnalise, solicitarAnalise, type Solicitacao } from "@licita/db";
import { z } from "zod";
import { comSessao, ErroApi, iaAtiva, infra, limitar, rotaPrivada } from "@/lib/server";

const RECUSA: Partial<Record<Solicitacao, [number, string]>> = {
  plano: [403, "A análise de editais por IA faz parte dos planos Pro e Premium."], limite: [403, "Você já usou todas as análises deste mês."],
  sem_permissao: [403, "Seu usuário não pode pedir análises."], demonstracao: [403, "A conta de demonstração não pede análises."], inexistente: [404, "Licitação não encontrada."],
};
const validar = (id?: string) => { if (!z.uuid().safeParse(id).success) throw new ErroApi(404, "Licitação não encontrada."); return id!; };

export const GET = rotaPrivada(async (s, _req, p) => Response.json(await comSessao(s, (db) => lerAnalise(db, validar(p.id), s.tenant_id))));
export const POST = rotaPrivada(async (s, _req, p) => {
  const id = validar(p.id);
  await limitar(`analise:${s.tenant_id}`, 20, 3600);
  if (!(await iaAtiva())) throw new ErroApi(503, "A análise por IA está indisponível no momento.");
  const r = await comSessao(s, async (db) => {
    const x = await solicitarAnalise(db, id, s.user_id);
    if (x === "ok") await auditar(db, s.tenant_id, s.user_id, "analise.solicitada", { oportunidade: id });
    return x;
  });
  const recusa = RECUSA[r];
  if (recusa) throw new ErroApi(...recusa);
  // se a fila falhar, a varredura do worker encontra o pedido no banco
  if (r === "ok") await infra().analises.add("analisar", { oportunidade: id }, { deduplication: { id } }).catch((e: Error) => console.error(JSON.stringify({ level: "error", msg: "fila de análises indisponível", erro: e.message })));
  return Response.json({ status: r }, { status: 202 });
});
