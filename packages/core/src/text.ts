export const normalizar = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const VAZIAS = new Set(
  "a o as os e ou de da do das dos em na no nas nos para por com sem ao aos um uma servico servicos empresa contratacao prestacao especializada".split(" "),
);

/** Radical simples: resolve plural e gênero, suficiente para casar termos curtos com o objeto. */
export function radical(t: string): string {
  let r = t.replace(/(oes|aes)$/, "ao").replace(/ais$/, "al").replace(/eis$/, "el").replace(/ns$/, "m");
  if (r.length > 3) r = r.replace(/s$/, "");
  if (r.length > 4) r = r.replace(/[aoe]$/, "");
  return r;
}

export const termos = (s: string) => normalizar(s).split(" ").filter((t) => t && !VAZIAS.has(t)).map(radical);

/** Como `termos`, mas guarda a pontuação de lista como PAUSA: "transporte, carga e descarga" não é "transporte de carga". */
export const PAUSA = ",";
export const termosComPausa = (s: string) => s.split(/[,;:()]/).map(termos).filter((x) => x.length).flatMap((x, i) => (i ? [PAUSA, ...x] : x));
