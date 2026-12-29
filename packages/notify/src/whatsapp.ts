import { EnvioErro } from "./erro";

export interface ParametrosAlerta { nome: string; resumo: string; destaque: string; orgao: string; prazo: string }
/** Limites de vazão da Meta: vale tentar de novo mais tarde. */
const PASSAGEIROS = new Set([4, 80007, 130429, 131056]);
/** A Meta recusa parâmetro vazio, com quebra de linha, tabulação ou espaços seguidos. */
export const parametro = (s: string, max: number) => { const t = s.replace(/\s+/g, " ").trim() || "não informado"; return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t; };
const texto = (t: string) => ({ type: "text", text: t });

/** WhatsApp Cloud API oficial. Mensagem iniciada pela empresa só sai por modelo aprovado pela Meta. */
export class WhatsApp {
  constructor(private o: { url: string; token: string; numeroId: string; modeloAlerta: string; modeloCodigo: string; timeoutMs?: number }) {}
  alerta(para: string, p: ParametrosAlerta) {
    return this.modelo(para, this.o.modeloAlerta, [{ type: "body", parameters: [texto(parametro(p.nome, 40)), texto(parametro(p.resumo, 200)), texto(parametro(p.destaque, 300)), texto(parametro(p.orgao, 120)), texto(parametro(p.prazo, 60))] }]);
  }
  codigo(para: string, codigo: string) {
    return this.modelo(para, this.o.modeloCodigo, [{ type: "body", parameters: [texto(codigo)] }, { type: "button", sub_type: "url", index: "0", parameters: [texto(codigo)] }]);
  }
  private async modelo(para: string, name: string, components: unknown[]): Promise<string> {
    let r: Response;
    try {
      r = await fetch(`${this.o.url}/${encodeURIComponent(this.o.numeroId)}/messages`, { method: "POST", redirect: "error", signal: AbortSignal.timeout(this.o.timeoutMs ?? 20_000),
        headers: { authorization: `Bearer ${this.o.token}`, "content-type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: para, type: "template", template: { name, language: { code: "pt_BR" }, components } }) });
    } catch (e) {
      // sem resposta não dá para saber se saiu; repetir poderia duplicar uma mensagem paga
      throw new EnvioErro(`WhatsApp sem resposta: ${(e as Error).message}`, false);
    }
    const j = await r.json().catch(() => null) as { messages?: { id?: string }[]; error?: { code?: number; message?: string } } | null;
    const id = j?.messages?.[0]?.id;
    if (r.ok && id) return id;
    throw new EnvioErro(`WhatsApp ${r.status}: ${j?.error?.code ?? ""} ${j?.error?.message ?? "resposta inesperada"}`.trim(), r.status === 429 || PASSAGEIROS.has(j?.error?.code ?? 0));
  }
}
