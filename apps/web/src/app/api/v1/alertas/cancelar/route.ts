import { cancelarEmail } from "@licita/db";
import { z } from "zod";
import { infra } from "@/lib/server";
/** Cancelamento com um clique (RFC 8058): quem chama é o provedor de e-mail, sem sessão nem origem. O token é o próprio segredo. */
export async function POST(req: Request) {
  const t = new URL(req.url).searchParams.get("t");
  try { return Response.json({ ok: true }, { status: z.uuid().safeParse(t).success && await cancelarEmail(infra().pool, t!) ? 200 : 404 }); }
  catch (e) { console.error(JSON.stringify({ level: "error", msg: "falha ao cancelar e-mails", erro: (e as Error).message })); return Response.json({ ok: false }, { status: 500 }); }
}
