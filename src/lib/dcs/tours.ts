/**
 * Tours guiados (D36). Cada etapa aponta para um elemento real da interface (atributo data-tour) ou, quando a
 * funcionalidade depende de um cliente específico, mostra uma explicação sem tocar em dados (nada é criado ou alterado).
 * Versão do tour: aumente VERSAO_TOUR para reapresentar um tour após mudanças relevantes.
 */
import type { Permissao } from "./dados";

export const VERSAO_TOUR = 3;
export type Etapa = {
  id: string;
  rota?: string;
  busca?: Record<string, string>;
  alvo?: string;
  titulo: string;
  texto: string;
  modulo?: string;
  permissao?: Permissao;
  somenteMaster?: boolean;
};
export type Tour = { id: string; titulo: string; descricao: string; etapas: Etapa[] };

export const TOURS: Tour[] = [
  {
    id: "geral",
    titulo: "Conhecer o Dinamize CS",
    descricao:
      "Visão completa da rotina: carteira, diagnóstico, planos, contas sem utilização e cobertura.",
    etapas: [
      {
        id: "hoje",
        rota: "/dcs",
        alvo: "[data-tour='hoje']",
        modulo: "visao-geral",
        titulo: "Minha operação hoje",
        texto:
          "O que precisa da sua atenção agora, com o motivo e o atalho para resolver. Os números levam às listas correspondentes.",
      },
      {
        id: "visao",
        rota: "/dcs",
        alvo: "[data-tour='kpis']",
        modulo: "visao-geral",
        titulo: "Saúde da carteira",
        texto:
          "Indicadores consolidados da carteira — índice de aproveitamento, progresso dos diagnósticos, onboarding e cancelamentos inclusive. Clique em um indicador para filtrar a Carteira por ele.",
      },
      {
        id: "equipe",
        rota: "/dcs",
        alvo: "[data-tour='gestao-equipe']",
        modulo: "equipe",
        titulo: "Gestão da equipe",
        texto:
          "Visível para administradores: carga e desempenho agregado de cada colaborador. “Ver gestão da equipe” abre o detalhe completo.",
      },
      {
        id: "carteira",
        rota: "/dcs/carteira",
        alvo: "[data-tour='filtros-carteira']",
        modulo: "carteira",
        titulo: "Carteira de clientes",
        texto:
          "Busque por nome ou código e filtre por responsável, analista, status, cobertura e utilização. Os filtros são mantidos ao voltar de um cliente.",
      },
      {
        id: "modos",
        rota: "/dcs/carteira",
        alvo: "[data-tour='modos-carteira']",
        modulo: "carteira",
        titulo: "Lista, Kanban, Radar e Oportunidades",
        texto:
          "A mesma carteira em quatro visões — Lista, Kanban por etapa do funil, Radar de inteligência e Oportunidades de melhoria — mais “Próximas ações”, sua fila de trabalho sem sair da tela.",
      },
      {
        id: "inicio",
        rota: "/dcs/carteira",
        alvo: "[data-tour='acoes-linha']",
        modulo: "carteira",
        titulo: "Iniciar, assumir ou continuar",
        texto:
          "Cada linha tem a ação principal conforme a situação: iniciar análise, continuar, ver diagnóstico ou revisar utilização. O menu ao lado traz as demais opções.",
      },
      {
        id: "preview",
        rota: "/dcs/carteira",
        alvo: "[data-tour='preview-cliente']",
        modulo: "carteira",
        titulo: "Visualização rápida",
        texto:
          "O ícone de olho abre o painel lateral do Cliente 360 — leitura essencial e ações básicas sem sair da Carteira.",
      },
      {
        id: "semuso",
        rota: "/dcs/carteira",
        busca: { visao: "sem_uso" },
        alvo: "[data-tour='aba-semuso']",
        modulo: "carteira",
        titulo: "Contas sem utilização",
        texto:
          "Contas paradas ficam nesta fila, com motivo, última utilização e próxima revisão. A revisão rápida registra se a conta continua sem uso ou retomou.",
      },
      {
        id: "cliente360",
        modulo: "carteira",
        titulo: "Ficha do cliente (Cliente 360)",
        texto:
          "Resumo e histórico, Análise da conta, Oportunidades, Relacionamento (atividades reais do Pipedrive, notas e nova atividade), Onboarding (quando há negócio de implantação) e Mensagens sugeridas — tudo em abas, sem telas soltas.",
      },
      {
        id: "preenchimento",
        modulo: "carteira",
        titulo: "Preenchimento do diagnóstico",
        texto:
          "Na aba Análise da conta, percorra as categorias (Alt+→ / Alt+←), marque o estado de cada item e use a matriz de automações. Observação e evidência abrem sozinhas quando a resposta precisa de contexto; “Marcar sem problema conhecido” resolve vários itens de uma vez. O salvamento é automático; Ctrl+S salva na hora.",
      },
      {
        id: "incremental",
        modulo: "carteira",
        titulo: "Diagnóstico incremental",
        texto:
          "Na nova rodada as respostas anteriores vêm preenchidas. Use “Confirmar igual”, “Revalidar” ou “Não se aplica mais” (inclusive em lote nas automações) e o filtro “só o que precisa de atenção” para revisar apenas o que mudou.",
      },
      {
        id: "conclusao",
        modulo: "carteira",
        titulo: "Conclusão",
        texto:
          "Ao concluir, o sistema calcula o índice de aproveitamento, gera as recomendações na aba Oportunidades e prepara o registro automático no Pipedrive (atividade “Análise” no negócio, quando autorizado) — com o nome de quem registrou.",
      },
      {
        id: "onboarding",
        rota: "/dcs/onboarding",
        alvo: "#conteudo h1",
        modulo: "onboarding",
        titulo: "Onboarding",
        texto:
          "Acompanhe os negócios do funil de implantação por etapa (Aguardando ficha, Kick-off, Configurações, Testes, Treinamentos e além) em Cards, Lista ou Kanban.",
      },
      {
        id: "atividades",
        rota: "/dcs/atividades",
        alvo: "#conteudo h1",
        modulo: "atividades",
        titulo: "Atividades",
        texto:
          "Calendário com as atividades reais do Pipedrive em três visões — Mês, Semana e Dia. Novas atividades e notas manuais, criadas pela ficha do cliente, também aparecem aqui.",
      },
      {
        id: "cancelamentos",
        rota: "/dcs/cancelamentos",
        alvo: "#conteudo h1",
        modulo: "cancelamentos",
        titulo: "Cancelamentos",
        texto:
          "Fila de cancelamento e retenção, com motivo e data. Registrar o relatório de cancelamento também gera, automaticamente, uma atividade no Pipedrive.",
      },
      {
        id: "planos",
        rota: "/dcs/planos",
        alvo: "#conteudo h1",
        modulo: "planos",
        titulo: "Oportunidades de melhoria",
        texto:
          "A mesma lista do modo Oportunidades da Carteira, em tela própria: prioridades, responsáveis, prazos e implementação em tabela ou quadro. Ações atrasadas e críticas aparecem no radar de inteligência.",
      },
      {
        id: "cobertura",
        rota: "/dcs",
        alvo: "[data-tour='cobertura-cs']",
        modulo: "cobertura",
        titulo: "Cobertura de CS",
        texto:
          "Contatos efetivos (campo do Pipedrive), dias sem contato e metas por faixa, agora direto na Visão geral. “Ver cobertura” abre o detalhe completo com drill-down.",
      },
      {
        id: "rotina",
        rota: "/dcs/analises",
        alvo: "#conteudo h1",
        modulo: "minhas-analises",
        titulo: "Organização da rotina",
        texto:
          "Minhas análises é a sua fila de trabalho em ordem de urgência: revisões vencidas, análises paradas, pendências e clientes a iniciar.",
      },
      {
        id: "evolucao",
        modulo: "carteira",
        titulo: "Evolução do cliente",
        texto:
          "Dentro de Resumo e histórico, a comparação entre os dois últimos diagnósticos mostra o que foi resolvido e confirmado, o que foi implementado e o que segue pendente. Use “Copiar para a reunião”.",
      },
      {
        id: "historico",
        rota: "/dcs/historico",
        alvo: "#conteudo h1",
        modulo: "historico",
        titulo: "Histórico",
        texto:
          "Consulte diagnósticos anteriores e compare ciclos para acompanhar a evolução de cada cliente — a mesma informação também está em Resumo e histórico, na ficha do cliente.",
      },
      {
        id: "convites",
        rota: "/dcs/usuarios",
        alvo: "[data-tour='convidar']",
        permissao: "usuarios",
        titulo: "Convidar colaboradores",
        texto:
          "Convide pessoas definindo perfil, carteiras e permissões antes do convite. Escolha Google, link por e-mail ou senha provisória (exibida uma vez, troca obrigatória).",
      },
      {
        id: "seguranca",
        rota: "/dcs/usuarios",
        alvo: "#conteudo h1",
        permissao: "usuarios",
        titulo: "Revogação e segurança",
        texto:
          "Em “Gerenciar” você redefine o acesso, encerra sessões, desativa usuários e consulta o histórico. Os logs de segurança ficam no fim da página.",
      },
      {
        id: "config",
        rota: "/dcs/configuracoes",
        alvo: "#conteudo h1",
        permissao: "config",
        titulo: "Configurações",
        texto:
          "Critérios, pesos, metas, periodicidade das contas sem utilização e parâmetros. Cada publicação cria uma versão.",
      },
      {
        id: "integracoes",
        rota: "/dcs/integracoes",
        alvo: "#conteudo h1",
        permissao: "integracoes",
        titulo: "Conexão com o Pipedrive",
        texto:
          "Teste a conexão institucional (só leituras), peça atualizações da carteira, dos responsáveis e da cobertura e acompanhe os registros no Pipedrive por estado.",
      },
    ],
  },
  {
    id: "carteira",
    titulo: "Carteira de clientes",
    descricao: "Busca, filtros, modos de visualização e ações por cliente.",
    etapas: [
      {
        id: "filtros",
        rota: "/dcs/carteira",
        alvo: "[data-tour='filtros-carteira']",
        modulo: "carteira",
        titulo: "Filtros",
        texto: "Combine busca, responsável, analista, status, cobertura e utilização.",
      },
      {
        id: "modos",
        rota: "/dcs/carteira",
        alvo: "[data-tour='modos-carteira']",
        modulo: "carteira",
        titulo: "Modos de visualização",
        texto: "Lista, Kanban, Radar, Oportunidades e Próximas ações — a mesma carteira, quatro leituras.",
      },
      {
        id: "acoes",
        rota: "/dcs/carteira",
        alvo: "[data-tour='acoes-linha']",
        modulo: "carteira",
        titulo: "Ações",
        texto: "A ação principal muda conforme a situação do cliente.",
      },
      {
        id: "preview",
        rota: "/dcs/carteira",
        alvo: "[data-tour='preview-cliente']",
        modulo: "carteira",
        titulo: "Visualização rápida",
        texto: "Ícone de olho: painel lateral com o essencial do Cliente 360, sem sair da Carteira.",
      },
      {
        id: "semuso",
        rota: "/dcs/carteira",
        alvo: "[data-tour='aba-semuso']",
        modulo: "carteira",
        titulo: "Contas sem utilização",
        texto: "Fila de acompanhamento das contas paradas.",
      },
    ],
  },
  {
    id: "administracao",
    titulo: "Administração de acessos",
    descricao: "Convites, permissões, senhas provisórias e revogação.",
    etapas: [
      {
        id: "convites",
        rota: "/dcs/usuarios",
        alvo: "[data-tour='convidar']",
        permissao: "usuarios",
        titulo: "Convidar usuário",
        texto: "Assistente em cinco etapas; nada é concedido por padrão (menor privilégio).",
      },
      {
        id: "seguranca",
        rota: "/dcs/usuarios",
        alvo: "#conteudo h1",
        permissao: "usuarios",
        titulo: "Gerenciar e revogar",
        texto:
          "Redefina o acesso, gere nova senha provisória (invalida a anterior), encerre sessões ou desative.",
      },
    ],
  },
];

/** Etapas visíveis para o perfil: módulo disponível e permissão concedida (não mostra o que a pessoa não pode usar). */
export function etapasVisiveis(
  t: Tour,
  ctx: {
    modulos: readonly string[];
    permissoes: Partial<Record<Permissao, boolean>>;
    master: boolean;
  },
) {
  return t.etapas.filter(
    (e) =>
      (!e.modulo || ctx.modulos.includes(e.modulo)) &&
      (!e.permissao || !!ctx.permissoes[e.permissao]) &&
      (!e.somenteMaster || ctx.master),
  );
}
