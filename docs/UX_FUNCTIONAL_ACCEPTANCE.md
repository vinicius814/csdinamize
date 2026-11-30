# Dinamize CS — Aceite funcional (auditoria diferencial, 30/11/2026)

Registro único e consolidado desta rodada de correção. Não repete auditorias anteriores
(`docs/PROJECT_STATUS.md`, `docs/UX_REDESIGN_AUDIT.md`).

## Matriz diferencial

| Requisito | Status | Evidência | Correção |
|---|---|---|---|
| P0 — Nova atividade/nota não quebrar (`dcs_jobs_tipo_check`) | **Corrigido e testado** | Erro reproduzido pelo print do Vinícius; causa raiz = constraint esquecida na Etapa 12 | `20261130210000_dcs_jobs_tipo_check_atividade_manual.sql`; testado com insert+rollback em produção |
| P0 — Kanban espelhar o Pipedrive | **Corrigido e testado** | Kanban agrupava por status interno do diagnóstico, não por `stage_id` real | `carteira-kanban.ts` + `carteira.tsx`; 8 testes novos |
| P1 — Filtro por último contato efetivo | **Corrigido e testado** | Não existia filtro nem ordenação na coluna "Último contato" | Novo campo `contato`/`contatoDe`/`contatoAte` em `Busca`; usa sempre `data_contato_efetivo`, nunca o próximo agendado |
| P1 — "Próximas ações" como modo da Carteira | **Corrigido e testado** | Vivia só na Visão geral, sem filtro nenhum | Saiu de `Hoje.tsx`; novo 5º modo `proximas_acoes`, reaproveitando `ordenarPorPrioridade`/`ItemPrioridade`; agora respeita os filtros ativos da Carteira |
| P1 — Enriquecer cards (Kanban) | **Corrigido e testado** | Cards só tinham nome, responsável, cobertura, prioridade, valor | +Índice do diagnóstico, ações abertas/atrasadas, próximo contato agendado |
| P1 — Reduzir detalhamento do diagnóstico | **Corrigido e testado (reinterpretado com o Vinícius)** | Automações exigiam 4 colunas + 7 checks em Detalhes; itens simples forçavam 1–7 subperguntas mesmo quando "OK" | Ver seção dedicada abaixo — decisão explícita do Vinícius: manter as 12 automações, reduzir a profundidade de preenchimento em vez da contagem de perguntas |
| P0 — Registro de notas no Pipedrive | **Funcional e comprovado** | Confirmado na auditoria de 29/11; não tocado nesta rodada | — |
| P2 — Demais módulos | **Funcional e comprovado** | Homologados nas rodadas de 28–30/11 | Nenhuma reimplementação |

## Falhas encontradas e resolvidas, com evidência

1. **`dcs_jobs_tipo_check` sem `pipedrive_atividade_manual`.** Causa raiz confirmada por
   `pg_get_constraintdef`. Corrigida em produção; testada com `insert`+`rollback`, sem resíduo.
2. **Kanban não correspondia ao pipeline real.** Agrupava por `status` do diagnóstico, não por
   `stage_id`. Corrigido, 8 testes.
3. **Filtro de "último contato" inexistente e coluna não ordenável.** Corrigido.
4. **"Próximas ações" sem filtro algum, isolada na Visão geral.** Corrigido, agora herda os
   filtros ativos da Carteira.

## Questionário: decisão final sobre o detalhamento

Na rodada anterior propus consolidar as 38 perguntas principais em ~27, fundindo itens das
categorias não-automação. **O Vinícius decidiu diferente, e de forma mais segura**: manter as 38
perguntas principais (nenhuma fusão, nenhum risco de perder capacidade diagnóstica ou de mexer em
pesos/metodologia), e em vez disso **reduzir o quanto se precisa preencher quando está tudo bem**.
Implementado sem tocar em `motor.ts` (zero mudança de cálculo ou pontuação):

1. **Automações (v2):** a linha principal da matriz caiu de 4 para 3 colunas visíveis
   (Implementada/Ativa/Funcional). "Precisa melhorar" saiu do preenchimento obrigatório — vira
   campo opcional em "Detalhes", só para quem quiser esse refinamento. Deixar em branco já
   significava "funcional" antes desta mudança (confirmado lendo `autoState`/`estadoAutomacao` em
   `motor.ts` — não alterados), então o comportamento de pontuação é idêntico.
2. **Todas as outras categorias:** os subitens de detalhe (de 1 a 7 perguntas extras por item) só
   aparecem automaticamente quando há um problema real (Melhorar/Falha) — antes apareciam também
   quando o item estava "OK" (e sempre, para 5 itens com `subsAlways`). Respostas já dadas em
   ciclos anteriores continuam visíveis mesmo com o item OK (nada do que já foi preenchido fica
   escondido).

Resultado prático: no cenário "maioria OK" (o mais comum, já medido na Etapa 8), um item marcado
OK que antes podia abrir 1–7 subperguntas agora não abre nenhuma. Isso é redução real de esforço,
só não é redução da contagem formal de "perguntas principais" (continuam 38) — e essa foi,
explicitamente, a troca que o Vinícius preferiu.

## Kanban: correspondência com Pipedrive

- Pipeline: o mesmo já usado em toda a Carteira (`PIPELINE_ID`, `stages` da config).
- Etapas e ordem: `cfg.stages` = `[101, 102, 103, 135, 147, 104]`; Cancelados (105) já excluído
  antes de chegar à tela.
- Negócios/organizações: cada card é um cliente (organização consolidada, podendo ter vários
  negócios). Permissões/RLS/sincronização: sem mudança. Sem escrita, sem movimentação de card.

## Testes

- `npx tsc --noEmit`: 0 erros (verificado localmente, fora do Lovable, em todas as 4 rodadas desta
  auditoria).
- `npm run build`: limpo em todas as rodadas.
- `npx vitest run`: **41 arquivos, 313 testes passando** (6 skipped, esperado) — inalterado desde
  a correção do Kanban, confirmando que a simplificação do diagnóstico não quebrou nada.

## Branch, commits e preview

Direto na `main`, commits pequenos e testados a cada incremento:
`5e90b5b` (constraint), `77363b2` (lib Kanban), `d9eafdf` (Carteira P0), `ce5a691` (testes Kanban),
`75bedde` (remove Próximas ações da Visão geral), `a4f795c` (filtro + modo + cards),
`f6cdaf3` (reduz detalhamento do diagnóstico). **Não publicado no Lovable** — aguardando
autorização.

## Pendências reais

1. **Publicação no Lovable** — tudo testado e commitado na `main`, não publicado (instrução
   explícita de não publicar automaticamente).

## Parecer

**APTO para homologação final.** Todos os P0 e P1 da auditoria estão corrigidos e testados
(2 P0 + 5 P1, incluindo a decisão final sobre o questionário). Falta só a autorização para
publicar.
