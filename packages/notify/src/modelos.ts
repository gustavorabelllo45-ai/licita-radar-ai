import { descreverMudanca, MUDANCAS, TIPOS_ALERTA, type TipoAlerta } from "@licita/core";
import type { Mensagem } from "./email";
import type { ParametrosAlerta } from "./whatsapp";

export interface ItemMensagem {
  tipo: TipoAlerta; dados: { titulo?: string; vence?: string; mudanca?: string; campos?: Record<string, { de: unknown; para: unknown }> }; opportunity_id: string; objeto: string; orgao_nome: string;
  uf: string | null; municipio: string | null; valor_estimado: number | null; encerramento_propostas: Date | null; score: number | null;
}
const MAX = 15;
/** Textos das fontes públicas não são confiáveis: nada entra no HTML sem escapar. */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const corta = (s: string, n: number) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const prazo = (d: Date | null) => d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "não informado";
const valor = (v: number | null) => v == null ? "não informado" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const rotulo = (i: ItemMensagem) => (i.dados.mudanca && MUDANCAS[i.dados.mudanca as keyof typeof MUDANCAS]) || TIPOS_ALERTA[i.tipo];
const descreverTarefa = (d: ItemMensagem["dados"]) => `Tarefa: ${d.titulo}${d.vence ? `, até ${d.vence.split("-").reverse().join("/")}` : ""}`;
const PLURAL: Record<TipoAlerta, [string, string]> = { tarefa: ["tarefa perto do prazo", "tarefas perto do prazo"], situacao: ["suspensão ou cancelamento", "suspensões ou cancelamentos"], urgencia: ["prazo perto do fim", "prazos perto do fim"], alteracao: ["alteração", "alterações"], nova: ["nova oportunidade", "novas oportunidades"], analise: ["análise pronta", "análises prontas"] };
const ORDEM = Object.keys(PLURAL) as TipoAlerta[];
/** O que exige ação vem primeiro. A ordem recebida (nota, prazo) vale dentro de cada tipo. */
export const ordenar = <T extends { tipo: TipoAlerta }>(itens: T[]) => [...itens].sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo));
export const contar = (itens: { tipo: TipoAlerta }[]) => ORDEM.flatMap((t) => { const n = itens.filter((i) => i.tipo === t).length; return n ? [`${n} ${PLURAL[t][n === 1 ? 0 : 1]}`] : []; }).join(", ");

const pagina = (titulo: string, corpo: string, rodape: string) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(titulo)}</title></head>
<body style="margin:0;background:#f3f5f4;font-family:Arial,sans-serif;color:#13211d"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border:1px solid #dce3e0"><tr><td style="background:#0a3d34;color:#fff;padding:16px 24px;font-weight:bold">Licita Radar AI</td></tr>
<tr><td style="padding:24px"><h1 style="margin:0 0 16px;font-size:20px">${esc(titulo)}</h1>${corpo}</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #dce3e0;font-size:12px;line-height:1.5;color:#55645f">${rodape}</td></tr></table></td></tr></table></body></html>`;
const botao = (url: string, t: string) => `<p style="margin:24px 0 0"><a href="${esc(url)}" style="display:inline-block;background:#0b6654;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:6px">${esc(t)}</a></p>`;

export function emailAlertas(o: { nome: string; itens: ItemMensagem[]; resumo: boolean; origem: string; token: string; comScore: boolean }): Mensagem {
  const itens = ordenar(o.itens), vis = itens.slice(0, MAX), resto = itens.length - vis.length, unico = itens.length === 1 ? itens[0]! : null;
  const assunto = unico ? `${rotulo(unico)}: ${corta(unico.objeto, 80)}` : `${o.resumo ? "Resumo do dia" : "Alertas"}: ${contar(itens)}`;
  const cancelar = `${o.origem}/api/v1/alertas/cancelar?t=${o.token}`, tela = `${o.origem}/cancelar-alertas#t=${o.token}`, url = (i: ItemMensagem) => `${o.origem}/oportunidades/${i.opportunity_id}`;
  const linhas = vis.map((i) => ({ i, rotulo: rotulo(i), local: [i.municipio, i.uf].filter(Boolean).join("/"), mudou: i.dados.campos ? descreverMudanca(i.dados.campos) : i.dados.titulo ? [descreverTarefa(i.dados)] : [],
    fatos: [`Propostas até ${prazo(i.encerramento_propostas)}`, `Valor estimado: ${valor(i.valor_estimado)}`, ...(o.comScore && i.score != null ? [`Nota ${i.score}`] : [])] }));
  const aviso = "A nota indica compatibilidade comercial e não atesta habilitação. Confira sempre o edital e os prazos na fonte oficial.";
  return { assunto, cancelar,
    html: pagina(`${o.resumo ? "Resumo do dia" : "Alertas"}: ${contar(itens)}`, linhas.map((l) => `<div style="padding:16px 0;border-top:1px solid #dce3e0"><p style="margin:0 0 4px;font-size:13px;font-weight:bold;color:${l.i.tipo === "situacao" ? "#b3261e" : l.i.tipo === "nova" || l.i.tipo === "analise" ? "#0b6654" : "#8a5300"}">${esc(l.rotulo)}</p>
<p style="margin:0 0 4px;font-size:16px;line-height:1.4"><a href="${esc(url(l.i))}" style="color:#13211d;font-weight:bold">${esc(corta(l.i.objeto, 220))}</a></p><p style="margin:0;font-size:14px;line-height:1.5;color:#55645f">${esc(corta(l.i.orgao_nome, 120))}${l.local ? `, ${esc(l.local)}` : ""}<br>${l.fatos.map(esc).join("<br>")}</p>
${l.mudou.map((m) => `<p style="margin:6px 0 0;font-size:14px;line-height:1.5">${esc(m)}</p>`).join("")}</div>`).join("") + (resto ? `<p style="margin:16px 0 0">E mais ${resto} na plataforma.</p>` : "") + botao(`${o.origem}/alertas`, "Ver alertas"),
      `${aviso}<br><br>Você recebe este e-mail porque ativou alertas no Licita Radar AI. <a href="${esc(`${o.origem}/alertas/preferencias`)}" style="color:#0b6654">Ajustar alertas</a> ou <a href="${esc(tela)}" style="color:#0b6654">parar de receber e-mails</a>.`),
    texto: [`Olá, ${o.nome}.`, contar(itens), "", ...linhas.flatMap((l) => [`${l.rotulo}: ${corta(l.i.objeto, 220)}`, `${corta(l.i.orgao_nome, 120)}${l.local ? `, ${l.local}` : ""}`, ...l.fatos, ...l.mudou, url(l.i), ""]), ...(resto ? [`E mais ${resto} na plataforma: ${o.origem}/alertas`, ""] : []), aviso, `Ajustar alertas: ${o.origem}/alertas/preferencias`, `Parar de receber e-mails: ${tela}`].join("\n") };
}
export function whatsappAlertas(nome: string, todos: ItemMensagem[]): ParametrosAlerta {
  const itens = ordenar(todos), d = itens[0]!;
  return { nome: nome.trim().split(/\s+/)[0]!, resumo: contar(itens), destaque: d.dados.titulo ? `${descreverTarefa(d.dados)} (${d.objeto})` : `${rotulo(d)}: ${d.objeto}`, orgao: d.orgao_nome, prazo: prazo(d.encerramento_propostas) };
}
const acesso = (nome: string | null, assunto: string, frase: string, url: string, acao: string, nota: string): Mensagem => ({ assunto,
  html: pagina(assunto, `<p style="margin:0;line-height:1.5">${esc(nome ? `Olá, ${nome}. ${frase}` : `Olá. ${frase}`)}</p>${botao(url, acao)}`, esc(nota)), texto: [nome ? `Olá, ${nome}. ${frase}` : `Olá. ${frase}`, "", url, "", nota].join("\n") });
export const emailSenha = (nome: string, origem: string, token: string) => acesso(nome, "Redefinir sua senha", "Recebemos um pedido para trocar a senha da sua conta. O link vale por 1 hora e só funciona uma vez.", `${origem}/redefinir-senha#t=${token}`, "Criar nova senha", "Se você não fez este pedido, ignore este e-mail. Sua senha continua a mesma.");
export const emailConfirmacao = (nome: string, origem: string, token: string) => acesso(nome, "Confirme seu e-mail", "Confirme este endereço para receber os alertas de licitações. O link vale por 48 horas.", `${origem}/confirmar-email#t=${token}`, "Confirmar e-mail", "Se você não criou uma conta no Licita Radar AI, ignore este e-mail.");
export const emailConvite = (empresa: string, quem: string, origem: string, token: string) => acesso(null, `Convite para ${corta(empresa, 80)}`, `${corta(quem, 80)} convidou você para acompanhar licitações pela conta de ${corta(empresa, 80)}. O convite vale por 7 dias.`, `${origem}/convite#t=${token}`, "Aceitar convite", "Se você não esperava este convite, ignore este e-mail.");
export const emailOperador = (linhas: string[]): Mensagem => ({ assunto: "Coleta parada", texto: linhas.join("\n"), html: pagina("Coleta parada", linhas.map((l) => `<p style="margin:0 0 8px">${esc(l)}</p>`).join(""), "Aviso automático para quem opera a plataforma.") });
