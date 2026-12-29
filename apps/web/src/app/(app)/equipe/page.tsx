import { lerConvites, lerEquipe } from "@licita/db";
import { Equipe } from "@/components/equipe";
import { comSessao, exigirSessao, gestor } from "@/lib/server";
export const metadata = { title: "Equipe" };
export default async function Pagina() {
  const s = await exigirSessao(), { membros, convites } = await comSessao(s, async (db) => ({ membros: await lerEquipe(db), convites: gestor(s) ? await lerConvites(db) : [] }));
  return <div className="space-y-6"><div><h1>Equipe</h1><p className="mt-1 text-suave">Quem acessa a conta de {s.empresa}.</p></div><Equipe membros={membros} convites={convites} eu={s.user_id} papel={s.papel} vagas={Math.max(0, s.limites.usuarios - membros.length - convites.filter((c) => !c.expirado).length)} demo={s.is_demo} /></div>;
}
