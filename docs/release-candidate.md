# Versão candidata 1.0.0-rc.1

29/12/2026. Pronta para validação comercial com clientes convidados. **Não publicada.**

## Auditoria

| Área | Como foi verificada | Resultado |
|---|---|---|
| RLS | `tests/auditoria.test.ts` varre todas as tabelas, papéis e funções privilegiadas do banco | Aprovado |
| Isolamento entre empresas | Duas empresas com dados em cada tabela legível pela web: ler, alterar, apagar e inserir na outra | Aprovado |
| Autenticação | Sessão inventada, saída, limite de tentativas, recuperação sem revelar contas, cookie protegido | Aprovado |
| APIs | `tests/e2e/seguranca.mjs`: 44 operações sem sessão, outra origem, outra empresa, administração, entradas hostis | Aprovado após 1 correção |
| Variáveis de ambiente | Teste confere uso no código, `.env.example` e container certo; navegador não recebe nenhuma | Aprovado após 2 correções |
| Instalação de produção | Compose completo com HTTPS local; auditoria repetida pela porta 443 | Aprovado após 2 correções |
| Dependências e segredos | `npm audit` sem vulnerabilidades; histórico do Git sem chaves nos formatos conhecidos | Aprovado |

### Defeitos encontrados e corrigidos

1. O backup descartava, às vezes, uma cópia boa e só tentava de novo em 24 horas. Agora a conferência é estável (12 de 12) e a nova tentativa vem em 1 hora.
2. O worker, que abre arquivos de terceiros, recebia a senha do dono do banco. Agora só a migração e o backup a têm.
3. Onze ajustes do `.env` não chegavam ao worker, entre eles o tamanho máximo enviado à IA e o limite diário de WhatsApp.
4. Caractere nulo na busca causava erro 500. Agora responde 400.
5. Corpo de pedido sem limite antes da aplicação. O Caddy agora recusa acima de 4 MB.
6. Logs dos containers cresciam sem limite.
7. O teste de restauração podia deixar o banco temporário para trás.

## Desempenho

Cópia do banco com 150 mil licitações (81 mil abertas) e 57 mil contratos, em máquina de 4 processadores que também gerava a carga. Tempos em milissegundos.

| Tela | Um acesso | 10 simultâneos, mediana | 10 simultâneos, 95% até |
|---|---|---|---|
| Painel | 684 | 1.099 | 1.432 |
| Lista | 186 | 481 | 582 |
| Busca por termo comum | 169 | 563 | 735 |
| Busca com estado | 38 | 164 | 217 |
| Inteligência comercial | 53 | 214 | 289 |
| CRM | 37 | 55 | 84 |

O painel é o primeiro a pesar. Recalcular as notas de uma empresa com esse volume leva 5 s, em segundo plano. As licitações extras são cópias das reais, então a variedade de texto é menor que a de uma base nacional.

## Riscos em aberto

| Risco | Efeito | O que fazer |
|---|---|---|
| IA nunca chamada com o modelo real | Qualidade desconhecida | Comparar 10 a 20 editais com leitura humana antes de vender o Pro |
| E-mail, avisos do Resend e WhatsApp nunca testados no provedor real | Falha no primeiro envio | Testar com contas próprias antes do primeiro cliente |
| Um só servidor, e backup no mesmo disco | Perda do servidor leva os dois | Copiar `backups/` para outro local, todos os dias |
| Sem termos de uso; política de privacidade é rascunho | Risco jurídico | Revisão por advogado, incluindo o armazenamento de dados fora do Brasil pelo provedor de e-mail |
| Só São Paulo foi coletado | Carga nacional pode levar muitas horas | Iniciar a carga antes de convidar clientes |
| Limite de tentativas depende do Redis | Com o Redis fora, o limite deixa de valer | Monitorar `/api/v1/saude`, que responde 503 |
| Sem segundo fator de acesso | Senha vazada dá acesso | Aceitável na validação; priorizar para a administração |
| E-mail digitado errado não pode ser trocado pela tela | Pessoa precisa criar outra conta | Próxima versão |
| Política de conteúdo permite script embutido | Uma barreira a menos contra injeção de script | Próxima versão |

## Depende de configuração externa

Roteiro da validação em [validacao.md](validacao.md).

1. Servidor com Docker, domínio e DNS (`@` e `www`).
2. Resend: domínio verificado, SMTP e webhook com os cinco eventos.
3. Chave da API de IA, com limite de gasto no painel do provedor.
4. Meta: número, dois modelos de mensagem aprovados e webhook. Pode ficar para depois.
5. Destino externo do backup e um monitor de disponibilidade.

Passo a passo em [publicacao.md](publicacao.md).
