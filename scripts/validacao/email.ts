// Testa o envio REAL com SMTP_URL e EMAIL_DE do .env. Uso: npm run validar:email -- voce@suaempresa.com.br
import { setTimeout as esperar } from "node:timers/promises";
import { Email, type Mensagem } from "@licita/notify";

const para = process.argv[2], { SMTP_URL, EMAIL_DE } = process.env;
const parar = (m: string): never => { console.error(m); process.exit(1); };
if (!para || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para)) parar("Informe o seu e-mail: npm run validar:email -- voce@suaempresa.com.br");
if (!SMTP_URL || !EMAIL_DE) parar("Preencha SMTP_URL e EMAIL_DE no arquivo .env");
const email = new Email({ url: SMTP_URL!, de: EMAIL_DE! }), m: Mensagem = { assunto: "Teste de envio do Licita Radar AI", texto: "Se você recebeu esta mensagem, o envio funciona. Confira se ela não caiu no spam.", html: "<p>Se você recebeu esta mensagem, o envio funciona. Confira se ela não caiu no spam.</p>" };
// endereços de teste do próprio Resend: simulam o aviso sem prejudicar a reputação do domínio
const casos = [[para!, "chegar na sua caixa de entrada"], ...(new URL(SMTP_URL!).hostname.endsWith("resend.com") ? [["bounced@resend.dev", "aparecer como endereço inválido e bloqueado"], ["complained@resend.dev", "aparecer como marcado como spam"]] : [])];
let falhas = 0;
for (const [destino, esperado] of casos) { try { await email.enviar(destino!, m); console.log(`enviado  ${destino}: deve ${esperado}`); } catch (e) { falhas++; console.log(`FALHOU   ${destino}: ${(e as Error).message}`); } await esperar(1000); }
console.log(falhas ? "\nCorrija o envio antes de seguir." : "\nCom o sistema no ar e o webhook criado, confira em Administração, Entrega de e-mail.");
process.exitCode = falhas ? 1 : 0;
