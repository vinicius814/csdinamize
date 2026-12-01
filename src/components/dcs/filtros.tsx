import { useMemo } from "react";
import { X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  hojeSP,
  paraIndicador,
  useAnalistas,
  useCarteira,
  useConfig,
  useHistorico,
  usePlanos,
  type StatusAnalise,
} from "@/lib/dcs/dados";
import { artefato as A } from "@/lib/dcs/motor";
import { Seletor } from "./ui";

/**
 * P1 (auditoria funcional, 01/12/2026): filtro temporal passa a ter opções de calendário real
 * (hoje, 7 dias, este mês, mês passado, personalizado com datas), além das janelas relativas que
 * já existiam (30/90/180/365 dias, todo o histórico) — preservadas por compatibilidade. `de`/`ate`
 * só valem quando periodo="personalizado"; nos demais casos o intervalo é calculado por
 * `faixaPeriodo`. Fuso America/Sao_Paulo (hojeSP), como no resto do app.
 */
export type Periodo =
  | "hoje"
  | "7"
  | "30"
  | "90"
  | "180"
  | "365"
  | "este_mes"
  | "mes_passado"
  | "personalizado"
  | "tudo";
/** Filtros globais da visão geral e da inteligência (na URL, para compartilhar e voltar do drill-down). */
export type FiltrosGlobais = {
  operacao?: "minha" | undefined;
  resp?: string | undefined;
  analista?: string | undefined;
  periodo?: Periodo | undefined;
  de?: string | undefined;
  ate?: string | undefined;
  status?: StatusAnalise | undefined;
  etapa?: string | undefined;
  faixa?: string | undefined;
};
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const PERIODOS_VALIDOS = [
  "hoje",
  "7",
  "30",
  "90",
  "180",
  "365",
  "este_mes",
  "mes_passado",
  "personalizado",
  "tudo",
] as const;
export function lerFiltros(s: Record<string, unknown>): FiltrosGlobais {
  return {
    operacao: s["operacao"] === "minha" ? "minha" : undefined,
    resp: str(s["resp"]),
    analista: str(s["analista"]),
    periodo: PERIODOS_VALIDOS.find((p) => p === s["periodo"]),
    de: str(s["de"]),
    ate: str(s["ate"]),
    status: str(s["status"]) as StatusAnalise | undefined,
    etapa: str(s["etapa"]),
    faixa: str(s["faixa"]),
  };
}

const PERIODOS: [Periodo, string][] = [
  ["hoje", "Hoje"],
  ["7", "Últimos 7 dias"],
  ["30", "Últimos 30 dias"],
  ["90", "Últimos 90 dias"],
  ["180", "Últimos 6 meses"],
  ["365", "Últimos 12 meses"],
  ["este_mes", "Este mês"],
  ["mes_passado", "Mês passado"],
  ["personalizado", "Personalizado"],
  ["tudo", "Todo o histórico"],
];
const STATUS = [
  ["aguardando", "Aguardando análise"],
  ["em_andamento", "Em análise"],
  ["concluido", "Concluída"],
  ["concluido_pendencias", "Concluída com pendências"],
] as const;

const addDias = (iso: string, n: number) => {
  const d = new Date(iso.slice(0, 10) + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const primeiroDiaMes = (iso: string) => iso.slice(0, 7) + "-01";
const mesAnterior = (iso: string) => {
  const d = new Date(iso.slice(0, 10) + "T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() - 1, 1);
  return d.toISOString().slice(0, 10);
};
/**
 * Intervalo [desde, ate] (datas AAAA-MM-DD, ambas inclusivas) para cada opção de período.
 * "este_mes" e "personalizado" podem ter `ate` igual a hoje ou a uma data anterior,
 * respectivamente; os demais têm `ate` sempre igual a hoje.
 */
export function faixaPeriodo(
  f: Pick<FiltrosGlobais, "periodo" | "de" | "ate">,
  hoje: string,
): { desde: string; ate: string } {
  switch (f.periodo) {
    case "hoje":
      return { desde: hoje, ate: hoje };
    case "7":
      return { desde: addDias(hoje, -7), ate: hoje };
    case "180":
      return { desde: addDias(hoje, -180), ate: hoje };
    case "365":
      return { desde: addDias(hoje, -365), ate: hoje };
    case "este_mes":
      return { desde: primeiroDiaMes(hoje), ate: hoje };
    case "mes_passado": {
      const inicio = mesAnterior(hoje);
      return { desde: inicio, ate: addDias(primeiroDiaMes(hoje), -1) };
    }
    case "personalizado":
      return { desde: f.de || hoje, ate: f.ate || hoje };
    case "tudo":
      return { desde: "0000-01-01", ate: hoje };
    case undefined:
      return { desde: addDias(hoje, -30), ate: hoje };
    default:
      // "30" | "90" | "180" | "365": janela relativa simples, em dias até hoje.
      return { desde: addDias(hoje, -Number(f.periodo)), ate: hoje };
  }
}

/** Base filtrada: carteira, ações e ciclos do mesmo recorte. Período padrão: 90 dias. */
export function useBaseFiltrada(f: FiltrosGlobais) {
  const { session } = useAuth();
  const carteira = useCarteira();
  const planos = usePlanos();
  const hist = useHistorico();
  const analistas = useAnalistas();
  const conf = useConfig();
  const hoje = hojeSP();
  // Compatibilidade: sem período definido, mantém a janela padrão de 90 dias (comportamento
  // anterior a esta rodada); as novas opções de calendário usam faixaPeriodo.
  const { desde, ate } =
    f.periodo == null ? { desde: addDias(hoje, -90), ate: hoje } : faixaPeriodo(f, hoje);
  const r = useMemo(() => {
    const eu = session?.user.id;
    const base = (carteira.data ?? []).filter(
      (x) =>
        (!f.resp || (x.c.owner_nome ?? "Sem responsável") === f.resp) &&
        (!f.status || x.status === f.status) &&
        (!f.etapa || String(x.c.stage_id) === f.etapa) &&
        (!f.analista || x.diag?.analista_id === f.analista) &&
        (f.operacao !== "minha" || x.diag?.analista_id === eu) &&
        (!f.faixa ||
          ((x.diag?.derivado as { band?: string } | null)?.band ?? "Sem classificação") ===
            f.faixa),
    );
    const chaves = new Set(base.map((x) => x.c.key));
    const linhas = base.map(paraIndicador);
    const acoes = (planos.data ?? []).filter((a) => chaves.has(a.cliente_key));
    const ciclos = (hist.data ?? []).filter(
      (c) =>
        chaves.has(c.cliente_key) &&
        (!f.analista || c.analista_id === f.analista) &&
        (f.operacao !== "minha" || c.analista_id === eu) &&
        ((c.iniciado_em.slice(0, 10) >= desde && c.iniciado_em.slice(0, 10) <= ate) ||
          ((c.concluido_em ?? "").slice(0, 10) >= desde &&
            (c.concluido_em ?? "9999-99-99").slice(0, 10) <= ate)),
    );
    return { linhas, acoes, ciclos, base };
  }, [carteira.data, planos.data, hist.data, f, desde, ate, session?.user.id]);
  return {
    ...r,
    hoje,
    desde,
    ate,
    // "Até hoje" (ate === hoje): algumas métricas derivadas de contagem regressiva a partir de hoje
    // (ex.: contatos efetivos no período) só são exatas quando o período vai até hoje.
    ateHoje: ate === hoje,
    semanas: Math.max(4, Math.min(26, Math.ceil((Date.parse(ate) - Date.parse(desde)) / 6048e5))),
    nomes: analistas.data ?? new Map<string, string>(),
    carregando: carteira.isLoading || planos.isLoading || hist.isLoading || conf.isLoading,
    erro: carteira.error ?? planos.error ?? hist.error,
    todos: carteira.data ?? [],
  };
}

export function BarraFiltros({
  f,
  set,
  todos,
  nomes,
}: {
  f: FiltrosGlobais;
  set: (p: Partial<FiltrosGlobais>) => void;
  todos: ReturnType<typeof useCarteira>["data"];
  nomes: Map<string, string>;
}) {
  const l = todos ?? [];
  const resp = [...new Set(l.map((x) => x.c.owner_nome ?? "Sem responsável"))]
    .sort()
    .map((v) => [v, v] as const);
  const analistas = [...new Set(l.map((x) => x.diag?.analista_id).filter((v): v is string => !!v))]
    .map((id) => [id, nomes.get(id) ?? "Usuário sem nome"] as const)
    .sort((a, b) => a[1].localeCompare(b[1]));
  const etapas = [...new Set(l.map((x) => x.c.stage_id))].map(
    (id) =>
      [String(id), (A.STAGES as Record<number, string>)[id]?.trim() ?? `Etapa ${id}`] as const,
  );
  const faixas = [
    ...new Set(
      l.map((x) => (x.diag?.derivado as { band?: string } | null)?.band ?? "Sem classificação"),
    ),
  ]
    .sort()
    .map((v) => [v, v] as const);
  const ativos = Object.entries(f).filter(
    ([k, v]) => v && k !== "periodo" && k !== "de" && k !== "ate",
  ).length;
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 rounded-xl border bg-card p-3 shadow-[var(--glow-sm)] sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-8">
      <Seletor
        rotulo="Operação"
        valor={f.operacao}
        opcoes={[["minha", "Minhas análises"]] as const}
        onChange={(v) => set({ operacao: v || undefined })}
      />
      <Seletor
        rotulo="Responsável"
        valor={f.resp}
        opcoes={resp}
        onChange={(v) => set({ resp: v || undefined })}
      />
      <Seletor
        rotulo="Analista"
        valor={f.analista}
        opcoes={analistas}
        onChange={(v) => set({ analista: v || undefined })}
      />
      <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
        Período
        <select
          value={f.periodo ?? "90"}
          onChange={(e) =>
            set({
              periodo:
                e.target.value === "90" ? undefined : (e.target.value as FiltrosGlobais["periodo"]),
              de: undefined,
              ate: undefined,
            })
          }
          className="h-9 w-full min-w-0 rounded-lg border bg-card px-2.5 text-sm font-normal text-foreground shadow-[var(--glow-sm)] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        >
          {PERIODOS.map(([v, r]) => (
            <option key={v} value={v}>
              {r}
            </option>
          ))}
        </select>
      </label>
      {f.periodo === "personalizado" && (
        <>
          <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
            De
            <input
              type="date"
              value={f.de ?? ""}
              onChange={(e) => set({ de: e.target.value || undefined })}
              className="h-9 w-full min-w-0 rounded-lg border bg-card px-2.5 text-sm font-normal text-foreground shadow-[var(--glow-sm)] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
            Até
            <input
              type="date"
              value={f.ate ?? ""}
              onChange={(e) => set({ ate: e.target.value || undefined })}
              className="h-9 w-full min-w-0 rounded-lg border bg-card px-2.5 text-sm font-normal text-foreground shadow-[var(--glow-sm)] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </label>
        </>
      )}
      <Seletor
        rotulo="Status"
        valor={f.status}
        opcoes={STATUS}
        onChange={(v) => set({ status: v || undefined })}
      />
      <Seletor
        rotulo="Etapa"
        valor={f.etapa}
        opcoes={etapas}
        onChange={(v) => set({ etapa: v || undefined })}
      />
      <Seletor
        rotulo="Classificação"
        valor={f.faixa}
        opcoes={faixas}
        onChange={(v) => set({ faixa: v || undefined })}
      />
      <div className="flex items-end">
        <button
          type="button"
          disabled={!ativos && !f.periodo}
          onClick={() =>
            set({
              operacao: undefined,
              resp: undefined,
              analista: undefined,
              periodo: undefined,
              de: undefined,
              ate: undefined,
              status: undefined,
              etapa: undefined,
              faixa: undefined,
            })
          }
          className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border px-3 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
        >
          <X className="h-4 w-4" /> Limpar{ativos ? ` (${ativos})` : ""}
        </button>
      </div>
    </div>
  );
}
