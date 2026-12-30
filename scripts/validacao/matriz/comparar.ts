/** Antes e depois do vocabulário por ramo, na mesma amostra inédita. Sem IA e sem rede. Uso: npm run validar:comparar */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { calcularScore, documentosExigidos, perfilSchema } from "@licita/core";
import { sorteador, type Rotulo } from "./calculo";
import { SEGMENTOS } from "./perfis";

const dir = new URL("./", import.meta.url), a = JSON.parse(readFileSync(new URL("amostra-comparacao.json", dir), "utf8")), agora = new Date(), prazo = new Date(+agora + 15 * 864e5).toISOString();
/** Os mesmos negócios descritos com outras palavras: mostra quanto o resultado depende de como o cliente escreve. */
const OUTRAS_PALAVRAS: Record<string, Record<string, string[]>> = {
  LOG: { servicos: ["Fretes", "Transportadora de cargas", "Armazém geral", "Logística"] }, LIM: { servicos: ["Serviços de limpeza", "Facilities", "Porteiro", "Recepcionista", "Copeira", "Manutenção de áreas verdes"] },
  TI: { servicos: ["Fábrica de software", "Revenda de software", "Serviços de TI", "Nuvem"], produtos: ["Informática", "Impressoras"] }, SAU: { produtos: ["Remédios", "Produtos para saúde", "Aparelhos médicos", "Material de enfermagem"] },
  ALI: { servicos: ["Refeições coletivas", "Merenda escolar"], produtos: ["Alimentos", "Frutas e verduras", "Açougue"] }, ENG: { servicos: ["Construtora", "Obras", "Reformas", "Asfalto", "Projetos de arquitetura", "Manutenção de prédios"] },
  VIG: { servicos: ["Segurança patrimonial", "Vigilantes", "CFTV", "Catracas"] }, FRO: { servicos: ["Oficina mecânica"], produtos: ["Autopeças", "Pneus e câmaras"] },
};
const soma = (l: number[]) => l.reduce((x, y) => x + y, 0);
const segmentos = SEGMENTOS.map((s, ordem) => {
  const outro = perfilSchema.parse({ ...s.perfil, servicos: [], produtos: [], palavrasChave: [], ...OUTRAS_PALAVRAS[s.id] });
  const itens = a.itens.filter((x: any) => x.sorteio === "acaso" || x.sorteio.startsWith(s.id)).map((x: any) => {
    const nota = (p: typeof outro) => calcularScore(p, { objeto: x.objeto, informacaoComplementar: x.complemento, uf: x.uf, municipio: null, valorEstimado: x.valor, encerramentoPropostas: prazo, situacao: "divulgada", documentosExigidos: null }, agora).score;
    const antes = x.antes[s.id] as number, depois = nota(s.perfil);
    // o estrato é o do sorteio, com as regras de cada lado naquele momento
    return { objeto: x.objeto as string, antes, depois, outras: nota(outro), rotulo: (x.rotulos[s.id] ?? "nao") as Rotulo, estrato: "" };
  });
  // o estrato "depois" foi gravado com a regra congelada em `a.depois`: se a regra mudar, colete outra amostra
  for (const x of itens) x.estrato = x.antes >= 60 || x.depois >= 60 ? `${x.antes >= 60 ? "A" : "-"}${x.depois >= 60 ? "D" : "-"}` : s.amplo.test(x.objeto) ? "--c" : "---";
  const estratos = Object.entries<number>(a.estratos[s.id]).map(([k, populacao]) => ({ populacao, l: itens.filter((x: any) => x.estrato === k) as typeof itens }));
  const medir = (campo: "antes" | "depois" | "outras") => {
    const estima = (peso: (e: (typeof estratos)[number]) => number[]) => {
      let sim = 0, vistas = 0, certas = 0, falsas = 0;
      for (const e of estratos) { const w = peso(e); e.l.forEach((x: any, i: number) => { const v = e.populacao * w[i]!, r = x[campo] >= 60; if (x.rotulo === "sim") sim += v; if (r) { vistas += v; if (x.rotulo === "sim") certas += v; if (x.rotulo === "nao") falsas += v; } }); }
      return { precisao: vistas ? certas / vistas : null, falsos: vistas ? falsas / vistas : null, perda: sim ? 1 - certas / sim : null, relevantes: sim, certas, vistas, falsas };
    };
    const r = sorteador(500 + ordem), voltas = Array.from({ length: 1500 }, () => estima((e) => { const g = e.l.map(() => -Math.log(1 - r())), t = soma(g) || 1; return g.map((x: any) => x / t); }));
    const faixa = (c: "precisao" | "falsos" | "perda") => { const v = voltas.map((x) => x[c]).filter((x): x is number => x !== null).sort((x, y) => x - y); return v.length ? [v[Math.floor(v.length * 0.025)]!, v[Math.floor(v.length * 0.975)]!] : null; };
    const p = estima((e) => e.l.map(() => 1 / e.l.length));
    return { ...p, faixas: { precisao: faixa("precisao"), falsos: faixa("falsos"), perda: faixa("perda") } };
  };
  return { id: s.id, nome: s.nome, rotuladas: itens.length, relevantesVistas: itens.filter((x: any) => x.rotulo === "sim").length, antes: medir("antes"), depois: medir("depois"), outras: medir("outras"),
    erros: itens.filter((x: any) => (x.rotulo === "sim" && x.depois < 60) || (x.rotulo === "nao" && x.depois >= 60)).map((x: any) => ({ tipo: x.rotulo === "sim" ? "perdida" : "falsa", antes: x.antes, depois: x.depois, objeto: x.objeto })) };
});
const geral = Object.fromEntries((["antes", "depois", "outras"] as const).map((c) => { const t = (f: "certas" | "vistas" | "falsas" | "relevantes") => soma(segmentos.map((s) => s[c][f])); return [c, { precisao: t("certas") / t("vistas"), falsos: t("falsas") / t("vistas"), perda: 1 - t("certas") / t("relevantes") }]; }));
/** Fase de cada trecho apontado, contra a leitura humana gravada antes. Os textos dos editais ficam fora do Git. */
const g = JSON.parse(readFileSync(new URL("gabarito-fases.json", dir), "utf8")), textos = new URL("../../../data/validacao/matriz-fases.json.gz", dir), destino = new URL("resultado-comparacao.json", dir);
type Fase = "habilitacao" | "contratacao" | "pagamento";
function medirFases() {
  if (!existsSync(textos)) return existsSync(destino) ? JSON.parse(readFileSync(destino, "utf8")).fases : null;
  const certa = new Map<string, string>(g.itens.map((x: any) => [[x.edital, x.documento, x.arquivo, x.pagina, x.trecho].join("|"), x.fase]));
  const vistos: { edital: string; fase: Fase; real: string | undefined; principal: boolean }[] = [];
  for (const e of JSON.parse(gunzipSync(readFileSync(textos)).toString()))
    for (const d of documentosExigidos(e.paginas)) for (const [i, t] of [d, ...(d.outras ?? [])].entries())
      vistos.push({ edital: e.id, fase: (t.fase ?? "habilitacao") as Fase, real: certa.get([e.id, d.id, t.documento, t.numero, t.trecho.slice(0, 220)].join("|")), principal: i === 0 });
  const antes = g.antes.map((i: number) => g.itens[i]), conta = (l: any[], f: (x: any) => boolean) => ({ k: l.filter(f).length, n: l.length }), errados = (l: any[]) => new Set(l.map((x) => x.edital)).size;
  return { editais: new Set(g.itens.map((x: any) => x.edital)).size, semRotulo: vistos.filter((x) => !x.real).length,
    antes: { ...conta(antes, (x) => x.fase === "habilitacao"), editaisComErro: errados(antes.filter((x: any) => x.fase !== "habilitacao")) },
    depois: { ...conta(vistos.filter((x) => x.fase === "habilitacao"), (x) => x.real === "habilitacao"), editaisComErro: errados(vistos.filter((x) => x.fase === "habilitacao" && x.real !== "habilitacao")) },
    porFase: Object.fromEntries((["habilitacao", "contratacao", "pagamento"] as const).map((f) => [f, conta(vistos.filter((x) => x.fase === f), (x) => x.real === f)])) };
}
const fases = medirFases();
const json = JSON.stringify({ geradoEm: a.coletadoEm, antes: a.antes, depois: a.depois, publicadas: a.publicadas, populacao: a.populacao, amostra: a.itens.length, geral, segmentos, fases }, null, 1);
writeFileSync(destino, `${json}\n`);
writeFileSync(new URL("../../../docs/comparacao-vocabulario.html", dir), readFileSync(new URL("painel-comparacao.html", dir), "utf8").replace("/*DADOS*/null", () => json.replace(/</g, "\\u003c")));
const pc = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}%`), f = (m: any, c: string) => `${pc(m[c])} (${m.faixas[c]?.map(pc).join("–") ?? "—"})`;
console.table(segmentos.map((s) => ({ ramo: s.nome, vistas: s.relevantesVistas, "perda antes": f(s.antes, "perda"), "perda depois": f(s.depois, "perda"), "outras palavras": pc(s.outras.perda), "precisão antes": pc(s.antes.precisao), "precisão depois": f(s.depois, "precisao"), "falsos depois": pc(s.depois.falsos) })));
console.log(geral);
console.log(fases);
