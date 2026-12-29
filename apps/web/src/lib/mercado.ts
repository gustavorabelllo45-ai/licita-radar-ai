import "server-only";
import { mercadoSchema, type FiltroMercado } from "@licita/core";
import { lerPerfil, type Cobertura, type Db, type Recorte, type Sessao } from "@licita/db";
import { ErroApi } from "@/lib/server";

const inicio = (meses: number) => { const d = new Date(Date.now() - 3 * 36e5); d.setUTCMonth(d.getUTCMonth() - meses); return d.toISOString().slice(0, 10); };
/** Sem busca, órgão ou fornecedor, o recorte vem do que a empresa cadastrou que vende. */
export async function recorteDe(db: Db, tenant: string, f: FiltroMercado): Promise<{ r: Recorte; doPerfil: boolean }> {
  const base: Recorte = { de: inicio(f.meses), ...(f.uf && { ufs: [f.uf] }), ...(f.orgao && { orgao: f.orgao }), ...(f.fornecedor && { fornecedor: f.fornecedor }) };
  if (f.q) return { r: { ...base, termos: f.q.split(",").map((x) => x.trim()).filter(Boolean) }, doPerfil: false };
  if (f.orgao || f.fornecedor) return { r: base, doPerfil: false };
  const { dados: p } = await lerPerfil(db, tenant);
  return { r: { ...base, termos: termosDoPerfil(p), excluir: p.termosExcluidos ?? [] }, doPerfil: true };
}
export const termosDoPerfil = (p: { servicos?: string[]; produtos?: string[]; palavrasChave?: string[] }) => [...new Set([...(p.servicos ?? []), ...(p.produtos ?? []), ...(p.palavrasChave ?? [])])];
export const lerFiltro = (sp: Record<string, unknown>) => mercadoSchema.safeParse(sp);
export function exigirInteligencia(s: Sessao) { if (!s.limites.inteligencia) throw new ErroApi(403, "A inteligência comercial faz parte do plano Premium."); }
/** Meses com dias não coletados: comparar o total deles com um mês inteiro induziria a erro. */
export function mesCompleto(c: Cobertura, mes: string, de: string) {
  if (c.demo) return true;
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return mes > de.slice(0, 7) && (c.por_mes[mes] ?? 0) >= new Date(Date.UTC(a, m, 0)).getUTCDate();
}
