"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ETAPAS, ETAPAS_FINAIS, type Etapa } from "@licita/core";
import { api, type ErroForm } from "@/lib/api";
import { brl, brlCurto, dataHora, numero, restante } from "@/lib/format";

export type Pessoa = { user_id: string; nome: string };
export type CartaoTela = { id: string; opportunity_id: string; etapa: Etapa; responsavel_id: string | null; valor_proposta: number | null; valor_estimado: number | null; objeto: string; orgao_nome: string; uf: string | null; encerramento_propostas: Date | null; situacao: string; score: number | null; tarefas_abertas: number; tarefas_atrasadas: number };
const LISTA = Object.entries(ETAPAS) as [Etapa, string][], final = (e: Etapa) => ETAPAS_FINAIS.includes(e);
/** Depois da proposta enviada, o prazo de envio já não importa. */
const comPrazo = (e: Etapa) => !final(e) && e !== "enviada" && e !== "julgamento";
const Aviso = ({ t }: { t: string }) => t ? <p role="alert" className="rounded-md bg-critico-claro px-3 py-2 text-sm text-critico">{t}</p> : null;

export function Acompanhar({ oportunidade, cartao, edita }: { oportunidade: string; cartao: { id: string; etapa: Etapa } | null; edita: boolean }) {
  const r = useRouter(), [erro, setErro] = useState(""), [ocupado, setOcupado] = useState(false);
  if (cartao) return <Link className="botao" href={`/crm/${cartao.id}`}>No CRM: {ETAPAS[cartao.etapa]}</Link>;
  if (!edita) return null;
  return <><button className="botao" disabled={ocupado} onClick={() => { setOcupado(true); setErro(""); api<{ id: string }>("/api/v1/crm", "POST", { oportunidade }).then((x) => r.push(`/crm/${x.id}`), (e: Error) => { setErro(e.message); setOcupado(false); }); }}>Acompanhar no CRM</button><Aviso t={erro} /></>;
}

export function Quadro({ inicial, totais, pessoas, edita }: { inicial: CartaoTela[]; totais: Partial<Record<Etapa, number>>; pessoas: Pessoa[]; edita: boolean }) {
  const r = useRouter(), [cartoes, setCartoes] = useState(inicial), [arrastando, setArrastando] = useState<string | null>(null), [alvo, setAlvo] = useState<Etapa | null>(null), [erro, setErro] = useState("");
  useEffect(() => setCartoes(inicial), [inicial]);
  const mover = async (id: string, etapa: Etapa) => {
    const c = cartoes.find((x) => x.id === id);
    if (!c || c.etapa === etapa) return;
    setErro(""); setCartoes((l) => l.map((x) => x.id === id ? { ...x, etapa } : x));
    try { await api(`/api/v1/crm/${id}`, "PATCH", { etapa }); r.refresh(); } catch (e) { setCartoes((l) => l.map((x) => x.id === id ? { ...x, etapa: c.etapa } : x)); setErro((e as Error).message); }
  };
  const nome = new Map(pessoas.map((p) => [p.user_id, p.nome]));
  return <div className="space-y-3"><Aviso t={erro} />
    <div className="flex gap-3 overflow-x-auto pb-4" role="list" aria-label="Etapas do CRM">{LISTA.map(([e, t]) => { const l = cartoes.filter((c) => c.etapa === e), soma = l.reduce((s, c) => s + (c.valor_proposta ?? c.valor_estimado ?? 0), 0), total = Math.max(l.length, final(e) ? (totais[e] ?? 0) + l.length - inicial.filter((c) => c.etapa === e).length : 0);
      return <section key={e} role="listitem" aria-label={t} data-etapa={e} className={`flex w-72 shrink-0 flex-col rounded-lg border p-2 ${alvo === e ? "border-marca bg-marca-clara" : "border-linha bg-[#e9edeb]"}`}
        onDragOver={(x) => { if (arrastando) { x.preventDefault(); setAlvo(e); } }} onDragLeave={(x) => { if (!x.currentTarget.contains(x.relatedTarget as Node)) setAlvo(null); }} onDrop={(x) => { x.preventDefault(); setAlvo(null); if (arrastando) void mover(arrastando, e); setArrastando(null); }}>
        <header className="px-2 pb-2 pt-1"><div className="flex items-center justify-between gap-2"><h2 className="text-sm">{t}{e === "vencida" && <span className="font-normal text-suave"> (ganha)</span>}</h2><span className="text-sm font-semibold">{numero(total)}</span></div><p className="text-xs text-suave">{soma ? brlCurto(soma) : "Sem valor"}</p></header>
        <ul className="max-h-[34rem] min-h-24 space-y-2 overflow-y-auto">{l.map((c) => { const p = restante(c.encerramento_propostas); return <li key={c.id} draggable={edita} onDragStart={(x) => { x.dataTransfer.setData("text/plain", c.id); x.dataTransfer.effectAllowed = "move"; setArrastando(c.id); }} onDragEnd={() => { setArrastando(null); setAlvo(null); }}
          className={`cartao p-3 text-sm ${edita ? "cursor-grab" : ""} ${arrastando === c.id ? "opacity-50" : ""}`}>
          <Link href={`/crm/${c.id}`} className="line-clamp-3 font-medium hover:text-marca">{c.objeto}</Link>
          <p className="mt-1 truncate text-suave" title={c.orgao_nome}>{c.orgao_nome}{c.uf && `, ${c.uf}`}</p>
          <p className="mt-2 flex flex-wrap gap-x-3"><span className="font-semibold">{c.valor_proposta ?? c.valor_estimado ? brlCurto((c.valor_proposta ?? c.valor_estimado)!) : "Sem valor"}</span>{c.score != null && <span className="text-suave">Nota {c.score}</span>}</p>
          {c.situacao !== "divulgada" && <p className="mt-1 font-semibold capitalize text-critico">{c.situacao}</p>}
          {comPrazo(e) && <p className={`mt-1 ${p.urgente || p.texto === "Encerrada" ? "font-semibold text-critico" : "text-suave"}`}>{p.texto === "Encerrada" ? "Prazo encerrado" : p.texto}</p>}
          {c.tarefas_abertas > 0 && <p className={`mt-1 ${c.tarefas_atrasadas ? "font-semibold text-critico" : "text-suave"}`}>{c.tarefas_abertas} {c.tarefas_abertas === 1 ? "tarefa aberta" : "tarefas abertas"}{c.tarefas_atrasadas > 0 && `, ${c.tarefas_atrasadas} em atraso`}</p>}
          <p className="mt-1 truncate text-suave">{c.responsavel_id ? nome.get(c.responsavel_id) ?? "Fora da equipe" : "Sem responsável"}</p>
          {edita && <select aria-label={`Mover ${c.objeto}`} className="mt-2 w-full rounded border border-linha bg-papel px-2 py-1 text-xs" value={c.etapa} onChange={(x) => mover(c.id, x.target.value as Etapa)}>{LISTA.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}
        </li>; })}{total > l.length && <li className="px-2 text-xs text-suave">Mostrando as {l.length} mais recentes.</li>}</ul></section>; })}</div></div>;
}
export function FiltroResponsavel({ pessoas, atual }: { pessoas: Pessoa[]; atual: string }) {
  const r = useRouter();
  return <select aria-label="Responsável" className="campo w-auto" value={atual} onChange={(e) => r.push(e.target.value ? `/crm?responsavel=${e.target.value}` : "/crm")}><option value="">Toda a equipe</option>{pessoas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nome}</option>)}</select>;
}

type Ficha = CartaoTela & { motivo: string | null; tarefas: { id: string; titulo: string; vence_em: string | null; lembrete_dias: number; responsavel_id: string | null; concluida_em: Date | null }[]; comentarios: { id: string; user_id: string | null; texto: string; criado_em: Date }[]; atividades: { tipo: string; dados: Record<string, string | number | null>; user_id: string | null; criado_em: Date }[] };
export function FichaCartao({ c, pessoas, eu, edita, hoje }: { c: Ficha; pessoas: Pessoa[]; eu: string; edita: boolean; hoje: string }) {
  const r = useRouter(), [erro, setErro] = useState(""), [ocupado, setOcupado] = useState(false), [marcadas, setMarcadas] = useState<Record<string, boolean>>({}), base = `/api/v1/crm/${c.id}`;
  useEffect(() => setMarcadas({}), [c]);
  const nome = (id: string | null) => id ? pessoas.find((p) => p.user_id === id)?.nome ?? "Pessoa fora da equipe" : "Pessoa fora da equipe";
  const fazer = async (url: string, metodo: "POST" | "PATCH" | "DELETE", d?: unknown) => { setOcupado(true); setErro(""); try { await api(url, metodo, d); r.refresh(); return true; } catch (e) { const x = e as ErroForm; setErro(Object.values(x.campos)[0] ?? x.message); return false; } finally { setOcupado(false); } };
  const dia = (d: string) => d.split("-").reverse().join("/");
  const atividade = (a: Ficha["atividades"][number]) => ({ criado: "adicionou ao CRM", etapa: `moveu de ${ETAPAS[a.dados.de as Etapa]} para ${ETAPAS[a.dados.para as Etapa]}`, responsavel: a.dados.para ? `definiu ${nome(String(a.dados.para))} como responsável` : "tirou o responsável", valor: `alterou o valor da proposta para ${brl(a.dados.para as number | null).toLowerCase().replace("r$", "R$")}`, motivo: "atualizou a observação do resultado", tarefa_criada: `criou a tarefa "${a.dados.titulo}"`, tarefa_feita: `concluiu a tarefa "${a.dados.titulo}"`, tarefa_reaberta: `reabriu a tarefa "${a.dados.titulo}"` } as Record<string, string>)[a.tipo] ?? a.tipo;
  const escolher = (id: string, padrao: string) => <select id={id} name={id} className="campo" defaultValue={padrao} disabled={!edita}><option value="">Sem responsável</option>{pessoas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nome}</option>)}</select>;
  return <div className="space-y-6"><Aviso t={erro} />
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]"><div className="space-y-6">
      <section className="cartao p-4" aria-label="Tarefas"><h2>Tarefas</h2>
        {c.tarefas.length ? <ul className="mt-3 divide-y divide-linha">{c.tarefas.map((t) => { const atrasada = !t.concluida_em && t.vence_em && t.vence_em < hoje; return <li key={t.id} className="flex items-start gap-3 py-3"><input type="checkbox" aria-label={`Concluir ${t.titulo}`} className="mt-1 size-4 accent-marca" checked={marcadas[t.id] ?? !!t.concluida_em} disabled={!edita || ocupado} onChange={async (e) => { const v = e.target.checked; setMarcadas({ [t.id]: v }); if (!await fazer(`${base}/tarefas`, "PATCH", { id: t.id, concluida: v })) setMarcadas({}); }} />
          <div className="min-w-0 flex-1"><p className={t.concluida_em ? "text-suave line-through" : ""}>{t.titulo}</p><p className={`text-sm ${atrasada ? "font-semibold text-critico" : "text-suave"}`}>{t.vence_em ? `${atrasada ? "Venceu" : "Vence"} em ${dia(t.vence_em)}` : "Sem data"}{t.responsavel_id ? `, ${nome(t.responsavel_id)}` : ", sem responsável"}</p></div>
          {edita && <button className="link text-sm" disabled={ocupado} aria-label={`Apagar ${t.titulo}`} onClick={() => fazer(`${base}/tarefas`, "DELETE", { id: t.id })}>Apagar</button>}</li>; })}</ul> : <p className="mt-2 text-suave">Nenhuma tarefa. Comece pelos documentos que o edital exige.</p>}
        {edita && <form className="mt-3 grid gap-3 border-t border-linha pt-4 sm:grid-cols-6" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget, d = new FormData(f); if (await fazer(`${base}/tarefas`, "POST", { titulo: d.get("titulo"), venceEm: d.get("venceEm") || null, responsavel: d.get("tarefa-responsavel") || null, lembreteDias: Number(d.get("lembrete")) })) f.reset(); }}>
          <div className="sm:col-span-6"><label className="rotulo" htmlFor="titulo">Nova tarefa</label><input id="titulo" name="titulo" className="campo" maxLength={200} /></div>
          <div className="sm:col-span-2"><label className="rotulo" htmlFor="venceEm">Vencimento</label><input id="venceEm" name="venceEm" type="date" className="campo" /></div>
          <div className="sm:col-span-2"><label className="rotulo" htmlFor="lembrete">Lembrar</label><select id="lembrete" name="lembrete" className="campo" defaultValue="1"><option value="0">No dia</option><option value="1">1 dia antes</option><option value="3">3 dias antes</option><option value="7">7 dias antes</option></select></div>
          <div className="sm:col-span-2"><label className="rotulo" htmlFor="tarefa-responsavel">Responsável</label>{escolher("tarefa-responsavel", eu)}</div>
          <div className="sm:col-span-6"><button className="botao-2" disabled={ocupado}>Adicionar tarefa</button><p className="mt-2 text-sm text-suave">O lembrete chega ao responsável pelos canais que ele escolheu nos alertas.</p></div></form>}</section>
      <section className="cartao p-4" aria-label="Comentários"><h2>Comentários</h2>
        {edita && <form className="mt-3 space-y-2" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget; if (await fazer(`${base}/comentarios`, "POST", { texto: new FormData(f).get("texto") })) f.reset(); }}><label className="sr-only" htmlFor="texto">Comentário</label><textarea id="texto" name="texto" rows={3} maxLength={5000} className="campo" placeholder="Registre uma decisão ou uma dúvida para a equipe" /><button className="botao-2" disabled={ocupado}>Comentar</button></form>}
        {c.comentarios.length ? <ul className="mt-3 divide-y divide-linha">{c.comentarios.map((x) => <li key={x.id} className="py-3"><p className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{nome(x.user_id)}</span><span className="text-suave">{dataHora(x.criado_em)}</span></p><p className="mt-1 whitespace-pre-wrap break-words">{x.texto}</p>{x.user_id === eu && <button className="link mt-1 text-sm" disabled={ocupado} onClick={() => fazer(`${base}/comentarios`, "DELETE", { id: x.id })}>Apagar</button>}</li>)}</ul> : <p className="mt-3 text-suave">Nenhum comentário.</p>}</section>
    </div><div className="space-y-6">
      <section className="cartao p-4"><h2>Andamento</h2><form key={`${c.etapa}${c.responsavel_id}${c.valor_proposta}${c.motivo}`} className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget), v = d.get("valorProposta"); void fazer(base, "PATCH", { etapa: d.get("etapa"), responsavel: d.get("responsavel") || null, valorProposta: v ? Number(v) : null, motivo: String(d.get("motivo") ?? "") }); }}>
        <div><label className="rotulo" htmlFor="etapa">Etapa</label><select id="etapa" name="etapa" className="campo" defaultValue={c.etapa} disabled={!edita}>{LISTA.map(([k, n]) => <option key={k} value={k}>{k === "vencida" ? `${n} (ganha)` : n}</option>)}</select></div>
        <div><label className="rotulo" htmlFor="responsavel">Responsável</label>{escolher("responsavel", c.responsavel_id ?? "")}</div>
        <div><label className="rotulo" htmlFor="valorProposta">Valor da proposta (R$)</label><input id="valorProposta" name="valorProposta" type="number" min={0} step="0.01" className="campo" defaultValue={c.valor_proposta ?? ""} disabled={!edita} /><p className="mt-1 text-sm text-suave">Estimado pelo órgão: {brl(c.valor_estimado).replace("Não", "não")}</p></div>
        <div><label className="rotulo" htmlFor="motivo">Observação do resultado</label><textarea id="motivo" name="motivo" rows={2} maxLength={500} className="campo" defaultValue={c.motivo ?? ""} disabled={!edita} placeholder="Por que ganhou, perdeu ou descartou" /></div>
        {edita && <button className="botao" disabled={ocupado}>Salvar andamento</button>}</form></section>
      <section className="cartao p-4"><h2>Histórico</h2><ul className="mt-3 space-y-3 text-sm">{c.atividades.map((a, i) => <li key={i}><p><span className="font-medium">{nome(a.user_id)}</span> {atividade(a)}</p><p className="text-suave">{dataHora(a.criado_em)}</p></li>)}</ul></section>
      {edita && <button className="link text-sm" disabled={ocupado} onClick={async () => { if (confirm("Apagar o cartão com tarefas, comentários e histórico? A licitação continua na busca.")) { try { await api(base, "DELETE"); r.push("/crm"); r.refresh(); } catch (e) { setErro((e as Error).message); } } }}>Apagar cartão</button>}
    </div></div></div>;
}
