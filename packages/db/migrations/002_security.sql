-- Papéis: licita_app (web, sempre sob RLS) e licita_worker (sem acesso a usuários/sessões).
do $$ begin
  if not exists (select from pg_roles where rolname='licita_app') then create role licita_app login nobypassrls; end if;
  if not exists (select from pg_roles where rolname='licita_worker') then create role licita_worker login nobypassrls; end if;
end $$;
revoke all on schema app from public;
grant usage on schema app, public to licita_app, licita_worker;

create function app.tenant_id() returns uuid language sql stable
  as $$ select nullif(current_setting('app.tenant_id', true),'')::uuid $$;

do $$ declare t text; begin
  foreach t in array array['opportunities','opportunity_sources','opportunity_changes','opportunity_documents',
    'opportunity_items','collection_runs','collection_cursors','plans','tenants','users','memberships','sessions',
    'company_profiles','opportunity_matches','audit_logs'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- Web: só o próprio tenant.
grant select on tenants, plans, memberships, company_profiles, opportunity_matches, audit_logs to licita_app;
grant update (dados, versao, atualizado_em) on company_profiles to licita_app;
grant insert on audit_logs to licita_app;
create policy app_plans on plans for select to licita_app using (true);
create policy app_tenant on tenants for select to licita_app using (id = (select app.tenant_id()));
create policy app_member on memberships for select to licita_app using (tenant_id = (select app.tenant_id()));
create policy app_profile on company_profiles for all to licita_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
create policy app_match on opportunity_matches for select to licita_app using (tenant_id = (select app.tenant_id()));
create policy app_audit_r on audit_logs for select to licita_app using (tenant_id = (select app.tenant_id()));
create policy app_audit_w on audit_logs for insert to licita_app with check (tenant_id = (select app.tenant_id()));

-- Conta demo só vê dados fictícios; conta real só vê dados reais. Sem tenant, não vê nada.
create function app.tenant_is_demo() returns boolean language sql stable security definer set search_path = public, pg_temp
  as $$ select is_demo from tenants where id = app.tenant_id() $$;
grant select on opportunities, opportunity_changes, opportunity_documents, opportunity_items, collection_runs to licita_app;
-- payload original fica restrito ao worker: pode ser grande e a web não precisa dele
grant select (source, external_id, opportunity_id, endpoint, atualizado_na_fonte, primeira_coleta, ultima_coleta)
  on opportunity_sources to licita_app;
create policy app_opp on opportunities for select to licita_app using (is_demo = (select app.tenant_is_demo()));
do $$ declare t text; begin
  foreach t in array array['opportunity_sources','opportunity_changes','opportunity_documents','opportunity_items'] loop
    execute format('create policy app_opp on %I for select to licita_app using (exists (select 1 from opportunities o where o.id = opportunity_id))', t);
  end loop;
end $$;
create policy app_runs on collection_runs for select to licita_app using ((select app.tenant_id()) is not null);

-- Worker: dados públicos e scores; lê perfis, não vê usuários, sessões nem auditoria.
grant select, insert, update on opportunities, opportunity_sources, opportunity_documents, opportunity_items,
  collection_runs, collection_cursors to licita_worker;
grant select, insert on opportunity_changes to licita_worker;
grant select, insert, update, delete on opportunity_matches to licita_worker;
grant select on tenants, plans, company_profiles to licita_worker;
do $$ declare t text; begin
  foreach t in array array['opportunities','opportunity_sources','opportunity_changes','opportunity_documents','opportunity_items',
    'collection_runs','collection_cursors','opportunity_matches','tenants','plans','company_profiles'] loop
    execute format('create policy worker_all on %I for all to licita_worker using (true) with check (true)', t);
  end loop;
end $$;

-- Autenticação: users/sessions não têm grant; só estas funções os alcançam.
create function app.auth_signup(p_email text, p_nome text, p_hash text, p_empresa text)
  returns table (user_id uuid, tenant_id uuid) language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid; t uuid; begin
  insert into users (email, nome, senha_hash, termos_aceitos_em) values (lower(p_email), p_nome, p_hash, now()) returning id into u;
  insert into tenants (nome) values (p_empresa) returning id into t;
  insert into memberships values (t, u, 'owner');
  insert into company_profiles (tenant_id, dados) values (t, jsonb_build_object('nomeFantasia', p_empresa));
  return query select u, t;
end $$;
create function app.auth_user(p_email text)
  returns table (user_id uuid, senha_hash text, tenant_id uuid) language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, u.senha_hash, m.tenant_id from users u join memberships m on m.user_id = u.id
  where lower(u.email) = lower(p_email) order by m.tenant_id limit 1 $$;
create function app.auth_create_session(p_hash bytea, p_user uuid, p_tenant uuid, p_dias int)
  returns void language sql security definer set search_path = public, pg_temp as $$
  delete from sessions where user_id = p_user and expira_em < now();
  insert into sessions (token_hash, user_id, tenant_id, expira_em) values (p_hash, p_user, p_tenant, now() + make_interval(days => p_dias)) $$;
create function app.auth_session(p_hash bytea)
  returns table (user_id uuid, tenant_id uuid, papel text, nome text, email text, empresa text, plano text, is_demo boolean, limites jsonb)
  language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, t.id, m.papel, u.nome, u.email, t.nome, t.plano, t.is_demo, p.limites
  from sessions s join users u on u.id = s.user_id
  join memberships m on m.user_id = s.user_id and m.tenant_id = s.tenant_id
  join tenants t on t.id = s.tenant_id join plans p on p.code = t.plano
  where s.token_hash = p_hash and s.expira_em > now() $$;
create function app.auth_logout(p_hash bytea) returns void language sql security definer set search_path = public, pg_temp as $$
  delete from sessions where token_hash = p_hash $$;

revoke all on all functions in schema app from public;
grant execute on function app.f_unaccent(text), app.regiao(text), app.tenant_id(), app.tenant_is_demo() to licita_app, licita_worker;
grant execute on function app.auth_signup(text,text,text,text), app.auth_user(text), app.auth_create_session(bytea,uuid,uuid,int),
  app.auth_session(bytea), app.auth_logout(bytea) to licita_app;
