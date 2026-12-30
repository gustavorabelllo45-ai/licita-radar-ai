/** Contas da matriz de qualidade: precisão com intervalo de Wilson e estimativa por estrato com intervalo por simulação. */
export type Rotulo = "sim" | "parcial" | "nao";
export interface Estrato { populacao: number; vistas: number; sim: number }

export function wilson(k: number, n: number): [number, number] | null {
  if (!n) return null;
  const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), r = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - r) / d), Math.min(1, (c + r) / d)];
}
export function sorteador(semente: number) {
  let s = semente;
  return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
function gama(a: number, r: () => number): number {
  if (a < 1) return gama(a + 1, r) * (1 - r()) ** (1 / a);
  const d = a - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { const x = normal(r), v = (1 + c * x) ** 3; if (v > 0 && Math.log(1 - r()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; }
}
const beta = (a: number, b: number, r: () => number) => { const x = gama(a, r); return x / (x + gama(b, r)); };

/** Fração das relevantes que ficou nos estratos perdidos. O intervalo usa o prior de Jeffreys: zero achado não vira certeza de zero. */
export function perda(vistos: Estrato[], perdidos: Estrato[], r = sorteador(1), voltas = 4000) {
  const total = (l: Estrato[]) => l.reduce((s, e) => s + (e.vistas ? e.populacao * e.sim / e.vistas : 0), 0);
  const a = total(vistos), b = total(perdidos), sim: number[] = [];
  const sorteia = (l: Estrato[]) => l.reduce((s, e) => s + (e.populacao ? e.populacao * beta(e.sim + 0.5, e.vistas - e.sim + 0.5, r) : 0), 0);
  for (let i = 0; i < voltas; i++) { const x = sorteia(vistos), y = sorteia(perdidos); sim.push(y / (x + y)); }
  sim.sort((x, y) => x - y);
  return { relevantes: a + b, perdidas: b, taxa: a + b ? b / (a + b) : null, faixa: [sim[Math.floor(voltas * 0.025)]!, sim[Math.floor(voltas * 0.975)]!] as [number, number] };
}
/** Só letras e números: o leitor limpa marcadores, travessões e quebras de linha do trecho exibido. */
export const nucleo = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const constaNaPagina = (trecho: string, pagina: string) => { const p = nucleo(pagina); return trecho.split("…").map(nucleo).filter(Boolean).every((t) => p.includes(t)); };
