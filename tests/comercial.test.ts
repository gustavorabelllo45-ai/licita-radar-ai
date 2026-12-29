import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { perfilSchema, preferenciasSchema, type Papel } from "@licita/core";
import * as db from "@licita/db";
import { normalizarPncp } from "@licita/sources";
import { emailConvite } from "@licita/notify";
import { dono, limparBanco, pncp, poolApp, poolWorker } from "./fixtures";

// DADOS FICTÍCIOS.
const owner = dono(), app = poolApp(), worker = poolWorker();
type Conta = { tenantId: string; userId: string; token: string };
const senha = "senha-de-teste-1", ids: string[] = [];
let a: Conta, b: Conta, plataforma: Conta;
const q = (c: Conta) => ({ tenant_id: c.tenantId, user_id: c.userId });
const em = <T>(c: Conta, fn: Parameters<typeof db.comTenant<T>>[2]) => db.comTenant(app, c.tenantId, fn, c.userId);
const plano = (c: Conta, code: string, status = "ativa") => owner.query("select app.aplicar_assinatura($1,$2,$3,null)", [c.tenantId, code, status]);
const conta = async (email: string, empresa: string) => (await db.cadastrar(app, { email, nome: `Nome ${email}`, senha, empresa }))!;
async function convidar(quem: Conta, email: string, papel: Papel, porEmail = true) { const t = db.novoToken(); return { r: await em(quem, (d) => db.criarConvite(d, email, papel, t.hash, porEmail)), token: t.token }; }
async function entrou(quem: Conta, email: string, papel: Papel) { const c = await convidar(quem, email, papel); expect(c.r).toBe("ok"); return await db.aceitarConvite(app, c.token, { senha, nome: "Pessoa Nova" }) as Conta; }
const cartao = async (c: Conta, i: number) => { const r = await em(c, (d) => db.criarCartao(d, q(c), ids[i]!)); if (r === "limite") throw new Error("limite"); return r.id; };

beforeAll(async () => {
  await limparBanco(owner);
  [a, b, plataforma] = [await conta("a@teste.invalid", "Empresa A"), await conta("b@teste.invalid", "Empresa B"), await conta("operador@teste.invalid", "Plataforma")];
  for (let i = 1; i <= 15; i++) await db.ingerir(worker, normalizarPncp(pncp(i), "/x"));
  await db.ingerir(worker, { ...normalizarPncp(pncp(99, { numeroControlePNCP: "DEMO-99" }), "demo"), fonte: "DEMO" });
  ids.push(...(await owner.query("select id from opportunities where not is_demo order by numero_controle_pncp")).rows.map((r) => r.id));
  await plano(a, "premium"); await plano(b, "basico");
});
afterAll(() => Promise.all([owner.end(), app.end(), worker.end()]));

describe("assinatura", () => {
  it("conta nova começa em teste de 14 dias; vencido, cai para o Básico", async () => {
    const s = (await db.lerSessao(app, plataforma.token))!;
    expect(s.assinatura).toBe("teste"); expect((s.periodo_ate!.getTime() - Date.now()) / 864e5).toBeCloseTo(14, 1);
    const c = await conta("vencida@teste.invalid", "Vencida"); await owner.query("select app.aplicar_assinatura($1,'pro','teste',now()-interval '1 minute')", [c.tenantId]);
    expect(await db.encerrarTestes(worker)).toBe(1); expect(await db.encerrarTestes(worker)).toBe(0);
    expect(await db.lerSessao(app, c.token)).toMatchObject({ plano: "basico", assinatura: "encerrada" });
  });
  it("suspensão derruba sessões, impede entrada e para os alertas", async () => {
    const c = await conta("susp@teste.invalid", "Suspensa"); await plano(c, "pro", "suspensa");
    expect(await db.lerSessao(app, c.token)).toBeNull();
    expect(await db.entrar(app, "susp@teste.invalid", senha)).toBe("suspensa"); expect(await db.entrar(app, "susp@teste.invalid", "errada")).toBeNull();
    expect((await db.destinatarios(worker)).some((d) => d.tenant_id === c.tenantId)).toBe(false);
    await plano(c, "pro"); expect(await db.entrar(app, "susp@teste.invalid", senha)).toMatchObject({ tenantId: c.tenantId });
  });
  it("só o dono pede plano, e o pedido não muda o plano sozinho", async () => {
    expect(await em(b, (d) => db.pedirPlano(d, "pro"))).toBe("ok"); expect(await em(b, (d) => db.pedirPlano(d, "premium"))).toBe("ok");
    expect(await em(b, db.pedidoDePlano)).toBe("premium"); expect(await em(a, db.pedidoDePlano)).toBeUndefined();
    expect((await db.lerSessao(app, b.token))!.plano).toBe("basico");
    expect(await em(b, (d) => db.pedirPlano(d, "basico"))).toBe("atual"); expect(await em(b, (d) => db.pedirPlano(d, "x"))).toBe("inexistente");
  });
  it("a web não altera assinatura, planos nem se promove a administrador", async () => {
    for (const s of ["update subscriptions set status='ativa'", "update plans set limites='{}'", "update users set admin_plataforma=true", "select app.aplicar_assinatura(null,'premium','ativa',null)", "select app.encerrar_testes()", "insert into plan_requests (tenant_id, plano) values (gen_random_uuid(),'pro')", "select token_hash from invites", "select * from daily_access"])
      await expect(em(a, (d) => d.query(s)), s).rejects.toThrow(/permission denied/);
    for (const s of ["select * from subscriptions", "select * from crm_comments", "select * from invites"]) await expect(worker.query(s), s).rejects.toThrow(/permission denied/);
  });
});

describe("equipe", () => {
  it("convite por e-mail cria a pessoa com e-mail confirmado e vale uma vez", async () => {
    const c = await convidar(a, "Ana.Lista@teste.invalid", "analista");
    expect(await db.verConvite(app, c.token)).toEqual({ empresa: "Empresa A", email: "ana.lista@teste.invalid", papel: "analista", tem_conta: false });
    const s = await db.aceitarConvite(app, c.token, { senha, nome: "Ana" }) as Conta;
    expect(await db.lerSessao(app, s.token)).toMatchObject({ papel: "analista", tenant_id: a.tenantId, email_verificado: true });
    expect(await db.aceitarConvite(app, c.token, { senha, nome: "Ana" })).toBe("invalido");
    expect((await convidar(a, "ana.lista@teste.invalid", "leitor")).r).toBe("membro");
  });
  it("link entregue à mão não confirma o e-mail; vencido não vale", async () => {
    const c = await convidar(a, "mao@teste.invalid", "leitor", false), s = await db.aceitarConvite(app, c.token, { senha, nome: "Mao" }) as Conta;
    expect((await db.lerSessao(app, s.token))!.email_verificado).toBe(false);
    const v = await convidar(a, "tarde@teste.invalid", "leitor"); await owner.query("update invites set expira_em=now()");
    expect(await db.verConvite(app, v.token)).toBeNull(); expect(await db.aceitarConvite(app, v.token, { senha, nome: "x" })).toBe("invalido");
  });
  it("quem já tem conta precisa da própria senha e alterna entre empresas", async () => {
    const c = await convidar(a, "b@teste.invalid", "analista");
    expect(await db.aceitarConvite(app, c.token, { senha: "senha-de-outro-1" })).toBe("senha");
    const s = await db.aceitarConvite(app, c.token, { senha }) as Conta;
    expect(await db.lerSessao(app, s.token)).toMatchObject({ user_id: b.userId, tenant_id: a.tenantId, papel: "analista", empresas: 2 });
    expect((await em(b, db.minhasEmpresas)).map((e) => e.nome)).toEqual(["Empresa A", "Empresa B"]);
    expect(await db.trocarEmpresa(app, s.token, b.tenantId)).toBe(true); expect(await db.lerSessao(app, s.token)).toMatchObject({ tenant_id: b.tenantId, papel: "owner" });
    expect(await db.trocarEmpresa(app, s.token, plataforma.tenantId)).toBe(false);
    expect(await em(a, (d) => db.removerMembro(d, b.userId))).toBe("ok"); expect(await db.lerSessao(app, b.token)).not.toBeNull();
  });
  it("vagas do plano valem para convites, inclusive simultâneos", async () => {
    await plano(b, "pro");
    const vagas = (await owner.query("select app.vagas($1,'')", [b.tenantId])).rows[0].vagas as number;
    const rs = await Promise.all(Array.from({ length: vagas + 3 }, (_, i) => convidar(b, `c${i}@teste.invalid`, "leitor")));
    expect(rs.filter((r) => r.r === "ok")).toHaveLength(vagas);
    // plano menor depois do convite: a vaga é conferida de novo ao aceitar
    await plano(b, "basico"); expect((await convidar(b, "x@teste.invalid", "leitor")).r).toBe("limite"); expect(await db.aceitarConvite(app, rs.find((r) => r.r === "ok")!.token, { senha, nome: "x" })).toBe("limite");
    for (const c of await em(b, db.lerConvites)) expect(await em(b, (d) => db.cancelarConvite(d, c.id))).toBe(true);
  });
  it("hierarquia: administrador não mexe em dono nem em administrador; sempre sobra um dono", async () => {
    const adm = await entrou(a, "adm@teste.invalid", "admin"), adm2 = await entrou(a, "adm2@teste.invalid", "admin"), ana = await entrou(a, "ana2@teste.invalid", "analista");
    expect((await convidar(adm, "n@teste.invalid", "admin")).r).toBe("sem_permissao"); expect((await convidar(ana, "n@teste.invalid", "leitor")).r).toBe("sem_permissao");
    for (const alvo of [a, adm2]) { expect(await em(adm, (d) => db.mudarPapel(d, alvo.userId, "leitor"))).toBe("sem_permissao"); expect(await em(adm, (d) => db.removerMembro(d, alvo.userId))).toBe("sem_permissao"); }
    expect(await em(adm, (d) => db.mudarPapel(d, adm.userId, "owner"))).toBe("sem_permissao"); expect(await em(ana, (d) => db.mudarPapel(d, ana.userId, "admin"))).toBe("sem_permissao");
    expect(await em(adm, (d) => db.mudarPapel(d, ana.userId, "leitor"))).toBe("ok");
    expect(await em(a, (d) => db.mudarPapel(d, a.userId, "leitor"))).toBe("ultimo_dono"); expect(await em(a, (d) => db.removerMembro(d, a.userId))).toBe("ultimo_dono");
    expect(await em(a, (d) => db.mudarPapel(d, b.userId, "leitor"))).toBe("inexistente");
    // sair da última empresa apaga a pessoa e derruba a sessão
    expect(await em(adm2, (d) => db.removerMembro(d, adm2.userId))).toBe("ok"); expect(await db.lerSessao(app, adm2.token)).toBeNull();
    expect((await owner.query("select 1 from users where id=$1", [adm2.userId])).rowCount).toBe(0);
  });
  it("não vê equipe nem convites de outra empresa; tenant sem vínculo não devolve nada", async () => {
    await convidar(a, "pendente@teste.invalid", "leitor");
    expect(await em(b, db.lerConvites)).toEqual([]); expect((await em(b, db.lerEquipe)).map((m) => m.email)).toEqual(["b@teste.invalid"]);
    expect(await db.comTenant(app, a.tenantId, db.lerEquipe, b.userId)).toEqual([]);
  });
  it("e-mail do convite escapa nomes e leva o link", () => {
    const m = emailConvite("<b>X</b>", "Ana", "https://licita.test", "TOK");
    expect(m.html).toContain("https://licita.test/convite#t=TOK"); expect(m.html).not.toContain("<b>X</b>"); expect(m.texto).not.toContain("null");
  });
});

describe("CRM", () => {
  it("percorre as etapas com histórico e não duplica cartão", async () => {
    const id = await cartao(a, 0); expect(await em(a, (d) => db.criarCartao(d, q(a), ids[0]!))).toEqual({ id, novo: false });
    expect(await em(a, (d) => db.alterarCartao(d, q(a), id, { etapa: "preparando", valorProposta: 90000 }))).toBe(true);
    await em(a, (d) => db.alterarCartao(d, q(a), id, { etapa: "preparando" }));
    await em(a, (d) => db.comentar(d, q(a), id, "<script>oi</script>")); await em(a, (d) => db.criarTarefa(d, q(a), id, { titulo: "Certidão", venceEm: "2020-01-01", responsavel: a.userId, lembreteDias: 1 }));
    const c = (await em(a, (d) => db.lerCartao(d, id, true)))!;
    expect(c).toMatchObject({ etapa: "preparando", valor_proposta: 90000, tarefas_abertas: 1, tarefas_atrasadas: 1 }); expect(c.atividades.map((x) => x.tipo)).toEqual(["tarefa_criada", "valor", "etapa", "criado"]);
    expect(await em(a, (d) => db.concluirTarefa(d, q(a), id, c.tarefas[0]!.id, true))).toBe(true); expect(await em(a, (d) => db.concluirTarefa(d, q(a), id, c.tarefas[0]!.id, true))).toBe(false);
    await em(a, (d) => db.alterarCartao(d, q(a), id, { etapa: "vencida" }));
    expect((await em(a, (d) => db.lerQuadro(d, true))).resumo).toMatchObject({ ativos: 0, ganhas: 1, perdidas: 0, valor_ganho: 90000 });
  });
  it("outra empresa não vê, não altera nem anexa nada ao cartão", async () => {
    const id = await cartao(a, 1);
    expect(await em(b, (d) => db.lerCartao(d, id, true))).toBeNull(); expect(await em(b, (d) => db.alterarCartao(d, q(b), id, { etapa: "perdida" }))).toBe(false); expect(await em(b, (d) => db.apagarCartao(d, id))).toBe(false);
    await expect(em(b, (d) => db.comentar(d, q(b), id, "x"))).rejects.toMatchObject({ code: "23503" }); await expect(em(b, (d) => db.comentar(d, q(a), id, "x"))).rejects.toThrow(/row-level security/);
    await expect(em(a, (d) => db.alterarCartao(d, q(a), id, { responsavel: b.userId }))).rejects.toMatchObject({ code: "23503" });
    const demo = (await owner.query("select id from opportunities where is_demo")).rows[0].id; await expect(em(a, (d) => db.criarCartao(d, q(a), demo))).rejects.toThrow(/row-level security/);
  });
  it("leitor consulta, mas o banco recusa escrita; comentário só o autor apaga", async () => {
    const id = await cartao(a, 2), l = await entrou(a, "leitor@teste.invalid", "leitor");
    expect(await em(l, (d) => db.lerCartao(d, id, true))).not.toBeNull(); expect(await em(l, (d) => db.alterarCartao(d, q(l), id, { etapa: "perdida" }))).toBe(false); expect(await em(l, (d) => db.apagarCartao(d, id))).toBe(false);
    await expect(em(l, (d) => db.criarCartao(d, q(l), ids[5]!))).rejects.toThrow(/row-level security/); await expect(em(l, (d) => db.comentar(d, q(l), id, "x"))).rejects.toThrow(/row-level security/);
    await em(a, (d) => db.comentar(d, q(a), id, "nota")); const [c] = (await em(a, (d) => db.lerCartao(d, id, true)))!.comentarios;
    expect(await em(l, (d) => db.apagarComentario(d, id, c!.id))).toBe(false); expect(await em(a, (d) => db.apagarComentario(d, id, c!.id))).toBe(true);
  });
  it("limite do plano segura cartões simultâneos e reaberturas", async () => {
    await plano(b, "basico"); const rs = await Promise.all(ids.slice(0, 14).map((o) => em(b, (d) => db.criarCartao(d, q(b), o))));
    const criados = rs.filter((r) => r !== "limite") as { id: string }[]; expect(criados).toHaveLength(10);
    expect(await em(b, (d) => db.alterarCartao(d, q(b), criados[0]!.id, { etapa: "descartada" }))).toBe(true);
    expect(await em(b, (d) => db.criarCartao(d, q(b), ids[14]!))).toMatchObject({ novo: true });
    expect(await em(b, (d) => db.alterarCartao(d, q(b), criados[0]!.id, { etapa: "analise" }))).toBe("limite"); expect(await em(b, (d) => db.alterarCartao(d, q(b), criados[1]!.id, { etapa: "analise" }))).toBe(true);
    expect(await em(b, db.lerConsumo)).toMatchObject({ cartoes: 10, usuarios: 1 });
  });
  it("quem sai da equipe deixa cartões e tarefas sem responsável", async () => {
    const x = await entrou(a, "sai@teste.invalid", "analista"), id = await cartao(x, 3); await em(x, (d) => db.criarTarefa(d, q(x), id, { titulo: "T1", venceEm: null, responsavel: x.userId, lembreteDias: 1 }));
    expect(await em(a, (d) => db.removerMembro(d, x.userId))).toBe("ok");
    const c = (await em(a, (d) => db.lerCartao(d, id, true)))!; expect(c.responsavel_id).toBeNull(); expect(c.tarefas[0]!.responsavel_id).toBeNull(); expect(c.atividades).toHaveLength(2);
  });
  it("lembrete de tarefa chega ao responsável uma vez, só na janela", async () => {
    const id = await cartao(a, 4), dia = (n: number) => new Date(Date.now() - 3 * 36e5 + n * 864e5).toISOString().slice(0, 10);
    for (const [titulo, venceEm, responsavel] of [["perto", dia(1), a.userId], ["longe", dia(6), a.userId], ["sem dono", dia(1), null], ["sem data", null, a.userId]] as const) await em(a, (d) => db.criarTarefa(d, q(a), id, { titulo, venceEm, responsavel, lembreteDias: 1 }));
    const gerar = async () => { for (const d of await db.destinatarios(worker, q(a))) await db.gerarAlertas(worker, d); }; await gerar(); await gerar();
    expect((await owner.query("select dados->>'titulo' t from notifications where tipo='tarefa' and tenant_id=$1", [a.tenantId])).rows).toEqual([{ t: "perto" }]);
  });
});

describe("limite de estados nos alertas", () => {
  it("Básico recebe só o primeiro estado do perfil; planos maiores, todos", async () => {
    const c = await conta("uf@teste.invalid", "Estados");
    await em(c, async (d) => { await db.salvarPerfil(d, c.tenantId, 1, perfilSchema.parse({ servicos: ["transporte de cargas"], estados: ["RJ", "SP"] })); await db.salvarPreferencias(d, preferenciasSchema.parse({ scoreMinimo: 40 })); });
    await db.recalcular(worker, { tenantId: c.tenantId }); await owner.query("update notification_preferences set alertas_desde=now()-interval '1 day' where tenant_id=$1", [c.tenantId]);
    const gerar = async () => { const [d] = await db.destinatarios(worker, q(c)); return [d!.monitorados, await db.gerarAlertas(worker, d!)] as const; };
    await plano(c, "basico"); expect(await gerar()).toEqual([["RJ"], 0]);
    await plano(c, "pro"); const [m, n] = await gerar(); expect(m).toBeNull(); expect(n).toBeGreaterThan(0);
  });
});

describe("administração da plataforma", () => {
  const troca = { plano: "pro", status: "ativa", ate: null } as const;
  it("é negada pelo banco a quem não é administrador, mesmo dono de empresa", async () => {
    for (const f of [(d: db.Db) => db.adminResumo(d), (d: db.Db) => db.adminEmpresas(d, { pagina: 1, porPagina: 5 }), (d: db.Db) => db.adminAssinatura(d, a.tenantId, troca), (d: db.Db) => db.adminPlano(d, "pro", { preco: 1, usuarios: 1, analises: 1, cartoes: 1 })])
      await expect(em<unknown>(a, f)).rejects.toMatchObject({ code: "42501" });
  });
  it("troca plano, atende o pedido, audita e resume uso", async () => {
    await owner.query("update users set admin_plataforma=true where id=$1", [plataforma.userId]); await em(b, (d) => db.pedirPlano(d, "pro"));
    const [primeira] = await em(plataforma, (d) => db.adminEmpresas(d, { pagina: 1, porPagina: 5 })); expect(primeira).toMatchObject({ nome: "Empresa B", pedido: "pro", cartoes: 10, contato: "b@teste.invalid" });
    expect(await em(plataforma, (d) => db.adminAssinatura(d, b.tenantId, troca))).toBe(true);
    expect((await db.lerSessao(app, b.token))!.plano).toBe("pro"); expect(await em(b, db.pedidoDePlano)).toBeUndefined();
    expect((await owner.query("select detalhes->'depois'->>'plano' p from audit_logs where acao='plataforma.assinatura'")).rows).toEqual([{ p: "pro" }]);
    expect(await em(plataforma, (d) => db.adminEmpresas(d, { busca: "EMPRESA a", status: "ativa", pagina: 1, porPagina: 5 }))).toMatchObject([{ nome: "Empresa A", total: 1 }]);
    expect(await em(plataforma, (d) => db.adminEmpresas(d, { busca: "%", pagina: 1, porPagina: 5 }))).toEqual([]);
    const r = await em(plataforma, db.adminResumo); expect(r).toMatchObject({ pedidos: 0, analises_mes: 0, receita_prevista: null }); expect(r.ativas_sem_preco).toBe(r.ativas); expect(r.acessos).toHaveLength(30); expect(r.acessos.at(-1)!.total).toBeGreaterThanOrEqual(3);
  });
  it("prazo do teste vale até o fim do dia em Brasília; conta demo não é alterada", async () => {
    await em(plataforma, (d) => db.adminAssinatura(d, b.tenantId, { plano: "pro", status: "teste", ate: "2030-01-10" })); expect((await db.lerSessao(app, b.token))!.periodo_ate!.toISOString()).toBe("2030-01-11T02:59:59.000Z");
    await owner.query("update tenants set is_demo=true where id=$1", [b.tenantId]); expect(await em(plataforma, (d) => db.adminAssinatura(d, b.tenantId, troca))).toBe(false); await owner.query("update tenants set is_demo=false where id=$1", [b.tenantId]);
  });
  it("editar o plano muda limite e preço na hora", async () => {
    const antes = (await owner.query("select preco_mensal, limites from plans where code='pro'")).rows[0];
    try { expect(await em(plataforma, (d) => db.adminPlano(d, "pro", { preco: 199.9, usuarios: 4, analises: 30, cartoes: null }))).toBe(true); expect((await em(a, db.lerPlanos)).find((p) => p.code === "pro")).toMatchObject({ preco_mensal: 199.9, limites: { usuarios: 4, analises_mes: 30, score: true } }); expect((await em(a, db.lerPlanos)).find((p) => p.code === "pro")!.limites.crm_cartoes).toBeUndefined(); }
    finally { await owner.query("update plans set preco_mensal=$1, limites=$2 where code='pro'", [antes.preco_mensal, antes.limites]); }
  });
});
