-- Etapa 12 (redesenho, 29/11/2026): dcs_solicitar_sync('carteira') também precisa liberar jobs
-- 'pipedrive_atividade_manual' da fila de autorização — hoje só liberava diagnóstico e nota, então
-- mesmo clicando "Atualizar carteira" uma atividade registrada pela ficha nunca sairia de
-- 'aguardando_autorizacao'. Mesma função, mesma lógica, só adiciona o novo tipo à lista.
CREATE OR REPLACE FUNCTION public.dcs_solicitar_sync(p_tipo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v uuid; n int; BEGIN
  IF NOT public.dcs_pode('integracoes') THEN RAISE EXCEPTION 'permissão necessária (integracoes)' USING ERRCODE='42501'; END IF;
  IF p_tipo NOT IN ('carteira','cobertura','responsaveis') THEN RAISE EXCEPTION 'Tipo inválido'; END IF;
  IF p_tipo='carteira' THEN
    UPDATE public.dcs_jobs SET status='pendente', tentativas=0, proxima_tentativa=now(), erro=NULL, atualizado_em=now()
     WHERE tipo IN ('pipedrive_atividade_diagnostico','pipedrive_nota_manual','pipedrive_atividade_manual') AND status='aguardando_autorizacao';
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n>0 THEN PERFORM public.dcs_auditar('job','fila','liberar_por_sync',jsonb_build_object('n',n)); END IF;
  END IF;
  SELECT id INTO v FROM public.dcs_solicitacoes_sync WHERE tipo=p_tipo AND status IN ('pendente','em_execucao');
  IF v IS NOT NULL THEN RETURN v; END IF;
  INSERT INTO public.dcs_solicitacoes_sync(tipo,solicitado_por) VALUES (p_tipo,auth.uid()) RETURNING id INTO v;
  PERFORM public.dcs_auditar('sync', v::text, 'solicitar', jsonb_build_object('tipo',p_tipo));
  RETURN v;
END $function$;
