# Alertas, e-mail e WhatsApp

A cada 5 minutos o worker cria os alertas de cada pessoa, decide o que sai agora e envia. Repetir o ciclo não repete avisos.

| Alerta | Quando | Fura o resumo diário |
|---|---|---|
| Nova oportunidade | Licitação coletada com nota igual ou acima da escolhida | Não |
| Prazo perto do fim | Faltam N dias (padrão 3) | Sim |
| Alteração | Retificação, valor, documento novo ou trocado | Só mudança de prazo |
| Suspensão ou cancelamento | Mudança de situação na fonte, e retomada | Sim |
| Análise pronta | A análise pedida pela pessoa terminou | Não |

Regras: nada sai fora do horário escolhido nem no fim de semana sem autorização; alerta já lido na tela não é enviado; licitação sem valor informado não é escondida pelo filtro de valor; conta demo nunca envia. Alertas e envios são apagados após 180 dias; o registro de consentimento permanece enquanto a conta existir.

## E-mail

1. Crie a conta em um provedor com SMTP e autentique o domínio (SPF, DKIM e DMARC). Sem isso, os avisos caem em spam.
2. Defina `SMTP_URL` e `EMAIL_DE` no worker e `APP_ORIGIN` com o endereço público.

Só recebe quem confirmou o endereço. Todo alerta traz cancelamento com um clique.

## WhatsApp

1. Na Meta, crie o app com WhatsApp, verifique a empresa e registre um número dedicado.
2. Gere um token permanente de usuário do sistema com `whatsapp_business_messaging`. Defina `WHATSAPP_TOKEN` e `WHATSAPP_NUMERO_ID` no worker.
3. Cadastre os dois modelos abaixo em português (`pt_BR`) e aguarde a aprovação.
4. No webhook do app, use `https://SEU-DOMINIO/api/v1/webhooks/whatsapp`, assine o campo `messages` e defina na web `WHATSAPP_VERIFY_TOKEN` (texto que você escolhe) e `WHATSAPP_APP_SECRET` (chave secreta do app).

**`licita_codigo`**, categoria Autenticação, botão "Copiar código". O texto é padronizado pela Meta.

**`licita_alerta`**, categoria Utilidade (a Meta pode reclassificar como Marketing, que custa mais):

```
Olá, {{1}}. Há novidades nas licitações que você acompanha: {{2}}.

Destaque: {{3}}
Órgão: {{4}}
Propostas até: {{5}}

Confira sempre o edital na fonte oficial. Responda SAIR para parar de receber.
```

Pode ter um botão de link fixo para `https://SEU-DOMINIO/alertas`.

O número só recebe alertas depois de a pessoa marcar a autorização e digitar o código. A versão do texto aceito, a data e a origem ficam em `consents`. SAIR, PARAR, CANCELAR ou STOP desativam na hora. A Meta pode omitir o telefone de quem responde; por isso a pessoa também é reconhecida pelo identificador próprio da Meta ou pela mensagem respondida. Pedido sem correspondência gera erro no log e precisa ser tratado à mão.

Falha passageira é repetida até 5 vezes. Sem resposta da Meta, o envio **não** é repetido, para não duplicar mensagem paga.
