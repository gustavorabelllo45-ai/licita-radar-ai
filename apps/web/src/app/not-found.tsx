import Link from "next/link";
export default function NaoEncontrada() {
  return <main className="mx-auto max-w-lg p-8"><h1>Página não encontrada</h1><p className="mt-2 text-suave">O endereço não existe ou você não tem acesso a ele.</p><Link className="link mt-4 inline-block" href="/painel">Voltar ao painel</Link></main>;
}
