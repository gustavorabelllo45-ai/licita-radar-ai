import { contarNaoLidos } from "@licita/db";
import { Nav, Sair } from "@/components/nav";
import { comSessao, exigirSessao } from "@/lib/server";
export default async function Layout({ children }: { children: React.ReactNode }) {
  const s = await exigirSessao(), alertas = await comSessao(s, contarNaoLidos);
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-papel focus:p-3">Ir para o conteúdo</a>
      <header className="flex flex-col gap-2 bg-marca-escura p-3 text-white lg:sticky lg:top-0 lg:h-dvh lg:gap-6 lg:p-4">
        <div className="flex items-center justify-between gap-3 px-3 lg:block lg:pt-2">
          <p className="font-semibold">Licita Radar AI</p>
          <p className="truncate text-sm text-[#c3ddd6] lg:mt-1">{s.empresa}</p>
          <div className="lg:hidden"><Sair /></div>
        </div>
        <Nav alertas={alertas} />
        <div className="mt-auto hidden lg:block"><p className="truncate px-3 text-sm text-[#c3ddd6]">{s.nome}</p><Sair /></div>
      </header>
      <div className="min-w-0">
        {s.is_demo && <p className="border-b border-[#ecd3a0] bg-alerta-claro px-4 py-2 text-sm text-alerta lg:px-8"><strong>Conta de demonstração.</strong> Todas as licitações, órgãos e valores exibidos aqui são fictícios.</p>}
        <main id="conteudo" className="mx-auto max-w-7xl p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
