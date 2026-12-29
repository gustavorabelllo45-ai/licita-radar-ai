-- Fase 3: versões e texto dos documentos, análises por IA e cota por empresa.
alter table opportunity_documents add column verificado_em timestamptz, add column falhas int not null default 0, add column erro text,
  add column ativo boolean not null default true;
alter table opportunities add column documentos_exigidos jsonb, add column lido_em timestamptz;
alter table opportunity_changes drop constraint opportunity_changes_tipo_check;
alter table opportunity_changes add constraint opportunity_changes_tipo_check
  check (tipo in ('retificacao','prazo','valor','suspensao','revogacao','anulacao','exclusao','reativacao','documento','documento_alterado'));

create table document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references opportunity_documents(id) on delete cascade,
  versao int not null, sha256 text not null, bytes bigint not null, formato text not null,
  status text not null check (status in ('lido','parcial','sem_texto','nao_suportado')),
  avisos jsonb not null default '[]', paginas int not null, paginas_ocr int not null,
  trechos jsonb not null default '[]', diferencas jsonb, baixado_em timestamptz not null default now(),
  unique (document_id, versao)
);
create table document_pages (
  version_id uuid not null references document_versions(id) on delete cascade, ordem int not null,
  arquivo text not null, unidade text not null, numero int not null, texto text not null, ocr boolean not null,
  primary key (version_id, ordem)
);

-- Uma análise por conjunto de documentos, reaproveitada por todas as empresas.
create table opportunity_analyses (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  entrada_hash text not null, status text not null check (status in ('processando','concluida','falha')),
  modelo text not null, prompt_versao text not null, resultado jsonb, erro text,
  tokens_entrada int, tokens_saida int, custo_usd numeric(12,6),
  criado_em timestamptz not null default now(), concluido_em timestamptz,
  unique (opportunity_id, entrada_hash)
);
create index on opportunity_analyses (opportunity_id, criado_em desc);

-- Quem pediu: controla acesso e cota do plano.
create table analysis_requests (
  tenant_id uuid not null references tenants(id) on delete cascade,
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  criado_em timestamptz not null default now(),
  -- 'aguardando' até existir análise; 'falha' não consome cota
  status text not null default 'aguardando' check (status in ('aguardando','concluida','falha')), erro text,
  primary key (tenant_id, opportunity_id)
);
create index on analysis_requests (opportunity_id);
-- Limites iniciais: hipótese de produto, a validar com o custo real por edital.
update plans set limites = limites || case code when 'pro' then '{"analises_mes":30}'::jsonb when 'premium' then '{"analises_mes":150}'::jsonb else '{"analises_mes":0}'::jsonb end;

do $$ declare t text; begin
  foreach t in array array['document_versions','document_pages','opportunity_analyses','analysis_requests'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy worker_all on %I for all to licita_worker using (true) with check (true)', t);
  end loop;
end $$;
grant select, insert on document_versions, document_pages to licita_worker;
grant select, insert, update on opportunity_analyses to licita_worker;
grant select, update on analysis_requests to licita_worker;

grant select on document_versions, analysis_requests to licita_app;
-- custo, consumo e erro técnico são internos
grant select (id, opportunity_id, status, modelo, resultado, criado_em, concluido_em) on opportunity_analyses to licita_app;
create policy app_versoes on document_versions for select to licita_app using (exists (select 1 from opportunity_documents d where d.id = document_id));
create policy app_pedidos on analysis_requests for select to licita_app using (tenant_id = (select app.tenant_id()));
create policy app_analises on opportunity_analyses for select to licita_app
  using (exists (select 1 from analysis_requests r where r.opportunity_id = opportunity_analyses.opportunity_id));

create function app.analises_usadas(p_tenant uuid) returns bigint language sql stable security definer set search_path = public, pg_temp as $$
  select count(*) from analysis_requests where tenant_id = p_tenant and p_tenant = app.tenant_id() and status <> 'falha'
    and criado_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' $$;

-- Único caminho para pedir análise: confere acesso e cota com a empresa travada, sem corrida.
create function app.solicitar_analise(p_opp uuid, p_user uuid) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare t uuid := app.tenant_id(); demo boolean; limite int; atual text; begin
  select tn.is_demo, coalesce((p.limites->>'analises_mes')::int, 0) into demo, limite
    from tenants tn join plans p on p.code = tn.plano where tn.id = t for update of tn;
  if demo is null or not exists (select 1 from memberships where tenant_id = t and user_id = p_user and papel <> 'leitor') then return 'sem_permissao'; end if;
  if demo then return 'demonstracao'; end if;
  if not exists (select 1 from opportunities where id = p_opp and not is_demo) then return 'inexistente'; end if;
  select status into atual from analysis_requests where tenant_id = t and opportunity_id = p_opp;
  if atual in ('aguardando','concluida') then return 'existente'; end if;
  if limite = 0 then return 'plano'; end if;
  if app.analises_usadas(t) >= limite then return 'limite'; end if;
  insert into analysis_requests (tenant_id, opportunity_id, user_id) values (t, p_opp, p_user)
    on conflict (tenant_id, opportunity_id) do update set status = 'aguardando', erro = null, user_id = excluded.user_id, criado_em = now();
  return 'ok';
end $$;
revoke all on function app.solicitar_analise(uuid, uuid), app.analises_usadas(uuid) from public;
grant execute on function app.solicitar_analise(uuid, uuid), app.analises_usadas(uuid) to licita_app;
