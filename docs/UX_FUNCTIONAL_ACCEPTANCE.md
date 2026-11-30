# Dinamize CS — Aceite funcional (auditoria diferencial, 30/11/2026)

Registro único e consolidado desta rodada de correção. Não repete auditorias anteriores
(`docs/PROJECT_STATUS.md`, `docs/UX_REDESIGN_AUDIT.md`).

## Matriz diferencial

| Requisito | Status | Evidência | Correção |
|---|---|---|---|
| P0 — Nova atividade/nota não quebrar (`dcs_jobs_tipo_check`) | **Corrigido e testado** | Erro reproduzido pelo print do Vinícius; causa raiz = constraint esquecida na Etapa 12 | `20261130210000_dcs_jobs_tipo_check_atividade_manual.sql`; testado com insert+rollback em produção |
| P0 — Kanban espelhar o Pipedrive | **Corrigido e testado** | Kanban agrupava por status interno do diagnóstico, não por `stage_id` real | `carteira-kanban.ts` + `carteira.tsx`; 8 testes novos |
| P1 — Filtro por último contato efetivo | **Corrigido e testado** | Não existia filtro nem ordenação na coluna "Último contato" | Novo campo `contato`/`contatoDe`/`contatoAte` em `Busca`; usa sempre `data_contato_efetivo`, nunca o próximo agendado |
| P1 — "Próximas ações" como modo da Carteira | **Corrigido e testado** | Vivia só na Visão geral, sem filtro nenhum | Saiu de `Hoje.tsx`; novo 5º modo `proximas_acoes`, reaproveitando `ordenarPorPrioridade`/`ItemPrioridade`; agora respeita os filtros ativos da Carteira (antes não respeitava nenhum) |
| P1 — Enriquecer cards (Kanban) | **Corrigido e testado** | Cards só tinham nome, responsável, cobertura, prioridade, valor | +Índice do diagnóstico, ações abertas/atrasadas, próximo contato agendado — tudo com dado já carregado |
| P1 — Questionário ≤19 perguntas principais | **Não executado nesta rodada** | Hoje: 38 perguntas principais (`MAIN_DEF`), confirmado por contagem direta | Ver "Pendência real" — exige decisão de metodologia, não de interface |
| P0 — Registro de notas no Pipedrive | **Funcional e comprovado** | Confirmado na auditoria de 29/11 (9/9 diagnósticos, 2/2 ações, 100% confirmados); não tocado nesta rodada | — |
| P2 — Demais módulos (Visão geral, Onboarding, Atividades, Cliente 360, Histórico/Relacionamento, Radar, Oportunidades, logo, menu, permissões, responsividade) | **Funcional e comprovado** | Homologados nas rodadas de 28–30/11 (ver `docs/PROJECT_STATUS.md`) | Nenhuma reimplementação |

## Falhas encontradas e resolvidas, com evidência

1. **`dcs_jobs_tipo_check` sem `pipedrive_atividade_manual`.** Reproduzido pelo print do Vinícius.
   Causa raiz: `pg_get_constraintdef` mostrou a constraint listando só 4 tipos. Corrigida em
   produção (DDL aditivo); testada com `insert`+`rollback`, sem resíduo. Notas não alteradas.
2. **Kanban não correspondia ao pipeline real.** Agrupava por `status` do diagnóstico, não por
   `stage_id`. Corrigido: agrupa pela etapa real, na ordem real (`cfg.stages`), rótulo oficial
   (`A.STAGES`). Status do diagnóstico virou selo no card. 8 testes.
3. **Filtro de "último contato" inexistente e coluna não ordenável.** Corrigido: filtro com 8
   faixas + intervalo personalizado, coluna "Último contato" ganhou `ordem`.
4. **"Próximas ações" sem filtro algum, isolada na Visão geral.** Corrigido: virou modo da
   Carteira, herda automaticamente todos os filtros ativos (responsável, segmento, cobertura,
   contato etc.) por usar as mesmas `linhas` já filtradas da tela.

## Kanban: correspondência com Pipedrive

- Pipeline: o mesmo já usado em toda a Carteira (`PIPELINE_ID`, `stages` da config).
- Etapas e ordem: `cfg.stages` = `[101, 102, 103, 135, 147, 104]` (Cobertura pendente →
  Implementação → Ongoing Automation → Ongoing Mail → Contas gerenciadas → Sem uso); Cancelados
  (105) já excluído antes de chegar à tela — não aparece como coluna fictícia.
- Negócios/organizações: cada card é um cliente (organização consolidada, podendo ter vários
  negócios). Responsáveis já exibidos. Permissões/RLS/sincronização: sem mudança. Sem escrita,
  sem movimentação de card entre colunas (fora de escopo, como instruído).

## Diagnóstico: quantidade de perguntas

- **Hoje: 38 perguntas principais**, confirmado por contagem direta em `MAIN_DEF`.
- **Meta: ≤19.** Não executada — ver pendência e proposta abaixo.
- **Proposta de consolidação (para sua aprovação antes de eu mexer no motor):**
  - TEC (6→4): manter `dom`, `lt_func`, `ped`; fundir `form`+`integ` em "Captura e integridade da
    integração com o e-commerce"; manter `nav` (já é essencial e cobre prod+carrinho via subs).
  - AUT (12 — **não reduzir**): cada item é uma automação distinta e diagnosticável
    individualmente; fundir automações apagaria sinal real (não dá pra saber se "carrinho
    abandonado" especificamente falha se virar uma pergunta só). Recomendo manter as 12.
  - ENT (4→2): fundir `engaj`+`freq` em "Engajamento e frequência de comunicação"; manter
    `entreg` e `rest`.
  - CAP (4→2): fundir `estr`+`intbv` em "Estratégia de captação (fontes e integração com
    boas-vindas)"; manter `popup` (guarda-chuva dos subitens) e `segpop`→incorporado como sub.
  - MUL (4→2): fundir `waauto`+`coord` em "WhatsApp integrado às automações e à estratégia
    multicanal"; manter `wa` e `sms`.
  - SEG (4→3): fundir `shist`+`snav` em "Segmentação por comportamento e histórico"; manter `rfm`
    e `ciclo`.
  - RES (4→2): fundir `recauto`+`reccamp` em "Mensuração de receita por automação e campanha";
    manter `rec` e `part`.
  - **Total estimado: 4+12+2+2+2+3+2 = 27** — ainda acima de 19 porque a categoria Automações (a
    mais informativa do diagnóstico) foi mantida intacta de propósito. Chegar a 19 exigiria também
    reduzir Automações, o que considero a parte de maior risco para a qualidade do diagnóstico.
    **Preciso da sua decisão**: aprovar fundir automações também (quais?), ou aceitar ~27 como o
    número realista preservando a qualidade, ou redefinir a meta de 19 em conjunto.

## Testes

- `npx tsc --noEmit`: 0 erros (verificado localmente, fora do Lovable).
- `npm run build`: limpo.
- `npx vitest run`: **41 arquivos, 313 testes passando** (6 skipped, esperado).
- Banco: constraint testada com `insert`+`rollback` real em produção (sem resíduo).

## Branch, commits e preview

Direto na `main`, commits pequenos e testados a cada incremento. Desta rodada:
`5e90b5b` (constraint), `77363b2` (lib Kanban), `d9eafdf` (Carteira P0), `ce5a691` (testes Kanban),
`75bedde` (remove Próximas ações da Visão geral), `a4f795c` (filtro + modo + cards). **Não
publicado no Lovable** — aguardando autorização.

## Pendências reais (exigem sua decisão)

1. **Redução do questionário para ≤19** — ver proposta de consolidação acima; preciso da sua
   decisão sobre fundir ou não as Automações antes de tocar no motor de cálculo.
2. **Publicação no Lovable** — tudo testado e commitado na `main`, não publicado (instrução
   explícita de não publicar automaticamente).

## Parecer

**NÃO APTO para homologação final completa** — falta só a redução do questionário (aguardando sua
decisão sobre o trade-off acima). **Todo o restante (2 P0 + 3 P1) está corrigido, testado e pronto
para publicação**, assim que você autorizar.
