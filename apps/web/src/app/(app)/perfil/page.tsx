import { lerPerfil } from "@licita/db";
import { FormPerfil } from "@/components/perfil";
import { comSessao, exigirSessao } from "@/lib/server";
export const metadata = { title: "Perfil da empresa" };
export default async function Pagina() {
  const s = await exigirSessao();
  const p = await comSessao(s, (db) => lerPerfil(db, s.tenant_id));
  return <div className="space-y-6"><div><h1>Perfil da empresa</h1><p className="mt-1 text-suave">Preencha uma vez. Toda licitação coletada é comparada com estes dados.</p></div><FormPerfil inicial={p.dados} versao={p.versao} podeEditar={s.papel === "owner" || s.papel === "admin"} /></div>;
}
