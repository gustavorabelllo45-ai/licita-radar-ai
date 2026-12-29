"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
export function PedirPlano({ code, nome }: { code: string; nome: string }) {
  const r = useRouter(), [erro, setErro] = useState(""), [ocupado, setOcupado] = useState(false);
  return <><button className="botao-2 w-full" disabled={ocupado} onClick={() => { setOcupado(true); setErro(""); api("/api/v1/plano", "POST", { plano: code }).then(() => r.refresh(), (e: Error) => setErro(e.message)).finally(() => setOcupado(false)); }}>Pedir plano {nome}</button>{erro && <p role="alert" className="mt-2 text-sm text-critico">{erro}</p>}</>;
}
