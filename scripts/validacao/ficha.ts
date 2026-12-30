import { CATEGORIAS, FATOS, type ChaveFato, type ItemAnalise } from "@licita/core";
import type { Edital, Resultado } from "./comum";

/** Errar um destes faz a empresa perder o prazo ou a disputa: basta um erro para reprovar. */
export const CRITICOS: ChaveFato[] = ["valor_estimado", "abertura", "prazo_propostas", "garantias"];
interface Item { k: string; grupo: string; rotulo: string; texto: string; critico: boolean; ausente: boolean; conferir: boolean; citacoes: { onde: string; trecho: string }[] }

export function dados(prontos: { e: Edital; r: Resultado }[]) {
  return prontos.map(({ e, r }) => {
    const a = r.analise, itens: Item[] = [];
    const por = (k: string, grupo: string, rotulo: string, x: ItemAnalise, o: Partial<Item> = {}) => itens.push({ k, grupo, rotulo, texto: x.texto, critico: false, ausente: false, conferir: x.conferir, citacoes: x.citacoes.map((c) => ({ onde: `${c.arquivo || c.documento}, ${c.unidade} ${c.numero}${c.ocr ? " (OCR)" : ""}`, trecho: c.trecho })), ...o });
    if (a) {
      for (const k of Object.keys(FATOS) as ChaveFato[]) por(k, "Dados principais", FATOS[k], a.fatos[k], { critico: CRITICOS.includes(k), ausente: !a.fatos[k].identificado });
      a.habilitacao.forEach((x, i) => por(`h${i}`, "Habilitação", CATEGORIAS[x.categoria], x, { critico: true }));
      a.documentos.forEach((x, i) => por(`d${i}`, "Documentos a entregar", "", x));
      a.exigencias_tecnicas.forEach((x, i) => por(`t${i}`, "Exigências técnicas", "", x));
      a.penalidades.forEach((x, i) => por(`p${i}`, "Penalidades", "", x));
      a.riscos.forEach((x, i) => por(`r${i}`, "Riscos", x.titulo, x));
    }
    return { id: e.id, orgao: e.orgao, local: e.local, modalidade: e.modalidade, objeto: e.objeto, link: /^https:\/\//.test(e.link ?? "") ? e.link : null, erro: r.erro, resumo: a?.resumo ?? null, descartados: a?.descartados ?? 0,
      lidas: a?.paginasLidas ?? 0, total: e.paginas.length, ocr: e.paginas.filter((p) => p.ocr).length, custo: r.uso?.custoUsd ?? 0, segundos: r.segundos, itens };
  });
}

/** Página única, sem internet. O texto dos editais é de terceiros: entra como dado e só é escrito com textContent. */
export function ficha(modelo: string, prontos: { e: Edital; r: Resultado }[], amostra: number): string {
  const json = JSON.stringify({ modelo, amostra, editais: dados(prontos) }).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>Conferência da IA</title><style>${CSS}</style></head>
<body><header><div><h1>Conferência da IA</h1><p id="sub"></p></div><div class="acoes"><button id="baixar">Baixar resultado</button></div></header>
<section id="kpis" aria-label="Indicadores"></section><main><nav id="lista" aria-label="Editais"></nav><article id="edital"></article></main>
<script type="application/json" id="dados">${json}</script><script>${JS}</script></body></html>`;
}

const CSS = `
:root{--f:#f6f7f5;--s:#fff;--t:#17211d;--m:#5b6863;--l:#d9dfdb;--ok:#0b6b4f;--er:#b3261e;--in:#8a5a00;color-scheme:light}
*{box-sizing:border-box}body{margin:0;background:var(--f);color:var(--t);font:15px/1.5 system-ui,sans-serif}h1{font-size:22px;margin:0}h2{font-size:18px;margin:0}h3{font-size:15px;margin:28px 0 4px}p{margin:4px 0}
header{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:20px 24px;flex-wrap:wrap}header p,.m{color:var(--m);font-size:13px}
button{font:inherit;font-size:14px;border:1px solid var(--l);background:var(--s);color:var(--t);border-radius:6px;padding:7px 12px;cursor:pointer}button:hover{border-color:var(--m)}:focus-visible{outline:2px solid var(--ok);outline-offset:2px}#baixar{background:var(--ok);border-color:var(--ok);color:#fff}
#kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:1px;background:var(--l);border-block:1px solid var(--l);position:sticky;top:0;z-index:2}#kpis div{background:var(--s);padding:12px 24px}#kpis b{display:block;font-size:24px;font-variant-numeric:tabular-nums;line-height:1.3}#kpis span{font-size:13px;color:var(--m)}
main{display:grid;grid-template-columns:300px minmax(0,1fr);align-items:start}nav{padding:16px 0 16px 16px}nav button{display:block;width:100%;text-align:left;border-color:transparent;background:none;margin-bottom:2px}nav button[aria-current=true]{background:var(--s);border-color:var(--l)}nav .barra{height:4px;border-radius:2px;background:var(--l);margin-top:6px;overflow:hidden}nav .barra i{display:block;height:100%;background:var(--ok)}
article{padding:24px;max-width:900px;overflow-wrap:anywhere}.item{border-top:1px solid var(--l);padding:14px 0}.item .rot{font-weight:600}.sel{font-size:12px;color:var(--m);margin-left:8px;font-weight:400}.crit{color:var(--er)}.votos{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.votos button[aria-pressed=true]{color:#fff}.votos [data-v=certo][aria-pressed=true]{background:var(--ok);border-color:var(--ok)}.votos [data-v=errado][aria-pressed=true]{background:var(--er);border-color:var(--er)}.votos [data-v=incompleto][aria-pressed=true]{background:var(--in);border-color:var(--in)}
details{font-size:14px;margin-top:6px}summary{cursor:pointer;color:var(--m)}blockquote{margin:6px 0;padding:8px 12px;background:var(--s);border-radius:6px}textarea{width:100%;min-height:80px;font:inherit;padding:10px;border:1px solid var(--l);border-radius:6px;background:var(--s);color:var(--t)}a{color:var(--ok)}label{display:block;font-weight:600;margin-bottom:6px}
@media(max-width:760px){main{grid-template-columns:1fr}nav{padding:12px;border-bottom:1px solid var(--l)}#kpis{position:static}article{padding:16px}}`;

const JS = String.raw`
const D=JSON.parse(document.getElementById("dados").textContent),chave="licita-validacao:"+D.modelo;let V={};try{V=JSON.parse(localStorage.getItem(chave))||{}}catch{}
let atual=0;const el=(t,p={},...f)=>{const e=document.createElement(t);for(const[k,v]of Object.entries(p))k in e&&k!=="list"?e[k]=v:e.setAttribute(k,v);e.append(...f.filter(x=>x!=null));return e};
const voto=(e,i)=>V[e.id+"/"+i.k],omi=e=>(V[e.id+"/omissoes"]||"").split("\n").filter(l=>l.trim()).length,conf=e=>e.itens.filter(i=>voto(e,i)).length;
const usd=n=>"US$ "+n.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2}),pct=(a,b)=>b?(100*a/b).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%":"-";
function contas(){const x={itens:0,conf:0,certo:0,errado:0,incompleto:0,crit:0,omissoes:0,custo:0,falhas:0};for(const e of D.editais){x.custo+=e.custo;x.omissoes+=omi(e);if(e.erro)x.falhas++;for(const i of e.itens){x.itens++;const v=voto(e,i);if(v){x.conf++;x[v]++;if(v==="errado"&&i.critico)x.crit++}}}
x.situacao=x.crit?"Reprovada":x.conf<x.itens||D.editais.length<D.amostra||x.falhas?"Em conferência":x.certo/x.conf>=.95&&x.omissoes<=D.editais.length?"Aprovada":"Reprovada";return x}
function salvar(){try{localStorage.setItem(chave,JSON.stringify(V))}catch{}kpis();lista()}
function kpis(){const x=contas(),k=[["Situação",x.situacao],["Conferidos",x.conf+" de "+x.itens],["Acerto (mínimo 95%)",pct(x.certo,x.conf)],["Erros críticos (máximo 0)",x.crit],["Omissões (máximo "+D.editais.length+")",x.omissoes],["Custo médio por edital",usd(x.custo/D.editais.length)]];
document.getElementById("kpis").replaceChildren(...k.map(([n,v])=>el("div",{},el("span",{textContent:n}),el("b",{textContent:v}))));document.getElementById("sub").textContent=D.modelo+", "+D.editais.length+" de "+D.amostra+" editais analisados, "+usd(x.custo)+" no total. As marcações ficam salvas neste navegador."}
function lista(){document.getElementById("lista").replaceChildren(...D.editais.map((e,n)=>{const i=el("i");i.style.width=(e.itens.length?100*conf(e)/e.itens.length:0)+"%";const b=el("button",{onclick(){atual=n;lista();edital();scrollTo(0,0)}},el("div",{textContent:e.orgao}),el("div",{className:"m",textContent:e.erro?"Falhou":e.local+", "+conf(e)+" de "+e.itens.length}),el("div",{className:"barra"},i));b.setAttribute("aria-current",n===atual);return b}))}
function edital(){const e=D.editais[atual],a=document.getElementById("edital"),f=[el("h2",{textContent:e.orgao}),el("p",{className:"m",textContent:[e.local,e.modalidade,e.lidas+" de "+e.total+" páginas lidas",e.ocr+" por OCR",e.segundos+" s",usd(e.custo),e.descartados+" itens descartados por falta de prova"].join(" | ")}),el("p",{textContent:e.objeto})];
if(e.link)f.push(el("p",{},el("a",{href:e.link,target:"_blank",rel:"noopener noreferrer",textContent:"Abrir edital original"})));if(e.lidas&&e.lidas<e.total)f.push(el("p",{className:"crit",textContent:"A IA não recebeu "+(e.total-e.lidas)+" páginas (em branco ou acima do limite). O que só estiver nelas conta como omissão."}));
if(e.erro)f.push(el("p",{className:"crit",textContent:"A análise falhou: "+e.erro}));if(e.resumo)f.push(el("h3",{textContent:"Resumo"}),el("p",{textContent:e.resumo}));
let g="";for(const i of e.itens){if(i.grupo!==g)f.push(el("h3",{textContent:g=i.grupo}));const r=el("div",{className:"rot"},i.rotulo||null);if(i.critico)r.append(el("span",{className:"sel crit",textContent:"crítico"}));if(i.conferir)r.append(el("span",{className:"sel",textContent:"número fora do trecho citado"}));
const vs=el("div",{className:"votos",role:"group"});vs.setAttribute("aria-label","Conferência: "+(i.rotulo||i.texto.slice(0,60)));for(const[v,n]of i.ausente?[["certo","Certo, não está no edital"],["errado","Errado, está no edital"]]:[["certo","Certo"],["incompleto","Incompleto"],["errado","Errado"]]){const b=el("button",{textContent:n,onclick(){const k=e.id+"/"+i.k;V[k]===v?delete V[k]:V[k]=v;for(const o of vs.children)o.setAttribute("aria-pressed",V[k]===o.dataset.v);salvar()}});b.dataset.v=v;b.setAttribute("aria-pressed",voto(e,i)===v);vs.append(b)}
f.push(el("div",{className:"item"},r,el("p",{textContent:i.texto}),i.citacoes.length?el("details",{},el("summary",{textContent:"Ver trecho do edital"}),...i.citacoes.map(c=>el("blockquote",{},el("div",{textContent:c.trecho}),el("div",{className:"m",textContent:c.onde})))):null,vs))}
if(!e.erro){const t=el("textarea",{id:"omi",value:V[e.id+"/omissoes"]||"",oninput(){V[e.id+"/omissoes"]=t.value;salvar()}});f.push(el("h3",{textContent:"O que faltou"}),el("label",{htmlFor:"omi",textContent:"Informação importante do edital que a IA não trouxe, uma por linha"}),t)}
a.replaceChildren(...f)}
document.getElementById("baixar").onclick=()=>{const x={modelo:D.modelo,data:new Date().toISOString(),...contas(),editais:D.editais.map(e=>({id:e.id,orgao:e.orgao,custo:e.custo,erro:e.erro,omissoes:V[e.id+"/omissoes"]||"",problemas:e.itens.filter(i=>["errado","incompleto"].includes(voto(e,i))).map(i=>({voto:voto(e,i),grupo:i.grupo,rotulo:i.rotulo,texto:i.texto,trechos:i.citacoes}))}))};const u=URL.createObjectURL(new Blob([JSON.stringify(x,null,1)],{type:"application/json"}));el("a",{href:u,download:"validacao-"+D.modelo+".json"}).click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
kpis();lista();edital();`;
