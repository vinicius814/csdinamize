# Dinamize CS — Aceite funcional (auditoria diferencial, 30/11/2026)

Registro único e consolidado desta rodada de correção. Não repete auditorias anteriores
(`docs/PROJECT_STATUS.md`, `docs/UX_REDESIGN_AUDIT.md`).

## Matriz diferencial

| Requisito | Status | Evidência | Correção |
|---|---|---|---|
| P0 — Nova atividade/nota não quebrar (`dcs_jobs_tipo_check`) | **Corrigido e testado** | Erro reproduzido pelo print do Vinícius; causa raiz = constraint esquecida na Etapa 12 | `20261130210000_dcs_jobs_tipo_check_atividade_manual.sql`; testado com insert+rollback em produção |
| P0 — Kanban espelhar o Pipedrive | **Corrigido e testado** | Kanban agrupava por status interno do diagnóstico, não por `stage_id` real — confirmado no código (`agruparPorStatus`) antes da correção | `carteira-kanban.ts` (nova `agruparPorEtapaPipeline`/`colunasKanbanPipeline`) + `carteira.tsx`; 8 testes novos, todos passando |
| P1 — Questionário ≤19 perguntas principais | **Não executado nesta rodada** | Hoje: 38 perguntas principais (`MAIN_DEF` em `artefato-v1.ts`), confirmado por contagem direta | Ver "Pendência real" abaixo — exige redesenho de metodologia (versionado, com histórico preservado), fora do escopo seguro desta rodada |
| P1 — Filtro por último contato efetivo | **Não executado** | — | Ver pendência |
| P1 — "Próximas ações" como modo da Carteira | **Não executado** | Hoje vive na Visão geral (`MinhaOperacaoHoje`) | Ver pendência |
| P1 — Enriquecer cards | **Não executado** | — | Ver pendência |
| P0 — Registro de notas no Pipedrive | **Funcional e comprovado** | Confirmado na auditoria de 29/11 (9/9 diagnósticos, 2/2 ações, 100% confirmados no Pipedrive); não tocado nesta rodada | — |
| P2 — Demais módulos (Visão geral, Onboarding, Atividades, Cliente 360, Histórico/Relacionamento, Radar, Oportunidades, logo, menu, permissões, responsividade) | **Funcional e comprovado** | Homologados nas rodadas de 28–30/11 (ver `docs/PROJECT_STATUS.md`, topo) | Nenhuma reimplementação — não há achado novo nesta auditoria diferencial |

## Falhas encontradas e resolvidas, com evidência

1. **`dcs_jobs_tipo_check` sem `pipedrive_atividade_manual`.** Reproduzido pelo print anexado pelo
   Vinícius ao testar "Nova atividade". Causa raiz confirmada por `pg_get_constraintdef`: a
   constraint listava só 4 tipos, faltando o criado na Etapa 12. Corrigida em produção (DDL
   aditivo); testada com `insert ... returning` dentro de uma transação revertida — sem resíduo.
   Registro de notas (mecanismo adjacente, já confirmado funcionando) não foi alterado.
2. **Kanban da Carteira não correspondia ao pipeline real.** Confirmado lendo o código: a função
   de agrupamento usava `status` do diagnóstico (estado interno do Dinamize CS), não `stage_id`
   (etapa real do negócio no Pipedrive). Corrigido: nova função agrupa por `stage_id`, nas colunas
   e ordem reais do funil (`cfg.stages`), com o rótulo oficial de cada etapa (`A.STAGES` — mesma
   fonte já usada pela coluna "Etapa" da Lista). O status do diagnóstico continua visível no card
   como selo. 8 testes cobrindo: ordem/rótulos reais, dois clientes em etapas diferentes não caem
   mais na mesma coluna, nenhuma linha perdida/duplicada.

## Kanban: correspondência com Pipedrive

- Pipeline: o mesmo já usado em toda a Carteira (`PIPELINE_ID` do artefato, `stages` da config).
- Etapas e ordem: `cfg.stages` = `[101, 102, 103, 135, 147, 104]` (Cobertura pendente → Implementação
  → Ongoing Automation → Ongoing Mail → Contas gerenciadas → Sem uso); Cancelados (105) já é excluído
  da carteira ativa em `consolidarCarteira`, antes de chegar à tela — não aparece como coluna fictícia.
- Negócios/organizações: cada card é um cliente (= organização consolidada, podendo ter vários
  negócios — já tratado por `consolidarCarteira`), na coluna da etapa do seu negócio principal.
- Responsáveis: já exibidos no card (`l.c.owner_nome`), sem mudança.
- Permissões e sincronização: nenhuma mudança — mesma `useCarteira`, mesma RLS, mesmo dado que a
  Lista já usa; não há escrita, não há movimentação de card entre colunas nesta rodada (fora de
  escopo, como instruído).

## Diagnóstico: quantidade de perguntas

- **Hoje: 38 perguntas principais** (`MAIN_DEF`, confirmado por contagem direta no artefato).
- **Meta pedida: ≤19.** Não executada nesta rodada — ver pendência abaixo, com o motivo.

## Testes

- `npx tsc --noEmit`: 0 erros (verificado localmente, fora do Lovable).
- `npm run build`: limpo, "built in ~2.7s".
- `npx vitest run`: **41 arquivos, 310 testes passando** (6 skipped, já esperado), incluindo os 8
  testes novos do Kanban.
- Banco: constraint testada com `insert`+`rollback` real em produção (sem resíduo).

## Branch, commits e preview

Trabalho feito direto na `main` (mesmo padrão já usado nesta sessão — commits pequenos e
incrementais, cada um testado antes do próximo). Commits desta rodada:
`5e90b5b` (constraint), `77363b2` (lib do Kanban), `d9eafdf` (tela da Carteira), `ce5a691` (testes).
**Não publicado no Lovable** — aguardando autorização, conforme instruído.

## Pendências reais (exigem autorização ou mais uma rodada dedicada)

1. **Redução do questionário para ≤19 perguntas** — não é um ajuste de interface, é uma mudança de
   metodologia: decidir quais das 38 perguntas se fundem sem perder sinal diagnóstico, re-derivar
   pesos por categoria, versionar o cálculo (`REGRAS_VERSAO`) preservando os diagnósticos antigos
   intactos, e só então medir o esforço antes/depois com cenários reais. Fazer isso às pressas
   arrisca corromper a metodologia que hoje está correta e testada. Recomendo uma sessão dedicada,
   só para isso, com sua revisão de quais perguntas fundir antes de eu mexer no motor.
2. **Filtro por último contato efetivo na Carteira** — não executado nesta rodada (priorizei os
   dois P0, que bloqueavam uso real). Plano: novo campo `contato` em `Busca`, opções de intervalo
   contra `l.cob?.data_contato_efetivo` (nunca `próximo contato agendado` — são conceitos
   diferentes, como o prompt corretamente observa), reaproveitando dados já carregados.
3. **"Próximas ações" como modo da Carteira** — não executado. Plano: mover o conteúdo de
   `MinhaOperacaoHoje` (Visão geral) para um 5º modo da Carteira, reaproveitando a mesma lógica,
   sem duplicar o Radar.
4. **Enriquecimento dos cards** (produto, pipeline+etapa, próxima atividade, atividades atrasadas)
   — não executado.

## Parecer

**NÃO APTO para homologação final** — os dois P0 estão corrigidos, testados e prontos; os quatro
P1 seguem pendentes, principalmente a redução do questionário (a de maior risco se malfeita).
**APTO para seguir em uso com os P0 resolvidos**: o erro que bloqueava o registro de atividades
está sanado, e o Kanban agora é confiável para uso operacional.
