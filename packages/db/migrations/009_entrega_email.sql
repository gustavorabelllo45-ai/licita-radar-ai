-- Histórico de falhas de e-mail, bloqueio automático de endereços e registro de consentimento em toda mudança.
drop function app.email_devolvido(text, text, timestamptz, text);

-- Sem FK: convidado ainda não tem conta. O gatilho abaixo apaga tudo quando a pessoa é excluída.
create table email_events (
  id bigint generated always as identity primary key, evento text not null, email text not null,
  tipo text not null check (tipo in ('hard','soft','atraso','spam','erro','desbloqueio')), motivo text,
  ocorrido_em timestamptz not null, criado_em timestamptz not null default now(), unique (evento, email)
);
create index on email_events (email, ocorrido_em desc);
create index on email_events (criado_em desc);
create table email_blocks (email text primary key, motivo text not null check (motivo in ('hard','soft','spam')), desde timestamptz not null default now());
alter table email_events enable row level security;
alter table email_blocks enable row level security;

create function app.email_limpar() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    delete from email_events where email = lower(old.email); delete from email_blocks where email = lower(old.email); return old;
  end if;
  -- abrir o link prova que o endereço voltou a receber; denúncia de spam continua valendo
  if new.email_verificado_em is not null then delete from email_blocks where email = lower(new.email) and motivo <> 'spam'; end if;
  return new;
end $$;
create trigger email_excluido after delete on users for each row execute function app.email_limpar();
create trigger email_confirmado after insert or update of email_verificado_em on users for each row execute function app.email_limpar();

-- hard: endereço não existe ou foi recusado de vez. Bloqueia na hora.
-- soft: caixa cheia, servidor fora. Bloqueia ao falhar em 5 dias diferentes dentro de 14: uma resposta automática de férias não basta.
-- spam: vale como descadastro. atraso e erro: só histórico.
-- Bloquear também desfaz a confirmação do e-mail; é isso que para os alertas até a pessoa confirmar de novo.
create function app.email_evento(p_evento text, p_email text, p_tipo text, p_motivo text, p_em timestamptz, p_mensagem text) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare u users; e text := lower(trim(p_email)); quando timestamptz := least(p_em, now()); bloquear text; begin
  if p_tipo = 'desbloqueio' then raise exception 'tipo inválido'; end if;
  perform pg_advisory_xact_lock(hashtext(e));
  insert into email_events (evento, email, tipo, motivo, ocorrido_em) values (left(p_evento, 200), e, p_tipo, left(p_motivo, 300), quando) on conflict do nothing;
  if not found then return 'repetido'; end if;
  select * into u from users where lower(users.email) = e for update;
  if p_tipo in ('hard','soft') then
    update deliveries set status = 'falha', erro = 'Devolvido pelo servidor de destino', atualizado_em = now() where user_id = u.id and canal = 'email' and provider_id = p_mensagem and status = 'enviada';
  end if;
  if p_tipo = 'spam' then
    insert into email_blocks (email, motivo) values (e, 'spam') on conflict do nothing;
    with x as (update notification_preferences n set dados = n.dados || '{"email":false}', atualizado_em = now()
      where n.user_id = u.id and n.atualizado_em <= quando and coalesce((n.dados->>'email')::boolean, true) returning n.tenant_id)
    insert into consents (tenant_id, user_id, canal, acao, origem) select tenant_id, u.id, 'email', 'revogado', 'denúncia de spam' from x;
    return 'bloqueado';
  end if;
  -- aviso anterior à última confirmação fica só no histórico: o provedor pode reenviar avisos antigos
  if p_tipo = 'hard' and (u.email_verificado_em is null or u.email_verificado_em <= quando) then bloquear := 'hard';
  elsif p_tipo = 'soft' and (select count(distinct (ocorrido_em at time zone 'America/Sao_Paulo')::date) from email_events where email = e and tipo = 'soft'
    and ocorrido_em > now() - interval '14 days' and ocorrido_em >= coalesce(u.email_verificado_em, '-infinity')) >= 5 then bloquear := 'soft'; end if;
  if bloquear is null then return 'registrado'; end if;
  insert into email_blocks (email, motivo) values (e, bloquear) on conflict (email) do update set motivo = excluded.motivo, desde = now() where email_blocks.motivo <> 'hard';
  update users set email_verificado_em = null, email_devolvido_em = quando where id = u.id;
  return 'bloqueado';
end $$;
-- O worker só registra o que viu ao enviar; não informa spam nem escolhe a data.
create function app.email_falha_envio(p_email text, p_inexistente boolean, p_motivo text) returns text language sql security definer set search_path = public, pg_temp as $$
  select app.email_evento('smtp:' || gen_random_uuid(), p_email, case when p_inexistente then 'hard' else 'erro' end, p_motivo, now(), null) $$;
-- Denúncia de spam impede convite, mas não a senha que a própria pessoa pediu.
create function app.email_bloqueado(p_email text, p_pedido_pela_pessoa boolean) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from email_blocks where email = lower(p_email) and (motivo <> 'spam' or not p_pedido_pela_pessoa)) $$;

create function app.minhas_falhas_email() returns table (tipo text, motivo text, ocorrido_em timestamptz) language sql stable security definer set search_path = public, pg_temp as $$
  select e.tipo, e.motivo, e.ocorrido_em from email_events e join users u on lower(u.email) = e.email where u.id = app.user_id() and e.tipo <> 'desbloqueio' order by e.ocorrido_em desc limit 10 $$;

-- Ligar ou desligar o e-mail na tela também fica registrado. Religar vale mais que uma denúncia anterior.
create function app.preferencias_salvar(p_dados jsonb) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare antes boolean; depois boolean := coalesce((p_dados->>'email')::boolean, true); begin
  select coalesce((dados->>'email')::boolean, true) into antes from notification_preferences where tenant_id = app.tenant_id() and user_id = app.user_id() for update;
  if antes is null then return; end if;
  update notification_preferences set dados = p_dados, atualizado_em = now() where tenant_id = app.tenant_id() and user_id = app.user_id();
  if antes = depois then return; end if;
  insert into consents (tenant_id, user_id, canal, acao, origem) values (app.tenant_id(), app.user_id(), 'email', case when depois then 'concedido' else 'revogado' end, 'tela');
  if depois then delete from email_blocks where motivo = 'spam' and email = (select lower(email) from users where id = app.user_id()); end if;
end $$;
revoke update on notification_preferences from licita_app;

create function app.admin_email() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform app.admin_exigir();
  return jsonb_build_object(
    'totais', (select coalesce(jsonb_object_agg(tipo, n), '{}') from (select tipo, count(*) n from email_events where ocorrido_em > now() - interval '30 days' group by tipo) x),
    'descadastros', (select count(*) from consents where canal = 'email' and acao = 'revogado' and criado_em > now() - interval '30 days'),
    'enviados', (select count(*) from deliveries where canal = 'email' and enviado_em > now() - interval '30 days'),
    'total_bloqueados', (select count(*) from email_blocks),
    'bloqueados', (select coalesce(jsonb_agg(to_jsonb(x) order by x.desde desc), '[]') from (select * from email_blocks order by desde desc limit 50) x),
    'recentes', (select coalesce(jsonb_agg(to_jsonb(x) order by x.ocorrido_em desc), '[]') from (select id, email, tipo, motivo, ocorrido_em from email_events order by ocorrido_em desc limit 50) x));
end $$;
create function app.admin_email_desbloquear(p_email text) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform app.admin_exigir();
  -- denúncia de spam só a própria pessoa desfaz
  delete from email_blocks where email = lower(p_email) and motivo <> 'spam';
  if not found then return false; end if;
  insert into email_events (evento, email, tipo, motivo, ocorrido_em) values ('admin:' || gen_random_uuid(), lower(p_email), 'desbloqueio', 'por ' || app.user_id(), now());
  return true;
end $$;

create or replace function app.limpar_vencidos() returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer := 0; x integer; begin
  delete from sessions where expira_em < now(); get diagnostics x = row_count; n := n + x;
  delete from auth_tokens where expira_em < now(); get diagnostics x = row_count; n := n + x;
  delete from invites where expira_em < now() - interval '30 days'; get diagnostics x = row_count; n := n + x;
  delete from email_events where criado_em < now() - interval '180 days'; get diagnostics x = row_count; n := n + x;
  -- quem não tem conta não fica guardado para sempre
  delete from email_blocks b where desde < now() - interval '1 year' and not exists (select 1 from users u where lower(u.email) = b.email); get diagnostics x = row_count; n := n + x;
  return n;
end $$;

-- igual à 007, com as falhas de e-mail
create or replace function app.exportar_pessoa() returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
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
    'falhas_de_email', (select coalesce(jsonb_agg(jsonb_build_object('tipo', e.tipo, 'motivo', e.motivo, 'ocorrido_em', e.ocorrido_em) order by e.ocorrido_em), '[]') from email_events e join users u on lower(u.email) = e.email, eu where u.id = eu.id and e.tipo <> 'desbloqueio'),
    'bloqueio_de_email', (select to_jsonb(b) from email_blocks b join users u on lower(u.email) = b.email, eu where u.id = eu.id),
    'comentarios', (select coalesce(jsonb_agg(jsonb_build_object('texto', c.texto, 'criado_em', c.criado_em) order by c.criado_em), '[]') from crm_comments c, eu where c.user_id = eu.id),
    'registro_de_acoes', (select coalesce(jsonb_agg(jsonb_build_object('acao', a.acao, 'detalhes', a.detalhes, 'criado_em', a.criado_em) order by a.criado_em), '[]') from audit_logs a, eu where a.user_id = eu.id)
  ) $$;

revoke all on function app.email_limpar(), app.email_evento(text,text,text,text,timestamptz,text), app.email_falha_envio(text,boolean,text), app.email_bloqueado(text,boolean), app.minhas_falhas_email(),
  app.preferencias_salvar(jsonb), app.admin_email(), app.admin_email_desbloquear(text) from public;
grant execute on function app.email_evento(text,text,text,text,timestamptz,text), app.minhas_falhas_email(), app.preferencias_salvar(jsonb), app.admin_email(), app.admin_email_desbloquear(text) to licita_app;
grant execute on function app.email_falha_envio(text,boolean,text), app.email_bloqueado(text,boolean) to licita_worker;
