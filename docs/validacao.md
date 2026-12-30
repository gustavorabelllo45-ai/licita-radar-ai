# Validação comercial

Três etapas, nesta ordem. Cada uma tem um critério para seguir.

## 1. Qualidade da IA (no seu computador, sem publicar)

Doze editais reais de São Paulo: 5 de logística e frota, 2 totalmente digitalizados, 2 sem valor informado na fonte e 1 maior que o limite de leitura.

1. Instale o [Node 22](https://nodejs.org) e baixe o projeto.
2. Coloque `amostra.json.gz` em `data/validacao/`.
3. Crie uma chave em [platform.claude.com](https://platform.claude.com), com limite de gasto de US$ 20. Copie `.env.example` para `.env` e preencha só `IA_API_KEY`.
4. Instale e analise **um** edital, o mais barato da amostra (Santos, empilhadeiras com operador):

```bash
npm ci
npm run validar:ia -- --edital 58200015000183
```

Custo provável de US$ 0,36 e máximo de US$ 1,93. O teto padrão é US$ 2, somando o que já foi gasto, e nenhum edital é analisado sem ser nomeado. Sem `--edital`, o comando só mostra a lista e o custo máximo de cada um. Um edital já pago não se repete.

5. Abra `data/validacao/ficha-claude-opus-5-6.html`, confira cada item e baixe o resultado.
6. Só depois de avaliar o primeiro, escolha os próximos e aumente `--teto`.

### Como a nota é calculada

| Funcionalidade | O que conta |
|---|---|
| Extração, prazos, documentos, exigências técnicas, riscos e penalidades | Acerto do que a IA disse combinado com a cobertura do que ela devia dizer (média harmônica, de 0 a 10). Erro crítico limita a nota a 5 |
| Correspondência com o texto original | Itens cujo trecho citado comprova mesmo a afirmação. O programa só garante que o trecho existe |
| Score de compatibilidade | Não usa IA. `npm run validar:score` compara a nota com 41 licitações reais rotuladas |

A cobertura usa o gabarito em `scripts/validacao/gabaritos/`, feito antes da resposta da IA. Ele inclui o que o edital **não** pede, para pegar invenção. Quem preparou foi o Claude: confirme antes de confiar. Sem gabarito, a cobertura depende do que você escrever em "O que faltou?".

**Para seguir:** nenhum erro crítico, 95% de itens certos e nota 8 ou mais em todas as funcionalidades. São limites iniciais. Um edital só não prova qualidade: a decisão sai do conjunto.

### Linha de base sem IA (30/12/2026)

Rótulos dados pelo Claude só pela leitura do objeto, com o perfil de demonstração. Confirme-os em `scripts/validacao/compatibilidade.json`.

| Medida | Resultado |
|---|---|
| Nota 60 ou mais e realmente serve | 4 de 5 |
| Servem e receberam 60 ou mais | 4 de 8 |
| Servem e receberam 40 ou mais | 6 de 8 |
| Não servem e receberam 40 ou mais | 11 |

Entre 5.018 licitações reais de São Paulo, 18 receberam pontos de serviço. Erros encontrados:

- "Distribuição" sozinha dá 59 a vale-alimentação, refeições e rede de água.
- "Transporte, carga, descarga" numa lista dá 78 a uma estrutura de eventos.
- Moto frete e transporte com entrega de alimentos ficam em 39.
- A leitura de documentos sem IA não viu FGTS, certidão federal ou atestado em 5 de 12 editais (8 omissões).

Para saber se um modelo mais barato basta, repita com `--modelo claude-sonnet-5-6`. Ele gera outra ficha.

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
