import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: { default: "Licita Radar AI", template: "%s · Licita Radar AI" }, description: "Monitoramento de licitações públicas com dados oficiais." };
// tudo depende da sessão: nada é pré-renderizado
export const dynamic = "force-dynamic";
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
