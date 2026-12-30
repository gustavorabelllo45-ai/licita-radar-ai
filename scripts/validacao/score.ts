// Mede a nota de compatibilidade contra rótulos humanos. Sem IA, sem banco e sem custo. Uso: npm run validar:score
import { readFileSync } from "node:fs";
import { calcularScore, perfilSchema } from "@licita/core";

type Caso = { id: string; rotulo: "sim" | "parcial" | "nao"; motivo: string; objeto: string };
const casos: Caso[] = JSON.parse(readFileSync(new URL("compatibilidade.json", import.meta.url), "utf8")), hoje = new Date();
// mesmo perfil da demonstração (scripts/seed-demo.ts); prazo e estado iguais em todos para isolar o reconhecimento do objeto
const perfil = perfilSchema.parse({ nomeFantasia: "Cadência Logística", estados: ["SP"], servicos: ["Transporte de cargas", "Transporte rodoviário", "Armazenagem", "Fulfillment", "Distribuição", "Logística reversa", "Gestão de estoque", "Movimentação de mercadorias", "Separação e expedição", "Serviços logísticos"], termosExcluidos: ["transporte escolar", "transporte de passageiros"] });
const r = casos.map((c) => ({ ...c, nota: calcularScore(perfil, { objeto: c.objeto, informacaoComplementar: null, uf: "SP", municipio: null, valorEstimado: null, encerramentoPropostas: new Date(+hoje + 15 * 864e5).toISOString(), situacao: "divulgada", documentosExigidos: null }, hoje).score }));
const n = (f: (x: (typeof r)[number]) => boolean) => r.filter(f).length, pct = (a: number, b: number) => `${a} de ${b} (${b ? Math.round((100 * a) / b) : 0}%)`;
for (const x of [...r].sort((a, b) => b.nota - a.nota)) console.log(String(x.nota).padStart(3), x.rotulo.padEnd(8), x.motivo);
console.log(`\nNota 60 ou mais e realmente serve: ${pct(n((x) => x.nota >= 60 && x.rotulo === "sim"), n((x) => x.nota >= 60))}
Servem e receberam 60 ou mais:     ${pct(n((x) => x.nota >= 60 && x.rotulo === "sim"), n((x) => x.rotulo === "sim"))}
Servem e receberam 40 ou mais:     ${pct(n((x) => x.nota >= 40 && x.rotulo === "sim"), n((x) => x.rotulo === "sim"))}
Servem em parte e receberam 40+:   ${pct(n((x) => x.nota >= 40 && x.rotulo === "parcial"), n((x) => x.rotulo === "parcial"))}
Não servem e receberam 40 ou mais: ${pct(n((x) => x.nota >= 40 && x.rotulo === "nao"), n((x) => x.rotulo === "nao"))}`);
