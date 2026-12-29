import { normalizar, type Diferencas, type PaginaLida } from "@licita/core";

/** Tira linhas repetidas na maioria das páginas (cabeçalho, rodapé, carimbo de assinatura). A primeira página fica intacta. */
export function semRepetidas(paginas: PaginaLida[]): PaginaLida[] {
  if (paginas.length < 4) return paginas;
  const chave = (l: string) => normalizar(l).replace(/\d+/g, "#");
  const n = new Map<string, number>();
  for (const p of paginas) for (const k of new Set(p.texto.split("\n").map(chave))) if (k) n.set(k, (n.get(k) ?? 0) + 1);
  const repetida = new Set([...n].filter(([, q]) => q >= paginas.length * 0.6).map(([k]) => k));
  return paginas.map((p, i) => (i === 0 ? p : { ...p, texto: p.texto.split("\n").filter((l) => !repetida.has(chave(l))).join("\n").replace(/\n{3,}/g, "\n\n") }));
}

const frases = (paginas: PaginaLida[]) => semRepetidas(paginas).map((p) => p.texto).join(" ").replace(/\s+/g, " ").split(/(?<=[a-zà-ú)][.;:]) +/).filter((f) => normalizar(f).length > 12);
const RELEVANTE = /\d{1,2}\/\d{1,2}\/\d{2,4}|r\$|\d+ ?%|prazo|habilita|atestado|garantia|multa|sess[aã]o|vig[eê]ncia|valor|quantidade/i;

/** O que entrou e saiu do texto entre versões. Frases com data, valor ou exigência vêm primeiro. */
export function comparar(antes: PaginaLida[], depois: PaginaLida[], max = 30): Diferencas {
  const a = frases(antes), d = frases(depois);
  const chave = (f: string) => normalizar(f);
  const ka = new Set(a.map(chave)), kd = new Set(d.map(chave));
  const ordenar = (l: string[]) => [...l.filter((f) => RELEVANTE.test(f)), ...l.filter((f) => !RELEVANTE.test(f))].slice(0, max).map((f) => f.trim().slice(0, 500));
  const incluidos = d.filter((f) => !ka.has(chave(f))), removidos = a.filter((f) => !kd.has(chave(f)));
  return { incluidos: ordenar(incluidos), removidos: ordenar(removidos), totalIncluidos: incluidos.length, totalRemovidos: removidos.length, semelhanca: d.length ? Math.round((1 - incluidos.length / d.length) * 100) : 0 };
}
