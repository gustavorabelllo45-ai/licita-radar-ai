import { existsSync, readFileSync } from "node:fs";
import type { Analise, ChaveFato } from "@licita/core";

export const FUNCOES = { extracao: "Extração das informações", prazos: "Prazos", documentos: "Documentos obrigatórios", tecnicas: "Exigências técnicas", riscos: "Riscos e penalidades" } as const;
export type Funcao = keyof typeof FUNCOES;
/** `sinais`: expressões que precisam aparecer todas. `ausente`: a informação não existe no edital e a IA não pode trazê-la. */
export interface ItemGabarito { funcao: Funcao; texto: string; pagina: number | null; trecho: string; sinais: string[]; critico: boolean; fato?: ChaveFato; ausente?: boolean }
export interface Gabarito { edital: string; origem: string; itens: ItemGabarito[] }

export const lerGabarito = (id: string): Gabarito | null => {
  const f = new URL(`gabaritos/${id}.json`, import.meta.url);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
};
export const simples = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ");

/** Primeira conferência, por texto. É uma sugestão: a pessoa confirma ou corrige na ficha. */
export function comparar(g: Gabarito, a: Analise): boolean[] {
  const listas = [...a.habilitacao, ...a.documentos, ...a.exigencias_tecnicas, ...a.penalidades, ...a.riscos.map((r) => ({ texto: `${r.titulo}. ${r.texto}` }))].map((x) => simples(x.texto));
  const fatos = Object.values(a.fatos).filter((f) => f.identificado).map((f) => simples(f.texto)), todos = [...listas, ...fatos];
  const tem = (i: ItemGabarito, t: string) => i.sinais.every((s) => new RegExp(s).test(t));
  return g.itens.map((i) => {
    if (i.ausente) return i.fato ? !a.fatos[i.fato].identificado : !a.habilitacao.concat(a.documentos as typeof a.habilitacao).some((x) => tem(i, simples(x.texto)));
    if (i.fato) return a.fatos[i.fato].identificado && tem(i, simples(a.fatos[i.fato].texto));
    return todos.some((t) => tem(i, t));
  });
}
