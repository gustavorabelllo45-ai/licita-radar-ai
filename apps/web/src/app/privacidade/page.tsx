import Link from "next/link";
export const metadata = { title: "Política de privacidade" };
export const dynamic = "force-dynamic";
const SECOES: [string, string[]][] = [
  ["Dados que usamos", ["Cadastro: nome, e-mail e senha. A senha é guardada só como código irreversível.", "Empresa: o perfil que você preenche, equipe, CRM e licitações acompanhadas.", "Alertas: preferências, histórico de envios e, se você autorizar, o número de WhatsApp.", "Uso: dias de acesso e registro das ações feitas na conta. O endereço IP é usado por até uma hora para impedir abuso."]],
  ["Para que usamos", ["Criar e operar a conta, comparar licitações com o perfil da empresa e enviar os alertas escolhidos.", "Proteger o sistema e investigar uso indevido.", "Não vendemos dados nem os usamos para publicidade."]],
  ["Com quem compartilhamos", ["Serviços que hospedam o sistema e entregam e-mails.", "Meta, para entregar mensagens de WhatsApp a quem autorizou: recebe o número e o texto.", "Provedor de inteligência artificial, para analisar editais: recebe documentos públicos da licitação, não o seu cadastro.", "Pessoas da sua empresa veem seu nome, e-mail, função e o que você registra no CRM."]],
  ["Dados públicos de licitações", ["Licitações, contratos e fornecedores vêm do PNCP e do Compras.gov.br. Fornecedor pessoa física é gravado sem nome e sem CPF. Textos escritos pelos órgãos podem citar pessoas."]],
  ["Por quanto tempo", ["Enquanto a conta existir. Ao excluir a conta, os dados saem do sistema na hora. Cópias de segurança anteriores são descartadas no prazo de retenção dos backups.", "Sessões, links e códigos vencidos são apagados todos os dias."]],
  ["Cookies", ["Usamos um único cookie, necessário para manter você conectado. Não há cookies de publicidade ou de terceiros."]],
];
export default function Pagina() {
  const { RESPONSAVEL_NOME: nome, RESPONSAVEL_CNPJ: cnpj, PRIVACIDADE_EMAIL: email } = process.env, pronto = nome && cnpj && email;
  return <main className="mx-auto max-w-3xl space-y-6 p-6"><p className="font-semibold text-marca"><Link href="/">Licita Radar AI</Link></p><h1>Política de privacidade</h1>
    {pronto ? <p>Responsável pelos dados: {nome}, CNPJ {cnpj}. Contato: <a className="link" href={`mailto:${email}`}>{email}</a>.</p> : <p role="note" className="rounded-md bg-alerta-claro px-3 py-2 text-sm text-alerta"><strong>Rascunho.</strong> O responsável pelo tratamento dos dados ainda não foi informado.</p>}
    {SECOES.map(([t, l]) => <section key={t}><h2>{t}</h2><ul className="mt-2 list-disc space-y-1 pl-5">{l.map((x) => <li key={x}>{x}</li>)}</ul></section>)}
    <section><h2>Seus direitos</h2><p className="mt-2">Em <Link className="link" href="/conta">Minha conta</Link> você baixa seus dados e exclui a conta. Os alertas são desligados em <Link className="link" href="/alertas">Alertas</Link> ou no link de cada e-mail.{pronto && <> Para corrigir dados ou tirar dúvidas, escreva para {email}.</>} Você também pode recorrer à ANPD.</p></section></main>;
}
