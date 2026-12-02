import { createFileRoute, Link } from "@tanstack/react-router";
import { AcoesAnalise } from "@/components/dcs/AcoesAnalise";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { mensagemErro } from "@/lib/dcs/db";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  ClipboardList,
  Columns3,
  Eye,
  ExternalLink,
  LayoutGrid,
  Layers,
  List,
  ListTodo,
  Search,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  SeloAcompanhamento,
  SeloUtilizacao,
  RevisaoRapida,
  criticidadeDe,
} from "@/components/dcs/Utilizacao";
import { ItemPrioridade } from "@/components/dcs/Hoje";
import * as SU from "@/lib/dcs/semuso";
import type { DcsUtilizacao } from "@/lib/dcs/db";
import { ordenarPorPrioridade, prioridadeCliente, type Prioridade as PriOp } from "@/lib/dcs/prioridade";
import { agruparPorEtapaPipeline, colunasKanbanPipeline } from "@/lib/dcs/carteira-kanban";
import {
  useAcessoDcs,
  useAnalistas,
  useAtribuirAnalise,
  useCliente,
  useConfig,
  useDestinosAnalise,
  useUtilizacao,
  useCarteira,
  usePipelineOnboarding,
  type LinhaCarteira,
  type StatusAnalise,
} from "@/lib/dcs/dados";
import type { DcsPipelineOnboarding } from "@/lib/dcs/db";
import { nomeEtapaOnboarding, ETAPA_CANCELAMENTO_ONBOARDING } from "@/lib/dcs/onboarding";
import * as M from "@/lib/dcs/motor";
import { artefato as A, type StatusCobertura } from "@/lib/dcs/motor";
import { Alertas, TIPO as TIPO_ALERTA, detalhe as detalheAlerta } from "./alertas";
import { Planos } from "./planos";
import {
  cx,
  dataBR,
  Estado,
  Indice,
  moeda,
  pipedriveDeal,
  Selo,
  SeloAnalise,
  SeloCobertura,
  SeloPrioridade,
  Seletor,
  Titulo,
} from "@/components/dcs/ui";

type Segmento = "ecommerce" | "geral";
/** P1 (auditoria funcional, 30/11/2026): faixas do filtro de último contato efetivo. */
type FaixaContato = "hoje" | "7" | "15" | "30" | "60" | "mais30" | "mais60" | "sem";
type Busca = {
  q?: string | undefined;
  responsavel?: string | undefined;
  status?: StatusAnalise | "" | undefined;
  cobertura?: StatusCobertura | "" | undefined;
  analista?: string | undefined;
  segmento?: Segmento | "" | undefined;
  inativos?: boolean | undefined;
  visao?: "sem_uso" | undefined;
  uso?: "nao_verificado" | "em_uso" | "sem_uso" | "" | undefined;
  contato?: FaixaContato | "" | undefined;
  contatoDe?: string | undefined;
  contatoAte?: string | undefined;
};
const ETAPA = A.STAGES as Record<number, string>;
const FAIXAS_CONTATO: [FaixaContato, string][] = [
  ["hoje", "Hoje"],
  ["7", "Até 7 dias"],
  ["15", "Até 15 dias"],
  ["30", "Até 30 dias"],
  ["60", "Até 60 dias"],
  ["mais30", "Mais de 30 dias"],
  ["mais60", "Mais de 60 dias"],
  ["sem", "Sem contato registrado"],
];
export const Route = createFileRoute("/_authenticated/dcs/carteira")({
  validateSearch: (s: Record<string, unknown>): Busca => ({
    q: typeof s["q"] === "string" ? s["q"] : undefined,
    responsavel: typeof s["responsavel"] === "string" ? s["responsavel"] : undefined,
    status: typeof s["status"] === "string" ? (s["status"] as StatusAnalise) : undefined,
    cobertura: typeof s["cobertura"] === "string" ? (s["cobertura"] as StatusCobertura) : undefined,
    analista: typeof s["analista"] === "string" ? s["analista"] : undefined,
    segmento:
      s["segmento"] === "ecommerce" || s["segmento"] === "geral"
        ? (s["segmento"] as Segmento)
        : undefined,
    inativos: s["inativos"] === true || s["inativos"] === "true" ? true : undefined,
    visao: s["visao"] === "sem_uso" ? "sem_uso" : undefined,
    uso:
      s["uso"] === "nao_verificado" || s["uso"] === "em_uso" || s["uso"] === "sem_uso"
        ? s["uso"]
        : undefined,
    contato:
      typeof s["contato"] === "string" && FAIXAS_CONTATO.some(([k]) => k === s["contato"])
        ? (s["contato"] as FaixaContato)
        : undefined,
    contatoDe: typeof s["contatoDe"] === "string" ? s["contatoDe"] : undefined,
    contatoAte: typeof s["contatoAte"] === "string" ? s["contatoAte"] : undefined,
  }),
  component: Carteira,
});

const POR_PAGINA = 50;
const PO = { critica: 0, alta: 1, media: 2, baixa: 3 } as const;
type Ctx = {
  fin: boolean;
  nomes: Map<string, string>;
  uso: Map<string, DcsUtilizacao>;
  pri: Map<string, PriOp>;
  onb: Map<number, DcsPipelineOnboarding[]>;
  /** Etapa 6 (redesenho): abre o painel lateral rápido do Cliente 360 sem sair da Carteira. */
  abrirPreview: (key: string) => void;
};
const onboardingAtivo = (l: LinhaCarteira, c: Ctx) =>
  (l.c.org_id ? c.onb.get(l.c.org_id) : undefined)?.[0];
type Coluna = {
  id: string;
  rotulo: string;
  fixa?: boolean;
  fin?: boolean;
  direita?: boolean;
  ordem?: (a: LinhaCarteira, b: LinhaCarteira, c: Ctx) => number;
  celula: (l: LinhaCarteira, c: Ctx) => ReactNode;
  csv: (l: LinhaCarteira, c: Ctx) => string | number;
};
const pctAnalisado = (l: LinhaCarteira) => (l.diag?.completude ?? null) as number | null;
const opp = (l: LinhaCarteira) =>
  ((l.diag?.derivado as { opp?: number } | null)?.opp ?? null) as number | null;
const COLUNAS: Coluna[] = [
  {
    id: "cliente",
    rotulo: "Cliente",
    fixa: true,
    ordem: (a, b) => a.c.nome.localeCompare(b.c.nome),
    celula: (l, c) => (
      <span className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => c.abrirPreview(l.c.key)}
          title="Visualização rápida"
          aria-label={`Visualização rápida de ${l.c.nome}`}
          data-tour="preview-cliente"
          className="text-muted-foreground hover:text-primary"
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
        <Link
          to="/dcs/cliente/$key"
          params={{ key: l.c.key }}
          className="font-medium hover:text-primary"
        >
          {l.c.nome}
        </Link>
        {/* D47 (25/11/2026): selo de segmento ao lado do nome — só e-commerce é destacado,
            já que a carteira (D43) passou a incluir todos os segmentos por padrão. */}
        {l.c.segmento === "ecommerce" && (
          <Selo tom="info" title="Segmento: e-commerce">
            e-commerce
          </Selo>
        )}
        {!l.c.ativo && <span className="ml-1 text-xs text-muted-foreground">(inativo)</span>}
      </span>
    ),
    csv: (l) => l.c.nome,
  },
  {
    id: "atencao",
    rotulo: "Atenção",
    // Prioridade operacional (D38): pontos com motivos explícitos; valor comercial não entra.
    ordem: (a, b, c) => (c.pri.get(b.c.key)?.pontos ?? 0) - (c.pri.get(a.c.key)?.pontos ?? 0),
    celula: (l, c) => {
      const p = c.pri.get(l.c.key);
      if (!p || !p.pontos) return <span className="text-muted-foreground">—</span>;
      return (
        <span
          className="inline-flex max-w-[240px] items-center gap-1.5"
          title={p.motivos.map((m) => `${m.texto} (+${m.peso})`).join("\n")}
        >
          <span
            className={
              "h-2 w-2 shrink-0 rounded-full " +
              (p.nivel === "alta"
                ? "bg-red-500"
                : p.nivel === "media"
                  ? "bg-amber-400"
                  : "bg-gray-400")
            }
            aria-hidden
          />
          <span className="truncate text-xs">{p.motivos[0]!.texto}</span>
          {p.motivos.length > 1 && (
            <span className="text-[11px] text-muted-foreground">+{p.motivos.length - 1}</span>
          )}
        </span>
      );
    },
    csv: (l, c) => c.pri.get(l.c.key)?.pontos ?? 0,
  },
  {
    id: "codigo",
    rotulo: "Código",
    celula: (l) => l.c.codigo ?? "—",
    csv: (l) => l.c.codigo ?? "",
  },
  {
    id: "responsavel",
    rotulo: "Responsável",
    ordem: (a, b) => (a.c.owner_nome ?? "").localeCompare(b.c.owner_nome ?? ""),
    celula: (l) => l.c.owner_nome ?? "—",
    csv: (l) => l.c.owner_nome ?? "",
  },
  {
    id: "valor",
    rotulo: "Valor",
    fin: true,
    direita: true,
    ordem: (a, b) => (b.mrr ?? -1) - (a.mrr ?? -1),
    celula: (l) => moeda(l.mrr),
    csv: (l) => l.mrr ?? "",
  },
  {
    id: "etapa",
    rotulo: "Etapa",
    celula: (l) => ETAPA[l.c.stage_id]?.trim() ?? l.c.stage_id,
    csv: (l) => ETAPA[l.c.stage_id]?.trim() ?? l.c.stage_id,
  },
  {
    id: "onboarding",
    rotulo: "Onboarding",
    celula: (l, c) => {
      const n = onboardingAtivo(l, c);
      if (!n) return <span className="text-muted-foreground">—</span>;
      return (
        <span className={cx(n.stage_id === ETAPA_CANCELAMENTO_ONBOARDING && "text-red-700")}>
          {nomeEtapaOnboarding(n.stage_id)}
        </span>
      );
    },
    csv: (l, c) =>
      onboardingAtivo(l, c) ? nomeEtapaOnboarding(onboardingAtivo(l, c)!.stage_id) : "",
  },
  {
    id: "status",
    rotulo: "Status",
    ordem: (a, b) => a.status.localeCompare(b.status),
    celula: (l) => <SeloAnalise s={l.status} />,
    csv: (l) => l.status,
  },
  {
    id: "analista",
    rotulo: "Analista",
    celula: (l, c) => (l.diag ? (c.nomes.get(l.diag.analista_id) ?? "—") : "—"),
    csv: (l, c) => (l.diag ? (c.nomes.get(l.diag.analista_id) ?? "") : ""),
  },
  {
    id: "indice",
    rotulo: "Índice",
    ordem: (a, b) => (a.diag?.indice ?? 999) - (b.diag?.indice ?? 999),
    celula: (l) =>
      l.diag?.status === "concluido" ? (
        <Indice valor={l.diag.indice} />
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
    csv: (l) => (l.diag?.status === "concluido" ? (l.diag.indice ?? "") : ""),
  },
  {
    id: "analisado",
    rotulo: "% analisado",
    direita: true,
    ordem: (a, b) => (pctAnalisado(b) ?? -1) - (pctAnalisado(a) ?? -1),
    celula: (l) => (pctAnalisado(l) != null ? `${pctAnalisado(l)}%` : "—"),
    csv: (l) => pctAnalisado(l) ?? "",
  },
  {
    id: "contato",
    rotulo: "Último contato",
    // P1 (auditoria funcional, 30/11/2026): coluna agora ordenável (não tinha ordem antes).
    ordem: (a, b) =>
      (a.cob?.data_contato_efetivo ?? "").localeCompare(b.cob?.data_contato_efetivo ?? ""),
    celula: (l) => (
      <>
        {dataBR(l.cob?.data_contato_efetivo)}
        {l.divergencia && (
          <span
            className="block text-[11px] text-amber-700"
            title="As atividades indicam contato mais recente que o campo do Pipedrive"
          >
            divergência com atividades
          </span>
        )}
      </>
    ),
    csv: (l) => l.cob?.data_contato_efetivo ?? "",
  },
  {
    id: "dias",
    rotulo: "Dias",
    direita: true,
    ordem: (a, b) => (b.cobStatus.dias ?? 9999) - (a.cobStatus.dias ?? 9999),
    celula: (l) => l.cobStatus.dias ?? "—",
    csv: (l) => l.cobStatus.dias ?? "",
  },
  {
    id: "cobertura",
    rotulo: "Cobertura",
    celula: (l) => <SeloCobertura k={l.cobStatus.k} />,
    csv: (l) => l.cobStatus.k,
  },
  {
    id: "proximo",
    rotulo: "Próximo contato",
    celula: (l) => dataBR(l.cob?.proximo?.date),
    csv: (l) => l.cob?.proximo?.date ?? "",
  },
  {
    id: "oportunidades",
    rotulo: "Oportunidades",
    direita: true,
    ordem: (a, b) => (opp(b) ?? -1) - (opp(a) ?? -1),
    celula: (l) => opp(l) ?? "—",
    csv: (l) => opp(l) ?? "",
  },
  {
    id: "prioridade",
    rotulo: "Prioridade das ações",
    ordem: (a, b) =>
      (a.maxPrioridade ? PO[a.maxPrioridade] : 9) - (b.maxPrioridade ? PO[b.maxPrioridade] : 9),
    celula: (l) =>
      l.acoesAbertas ? (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <SeloPrioridade p={l.maxPrioridade} />
          <span className="text-xs text-muted-foreground">{l.acoesAbertas} ações</span>
        </span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
    csv: (l) => l.maxPrioridade ?? "",
  },
  {
    id: "acoes",
    rotulo: "Ações",
    fixa: true,
    celula: (l, c) => (
      <AcoesAnalise
        compacto
        clienteKey={l.c.key}
        clienteNome={l.c.nome}
        ativo={l.c.ativo}
        status={l.status}
        diag={l.diag}
        utilizacao={{
          atual: c.uso.get(l.c.key) ?? null,
          ownerId: l.c.owner_id,
          mrr: l.mrr,
          criticidade: criticidadeDe(l.maxPrioridade),
        }}
      />
    ),
    csv: () => "",
  },
  {
    id: "utilizacao",
    rotulo: "Utilização",
    celula: (l, c) => <SeloUtilizacao u={c.uso.get(l.c.key)} />,
    csv: (l, c) => SU.ROTULO_UTIL[c.uso.get(l.c.key)?.status ?? "nao_verificado"],
  },
  {
    id: "pipedrive",
    rotulo: "Pipedrive",
    celula: (l) => (
      <a
        href={pipedriveDeal(l.c.deal_id)}
        target="_blank"
        rel="noreferrer"
        className="inline-flex text-muted-foreground hover:text-primary"
        aria-label={`Abrir ${l.c.nome} no Pipedrive`}
      >
        <ExternalLink className="h-4 w-4" />
      </a>
    ),
    csv: (l) => pipedriveDeal(l.c.deal_id),
  },
];
const PADRAO = [
  "cliente",
  "atencao",
  "utilizacao",
  "responsavel",
  "valor",
  "onboarding",
  "status",
  "analista",
  "indice",
  "analisado",
  "contato",
  "dias",
  "cobertura",
  "proximo",
  "oportunidades",
  "prioridade",
  "pipedrive",
];
const CHAVE_COLS = "dcs:carteira-colunas";
const CHAVE_MODO = "dcs:carteira-modo";
/**
 * Redesenho de UX (Etapa 5, + P1 da auditoria funcional de 30/11/2026): a Carteira tem 5 modos.
 * Radar e Oportunidades reaproveitam integralmente as telas que já existiam como rotas próprias
 * (/dcs/alertas, /dcs/planos — ainda preservadas por compatibilidade), só embutidas aqui sem o
 * título duplicado. "Próximas ações" reaproveita o motor de prioridade e o componente
 * ItemPrioridade de Hoje.tsx (antes só na Visão geral) — mesmos dados já filtrados pela tela.
 */
type Modo = "lista" | "kanban" | "radar" | "oportunidades" | "proximas_acoes";

function Carteira() {
  const busca = Route.useSearch();
  const nav = Route.useNavigate();
  const acesso = useAcessoDcs();
  const fin = !!acesso.data?.financeiro;
  const nomes = useAnalistas();
  const q = useCarteira(!!busca.inativos);
  const onb = usePipelineOnboarding();
  const util = useUtilizacao();
  const usoMap = useMemo(() => util.data ?? new Map<string, DcsUtilizacao>(), [util.data]);
  const conf = useConfig();
  const priMap = useMemo(() => {
    const hoje = hojeSP();
    const pesos = conf.data?.prioridade ?? {};
    return new Map(
      (q.data ?? []).map((l) => [l.c.key, prioridadeCliente(l, usoMap.get(l.c.key), hoje, pesos)]),
    );
  }, [q.data, usoMap, conf.data]);
  // Etapa 6 (redesenho): painel lateral rápido do Cliente 360, aberto pelo ícone de olho na
  // coluna Cliente (Lista) ou pelo mesmo ícone nos cards do Kanban — sem sair da Carteira.
  const [preview, setPreviewBruto] = useState<string | null>(null);
  // A11y: guarda quem abriu o painel para devolver o foco a ele ao fechar (Esc ou clique fora).
  const gatilhoPreview = useRef<HTMLElement | null>(null);
  const setPreview = (k: string | null) => {
    if (k && document.activeElement instanceof HTMLElement)
      gatilhoPreview.current = document.activeElement;
    setPreviewBruto(k);
  };
  const ctx: Ctx = {
    fin,
    nomes: nomes.data ?? new Map(),
    uso: usoMap,
    pri: priMap,
    onb: onb.data ?? new Map(),
    abrirPreview: setPreview,
  };
  // Ordem padrão: atenção (prioridade operacional, sem valores). Valor só como coluna para quem tem permissão.
  const [ordem, setOrdem] = useState<{ id: string; inv: boolean }>({ id: "atencao", inv: false });
  const [visiveis, setVisiveis] = useState<string[]>(PADRAO);
  const [agrupar, setAgrupar] = useState(false);
  const [modo, setModo] = useState<Modo>("lista");
  const [pagina, setPagina] = useState(0);
  // Ações em lote (admin): apenas atribuição de análises ainda não iniciadas. Nada é concluído em massa.
  const admin = acesso.data?.perfil === "admin";
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [destino, setDestino] = useState("");
  const [lote, setLote] = useState(false);
  const destinos = useDestinosAnalise(admin);
  const atribuir = useAtribuirAnalise();
  const selecionavel = (l: LinhaCarteira) =>
    admin && l.c.ativo && l.status === "aguardando" && usoMap.get(l.c.key)?.status !== "sem_uso";
  const atribuirLote = async () => {
    if (!destino || !sel.size) return;
    setLote(true);
    let okN = 0;
    const falhas: string[] = [];
    for (const k of sel) {
      try {
        await atribuir.mutateAsync({ key: k, para: destino });
        okN++;
      } catch (e) {
        falhas.push(
          `${(q.data ?? []).find((l) => l.c.key === k)?.c.nome ?? k}: ${mensagemErro(e)}`,
        );
      }
    }
    setLote(false);
    setSel(new Set());
    if (okN) toast.success(`${okN} análise(s) atribuída(s).`);
    if (falhas.length)
      toast.error(`Não atribuídas (${falhas.length}): ${falhas.slice(0, 3).join(" · ")}`);
  };
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(CHAVE_COLS) ?? "null");
      if (Array.isArray(v)) {
        // D38: preferências salvas antes de uma coluna nova recebem-na uma única vez; depois, a escolha do usuário vale.
        const VERSAO_COLS = "3";
        if (localStorage.getItem(CHAVE_COLS + ":v") !== VERSAO_COLS) {
          if (!v.includes("atencao")) v.splice(Math.max(0, v.indexOf("cliente") + 1), 0, "atencao");
          if (!v.includes("onboarding")) v.push("onboarding");
          localStorage.setItem(CHAVE_COLS, JSON.stringify(v));
          localStorage.setItem(CHAVE_COLS + ":v", VERSAO_COLS);
        }
        setVisiveis(v);
      }
    } catch {
      /* padrão */
    }
    try {
      const m = localStorage.getItem(CHAVE_MODO);
      if (m === "kanban" || m === "radar" || m === "oportunidades" || m === "proximas_acoes")
        setModo(m);
    } catch {
      /* padrão */
    }
  }, []);
  // Filtros persistentes: a ficha do cliente usa isto para voltar à carteira exatamente como estava.
  useEffect(() => {
    try {
      sessionStorage.setItem("dcs:carteira-busca", JSON.stringify(busca));
    } catch {
      /* sem armazenamento */
    }
  }, [busca]);
  const ordemEfetiva = !fin && ordem.id === "valor" ? { id: "cliente", inv: false } : ordem;
  const cols = COLUNAS.filter((c) => (c.fixa || visiveis.includes(c.id)) && (!c.fin || fin));
  const set = (p: Partial<Busca>) => {
    setPagina(0);
    void nav({ search: (s: Busca) => ({ ...s, ...p }), replace: true });
  };
  const alternarCol = (id: string) => {
    const n = visiveis.includes(id) ? visiveis.filter((x) => x !== id) : [...visiveis, id];
    setVisiveis(n);
    try {
      localStorage.setItem(CHAVE_COLS, JSON.stringify(n));
    } catch {
      /* sem armazenamento */
    }
  };
  const alternarModo = (m: Modo) => {
    setModo(m);
    try {
      localStorage.setItem(CHAVE_MODO, m);
    } catch {
      /* sem armazenamento */
    }
  };
  const responsaveis = useMemo(
    () =>
      [...new Set((q.data ?? []).map((l) => l.c.owner_nome ?? "—"))]
        .sort()
        .map((r) => [r, r] as const),
    [q.data],
  );
  const analistas = useMemo(
    () =>
      [
        ...new Set((q.data ?? []).map((l) => l.diag?.analista_id).filter((v): v is string => !!v)),
      ].map((id) => [id, nomes.data?.get(id) ?? "Usuário sem nome"] as const),
    [q.data, nomes.data],
  );
  // P1 (auditoria funcional, 30/11/2026): filtro por último contato efetivo — nunca confunde com
  // "próximo contato" (agendado): usa sempre l.cob?.data_contato_efetivo.
  const passaContato = (l: LinhaCarteira) => {
    const d = l.cob?.data_contato_efetivo;
    if (busca.contatoDe || busca.contatoAte) {
      if (!d) return false;
      const dia = d.slice(0, 10);
      if (busca.contatoDe && dia < busca.contatoDe) return false;
      if (busca.contatoAte && dia > busca.contatoAte) return false;
      return true;
    }
    if (!busca.contato) return true;
    if (busca.contato === "sem") return !d;
    if (!d) return false;
    const dias = Math.floor((Date.parse(hojeSP()) - Date.parse(d.slice(0, 10))) / 86_400_000);
    switch (busca.contato) {
      case "hoje":
        return dias === 0;
      case "7":
        return dias <= 7;
      case "15":
        return dias <= 15;
      case "30":
        return dias <= 30;
      case "60":
        return dias <= 60;
      case "mais30":
        return dias > 30;
      case "mais60":
        return dias > 60;
      default:
        return true;
    }
  };
  const linhas = useMemo(() => {
    const t = (busca.q ?? "").toLowerCase().trim();
    const r = (q.data ?? []).filter(
      (l) =>
        (!t ||
          l.c.nome.toLowerCase().includes(t) ||
          (l.c.codigo ?? "").toLowerCase().includes(t)) &&
        (!busca.responsavel || (l.c.owner_nome ?? "—") === busca.responsavel) &&
        (!busca.status ||
          l.status === busca.status ||
          (busca.status === "concluido" && l.status === "concluido_pendencias")) &&
        (!busca.cobertura || l.cobStatus.k === busca.cobertura) &&
        (!busca.analista || l.diag?.analista_id === busca.analista) &&
        (!busca.segmento || l.c.segmento === busca.segmento) &&
        (!busca.uso || (usoMap.get(l.c.key)?.status ?? "nao_verificado") === busca.uso) &&
        passaContato(l),
    );
    const col = COLUNAS.find((c) => c.id === ordemEfetiva.id);
    const cmp = col?.ordem ?? COLUNAS[0]!.ordem!;
    const sinal = ordemEfetiva.inv ? -1 : 1;
    r.sort((a, b) => sinal * cmp(a, b, ctx) || a.c.nome.localeCompare(b.c.nome));
    if (agrupar) r.sort((a, b) => (a.c.owner_nome ?? "").localeCompare(b.c.owner_nome ?? ""));
    return r;
  }, [q.data, busca, ordemEfetiva.id, ordemEfetiva.inv, agrupar, usoMap, priMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const nSemUso = (q.data ?? []).filter((l) => usoMap.get(l.c.key)?.status === "sem_uso").length;
  const total = linhas.reduce((s, l) => s + (l.mrr ?? 0), 0);
  const pag = agrupar ? linhas : linhas.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
  const grupos = useMemo(() => {
    const m = new Map<string, { n: number; valor: number }>();
    for (const l of linhas) {
      const k = l.c.owner_nome ?? "—";
      const v = m.get(k) ?? { n: 0, valor: 0 };
      v.n++;
      v.valor += l.mrr ?? 0;
      m.set(k, v);
    }
    return m;
  }, [linhas]);
  // P0 (auditoria funcional, 30/11/2026): Kanban agrupa pela etapa real do Pipedrive (stage_id),
  // não mais pelo status interno do diagnóstico — ver carteira-kanban.ts.
  const kanban = useMemo(() => agruparPorEtapaPipeline(linhas), [linhas]);
  // P1: "Próximas ações" reaproveita o mesmo motor de prioridade já calculado (priMap) sobre as
  // linhas já filtradas pela tela — nenhuma consulta nova, nenhum motor duplicado.
  const filaPrioridade = useMemo(
    () =>
      ordenarPorPrioridade(
        linhas
          .map((l) => ({ l, pri: priMap.get(l.c.key) }))
          .filter((x): x is { l: LinhaCarteira; pri: PriOp } => !!x.pri && x.pri.pontos > 0),
      ),
    [linhas, priMap],
  );

  const ordenar = (id: string) => setOrdem((o) => ({ id, inv: o.id === id ? !o.inv : false }));
  const modoExtra = modo === "radar" || modo === "oportunidades";

  return (
    <>
      <Titulo
        titulo="Carteira de clientes"
        sub={
          modoExtra
            ? undefined
            : `${linhas.length} cliente(s)${fin && linhas.length ? ` · ${moeda(total)} em valor registrado no Pipedrive` : ""}`
        }
        acao={
          busca.visao === "sem_uso" ? undefined : (
            <>
              <div
                role="group"
                aria-label="Modo de visualização"
                data-tour="modos-carteira"
                className="grid w-full min-w-0 grid-cols-2 items-center rounded-lg border bg-card p-0.5 text-sm lg:inline-flex lg:h-9 lg:w-auto"
              >
                <button
                  type="button"
                  aria-pressed={modo === "lista"}
                  onClick={() => alternarModo("lista")}
                  className={cx(
                    "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5",
                    modo === "lista" ? "bg-primary-soft text-primary" : "text-muted-foreground",
                  )}
                >
                  <List className="h-4 w-4" /> Lista
                </button>
                <button
                  type="button"
                  aria-pressed={modo === "kanban"}
                  onClick={() => alternarModo("kanban")}
                  className={cx(
                    "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5",
                    modo === "kanban" ? "bg-primary-soft text-primary" : "text-muted-foreground",
                  )}
                >
                  <LayoutGrid className="h-4 w-4" /> Kanban
                </button>
                <button
                  type="button"
                  aria-pressed={modo === "radar"}
                  onClick={() => alternarModo("radar")}
                  className={cx(
                    "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5",
                    modo === "radar" ? "bg-primary-soft text-primary" : "text-muted-foreground",
                  )}
                >
                  <Bell className="h-4 w-4" /> Radar
                </button>
                <button
                  type="button"
                  aria-pressed={modo === "oportunidades"}
                  onClick={() => alternarModo("oportunidades")}
                  className={cx(
                    "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5",
                    modo === "oportunidades"
                      ? "bg-primary-soft text-primary"
                      : "text-muted-foreground",
                  )}
                >
                  <ClipboardList className="h-4 w-4" /> Oportunidades
                </button>
                <button
                  type="button"
                  aria-pressed={modo === "proximas_acoes"}
                  onClick={() => alternarModo("proximas_acoes")}
                  className={cx(
                    "col-span-2 inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-2.5 lg:col-span-1",
                    modo === "proximas_acoes"
                      ? "bg-primary-soft text-primary"
                      : "text-muted-foreground",
                  )}
                >
                  <ListTodo className="h-4 w-4" /> Próximas ações
                </button>
              </div>
              {modo === "lista" && (
                <button
                  type="button"
                  onClick={() => setAgrupar(!agrupar)}
                  aria-pressed={agrupar}
                  className={cx(
                    "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm",
                    agrupar
                      ? "border-primary bg-primary-soft text-primary"
                      : "bg-card hover:border-primary/40",
                  )}
                >
                  <Layers className="h-4 w-4" /> Agrupar por responsável
                </button>
              )}
              {modo === "lista" && (
                <DropdownMenu>
                  <DropdownMenuTrigger className="inline-flex h-9 items-center gap-2 rounded-lg border bg-card px-3 text-sm hover:border-primary/40">
                    <Columns3 className="h-4 w-4" /> Colunas
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel>Colunas visíveis</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {COLUNAS.filter((c) => !c.fixa && (!c.fin || fin)).map((c) => (
                      <DropdownMenuCheckboxItem
                        key={c.id}
                        checked={visiveis.includes(c.id)}
                        onCheckedChange={() => alternarCol(c.id)}
                        onSelect={(e) => e.preventDefault()}
                      >
                        {c.rotulo}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </>
          )
        }
      />
      {!modoExtra && (
        <div className="dcs-tabela mb-4 border-b" role="tablist" aria-label="Visões da carteira">
          <div className="flex min-w-max gap-1" data-tour="aba-semuso">
            {(
              [
                [undefined, "Todos os clientes"],
                ["sem_uso", `Contas sem utilização (${nSemUso})`],
              ] as const
            ).map(([v, r]) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={busca.visao === v}
                onClick={() => set({ visao: v })}
                className={cx(
                  "-mb-px border-b-2 px-3 py-2 text-sm",
                  busca.visao === v
                    ? "border-primary font-medium text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      )}
      {modo === "radar" ? (
        <Alertas semTitulo />
      ) : modo === "oportunidades" ? (
        <Planos semTitulo />
      ) : busca.visao === "sem_uso" ? (
        <ContasSemUso
          linhas={q.data ?? []}
          uso={usoMap}
          fin={fin}
          carregando={q.isLoading || util.isLoading}
        />
      ) : (
        <>
          <div
            data-tour="filtros-carteira"
            className="mb-4 grid grid-cols-2 gap-3 rounded-xl border bg-card p-3 shadow-[var(--glow-sm)] md:grid-cols-3 xl:grid-cols-6"
          >
            <label className="col-span-2 flex flex-col gap-1 text-xs font-medium text-muted-foreground md:col-span-1 xl:col-span-2">
              Cliente ou código
              <span className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4" />
                <input
                  defaultValue={busca.q ?? ""}
                  onChange={(e) => set({ q: e.target.value || undefined })}
                  placeholder="Buscar"
                  className="h-9 w-full rounded-lg border bg-card pl-8 pr-2 text-sm font-normal text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </span>
            </label>
            <Seletor
              rotulo="Responsável"
              valor={busca.responsavel}
              opcoes={responsaveis}
              onChange={(v) => set({ responsavel: v || undefined })}
            />
            <Seletor
              rotulo="Analista"
              valor={busca.analista}
              opcoes={analistas}
              onChange={(v) => set({ analista: v || undefined })}
            />
            <Seletor
              rotulo="Status"
              valor={busca.status ?? ""}
              opcoes={
                [
                  ["aguardando", "Aguardando análise"],
                  ["em_andamento", "Em análise"],
                  ["concluido", "Concluída"],
                  ["concluido_pendencias", "Concluída com pendências"],
                ] as const
              }
              onChange={(v) => set({ status: (v || undefined) as StatusAnalise | undefined })}
            />
            <Seletor
              rotulo="Cobertura"
              valor={busca.cobertura ?? ""}
              opcoes={
                [
                  ["ok", "Em dia"],
                  ["atencao", "Atenção"],
                  ["pendente", "Pendente"],
                  ["critico", "Crítico"],
                  ["sem_registro", "Sem registro"],
                  ["indisp", "Indisponível"],
                ] as const
              }
              onChange={(v) => set({ cobertura: (v || undefined) as StatusCobertura | undefined })}
            />
            <Seletor
              rotulo="Utilização"
              valor={busca.uso ?? ""}
              opcoes={
                [
                  ["nao_verificado", "Não verificado"],
                  ["em_uso", "Em utilização"],
                  ["sem_uso", "Sem utilização"],
                ] as const
              }
              onChange={(v) => set({ uso: (v || undefined) as Busca["uso"] })}
            />
            <Seletor
              rotulo="Segmento"
              valor={busca.segmento ?? ""}
              opcoes={
                [
                  ["ecommerce", "E-commerce"],
                  ["geral", "Geral"],
                ] as const
              }
              onChange={(v) => set({ segmento: (v || undefined) as Segmento | undefined })}
            />
            <Seletor
              rotulo="Último contato efetivo"
              valor={busca.contato ?? ""}
              opcoes={FAIXAS_CONTATO}
              onChange={(v) =>
                set({ contato: (v || undefined) as FaixaContato | undefined, contatoDe: undefined, contatoAte: undefined })
              }
            />
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Contato efetivo de
              <input
                type="date"
                value={busca.contatoDe ?? ""}
                onChange={(e) =>
                  set({ contatoDe: e.target.value || undefined, contato: undefined })
                }
                className="h-9 rounded-lg border bg-card px-2 text-sm font-normal text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              até
              <input
                type="date"
                value={busca.contatoAte ?? ""}
                onChange={(e) =>
                  set({ contatoAte: e.target.value || undefined, contato: undefined })
                }
                className="h-9 rounded-lg border bg-card px-2 text-sm font-normal text-foreground"
              />
            </label>
            <label className="col-span-full flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={!!busca.inativos}
                onChange={(e) => set({ inativos: e.target.checked || undefined })}
                className="accent-[var(--primary)]"
              />
              Incluir clientes inativos
            </label>
          </div>
          <Estado
            carregando={q.isLoading || (modo === "kanban" && conf.isLoading)}
            erro={q.error}
            vazio={!q.isLoading && !linhas.length && "Nenhum cliente encontrado com esses filtros."}
          >
            {modo === "kanban" ? (
              conf.data?.cfg && (
                <KanbanCarteira
                  linhas={kanban}
                  cfg={conf.data.cfg}
                  fin={fin}
                  abrirPreview={setPreview}
                />
              )
            ) : modo === "proximas_acoes" ? (
              <ProximasAcoes fila={filaPrioridade} />
            ) : (
              <>
                {admin && sel.size > 0 && (
                  <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary-soft/40 p-3 text-sm">
                    <span className="font-medium">{sel.size} cliente(s) selecionado(s)</span>
                    <select
                      aria-label="Analista de destino"
                      value={destino}
                      onChange={(e) => setDestino(e.target.value)}
                      className="h-8 rounded-lg border bg-card px-2 text-sm"
                    >
                      <option value="">Atribuir a…</option>
                      {destinos.data.map((u) => (
                        <option key={u.user_id} value={u.user_id}>
                          {u.nome || u.email}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!destino || lote}
                      onClick={() => void atribuirLote()}
                      className="h-8 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                    >
                      {lote ? "Atribuindo…" : `Atribuir ${sel.size} análise(s)`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSel(new Set())}
                      className="h-8 rounded-lg border px-3 text-xs"
                    >
                      Limpar seleção
                    </button>
                    <span className="text-xs text-muted-foreground">
                      Só clientes aguardando análise e em utilização podem ser atribuídos em lote.
                    </span>
                  </div>
                )}
                <div className="dcs-tabela max-h-[calc(100dvh-220px)] rounded-xl border bg-card shadow-[var(--glow-sm)]">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        {admin && (
                          <th scope="col" className="w-8 border-b px-2 py-2.5">
                            <input
                              type="checkbox"
                              aria-label="Selecionar clientes aguardando análise nesta página"
                              className="h-4 w-4 accent-[var(--primary)]"
                              checked={
                                pag.some(selecionavel) &&
                                pag.filter(selecionavel).every((l) => sel.has(l.c.key))
                              }
                              onChange={(e) => {
                                const n = new Set(sel);
                                for (const l of pag.filter(selecionavel)) {
                                  if (e.target.checked) n.add(l.c.key);
                                  else n.delete(l.c.key);
                                }
                                setSel(n);
                              }}
                            />
                          </th>
                        )}
                        {cols.map((c) => (
                          <th
                            key={c.id}
                            scope="col"
                            aria-sort={
                              ordemEfetiva.id === c.id
                                ? ordemEfetiva.inv
                                  ? "descending"
                                  : "ascending"
                                : undefined
                            }
                            className={cx(
                              "whitespace-nowrap border-b px-3 py-2.5 text-xs font-semibold text-muted-foreground",
                              c.direita ? "text-right" : "text-left",
                              c.id === "acoes" &&
                                "right-0 z-20 shadow-[-8px_0_8px_-8px_rgb(16_24_40/0.12)]",
                            )}
                          >
                            {c.ordem ? (
                              <button
                                type="button"
                                onClick={() => ordenar(c.id)}
                                className="inline-flex items-center gap-1 hover:text-foreground"
                              >
                                {c.rotulo}
                                {ordemEfetiva.id === c.id &&
                                  (ordemEfetiva.inv ? (
                                    <ArrowUp className="h-3 w-3" />
                                  ) : (
                                    <ArrowDown className="h-3 w-3" />
                                  ))}
                              </button>
                            ) : (
                              c.rotulo
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody data-tour="acoes-linha">
                      {pag.map((l, i) => {
                        const grupo = l.c.owner_nome ?? "—";
                        const novo =
                          agrupar && (i === 0 || (pag[i - 1]!.c.owner_nome ?? "—") !== grupo);
                        const g = grupos.get(grupo);
                        return (
                          <FragmentoGrupo key={l.c.key}>
                            {novo && (
                              <tr className="bg-surface-2">
                                <td
                                  colSpan={cols.length + (admin ? 1 : 0)}
                                  className="border-t px-3 py-2 text-xs font-semibold"
                                >
                                  {grupo} · {g?.n} cliente(s)
                                  {fin ? ` · ${moeda(g?.valor ?? 0)}` : ""}
                                </td>
                              </tr>
                            )}
                            <tr className={cx("hover:bg-surface-2", !l.c.ativo && "opacity-60")}>
                              {admin && (
                                <td className="border-t px-2 py-2.5">
                                  {selecionavel(l) && (
                                    <input
                                      type="checkbox"
                                      aria-label={`Selecionar ${l.c.nome}`}
                                      className="h-4 w-4 accent-[var(--primary)]"
                                      checked={sel.has(l.c.key)}
                                      onChange={(e) => {
                                        const n = new Set(sel);
                                        if (e.target.checked) n.add(l.c.key);
                                        else n.delete(l.c.key);
                                        setSel(n);
                                      }}
                                    />
                                  )}
                                </td>
                              )}
                              {cols.map((c) => (
                                <td
                                  key={c.id}
                                  className={cx(
                                    "border-t px-3 py-2.5",
                                    c.direita && "text-right tabular-nums",
                                    c.id === "cliente" ? "min-w-[220px]" : "whitespace-nowrap",
                                    c.id === "acoes" &&
                                      "sticky right-0 z-10 bg-card shadow-[-8px_0_8px_-8px_rgb(16_24_40/0.12)]",
                                  )}
                                >
                                  {c.celula(l, ctx)}
                                </td>
                              ))}
                            </tr>
                          </FragmentoGrupo>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!agrupar && linhas.length > POR_PAGINA && (
                  <div className="mt-3 flex items-center justify-end gap-2 text-sm">
                    <button
                      type="button"
                      disabled={!pagina}
                      onClick={() => setPagina(pagina - 1)}
                      className="h-8 rounded-lg border bg-card px-3 disabled:opacity-50"
                    >
                      Anterior
                    </button>
                    <span className="text-muted-foreground">
                      Página {pagina + 1} de {Math.ceil(linhas.length / POR_PAGINA)}
                    </span>
                    <button
                      type="button"
                      disabled={(pagina + 1) * POR_PAGINA >= linhas.length}
                      onClick={() => setPagina(pagina + 1)}
                      className="h-8 rounded-lg border bg-card px-3 disabled:opacity-50"
                    >
                      Próxima
                    </button>
                  </div>
                )}
              </>
            )}
          </Estado>
        </>
      )}
      <PainelCliente360
        clienteKey={preview}
        fechar={() => setPreview(null)}
        fin={fin}
        devolverFoco={() => gatilhoPreview.current}
      />
    </>
  );
}
const FragmentoGrupo = ({ children }: { children: ReactNode }) => <>{children}</>;

/**
 * P1 (auditoria funcional, 30/11/2026): "Próximas ações" como modo da Carteira — antes vivia só
 * na Visão geral ("Próximas ações recomendadas", Hoje.tsx). Reaproveita integralmente o mesmo
 * motor de prioridade (ordenarPorPrioridade) e o mesmo item de lista (ItemPrioridade); respeita
 * os filtros ativos da Carteira, porque recebe a fila já calculada a partir de `linhas` filtradas.
 */
function ProximasAcoes({ fila }: { fila: { l: LinhaCarteira; pri: PriOp }[] }) {
  if (!fila.length)
    return (
      <p className="rounded-lg bg-surface-2 p-3 text-sm text-muted-foreground">
        Nada exige intervenção agora com os filtros atuais. Itens aparecem aqui quando há revisão
        vencida, contato atrasado, ação crítica ou atrasada, análise parada ou conta sem uso a
        revisar.
      </p>
    );
  return (
    <ul className="divide-y rounded-xl border bg-card shadow-[var(--glow-sm)]">
      {fila.map(({ l, pri }) => (
        <ItemPrioridade key={l.c.key} l={l} pri={pri} />
      ))}
    </ul>
  );
}

/**
 * D46 (25/11/2026), corrigido em 30/11/2026: board por etapa REAL do negócio no Pipedrive
 * (stage_id), na ordem real do funil. Correção adicional (auditoria funcional, P0): o Kanban
 * quebrava em grade (1/2/4 colunas por linha conforme a largura), o que não é um Kanban de
 * verdade — colunas ficavam fora de ordem visual e a rolagem virava a página inteira para baixo.
 * Agora é uma faixa horizontal única (flex, sem quebra de linha), com rolagem só dentro do board,
 * colunas de largura fixa e consistente, igual em desktop/tablet/mobile.
 */
function KanbanCarteira({
  linhas,
  cfg,
  fin,
  abrirPreview,
}: {
  linhas: Map<number, LinhaCarteira[]>;
  cfg: M.Config;
  fin: boolean;
  abrirPreview: (key: string) => void;
}) {
  const colunas = colunasKanbanPipeline(cfg);
  return (
    <div
      role="list"
      aria-label="Etapas do pipeline"
      className="flex gap-3 overflow-x-auto overflow-y-hidden pb-2"
    >
      {colunas.map((col) => {
        const ls = linhas.get(col.id) ?? [];
        return (
          <div
            key={col.id}
            role="listitem"
            className="flex w-[280px] shrink-0 flex-col rounded-xl border bg-card"
          >
            <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
              <span className="truncate text-sm font-semibold" title={col.rotulo}>
                {col.rotulo}
              </span>
              <span className="shrink-0 rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                {ls.length}
              </span>
            </div>
            <div className="flex max-h-[calc(100dvh-340px)] flex-col gap-2 overflow-y-auto p-2">
              {ls.length ? (
                ls.map((l) => (
                  <div
                    key={l.c.key}
                    className="group relative rounded-lg border bg-card p-2.5 text-sm shadow-[var(--glow-sm)] hover:border-primary/40"
                  >
                    <button
                      type="button"
                      onClick={() => abrirPreview(l.c.key)}
                      title="Visualização rápida"
                      aria-label={`Visualização rápida de ${l.c.nome}`}
                      className="absolute right-2 top-2 text-muted-foreground opacity-0 hover:text-primary group-hover:opacity-100"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    <Link to="/dcs/cliente/$key" params={{ key: l.c.key }} className="block pr-5">
                      <p className="truncate font-medium">{l.c.nome}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {l.c.owner_nome ?? "Sem responsável"}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <SeloAnalise s={l.status} />
                        <SeloCobertura k={l.cobStatus.k} />
                        {l.maxPrioridade && <SeloPrioridade p={l.maxPrioridade} />}
                        {l.diag?.status === "concluido" && <Indice valor={l.diag.indice} />}
                        {fin && l.mrr != null && (
                          <span className="text-xs text-muted-foreground">{moeda(l.mrr)}</span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                        {l.acoesAbertas > 0 && (
                          <span className={cx(l.acoesAtrasadas > 0 && "font-medium text-red-700")}>
                            {l.acoesAbertas} ação(ões){l.acoesAtrasadas > 0 ? ` · ${l.acoesAtrasadas} atrasada(s)` : ""}
                          </span>
                        )}
                        {l.cob?.proximo?.date && (
                          <span>Próximo contato: {dataBR(l.cob.proximo.date)}</span>
                        )}
                      </div>
                    </Link>
                  </div>
                ))
              ) : (
                <p className="px-1 py-6 text-center text-xs text-muted-foreground">
                  Nenhum cliente nesta etapa.
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Filtro({
  valor,
  onChange,
  opcoes,
}: {
  valor: string;
  onChange: (v: string) => void;
  opcoes: [string, string][];
}) {
  return (
    <select
      value={valor}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 rounded-lg border bg-card px-2 text-sm"
    >
      {opcoes.map(([v, r]) => (
        <option key={v} value={v}>
          {r}
        </option>
      ))}
    </select>
  );
}

const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/**
 * Etapa 6 (redesenho, 28/11/2026): painel lateral rápido do Cliente 360, aberto pela Carteira
 * (Lista ou Kanban) sem navegar para fora. Mostra leitura essencial e ações básicas; não duplica
 * a ficha inteira — para diagnóstico, plano de ação completo, relacionamento etc., o link "Abrir
 * ficha completa" continua sendo o caminho certo.
 */
function PainelCliente360({
  clienteKey,
  fechar,
  fin,
  devolverFoco,
}: {
  clienteKey: string | null;
  fechar: () => void;
  fin: boolean;
  devolverFoco?: () => HTMLElement | null;
}) {
  const q = useCliente(clienteKey ?? "");
  const dados = clienteKey ? q.data : undefined;
  const acoesAbertas = (dados?.acoes ?? []).filter(
    (a) => !a.obsoleta && !["implementado", "nao_aprovado"].includes(a.status),
  );
  return (
    <Sheet open={!!clienteKey} onOpenChange={(o) => !o && fechar()}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto sm:max-w-md"
        onCloseAutoFocus={(e) => {
          const alvo = devolverFoco?.();
          if (alvo?.isConnected) {
            e.preventDefault();
            alvo.focus();
          }
        }}
      >
        {!clienteKey ? null : q.isLoading ? (
          <p className="mt-6 text-sm text-muted-foreground">Carregando…</p>
        ) : !dados?.cliente ? (
          <p className="mt-6 text-sm text-muted-foreground">Cliente não encontrado.</p>
        ) : (
          <div className="mt-2 space-y-4">
            <div>
              <SheetTitle className="pr-6 text-base">{dados.cliente.nome}</SheetTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                {dados.cliente.owner_nome ?? "Sem responsável"} ·{" "}
                {(A.STAGES as Record<number, string>)[dados.cliente.stage_id]?.trim()}
                {dados.cliente.codigo && ` · Código ${dados.cliente.codigo}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/dcs/cliente/$key"
                params={{ key: clienteKey }}
                onClick={fechar}
                className="inline-flex h-9 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
              >
                Abrir ficha completa →
              </Link>
              <a
                href={pipedriveDeal(dados.cliente.deal_id)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm hover:border-primary"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Pipedrive
              </a>
            </div>
            <dl className="grid grid-cols-2 gap-3 rounded-lg bg-surface-2 p-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Índice</dt>
                <dd className="mt-0.5">
                  {dados.diagnosticos[0]?.status === "concluido" ? (
                    <Indice valor={dados.diagnosticos[0].indice} />
                  ) : (
                    <span className="text-muted-foreground">
                      {dados.diagnosticos[0] ? "Em análise" : "Sem diagnóstico"}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Valor</dt>
                <dd className="mt-0.5 font-medium">{fin ? moeda(dados.mrr) : "Restrito"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Último contato</dt>
                <dd className="mt-0.5 font-medium">
                  {dataBR(dados.cobertura?.data_contato_efetivo)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Próximo contato</dt>
                <dd className="mt-0.5 font-medium">{dataBR(dados.cobertura?.proximo?.date)}</dd>
              </div>
            </dl>
            <div>
              <h3 className="mb-1.5 text-sm font-semibold">
                Oportunidades em aberto ({acoesAbertas.length})
              </h3>
              {acoesAbertas.length ? (
                <ul className="space-y-1.5 text-sm">
                  {acoesAbertas.slice(0, 3).map((a) => (
                    <li key={a.id} className="flex items-start gap-1.5">
                      <SeloPrioridade p={a.prioridade} />
                      <span className="min-w-0 truncate">{a.acao}</span>
                    </li>
                  ))}
                  {acoesAbertas.length > 3 && (
                    <li className="text-xs text-muted-foreground">
                      e mais {acoesAbertas.length - 3}…
                    </li>
                  )}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nenhuma ação em aberto.</p>
              )}
            </div>
            {dados.riscos.length > 0 && (
              <div>
                <h3 className="mb-1.5 text-sm font-semibold">Riscos ({dados.riscos.length})</h3>
                <ul className="space-y-1.5 text-sm">
                  {dados.riscos.slice(0, 3).map((r) => (
                    <li key={r.id}>
                      <Selo tom={TIPO_ALERTA[r.tipo][1]}>{TIPO_ALERTA[r.tipo][0]}</Selo>
                      <p className="mt-0.5 text-xs text-muted-foreground">{detalheAlerta(r)}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="border-t pt-3">
              <AcoesAnalise
                clienteKey={clienteKey}
                clienteNome={dados.cliente.nome}
                ativo={dados.cliente.ativo}
                status={
                  !dados.diagnosticos[0]
                    ? "aguardando"
                    : dados.diagnosticos[0].status === "em_analise"
                      ? "em_andamento"
                      : "concluido"
                }
                diag={dados.diagnosticos[0] ?? null}
                aoAbrirAba={() => {
                  fechar();
                }}
                utilizacao={{ atual: null, ownerId: dados.cliente.owner_id, mrr: dados.mrr }}
              />
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Visão "Contas sem utilização" (§10): fila de monitoramento ordenada por urgência da revisão. */
function ContasSemUso({
  linhas,
  uso,
  fin,
  carregando,
}: {
  linhas: LinhaCarteira[];
  uso: Map<string, DcsUtilizacao>;
  fin: boolean;
  carregando: boolean;
}) {
  const hoje = hojeSP();
  const nomes = useAnalistas();
  const [rev, setRev] = useState<LinhaCarteira | null>(null);
  const [acomp, setAcomp] = useState<"" | Exclude<SU.StatusAcomp, null>>("");
  const lista = useMemo(
    () =>
      linhas
        .map((l) => ({ l, u: uso.get(l.c.key) }))
        .filter((x): x is { l: LinhaCarteira; u: DcsUtilizacao } => x.u?.status === "sem_uso")
        .filter((x) => !acomp || SU.acompanhamento(x.u, hoje) === acomp)
        .sort((a, b) =>
          (a.u.proxima_revisao ?? "9999").localeCompare(b.u.proxima_revisao ?? "9999"),
        ),
    [linhas, uso, acomp, hoje],
  );
  const k = SU.indicadores(
    linhas.map((l) => ({
      key: l.c.key,
      ownerId: l.c.owner_id,
      ownerNome: l.c.owner_nome,
      mrr: l.mrr,
      u: uso.get(l.c.key) ?? null,
      diag: l.diag,
    })),
    hoje,
  );
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        {(
          [
            ["Sem utilização", `${k.semUso.n}`, `${k.semUso.pct ?? 0}% de ${k.semUso.de} clientes`],
            ["Revisão vencida", `${k.vencidas}`, "precisam de acompanhamento"],
            ["Em retomada", `${k.retomando}`, "retomaram parcialmente"],
            ["Recuperadas", `${k.recuperadas}`, "nos últimos 90 dias"],
            [
              "Acompanhadas no prazo",
              k.acompanhadasNoPrazo.pct == null ? "—" : `${k.acompanhadasNoPrazo.pct}%`,
              `${k.acompanhadasNoPrazo.n} de ${k.acompanhadasNoPrazo.de}`,
            ],
            ...(fin
              ? [
                  [
                    "Valor associado",
                    moeda(k.valor),
                    k.valorParcial ? "parcial (valores restritos)" : "no Pipedrive",
                  ] as const,
                ]
              : []),
          ] as const
        ).map(([r, v, d]) => (
          <div key={r} className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">{r}</p>
            <p className="text-xl font-semibold tabular-nums">{v}</p>
            <p className="text-[11px] text-muted-foreground">{d}</p>
          </div>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Seletor
          rotulo="Acompanhamento"
          valor={acomp}
          opcoes={(Object.keys(SU.ROTULO_ACOMP) as Exclude<SU.StatusAcomp, null>[])
            .filter((x) => x !== "retomada")
            .map((x) => [x, SU.ROTULO_ACOMP[x]] as const)}
          onChange={(v) => setAcomp(v as typeof acomp)}
        />
      </div>
      <Estado
        carregando={carregando}
        vazio={!carregando && !lista.length && "Nenhuma conta sem utilização com esses filtros."}
      >
        <div className="dcs-tabela overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Cliente</th>
                <th className="px-3 py-2">Responsável de CS</th>
                {fin && <th className="px-3 py-2 text-right">Valor</th>}
                <th className="px-3 py-2">Última utilização</th>
                <th className="px-3 py-2 text-right">Dias sem uso</th>
                <th className="px-3 py-2">Motivo</th>
                <th className="px-3 py-2">Último acompanhamento</th>
                <th className="px-3 py-2">Próxima revisão</th>
                <th className="px-3 py-2 text-right">Dias até a revisão</th>
                <th className="px-3 py-2">Ação de retomada</th>
                <th className="px-3 py-2">Acompanhamento</th>
                <th className="sticky right-0 bg-surface-2 px-3 py-2 shadow-[-8px_0_8px_-8px_rgb(16_24_40/0.12)]">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.map(({ l, u }) => {
                const ate = SU.diasEntre(hoje, u.proxima_revisao ?? hoje);
                return (
                  <tr key={l.c.key} className="border-t align-top">
                    <td className="px-3 py-2">
                      <Link
                        to="/dcs/cliente/$key"
                        params={{ key: l.c.key }}
                        className="font-medium hover:text-primary"
                      >
                        {l.c.nome}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{l.c.owner_nome ?? "—"}</td>
                    {fin && <td className="px-3 py-2 text-right tabular-nums">{moeda(l.mrr)}</td>}
                    <td className="px-3 py-2">
                      {u.ultima_utilizacao ? dataBR(u.ultima_utilizacao) : "Desconhecida"}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {SU.diasEntre(u.ultima_utilizacao, hoje) ?? "—"}
                    </td>
                    <td className="px-3 py-2">{u.motivo}</td>
                    <td className="px-3 py-2 text-xs">
                      {dataBR(u.ultimo_acompanhamento)}
                      {u.responsavel_id && (
                        <span className="block text-muted-foreground">
                          {nomes.data?.get(u.responsavel_id)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">{dataBR(u.proxima_revisao)}</td>
                    <td
                      className={cx(
                        "px-3 py-2 text-right tabular-nums",
                        ate != null && ate < 0 && "font-medium text-red-700",
                      )}
                    >
                      {ate ?? "—"}
                    </td>
                    <td className="max-w-[220px] px-3 py-2 text-xs">{u.acao_retomada || "—"}</td>
                    <td className="px-3 py-2">
                      <SeloAcompanhamento s={SU.acompanhamento(u, hoje)} />
                    </td>
                    <td className="sticky right-0 whitespace-nowrap bg-card px-3 py-2 text-right shadow-[-8px_0_8px_-8px_rgb(16_24_40/0.12)]">
                      <button
                        type="button"
                        onClick={() => setRev(l)}
                        className="mr-1 h-8 rounded-lg border bg-card px-2.5 text-xs font-medium hover:border-primary hover:text-primary"
                      >
                        Revisar
                      </button>
                      <a
                        href={pipedriveDeal(l.c.deal_id)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Abrir ${l.c.nome} no Pipedrive`}
                        className="inline-grid h-8 w-8 place-items-center rounded-lg border bg-card align-middle hover:border-primary"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Estado>
      <Sheet open={!!rev} onOpenChange={(o) => !o && setRev(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          <SheetTitle className="pr-6 text-base">Revisar utilização · {rev?.c.nome}</SheetTitle>
          {rev && uso.get(rev.c.key) && (
            <div className="mt-4">
              <p className="mb-3 text-sm text-muted-foreground">
                Motivo: {uso.get(rev.c.key)?.motivo}. Próxima revisão prevista:{" "}
                {dataBR(uso.get(rev.c.key)?.proxima_revisao)}.
              </p>
              <RevisaoRapida
                cliente={{
                  key: rev.c.key,
                  ownerId: rev.c.owner_id,
                  mrr: rev.mrr,
                  criticidade: criticidadeDe(rev.maxPrioridade),
                }}
                atual={uso.get(rev.c.key)!}
                aoConcluir={() => setRev(null)}
              />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
