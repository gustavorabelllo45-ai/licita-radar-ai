"use client";
export default function Erro({ reset }: { reset: () => void }) {
  return <div className="cartao p-6" role="alert"><h1>Não foi possível carregar</h1><p className="mt-2 text-suave">Houve uma falha ao consultar os dados.</p><button className="botao mt-4" onClick={reset}>Tentar de novo</button></div>;
}
