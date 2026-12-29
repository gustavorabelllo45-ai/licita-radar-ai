/** Chamada da interface à API. Lança com `campos` quando há erro de validação. */
export async function api<T = unknown>(url: string, metodo: "POST" | "PUT" | "PATCH" | "DELETE", dados?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { method: metodo, headers: { "content-type": "application/json" }, body: JSON.stringify(dados ?? {}) }); }
  catch { throw Object.assign(new Error("Sem conexão. Verifique a internet e tente de novo."), { campos: {} }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.erro ?? "Não foi possível concluir."), { campos: (j.campos ?? {}) as Record<string, string> });
  return j as T;
}
export type ErroForm = Error & { campos: Record<string, string> };
