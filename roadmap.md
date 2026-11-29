
# Correções mobile DCS (29/11)
- [x] Ajustar seletor da Carteira e respostas do Diagnóstico, sem outras mudanças de tela
- [x] Confirmar compilação e repetir conferência simulada em 390px

# Auditoria financeira CS (24/10)
- [x] Confrontar 188 negócios candidatos, valores e cancelamentos com Pipedrive real
- [x] Corrigir filtros e adicionar detalhamento reconciliável
- [x] Testes completos e compilação
- [ ] Efetivação financeira: depende de fonte oficial; MRR nativo ausente nos 188 negócios
- [ ] Conferência autenticada das listagens: sessão do Supabase externo indisponível
- [ ] Certificar histórico completo além dos candidatos disponíveis: depende de inventário histórico completo da fonte

# Evolução indicadores CS (24/10)
- [x] Fase 1 mapeamento Pipedrive (campo oficial, Sem uso 104/110, etiqueta 709, retornos por assunto, changelog v1)
- [x] Cobertura pelo campo oficial; risco 3 fatores; etiquetas sincronizadas
- [x] Tela /retornos + link Dashboard e Cliente 360
- [x] Kanban onboarding: setas + barra visível
- [x] Dashboard: motivos de risco, evolução real (desde 24/10), expansão confirmada
- [x] Upgrades: changelog incremental (40/sync), 147 eventos já
- [ ] Pendente: completar changelog restante nas próximas syncs; teste visual com login real

# Correção das integrações (24/10)
- [x] Pipedrive 401: token pessoal revogado; corporativo OK; estados reais e Reconectar
- [x] Conexões: card corporativo (admin) separado de "Minha conta"; Google com conta + leitura real
- [x] Risco: sem próxima atividade não altera cor
- [x] Períodos: 10 opções + intervalo personalizado
- [x] Cliente 360: separar Risco x Acompanhamento; filtro de origem na Agenda
- [x] Cancelamentos retroativos 12 meses (cs_cancelamentos) + upgrades confirmados x registrados; aba Evolução e tendências
- [ ] Pendente: reversões de negócios já reativados (exige changelog por negócio ativo); taxas históricas só com base diária (desde 24/10/2026)
