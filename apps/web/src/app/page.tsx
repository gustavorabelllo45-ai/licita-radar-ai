import { redirect } from "next/navigation";
import { sessao } from "@/lib/server";
export default async function Inicio() { redirect((await sessao()) ? "/painel" : "/entrar"); }
