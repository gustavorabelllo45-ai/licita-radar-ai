"use client";
import Link from "next/link";
import { useState } from "react";
import { api, type ErroForm } from "@/lib/api";

const CAMPOS = {
  nome: { rotulo: "Seu nome", type: "text", autoComplete: "name" }, empresa: { rotulo: "Empresa", type: "text", autoComplete: "organization" },
  email: { rotulo: "E-mail", type: "email", autoComplete: "email" }, senha: { rotulo: "Senha", type: "password", autoComplete: "" },
} as const;

export function Acesso({ modo }: { modo: "entrar" | "cadastro" }) {
  const novo = modo === "cadastro";
  const [erro, setErro] = useState<ErroForm | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setEnviando(true); setErro(null);
    try {
      await api(`/api/v1/auth/${modo}`, "POST", { ...Object.fromEntries(f), termos: f.get("termos") === "on" });
      window.location.assign(novo ? "/perfil" : "/painel");
    } catch (x) { setErro(x as ErroForm); setEnviando(false); }
  }
  return (
    <main className="grid min-h-dvh lg:grid-cols-[5fr_6fr]">
      <section className="hidden flex-col justify-between bg-marca-escura p-10 text-white lg:flex">
        <p className="font-semibold">Licita Radar AI</p>
        <div>
          <p className="max-w-md text-3xl font-semibold leading-snug tracking-tight text-balance">As licitações do PNCP e do Compras.gov.br, ordenadas pelo que a sua empresa faz.</p>
          <p className="mt-4 max-w-md text-[#c3ddd6]">Cadastre o perfil uma vez. Cada oportunidade chega com uma nota de compatibilidade explicada, critério por critério.</p>
        </div>
        <p className="max-w-md text-sm text-[#c3ddd6]">A nota mede compatibilidade comercial. Não substitui a análise de habilitação do edital.</p>
      </section>
      <section className="flex items-center justify-center p-6">
        <form onSubmit={enviar} className="w-full max-w-sm space-y-4" noValidate>
          <p className="font-semibold text-marca lg:hidden">Licita Radar AI</p>
          <h1>{novo ? "Criar conta" : "Entrar"}</h1>
          {erro && <p role="alert" className="rounded-md bg-critico-claro px-3 py-2 text-sm text-critico">{erro.message}</p>}
          {(novo ? ["nome", "empresa", "email", "senha"] as const : ["email", "senha"] as const).map((n) => {
            const c = CAMPOS[n], msg = erro?.campos[n];
            return <div key={n}>
              <label className="rotulo" htmlFor={n}>{c.rotulo}</label>
              <input id={n} name={n} type={c.type} required className="campo" autoComplete={n === "senha" ? (novo ? "new-password" : "current-password") : c.autoComplete} aria-invalid={!!msg} aria-describedby={msg || (novo && n === "senha") ? `${n}-d` : undefined} />
              {(msg || (novo && n === "senha")) && <p id={`${n}-d`} className={`mt-1 text-sm ${msg ? "text-critico" : "text-suave"}`}>{msg ?? "Ao menos 12 caracteres."}</p>}
            </div>;
          })}
          {novo && <div><label className="flex gap-2 text-sm"><input type="checkbox" name="termos" className="mt-0.5 size-4 accent-marca" /><span>Concordo com o uso destes dados para criar e operar minha conta e enviar alertas de licitações por e-mail, que posso desligar, conforme a <Link className="link" href="/privacidade" target="_blank">política de privacidade</Link>.</span></label>
            {erro?.campos.termos && <p className="mt-1 text-sm text-critico">{erro.campos.termos}</p>}</div>}
          {!novo && <p className="text-sm"><Link className="link" href="/recuperar-senha">Esqueci minha senha</Link></p>}
          <button className="botao w-full" disabled={enviando}>{enviando ? "Aguarde…" : novo ? "Criar conta" : "Entrar"}</button>
          <p className="text-sm text-suave">{novo ? <>Já tem conta? <Link className="link" href="/entrar">Entrar</Link></> : <>Ainda não tem conta? <Link className="link" href="/cadastro">Criar conta</Link></>}</p>
        </form>
      </section>
    </main>
  );
}
