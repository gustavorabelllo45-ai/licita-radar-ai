# Planos, assinaturas e administração

## Planos

| | Básico | Pro | Premium |
|---|---|---|---|
| Usuários | 2 | 5 | 20 |
| Estados nos alertas | 1 (o primeiro do perfil) | Todos | Todos |
| Nota de compatibilidade | Não | Sim | Sim |
| Análises de edital por mês | 0 | 30 | 150 |
| WhatsApp | Não | Sim | Sim |
| Licitações ativas no CRM | 10 | 100 | Sem limite |

São hipóteses de produto. Preço, usuários, análises e cartões mudam em **Administração**; os demais ficam em `plans.limites`. A busca de licitações não tem limite de estado em nenhum plano. [Inteligência comercial](inteligencia.md), histórico de preços e planilhas são exclusivos do Premium (`limites.inteligencia`), e o banco confere o plano.

Os limites são conferidos no banco, com a empresa travada, para dois pedidos simultâneos não passarem do teto. Ao cair de plano, nada é apagado: só não dá para acrescentar.

## Assinatura

| Situação | Efeito |
|---|---|
| Em teste | Plano Pro por 14 dias; aviso nos últimos 5 |
| Ativa | Uso normal |
| Pagamento atrasado | Só mostra aviso |
| Teste encerrado | Passa ao Básico sozinha (o worker confere de hora em hora) |
| Suspensa | Derruba as sessões, impede a entrada e para os alertas |

"Válida até" só tem efeito automático no teste. Nas demais situações é informativa.

## Administração da plataforma

```bash
npm run admin -- conceder pessoa@empresa.com
```

O acesso só é concedido por esse comando, com a credencial do dono do banco. A tela mostra contrato e contagens de uso, nunca perfil, propostas ou comentários dos clientes. Toda troca de plano fica em `audit_logs`.

## Ligar a cobrança (não implementada)

Não há cobrança. `subscriptions` já guarda `provedor`, `provedor_cliente` e `provedor_assinatura`. Para integrar Stripe ou Mercado Pago:

1. Criar a sessão de pagamento no lugar de `POST /api/v1/plano`.
2. Criar um webhook que confira a assinatura do provedor, ignore eventos repetidos e chame `app.aplicar_assinatura(empresa, plano, situação, válida_até)`, com permissão só para ele.
3. Definir a tolerância de atraso antes de suspender.

Preço, nota fiscal, política de cancelamento e termos de uso precisam de decisão antes.
