"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PAPEIS, type Papel } from "@licita/core";
import { api, type ErroForm } from "@/lib/api";

const Moldura = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => <main className="grid min-h-dvh place-items-center p-6"><div className="cartao w-full max-w-md space-y-4 p-6"><p className="font-semibold text-marca">Licita Radar AI</p><h1>{titulo}</h1>{children}</div></main>;
/** O token vem depois do "#": não chega a logs, proxies nem ao cabeçalho Referer. */
const useToken = () => { const [t, setT] = useState<string | null>(null); useEffect(() => setT(new URLSearchParams(location.hash.slice(1)).get("t") ?? ""), []); return t; };
const Erro = ({ e }: { e: ErroForm | null }) => e && <p role="alert" className="rounded-md bg-critico-claro px-3 py-2 text-sm text-critico">{Object.values(e.campos)[0] ?? e.message}</p>;

export function RecuperarSenha() {
  const [estado, setEstado] = useState<"" | "enviando" | "ok">(""), [erro, setErro] = useState<ErroForm | null>(null);
  if (estado === "ok") return <Moldura titulo="Confira seu e-mail"><p>Se houver uma conta com esse endereço, enviamos um link para criar nova senha. Ele vale por 1 hora.</p><p className="text-sm text-suave">Não chegou em alguns minutos? Veja a caixa de spam.</p><Link className="link text-sm" href="/entrar">Voltar para entrar</Link></Moldura>;
  return <Moldura titulo="Recuperar senha"><form className="space-y-4" noValidate onSubmit={async (e) => { e.preventDefault(); const email = new FormData(e.currentTarget).get("email"); setEstado("enviando"); setErro(null); try { await api("/api/v1/auth/recuperar", "POST", { email }); setEstado("ok"); } catch (x) { setErro(x as ErroForm); setEstado(""); } }}>
    <Erro e={erro} /><div><label className="rotulo" htmlFor="email">E-mail da conta</label><input id="email" name="email" type="email" autoComplete="email" className="campo" /></div><button className="botao w-full" disabled={estado === "enviando"}>Enviar link</button><Link className="link text-sm" href="/entrar">Voltar para entrar</Link></form></Moldura>;
}
export function RedefinirSenha() {
  const t = useToken(), [ok, setOk] = useState(false), [erro, setErro] = useState<ErroForm | null>(null);
  if (ok) return <Moldura titulo="Senha alterada"><p>Encerramos as sessões abertas. Entre com a nova senha.</p><Link className="botao" href="/entrar">Entrar</Link></Moldura>;
  if (t === "") return <Moldura titulo="Link incompleto"><p>Abra o link direto do e-mail ou peça outro.</p><Link className="link" href="/recuperar-senha">Pedir novo link</Link></Moldura>;
  return <Moldura titulo="Criar nova senha"><form className="space-y-4" noValidate onSubmit={async (e) => { e.preventDefault(); const senha = new FormData(e.currentTarget).get("senha"); setErro(null); try { await api("/api/v1/auth/redefinir", "POST", { token: t, senha }); history.replaceState(null, "", location.pathname); setOk(true); } catch (x) { setErro(x as ErroForm); } }}>
    <Erro e={erro} /><div><label className="rotulo" htmlFor="senha">Nova senha</label><input id="senha" name="senha" type="password" autoComplete="new-password" className="campo" aria-describedby="senha-d" /><p id="senha-d" className="mt-1 text-sm text-suave">Ao menos 12 caracteres.</p></div><button className="botao w-full">Salvar senha</button>{erro && <Link className="link text-sm" href="/recuperar-senha">Pedir novo link</Link>}</form></Moldura>;
}
/** Pede um clique: leitores automáticos de e-mail abrem links e não podem confirmar nem cancelar por ninguém. */
export function AcaoDoLink({ acao }: { acao: "confirmar" | "cancelar" }) {
  const t = useToken(), [ok, setOk] = useState(false), [erro, setErro] = useState<ErroForm | null>(null), c = acao === "confirmar";
  if (ok) return <Moldura titulo={c ? "E-mail confirmado" : "Pronto, sem mais e-mails"}><p>{c ? "Você já pode receber os alertas de licitações." : "Você não receberá mais alertas por e-mail. Eles continuam na plataforma, e dá para reativar nas preferências."}</p><Link className="botao" href="/alertas/preferencias">{c ? "Escolher meus alertas" : "Ver preferências"}</Link></Moldura>;
  return <Moldura titulo={c ? "Confirmar e-mail" : "Parar de receber e-mails"}><p>{t === "" ? "O link está incompleto. Abra direto do e-mail." : c ? "Confirme que este endereço é seu para receber os alertas." : "Você deixará de receber alertas de licitações por e-mail, inclusive avisos de prazo e suspensão."}</p><Erro e={erro} />
    {t !== "" && <button className="botao" disabled={!t} onClick={() => { setErro(null); api(c ? "/api/v1/auth/confirmar-email" : `/api/v1/alertas/cancelar?t=${encodeURIComponent(t!)}`, "POST", { token: t }).then(() => setOk(true), (e: ErroForm) => setErro(e)); }}>{c ? "Confirmar" : "Parar de receber"}</button>}</Moldura>;
}
export function AceitarConvite() {
  const t = useToken(), [c, setC] = useState<{ empresa: string; email: string; papel: Papel; tem_conta: boolean } | null>(null), [erro, setErro] = useState<ErroForm | null>(null), [enviando, setEnviando] = useState(false);
  useEffect(() => { if (t) api<NonNullable<typeof c>>("/api/v1/convite", "POST", { token: t }).then(setC, setErro); }, [t]);
  if (!c) return <Moldura titulo="Convite"><Erro e={erro} />{t === "" ? <p>O link está incompleto. Abra direto do e-mail.</p> : !erro && <p role="status" className="text-suave">Carregando…</p>}</Moldura>;
  return <Moldura titulo={`Entrar na equipe de ${c.empresa}`}><p>Você entrará como {PAPEIS[c.papel].toLowerCase()} com o e-mail <span className="break-all font-medium">{c.email}</span>.</p>
    <form className="space-y-4" noValidate onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setEnviando(true); setErro(null); try { await api("/api/v1/convite", "POST", { token: t, senha: f.get("senha"), ...(!c.tem_conta && { nome: f.get("nome"), termos: f.get("termos") === "on" }) }); window.location.assign("/painel"); } catch (x) { setErro(x as ErroForm); setEnviando(false); } }}>
      <Erro e={erro} />{!c.tem_conta && <div><label className="rotulo" htmlFor="nome">Seu nome</label><input id="nome" name="nome" autoComplete="name" className="campo" /></div>}
      <div><label className="rotulo" htmlFor="senha">{c.tem_conta ? "Sua senha atual" : "Crie uma senha"}</label><input id="senha" name="senha" type="password" autoComplete={c.tem_conta ? "current-password" : "new-password"} className="campo" aria-describedby="senha-d" /><p id="senha-d" className="mt-1 text-sm text-suave">{c.tem_conta ? "Você já tem conta com este e-mail." : "Ao menos 12 caracteres."}</p></div>
      {!c.tem_conta && <label className="flex gap-2 text-sm"><input type="checkbox" name="termos" className="mt-0.5 size-4 accent-marca" /><span>Concordo com o uso destes dados para criar e operar minha conta e enviar alertas de licitações por e-mail, que posso desligar, conforme a <Link className="link" href="/privacidade" target="_blank">política de privacidade</Link>.</span></label>}
      <button className="botao w-full" disabled={enviando}>Aceitar convite</button></form></Moldura>;
}
