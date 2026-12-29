export class FonteError extends Error {
  constructor(message: string, readonly tipo: "rede" | "timeout" | "http" | "formato" | "limite", readonly status?: number) { super(message); }
}
export interface HttpOpcoes {
  baseUrl: string; hosts?: string[]; timeoutMs?: number; tentativas?: number; intervaloMs?: number;
  esperaBaseMs?: number; maxBytes?: number; fetch?: typeof fetch; aoTentar?: (info: { url: string; tentativa: number; motivo: string }) => void;
}
const REPETIR = new Set([408, 425, 429, 500, 502, 503, 504]);
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET JSON com espaçamento entre chamadas, repetição com recuo exponencial e tamanho máximo de resposta. */
export class HttpFonte {
  private fila: Promise<void> = Promise.resolve();
  private ultimo = 0;
  private readonly hosts: string[];
  constructor(private readonly o: HttpOpcoes) { this.hosts = o.hosts ?? [new URL(o.baseUrl).host]; }

  private vez(): Promise<void> {
    const minha = this.fila.then(async () => {
      const falta = this.ultimo + (this.o.intervaloMs ?? 300) - Date.now();
      if (falta > 0) await dormir(falta);
      this.ultimo = Date.now();
    });
    this.fila = minha;
    return minha;
  }

  /** `null` quando a fonte responde 204 (sem registros). */
  async json(caminho: string, query: Record<string, string | number | boolean | undefined> = {}): Promise<unknown> {
    const b = await this.pedir(caminho, query, "application/json", this.o.maxBytes ?? 30 * 1024 * 1024);
    if (!b) return null;
    try { return JSON.parse(Buffer.from(b).toString("utf8")); }
    catch { throw new FonteError(`Resposta não é JSON em ${new URL(caminho, this.o.baseUrl).pathname}`, "formato"); }
  }
  /** Arquivo binário, com as mesmas travas de host, redirecionamento e tamanho. */
  async arquivo(url: string, maxBytes: number): Promise<Uint8Array> {
    const b = await this.pedir(url, {}, "*/*", maxBytes);
    if (!b) throw new FonteError("Arquivo vazio", "formato");
    return b;
  }

  private async pedir(caminho: string, query: Record<string, string | number | boolean | undefined>, accept: string, maxBytes: number): Promise<Uint8Array | null> {
    const url = new URL(caminho, this.o.baseUrl);
    if (!this.hosts.includes(url.host)) throw new FonteError(`Host não permitido: ${url.host}`, "rede");
    for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, String(v));
    const tentativas = this.o.tentativas ?? 4;
    for (let n = 1; ; n++) {
      await this.vez();
      let erro: FonteError, espera: number | null = null;
      try {
        const res = await (this.o.fetch ?? fetch)(url, {
          headers: { accept, "user-agent": "LicitaRadar/0.1" },
          // redirecionamento não é seguido: a fonte não pode nos levar a outro host
          redirect: "manual", signal: AbortSignal.timeout(this.o.timeoutMs ?? 90_000),
        });
        if (res.status === 204) return null;
        if (res.ok) return await this.corpo(res, url, maxBytes);
        const trecho = (await res.text()).slice(0, 200);
        erro = new FonteError(`HTTP ${res.status} em ${url.pathname}: ${trecho}`, "http", res.status);
        if (!REPETIR.has(res.status)) throw erro;
        const ra = Number(res.headers.get("retry-after"));
        if (ra > 0) espera = Math.min(ra * 1000, 120_000);
      } catch (e) {
        if (e instanceof FonteError && !(e.status && REPETIR.has(e.status))) throw e;
        const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
        erro = e instanceof FonteError ? e : new FonteError(`${timeout ? "Tempo esgotado" : "Falha de rede"} em ${url.pathname}: ${(e as Error).message}`, timeout ? "timeout" : "rede");
      }
      if (n >= tentativas) throw erro;
      this.o.aoTentar?.({ url: url.href, tentativa: n, motivo: erro.message });
      const base = (this.o.esperaBaseMs ?? 1000) * 2 ** (n - 1);
      await dormir(espera ?? base / 2 + Math.random() * base / 2);
    }
  }

  private async corpo(res: Response, url: URL, max: number): Promise<Uint8Array | null> {
    const partes: Uint8Array[] = [];
    let total = 0;
    for await (const p of res.body ?? []) {
      total += p.length;
      if (total > max) throw new FonteError(`Resposta maior que ${max} bytes em ${url.pathname}`, "limite");
      partes.push(p);
    }
    return total ? Buffer.concat(partes) : null;
  }
}
