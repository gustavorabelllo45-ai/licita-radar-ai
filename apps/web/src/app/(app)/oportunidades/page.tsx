import Link from "next/link";
import { filtrosSchema, REGIOES, UFS } from "@licita/core";
import { buscarOportunidades } from "@licita/db";
import { Linha } from "@/components/oportunidade";
import { numero } from "@/lib/format";
import { comSessao, exigirSessao } from "@/lib/server";
export const metadata = { title: "Oportunidades" };
const MODALIDADES = [[6, "Pregão eletrônico"], [7, "Pregão presencial"], [4, "Concorrência eletrônica"], [5, "Concorrência presencial"], [8, "Dispensa"], [12, "Credenciamento"], [9, "Inexigibilidade"]] as const;

export default async function Oportunidades({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await exigirSessao();
  const sp = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v.join(",") : v ?? ""]));
  const lido = filtrosSchema.safeParse(sp);
  const f = lido.success ? lido.data : filtrosSchema.parse({});
  const r = await comSessao(s, (db) => buscarOportunidades(db, f, s.limites.score));
  const paginas = Math.max(1, Math.ceil(r.total / r.porPagina));
  const url = (pagina: number) => `/oportunidades?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v)), pagina: String(pagina) })}`;
  const v = (n: string) => (lido.success ? sp[n] ?? "" : "");
  const extras = ["regiao", "municipio", "orgao", "srp", "valorMin", "valorMax", "publicadoDe", "publicadoAte", "encerraAte"].filter((n) => v(n)).length;
  const Campo = ({ n, t, ...p }: { n: string; t: string } & React.InputHTMLAttributes<HTMLInputElement>) => <div><label className="rotulo" htmlFor={n}>{t}</label><input id={n} name={n} defaultValue={v(n)} className="campo" {...p} /></div>;
  const Escolha = ({ n, t, op, vazio = "Todas" }: { n: string; t: string; op: readonly (readonly [string | number, string])[]; vazio?: string | null }) => <div><label className="rotulo" htmlFor={n}>{t}</label>
    <select id={n} name={n} defaultValue={v(n)} className="campo">{vazio && <option value="">{vazio}</option>}{op.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></div>;
  return <div className="space-y-6">
    <h1>Oportunidades</h1>
    {/* a chave remonta o formulário quando a URL muda, para os campos refletirem o filtro ativo */}
    <form key={JSON.stringify(sp)} className="cartao p-4" role="search">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="sm:col-span-2"><Campo n="q" t="Buscar no objeto ou órgão" type="search" placeholder="Ex.: transporte de cargas" /></div>
        <Escolha n="uf" t="Estado" vazio="Todos" op={UFS.map((u) => [u, u] as const)} />
        <Escolha n="modalidade" t="Modalidade" op={MODALIDADES} />
        <Escolha n="situacao" t="Situação" vazio={null} op={[["abertas", "Abertas"], ["suspensas", "Suspensas"], ["encerradas", "Encerradas"], ["canceladas", "Canceladas"], ["todas", "Todas"]]} />
        {s.limites.score ? <Escolha n="scoreMin" t="Compatibilidade" vazio="Qualquer" op={[[80, "80 ou mais"], [60, "60 ou mais"], [40, "40 ou mais"]]} /> : <div />}
      </div>
      <details className="mt-3" open={extras > 0}><summary className="text-sm font-medium text-marca">Mais filtros{extras ? ` (${extras})` : ""}</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Escolha n="regiao" t="Região" op={REGIOES.map((x) => [x, x] as const)} /><Campo n="municipio" t="Município" /><Campo n="orgao" t="Órgão ou unidade" />
          <Escolha n="srp" t="Registro de preços" vazio="Indiferente" op={[["true", "Sim"], ["false", "Não"]]} />
          <Campo n="valorMin" t="Valor mínimo (R$)" type="number" min={0} step="any" /><Campo n="valorMax" t="Valor máximo (R$)" type="number" min={0} step="any" />
          <Campo n="publicadoDe" t="Publicada a partir de" type="date" /><Campo n="publicadoAte" t="Publicada até" type="date" /><Campo n="encerraAte" t="Encerra até" type="date" />
        </div></details>
      <div className="mt-4 flex flex-wrap items-end gap-3"><button className="botao">Filtrar</button><Link className="botao-2" href="/oportunidades">Limpar</Link>
        <div className="ml-auto flex items-center gap-2"><label htmlFor="ordem" className="text-sm">Ordenar por</label><select id="ordem" name="ordem" defaultValue={v("ordem") || (s.limites.score ? "score" : "prazo")} className="campo w-auto">
          {s.limites.score && <option value="score">Compatibilidade</option>}<option value="prazo">Prazo</option><option value="recentes">Mais recentes</option><option value="valor">Maior valor</option></select></div></div>
    </form>
    {!lido.success && <p role="alert" className="rounded-md bg-alerta-claro px-4 py-3 text-sm text-alerta">Algum filtro é inválido, então a lista abaixo mostra todas as oportunidades abertas.</p>}
    <section className="cartao" aria-label="Resultados">
      <p className="border-b border-linha px-4 py-3 text-sm text-suave">{numero(r.total)} {r.total === 1 ? "licitação encontrada" : "licitações encontradas"}</p>
      {r.itens.length ? <ul className="divide-y divide-linha">{r.itens.map((o) => <Linha key={o.id} o={o} />)}</ul> : <p className="p-6 text-suave">Nenhuma licitação com estes filtros. Tente ampliar a região, a situação ou o prazo.</p>}
    </section>
    {paginas > 1 && <nav aria-label="Paginação" className="flex items-center justify-between text-sm">
      {r.pagina > 1 ? <Link className="botao-2" href={url(r.pagina - 1)}>Anterior</Link> : <span />}<span>Página {r.pagina} de {numero(paginas)}</span>{r.pagina < paginas ? <Link className="botao-2" href={url(r.pagina + 1)}>Próxima</Link> : <span />}</nav>}
  </div>;
}
