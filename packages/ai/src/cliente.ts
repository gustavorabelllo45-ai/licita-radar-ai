import { randomBytes } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { respostaSchema, type Analise, type PaginaLida } from "@licita/core";
import { montarEntrada, SISTEMA } from "./prompt";
import { verificar } from "./verificar";

export class AnaliseErro extends Error {
  constructor(message: string, readonly tipo: "recusada" | "formato" | "tamanho" | "configuracao" | "api", readonly repetir: boolean, public uso?: Uso) { super(message); }
}
export interface Uso { modelo: string; entrada: number; saida: number; custoUsd: number | null }
export interface ResultadoIa { analise: Analise; uso: Uso }

/** US$ por milhão de tokens [entrada, saída]; referência de dez/2026. Modelo fora da lista fica sem custo estimado. */
const PRECOS: Record<string, [number, number]> = { "claude-opus-5-6": [4, 20], "claude-opus-5-5": [4, 20], "claude-opus-5": [5, 25], "claude-opus-4-8": [5, 25], "claude-sonnet-5-6": [2, 10], "claude-sonnet-5-5": [2, 10], "claude-sonnet-5": [2, 10] };
export const custo = (modelo: string, entrada: number, saida: number) => {
  if (modelo === "claude-haiku-5-5") { const [e, s] = entrada > 100_000 ? [0.5, 2.5] : [0.1, 0.5]; return (entrada * e! + saida * s!) / 1e6; }
  const p = PRECOS[modelo];
  return p ? (entrada * p[0] + saida * p[1]) / 1e6 : null;
};

export interface OpcoesIa { modelo: string; maxCaracteres: number; apiKey?: string; baseURL?: string; maxRetries?: number }

export class LicitaAi {
  private readonly cliente: Anthropic;
  constructor(private readonly o: OpcoesIa) { this.cliente = new Anthropic({ apiKey: o.apiKey, authToken: null, baseURL: o.baseURL, maxRetries: o.maxRetries ?? 3 }); }

  /** Corta pelo fim se passar do limite de custo; o que ficou de fora aparece em `paginasTotal`. */
  async analisar(paginas: (PaginaLida & { documento: string })[]): Promise<ResultadoIa> {
    let total = 0;
    const cabem = paginas.filter((p) => p.texto.trim()).filter((p) => (total += p.texto.length) <= this.o.maxCaracteres);
    if (!cabem.length) throw new AnaliseErro("Os documentos não têm texto legível.", "tamanho", false);
    const uso: Uso = { modelo: this.o.modelo, entrada: 0, saida: 0, custoUsd: 0 };
    for (let tentativa = 1; ; tentativa++) {
      const m = await this.pedir(montarEntrada(cabem, randomBytes(6).toString("hex")));
      // resposta descartada também é cobrada
      const u = m.usage, entrada = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), c = custo(m.model, entrada, u.output_tokens);
      uso.modelo = m.model; uso.entrada += entrada; uso.saida += u.output_tokens; uso.custoUsd = c == null || uso.custoUsd == null ? null : uso.custoUsd + c;
      if (m.stop_reason === "refusal") throw new AnaliseErro("O modelo recusou a análise deste documento.", "recusada", false, uso);
      if (m.stop_reason === "max_tokens") throw new AnaliseErro("A resposta passou do tamanho máximo.", "tamanho", false, uso);
      const texto = m.content.filter((b) => b.type === "text").at(-1)?.text ?? "";
      const lido = m.stop_reason === "end_turn" ? respostaSchema.safeParse(tentarJson(texto)) : null;
      if (!lido?.success) {
        if (tentativa < 2) continue;
        throw new AnaliseErro("A resposta veio fora do formato esperado.", "formato", true, uso);
      }
      return { analise: { ...verificar(lido.data, cabem), paginasTotal: paginas.length }, uso };
    }
  }

  private async pedir(conteudo: string) {
    try {
      return await this.cliente.beta.messages.stream({
        model: this.o.modelo, max_tokens: 40_000, system: SISTEMA,
        // sem ferramentas: um edital malicioso não tem o que acionar
        messages: [{ role: "user", content: conteudo }],
        output_config: { effort: "medium", format: zodOutputFormat(respostaSchema) },
        // Haiku não tem substituto do lado do servidor
        ...(this.o.modelo.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
      }).finalMessage();
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AnaliseErro("Chave da API de IA recusada.", "configuracao", false);
      if (e instanceof Anthropic.BadRequestError || e instanceof Anthropic.NotFoundError) throw new AnaliseErro(`Pedido recusado pela API de IA: ${e.message.slice(0, 300)}`, "configuracao", false);
      if (e instanceof Anthropic.APIError) throw new AnaliseErro(`API de IA indisponível (${e.status ?? "rede"}).`, "api", true);
      if (e instanceof SyntaxError || (e instanceof Anthropic.AnthropicError)) throw new AnaliseErro("A resposta veio incompleta.", "formato", true);
      throw e;
    }
  }
}
const tentarJson = (s: string): unknown => { try { return JSON.parse(s); } catch { return null; } };
