-- LGPD: exportação, exclusão e descarte de credenciais vencidas.

-- Só identificadores aleatórios, sem dado pessoal: serve para reaplicar exclusões depois de restaurar um backup.
create table exclusions (tipo text not null check (tipo in ('empresa','pessoa')), alvo uuid not null, criado_em timestamptz not null default now(), primary key (tipo, alvo));
alter table exclusions enable row level security;

-- Dados da própria pessoa, em todas as empresas. Hashes e códigos ficam de fora.
create function app.exportar_pessoa() returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with eu as (select app.user_id() as id)
  select jsonb_build_object(
    'cadastro', (select to_jsonb(u) - 'senha_hash' - 'admin_plataforma' from users u, eu where u.id = eu.id),
    'empresas', (select coalesce(jsonb_agg(jsonb_build_object('empresa', t.nome, 'funcao', m.papel, 'ultimo_acesso', m.ultimo_acesso, 'desde', m.criado_em)), '[]') from memberships m join tenants t on t.id = m.tenant_id, eu where m.user_id = eu.id),
    'dias_de_acesso', (select coalesce(jsonb_agg(distinct d.dia), '[]') from daily_access d, eu where d.user_id = eu.id),
    'sessoes', (select coalesce(jsonb_agg(jsonb_build_object('criada_em', s.criado_em, 'expira_em', s.expira_em)), '[]') from sessions s, eu where s.user_id = eu.id),
    'consentimentos', (select coalesce(jsonb_agg(to_jsonb(c) order by c.criado_em), '[]') from consents c, eu where c.user_id = eu.id),
    'preferencias_de_alerta', (select coalesce(jsonb_agg(to_jsonb(p) - 'token_cancelamento'), '[]') from notification_preferences p, eu where p.user_id = eu.id),
    'whatsapp', (select coalesce(jsonb_agg(to_jsonb(w) - 'codigo_hash' - 'codigo_expira' - 'tentativas'), '[]') from user_whatsapp w, eu where w.user_id = eu.id),
    'alertas', (select coalesce(jsonb_agg(to_jsonb(n) order by n.criado_em), '[]') from notifications n, eu where n.user_id = eu.id),
    'envios', (select coalesce(jsonb_agg(to_jsonb(d) order by d.criado_em), '[]') from deliveries d, eu where d.user_id = eu.id),
    'comentarios', (select coalesce(jsonb_agg(jsonb_build_object('texto', c.texto, 'criado_em', c.criado_em) order by c.criado_em), '[]') from crm_comments c, eu where c.user_id = eu.id),
    'registro_de_acoes', (select coalesce(jsonb_agg(jsonb_build_object('acao', a.acao, 'detalhes', a.detalhes, 'criado_em', a.criado_em) order by a.criado_em), '[]') from audit_logs a, eu where a.user_id = eu.id)
  ) $$;

-- Dados da empresa: só o dono. null = sem permissão.
create function app.exportar_empresa() returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with t as (select app.tenant_id() as id where app.papel() = 'owner')
  select jsonb_build_object(
    'empresa', (select to_jsonb(x) from tenants x where x.id = t.id),
    'assinatura', (select to_jsonb(x) - 'provedor_cliente' - 'provedor_assinatura' from subscriptions x where x.tenant_id = t.id),
    'perfil', (select to_jsonb(x) from company_profiles x where x.tenant_id = t.id),
    'equipe', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome, 'email', u.email, 'funcao', m.papel)), '[]') from memberships m join users u on u.id = m.user_id where m.tenant_id = t.id),
    'convites', (select coalesce(jsonb_agg(to_jsonb(x) - 'token_hash'), '[]') from invites x where x.tenant_id = t.id),
    'pedidos_de_plano', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from plan_requests x where x.tenant_id = t.id),
    'analises_pedidas', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from analysis_requests x where x.tenant_id = t.id),
    'crm', (select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object(
        'licitacao', jsonb_build_object('controle_pncp', o.numero_controle_pncp, 'objeto', o.objeto),
        'comentarios', (select coalesce(jsonb_agg(to_jsonb(x) order by x.criado_em), '[]') from crm_comments x where x.tenant_id = t.id and x.card_id = c.id),
        'tarefas', (select coalesce(jsonb_agg(to_jsonb(x) order by x.criado_em), '[]') from crm_tasks x where x.tenant_id = t.id and x.card_id = c.id),
        'historico', (select coalesce(jsonb_agg(to_jsonb(x) order by x.criado_em), '[]') from crm_activities x where x.tenant_id = t.id and x.card_id = c.id))), '[]')
      from crm_cards c join opportunities o on o.id = c.opportunity_id where c.tenant_id = t.id),
    'auditoria', (select coalesce(jsonb_agg(to_jsonb(x) order by x.criado_em), '[]') from audit_logs x where x.tenant_id = t.id)
  ) from t $$;

-- Apaga a empresa e quem só pertencia a ela. Uso interno.
create function app.apagar_empresa(p_tenant uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare pessoas uuid[]; begin
  select array_agg(user_id) into pessoas from memberships where tenant_id = p_tenant;
  delete from tenants where id = p_tenant;
  insert into exclusions (tipo, alvo) values ('empresa', p_tenant) on conflict do nothing;
  with x as (delete from users u where u.id = any(pessoas) and not u.admin_plataforma and not exists (select 1 from memberships m where m.user_id = u.id) returning id)
  insert into exclusions (tipo, alvo) select 'pessoa', id from x on conflict do nothing;
end $$;

create function app.excluir_empresa() returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare t uuid := app.tenant_id(); demo boolean; begin
  select is_demo into demo from tenants where id = t for update;
  if app.papel() is distinct from 'owner' then return 'sem_permissao'; end if;
  if demo then return 'demonstracao'; end if;
  perform app.apagar_empresa(t);
  return 'ok';
end $$;

-- A empresa em que a pessoa está sozinha vai junto. Se há equipe e ela é o único dono, precisa passar a função antes.
create function app.excluir_pessoa() returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare eu uuid := app.user_id(); r record; endereco text; begin
  perform 1 from tenants x where x.id in (select tenant_id from memberships where user_id = eu) order by x.id for update;
  select email into endereco from users where id = eu and not admin_plataforma;
  if endereco is null then return 'sem_permissao'; end if;
  if exists (select 1 from memberships m join tenants t on t.id = m.tenant_id where m.user_id = eu and t.is_demo) then return 'demonstracao'; end if;
  if exists (select 1 from memberships m where m.user_id = eu and m.papel = 'owner'
      and not exists (select 1 from memberships o where o.tenant_id = m.tenant_id and o.papel = 'owner' and o.user_id <> eu)
      and exists (select 1 from memberships o where o.tenant_id = m.tenant_id and o.user_id <> eu)) then return 'ultimo_dono'; end if;
  for r in select m.tenant_id from memberships m where m.user_id = eu and not exists (select 1 from memberships o where o.tenant_id = m.tenant_id and o.user_id <> eu) loop
    perform app.apagar_empresa(r.tenant_id);
  end loop;
  delete from invites where lower(email) = lower(endereco);
  delete from users where id = eu;
  insert into exclusions (tipo, alvo) values ('pessoa', eu) on conflict do nothing;
  return 'ok';
end $$;

create function app.limpar_vencidos() returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer := 0; x integer; begin
  delete from sessions where expira_em < now(); get diagnostics x = row_count; n := n + x;
  delete from auth_tokens where expira_em < now(); get diagnostics x = row_count; n := n + x;
  delete from invites where expira_em < now() - interval '30 days'; get diagnostics x = row_count; n := n + x;
  return n;
end $$;

revoke all on function app.exportar_pessoa(), app.exportar_empresa(), app.apagar_empresa(uuid), app.excluir_empresa(), app.excluir_pessoa(), app.limpar_vencidos() from public;
grant execute on function app.exportar_pessoa(), app.exportar_empresa(), app.excluir_empresa(), app.excluir_pessoa() to licita_app;
grant execute on function app.limpar_vencidos() to licita_worker;
