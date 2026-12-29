-- E-mails devolvidos e denúncias de spam, avisados pelo provedor.
alter table users add column email_devolvido_em timestamptz;

-- Devolução definitiva desfaz a confirmação: os alertas param até a pessoa provar de novo que recebe. Denúncia de spam vale como cancelamento.
-- Aviso anterior à última confirmação é ignorado: o provedor pode reenviar avisos antigos.
create function app.email_devolvido(p_email text, p_tipo text, p_em timestamptz, p_mensagem text) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare u users; begin
  select * into u from users where lower(email) = lower(p_email) for update;
  if u.id is null then return false; end if;
  if p_tipo = 'denuncia' then
    with x as (update notification_preferences n set dados = n.dados || '{"email":false}', atualizado_em = now()
      where n.user_id = u.id and n.atualizado_em <= p_em and coalesce((n.dados->>'email')::boolean, true) returning n.tenant_id)
    insert into consents (tenant_id, user_id, canal, acao, origem) select tenant_id, u.id, 'email', 'revogado', 'denúncia de spam' from x;
  elsif p_tipo = 'devolucao' then
    update deliveries set status = 'falha', erro = 'Devolvido pelo servidor de destino', atualizado_em = now()
      where user_id = u.id and canal = 'email' and provider_id = p_mensagem and status = 'enviada';
    if u.email_verificado_em > p_em then return true; end if;
    update users set email_verificado_em = null, email_devolvido_em = greatest(email_devolvido_em, p_em) where id = u.id;
  else raise exception 'tipo inválido: %', p_tipo;
  end if;
  return true;
end $$;
create function app.meu_email_devolvido() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select email_verificado_em is null and email_devolvido_em is not null from users where id = app.user_id()), false) $$;

revoke all on function app.email_devolvido(text,text,timestamptz,text), app.meu_email_devolvido() from public;
grant execute on function app.email_devolvido(text,text,timestamptz,text), app.meu_email_devolvido() to licita_app;
