-- Etapa 12 (redesenho UX, 28/11/2026): criar atividade no Pipedrive pela ficha do cliente.
-- Mesmo padrão já usado para notas manuais (D51, dcs_notas_cliente): a atividade nasce represada
-- como job 'pipedrive_atividade_manual' em status 'aguardando_autorizacao' — só sai para o
-- Pipedrive no próximo "Atualizar carteira" (dcs_solicitar_sync), e só se o workflow n8n que
-- processa esse tipo de job existir e estiver ativo (ainda não existe — ver pendência registrada
-- em docs/GESTOR_MVP_STATUS.md). Nenhuma escrita acontece no Pipedrive só por esta migration.

create table if not exists public.dcs_atividades_manuais (
  id uuid primary key default gen_random_uuid(),
  cliente_key text not null references public.dcs_clientes(key),
  autor_id uuid not null references auth.users(id),
  tipo text not null,
  assunto text not null,
  descricao text,
  data date not null,
  hora time,
  job_id uuid references public.dcs_jobs(id),
  criado_em timestamptz not null default now()
);

alter table public.dcs_atividades_manuais enable row level security;

create policy dcs_atividades_manuais_ler on public.dcs_atividades_manuais
  for select to authenticated
  using (
    exists (
      select 1 from public.dcs_clientes c
      where c.key = dcs_atividades_manuais.cliente_key
        and public.dcs_pode_ver(c.owner_id, c.key)
    )
  );

create or replace function public.dcs_atividades_manuais_listar(p_cliente_key text)
returns table(
  id uuid,
  tipo text,
  assunto text,
  descricao text,
  data date,
  hora time,
  autor_id uuid,
  autor_nome text,
  criado_em timestamptz,
  status text,
  erro text
)
language sql
stable security definer
set search_path to 'public'
as $function$
  select n.id, n.tipo, n.assunto, n.descricao, n.data, n.hora, n.autor_id, p.nome, n.criado_em,
         coalesce(j.status, 'aguardando_autorizacao'), j.erro
  from public.dcs_atividades_manuais n
  join public.dcs_clientes c on c.key = n.cliente_key
  left join public.dcs_jobs j on j.id = n.job_id
  left join public.profiles p on p.id = n.autor_id
  where n.cliente_key = p_cliente_key and public.dcs_pode_ver(c.owner_id, c.key)
  order by n.data desc, n.criado_em desc
$function$;

create or replace function public.dcs_criar_atividade_cliente(
  p_cliente_key text,
  p_tipo text,
  p_assunto text,
  p_descricao text,
  p_data date,
  p_hora time
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c public.dcs_clientes;
  v_ativ uuid;
  v_job uuid;
  base_url text;
  assunto_limpo text;
begin
  select * into c from public.dcs_clientes where key = p_cliente_key;
  if c.key is null or not public.dcs_pode_ver(c.owner_id, c.key) then
    raise exception 'Cliente não encontrado ou sem permissão' using errcode = '42501';
  end if;

  assunto_limpo := btrim(coalesce(p_assunto, ''));
  if assunto_limpo = '' then
    raise exception 'Assunto obrigatório';
  end if;
  if p_tipo is null or btrim(p_tipo) = '' then
    raise exception 'Tipo obrigatório';
  end if;
  if p_data is null then
    raise exception 'Data obrigatória';
  end if;

  base_url := coalesce((select valor->>'base' from public.dcs_config where chave = 'app_url'), 'https://csdinamize.lovable.app');

  insert into public.dcs_atividades_manuais (cliente_key, autor_id, tipo, assunto, descricao, data, hora)
  values (p_cliente_key, auth.uid(), p_tipo, assunto_limpo, nullif(btrim(coalesce(p_descricao, '')), ''), p_data, p_hora)
  returning id into v_ativ;

  -- Nasce sempre 'aguardando_autorizacao': só sai na próxima liberação em lote pelo "Atualizar
  -- carteira" (dcs_solicitar_sync) — e só se houver workflow n8n ativo processando este tipo de job.
  insert into public.dcs_jobs (tipo, chave, payload, status, criado_por)
  values (
    'pipedrive_atividade_manual',
    'DZCS-ATIV-' || v_ativ,
    jsonb_build_object(
      'atividade_id', v_ativ,
      'deal_id', c.deal_id,
      'org_id', c.org_id,
      'person_id', c.person_id,
      'user_id', public.dcs_pipedrive_do_usuario(auth.uid()),
      'cliente', c.nome,
      'tipo', p_tipo,
      'assunto', assunto_limpo,
      'descricao', nullif(btrim(coalesce(p_descricao, '')), ''),
      'data', p_data,
      'hora', p_hora,
      'marca', 'DZCS-ATIV-' || v_ativ,
      'link', base_url || '/dcs/cliente/' || p_cliente_key
    ),
    'aguardando_autorizacao',
    auth.uid()
  )
  returning id into v_job;

  update public.dcs_atividades_manuais set job_id = v_job where id = v_ativ;

  perform public.dcs_auditar('atividade_manual', v_ativ::text, 'criar', jsonb_build_object('cliente_key', p_cliente_key));

  return v_ativ;
end
$function$;

grant execute on function public.dcs_atividades_manuais_listar(text) to authenticated;
grant execute on function public.dcs_criar_atividade_cliente(text, text, text, text, date, time) to authenticated;
