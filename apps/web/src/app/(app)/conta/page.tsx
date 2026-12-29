import Link from "next/link";
import { minhasEmpresas } from "@licita/db";
import { Excluir } from "@/components/conta";
import { comSessao, exigirSessao } from "@/lib/server";
export const metadata = { title: "Minha conta" };
export default async function Pagina() {
  const s = await exigirSessao(), dono = s.papel === "owner", empresas = await comSessao(s, minhasEmpresas);
  return <div className="max-w-3xl space-y-6"><div><h1>Minha conta</h1><p className="mt-1 text-suave">Seus dados e os direitos previstos na LGPD. <Link className="link" href="/privacidade">Política de privacidade</Link></p></div>
    <section className="cartao p-4" aria-label="Cadastro"><h2>Cadastro</h2><dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">{[["Nome", s.nome], ["E-mail", s.email], ["Empresas", empresas.map((e) => e.nome).join(", ")]].map(([r, v]) => <div key={r}><dt className="text-suave">{r}</dt><dd className="break-words">{v}</dd></div>)}</dl></section>
    <section className="cartao space-y-3 p-4" aria-label="Baixar dados"><h2>Baixar dados</h2><p className="text-sm text-suave">Arquivos JSON, que outros sistemas conseguem ler.</p>
      <div className="flex flex-wrap gap-3"><a className="botao-2" href="/api/v1/conta/dados?tipo=pessoa" download>Baixar meus dados</a>{dono && <a className="botao-2" href="/api/v1/conta/dados?tipo=empresa" download>Baixar dados da empresa</a>}</div></section>
    {s.is_demo ? <p className="text-sm text-suave">A conta de demonstração não pode ser excluída.</p> : <section className="cartao divide-y divide-linha" aria-label="Exclusão">
      <Excluir tipo="pessoa" titulo="Excluir minha conta" botao="Excluir minha conta" texto="Apaga seu cadastro, alertas, preferências e consentimentos em todas as empresas. Empresas em que você está sozinho também são apagadas. Comentários e histórico do CRM ficam para as outras equipes, sem o seu nome." />
      {dono && <Excluir tipo="empresa" empresa={s.empresa} titulo={`Excluir ${s.empresa}`} botao="Excluir empresa" texto="Apaga perfil, CRM, alertas, análises pedidas e o acesso de toda a equipe. Quem só participa desta empresa também tem o cadastro apagado." />}</section>}</div>;
}
