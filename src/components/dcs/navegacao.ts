import {
  Ban,
  Briefcase,
  LayoutDashboard,
  PlugZap,
  Rocket,
  CalendarCheck2,
  Settings2,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";

/** Navegação do Dinamize CS. `mod` = módulo exigido (motor.MODULOS_POR_PERFIL); o banco revalida tudo. */
export type ItemNav = {
  to: string;
  rotulo: string;
  icone: LucideIcon;
  mod: string;
  grupo: string;
  contador?: "alertas" | "analises" | "atrasadas";
  exato?: boolean;
  /** Áreas administrativas: além do módulo, exigem a permissão (Beta, D34). O banco revalida. */
  permissao?: "usuarios" | "config" | "integracoes";
};

/** Item visível para o acesso atual: módulo do perfil + permissão administrativa, quando houver. */
export function itemPermitido(
  i: ItemNav,
  mods: readonly string[],
  permissoes: Partial<Record<string, boolean>> | undefined,
): boolean {
  if (i.permissao) return !!permissoes?.[i.permissao];
  return mods.includes(i.mod);
}
/**
 * Redesenho de UX (Etapa 3, 28/11/2026): menu reduzido de ~16 itens para 5, como pedido no
 * prompt de redesenho. O que saiu do menu não foi removido do produto — cada funcionalidade
 * recebeu um destino dentro de outra tela (ver tabela abaixo); a rota antiga continua existindo
 * e funcionando, só não tem mais entrada própria na barra lateral.
 *
 *   Minhas análises        → "Minha operação hoje"/"Minhas prioridades" na Visão geral
 *   Oportunidades de melh. → Carteira de clientes, modo Oportunidades
 *   Radar de inteligência  → Carteira de clientes, modo Radar
 *   Gestão da equipe       → Visão geral, seção "Gestão da equipe" (admin)
 *   Cobertura de CS        → Visão geral, seção "Cobertura de CS"
 *   Cancelamentos/retenção → voltou ao menu em 01/12/2026 (pedido explícito do prompt
 *                             de evolução do produto); o indicador na Visão geral continua
 *   Inteligência gerencial → Visão geral, seção "Inteligência de utilização"
 *   Assistente e metas     → removido do menu principal, rota preservada
 *   Histórico de diagnóst. → acessível pela aba Histórico de cada Cliente 360
 *
 * O histórico anterior (D45: 3 blocos dentro de "Operação") fica substituído por esta versão.
 */
export const NAV: ItemNav[] = [
  {
    to: "/dcs",
    rotulo: "Visão geral",
    icone: LayoutDashboard,
    mod: "visao-geral",
    grupo: "Visão geral",
    exato: true,
  },
  {
    to: "/dcs/carteira",
    rotulo: "Carteira de clientes",
    icone: Briefcase,
    mod: "carteira",
    grupo: "Carteira de clientes",
  },
  {
    to: "/dcs/onboarding",
    rotulo: "Onboarding",
    icone: Rocket,
    mod: "onboarding",
    grupo: "Onboarding",
  },
  {
    to: "/dcs/atividades",
    rotulo: "Atividades",
    icone: CalendarCheck2,
    mod: "atividades",
    grupo: "Atividades",
  },
  {
    to: "/dcs/cancelamentos",
    rotulo: "Cancelamentos",
    icone: Ban,
    mod: "cancelamentos",
    grupo: "Cancelamentos",
  },
  {
    to: "/dcs/usuarios",
    rotulo: "Usuários e permissões",
    icone: Users,
    mod: "usuarios",
    grupo: "Administração",
    permissao: "usuarios",
  },
  {
    to: "/dcs/configuracoes",
    rotulo: "Configurações",
    icone: Settings2,
    mod: "configuracoes",
    grupo: "Administração",
    permissao: "config",
  },
  {
    to: "/dcs/integracoes",
    rotulo: "Integrações e monitoramento",
    icone: PlugZap,
    mod: "configuracoes",
    grupo: "Administração",
    permissao: "integracoes",
  },
];

/**
 * Títulos de cabeçalho para rotas que saíram do menu principal (ver NAV acima), mas continuam
 * existindo e precisam de um título de página coerente — sem isso, tituloDaRota() cairia no
 * genérico "Dinamize CS" para quem abrisse esses links diretos (ex.: o sino de notificações
 * ainda linka para /dcs/alertas).
 */
const TITULO_ROTA_SEM_MENU: [string, string][] = [
  ["/dcs/analises", "Minhas análises"],
  ["/dcs/planos", "Oportunidades de melhoria"],
  ["/dcs/equipe", "Gestão da equipe"],
  ["/dcs/cobertura", "Cobertura de CS"],
  ["/dcs/alertas", "Radar de inteligência"],
  ["/dcs/inteligencia", "Inteligência gerencial"],
  ["/dcs/assistente", "Assistente e metas"],
  ["/dcs/historico", "Histórico de diagnósticos"],
];

/** Título da página atual para o cabeçalho global. */
export function tituloDaRota(path: string): string {
  if (path.startsWith("/dcs/cliente/")) return "Diagnóstico do cliente";
  const item = [...NAV]
    .sort((a, b) => b.to.length - a.to.length)
    .find((i) => (i.exato ? path === i.to || path === i.to + "/" : path.startsWith(i.to)));
  if (item) return item.rotulo;
  const semMenu = TITULO_ROTA_SEM_MENU.find(([to]) => path.startsWith(to));
  if (semMenu) return semMenu[1];
  if (path.startsWith("/dcs/minha-conta")) return "Minha conta";
  if (path.startsWith("/dcs/ajuda")) return "Ajuda e tour guiado";
  return "Dinamize CS";
}
export const PERFIL_ROTULO = {
  admin: "Administrador",
  cs: "Analista de CS",
  contas: "Analista de contas",
} as const;
export { ShieldCheck };
