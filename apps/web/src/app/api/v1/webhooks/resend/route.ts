import { registrarEventoEmail } from "@licita/db";
import { assinaturaValida, lerEvento } from "@/lib/resend";
import { infra } from "@/lib/server";

/** Devoluções, atrasos e denúncias de spam. Só vale com a assinatura do Resend sobre o corpo exato. */
export async function POST(req: Request) {
  const segredo = process.env.RESEND_WEBHOOK_SECRET;
  if (!segredo) return new Response(null, { status: 404 });
  const corpo = await req.text();
  if (corpo.length > 500_000) return new Response(null, { status: 413 });
  if (!assinaturaValida(segredo, req.headers, corpo)) return new Response(null, { status: 401 });
  let j; try { j = JSON.parse(corpo); } catch { return new Response(null, { status: 400 }); }
  try {
    for (const e of lerEvento(j, req.headers.get("svix-id")!)) {
      const resultado = await registrarEventoEmail(infra().pool, e);
      // sem o endereço no log: é dado pessoal, e o histórico da administração já o mostra
      console.log(JSON.stringify({ level: "warn", msg: "falha de entrega de e-mail", tipo: e.tipo, resultado, evento: e.evento }));
    }
  } catch (e) {
    // erro faz o provedor reenviar; o mesmo evento não conta duas vezes
    console.error(JSON.stringify({ level: "error", msg: "webhook do Resend", erro: (e as Error).message }));
    return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 200 });
}
