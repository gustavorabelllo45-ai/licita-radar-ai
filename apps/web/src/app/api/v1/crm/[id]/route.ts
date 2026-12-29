import { cartaoSchema } from "@licita/core";
import { alterarCartao, apagarCartao, auditar, lerCartao } from "@licita/db";
import { comSessao, corpo, erroDeReferencia, ErroApi, idValido, LIMITE_CRM, podeEditar, rotaPrivada } from "@/lib/server";
const NAO = "Cartão não encontrado.";
export const GET = rotaPrivada(async (s, _r, p) => { const id = idValido(p.id, NAO), c = await comSessao(s, (db) => lerCartao(db, id, s.limites.score)); if (!c) throw new ErroApi(404, NAO); return Response.json(c); });
export const PATCH = rotaPrivada(async (s, req, p) => {
  podeEditar(s);
  const id = idValido(p.id, NAO), m = cartaoSchema.parse(await corpo(req, 4000)), r = await erroDeReferencia(comSessao(s, (db) => alterarCartao(db, s, id, m)));
  if (r === "limite") throw new ErroApi(403, LIMITE_CRM);
  if (!r) throw new ErroApi(404, NAO);
  return Response.json({ ok: true });
});
export const DELETE = rotaPrivada(async (s, _r, p) => {
  podeEditar(s);
  const id = idValido(p.id, NAO);
  if (!(await comSessao(s, async (db) => (await apagarCartao(db, id)) && (await auditar(db, s.tenant_id, s.user_id, "crm.cartao_apagado", { cartao: id }), true)))) throw new ErroApi(404, NAO);
  return Response.json({ ok: true });
});
