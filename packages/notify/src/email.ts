import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { EnvioErro } from "./erro";

export interface Mensagem { assunto: string; html: string; texto: string; cancelar?: string }
/** Qualquer provedor com SMTP. Fora da máquina local, só envia com TLS. */
export class Email {
  private t: Transporter;
  constructor(private o: { url: string; de: string }) {
    const local = ["localhost", "127.0.0.1"].includes(new URL(o.url).hostname);
    this.t = nodemailer.createTransport({ url: o.url, requireTLS: !local, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000, disableFileAccess: true, disableUrlAccess: true } as SMTPTransport.Options);
  }
  async enviar(para: string, m: Mensagem, id?: string): Promise<string> {
    try {
      const r = await this.t.sendMail({ from: this.o.de, to: { name: "", address: para }, subject: m.assunto, html: m.html, text: m.texto,
        ...(id ? { messageId: `<${id}@${this.o.de.match(/@([^\s>]+)/)?.[1] ?? "localhost"}>` } : {}),
        // cancelamento com um clique, exigido por Gmail e Yahoo de quem envia em volume
        headers: m.cancelar ? { "List-Unsubscribe": `<${m.cancelar}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {} });
      return r.messageId;
    } catch (e) {
      const x = e as Error & { responseCode?: number; code?: string };
      throw new EnvioErro(`SMTP: ${x.message}`, x.responseCode ? x.responseCode < 500 : x.code !== "EAUTH" && x.code !== "EENVELOPE", x.responseCode === 550 && /\b5\.1\.(1|10)\b/.test(x.message));
    }
  }
}
