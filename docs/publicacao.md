# Publicação

Servidor único com Docker, HTTPS automático e backup diário. Serve para a validação. Com clientes pagantes, prefira Postgres gerenciado e mantenha o mesmo `infra/backup.sh`.

## Antes

- Servidor Linux com Docker, 4 GB de memória e 40 GB de disco (estimativa).
- Domínio com dois registros A apontando para o servidor, o próprio domínio e `www`; portas 80 e 443 abertas. O `www` só redireciona. Sem o registro dele, o site funciona do mesmo jeito. Em `DOMINIO`, escreva só o nome, sem `https://` e sem `www`: a migração recusa outro formato.
- `.env` com `DOMINIO`, `POSTGRES_PASSWORD`, `DB_APP_PASSWORD`, `DB_WORKER_PASSWORD`, `RESPONSAVEL_NOME`, `RESPONSAVEL_CNPJ` e `PRIVACIDADE_EMAIL`. Gere cada senha com `openssl rand -hex 24`; a migração recusa senha curta ou de exemplo.
- E-mail, WhatsApp e IA são opcionais: veja [notificacoes.md](notificacoes.md). Sem e-mail, ninguém recupera a senha.

## Subir ou atualizar

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Confira `https://SEU-DOMINIO/api/v1/saude`: deve responder `"ok":true`. Antes de atualizar uma versão em uso, faça um backup:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec backup bash /infra/backup.sh
```

Para acessar a administração, crie a conta pela tela e marque-a no banco, que não fica exposto fora do Docker:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec db psql -U postgres licita -c "update users set admin_plataforma = true where lower(email) = lower('EMAIL')"
```

## Backup

O serviço `backup` copia o banco e os editais ao subir e a cada 24 horas para `./backups`, e guarda `BACKUP_DIAS` dias de banco. Uma cópia só recebe o nome final depois de conferida, e as antigas só saem depois disso. O Redis não é copiado: guarda filas, que se refazem.

- **A pasta fica no mesmo servidor.** Envie-a todo dia para outro lugar, com criptografia. Sem isso, perder o servidor é perder tudo.
- Acompanhe o log: falha aparece como `BACKUP FALHOU`.
- Teste a restauração todo mês. O script usa um banco temporário e não toca no banco em uso:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec backup bash /infra/testar-restauracao.sh /backups/licita-AAAAMMDDTHHMMSSZ.dump
```

## Restaurar em um servidor novo

1. Suba só o banco. Crie os papéis `licita_app` e `licita_worker` (`create role NOME login`) e o banco `licita`, vazio.
2. `pg_restore --no-owner --exit-on-error -d URL_DO_DONO arquivo.dump`.
3. Copie `backups/arquivos` para o volume `arquivos`.
4. Rode a migração, que define as senhas dos papéis, e suba o resto.
5. **Reaplique as exclusões** feitas depois do backup. Elas estão no log da web (`"msg":"exclusão"`) e, até a data da cópia, na tabela `exclusions`. Para cada uma: `select app.apagar_empresa('ID')` ou `delete from users where id = 'ID'`. Por isso, guarde os logs da web fora do servidor.

## Privacidade

- `/conta`: a pessoa baixa seus dados e exclui a conta; o dono também baixa e exclui a empresa. Exige a senha.
- `/privacidade`: descreve o que o sistema faz. Fica marcada como rascunho até o responsável ser informado. **Precisa de revisão jurídica**, assim como os termos de uso, que não foram escritos.
