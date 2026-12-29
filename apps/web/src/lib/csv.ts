type Celula = string | number | null | undefined;
/** Planilha para o Excel em português. Texto que começaria uma fórmula é neutralizado: objetos e nomes vêm de terceiros. */
export function csv(nome: string, cabecalho: string[], linhas: Celula[][]) {
  const c = (v: Celula) => { if (v == null) return ""; if (typeof v === "number") return String(v).replace(".", ","); const t = /^[\s]*[=+\-@]/.test(v) ? `'${v}` : v; return `"${t.replace(/\s+/g, " ").replaceAll('"', '""')}"`; };
  return new Response(`\uFEFF${[cabecalho, ...linhas].map((l) => l.map(c).join(";")).join("\r\n")}\r\n`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${nome}.csv"`, "cache-control": "private, no-store" } });
}
