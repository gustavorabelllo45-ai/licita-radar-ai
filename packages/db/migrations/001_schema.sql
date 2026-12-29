-- LICITA RADAR AI: esquema inicial.
-- Dados públicos (licitações) são compartilhados; dados de cliente têm tenant_id e RLS (002).
create extension if not exists unaccent with schema public;
create schema if not exists app;

-- unaccent() é STABLE; o wrapper fixa o dicionário para poder usar em coluna gerada.
create function app.f_unaccent(text) returns text
  language sql immutable parallel safe strict
  as $$ select public.unaccent('public.unaccent'::regdictionary, $1) $$;

create function app.regiao(uf text) returns text language sql immutable parallel safe as $$
  select case
    when uf in ('AC','AP','AM','PA','RO','RR','TO') then 'Norte'
    when uf in ('AL','BA','CE','MA','PB','PE','PI','RN','SE') then 'Nordeste'
    when uf in ('DF','GO','MT','MS') then 'Centro-Oeste'
    when uf in ('ES','MG','RJ','SP') then 'Sudeste'
    when uf in ('PR','RS','SC') then 'Sul' end $$;

-- ---------- Dados públicos ----------
create table opportunities (
  id uuid primary key default gen_random_uuid(),
  canonical_key text not null unique,          -- numeroControlePNCP ou chave da fonte
  primary_source text not null check (primary_source in ('PNCP','COMPRAS_GOV','DEMO')),
  is_demo boolean not null default false,
  numero_controle_pncp text,
  orgao_cnpj text, orgao_nome text not null, esfera text,
  unidade_codigo text, unidade_nome text,
  uf char(2), regiao text generated always as (app.regiao(uf)) stored,
  municipio text, municipio_ibge text,
  numero_compra text, ano int, sequencial int, processo text,
  modalidade_id int, modalidade text not null,
  modo_disputa text, instrumento text, srp boolean,
  objeto text not null, informacao_complementar text,
  valor_estimado numeric(18,2), valor_homologado numeric(18,2),
  situacao text not null default 'divulgada'
    check (situacao in ('divulgada','suspensa','revogada','anulada','excluida')),
  publicado_em timestamptz, abertura_propostas timestamptz, encerramento_propostas timestamptz,
  atualizado_na_fonte timestamptz,
  link_oficial text, link_sistema_origem text,
  coletado_em timestamptz not null default now(),   -- primeira coleta
  alterado_em timestamptz not null default now(),   -- última alteração detectada
  busca tsvector generated always as (
    to_tsvector('portuguese'::regconfig, app.f_unaccent(
      objeto || ' ' || orgao_nome || ' ' || coalesce(unidade_nome,'') || ' ' || coalesce(municipio,'')))
  ) stored,
  check (is_demo = (primary_source = 'DEMO'))
);
create index on opportunities using gin (busca);
create index on opportunities (is_demo, encerramento_propostas);
create index on opportunities (is_demo, publicado_em desc);
create index on opportunities (is_demo, uf, encerramento_propostas);
create index on opportunities (orgao_cnpj);

-- Proveniência: o que cada fonte disse, quando, e o conteúdo original.
create table opportunity_sources (
  source text not null, external_id text not null,
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  endpoint text not null, payload jsonb not null, payload_hash text not null,
  atualizado_na_fonte timestamptz,
  primeira_coleta timestamptz not null default now(), ultima_coleta timestamptz not null default now(),
  primary key (source, external_id)
);
create index on opportunity_sources (opportunity_id);

create table opportunity_changes (
  id bigint generated always as identity primary key,
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  tipo text not null check (tipo in ('retificacao','prazo','valor','suspensao','revogacao','anulacao','exclusao','reativacao','documento')),
  campos jsonb not null, source text not null, detectado_em timestamptz not null default now()
);
create index on opportunity_changes (opportunity_id, detectado_em desc);
create index on opportunity_changes (detectado_em desc);

create table opportunity_documents (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  external_id text not null, titulo text not null, tipo text, url text not null,
  publicado_em timestamptz, coletado_em timestamptz not null default now(),
  unique (opportunity_id, external_id)
);
create table opportunity_items (
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  numero int not null, descricao text not null, tipo text, quantidade numeric, unidade text,
  valor_unitario numeric(18,4), valor_total numeric(18,2), criterio_julgamento text, beneficio text,
  coletado_em timestamptz not null default now(),
  primary key (opportunity_id, numero)
);
alter table opportunities add column detalhado_em timestamptz;

create table collection_runs (
  id uuid primary key default gen_random_uuid(),
  source text not null, stream text not null, modalidade int, uf char(2),
  janela_inicio date, janela_fim date, status text not null default 'executando'
    check (status in ('executando','sucesso','falha')),
  paginas int not null default 0, recebidos int not null default 0, novos int not null default 0,
  alterados int not null default 0, inalterados int not null default 0, invalidos int not null default 0,
  erro text, iniciado_em timestamptz not null default now(), finalizado_em timestamptz
);
create index on collection_runs (iniciado_em desc);

-- Retomada: guarda a próxima página da janela em andamento e até onde a coleta está completa.
create table collection_cursors (
  source text not null, stream text not null, modalidade int not null, uf text not null default '',
  completo_ate date, janela_inicio date, janela_fim date, proxima_pagina int not null default 1,
  atualizado_em timestamptz not null default now(),
  primary key (source, stream, modalidade, uf)
);

-- ---------- Clientes ----------
create table plans (
  code text primary key, nome text not null, limites jsonb not null
);
-- Limites iniciais: hipótese de produto, a validar antes de cobrar.
insert into plans values
  ('basico','Básico','{"usuarios":2,"score":false}'),
  ('pro','Pro','{"usuarios":5,"score":true}'),
  ('premium','Premium','{"usuarios":20,"score":true}');

create table tenants (
  id uuid primary key default gen_random_uuid(), nome text not null,
  plano text not null default 'pro' references plans(code),
  is_demo boolean not null default false, criado_em timestamptz not null default now()
);
create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null, nome text not null, senha_hash text not null,
  termos_aceitos_em timestamptz not null, criado_em timestamptz not null default now()
);
create unique index on users (lower(email));
create table memberships (
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  papel text not null check (papel in ('owner','admin','analista','leitor')),
  primary key (tenant_id, user_id)
);
create index on memberships (user_id);
create table sessions (
  token_hash bytea primary key,
  user_id uuid not null references users(id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  expira_em timestamptz not null, criado_em timestamptz not null default now(),
  foreign key (tenant_id, user_id) references memberships(tenant_id, user_id) on delete cascade
);
create index on sessions (user_id);
create table company_profiles (
  tenant_id uuid primary key references tenants(id) on delete cascade,
  versao int not null default 1, dados jsonb not null default '{}',
  atualizado_em timestamptz not null default now()
);
create table opportunity_matches (
  tenant_id uuid not null references tenants(id) on delete cascade,
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  score int not null check (score between 0 and 100),
  classificacao text not null, confianca int not null check (confianca between 0 and 100),
  detalhes jsonb not null, perfil_versao int not null, calculado_em timestamptz not null default now(),
  primary key (tenant_id, opportunity_id)
);
create index on opportunity_matches (tenant_id, score desc);
create index on opportunity_matches (opportunity_id);
create table audit_logs (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  acao text not null, detalhes jsonb not null default '{}', criado_em timestamptz not null default now()
);
create index on audit_logs (tenant_id, criado_em desc);
