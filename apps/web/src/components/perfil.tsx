"use client";
import { useRef, useState } from "react";
import { HABILITACAO, RAMOS, sugestoes, UFS, type Perfil, type Sugestao } from "@licita/core";
import { api, type ErroForm } from "@/lib/api";

const linhas = (v: FormDataEntryValue | null) => String(v ?? "").split(/\n|;/).map((s) => s.trim()).filter(Boolean);
const digitos = (v: FormDataEntryValue | null) => String(v ?? "").split(/[\n;,]/).map((s) => s.replace(/\D/g, "")).filter(Boolean);
const texto = (v: FormDataEntryValue | null) => String(v ?? "").trim() || null;
const valor = (v: FormDataEntryValue | null) => (String(v ?? "") === "" ? null : Number(v));

/** Termos reconhecidos pelo radar, a um clique. Não altera nada sem a empresa escolher. */
function Sugestoes({ oferta, usar }: { oferta: string[]; usar: (s: Sugestao) => void }) {
  const [ramo, setRamo] = useState(""), lista = sugestoes(oferta, ramo || undefined);
  return <div className="sm:col-span-2 rounded-md bg-fundo p-3" role="group" aria-label="Sugestões de termos">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="font-medium">Sugestões para o seu ramo</p><p className="text-sm text-suave">Clique só no que a empresa realmente vende. O radar já procura os sinônimos de cada termo.</p></div>
      <div><label className="rotulo" htmlFor="ramo">Ramo</label><select id="ramo" className="campo" value={ramo} onChange={(e) => setRamo(e.target.value)}><option value="">Pelo que já escrevi</option>{RAMOS.map((r) => <option key={r}>{r}</option>)}</select></div></div>
    {lista.length ? <ul className="mt-3 flex flex-wrap gap-2">{lista.map((s) => <li key={`${s.ramo}${s.termo}`}><button type="button" onClick={() => usar(s)} className="min-h-9 rounded-md border border-[#8b9994] bg-papel px-3 text-sm font-medium hover:bg-marca-clara"><span aria-hidden="true">+ </span><span className="sr-only">Adicionar </span>{s.termo}</button></li>)}</ul>
      : <p className="mt-3 text-sm text-suave">{ramo ? "Os termos deste ramo já estão no perfil." : "Escreva um serviço ou produto, ou escolha um ramo, para ver sugestões."}</p>}</div>;
}

export function FormPerfil({ inicial, versao: v0, podeEditar }: { inicial: Partial<Perfil>; versao: number; podeEditar: boolean }) {
  const [versao, setVersao] = useState(v0), form = useRef<HTMLFormElement>(null);
  const [oferta, setOferta] = useState([...(inicial.servicos ?? []), ...(inicial.produtos ?? []), ...(inicial.palavrasChave ?? [])]);
  const lerOferta = () => { const f = new FormData(form.current!); setOferta(["servicos", "produtos", "palavrasChave"].flatMap((n) => linhas(f.get(n)))); };
  const usar = ({ termo, campo }: Sugestao) => { const a = form.current!.elements.namedItem(campo) as HTMLTextAreaElement; a.value = [...linhas(a.value), termo].join("\n"); lerOferta(); };
  const [ufs, setUfs] = useState<string[]>(inicial.estados ?? []);
  const [brasil, setBrasil] = useState(inicial.atendeBrasil ?? false);
  const [certidoes, setCertidoes] = useState((inicial.certidoes ?? []).map((c, i) => ({ ...c, id: i })));
  const [erro, setErro] = useState<ErroForm | null>(null);
  const [estado, setEstado] = useState<"" | "salvando" | "salvo" | "sem_fila">("");
  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setEstado("salvando"); setErro(null);
    try {
      const r = await api<{ versao: number; recalculo: boolean }>("/api/v1/perfil", "PUT", { versao, dados: {
        razaoSocial: texto(f.get("razaoSocial")), nomeFantasia: texto(f.get("nomeFantasia")), cnpj: texto(f.get("cnpj")), endereco: texto(f.get("endereco")),
        cnaePrincipal: digitos(f.get("cnaePrincipal"))[0] ?? null, cnaesSecundarios: digitos(f.get("cnaesSecundarios")), atendeBrasil: brasil, estados: ufs, municipios: linhas(f.get("municipios")),
        servicos: linhas(f.get("servicos")), produtos: linhas(f.get("produtos")), palavrasChave: linhas(f.get("palavrasChave")), termosExcluidos: linhas(f.get("termosExcluidos")),
        capacidadeOperacional: texto(f.get("capacidadeOperacional")), maiorContratoExecutado: valor(f.get("maiorContratoExecutado")), faixaFaturamento: texto(f.get("faixaFaturamento")),
        valorMinimo: valor(f.get("valorMinimo")), valorMaximo: valor(f.get("valorMaximo")), certidoes: certidoes.filter((c) => c.nome.trim()).map(({ nome, validade }) => ({ nome, validade: validade || null })) } });
      setVersao(r.versao); setEstado(r.recalculo ? "salvo" : "sem_fila");
    } catch (x) { setErro(x as ErroForm); setEstado(""); }
  }
  const msg = (n: string) => Object.entries(erro?.campos ?? {}).find(([k]) => k === n || k.startsWith(`${n}.`))?.[1];
  const campo = (n: keyof Perfil, t: string, o: { area?: boolean; dica?: string; tipo?: string } = {}) => {
    const v = inicial[n], m = msg(n), props = { id: n, name: n, className: "campo", "aria-invalid": !!m, "aria-describedby": m || o.dica ? `${n}-d` : undefined, defaultValue: Array.isArray(v) ? v.join("\n") : (v as string | number | null) ?? "" };
    return <div><label className="rotulo" htmlFor={n}>{t}</label>{o.area ? <textarea rows={4} {...props} /> : <input type={o.tipo ?? "text"} {...(o.tipo === "number" ? { min: 0, step: "any" } : {})} {...props} />}
      {(m || o.dica) && <p id={`${n}-d`} className={`mt-1 text-sm ${m ? "text-critico" : "text-suave"}`}>{m ?? o.dica}</p>}</div>;
  };
  const bloco = (t: string, d: string, filhos: React.ReactNode) => <section className="cartao grid gap-4 p-4 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8 lg:p-6"><div><h2>{t}</h2><p className="mt-1 text-sm text-suave">{d}</p></div><div className="grid content-start gap-4 sm:grid-cols-2">{filhos}</div></section>;
  return <form ref={form} onSubmit={enviar} noValidate onChange={(e) => { if ((e.target as unknown as { name?: string }).name?.match(/^(servicos|produtos|palavrasChave)$/)) lerOferta(); }}><fieldset disabled={!podeEditar} className="space-y-4">
    {!podeEditar && <p className="text-sm text-suave">Só administradores podem alterar o perfil.</p>}
    {bloco("O que a empresa vende", "Vale 30 dos 100 pontos. Escreva como aparece nos editais, um item por linha.", <>{campo("servicos", "Serviços", { area: true })}{campo("produtos", "Produtos", { area: true })}{campo("palavrasChave", "Outras palavras-chave", { area: true })}{campo("termosExcluidos", "Não quero ver", { area: true, dica: "Ex.: transporte escolar. Objetos com estes termos ficam com nota baixa." })}{podeEditar && <Sugestoes oferta={oferta} usar={usar} />}</>)}
    {bloco("Onde atende", "Vale 15 pontos.", <div className="space-y-4 sm:col-span-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-marca" checked={brasil} onChange={(e) => setBrasil(e.target.checked)} />Atende todo o Brasil</label>
      {!brasil && <><div role="group" aria-label="Estados atendidos" className="flex flex-wrap gap-1.5">{UFS.map((u) => { const a = ufs.includes(u); return <button key={u} type="button" aria-pressed={a} onClick={() => setUfs(a ? ufs.filter((x) => x !== u) : [...ufs, u])} className={`h-9 w-11 rounded-md border text-sm font-medium ${a ? "border-marca bg-marca text-white" : "border-[#8b9994] bg-papel hover:bg-fundo"}`}>{u}</button>; })}</div>
        {campo("municipios", "Municípios (opcional)", { area: true, dica: "Deixe em branco para atender o estado inteiro." })}</>}</div>)}
    {bloco("Porte e valores", "Capacidade vale 15 pontos e faixa financeira, 10.", <>{campo("valorMinimo", "Contrato mínimo desejado (R$)", { tipo: "number" })}{campo("valorMaximo", "Contrato máximo desejado (R$)", { tipo: "number" })}{campo("maiorContratoExecutado", "Maior contrato já executado (R$)", { tipo: "number" })}
      <div><label className="rotulo" htmlFor="faixaFaturamento">Faturamento anual</label><select id="faixaFaturamento" name="faixaFaturamento" className="campo" defaultValue={inicial.faixaFaturamento ?? ""}><option value="">Não informar</option><option value="ate_360k">Até R$ 360 mil</option><option value="360k_4_8m">R$ 360 mil a R$ 4,8 milhões</option><option value="4_8m_300m">R$ 4,8 milhões a R$ 300 milhões</option><option value="acima_300m">Acima de R$ 300 milhões</option></select></div>
      <div className="sm:col-span-2">{campo("capacidadeOperacional", "Capacidade operacional", { area: true, dica: "Frota, área de armazém, equipe. Será usada na leitura de editais." })}</div></>)}
    {bloco("Certidões e habilitação", "Comparamos esta lista com os documentos citados em cada edital. Inclua certidões, balanço, atestados e registros.", <div className="space-y-3 sm:col-span-2"><datalist id="documentos-comuns">{HABILITACAO.map((h) => <option key={h.id} value={h.nome} />)}</datalist>{certidoes.map((c, i) => <div key={c.id} className="flex flex-wrap items-end gap-2"><div className="min-w-48 flex-1"><label className="rotulo" htmlFor={`cn${c.id}`}>Documento</label><input id={`cn${c.id}`} list="documentos-comuns" className="campo" value={c.nome} onChange={(e) => setCertidoes(certidoes.map((x, j) => j === i ? { ...x, nome: e.target.value } : x))} /></div>
      <div><label className="rotulo" htmlFor={`cv${c.id}`}>Validade</label><input id={`cv${c.id}`} type="date" className="campo" value={c.validade ?? ""} onChange={(e) => setCertidoes(certidoes.map((x, j) => j === i ? { ...x, validade: e.target.value || null } : x))} /></div><button type="button" className="botao-2" onClick={() => setCertidoes(certidoes.filter((_, j) => j !== i))}>Remover</button></div>)}
      {msg("certidoes") && <p className="text-sm text-critico">{msg("certidoes")}</p>}<button type="button" className="botao-2" onClick={() => setCertidoes([...certidoes, { nome: "", validade: null, id: Date.now() }])}>Adicionar certidão</button></div>)}
    {bloco("Dados cadastrais", "O CNAE fica registrado, mas não soma pontos: ele não comprova habilitação.", <>{campo("razaoSocial", "Razão social")}{campo("nomeFantasia", "Nome fantasia")}{campo("cnpj", "CNPJ")}{campo("cnaePrincipal", "CNAE principal", { dica: "7 dígitos" })}{campo("endereco", "Endereço")}{campo("cnaesSecundarios", "CNAEs secundários", { area: true, dica: "Um por linha" })}</>)}
    <div className="sticky bottom-0 flex flex-wrap items-center gap-4 border-t border-linha bg-fundo py-3"><button className="botao" disabled={estado === "salvando"}>{estado === "salvando" ? "Salvando…" : "Salvar perfil"}</button>
      <p role="status" className={`text-sm ${erro ? "text-critico" : "text-suave"}`}>{erro?.message ?? (estado === "salvo" ? "Perfil salvo. As notas estão sendo recalculadas." : estado === "sem_fila" ? "Perfil salvo. As notas serão recalculadas na próxima atualização diária." : "")}</p></div>
  </fieldset></form>;
}
