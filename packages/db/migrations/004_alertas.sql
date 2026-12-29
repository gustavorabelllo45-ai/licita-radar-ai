-- Fase 4: alertas, canais de envio com consentimento, recuperação de senha e confirmação de e-mail.
update plans set limites = limites || jsonb_build_object('whatsapp', code in ('pro','premium'));
alter table users add column email_verificado_em timestamptz;

create function app.user_id() returns uuid language sql stable as $$ select nullif(current_setting('app.user_id', true),'')::uuid $$;

create table notification_preferences (
  tenant_id uuid not null, user_id uuid not null, dados jsonb not null default '{}',
  alertas_desde timestamptz not null default now(), atualizado_em timestamptz not null default now(),
  token_cancelamento uuid not null default gen_random_uuid() unique,
  primary key (tenant_id, user_id), foreign key (tenant_id, user_id) references memberships(tenant_id, user_id) on delete cascade
);
insert into notification_preferences (tenant_id, user_id) select tenant_id, user_id from memberships;
create function app.criar_preferencias() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin insert into notification_preferences (tenant_id, user_id) values (new.tenant_id, new.user_id) on conflict do nothing; return new; end $$;
create trigger preferencias after insert on memberships for each row execute function app.criar_preferencias();

-- Número só recebe mensagem depois de confirmado por código, com consentimento registrado.
create table user_whatsapp (
  tenant_id uuid not null, user_id uuid not null, telefone text not null check (telefone ~ '^55\d{10,11}$'),
  confirmado_em timestamptz, codigo_hash bytea, codigo_expira timestamptz, codigo_enviado_em timestamptz, tentativas int not null default 0, texto_versao text not null, bsuid text,
  primary key (tenant_id, user_id), foreign key (tenant_id, user_id) references memberships(tenant_id, user_id) on delete cascade
);
create table consents (
  id bigint generated always as identity primary key, tenant_id uuid not null references tenants(id) on delete cascade, user_id uuid not null references users(id) on delete cascade,
  canal text not null check (canal in ('email','whatsapp')), acao text not null check (acao in ('concedido','revogado')), origem text not null, texto_versao text, detalhe text, criado_em timestamptz not null default now()
);

create table deliveries (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, user_id uuid not null,
  canal text not null check (canal in ('email','whatsapp')), chave text not null, resumo boolean not null,
  status text not null default 'pendente' check (status in ('pendente','enviando','enviada','entregue','lida','falha','cancelada')),
  tentativas int not null default 0, proxima_em timestamptz not null default now(), provider_id text unique, erro text, quantidade int not null,
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now(), enviado_em timestamptz,
  unique (tenant_id, user_id, canal, chave), foreign key (tenant_id, user_id) references memberships(tenant_id, user_id) on delete cascade
);
create index on deliveries (proxima_em) where status in ('pendente','enviando');
create table notifications (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, user_id uuid not null,
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  tipo text not null check (tipo in ('nova','urgencia','alteracao','situacao','analise')), chave text not null, dados jsonb not null default '{}',
  criado_em timestamptz not null default now(), lida_em timestamptz,
  email_id uuid references deliveries(id) on delete set null, whatsapp_id uuid references deliveries(id) on delete set null,
  unique (tenant_id, user_id, chave), foreign key (tenant_id, user_id) references memberships(tenant_id, user_id) on delete cascade
);
create index on notifications (tenant_id, user_id, criado_em desc);
create index on notifications (email_id); create index on notifications (whatsapp_id);
create index on opportunities (coletado_em);

create table auth_tokens (
  token_hash bytea primary key, user_id uuid not null references users(id) on delete cascade,
  tipo text not null check (tipo in ('senha','email')), email text not null, expira_em timestamptz not null
);
create index on auth_tokens (user_id);

do $$ declare t text; begin
  foreach t in array array['notification_preferences','user_whatsapp','consents','deliveries','notifications','auth_tokens'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
  -- cada pessoa vê só os próprios alertas e contatos, mesmo dentro da empresa
  foreach t in array array['notification_preferences','user_whatsapp','deliveries','notifications'] loop
    execute format('create policy app_dono on %I for all to licita_app using (tenant_id = (select app.tenant_id()) and user_id = (select app.user_id())) with check (tenant_id = (select app.tenant_id()) and user_id = (select app.user_id()))', t);
  end loop;
  foreach t in array array['deliveries','notifications'] loop
    execute format('create policy worker_all on %I for all to licita_worker using (true) with check (true)', t);
  end loop;
end $$;
grant select (tenant_id, user_id, dados, alertas_desde, atualizado_em), update (dados, atualizado_em) on notification_preferences to licita_app;
grant select (tenant_id, user_id, telefone, confirmado_em, codigo_expira) on user_whatsapp to licita_app;
grant select on deliveries, notifications to licita_app;
grant update (lida_em) on notifications to licita_app;
grant select, insert, update, delete on deliveries, notifications to licita_worker;

-- O worker não lê users: recebe só o necessário para entregar, e contato apenas de canal permitido.
create function app.destinatarios(p_user uuid default null, p_tenant uuid default null)
  returns table (tenant_id uuid, user_id uuid, nome text, is_demo boolean, limites jsonb, dados jsonb, alertas_desde timestamptz, token_cancelamento uuid,
    email text, email_desde timestamptz, telefone text, whatsapp_desde timestamptz)
  language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, u.id, u.nome, t.is_demo, p.limites, n.dados, n.alertas_desde, n.token_cancelamento,
    case when not t.is_demo and u.email_verificado_em is not null then u.email end, u.email_verificado_em,
    case when not t.is_demo and w.confirmado_em is not null and coalesce((p.limites->>'whatsapp')::boolean, false) then w.telefone end, w.confirmado_em
  from memberships m join users u on u.id = m.user_id join tenants t on t.id = m.tenant_id join plans p on p.code = t.plano
  join notification_preferences n on n.tenant_id = m.tenant_id and n.user_id = m.user_id
  left join user_whatsapp w on w.tenant_id = m.tenant_id and w.user_id = m.user_id
  where (p_user is null or u.id = p_user) and (p_tenant is null or t.id = p_tenant) $$;

-- ---------- WhatsApp ----------
create function app.whatsapp_iniciar(p_telefone text, p_codigo bytea, p_texto text) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare t uuid := app.tenant_id(); u uuid := app.user_id(); demo boolean; permitido boolean; begin
  select tn.is_demo, coalesce((p.limites->>'whatsapp')::boolean, false) into demo, permitido
    from memberships m join tenants tn on tn.id = m.tenant_id join plans p on p.code = tn.plano where m.tenant_id = t and m.user_id = u;
  if demo is null then return 'sem_permissao'; end if;
  if demo then return 'demonstracao'; end if;
  if not permitido then return 'plano'; end if;
  if exists (select 1 from user_whatsapp where tenant_id = t and user_id = u and codigo_enviado_em > now() - interval '1 minute') then return 'aguarde'; end if;
  insert into user_whatsapp (tenant_id, user_id, telefone, codigo_hash, codigo_expira, codigo_enviado_em, texto_versao) values (t, u, p_telefone, p_codigo, now() + interval '10 minutes', now(), p_texto)
    on conflict (tenant_id, user_id) do update set telefone = excluded.telefone, confirmado_em = null, codigo_hash = excluded.codigo_hash, codigo_expira = excluded.codigo_expira,
      codigo_enviado_em = now(), tentativas = 0, bsuid = null, texto_versao = excluded.texto_versao;
  return 'ok';
end $$;
create function app.whatsapp_confirmar(p_codigo bytea) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare w user_whatsapp; begin
  select * into w from user_whatsapp where tenant_id = app.tenant_id() and user_id = app.user_id() for update;
  if w.codigo_hash is null or w.codigo_expira < now() then return 'expirado'; end if;
  if w.tentativas >= 5 then return 'bloqueado'; end if;
  if w.codigo_hash <> p_codigo then
    update user_whatsapp set tentativas = tentativas + 1 where tenant_id = w.tenant_id and user_id = w.user_id; return 'errado';
  end if;
  update user_whatsapp set confirmado_em = now(), codigo_hash = null, codigo_expira = null where tenant_id = w.tenant_id and user_id = w.user_id;
  insert into consents (tenant_id, user_id, canal, acao, origem, texto_versao, detalhe) values (w.tenant_id, w.user_id, 'whatsapp', 'concedido', 'tela', w.texto_versao, 'final ' || right(w.telefone, 4));
  return 'ok';
end $$;
create function app.whatsapp_remover() returns void language sql security definer set search_path = public, pg_temp as $$
  with x as (delete from user_whatsapp where tenant_id = app.tenant_id() and user_id = app.user_id() returning *)
  insert into consents (tenant_id, user_id, canal, acao, origem, detalhe) select tenant_id, user_id, 'whatsapp', 'revogado', 'tela', 'final ' || right(telefone, 4) from x where confirmado_em is not null $$;
-- Resposta "SAIR". A Meta pode omitir o telefone e mandar só o identificador próprio (BSUID) ou a mensagem respondida; vale qualquer um.
-- Às vezes informa o celular brasileiro sem o nono dígito, por isso compara DDD e os oito finais.
create function app.whatsapp_parar(p_telefone text, p_bsuid text, p_mensagem text) returns int language sql security definer set search_path = public, pg_temp as $$
  with x as (delete from user_whatsapp w where (length(p_telefone) between 12 and 13 and left(w.telefone, 4) = left(p_telefone, 4) and right(w.telefone, 8) = right(p_telefone, 8))
      or w.bsuid = p_bsuid or exists (select 1 from deliveries d where d.canal = 'whatsapp' and d.provider_id = p_mensagem and d.tenant_id = w.tenant_id and d.user_id = w.user_id) returning *),
  c as (insert into consents (tenant_id, user_id, canal, acao, origem, detalhe) select tenant_id, user_id, 'whatsapp', 'revogado', 'mensagem', 'final ' || right(telefone, 4) from x returning 1)
  select count(*)::int from c $$;
-- Avisos da Meta chegam fora de ordem: o estado só avança. O BSUID fica guardado para reconhecer a pessoa depois.
create function app.whatsapp_status(p_id text, p_status text, p_erro text, p_bsuid text) returns void language sql security definer set search_path = public, pg_temp as $$
  update user_whatsapp w set bsuid = p_bsuid from deliveries d where p_bsuid is not null and d.canal = 'whatsapp' and d.provider_id = p_id and w.tenant_id = d.tenant_id and w.user_id = d.user_id and w.confirmado_em <= d.criado_em;
  update deliveries set status = p_status, erro = coalesce(left(p_erro, 500), erro), atualizado_em = now()
  where canal = 'whatsapp' and provider_id = p_id and p_status in ('entregue','lida','falha')
    and array_position(array['enviando','enviada','falha','entregue','lida'], status) < array_position(array['enviando','enviada','falha','entregue','lida'], p_status) $$;

-- ---------- E-mail ----------
create function app.email_cancelar(p_token uuid) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare n notification_preferences; begin
  select * into n from notification_preferences where token_cancelamento = p_token for update;
  if n.user_id is null then return false; end if;
  if coalesce((n.dados->>'email')::boolean, true) then
    update notification_preferences set dados = dados || '{"email":false}', atualizado_em = now() where token_cancelamento = p_token;
    insert into consents (tenant_id, user_id, canal, acao, origem) values (n.tenant_id, n.user_id, 'email', 'revogado', 'link do e-mail');
  end if;
  return true;
end $$;
create function app.auth_token_criar(p_email text, p_tipo text, p_hash bytea, p_minutos int) returns table (nome text, email text) language plpgsql security definer set search_path = public, pg_temp as $$
declare u users; begin
  select * into u from users where lower(users.email) = lower(p_email);
  if u.id is null or (p_tipo = 'email' and u.email_verificado_em is not null) then return; end if;
  if exists (select 1 from memberships m join tenants t on t.id = m.tenant_id where m.user_id = u.id and t.is_demo) then return; end if;
  delete from auth_tokens a where a.expira_em < now() or (a.user_id = u.id and a.tipo = p_tipo);
  insert into auth_tokens values (p_hash, u.id, p_tipo, u.email, now() + make_interval(mins => p_minutos));
  return query select u.nome, u.email;
end $$;
-- Token de uso único. Trocar a senha encerra todas as sessões e prova a posse do e-mail.
create function app.auth_redefinir(p_hash bytea, p_senha text) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid; begin
  delete from auth_tokens where token_hash = p_hash and tipo = 'senha' and expira_em > now() returning user_id into u;
  if u is null then return null; end if;
  update users set senha_hash = p_senha, email_verificado_em = coalesce(email_verificado_em, now()) where id = u;
  delete from sessions where user_id = u;
  delete from auth_tokens where user_id = u;
  return u;
end $$;
create function app.auth_confirmar_email(p_hash bytea) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare a auth_tokens; begin
  delete from auth_tokens where token_hash = p_hash and tipo = 'email' and expira_em > now() returning * into a;
  if a.user_id is null then return false; end if;
  update users set email_verificado_em = now() where id = a.user_id and email = a.email;
  return found;
end $$;
drop function app.auth_session(bytea);
create function app.auth_session(p_hash bytea)
  returns table (user_id uuid, tenant_id uuid, papel text, nome text, email text, email_verificado boolean, empresa text, plano text, is_demo boolean, limites jsonb)
  language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, t.id, m.papel, u.nome, u.email, u.email_verificado_em is not null, t.nome, t.plano, t.is_demo, p.limites
  from sessions s join users u on u.id = s.user_id
  join memberships m on m.user_id = s.user_id and m.tenant_id = s.tenant_id
  join tenants t on t.id = s.tenant_id join plans p on p.code = t.plano
  where s.token_hash = p_hash and s.expira_em > now() $$;

revoke all on all functions in schema app from public;
grant execute on function app.user_id(), app.auth_session(bytea), app.whatsapp_iniciar(text,bytea,text), app.whatsapp_confirmar(bytea), app.whatsapp_remover(), app.whatsapp_parar(text,text,text),
  app.whatsapp_status(text,text,text,text), app.email_cancelar(uuid), app.auth_token_criar(text,text,bytea,int), app.auth_redefinir(bytea,text), app.auth_confirmar_email(bytea) to licita_app;
grant execute on function app.destinatarios(uuid,uuid) to licita_worker;
