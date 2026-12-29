import type pg from "pg";
import { documentosExigidos, type PaginaLida, type RespostaIa } from "@licita/core";
import { verificar } from "@licita/ai";
import { abrirAnalise, concluirAnalise, gravarExigidos, gravarVersao, recalcular, type Pool } from "@licita/db";
import { guardar, localizarTrechos } from "@licita/docs";

// EDITAL E ANÁLISE FICTÍCIOS, escritos à mão. Passam pela mesma verificação de citações da análise real.
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
const dh = (d: Date) => `${d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} às ${d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}`;
export async function criarExemplos(owner: Pick<pg.Client, "query">, worker: Pool, tenantId: string, dir: string) {
  const alvos = (await owner.query(
    `select o.id, o.orgao_nome, o.valor_estimado, o.encerramento_propostas, o.modalidade, o.municipio from opportunities o join opportunity_matches m on m.opportunity_id=o.id and m.tenant_id=$1
     where o.is_demo and o.objeto like 'Locação de caminhões com motorista%' and o.encerramento_propostas > now() + interval '3 days' and o.valor_estimado is not null and o.situacao='divulgada'
     and not exists (select 1 from opportunity_documents where opportunity_id=o.id) order by m.score desc, o.encerramento_propostas desc limit 3`, [tenantId])).rows;
  for (const o of alvos) {
    const valor = brl(Number(o.valor_estimado)), fim = dh(o.encerramento_propostas);
    const textos = [
      `DOCUMENTO FICTÍCIO PARA DEMONSTRAÇÃO\n1.1. O objeto é a locação de caminhões com motorista para transporte de cargas.\n1.2. Órgão contratante: ${o.orgao_nome}.\n1.3. O valor total estimado da contratação é de ${valor}.\n1.4. As propostas serão recebidas até ${fim}, no sistema eletrônico.\n1.5. O critério de julgamento será o de menor preço global.`,
      `8.1. Prova de regularidade com o Fundo de Garantia do Tempo de Serviço (FGTS).\n8.2. Certidão negativa de débitos trabalhistas (CNDT).\n8.3. Comprovação de aptidão por meio de atestado fornecido por pessoa jurídica, com no mínimo 50% do quantitativo mensal de viagens.\n8.4. Registro Nacional de Transportadores Rodoviários de Cargas (RNTRC) em situação ativa.\n8.5. Balanço patrimonial do último exercício social já exigível, apresentado na forma da lei.`,
      `10.1. A contratada deverá manter 4 veículos com rastreamento ativo durante toda a execução.\n10.2. A coleta ocorrerá em até 24 horas após a ordem de serviço.\n11.1. Será exigida garantia de execução de 5% do valor do contrato, em até 10 dias após a assinatura.\n12.1. O atraso na coleta sujeita a contratada a multa de 2% por dia sobre o valor da ordem de serviço, até o limite de 20%.\n13.1. O pagamento será efetuado em até 30 dias após o aceite da nota fiscal.\n14.1. O prazo de vigência do contrato é de 12 meses, prorrogável na forma da lei.`];
    const paginas = textos.map((texto, i): PaginaLida => ({ arquivo: "Edital fictício", unidade: "página", numero: i + 1, texto, ocr: false }));
    const c = (ref: string, trecho: string) => [{ ref, trecho }], f = (texto: string, ref: string, trecho: string) => ({ identificado: true, texto, citacoes: c(ref, trecho) });
    const ia: RespostaIa = {
      resumo: `Locação de caminhões com motorista para transporte de cargas, estimada em ${valor}, com contrato de 12 meses. Vence o menor preço global. Pesam na decisão a exigência de 4 veículos rastreados, a coleta em 24 horas e a garantia de 5%.`,
      fatos: {
        objeto: f("Locação de caminhões com motorista para transporte de cargas", "P1", "locação de caminhões com motorista para transporte de cargas"), orgao: f(o.orgao_nome, "P1", `Órgão contratante: ${o.orgao_nome}`),
        valor_estimado: f(valor, "P1", `O valor total estimado da contratação é de ${valor}`), abertura: { identificado: false, texto: "", citacoes: [] }, prazo_propostas: f(`Até ${fim}`, "P1", `As propostas serão recebidas até ${fim}`),
        criterio_julgamento: f("Menor preço global", "P1", "O critério de julgamento será o de menor preço global"), modalidade: { identificado: false, texto: "", citacoes: [] }, garantias: f("Garantia de execução de 5%, em até 10 dias após a assinatura", "P3", "Será exigida garantia de execução de 5% do valor do contrato, em até 10 dias após a assinatura"),
        pagamento: f("Até 30 dias após o aceite da nota fiscal", "P3", "O pagamento será efetuado em até 30 dias após o aceite da nota fiscal"), local_execucao: { identificado: false, texto: "", citacoes: [] }, prazo_contratual: f("12 meses, prorrogável", "P3", "O prazo de vigência do contrato é de 12 meses, prorrogável na forma da lei"),
      },
      habilitacao: [
        { categoria: "fiscal", texto: "Regularidade do FGTS", citacoes: c("P2", "Prova de regularidade com o Fundo de Garantia do Tempo de Serviço (FGTS)") }, { categoria: "trabalhista", texto: "Certidão negativa de débitos trabalhistas", citacoes: c("P2", "Certidão negativa de débitos trabalhistas (CNDT)") },
        { categoria: "economica", texto: "Balanço patrimonial do último exercício", citacoes: c("P2", "Balanço patrimonial do último exercício social já exigível") }, { categoria: "tecnica", texto: "Atestado com no mínimo 50% do quantitativo mensal de viagens", citacoes: c("P2", "atestado fornecido por pessoa jurídica, com no mínimo 50% do quantitativo mensal de viagens") },
        { categoria: "tecnica", texto: "RNTRC ativo", citacoes: c("P2", "Registro Nacional de Transportadores Rodoviários de Cargas (RNTRC) em situação ativa") }],
      documentos: [], exigencias_tecnicas: [{ texto: "4 veículos com rastreamento ativo durante a execução", citacoes: c("P3", "manter 4 veículos com rastreamento ativo durante toda a execução") }, { texto: "Coleta em até 24 horas após a ordem de serviço", citacoes: c("P3", "A coleta ocorrerá em até 24 horas após a ordem de serviço") }],
      penalidades: [{ texto: "Multa de 2% por dia de atraso na coleta, limitada a 20% da ordem de serviço", citacoes: c("P3", "multa de 2% por dia sobre o valor da ordem de serviço, até o limite de 20%") }],
      riscos: [
        { gravidade: "alta", titulo: "Atestado com quantitativo mínimo", texto: "Sem comprovar 50% das viagens mensais, a empresa é inabilitada mesmo com o menor preço.", citacoes: c("P2", "com no mínimo 50% do quantitativo mensal de viagens") },
        { gravidade: "media", titulo: "Coleta em 24 horas com multa diária", texto: "Exige frota de prontidão. Cada dia de atraso custa 2% da ordem de serviço.", citacoes: [...c("P3", "A coleta ocorrerá em até 24 horas após a ordem de serviço"), ...c("P3", "multa de 2% por dia sobre o valor da ordem de serviço")] },
        { gravidade: "baixa", titulo: "Garantia logo após a assinatura", texto: "Os 5% precisam estar disponíveis em 10 dias, por caução, seguro ou fiança.", citacoes: c("P3", "garantia de execução de 5% do valor do contrato, em até 10 dias após a assinatura") }],
    };
    const doc = (await owner.query("insert into opportunity_documents (opportunity_id, external_id, titulo, tipo, url) values ($1,'demo','Edital fictício','Demonstração','#') returning id, opportunity_id, titulo, tipo, url", [o.id])).rows[0];
    const bytes = Buffer.from(textos.join("\n\n"));
    await gravarVersao(worker, { ...doc, sha: null, versao: null }, { sha256: await guardar(dir, bytes), bytes: bytes.length, formato: "txt", status: "lido", avisos: [], paginas, trechos: localizarTrechos(paginas), diferencas: null });
    const lidas = paginas.map((p) => ({ ...p, documento: "Edital fictício" }));
    await gravarExigidos(worker, o.id, documentosExigidos(lidas));
    await owner.query("update opportunities set detalhado_em=now() where id=$1", [o.id]);
    const a = await abrirAnalise(worker, o.id, "exemplo-ficticio", "exemplo-ficticio", "demo"), r = verificar(ia, lidas);
    if (r.descartados || r.resumo == null) throw new Error("O exemplo fictício não passou na verificação de citações");
    await concluirAnalise(worker, a.id, r, { modelo: "exemplo-ficticio", entrada: 0, saida: 0, custoUsd: 0 });
    await owner.query("insert into analysis_requests (tenant_id, opportunity_id, status) values ($1,$2,'concluida') on conflict do nothing", [tenantId, o.id]);
    await recalcular(worker, { ids: [o.id] });
  }
  return alvos.length;
}
