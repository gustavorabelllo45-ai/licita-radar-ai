import { redirect } from "next/navigation";
import { Acesso } from "@/components/acesso";
import { sessao } from "@/lib/server";
export const metadata = { title: "Criar conta" };
export default async function Pagina() { if (await sessao()) redirect("/painel"); return <Acesso modo="cadastro" />; }
