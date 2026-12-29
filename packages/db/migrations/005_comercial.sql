-- Fase 5: equipe e convites, assinatura e limites, CRM, administração da plataforma e métricas de uso.
alter table plans add column preco_mensal numeric(10,2) check (preco_mensal >= 0), add column ordem int not null default 0;
update plans set ordem = case code when 'basico' then 1 when 'pro' then 2 else 3 end,
  -- hipótese de produto; sem a chave, não há limite
  limites = limites || case code when 'basico' then '{"estados":1,"crm_cartoes":10}'::jsonb when 'pro' then '{"crm_cartoes":100}'::jsonb else '{}'::jsonb end;
alter table users add column admin_plataforma boolean not null default false;
alter table memberships add column ultimo_acesso timestamptz, add column criado_em timestamptz not null default now();

create function app.papel() returns text language sql stable security definer set search_path = public, pg_temp as $$
  select papel from memberships where tenant_id = app.tenant_id() and user_id = app.user_id() $$;

-- ---------- Assinatura ----------
-- tenants.plano é o plano em vigor. A cobrança futura só precisa chamar app.aplicar_assinatura.
create table subscriptions (
  tenant_id uuid primary key references tenants(id) on delete cascade,
  status text not null check (status in ('teste','ativa','atrasada','encerrada','suspensa')),
  periodo_ate timestamptz, provedor text, provedor_cliente text, provedor_assinatura text unique, atualizado_em timestamptz not null default now()
);
insert into subscriptions (tenant_id, status) select id, 'ativa' from tenants;
create function app.criar_assinatura() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin insert into subscriptions (tenant_id, status, periodo_ate) values (new.id, 'teste', now() + interval '14 days'); return new; end $$;
create trigger assinatura after insert on tenants for each row execute function app.criar_assinatura();
create table plan_requests (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id) on delete cascade, user_id uuid references users(id) on delete set null,
  plano text not null references plans(code), status text not null default 'aberto' check (status in ('aberto','atendido','recusado')),
  criado_em timestamptz not null default now(), resolvido_em timestamptz
);
create unique index on plan_requests (tenant_id) where status = 'aberto';
create function app.aplicar_assinatura(p_tenant uuid, p_plano text, p_status text, p_ate timestamptz) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update tenants set plano = p_plano where id = p_tenant;
  update subscriptions set status = p_status, periodo_ate = p_ate, atualizado_em = now() where tenant_id = p_tenant;
  if p_status = 'suspensa' then delete from sessions where tenant_id = p_tenant; end if;
end $$;
create function app.encerrar_testes() returns int language sql security definer set search_path = public, pg_temp as $$
  with x as (update subscriptions s set status = 'encerrada', atualizado_em = now() from tenants t where t.id = s.tenant_id and not t.is_demo and s.status = 'teste' and s.periodo_ate < now() returning s.tenant_id),
  y as (update tenants set plano = 'basico' where id in (select tenant_id from x) returning 1) select count(*)::int from y $$;

-- ---------- Equipe ----------
create table invites (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id) on delete cascade, email text not null,
  papel text not null check (papel in ('admin','analista','leitor')), token_hash bytea not null unique,
  -- só o link recebido por e-mail prova a posse do endereço
  por_email boolean not null, criado_por uuid references users(id) on delete set null, criado_em timestamptz not null default now(), expira_em timestamptz not null
);
create unique index on invites (tenant_id, lower(email));
create function app.vagas(p_tenant uuid, p_email text) returns int language sql stable security definer set search_path = public, pg_temp as $$
  select (p.limites->>'usuarios')::int - (select count(*) from memberships where tenant_id = p_tenant)::int
    - (select count(*) from invites where tenant_id = p_tenant and expira_em > now() and lower(email) <> lower(p_email))::int
  from tenants t join plans p on p.code = t.plano where t.id = p_tenant $$;
create function app.equipe() returns table (user_id uuid, nome text, email text, papel text, ultimo_acesso timestamptz) language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, u.nome, u.email, m.papel, m.ultimo_acesso from memberships m join users u on u.id = m.user_id
  where m.tenant_id = app.tenant_id() and app.papel() is not null order by array_position(array['owner','admin','analista','leitor'], m.papel), u.nome $$;
create function app.convite_criar(p_email text, p_papel text, p_hash bytea, p_por_email boolean) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare t uuid := app.tenant_id(); eu text := app.papel(); demo boolean; begin
  if eu is null or eu not in ('owner','admin') or (p_papel = 'admin' and eu <> 'owner') then return 'sem_permissao'; end if;
  select is_demo into demo from tenants where id = t for update;
  if demo then return 'demonstracao'; end if;
  if exists (select 1 from memberships m join users u on u.id = m.user_id where m.tenant_id = t and lower(u.email) = lower(p_email)) then return 'membro'; end if;
  if app.vagas(t, p_email) <= 0 then return 'limite'; end if;
  delete from invites where tenant_id = t and lower(email) = lower(p_email);
  insert into invites (tenant_id, email, papel, token_hash, por_email, criado_por, expira_em) values (t, lower(p_email), p_papel, p_hash, p_por_email, app.user_id(), now() + interval '7 days');
  return 'ok';
end $$;
create function app.convite_cancelar(p_id uuid) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from invites where id = p_id and tenant_id = app.tenant_id() and (app.papel() = 'owner' or (app.papel() = 'admin' and papel <> 'admin'));
  return found;
end $$;
create function app.convite_ver(p_hash bytea) returns table (empresa text, email text, papel text, tem_conta boolean) language sql stable security definer set search_path = public, pg_temp as $$
  select t.nome, i.email, i.papel, exists (select 1 from users u where lower(u.email) = lower(i.email)) from invites i join tenants t on t.id = i.tenant_id where i.token_hash = p_hash and i.expira_em > now() $$;
-- Com conta, a web confere a senha antes e informa p_user. Sem conta, cria a pessoa.
create function app.convite_aceitar(p_hash bytea, p_user uuid, p_nome text, p_senha text) returns table (resultado text, user_id uuid, tenant_id uuid) language plpgsql security definer set search_path = public, pg_temp as $$
declare i invites; u uuid := p_user; begin
  select * into i from invites where token_hash = p_hash and expira_em > now() for update;
  if i.id is null then return query select 'invalido', null::uuid, null::uuid; return; end if;
  perform 1 from tenants where id = i.tenant_id for update;
  if app.vagas(i.tenant_id, i.email) <= 0 then return query select 'limite', null::uuid, null::uuid; return; end if;
  if u is null then
    if exists (select 1 from users where lower(users.email) = i.email) then return query select 'conta_existe', null::uuid, null::uuid; return; end if;
    insert into users (email, nome, senha_hash, termos_aceitos_em, email_verificado_em) values (i.email, p_nome, p_senha, now(), case when i.por_email then now() end) returning id into u;
  elsif not exists (select 1 from users where id = u and lower(users.email) = i.email) then return query select 'invalido', null::uuid, null::uuid; return;
  end if;
  insert into memberships (tenant_id, user_id, papel) values (i.tenant_id, u, i.papel) on conflict do nothing;
  insert into audit_logs (tenant_id, user_id, acao, detalhes) values (i.tenant_id, u, 'equipe.entrou', jsonb_build_object('papel', i.papel));
  delete from invites where id = i.id;
  return query select 'ok', u, i.tenant_id;
end $$;
create function app.equipe_papel(p_user uuid, p_papel text) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare t uuid := app.tenant_id(); eu text := app.papel(); atual text; begin
  if eu is null or p_papel not in ('owner','admin','analista','leitor') then return 'sem_permissao'; end if;
  perform 1 from tenants where id = t for update;
  select papel into atual from memberships where tenant_id = t and user_id = p_user;
  if atual is null then return 'inexistente'; end if;
  if eu <> 'owner' and (eu <> 'admin' or atual in ('owner','admin') or p_papel in ('owner','admin')) then return 'sem_permissao'; end if;
  if atual = 'owner' and p_papel <> 'owner' and (select count(*) from memberships where tenant_id = t and papel = 'owner') = 1 then return 'ultimo_dono'; end if;
  update memberships set papel = p_papel where tenant_id = t and user_id = p_user;
  return 'ok';
end $$;
-- Sair da última empresa apaga a pessoa: libera o e-mail e não guarda dado pessoal sem uso.
create function app.equipe_remover(p_user uuid) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare t uuid := app.tenant_id(); eu text := app.papel(); atual text; begin
  perform 1 from tenants where id = t for update;
  select papel into atual from memberships where tenant_id = t and user_id = p_user;
  if atual is null then return 'inexistente'; end if;
  if eu is null or (p_user <> app.user_id() and eu <> 'owner' and (eu <> 'admin' or atual in ('owner','admin'))) then return 'sem_permissao'; end if;
  if atual = 'owner' and (select count(*) from memberships where tenant_id = t and papel = 'owner') = 1 then return 'ultimo_dono'; end if;
  delete from memberships where tenant_id = t and user_id = p_user;
  delete from users u where u.id = p_user and not u.admin_plataforma and not exists (select 1 from memberships m where m.user_id = u.id);
  return 'ok';
end $$;

-- ---------- CRM ----------
create table crm_cards (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id) on delete cascade, opportunity_id uuid not null references opportunities(id) on delete cascade,
  etapa text not null default 'nova' check (etapa in ('nova','analise','aprovada','documentacao','preparando','enviada','julgamento','vencida','perdida','descartada')),
  responsavel_id uuid, valor_proposta numeric(18,2) check (valor_proposta >= 0), motivo text,
  etapa_em timestamptz not null default now(), criado_em timestamptz not null default now(), criado_por uuid references users(id) on delete set null,
  unique (tenant_id, opportunity_id), unique (tenant_id, id),
  foreign key (tenant_id, responsavel_id) references memberships(tenant_id, user_id) on delete set null (responsavel_id)
);
create index on crm_cards (opportunity_id);
create table crm_comments (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, card_id uuid not null, user_id uuid references users(id) on delete set null, texto text not null, criado_em timestamptz not null default now(),
  foreign key (tenant_id, card_id) references crm_cards(tenant_id, id) on delete cascade
);
create index on crm_comments (card_id);
create table crm_tasks (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, card_id uuid not null, titulo text not null, vence_em date, lembrete_dias int not null default 1 check (lembrete_dias between 0 and 15),
  responsavel_id uuid, concluida_em timestamptz, criado_em timestamptz not null default now(),
  foreign key (tenant_id, card_id) references crm_cards(tenant_id, id) on delete cascade,
  foreign key (tenant_id, responsavel_id) references memberships(tenant_id, user_id) on delete set null (responsavel_id)
);
create index on crm_tasks (card_id); create index on crm_tasks (tenant_id, responsavel_id, vence_em) where concluida_em is null;
create table crm_activities (
  id bigint generated always as identity primary key, tenant_id uuid not null, card_id uuid not null, user_id uuid references users(id) on delete set null, tipo text not null, dados jsonb not null default '{}', criado_em timestamptz not null default now(),
  foreign key (tenant_id, card_id) references crm_cards(tenant_id, id) on delete cascade
);
create index on crm_activities (card_id, id desc);
-- O limite do plano vale para cartões ativos e é conferido com a empresa travada.
create function app.crm_limite() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare limite int; begin
  if new.etapa in ('vencida','perdida','descartada') or (tg_op = 'UPDATE' and old.etapa not in ('vencida','perdida','descartada')) then return new; end if;
  perform 1 from tenants where id = new.tenant_id for update;
  select (p.limites->>'crm_cartoes')::int into limite from tenants t join plans p on p.code = t.plano where t.id = new.tenant_id;
  if limite is not null and (select count(*) from crm_cards where tenant_id = new.tenant_id and etapa not in ('vencida','perdida','descartada')) >= limite then raise exception 'limite_crm' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger limite before insert or update of etapa on crm_cards for each row execute function app.crm_limite();

do $$ declare t text; begin
  foreach t in array array['subscriptions','plan_requests','invites','crm_cards','crm_comments','crm_tasks','crm_activities'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy app_ler on %I for select to licita_app using (tenant_id = (select app.tenant_id()))', t);
  end loop;
  foreach t in array array['crm_cards','crm_comments','crm_tasks','crm_activities'] loop
    execute format('create policy app_inserir on %I for insert to licita_app with check (tenant_id = (select app.tenant_id()) and (select app.papel()) <> ''leitor'')', t);
  end loop;
  foreach t in array array['crm_cards','crm_tasks'] loop
    execute format('create policy app_alterar on %I for update to licita_app using (tenant_id = (select app.tenant_id()) and (select app.papel()) <> ''leitor'')', t);
    execute format('create policy app_apagar on %I for delete to licita_app using (tenant_id = (select app.tenant_id()) and (select app.papel()) <> ''leitor'')', t);
    execute format('create policy worker_ler on %I for select to licita_worker using (true)', t);
  end loop;
end $$;
-- não se cria cartão para licitação que a conta não enxerga (real em conta demo, por exemplo)
create policy app_visivel on crm_cards as restrictive for insert to licita_app with check (exists (select 1 from opportunities o where o.id = opportunity_id));
create policy app_apagar on crm_comments for delete to licita_app using (tenant_id = (select app.tenant_id()) and user_id = (select app.user_id()));
grant select on subscriptions, plan_requests to licita_app;
grant select (id, tenant_id, email, papel, criado_em, expira_em) on invites to licita_app;
grant select, insert, delete on crm_cards, crm_comments, crm_tasks to licita_app;
grant update (etapa, responsavel_id, valor_proposta, motivo, etapa_em) on crm_cards to licita_app;
grant update (titulo, vence_em, lembrete_dias, responsavel_id, concluida_em) on crm_tasks to licita_app;
grant select, insert on crm_activities to licita_app;
grant select on crm_cards, crm_tasks to licita_worker;

alter table notifications drop constraint notifications_tipo_check;
alter table notifications add constraint notifications_tipo_check check (tipo in ('nova','urgencia','alteracao','situacao','analise','tarefa'));

-- ---------- Uso ----------
create table daily_access (dia date not null, tenant_id uuid not null references tenants(id) on delete cascade, user_id uuid not null references users(id) on delete cascade, primary key (dia, tenant_id, user_id));
alter table daily_access enable row level security;
create function app.registrar_acesso(p_tenant uuid, p_user uuid) returns void language sql security definer set search_path = public, pg_temp as $$
  update memberships set ultimo_acesso = now() where tenant_id = p_tenant and user_id = p_user;
  insert into daily_access select (now() at time zone 'America/Sao_Paulo')::date, tenant_id, user_id from memberships where tenant_id = p_tenant and user_id = p_user on conflict do nothing $$;
create function app.consumo() returns table (usuarios bigint, convites bigint, analises bigint, cartoes bigint) language sql stable security definer set search_path = public, pg_temp as $$
  select (select count(*) from memberships where tenant_id = app.tenant_id()), (select count(*) from invites where tenant_id = app.tenant_id() and expira_em > now()), app.analises_usadas(app.tenant_id()),
    (select count(*) from crm_cards where tenant_id = app.tenant_id() and etapa not in ('vencida','perdida','descartada')) $$;
create function app.pedir_plano(p_plano text) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare demo boolean; atual text; st text; begin
  if app.papel() is distinct from 'owner' then return 'sem_permissao'; end if;
  select t.is_demo, t.plano, s.status into demo, atual, st from tenants t join subscriptions s on s.tenant_id = t.id where t.id = app.tenant_id();
  if demo then return 'demonstracao'; end if;
  if not exists (select 1 from plans where code = p_plano) then return 'inexistente'; end if;
  if atual = p_plano and st = 'ativa' then return 'atual'; end if;
  insert into plan_requests (tenant_id, user_id, plano) values (app.tenant_id(), app.user_id(), p_plano)
    on conflict (tenant_id) where status = 'aberto' do update set plano = excluded.plano, user_id = excluded.user_id, criado_em = now();
  return 'ok';
end $$;

-- ---------- Sessão ----------
drop function app.auth_session(bytea);
create function app.auth_session(p_hash bytea)
  returns table (user_id uuid, tenant_id uuid, papel text, nome text, email text, email_verificado boolean, empresa text, plano text, is_demo boolean, limites jsonb,
    assinatura text, periodo_ate timestamptz, admin boolean, empresas int, acesso_hoje boolean)
  language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, t.id, m.papel, u.nome, u.email, u.email_verificado_em is not null, t.nome, t.plano, t.is_demo, p.limites, a.status, a.periodo_ate, u.admin_plataforma,
    (select count(*)::int from memberships x where x.user_id = u.id),
    coalesce((m.ultimo_acesso at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date, false)
  from sessions s join users u on u.id = s.user_id
  join memberships m on m.user_id = s.user_id and m.tenant_id = s.tenant_id
  join tenants t on t.id = s.tenant_id join plans p on p.code = t.plano join subscriptions a on a.tenant_id = t.id
  where s.token_hash = p_hash and s.expira_em > now() and a.status <> 'suspensa' $$;
-- Entra na empresa usada por último. A senha guardada volta mesmo sem empresa ativa, para a web explicar a suspensão a quem acertar a senha.
drop function app.auth_user(text);
create function app.auth_user(p_email text)
  returns table (user_id uuid, senha_hash text, tenant_id uuid, suspensa boolean) language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, u.senha_hash, m.tenant_id, a.status = 'suspensa' from users u join memberships m on m.user_id = u.id join subscriptions a on a.tenant_id = m.tenant_id
  where lower(u.email) = lower(p_email) order by a.status = 'suspensa', m.ultimo_acesso desc nulls last, m.tenant_id limit 1 $$;
create function app.minhas_empresas() returns table (tenant_id uuid, nome text, papel text) language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.nome, m.papel from memberships m join tenants t on t.id = m.tenant_id join subscriptions a on a.tenant_id = t.id where m.user_id = app.user_id() and a.status <> 'suspensa' order by t.nome $$;
create function app.auth_trocar_empresa(p_hash bytea, p_tenant uuid) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update sessions s set tenant_id = p_tenant where s.token_hash = p_hash and s.expira_em > now()
    and exists (select 1 from memberships m join subscriptions a on a.tenant_id = m.tenant_id where m.user_id = s.user_id and m.tenant_id = p_tenant and a.status <> 'suspensa');
  return found;
end $$;

-- Alertas: empresa suspensa não recebe; plano com limite de estados monitora só os primeiros do perfil.
drop function app.destinatarios(uuid, uuid);
create function app.destinatarios(p_user uuid default null, p_tenant uuid default null)
  returns table (tenant_id uuid, user_id uuid, nome text, is_demo boolean, limites jsonb, dados jsonb, alertas_desde timestamptz, token_cancelamento uuid,
    email text, email_desde timestamptz, telefone text, whatsapp_desde timestamptz, monitorados text[])
  language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, u.id, u.nome, t.is_demo, p.limites, n.dados, n.alertas_desde, n.token_cancelamento,
    case when not t.is_demo and u.email_verificado_em is not null then u.email end, u.email_verificado_em,
    case when not t.is_demo and w.confirmado_em is not null and coalesce((p.limites->>'whatsapp')::boolean, false) then w.telefone end, w.confirmado_em,
    case when p.limites ? 'estados' then coalesce((select array_agg(e order by i) from jsonb_array_elements_text(case when jsonb_typeof(c.dados->'estados') = 'array' then c.dados->'estados' else '[]' end) with ordinality x(e, i) where i <= (p.limites->>'estados')::int), '{}') end
  from memberships m join users u on u.id = m.user_id join tenants t on t.id = m.tenant_id join plans p on p.code = t.plano
  join subscriptions a on a.tenant_id = t.id and a.status <> 'suspensa' join company_profiles c on c.tenant_id = t.id
  join notification_preferences n on n.tenant_id = m.tenant_id and n.user_id = m.user_id
  left join user_whatsapp w on w.tenant_id = m.tenant_id and w.user_id = m.user_id
  where (p_user is null or u.id = p_user) and (p_tenant is null or t.id = p_tenant) $$;

-- ---------- Administração da plataforma ----------
-- Só contagens e dados de contrato: nada de perfil, propostas ou comentários dos clientes.
create function app.admin_exigir() returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin if not exists (select 1 from users where id = app.user_id() and admin_plataforma) then raise exception 'acesso negado' using errcode = '42501'; end if; end $$;
create function app.inicio_mes() returns timestamptz language sql stable as $$ select date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' $$;
create function app.admin_resumo() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform app.admin_exigir();
  return (with r as (select t.id, t.plano, t.criado_em, a.status, a.periodo_ate, p.preco_mensal from tenants t join subscriptions a on a.tenant_id = t.id join plans p on p.code = t.plano where not t.is_demo)
    select jsonb_build_object(
      'empresas', (select count(*) from r), 'ativas', (select count(*) from r where status = 'ativa'), 'teste', (select count(*) from r where status = 'teste'),
      'teste_acabando', (select count(*) from r where status = 'teste' and periodo_ate < now() + interval '3 days'), 'novas_30d', (select count(*) from r where criado_em > now() - interval '30 days'),
      'receita_prevista', (select sum(preco_mensal) from r where status = 'ativa'), 'ativas_sem_preco', (select count(*) from r where status = 'ativa' and preco_mensal is null),
      'pedidos', (select count(*) from plan_requests where status = 'aberto'),
      'analises_mes', (select count(*) from opportunity_analyses x join opportunities o on o.id = x.opportunity_id where not o.is_demo and x.status = 'concluida' and x.criado_em >= app.inicio_mes()), 'custo_ia_mes', (select coalesce(sum(custo_usd), 0) from opportunity_analyses where criado_em >= app.inicio_mes()),
      'emails_mes', (select count(*) from deliveries where canal = 'email' and status in ('enviada','entregue','lida') and criado_em >= app.inicio_mes()),
      'whatsapp_mes', (select count(*) from deliveries where canal = 'whatsapp' and status in ('enviada','entregue','lida') and criado_em >= app.inicio_mes()),
      'falhas_mes', (select count(*) from deliveries where status = 'falha' and criado_em >= app.inicio_mes()),
      'por_plano', (select coalesce(jsonb_agg(jsonb_build_object('nome', p.nome, 'total', (select count(*) from r where r.plano = p.code and r.status <> 'suspensa')) order by p.ordem), '[]') from plans p),
      'acessos', (select jsonb_agg(jsonb_build_object('dia', d, 'total', (select count(distinct x.tenant_id) from daily_access x join r on r.id = x.tenant_id where x.dia = d)) order by d)
        from (select (now() at time zone 'America/Sao_Paulo')::date - n as d from generate_series(0, 29) n) z)));
end $$;
create function app.admin_empresas(p_busca text, p_status text, p_limite int, p_salto int)
  returns table (id uuid, nome text, plano text, status text, periodo_ate timestamptz, is_demo boolean, criado_em timestamptz, contato text, usuarios bigint, limite_usuarios int, analises bigint, limite_analises int, cartoes bigint, envios bigint, ultimo_acesso timestamptz, pedido text, total bigint)
  language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform app.admin_exigir();
  return query select t.id, t.nome, t.plano, a.status, a.periodo_ate, t.is_demo, t.criado_em,
    (select u.email from memberships m join users u on u.id = m.user_id where m.tenant_id = t.id and m.papel = 'owner' order by m.criado_em limit 1),
    (select count(*) from memberships m where m.tenant_id = t.id), (p.limites->>'usuarios')::int,
    (select count(*) from analysis_requests r where r.tenant_id = t.id and r.status <> 'falha' and r.criado_em >= app.inicio_mes()), (p.limites->>'analises_mes')::int,
    (select count(*) from crm_cards c where c.tenant_id = t.id and c.etapa not in ('vencida','perdida','descartada')),
    (select count(*) from deliveries d where d.tenant_id = t.id and d.status in ('enviada','entregue','lida') and d.criado_em >= app.inicio_mes()),
    (select max(m.ultimo_acesso) from memberships m where m.tenant_id = t.id), (select r.plano from plan_requests r where r.tenant_id = t.id and r.status = 'aberto'), count(*) over ()
  from tenants t join subscriptions a on a.tenant_id = t.id join plans p on p.code = t.plano
  where (p_status is null or a.status = p_status) and (p_busca is null or strpos(lower(app.f_unaccent(t.nome)), lower(app.f_unaccent(p_busca))) > 0
    or exists (select 1 from memberships m join users u on u.id = m.user_id where m.tenant_id = t.id and strpos(lower(u.email), lower(p_busca)) > 0))
  order by exists (select 1 from plan_requests r where r.tenant_id = t.id and r.status = 'aberto') desc, t.criado_em desc limit p_limite offset p_salto;
end $$;
create function app.admin_assinatura(p_tenant uuid, p_plano text, p_status text, p_ate timestamptz) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare antes jsonb; begin
  perform app.admin_exigir();
  select jsonb_build_object('plano', t.plano, 'status', a.status, 'ate', a.periodo_ate) into antes from tenants t join subscriptions a on a.tenant_id = t.id where t.id = p_tenant and not t.is_demo for update of t;
  if antes is null then return false; end if;
  perform app.aplicar_assinatura(p_tenant, p_plano, p_status, p_ate);
  update plan_requests set status = case when plano = p_plano and p_status = 'ativa' then 'atendido' else 'recusado' end, resolvido_em = now() where tenant_id = p_tenant and status = 'aberto';
  insert into audit_logs (tenant_id, user_id, acao, detalhes) values (p_tenant, app.user_id(), 'plataforma.assinatura', jsonb_build_object('antes', antes, 'depois', jsonb_build_object('plano', p_plano, 'status', p_status, 'ate', p_ate)));
  return true;
end $$;
-- Nulo em cartões significa sem limite.
create function app.admin_plano(p_code text, p_preco numeric, p_usuarios int, p_analises int, p_cartoes int) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform app.admin_exigir();
  update plans set preco_mensal = p_preco, limites = (limites - 'crm_cartoes') || jsonb_build_object('usuarios', p_usuarios, 'analises_mes', p_analises) || case when p_cartoes is null then '{}' else jsonb_build_object('crm_cartoes', p_cartoes) end where code = p_code;
  return found;
end $$;

revoke all on all functions in schema app from public;
grant execute on function app.papel(), app.equipe(), app.convite_criar(text,text,bytea,boolean), app.convite_cancelar(uuid), app.convite_ver(bytea), app.convite_aceitar(bytea,uuid,text,text), app.equipe_papel(uuid,text), app.equipe_remover(uuid),
  app.registrar_acesso(uuid,uuid), app.consumo(), app.pedir_plano(text), app.auth_session(bytea), app.auth_user(text), app.minhas_empresas(), app.auth_trocar_empresa(bytea,uuid),
  app.admin_resumo(), app.admin_empresas(text,text,int,int), app.admin_assinatura(uuid,text,text,timestamptz), app.admin_plano(text,numeric,int,int,int) to licita_app;
grant execute on function app.destinatarios(uuid,uuid), app.encerrar_testes() to licita_worker;
