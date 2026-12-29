"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CONSENTIMENTO_WHATSAPP, TIPOS_ALERTA, type Preferencias, type TipoAlerta } from "@licita/core";
import { api, type ErroForm } from "@/lib/api";

const UFS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(" ");
const MODALIDADES: [number, string][] = [[6, "Pregão eletrônico"], [8, "Dispensa"], [4, "Concorrência eletrônica"], [5, "Concorrência presencial"], [7, "Pregão presencial"], [12, "Credenciamento"]];

/** Abrir a licitação conta como leitura. Fica no cliente porque o Next pode pré-carregar a página sem ninguém abrir. */
export function MarcarLidos({ ids }: { ids: string[] }) {
  const r = useRouter(), k = ids.join();
  useEffect(() => { api("/api/v1/alertas/lidos", "POST", { ids: k.split(",") }).then(() => r.refresh(), () => {}); }, [k, r]);
  return null;
}
export function LerTodos() {
  const r = useRouter(), [erro, setErro] = useState("");
  return <div><button className="botao-2" onClick={() => api("/api/v1/alertas/lidos", "POST", { ids: null }).then(() => r.refresh(), (e: Error) => setErro(e.message))}>Marcar todos como lidos</button>{erro && <p role="alert" className="mt-1 text-sm text-critico">{erro}</p>}</div>;
}

const bloco = (t: string, d: string, filhos: React.ReactNode) => <section className="cartao grid gap-4 p-4 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8 lg:p-6"><div><h2>{t}</h2><p className="mt-1 text-sm text-suave">{d}</p></div><div className="grid content-start gap-4 sm:grid-cols-2">{filhos}</div></section>;
const horas = (de: number, ate: number) => Array.from({ length: ate - de + 1 }, (_, i) => de + i);
type Zap = { telefone: string; confirmado: boolean; aguardando: boolean } | null;

export function FormAlertas({ inicial, email, whatsapp, canais, demo, planoWhatsapp, comScore }: { inicial: Preferencias; email: { endereco: string; confirmado: boolean; devolvido: boolean }; whatsapp: Zap; canais: { email: boolean; whatsapp: boolean }; demo: boolean; planoWhatsapp: boolean; comScore: boolean }) {
  const [p, setP] = useState(inicial), [erro, setErro] = useState<ErroForm | null>(null), [estado, setEstado] = useState<"" | "salvando" | "salvo">("");
  const muda = (x: Partial<Preferencias>) => { setP({ ...p, ...x }); setEstado(""); };
  const alterna = <T,>(l: T[], v: T) => l.includes(v) ? l.filter((x) => x !== v) : [...l, v];
  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setEstado("salvando"); setErro(null);
    try { await api("/api/v1/alertas/preferencias", "PUT", p); setEstado("salvo"); } catch (x) { setErro(x as ErroForm); setEstado(""); }
  }
  const msg = (n: string) => erro?.campos[n] && <p id={`${n}-d`} className="mt-1 text-sm text-critico">{erro.campos[n]}</p>;
  const hora = (n: "horaResumo" | "horaInicio" | "horaFim", t: string, de: number, ate: number) => <div><label className="rotulo" htmlFor={n}>{t}</label><select id={n} className="campo" value={p[n]} aria-invalid={!!erro?.campos[n]} aria-describedby={erro?.campos[n] ? `${n}-d` : undefined} onChange={(e) => muda({ [n]: Number(e.target.value) })}>{horas(de, ate).map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}</select>{msg(n)}</div>;
  const caixa = (t: string, v: boolean, f: (v: boolean) => void, d?: boolean) => <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-marca" checked={v} disabled={d} onChange={(e) => f(e.target.checked)} />{t}</label>;
  const botao = (k: string | number, t: string, a: boolean, f: () => void, c = "") => <button key={k} type="button" aria-pressed={a} onClick={f} className={`h-9 rounded-md border text-sm font-medium ${c} ${a ? "border-marca bg-marca text-white" : "border-[#8b9994] bg-papel hover:bg-fundo"}`}>{t}</button>;
  return <div className="space-y-4">
    {demo && <p className="rounded-md bg-alerta-claro px-3 py-2 text-sm text-alerta">A conta de demonstração mostra os alertas na tela, mas não envia mensagens.</p>}
    {bloco("Seus contatos", "Só enviamos para contatos que você confirmou.", <div className="space-y-6 sm:col-span-2"><ContatoEmail {...email} disponivel={canais.email} demo={demo} /><ContatoWhatsapp inicial={whatsapp} disponivel={canais.whatsapp} demo={demo} plano={planoWhatsapp} /></div>)}
    <form onSubmit={salvar} className="space-y-4" noValidate>
      {bloco("Por onde receber", "Os alertas sempre aparecem na plataforma.", <div className="space-y-2 sm:col-span-2">{caixa("E-mail", p.email, (v) => muda({ email: v }))}{caixa("WhatsApp", p.whatsapp, (v) => muda({ whatsapp: v }), !planoWhatsapp)}</div>)}
      {bloco("O que avisar", "Suspensões e retificações chegam também para licitações que já avisamos.", <div className="space-y-2 sm:col-span-2">{(Object.entries(TIPOS_ALERTA) as [TipoAlerta, string][]).map(([k, t]) => <div key={k}>{caixa(t, p.tipos.includes(k), () => muda({ tipos: alterna(p.tipos, k) }))}</div>)}</div>)}
      {bloco("Quando", "Horário de Brasília.", <><div><label className="rotulo" htmlFor="frequencia">Frequência</label><select id="frequencia" className="campo" value={p.frequencia} onChange={(e) => muda({ frequencia: e.target.value as Preferencias["frequencia"] })}><option value="diario">Um resumo por dia</option><option value="imediato">Assim que surgir</option></select></div>
        {p.frequencia === "diario" ? hora("horaResumo", "Hora do resumo", 0, 23) : <div />}{hora("horaInicio", "Receber a partir de", 0, 23)}{hora("horaFim", "Até", 1, 24)}
        <div className="space-y-2 sm:col-span-2">{p.frequencia === "diario" && caixa("Avisar na hora sobre suspensão, mudança de prazo e prazo perto do fim", p.urgentesNaHora, (v) => muda({ urgentesNaHora: v }))}{caixa("Receber também no fim de semana", p.fimDeSemana, (v) => muda({ fimDeSemana: v }))}</div></>)}
      {bloco("Quais licitações", "Sem estado ou modalidade marcados, valem todos.", <><div><label className="rotulo" htmlFor="scoreMinimo">Compatibilidade mínima</label><select id="scoreMinimo" className="campo" value={p.scoreMinimo} onChange={(e) => muda({ scoreMinimo: Number(e.target.value) })}>{[...new Set([40, 60, 70, 80, 90, p.scoreMinimo])].sort((a, b) => a - b).map((v) => <option key={v} value={v}>{comScore ? `Nota ${v} ou mais` : v === 40 ? "Ampla (40)" : v === 60 ? "Boa (60)" : `Alta (${v})`}</option>)}</select></div>
        <div><label className="rotulo" htmlFor="diasUrgencia">Prazo perto do fim</label><select id="diasUrgencia" className="campo" value={p.diasUrgencia} onChange={(e) => muda({ diasUrgencia: Number(e.target.value) })}>{horas(1, 15).map((v) => <option key={v} value={v}>{v === 1 ? "1 dia antes" : `${v} dias antes`}</option>)}</select></div>
        <div><label className="rotulo" htmlFor="valorMinimo">Valor mínimo (R$)</label><input id="valorMinimo" type="number" min={0} step="any" className="campo" value={p.valorMinimo ?? ""} aria-describedby="valorMinimo-a" onChange={(e) => muda({ valorMinimo: e.target.value === "" ? null : Number(e.target.value) })} /><p id="valorMinimo-a" className="mt-1 text-sm text-suave">Licitações sem valor informado continuam aparecendo.</p>{msg("valorMinimo")}</div>
        <div role="group" aria-label="Estados" className="flex flex-wrap gap-1.5 sm:col-span-2">{UFS.map((u) => botao(u, u, p.estados.includes(u as never), () => muda({ estados: alterna(p.estados as string[], u) as Preferencias["estados"] }), "w-11"))}</div>
        <div role="group" aria-label="Modalidades" className="flex flex-wrap gap-1.5 sm:col-span-2">{MODALIDADES.map(([k, t]) => botao(k, t, p.modalidades.includes(k), () => muda({ modalidades: alterna(p.modalidades, k) }), "px-3"))}</div></>)}
      <div className="sticky bottom-0 flex flex-wrap items-center gap-4 border-t border-linha bg-fundo py-3"><button className="botao" disabled={estado === "salvando"}>{estado === "salvando" ? "Salvando…" : "Salvar preferências"}</button><p role="status" className={`text-sm ${erro ? "text-critico" : "text-suave"}`}>{erro?.message ?? (estado === "salvo" ? "Preferências salvas." : "")}</p></div>
    </form>
  </div>;
}

const Situacao = ({ ok, t }: { ok: boolean; t: string }) => <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${ok ? "bg-marca-clara text-marca-escura" : "bg-alerta-claro text-alerta"}`}>{t}</span>;
function ContatoEmail({ endereco, confirmado, devolvido, disponivel, demo }: { endereco: string; confirmado: boolean; devolvido: boolean; disponivel: boolean; demo: boolean }) {
  const [m, setM] = useState<{ t: string; erro?: boolean } | null>(null);
  return <div><p className="flex flex-wrap items-center gap-2"><span className="font-medium">E-mail</span><span className="break-all">{endereco}</span><Situacao ok={confirmado} t={confirmado ? "Confirmado" : devolvido ? "Devolvido" : "Não confirmado"} /></p>
    {devolvido && <p className="mt-1 text-sm text-critico">Este endereço devolveu nossas mensagens, então paramos de enviar alertas para ele. Confira se a caixa existe e peça um novo link. Se o link não chegar, fale com o suporte.</p>}
    {!confirmado && !demo && (disponivel ? <button type="button" className="botao-2 mt-2" onClick={() => api("/api/v1/auth/reenviar-confirmacao", "POST").then(() => setM({ t: "Enviamos o link. Confira também a caixa de spam." }), (e: Error) => setM({ t: e.message, erro: true }))}>Enviar link de confirmação</button> : <p className="mt-1 text-sm text-suave">O envio de e-mails ainda não foi configurado nesta instalação.</p>)}
    <p role="status" className={`mt-1 text-sm ${m?.erro ? "text-critico" : "text-suave"}`}>{m?.t}</p></div>;
}
function ContatoWhatsapp({ inicial, disponivel, demo, plano }: { inicial: Zap; disponivel: boolean; demo: boolean; plano: boolean }) {
  const r = useRouter(), [z, setZ] = useState(inicial), [tel, setTel] = useState(""), [aceito, setAceito] = useState(false), [codigo, setCodigo] = useState(""), [erro, setErro] = useState<ErroForm | null>(null), [ocupado, setOcupado] = useState(false);
  const fazer = async (fn: () => Promise<void>) => { setOcupado(true); setErro(null); try { await fn(); r.refresh(); } catch (x) { setErro(x as ErroForm); } setOcupado(false); };
  const pronto = !demo && plano && disponivel;
  return <div className="space-y-2"><p className="flex flex-wrap items-center gap-2"><span className="font-medium">WhatsApp</span>{z && <span>{z.telefone.replace(/^55(\d\d)(\d+)(\d{4})$/, "($1) $2-$3")}</span>}{z && <Situacao ok={z.confirmado} t={z.confirmado ? "Confirmado" : "Falta o código"} />}</p>
    {!plano ? <p className="text-sm text-suave">Disponível nos planos Pro e Premium.</p> : !demo && !disponivel && <p className="text-sm text-suave">O envio por WhatsApp ainda não foi configurado nesta instalação.</p>}
    {pronto && !z && <div className="max-w-md space-y-3"><div><label className="rotulo" htmlFor="telefone">Celular com DDD</label><input id="telefone" type="tel" autoComplete="tel-national" className="campo" value={tel} onChange={(e) => setTel(e.target.value)} aria-invalid={!!erro?.campos.telefone} /></div>
      <label className="flex gap-2 text-sm"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-marca" checked={aceito} onChange={(e) => setAceito(e.target.checked)} />{CONSENTIMENTO_WHATSAPP.texto}</label>
      <button type="button" className="botao-2" disabled={ocupado} onClick={() => fazer(async () => { await api("/api/v1/alertas/whatsapp", "POST", { telefone: tel, consentimento: aceito }); const d = tel.replace(/\D/g, "").replace(/^0+/, ""); setZ({ telefone: d.length === 11 ? `55${d}` : d, confirmado: false, aguardando: true }); })}>Receber código</button></div>}
    {pronto && z && !z.confirmado && <div className="flex max-w-md flex-wrap items-end gap-2"><div className="min-w-40 flex-1"><label className="rotulo" htmlFor="codigo">Código de 6 números</label><input id="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="campo" value={codigo} onChange={(e) => setCodigo(e.target.value)} aria-invalid={!!erro?.campos.codigo} /></div>
      <button type="button" className="botao-2" disabled={ocupado} onClick={() => fazer(async () => { await api("/api/v1/alertas/whatsapp/confirmar", "POST", { codigo }); setZ({ ...z, confirmado: true }); })}>Confirmar</button></div>}
    {z && <button type="button" className="link text-sm" disabled={ocupado} onClick={() => fazer(async () => { await api("/api/v1/alertas/whatsapp/remover", "POST"); setZ(null); setCodigo(""); setAceito(false); })}>{z.confirmado ? "Remover número e parar de receber" : "Usar outro número ou pedir novo código"}</button>}
    {erro && <p role="alert" className="text-sm text-critico">{Object.values(erro.campos)[0] ?? erro.message}</p>}</div>;
}
