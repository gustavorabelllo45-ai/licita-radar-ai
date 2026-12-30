# Validação comercial

Três etapas, nesta ordem. Cada uma tem um critério para seguir.

## 1. Qualidade da IA (no seu computador, sem publicar)

Doze editais reais de São Paulo: 5 de logística e frota, 2 totalmente digitalizados, 2 sem valor informado na fonte e 1 maior que o limite de leitura.

1. Instale o [Node 22](https://nodejs.org) e baixe o projeto.
2. Coloque `amostra.json.gz` em `data/validacao/`.
3. Crie uma chave em [platform.claude.com](https://platform.claude.com), com limite de gasto de US$ 20. Copie `.env.example` para `.env` e preencha só `IA_API_KEY`.
4. Rode:

```bash
npm ci
npm run validar:ia -- --limite 1
npm run validar:ia
```

O primeiro comando de validação analisa um só edital, para conferir a chave. O segundo faz os demais. Custo provável: US$ 6 a 7 no total. O programa para antes de poder passar de US$ 15 (`--teto` muda) e nunca repete um edital já pago.

5. Abra `data/validacao/ficha-claude-opus-5-6.html`, compare com o edital original e marque cada item. Baixe o resultado no fim.

**Para seguir:** nenhum erro crítico (valor, abertura, prazo, garantias, habilitação), 95% de itens certos e no máximo uma omissão importante por edital, em média. Os limites são uma proposta inicial.

Para saber se um modelo mais barato basta, repita com `--modelo claude-sonnet-5-6`. Ele gera outra ficha.

Quem confere deve ler o edital **antes** de ver a resposta da IA em pelo menos 3 dos 12, senão as omissões passam despercebidas.

## 2. E-mail real

1. No Resend, verifique o domínio e preencha `SMTP_URL` e `EMAIL_DE` no `.env`.
2. Rode, com o seu endereço:

```bash
npm run validar:email -- voce@suaempresa.com.br
```

3. Com o sistema no ar e o webhook criado ([notificacoes.md](notificacoes.md)), rode de novo e abra Administração, Entrega de e-mail.

**Para seguir:** a mensagem chegou à caixa de entrada no Gmail e no Outlook, `bounced@resend.dev` aparece bloqueado e `complained@resend.dev` aparece como spam. São [endereços de teste do Resend](https://resend.com/docs/dashboard/emails/send-test-emails) e não prejudicam o domínio.

## 3. Clientes convidados (30 dias, sem cobrança)

Exige o sistema publicado e a política de privacidade revisada. Convide de 5 a 10 empresas que já participam de licitações, em pelo menos dois segmentos.

| Semana | O que fazer |
|---|---|
| 1 | Cadastrar o perfil junto com o cliente e conferir as 10 primeiras licitações |
| 2 | Perguntar quais alertas foram úteis e ajustar palavras-chave |
| 3 | Liberar a análise por IA e comparar com o que o cliente faria sozinho |
| 4 | Conversa de preço |

| Indicador | Meta para vender |
|---|---|
| Licitações com nota de 60 ou mais que o cliente considera relevantes | 7 em 10 |
| Clientes que entram ao menos 2 vezes por semana na semana 4 | 60% |
| Clientes que levaram uma licitação ao CRM | 60% |
| Clientes que aceitam pagar o preço proposto | 3 de 10 |

Perguntas da conversa de preço: como você acha licitações hoje e quanto custa? Que licitação você encontrou aqui e não teria encontrado? Se eu desligasse amanhã, o que faria? A que preço ficaria caro, mas ainda valeria a pena?

As metas são ponto de partida, não referência de mercado.
