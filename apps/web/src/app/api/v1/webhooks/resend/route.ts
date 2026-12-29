import { emailDevolvido } from "@licita/db";
import { assinaturaValida, lerEvento } from "@/lib/resend";
import { infra } from "@/lib/server";

/** E-mails devolvidos e denúncias de spam. Só vale com a assinatura do Resend sobre o corpo exato. */
export async function POST(req: Request) {
  const segredo = process.env.RESEND_WEBHOOK_SECRET;
  if (!segredo) return new Response(null, { status: 404 });
  const corpo = await req.text();
  if (corpo.length > 500_000) return new Response(null, { status: 413 });
  if (!assinaturaValida(segredo, req.headers, corpo)) return new Response(null, { status: 401 });
  try {
    let j; try { j = JSON.parse(corpo); } catch { return new Response(null, { status: 400 }); }
    const e = lerEvento(j);
    for (const email of e?.para ?? []) {
      const achou = await emailDevolvido(infra().pool, { email, tipo: e!.tipo, em: e!.em, mensagem: e!.mensagem });
      // sem o endereço no log: é dado pessoal, e o painel do provedor já o mostra
      console.log(JSON.stringify({ level: "warn", msg: e!.tipo === "denuncia" ? "e-mail marcado como spam" : "e-mail devolvido", cadastrado: achou }));
    }
  } catch (e) {
    // erro faz o provedor reenviar; repetir não tem efeito duplicado
    console.error(JSON.stringify({ level: "error", msg: "webhook do Resend", erro: (e as Error).message }));
    return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 200 });
}
