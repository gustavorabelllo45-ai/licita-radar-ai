import { cookies } from "next/headers";
import { excluirEmpresa, excluirPessoa, senhaConfere, type ResultadoExclusao } from "@licita/db";
import { z } from "zod";
import { COOKIE, comSessao, corpo, ErroApi, infra, limitar, rotaPrivada } from "@/lib/server";
const schema = z.object({ tipo: z.enum(["pessoa", "empresa"]), senha: z.string().min(1, "Informe sua senha").max(200), confirmacao: z.string().max(200).default("") });
const RECUSA: Record<Exclude<ResultadoExclusao, "ok">, [number, string]> = {
  sem_permissao: [403, "Seu usuário não pode fazer esta exclusão."], demonstracao: [403, "A conta de demonstração não pode ser excluída."],
  ultimo_dono: [409, "Você é o único dono de uma empresa com outras pessoas. Passe a função de dono a alguém em Equipe ou exclua a empresa."],
};
export const DELETE = rotaPrivada(async (s, req) => {
  const d = schema.parse(await corpo(req, 1000));
  await limitar(`excluir:${s.user_id}`, 5, 900);
  if (d.tipo === "empresa" && d.confirmacao.trim() !== s.empresa) throw new ErroApi(422, "Revise os campos destacados.", { confirmacao: "Digite o nome da empresa exatamente como aparece." });
  if (!(await senhaConfere(infra().pool, s.email, d.senha))) throw new ErroApi(422, "Revise os campos destacados.", { senha: "Senha incorreta." });
  const r = await comSessao(s, d.tipo === "empresa" ? excluirEmpresa : excluirPessoa);
  if (r !== "ok") throw new ErroApi(...RECUSA[r]);
  // só identificadores: permite reaplicar a exclusão se um backup anterior for restaurado
  console.log(JSON.stringify({ level: "info", msg: "exclusão", tipo: d.tipo, alvo: d.tipo === "empresa" ? s.tenant_id : s.user_id }));
  (await cookies()).delete(COOKIE);
  return Response.json({ ok: true });
});
