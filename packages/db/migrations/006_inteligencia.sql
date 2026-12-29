-- Inteligência comercial: contratos publicados e resultados por item (PNCP).
update plans set limites = limites || '{"inteligencia":true}' where code = 'premium';

create table contracts (
  numero_controle text primary key, is_demo boolean not null default false, compra_controle text,
  orgao_cnpj text not null, orgao_nome text not null, unidade_nome text, uf char(2), municipio text,
  -- pessoa física: sem documento nem nome (LGPD, minimização)
  fornecedor_tipo text not null, fornecedor_ni text, fornecedor_nome text not null,
  objeto text not null, tipo text, categoria text, numero text,
  valor numeric(18,2), assinado_em date, vigencia_inicio date, vigencia_fim date,
  publicado_em timestamptz not null, atualizado_na_fonte timestamptz, coletado_em timestamptz not null default now(),
  -- o objeto começa pelo que se contrata; o resto cita atividades acessórias
  busca tsvector generated always as (to_tsvector('portuguese'::regconfig, app.f_unaccent(left(objeto, 200)))) stored,
  check (fornecedor_tipo = 'PJ' or fornecedor_ni is null)
);
create index on contracts using gin (busca);
create index on contracts (orgao_cnpj, publicado_em desc);
create index on contracts (fornecedor_ni, publicado_em desc) where fornecedor_ni is not null;
create index on contracts (is_demo, publicado_em desc);

-- Um registro por dia de publicação ou de atualização: retomada e cobertura declarada na tela.
create table contract_days (
  stream text not null check (stream in ('publicacao','atualizacao')), dia date not null, proxima_pagina int not null default 1,
  recebidos int not null default 0, invalidos int not null default 0, completo_em timestamptz, primary key (stream, dia)
);

create table awards (
  compra_controle text not null, item int not null, sequencial int not null, is_demo boolean not null default false,
  orgao_cnpj text not null, orgao_nome text not null, uf char(2), municipio text,
  descricao text not null, tipo text, unidade text, quantidade numeric, valor_estimado numeric(18,4), valor_homologado numeric(18,4) not null check (valor_homologado > 0),
  fornecedor_ni text, fornecedor_nome text not null, resultado_em date, coletado_em timestamptz not null default now(),
  busca tsvector generated always as (to_tsvector('portuguese'::regconfig, app.f_unaccent(descricao))) stored,
  primary key (compra_controle, item, sequencial)
);
create index on awards using gin (busca);
create table award_fetches (compra_controle text primary key, itens int not null default 0, parcial boolean not null default false, erro text, tentativas int not null default 1, coletado_em timestamptz not null default now());

do $$ declare t text; begin
  foreach t in array array['contracts','contract_days','awards','award_fetches'] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update on %I to licita_worker', t);
    execute format('create policy worker_all on %I for all to licita_worker using (true) with check (true)', t);
  end loop;
end $$;
grant delete on awards to licita_worker;

-- Um termo vale se suas palavras aparecem em ordem e a até p_alcance posições uma da outra (null = em qualquer lugar). Entre termos, basta um.
create function app.consulta_termo(p_termo text, p_alcance int) returns tsquery language plpgsql immutable set search_path = public, pg_temp set client_min_messages = warning as $$
declare l text[]; q text; begin
  if p_alcance is null then return plainto_tsquery('portuguese', app.f_unaccent(p_termo)); end if;
  select array_agg(quote_literal(x.lexeme) order by p) into l from unnest(to_tsvector('portuguese', app.f_unaccent(left(p_termo, 200)))) x, unnest(x.positions) p;
  if cardinality(l) > 1 then select string_agg('(' || pares || ')', ' & ') into q from (select i, string_agg(format('%s <%s> %s', l[i], d, l[i + 1]), ' | ') as pares from generate_series(1, cardinality(l) - 1) i, generate_series(1, p_alcance) d group by i) x; else q := l[1]; end if;
  return coalesce(q, '')::tsquery;
end $$;
create function app.consulta_termos(p_termos text[], p_excluir text[] default '{}', p_alcance int default 4) returns tsquery language plpgsql immutable set search_path = public, pg_temp set client_min_messages = warning as $$
declare q tsquery := ''::tsquery; n tsquery; t text; begin
  foreach t in array coalesce(p_termos, '{}') loop n := app.consulta_termo(t, p_alcance); if numnode(n) > 0 then q := case when numnode(q) = 0 then n else q || n end; end if; end loop;
  if numnode(q) > 0 then foreach t in array coalesce(p_excluir, '{}') loop n := app.consulta_termo(t, p_alcance); if numnode(n) > 0 then q := q && !! n; end if; end loop; end if;
  return q;
end $$;

create function app.tem_inteligencia() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select (p.limites->>'inteligencia')::boolean from tenants t join plans p on p.code = t.plano where t.id = app.tenant_id()), false) $$;

-- A web não lê as tabelas: a RLS impediria o índice de texto. As funções separam dados fictícios dos reais.
create function app.lista(p jsonb) returns text[] language sql immutable as $$ select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(case when jsonb_typeof(p) = 'array' then p else '[]' end) x $$;
create function app.mercado_onde(f jsonb) returns text language plpgsql stable set search_path = public, pg_temp as $$
declare s text := format('c.is_demo = %L', app.tenant_is_demo()); q tsquery; begin
  if not app.tem_inteligencia() then return 'false'; end if;
  if f ? 'termos' then q := app.consulta_termos(app.lista(f->'termos'), app.lista(f->'excluir')); s := s || case when numnode(q) = 0 then ' and false' else format(' and c.busca @@ %L::tsquery', q) end; end if;
  if jsonb_array_length(coalesce(f->'ufs', '[]')) > 0 then s := s || format(' and c.uf = any(%L::bpchar[])', app.lista(f->'ufs')); end if;
  if f->>'orgao' is not null then s := s || format(' and c.orgao_cnpj = %L', f->>'orgao'); end if;
  if f->>'fornecedor' is not null then s := s || format(' and c.fornecedor_ni = %L', f->>'fornecedor'); end if;
  if f->>'de' is not null then s := s || format(' and c.publicado_em >= %L::date::timestamp at time zone ''America/Sao_Paulo''', f->>'de'); end if;
  return s;
end $$;

create function app.mercado(f jsonb) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r jsonb; begin
  execute 'with b as materialized (select c.numero_controle, c.compra_controle, c.orgao_cnpj, c.orgao_nome, c.uf, c.fornecedor_ni, c.fornecedor_nome, c.valor, c.vigencia_inicio, c.vigencia_fim, c.publicado_em from contracts c where ' || app.mercado_onde(f) || $q$),
    org as (select orgao_cnpj as id, max(orgao_nome) as nome, max(uf) as uf, count(*) as contratos, sum(valor) as valor, count(distinct fornecedor_ni) as outros, max(publicado_em) as ultimo from b group by 1),
    forn as (select fornecedor_ni as id, max(fornecedor_nome) as nome, count(*) as contratos, sum(valor) as valor, count(distinct orgao_cnpj) as outros, max(publicado_em) as ultimo from b where fornecedor_ni is not null group by 1),
    par as (select orgao_cnpj, max(orgao_nome) as orgao, fornecedor_ni, max(fornecedor_nome) as fornecedor, count(distinct coalesce(compra_controle, numero_controle)) as compras, count(*) as contratos, sum(valor) as valor, max(publicado_em) as ultimo from b where fornecedor_ni is not null group by 1, 3 having count(distinct coalesce(compra_controle, numero_controle)) > 1)
    select jsonb_build_object(
      'kpis', (select jsonb_build_object('contratos', count(*), 'valor', coalesce(sum(valor), 0), 'sem_valor', count(*) filter (where valor is null), 'p25', percentile_cont(0.25) within group (order by valor), 'mediana', percentile_cont(0.5) within group (order by valor), 'p75', percentile_cont(0.75) within group (order by valor),
        'menor', min(valor), 'maior', max(valor), 'orgaos', (select count(*) from org), 'fornecedores', (select count(*) from forn)) from b),
      'meses', (select coalesce(jsonb_agg(x order by mes), '[]') from (select to_char(publicado_em at time zone 'America/Sao_Paulo', 'YYYY-MM') as mes, count(*) as contratos, coalesce(sum(valor), 0) as valor, percentile_cont(0.5) within group (order by valor) as mediana from b group by 1) x),
      'ufs', (select coalesce(jsonb_agg(jsonb_build_object('nome', uf, 'total', n, 'valor', v) order by n desc), '[]') from (select uf, count(*) as n, coalesce(sum(valor), 0) as v from b where uf is not null group by 1) x),
      'orgaos', (select coalesce(jsonb_agg(x order by contratos desc, valor desc nulls last), '[]') from (select * from org order by contratos desc, valor desc nulls last limit 10) x),
      'fornecedores', (select coalesce(jsonb_agg(x order by contratos desc, valor desc nulls last), '[]') from (select * from forn order by contratos desc, valor desc nulls last limit 10) x),
      'recorrentes', (select coalesce(jsonb_agg(x order by compras desc, valor desc nulls last), '[]') from (select * from par order by compras desc, valor desc nulls last limit 8) x),
      'vencendo', (select coalesce(jsonb_agg(jsonb_build_object('numero_controle', c.numero_controle, 'objeto', left(c.objeto, 300), 'orgao', c.orgao_nome, 'uf', c.uf, 'fornecedor', c.fornecedor_nome, 'valor', c.valor, 'fim', c.vigencia_fim) order by c.vigencia_fim), '[]') from contracts c where c.numero_controle in
        (select numero_controle from b where vigencia_fim between (now() at time zone 'America/Sao_Paulo')::date and (now() at time zone 'America/Sao_Paulo')::date + 180 and vigencia_fim - vigencia_inicio >= 150 order by vigencia_fim, numero_controle limit 8))) $q$ into r;
  return r;
end $$;

create function app.mercado_contratos(f jsonb, p_ordem text, p_limite int, p_salto int)
  returns table (numero_controle text, compra_controle text, orgao_cnpj text, orgao_nome text, uf text, municipio text, fornecedor_ni text, fornecedor_nome text, objeto text, tipo text, numero text, valor numeric, assinado_em date, vigencia_inicio date, vigencia_fim date, publicado_em timestamptz, coletado_em timestamptz)
  language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return query execute 'select c.numero_controle, c.compra_controle, c.orgao_cnpj, c.orgao_nome, c.uf::text, c.municipio, c.fornecedor_ni, c.fornecedor_nome, c.objeto, c.tipo, c.numero, c.valor, c.assinado_em, c.vigencia_inicio, c.vigencia_fim, c.publicado_em, c.coletado_em from contracts c where '
    || app.mercado_onde(f) || case p_ordem when 'valor' then ' order by c.valor desc nulls last' when 'vencimento' then ' and c.vigencia_fim >= current_date order by c.vigencia_fim' else ' order by c.publicado_em desc' end || ', c.numero_controle limit $1 offset $2' using least(p_limite, 5000), p_salto;
end $$;

-- Só compara itens com a mesma unidade. Credenciamento e registro de preços repetem o mesmo valor para vários fornecedores: conta uma vez.
create function app.precos(p_termos text[], p_uf text, p_limite int) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare q tsquery := app.consulta_termos(p_termos, '{}', null); demo boolean := app.tenant_is_demo(); begin
  if not app.tem_inteligencia() or numnode(q) = 0 then return '{"total":0,"unidades":[],"itens":[]}'; end if;
  return (with a as materialized (select x.compra_controle, x.item, x.valor_homologado, max(x.descricao) as descricao, max(x.orgao_nome) as orgao_nome, max(x.uf) as uf, max(x.valor_estimado) as valor_estimado, max(x.quantidade) as quantidade, max(x.resultado_em) as resultado_em, count(*) as vencedores,
      (array_agg(x.fornecedor_nome order by x.sequencial))[1] as fornecedor_nome, (array_agg(x.fornecedor_ni order by x.sequencial))[1] as fornecedor_ni, upper(btrim(app.f_unaccent(coalesce(max(x.unidade), 'não informada')))) as und
      from awards x where x.is_demo = demo and x.busca @@ q and (p_uf is null or x.uf = p_uf) group by 1, 2, 3)
    select jsonb_build_object('total', (select count(*) from a),
      'unidades', (select coalesce(jsonb_agg(u order by n desc, und), '[]') from (select und, count(*) as n, count(distinct compra_controle) as compras, min(valor_homologado) as minimo, percentile_cont(0.25) within group (order by valor_homologado) as p25, percentile_cont(0.5) within group (order by valor_homologado) as mediana, percentile_cont(0.75) within group (order by valor_homologado) as p75, max(valor_homologado) as maximo,
        percentile_cont(0.5) within group (order by 1 - valor_homologado / nullif(valor_estimado, 0)) as desconto, min(resultado_em) as de, max(resultado_em) as ate from a group by 1 order by 2 desc, 1 limit 6) u),
      'itens', (select coalesce(jsonb_agg(jsonb_build_object('compra_controle', compra_controle, 'item', item, 'descricao', left(descricao, 400), 'und', und, 'quantidade', quantidade, 'estimado', valor_estimado, 'homologado', valor_homologado, 'fornecedor', fornecedor_nome, 'fornecedor_ni', fornecedor_ni, 'vencedores', vencedores, 'orgao', orgao_nome, 'uf', uf, 'data', resultado_em) order by resultado_em desc nulls last), '[]') from (select * from a order by resultado_em desc nulls last, compra_controle, item limit p_limite) i)));
end $$;

create function app.mercado_cobertura() returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select case when not app.tem_inteligencia() then null when app.tenant_is_demo() then jsonb_build_object('demo', true, 'dias', 0, 'por_mes', '{}'::jsonb) else (select jsonb_build_object('demo', false, 'dias', count(*), 'de', min(dia), 'ate', max(dia), 'atualizado', max(completo_em), 'contratos', coalesce(sum(recebidos), 0), 'invalidos', coalesce(sum(invalidos), 0),
    'por_mes', (select coalesce(jsonb_object_agg(m, n), '{}') from (select to_char(dia, 'YYYY-MM') as m, count(*) as n from contract_days where stream = 'publicacao' and completo_em is not null group by 1) x)) from contract_days where stream = 'publicacao' and completo_em is not null) end $$;

revoke all on function app.tem_inteligencia(), app.consulta_termo(text,int), app.consulta_termos(text[],text[],int), app.lista(jsonb), app.mercado_onde(jsonb), app.mercado(jsonb), app.mercado_contratos(jsonb,text,int,int), app.precos(text[],text,int), app.mercado_cobertura() from public;
grant execute on function app.mercado(jsonb), app.mercado_contratos(jsonb,text,int,int), app.precos(text[],text,int), app.mercado_cobertura() to licita_app;
grant execute on function app.consulta_termos(text[],text[],int), app.consulta_termo(text,int) to licita_worker;
