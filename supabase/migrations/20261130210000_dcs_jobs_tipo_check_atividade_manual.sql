-- P0: dcs_jobs_tipo_check não incluía 'pipedrive_atividade_manual' (Etapa 12), causando
-- "violates check constraint dcs_jobs_tipo_check" ao registrar qualquer atividade manual pela
-- ficha do cliente. Causa raiz: a constraint foi esquecida na migration original do tipo de job.
-- Corrigida em produção; testada com insert+rollback (sem resíduo). Demais tipos preservados.
ALTER TABLE public.dcs_jobs DROP CONSTRAINT dcs_jobs_tipo_check;
ALTER TABLE public.dcs_jobs ADD CONSTRAINT dcs_jobs_tipo_check
  CHECK (tipo = ANY (ARRAY['pipedrive_atividade_diagnostico'::text,'pipedrive_atividade_acao'::text,'pipedrive_nota_manual'::text,'mensagem_ia'::text,'pipedrive_atividade_manual'::text]));
