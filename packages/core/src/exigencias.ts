import type { DocumentoExigido, Fase, LocalExigencia, PaginaLida } from "./analise";
import { Clausulas, momentoNaClausula } from "./clausulas";
import { normalizar } from "./text";

/**
 * Documentos de habilitação mais comuns. `edital` precisa ser específico (só a exigência, não a menção);
 * `cadastro` reconhece o nome que a empresa digitou no perfil.
 */
export const HABILITACAO: { id: string; nome: string; edital: RegExp; cadastro: RegExp }[] = [
  { id: "fgts", nome: "Regularidade do FGTS", edital: /\b(regularidade|certificado|certidao).{0,90}(\bfgts\b|f g t s|fundo de garantia)/, cadastro: /fgts|fundo de garantia/ },
  { id: "federal", nome: "Certidão federal e dívida ativa da União", edital: /\bregularidade.{0,60}(fazenda (publica )?(nacional|federal)|(creditos tributarios|tributos) federais|divida ativa da uniao)|cert\w+.{0,160}(tributos federais|creditos tributarios federais|divida ativa da uniao)|fazenda federal relativa a/, cadastro: /federal|uniao|pgfn|receita|fazenda nacional/ },
  { id: "estadual", nome: "Regularidade estadual", edital: /\bregularidade.{0,90}fazenda (\w+ ){0,3}estadual|cert\w+.{0,60}(tributos estaduais|icms)|fazenda estadual.{0,30}certidao|certidao emitida pela fazenda estadual/, cadastro: /estadual|icms/ },
  { id: "municipal", nome: "Regularidade municipal", edital: /\bregularidade.{0,50}fazenda (\w+ ){0,5}municipal|cert\w+.{0,120}(tributos (municipais|mobiliarios)|issqn)/, cadastro: /municipa|issqn?\b|mobiliari/ },
  { id: "cndt", nome: "Certidão trabalhista (CNDT)", edital: /certid\w+ negativa.{0,40}trabalhista|debitos (inadimplidos )?(perante|trabalhistas)|\bcndt\b|\bregularidade perante a justica do trabalho/, cadastro: /trabalhista|cndt/ },
  { id: "falencia", nome: "Certidão negativa de falência", edital: /certid\w+.{0,40}falencia/, cadastro: /falencia|recuperacao judicial|concordata/ },
  { id: "balanco", nome: "Balanço patrimonial", edital: /balanco patrimonial.{0,120}(exercicio|apresenta|demonstra)|apresenta.{0,60}balanco patrimonial/, cadastro: /balanco/ },
  { id: "atestado", nome: "Atestado de capacidade técnica", edital: /atestados?\b.{0,80}(fornecid|emitid|expedid)|comprovacao.{0,150}atestado|(apresentacao de|comprovad\w por( meio de)?) atestados?( s)? de capacidade|(?<!exceto para )atestados?( s)? de capacidade tecnic\w+( operacional)? que (comprov|demonstr)/, cadastro: /atestado|capacidade tecnica/ },
  { id: "rntrc", nome: "Registro na ANTT (RNTRC)", edital: /\brntrc\b|registro nacional d\w+ transportador\w*/, cadastro: /rntrc|antt/ },
  { id: "conselho", nome: "Registro em conselho profissional", edital: /(registro|inscricao) (da (empresa|licitante) )?(no|na|junto ao|perante o) (\w+ ){0,3}(conselho|entidade profissional|crea|cau|crq)\b/, cadastro: /conselho|\bcrea\b|\bcau\b|\bcrq\b/ },
  { id: "sanitaria", nome: "Licença sanitária", edital: /(licenca|alvara) (de funcionamento )?(da vigilancia )?sanitari|autorizacao de funcionamento.{0,40}anvisa/, cadastro: /sanitari|anvisa/ },
];

/** Frase do texto original em volta da posição achada no texto normalizado (palavra a palavra). */
function contexto(texto: string, normal: string, indice: number, tamanho: number) {
  const inicio = normal.slice(0, indice).split(" ").length - 1, n = normal.slice(indice, indice + tamanho).trim().split(" ").length;
  const palavras = texto.split(/\s+/).flatMap((p) => normalizar(p).split(" ").filter(Boolean).map((_, i) => (i ? "" : p)));
  const i = Math.max(0, inicio - 6);
  return palavras.slice(i, inicio + n + 14).filter(Boolean).join(" ").slice(0, 400);
}

/** Indícios bem ao lado da exigência: valem mais que o título da seção. */
const AO_LADO: [Fase, RegExp][] = [
  ["pagamento", /(fins|efeitos?|condicao|condicionad\w+|liberacao|realizacao|antes|por ocasiao|requisitos?|documentos?) (\w+ ){0,3}(d[eo]s?|para|ao|a) (o |cada |demais )?pagamentos?|pedidos? de pagamento|valor a ser pago|(fatura|nota fiscal|pagamento) (\w+ ){0,22}(sicaf|deve(ra)? ser consultada)|(junto|acompanhad\w+|apresentacao|emissao|emitir|apresentar|entregar) (\w+ ){0,6}(nota fiscal|notas fiscais|fatura)|(nota|documento) fiscal (\w+ ){0,8}acompanhad\w+|mes (seguinte|subsequente) ao da prestacao|folha de pagamento|\b(gfip|sefip)\b|setor responsavel pela (fi)? ?s ?calizacao|pagamentos? (\w+ ){0,12}(mediante|condicionad\w+|cumpridos)|mensalmente|fiscalizacao mensal|a cada medicao|liquidacao da despesa|(guia|comprovante) d\w (guia de )?recolhimento|notas? fisca(l|is) (e|ou)( d\w)? faturas?|pagamentos? (\w+ ){0,6}apos (a |o )?(comprovacao|apresentacao)|antes (\w+ ){0,6}de qualquer pagamento|(quando|por ocasiao|cada) (\w+ ){0,2}faturamentos?/],
  ["contratacao", /assinatura d\w+ (termo de )?(contrato|ata)|(assinar|subscrever|firmar) o (termo de )?contrato|convocad\w+ (\w+ ){0,4}contrato|(ato|momento|ocasiao) da assinatura|assinatura do termo contratual|celebracao do contrato|formaliza\w+ d\w+ contrat\w+|(retirada|emissao|recebimento) da nota de empenho|antes da (contratacao|assinatura|emissao)|manter (\w+ ){0,8}(durante|condicoes)|manutencao (\w+ ){0,3}(condicoes|regularidade)|durante (toda )?a (execucao|vigencia)|na vigencia d\w+ contrat|prorrogacao do contrato|fiscalizacao do cumprimento das obrigacoes|inicio da execucao|ordem de (inicio|servico)|(obrigacoes|deveres) d\w+ contratad\w+|sera consultad\w+|sera verificad\w+ .{0,60}(cadin|ceis)|para contratar/],
  ["habilitacao", /\b(licitantes?|proponentes?) (devera\w*|apresent\w+)|(documentacao|qualificacao|capacitacao|capacidade|aptidao) (tecnic\w+|operacional)|analise economico financeira|abertura d\w+ (certame|licitacao|sessao)/],
  ["proposta", /(envelope|volume|conteudo|avaliacao|pontuacao|julgamento) (\w+ ){0,3}proposta tecnica|pontua\w+ .{0,60}atestado|junt\w+ (com|a) (a )?proposta/],
];
/** "A contratada deverá": aparece em toda parte, só decide quando não há outro indício por perto nem título. */
const FRACO = /\bcontratad[ao] (devera|deve|fica|se obriga)/;
/** "…deverá apresentar os seguintes documentos:" governa a lista inteira, mesmo com o item longe da frase. */
const ABRE_LISTA = /(serao exigid\w+|seguintes (documentos|certidoes|comprovantes)|documentos (abaixo|adiante)|(obrigacoes|certidoes|comprovantes) (abaixo|a seguir)|documentacao abaixo|(apresentar|apresentacao) (\w+ ){0,6}(seguintes?|abaixo))|acompanhad\w+ d\w+ (prova|certid\w+|comprov\w+)|\b(devera|deverao|se obriga a) apresentar(?= \d)/g;
const LISTA = 2500;
/** Atestado de capacidade e balanço provam a capacidade de quem disputa: fora daí, só com indício ao lado. */
const DE_QUEM_DISPUTA = new Set(["atestado", "balanco"]);
/** Licença e registro de quem disputa, mesmo quando aparecem nos requisitos do termo de referência. */
const DA_EMPRESA = new Set(["sanitaria", "conselho"]);
const DE_LICITANTE = /\b(licitantes?|proponentes?|empresa (participante|distribuidora|proponente|vencedora))\b/;
const REQUISITOS = /\brequisitos (tecnicos|(da|de) (contratacao|qualidade))\b/;
/** O momento dito logo depois da exigência vale mais que o que veio antes: "…e apresentar a CNDT no ato do pagamento". */
const NO_PAGAMENTO = /^.{0,60}\b(no ato|no momento|por ocasiao|antes) d\w+ (cada )?pagamentos?\b/;
/** Usa o nome do documento para outra coisa: papel que o órgão emite, vistoria, documento de subcontratado, certificação de produto. */
const NAO_PEDE = /\b(quitacao|cobrir) (\w+ ){0,4}$|\b(inmetro|underwriters) (\w+ ){0,12}$|desobriga (\w+ ){0,12}$|\bcujos? $|subcontratad\w+ (\w+ ){0,12}$|\bzelar (\w+ ){0,45}$|\bcontratante devera verificar (\w+ ){0,30}$|(certifica\w+ d\w+ produtos?|laboratorio (\w+ ){0,3}acreditado) (\w+ ){0,12}$|\blaudo (\w+ ){0,12}$|\bresponsavel (\w+ ){0,3}numero de $/;
/** Registro do contador que assina a declaração de porte ou o balanço: não é o conselho da empresa. */
const DO_CONTADOR = /conselho regional de contabilidade|assinatura do (contador|tecnico)|\bcrc\b/;
/** Títulos e frases que abrem uma seção. O mais próximo antes da exigência define a fase. */
const SECOES: [Fase, RegExp][] = [
  ["habilitacao", /habilitacao (juridica|fiscal|social|economic\w+|tecnica)|qualificacao (tecnic|economic)\w+|(documentos?|documentacao|exigencias|requisitos|criterios|condicoes|fase|fins|efeito) (\w+ ){0,2}(de|da|para|a) (a |sua )?habilitacao|\d (da )?habilitacao\b|regularidade fiscal (\w+ )?e trabalhista|prova de inscricao (no|na|estadual|municipal)|ato constitutivo|contrato social|registro comercial/],
  ["pagamento", /clausula \w+ (\w+ )?d[aeo]s? (\w+ ){0,3}pagamentos?\b|\d (d[aeo]s? )?(condicoes (de|do) |forma de |prazo de )?pagamentos?\b|criterios de medicao|(prazo|forma|condicoes) (de|do|para) pagamento|\d (da )?liquidacao\b|liquidacao (da despesa|e pagamento)|setor responsavel pela fiscalizacao|fins de pagamento/],
  ["contratacao", /\d (d[aeo]s? )?(obrigacoes|contratacao|gestao do contrato|fiscalizacao|garantia|sancoes|execucao|assinatura|instrumento contratual|termo de contrato|extincao|vigencia|alteracoes)\b|obrigacoes d\w+ contratad\w+|clausula (\w+ )(\w+ )?|gestao e fiscalizacao|no ato da assinatura/],
  ["proposta", /\d (d[ao]s? )?(proposta tecnica|propostas? de precos?|preenchimento da proposta)\b/],
];
/** Fala do documento sem pedi-lo: exceções, regras de matriz e filial, prazo extra da microempresa, conferência do que já foi entregue. */
const SO_MENCIONA = /(exceto|salvo|ressalvad\w+|dispensad\w+|a excecao|com excecao) (\w+ ){0,12}$|legitimidade d\w+ $|nao apresentacao (\w+ ){0,4}$|(restricao|regulariza\w+) (\w+ ){0,10}$|falsidade (\w+ ){0,6}$|substitu\w+ (\w+ ){0,5}$/;
const ANTES = 230, DEPOIS = 110, SECAO = 9000;
/** Última ocorrência antes do fim do texto. */
const ultima = (r: RegExp, t: string) => { let i = -1; for (const m of t.matchAll(new RegExp(r.source, "g"))) i = m.index; return i; };
/** "Certidões que tenham sido exigidas para fins de habilitação" é remissão, não título. Troca por x para manter as posições. */
const REMISSAO = /exigid\w+ (?!(\w+ ){0,4}(momento|fase))(\w+ ){0,6}habilitacao( na (contratacao|licitacao))?/g;
function faseDe(id: string, corrido: string, inicio: number, fim: number): { fase: Fase; certa: boolean } {
  const antes = corrido.slice(Math.max(0, inicio - ANTES), inicio), depois = corrido.slice(fim, fim + DEPOIS);
  // um título de habilitação entre o indício e a exigência encerra o assunto anterior
  const titulo = ultima(SECOES[0]![1], antes);
  let perto: { fase: Fase; i: number } | null = null;
  for (const [fase, r] of AO_LADO) { const i = ultima(r, antes + corrido.slice(inicio, fim)); if (i > titulo && i > (perto?.i ?? -1)) perto = { fase, i }; }
  if (perto?.fase === "contratacao" && NO_PAGAMENTO.test(depois)) return { fase: "pagamento", certa: true };
  if (perto) return { fase: perto.fase, certa: true };
  if (titulo < 0) for (const [fase, r] of AO_LADO) if (fase === "pagamento" && r.test(depois)) return { fase, certa: true };
  if (titulo < 0) {
    // item de lista: vale a frase que abriu a lista, se nenhum título de habilitação veio depois dela
    const longe = corrido.slice(Math.max(0, inicio - LISTA), inicio), abertura = [...longe.matchAll(ABRE_LISTA)].at(-1);
    if (abertura && ultima(SECOES[0]![1], longe.slice(abertura.index)) < 0) {
      const frase = longe.slice(Math.max(0, abertura.index - 160), abertura.index + 110);
      let dona: { fase: Fase; i: number } | null = null;
      for (const [fase, r] of [...AO_LADO, SECOES[0]!]) { const i = ultima(r, frase); if (i > (dona?.i ?? -1)) dona = { fase, i }; }
      if (dona) return { fase: dona.fase, certa: true };
    }
  }
  if (DE_QUEM_DISPUTA.has(id)) return { fase: "habilitacao", certa: titulo >= 0 };
  const trecho = corrido.slice(Math.max(0, inicio - SECAO), inicio);
  let secao: { fase: Fase; i: number } | null = null;
  for (const [fase, r] of SECOES) { const i = ultima(r, trecho); if (i > (secao?.i ?? -1)) secao = { fase, i }; }
  if (secao?.fase === "contratacao" && DA_EMPRESA.has(id) && !FRACO.test(antes) && (DE_LICITANTE.test(corrido.slice(fim, fim + 2 * DEPOIS)) || ultima(REQUISITOS, trecho) > secao.i)) return { fase: "habilitacao", certa: true };
  if (secao?.fase !== "habilitacao" && FRACO.test(antes)) return { fase: secao?.fase === "pagamento" ? "pagamento" : "contratacao", certa: true };
  return { fase: secao?.fase ?? "habilitacao", certa: !!secao };
}

/** Busca por termos, sem IA: indica o que o texto cita como exigência, em que fase e onde. */
export function documentosExigidos(paginas: (PaginaLida & { documento: string })[]): DocumentoExigido[] {
  interface Achado extends LocalExigencia { fase: Fase; certa: boolean; menciona: boolean }
  const achados = new Map<string, Achado[]>(), corridos = new Map<string, string>(), clausulas = new Map<string, Clausulas>();
  for (const p of paginas) {
    const trilha = (clausulas.get(p.documento) ?? clausulas.set(p.documento, new Clausulas()).get(p.documento)!).ler(p.texto);
    const normal = normalizar(p.texto), anterior = corridos.get(p.documento) ?? "", corrido = `${anterior} ${normal.replace(REMISSAO, (x) => "x".repeat(x.length))}`, base = anterior.length + 1;
    for (const h of HABILITACAO) for (const m of normal.matchAll(new RegExp(h.edital.source, "g"))) {
      const i = base + m.index;
      if (NAO_PEDE.test(corrido.slice(Math.max(0, i - 320), i)) || /^atestados? de (conformidade|vistoria|visita|execucao|recebimento)/.test(m[0]) || (h.id === "conselho" && DO_CONTADOR.test(corrido.slice(Math.max(0, i - 200), i + m[0].length + 60)))) continue;
      const l = achados.get(h.id) ?? achados.set(h.id, []).get(h.id)!;
      const { fase: pista, certa } = faseDe(h.id, corrido, i, i + m[0].length);
      // as expressões em volta não bastam para afirmar "contratação": quem decide é a cláusula, e na dúvida o usuário confere
      const fase = pista === "contratacao" ? momentoNaClausula(trilha(normal.slice(0, m.index).split(" ").length - 1)) : pista;
      if (l.some((x) => x.fase === fase && x.certa >= certa && !x.menciona)) continue;
      l.push({ fase, certa, menciona: SO_MENCIONA.test(corrido.slice(Math.max(0, i - 120), i)), documento: p.documento, unidade: p.unidade, numero: p.numero, trecho: contexto(p.texto, normal, m.index, m[0].length) });
    }
    corridos.set(p.documento, corrido.slice(-SECAO));
  }
  const peso = (x: Achado) => (x.menciona ? 4 : 0) + (x.fase === "habilitacao" ? 0 : 2) + (x.certa && x.fase !== "conferir" ? 0 : 1);
  return HABILITACAO.flatMap((h) => {
    const l = [...(achados.get(h.id) ?? [])].sort((a, b) => peso(a) - peso(b)), p = l[0];
    if (!p) return [];
    const local = ({ documento, unidade, numero, trecho }: Achado): LocalExigencia => ({ documento, unidade, numero, trecho });
    const outras = l.filter((x, i) => x.fase !== p.fase && x.certa && !x.menciona && l.findIndex((y) => y.fase === x.fase && !y.menciona && y.certa) === i).map((x) => ({ ...local(x), fase: x.fase }));
    return [{ id: h.id, nome: h.nome, ...local(p), fase: p.fase, ...(outras.length ? { outras } : {}) }];
  });
}
/** Só o que decide a habilitação: é isto que conta na nota. */
export const daHabilitacao = <T extends DocumentoExigido>(l: T[]) => l.filter((d) => (d.fase ?? "habilitacao") === "habilitacao");
export interface Conferencia extends DocumentoExigido { situacao: "consta" | "vencido" | "nao_consta"; validade: string | null }
/** Compara o que o edital cita com o que a empresa cadastrou. Não atesta habilitação: não lê as certidões. */
export function conferirDocumentos(exigidos: DocumentoExigido[], certidoes: { nome: string; validade: string | null }[], ate: string): Conferencia[] {
  return exigidos.map((e) => {
    const minhas = certidoes.filter((c) => documentoDoCadastro(c.nome).includes(e.id));
    const valida = minhas.find((c) => !c.validade || c.validade >= ate);
    const c = valida ?? minhas[0];
    return { ...e, situacao: valida ? "consta" : c ? "vencido" : "nao_consta", validade: c?.validade ?? null };
  });
}
export const documentoDoCadastro = (nome: string) => HABILITACAO.filter((h) => h.cadastro.test(normalizar(nome))).map((h) => h.id);
