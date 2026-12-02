import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import * as M from "@/lib/dcs/motor";
import * as RV from "@/lib/dcs/revisao";
import { useAuth } from "@/lib/auth";
import type { DcsAcao, DcsDiagnostico } from "@/lib/dcs/db";
import { ehConflito, mensagemErro } from "@/lib/dcs/db";
import {
  concluirAnalise,
  useAnalistas,
  hojeSP,
  salvarDiagnostico,
  toDiag,
  type ConteudoDiag,
} from "@/lib/dcs/dados";
import { cx, Indice, Painel, SeloPrioridade } from "./ui";
import { ComDica, Dica } from "./Ajuda";

const A = M.artefato;
type Item = {
  key: string;
  l: string;
  q: string;
  cat: string;
  e?: number;
  subs: string[];
  needs: string | null;
  subsAlways: boolean;
  matrix: boolean;
  p: M.Prioridade;
  parent?: string;
};
type Cat = { id: string; name: string; short: string };
const CATS = A.CATS as unknown as Cat[];
const ITEM = A.ITEM_BY as unknown as Record<string, Item>;
const MAINS_BY_CAT = A.MAINS_BY_CAT as unknown as Record<string, Item[]>;
const ESTADOS: [M.Estado, string, string][] = [
  ["funcional", "OK", "Configurado e funcional"],
  ["melhoria", "Melhorar", "Configurado, mas precisa de melhoria"],
  ["nao_funciona", "Falha", "Configurado, mas não está funcionando"],
  ["nao_impl", "Ausente", "Não implementado"],
  ["na", "N/A", "Não se aplica"],
];
/** P1 (refinamento final do questionário, 01/12/2026): metodologia v3 — só OK/Pendente/N-A.
 * "Pendente" grava o mesmo valor que "Falha" já gravava ("nao_funciona") — nenhuma mudança no
 * cálculo do índice, só menos botões. Respostas antigas em "Melhorar"/"Ausente" nunca são
 * convertidas; continuam no banco e aparecem como "herdado" quando não baterem com nenhum botão. */
const ESTADOS_V3: [M.Estado, string, string][] = [
  ["funcional", "OK", "Configurado e funcional"],
  ["nao_funciona", "Pendente", "Precisa de atenção"],
  ["na", "N/A", "Não se aplica"],
];
const CHAVES_V3 = new Set(ESTADOS_V3.map(([k]) => k));
/** Etapa 8 (redesenho, 28/11/2026): estados que, por definição da metodologia, pedem alguma nota
 * de contexto (observação/evidência/recomendação) — usado só para abrir os Detalhes
 * automaticamente, nunca para esconder algo ou bloquear o salvamento. */
const PRECISA_DETALHE: M.Estado[] = ["melhoria", "nao_funciona", "nao_impl"];
const COR: Record<string, string> = {
  funcional: "bg-emerald-700 text-white border-emerald-700",
  melhoria: "bg-amber-500 text-white border-amber-500",
  nao_funciona: "bg-red-600 text-white border-red-600",
  nao_impl: "bg-slate-700 text-white border-slate-700",
  na: "bg-slate-300 text-slate-800 border-slate-300",
};
const ROTULO_ESTADO: Record<string, string> = Object.fromEntries([
  ...ESTADOS.map(([k, r]) => [k, r]),
  ["nao_analisado", "Não analisado"],
]);
type Salvamento = "salvo" | "pendente" | "salvando" | "erro" | "conflito";

export function EditorDiagnostico(props: {
  diag: DcsDiagnostico;
  cfg: M.Config;
  editavel: boolean;
  cliente: { nome: string; owner_nome: string | null };
  analistaNome: string;
  acoes: DcsAcao[];
  anterior?: DcsDiagnostico | null;
  onMudou: () => void;
}) {
  const { diag, cfg, editavel } = props;
  const eu = useAuth().session?.user.id ?? null;
  const antes = props.anterior?.itens as Record<string, M.ItemResp> | undefined;
  const [soAtencao, setSoAtencao] = useState(false);
  // Transição segura (D27, estendida em 01/12/2026 — refinamento final do questionário): análise
  // em andamento passa para a metodologia mais recente (v3) ao ser aberta por quem pode editar,
  // preservando todos os dados (rel/jan, métricas antigas e respostas de ciclos anteriores).
  const migrar =
    editavel && diag.status === "em_analise" && diag.meta?.["metodologia"] !== M.METODOLOGIA_V3;
  const [conteudo, setConteudo] = useState<ConteudoDiag>(() => {
    const c = {
      itens: diag.itens ?? {},
      metricas: (diag.metricas as Record<string, unknown>) ?? {},
      resultados: diag.resultados ?? {},
      meta: diag.meta ?? {},
    };
    return migrar ? M.migrarParaV3(c) : c;
  });
  const v3 = conteudo.meta["metodologia"] === M.METODOLOGIA_V3;
  const v2 = v3 || conteudo.meta["metodologia"] === M.METODOLOGIA_V2;
  const versaoAutomacao: "v1" | "v2" | "v3" = v3 ? "v3" : v2 ? "v2" : "v1";
  const [aba, setAba] = useState(CATS[0]!.id);
  const [estado, setEstado] = useState<Salvamento>(migrar ? "pendente" : "salvo");
  const versao = useRef(diag.versao);
  const sujo = useRef(migrar);
  const salvando = useRef(false);
  const atual = useRef(conteudo);
  atual.current = conteudo;

  const salvar = useCallback(async () => {
    if (salvando.current || !sujo.current || !editavel) return;
    salvando.current = true;
    sujo.current = false;
    setEstado("salvando");
    try {
      versao.current = await salvarDiagnostico(diag.id, versao.current, atual.current, cfg);
      setEstado(sujo.current ? "pendente" : "salvo");
    } catch (e) {
      sujo.current = true;
      setEstado(ehConflito(e) ? "conflito" : "erro");
      toast.error(mensagemErro(e));
    } finally {
      salvando.current = false;
    }
  }, [diag.id, cfg, editavel]);

  // Salvamento automático: 1,2 s após a última alteração; nova rodada se houve edição durante o envio.
  useEffect(() => {
    if (estado !== "pendente") return;
    const t = setTimeout(() => void salvar(), 1200);
    return () => clearTimeout(t);
  }, [conteudo, estado, salvar]);
  useEffect(() => {
    const aviso = (e: BeforeUnloadEvent) => {
      if (sujo.current || salvando.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, []);

  // Atalhos: Alt+→ / Alt+← trocam de categoria; Ctrl/Cmd+S salva imediatamente.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        e.preventDefault();
        setAba((a) => {
          const i = CATS.findIndex((c) => c.id === a);
          const n = (i + (e.key === "ArrowRight" ? 1 : CATS.length - 1)) % CATS.length;
          return CATS[n]!.id;
        });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void salvar();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [salvar]);

  const mudar = (f: (c: ConteudoDiag) => ConteudoDiag) => {
    if (!editavel || estado === "conflito") return;
    setConteudo((c) => {
      let n = f(c);
      // Entregabilidade: métricas fora da referência sugerem o estado (o analista pode sobrescrever).
      const patch = M.patchEntregabilidade(toDiag(n), cfg) as Record<string, M.Estado>;
      if (Object.keys(patch).length) {
        const itens = { ...n.itens };
        for (const [k, s] of Object.entries(patch)) itens[k] = { ...itens[k], s, auto: true };
        n = { ...n, itens };
      }
      return n;
    });
    sujo.current = true;
    setEstado("pendente");
  };
  const setItem = (k: string, p: Partial<M.ItemResp>) =>
    mudar((c) => {
      const o = { ...(c.itens[k] ?? {}), ...p };
      if (p.s) delete o.auto;
      const meta = p.s
        ? { ...c.meta, revisao: RV.aoAlterar(RV.lerRevisao(c.meta), k, p.s, antes, eu) }
        : c.meta;
      return { ...c, meta, itens: { ...c.itens, [k]: o } };
    });
  // Revisão incremental: confirma igual, revalida ou "não se aplica mais" (registra data e usuário).
  const revisarItem = (k: string, acao: "igual" | "revalidar" | "nao_aplica") =>
    mudar((c) => {
      const itens =
        acao === "nao_aplica"
          ? { ...c.itens, [k]: { ...(c.itens[k] ?? {}), s: "na" as M.Estado } }
          : c.itens;
      return {
        ...c,
        itens,
        meta: { ...c.meta, revisao: RV.marcar(RV.lerRevisao(c.meta), k, acao, eu) },
      };
    });
  const rev = RV.lerRevisao(conteudo.meta);
  const filtroAtencao = (it: { key: string }) =>
    !soAtencao || RV.precisaAtencao(it.key, conteudo.itens, antes, rev);
  const resumoCat = RV.resumo(
    (MAINS_BY_CAT[aba] ?? []).map((i) => i.key),
    conteudo.itens,
    antes,
    rev,
  );
  const setCheck = (k: string, chk: string, v: "s" | "n" | "") =>
    mudar((c) => {
      const o = { ...(c.itens[k] ?? {}), sub: { ...(c.itens[k]?.sub ?? {}), [chk]: v } };
      const st = M.estadoAutomacao(o, versaoAutomacao);
      if (st) o.s = st;
      const meta = { ...c.meta, revisao: RV.aoAlterar(RV.lerRevisao(c.meta), k, o.s, antes, eu) };
      return { ...c, meta, itens: { ...c.itens, [k]: o } };
    });
  // Confirma de uma vez os itens da matriz que continuam iguais ao ciclo anterior (só os inalterados e ainda sem marca).
  const confirmarMatrizIgual = (keys: string[]) =>
    mudar((c) => {
      let r = RV.lerRevisao(c.meta);
      for (const k of keys)
        if (antes?.[k]?.s && !r[k] && (c.itens[k]?.s ?? "") === antes[k]!.s)
          r = RV.marcar(r, k, "igual", eu);
      return { ...c, meta: { ...c.meta, revisao: r } };
    });
  // Etapa 8 (redesenho): marca de uma vez, como OK, os itens ainda não analisados da categoria
  // atual — ganho rápido para a maioria dos casos ("tudo certo, só preciso anotar as exceções").
  // Nunca sobrescreve um item que já tem resposta; o analista pode trocar qualquer um depois.
  const marcarRestantesComoOk = (keys: string[]) =>
    mudar((c) => {
      const itens = { ...c.itens };
      let meta = c.meta;
      for (const k of keys) {
        if (itens[k]?.s) continue;
        itens[k] = { ...(itens[k] ?? {}), s: "funcional" as M.Estado };
        meta = { ...meta, revisao: RV.aoAlterar(RV.lerRevisao(meta), k, "funcional", antes, eu) };
      }
      return { ...c, meta, itens };
    });

  const d = toDiag(conteudo);
  const sc = useMemo(() => M.calcularIndice(d, cfg), [conteudo, cfg]); // eslint-disable-line react-hooks/exhaustive-deps
  const faixa = M.faixa(sc, cfg);
  const recs = useMemo(() => M.recomendacoes(d, cfg), [conteudo, cfg]); // eslint-disable-line react-hooks/exhaustive-deps
  const pend = useMemo(() => M.pendencias(d, cfg), [conteudo, cfg]); // eslint-disable-line react-hooks/exhaustive-deps
  const catSc = sc.cat as Record<string, { score: number | null; done: number; total: number }>;
  const itensSimples = (MAINS_BY_CAT[aba] ?? []).filter((it) => !it.matrix && filtroAtencao(it));
  const pendentesSemDep = itensSimples.filter(
    (it) => !(it.needs && !A.needsMet(it, conteudo.itens)) && !conteudo.itens[it.key]?.s,
  );

  return (
    <div className="grid gap-5 min-[1600px]:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <nav
          aria-label="Categorias do diagnóstico"
          className="sticky top-16 z-20 -mx-1 mb-3 bg-background/95 px-1 pb-2 pt-2 backdrop-blur"
        >
          <div className="dcs-tabela">
            <div className="flex min-w-max gap-1.5" role="tablist">
              {CATS.map((c, i) => {
                const v = catSc[c.id];
                const pctCat = v?.total ? Math.round((100 * v.done) / v.total) : 0;
                const completa = (v?.total ?? 0) > 0 && pctCat === 100;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={aba === c.id}
                    onClick={() => setAba(c.id)}
                    title={`${c.name} — ${v?.done ?? 0} de ${v?.total ?? 0} analisados${i === 0 ? " (Alt+→ para avançar)" : ""}`}
                    className={cx(
                      "w-[128px] rounded-lg border px-3 py-2 text-left transition-colors",
                      aba === c.id
                        ? "border-primary bg-primary-soft"
                        : "bg-card hover:border-primary/40",
                    )}
                  >
                    <span
                      className={cx(
                        "flex items-center gap-1 truncate text-sm",
                        aba === c.id && "font-medium text-primary",
                      )}
                    >
                      {completa && <CircleCheck className="h-3 w-3 shrink-0 text-emerald-600" />}
                      <span className="truncate">{c.short}</span>
                    </span>
                    <span className="mt-1 flex items-center gap-1.5">
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                        <span
                          className={cx(
                            "block h-full rounded-full",
                            completa ? "bg-emerald-500" : "bg-primary",
                          )}
                          style={{ width: `${pctCat}%` }}
                        />
                      </span>
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        {v?.done ?? 0}/{v?.total ?? 0}
                      </span>
                    </span>
                  </button>
                );
              })}
              {(() => {
                const pendente = CATS.find((c) => {
                  const v = catSc[c.id];
                  return c.id !== aba && (v?.total ?? 0) > (v?.done ?? 0);
                });
                return pendente ? (
                  <button
                    type="button"
                    onClick={() => setAba(pendente.id)}
                    title="Vai para a próxima categoria com itens não analisados"
                    className="flex h-[52px] items-center gap-1 whitespace-nowrap rounded-lg border border-dashed px-3 text-xs text-muted-foreground hover:border-primary hover:text-primary"
                  >
                    Próxima pendente
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                ) : null;
              })()}
            </div>
          </div>
        </nav>
        <Painel
          titulo={CATS.find((c) => c.id === aba)?.name}
          acao={
            <IndicadorSalvamento
              estado={estado}
              editavel={editavel}
              onTentar={() => void salvar()}
            />
          }
        >
          {aba === "ent" &&
            (v3 ? (
              <MetricasV3 conteudo={conteudo} editavel={editavel} mudar={mudar} />
            ) : v2 ? (
              <MetricasV2 conteudo={conteudo} cfg={cfg} editavel={editavel} mudar={mudar} />
            ) : (
              <Metricas conteudo={conteudo} cfg={cfg} editavel={editavel} mudar={mudar} />
            ))}
          {antes && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs">
              <span className="text-muted-foreground">
                Ciclo anterior: {resumoCat.herdados} item(ns) herdado(s) · {resumoCat.confirmados}{" "}
                confirmado(s) · {resumoCat.alterados} alterado(s) ·{" "}
                <strong className="text-foreground">{resumoCat.atencao} precisam de atenção</strong>
              </span>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-[var(--primary)]"
                  checked={soAtencao}
                  onChange={(e) => setSoAtencao(e.target.checked)}
                />
                Mostrar só o que precisa de atenção
              </label>
            </div>
          )}
          {antes &&
            editavel &&
            (() => {
              const pend = (MAINS_BY_CAT[aba] ?? []).filter(
                (it) =>
                  it.matrix &&
                  antes[it.key]?.s &&
                  !rev[it.key] &&
                  conteudo.itens[it.key]?.s === antes[it.key]!.s,
              );
              return pend.length ? (
                <button
                  type="button"
                  onClick={() => confirmarMatrizIgual(pend.map((i) => i.key))}
                  className="mb-2 rounded-lg border px-2.5 py-1 text-xs hover:border-primary hover:text-primary"
                >
                  Confirmar {pend.length} automação(ões) sem mudança desde o ciclo anterior
                </button>
              ) : null;
            })()}
          {(MAINS_BY_CAT[aba] ?? []).some((it) => it.matrix && filtroAtencao(it)) && (
            <MatrizAutomacoes
              v2={v2}
              v3={v3}
              itens={(MAINS_BY_CAT[aba] ?? []).filter((it) => it.matrix && filtroAtencao(it))}
              valores={conteudo.itens}
              antes={antes}
              editavel={editavel && estado !== "conflito"}
              setItem={setItem}
              setCheck={setCheck}
            />
          )}
          {/* Etapa 8 (redesenho): ganho rápido para o caso comum — maioria OK, poucas exceções. */}
          {editavel && estado !== "conflito" && pendentesSemDep.length > 1 && (
            <button
              type="button"
              onClick={() => marcarRestantesComoOk(pendentesSemDep.map((i) => i.key))}
              title="Marca como OK só quem ainda não tem resposta nesta categoria; você pode trocar qualquer um depois"
              className="mb-2 rounded-lg border border-dashed px-2.5 py-1 text-xs text-muted-foreground hover:border-primary hover:text-primary"
            >
              Marcar {pendentesSemDep.length} item(ns) sem problema conhecido como OK
            </button>
          )}
          <div className="divide-y">
            {itensSimples.map((it) => (
              <LinhaItem
                key={it.key}
                it={it}
                itens={conteudo.itens}
                antes={antes}
                marca={rev[it.key]}
                revisar={revisarItem}
                editavel={editavel && estado !== "conflito"}
                setItem={setItem}
                setCheck={setCheck}
                simplificado={v3}
              />
            ))}
          </div>
          <p className="mt-4 hidden text-[11px] text-muted-foreground md:block">
            Atalhos: Alt+→ / Alt+← trocam de categoria · Ctrl+S salva agora · o salvamento é
            automático.
          </p>
          {aba === "res" && <Resultados conteudo={conteudo} editavel={editavel} mudar={mudar} />}
        </Painel>
      </div>
      <aside className="grid content-start gap-4 md:grid-cols-2 min-[1600px]:grid-cols-1">
        <Painel titulo={<ComDica termo="indice">Índice de aproveitamento</ComDica>}>
          <div className="flex items-baseline justify-between">
            <Indice
              valor={sc.score}
              faixa={faixa?.l}
              preliminar={sc.preliminary}
              indisponivel={sc.unavailable}
            />
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              {sc.completion}% analisado{" "}
              <Dica
                termo={sc.preliminary ? "preliminar" : "analisado"}
                rotulo={sc.preliminary ? "Índice preliminar" : "Percentual analisado"}
              />
            </span>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded bg-muted">
            <div className="h-full bg-primary" style={{ width: `${sc.completion}%` }} />
          </div>
          <ul className="mt-3 space-y-1 text-xs">
            {CATS.map((c) => (
              <li key={c.id} className="flex justify-between">
                <span className="text-muted-foreground">
                  {c.short} <span>({cfg.weights[c.id as keyof typeof cfg.weights]}%)</span>
                </span>
                <span className="tabular-nums">{catSc[c.id]?.score ?? "—"}</span>
              </li>
            ))}
          </ul>
          {pend.n > 0 && (
            <p className="mt-3 text-xs text-amber-700">
              {pend.n} item(ns) ainda não analisado(s)
              {pend.crit.length ? `, ${pend.crit.length} essencial(is)` : ""}.
            </p>
          )}
        </Painel>
        <Painel titulo={`Recomendações (${recs.length})`}>
          {recs.length ? (
            <ul className="space-y-2 text-sm">
              {recs.slice(0, 8).map((r) => (
                <li key={r.id} className="flex gap-2">
                  <SeloPrioridade p={r.priority} />
                  <span>
                    {r.action}
                    {r.quick && (
                      <span className="ml-1 text-xs text-emerald-700">· ganho rápido</span>
                    )}
                  </span>
                </li>
              ))}
              {recs.length > 8 && (
                <li className="text-xs text-muted-foreground">e mais {recs.length - 8}…</li>
              )}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma recomendação ainda.</p>
          )}
        </Painel>
        {editavel && (
          <Conclusao
            diag={diag}
            versao={versao}
            conteudo={conteudo}
            cfg={cfg}
            acoes={props.acoes}
            pendentes={pend.n}
            bloqueado={estado !== "salvo"}
            resumo={() => {
              // Plano no relatório: recomendações atuais com responsável/prazo já definidos no plano, ou prazo sugerido.
              const hoje = hojeSP();
              const existentes = new Map(props.acoes.map((a) => [a.rec_id, a]));
              const sugerido = (dias: number) => {
                const x = new Date(hoje + "T12:00:00Z");
                x.setUTCDate(x.getUTCDate() + (dias || 15));
                return x.toISOString().slice(0, 10);
              };
              const plano = [
                ...recs.map((r) => {
                  const a = existentes.get(r.id);
                  return {
                    acao: r.action,
                    prioridade: a?.prioridade ?? r.priority,
                    responsavel: a?.responsavel ?? null,
                    prazo: a?.prazo ?? sugerido(r.days),
                    status: a?.status ?? "aguardando_contato",
                  };
                }),
                ...props.acoes
                  .filter((a) => a.manual && !a.obsoleta)
                  .map((a) => ({
                    acao: a.acao,
                    prioridade: a.prioridade,
                    responsavel: a.responsavel,
                    prazo: a.prazo,
                    status: a.status,
                  })),
              ];
              return M.relatorioDiagnostico({
                cliente: props.cliente.nome,
                responsavel: props.cliente.owner_nome,
                analista: props.analistaNome,
                data: hoje,
                ciclo: diag.ciclo,
                diag: d,
                cfg,
                proximaRevisao: proximaRevisao(cfg),
                plano,
              }).texto;
            }}
            onConcluido={props.onMudou}
          />
        )}
      </aside>
    </div>
  );
}

const proximaRevisao = (cfg: M.Config) => {
  const x = new Date(hojeSP() + "T12:00:00");
  x.setDate(x.getDate() + Number(cfg.reviewDays ?? 90));
  return x.toISOString().slice(0, 10);
};

function IndicadorSalvamento({
  estado,
  editavel,
  onTentar,
}: {
  estado: Salvamento;
  editavel: boolean;
  onTentar: () => void;
}) {
  if (!editavel) return <span className="text-xs text-muted-foreground">Somente leitura</span>;
  if (estado === "salvando")
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Salvando…
      </span>
    );
  if (estado === "pendente")
    return <span className="text-xs text-amber-700">Alterações pendentes</span>;
  if (estado === "erro")
    return (
      <button onClick={onTentar} className="flex items-center gap-1 text-xs text-red-700 underline">
        <CircleAlert className="h-3.5 w-3.5" /> Falha ao salvar — tentar de novo
      </button>
    );
  if (estado === "conflito")
    return (
      <button
        onClick={() => location.reload()}
        className="flex items-center gap-1 text-xs text-red-700 underline"
      >
        <CircleAlert className="h-3.5 w-3.5" /> Editado em outro lugar — recarregar
      </button>
    );
  return (
    <span className="flex items-center gap-1 text-xs text-emerald-700">
      <CircleCheck className="h-3.5 w-3.5" /> Salvo
    </span>
  );
}

function Estados({
  valor,
  onChange,
  editavel,
  semNA,
  rotulo,
  simplificado,
}: {
  valor: M.Estado | undefined;
  onChange: (s: M.Estado) => void;
  editavel: boolean;
  semNA?: boolean;
  rotulo?: string | undefined;
  /** v3: só OK/Pendente(/N-A) — ver ESTADOS_V3. */
  simplificado?: boolean | undefined;
}) {
  const lista = simplificado ? ESTADOS_V3 : ESTADOS;
  // Valor herdado de um ciclo anterior (Melhorar/Ausente) que não existe mais como botão em v3:
  // mostrado como texto, nunca convertido silenciosamente para OK ou Pendente.
  const herdado = simplificado && valor && valor !== "nao_analisado" && !CHAVES_V3.has(valor);
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap items-center gap-1">
      {herdado && (
        <span className="rounded border border-dashed px-2 py-0.5 text-xs text-muted-foreground">
          Herdado: {ROTULO_ESTADO[valor]}
        </span>
      )}
      {lista
        .filter(([k]) => !semNA || k !== "na")
        .map(([k, rot, dica]) => (
          <button
            key={k}
            type="button"
            title={dica}
            aria-pressed={valor === k}
            disabled={!editavel}
            onClick={() => onChange(valor === k ? "nao_analisado" : k)}
            className={cx(
              "rounded border px-2 py-0.5 text-xs disabled:cursor-default",
              valor === k ? COR[k] : "bg-card text-muted-foreground hover:border-foreground/30",
            )}
          >
            {rot}
          </button>
        ))}
    </div>
  );
}

function SimNao({
  valor,
  onChange,
  editavel,
}: {
  valor: string | undefined;
  onChange: (v: "s" | "n" | "") => void;
  editavel: boolean;
}) {
  return (
    <div className="inline-flex overflow-hidden rounded border text-xs">
      {(["s", "n"] as const).map((v) => (
        <button
          key={v}
          type="button"
          disabled={!editavel}
          aria-pressed={valor === v}
          onClick={() => onChange(valor === v ? "" : v)}
          className={cx(
            "px-2 py-0.5",
            valor === v
              ? v === "s"
                ? "bg-emerald-600 text-white"
                : "bg-red-600 text-white"
              : "bg-card text-muted-foreground",
          )}
        >
          {v === "s" ? "Sim" : "Não"}
        </button>
      ))}
    </div>
  );
}

function LinhaItem({
  it,
  itens,
  antes,
  marca,
  revisar,
  editavel,
  setItem,
  setCheck,
  simplificado,
}: {
  it: Item;
  itens: Record<string, M.ItemResp>;
  antes?: Record<string, M.ItemResp> | undefined;
  marca?: RV.MarcaRevisao | undefined;
  revisar?: ((k: string, acao: "igual" | "revalidar" | "nao_aplica") => void) | undefined;
  editavel: boolean;
  setItem: (k: string, p: Partial<M.ItemResp>) => void;
  setCheck: (k: string, c: string, v: "s" | "n" | "") => void;
  /** v3: Estados mostra só OK/Pendente/N-A — ver ESTADOS_V3. */
  simplificado?: boolean | undefined;
}) {
  const o = itens[it.key] ?? {};
  const st = o.s ?? "nao_analisado";
  // Etapa 8 (redesenho): os Detalhes (observação/evidência/recomendação) abrem sozinhos quando a
  // resposta precisa de contexto (Melhorar/Falha/Ausente) — 0 cliques extras nesse caso, em vez de
  // 1. Enquanto o analista não mexe manualmente no toggle, o painel segue a resposta atual; a
  // primeira vez que ele abre ou fecha à mão, a escolha dele passa a valer (abertoManual).
  const [abertoManual, setAbertoManual] = useState<boolean | null>(null);
  const aberto = abertoManual ?? PRECISA_DETALHE.includes(st as M.Estado);
  const dep = it.needs && !A.needsMet(it, itens);
  // P1 (auditoria funcional, 30/11/2026 — a pedido do Vinícius): "preciso saber só se está criada
  // e ativa/funcional, não preciso de muito detalhamento de todos os recursos". Os subitens só
  // aparecem sozinhos quando há um problema a detalhar (Melhorar/Falha) — se está tudo OK, não
  // força mais 1 a 7 perguntas extras por item. Subitens já respondidos em ciclos anteriores
  // continuam visíveis (nada do que já foi preenchido fica escondido).
  const mostraSubs =
    it.subs.length > 0 &&
    (["melhoria", "nao_funciona"].includes(st) || it.subs.some((sk) => itens[sk]?.s));
  const win1 = (A.AUTO_WIN1 as string[]).includes(it.key);
  if (dep)
    return (
      <div className="py-3 text-sm text-muted-foreground">
        {it.q} <span className="text-xs">— dispensado: depende de “{ITEM[it.needs!]?.l}”</span>
      </div>
    );
  return (
    <div className="py-3">
      <div className="grid min-w-0 grid-cols-1 items-start gap-2 sm:flex sm:flex-wrap sm:justify-between">
        <button
          type="button"
          onClick={() => setAbertoManual(!aberto)}
          className="flex min-w-0 flex-1 items-start gap-1.5 text-left text-sm"
        >
          {aberto ? (
            <ChevronDown className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <ChevronRight className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span className="min-w-0">
            {it.q}
            {it.e ? (
              <span className="ml-1.5 rounded bg-accent px-1 text-[10px] font-medium uppercase text-accent-foreground">
                essencial
              </span>
            ) : null}
            {o.auto && (
              <span className="ml-1.5 text-[11px] text-sky-700">sugerido pelas métricas</span>
            )}
            {(o.obs || o.ev) && !aberto && (
              <span className="ml-1.5 text-[11px] text-muted-foreground">· com anotações</span>
            )}
            {antes && antes[it.key]?.s && antes[it.key]?.s !== st && (
              <span
                className="ml-1.5 text-[11px] text-muted-foreground"
                title="Estado no ciclo anterior"
              >
                · ciclo anterior: {ROTULO_ESTADO[antes[it.key]!.s as string] ?? antes[it.key]!.s}
              </span>
            )}
          </span>
        </button>
        <Estados
          valor={st as M.Estado}
          onChange={(s) => setItem(it.key, { s })}
          editavel={editavel}
          rotulo={it.q}
          simplificado={simplificado}
        />
      </div>
      {antes?.[it.key]?.s && (
        <RevisaoItem k={it.key} marca={marca} revisar={revisar} editavel={editavel} />
      )}
      {it.matrix && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 pl-6 text-xs">
          {(A.MATRIX_COLS as [string, string][]).map(([k, rot]) => (
            <label key={k} className="flex items-center gap-1.5">
              <span className="text-muted-foreground">{rot}</span>
              <SimNao
                valor={o.sub?.[k]}
                onChange={(v) => setCheck(it.key, k, v)}
                editavel={editavel}
              />
            </label>
          ))}
          {win1 && (
            <label className="flex items-center gap-1.5">
              <span className="text-muted-foreground">Janela de atribuição (dias)</span>
              <Input
                type="number"
                min={0}
                className="h-6 w-16 px-1 text-xs"
                disabled={!editavel}
                value={o.jan ?? ""}
                onChange={(e) =>
                  setItem(it.key, { jan: e.target.value === "" ? null : Number(e.target.value) })
                }
              />
              {o.jan != null && o.jan !== "" && Number(o.jan) !== 1 && (
                <span className="text-red-700">deve ser 1 dia</span>
              )}
            </label>
          )}
        </div>
      )}
      {aberto && (
        <DetalhesItem it={it} o={o} editavel={editavel} setItem={setItem} setCheck={setCheck} />
      )}
      {mostraSubs && (
        <div className="mt-2 space-y-1.5 border-l-2 border-muted pl-4 ml-6">
          {it.subs.map((sk) => (
            <div key={sk} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">{ITEM[sk]?.l}</span>
              <Estados
                valor={(itens[sk]?.s ?? "nao_analisado") as M.Estado}
                onChange={(s) => setItem(sk, { s })}
                editavel={editavel}
                rotulo={ITEM[sk]?.l}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Metricas({
  conteudo,
  cfg,
  editavel,
  mudar,
}: {
  conteudo: ConteudoDiag;
  cfg: M.Config;
  editavel: boolean;
  mudar: (f: (c: ConteudoDiag) => ConteudoDiag) => void;
}) {
  const periodos = [
    ["m30", "Últimos 30 dias"],
    ["m90", "Últimos 90 dias"],
  ] as const;
  const refs = cfg.refs as Record<string, { min?: number; max?: number }>;
  return (
    <div className="mb-4 overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-1.5">Indicador</th>
            {periodos.map(([p, r]) => (
              <th key={p} className="px-3 py-1.5">
                {r}
              </th>
            ))}
            <th className="px-3 py-1.5">Referência</th>
          </tr>
        </thead>
        <tbody>
          {(A.METRICS as [string, string, string][]).map(([k, rot, tipo]) => (
            <tr key={k} className="border-t">
              <td className="px-3 py-1.5">{rot}</td>
              {periodos.map(([p]) => {
                const v = ((conteudo.metricas[p] as Record<string, unknown> | undefined)?.[k] ??
                  "") as string;
                const ref = refs[k];
                const fora =
                  p === "m30" &&
                  ref &&
                  v !== "" &&
                  ((ref.min != null && Number(v) < ref.min) ||
                    (ref.max != null && Number(v) > ref.max));
                return (
                  <td key={p} className="px-3 py-1">
                    <Input
                      type={tipo === "d" ? "date" : "number"}
                      step="any"
                      className={cx("h-7 w-32 text-sm", fora && "border-red-400 text-red-700")}
                      disabled={!editavel}
                      value={v}
                      onChange={(e) =>
                        mudar((c) => ({
                          ...c,
                          metricas: {
                            ...c.metricas,
                            [p]: { ...((c.metricas[p] as object) ?? {}), [k]: e.target.value },
                          },
                        }))
                      }
                    />
                  </td>
                );
              })}
              <td className="px-3 py-1.5 text-xs text-muted-foreground">
                {refs[k]?.min != null
                  ? `≥ ${refs[k].min}`
                  : refs[k]?.max != null
                    ? `≤ ${refs[k].max}`
                    : k === "open"
                      ? "auxiliar (rastreamento limitado)"
                      : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Resultados({
  conteudo,
  editavel,
  mudar,
}: {
  conteudo: ConteudoDiag;
  editavel: boolean;
  mudar: (f: (c: ConteudoDiag) => ConteudoDiag) => void;
}) {
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {(A.RES_FIELDS as [string, string][]).map(([k, rot]) => (
        <label key={k} className="text-sm">
          <span className="text-muted-foreground">{rot}</span>
          <Input
            type="number"
            step="any"
            disabled={!editavel}
            defaultValue={(conteudo.resultados[k] as string) ?? ""}
            onBlur={(e) =>
              mudar((c) => ({ ...c, resultados: { ...c.resultados, [k]: e.target.value } }))
            }
            className="mt-1"
          />
        </label>
      ))}
      {/* P1 (refinamento final do questionário, 01/12/2026): "Recursos contratados sem uso" e
          "Automações ativas na conta" saíram do questionário (pedido explícito do Vinícius).
          Nenhum dado é apagado — quem já tinha preenchido isso em ciclos anteriores continua com
          o valor salvo em resultados.unused / meta.autosActive; só não há mais campo para editar. */}
    </div>
  );
}

function Conclusao(p: {
  diag: DcsDiagnostico;
  versao: React.MutableRefObject<number>;
  conteudo: ConteudoDiag;
  cfg: M.Config;
  acoes: DcsAcao[];
  pendentes: number;
  bloqueado: boolean;
  resumo: () => string;
  onConcluido: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [confirmo, setConfirmo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const texto = aberto ? p.resumo() : "";
  const concluir = async () => {
    setEnviando(true);
    try {
      await concluirAnalise({
        diag: p.diag,
        versao: p.versao.current,
        conteudo: p.conteudo,
        cfg: p.cfg,
        acoesAtuais: p.acoes,
        resumo: texto,
        proximaRevisao: proximaRevisao(p.cfg),
      });
      toast.success("Análise concluída. Plano de ação atualizado.");
      p.onConcluido();
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Painel titulo="Concluir análise">
      {!aberto ? (
        <Button className="w-full" disabled={p.bloqueado} onClick={() => setAberto(true)}>
          {p.bloqueado ? "Aguarde o salvamento…" : "Revisar e concluir"}
        </Button>
      ) : (
        <div className="space-y-3">
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">
            {texto}
          </pre>
          {p.pendentes > 0 && (
            <label className="flex items-start gap-2 text-xs text-amber-800">
              <input
                type="checkbox"
                checked={confirmo}
                onChange={(e) => setConfirmo(e.target.checked)}
                className="mt-0.5"
              />
              {A.PEND_TEXT} Confirmo a conclusão com {p.pendentes} item(ns) pendente(s).
            </label>
          )}
          <p className="text-xs text-muted-foreground">
            O registro da atividade no Pipedrive fica na fila até a gravação ser autorizada por um
            administrador.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setAberto(false)}>
              Voltar
            </Button>
            <Button
              className="flex-1"
              disabled={enviando || (p.pendentes > 0 && !confirmo)}
              onClick={() => void concluir()}
            >
              {enviando ? "Concluindo…" : "Concluir"}
            </Button>
          </div>
        </div>
      )}
    </Painel>
  );
}

function DetalhesItem({
  it,
  o,
  editavel,
  setItem,
  setCheck,
  v3,
}: {
  it: Item;
  o: M.ItemResp;
  editavel: boolean;
  setItem: (k: string, p: Partial<M.ItemResp>) => void;
  setCheck: (k: string, c: string, v: "s" | "n" | "") => void;
  /** P1 (refinamento final do questionário, 01/12/2026): v3 não mostra o checklist técnico extra
   * de automação (nem "Precisa melhorar") — só Implementada/Ativa, que já aparecem na linha
   * principal da matriz. "Não apresentar questionários técnicos extensos por automação". */
  v3?: boolean;
}) {
  return (
    <div className="mt-3 space-y-3 pl-6">
      {it.matrix && !v3 && (
        <div className="grid gap-2 text-xs sm:grid-cols-2">
          {(A.AUTO_CHECKS as [string, string][])
            .filter(([k]) => !["impl", "ativa", "rel", "jan"].includes(k))
            .map(([k, rot]) => (
              <label key={k} className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{rot}</span>
                <SimNao
                  valor={o.sub?.[k]}
                  onChange={(v) => setCheck(it.key, k, v)}
                  editavel={editavel}
                />
              </label>
            ))}
          {/* P1 (auditoria funcional, 30/11/2026): "Precisa melhorar" saiu da linha principal da
              matriz (v2) e mora só aqui — opcional, consultado apenas por quem quer esse
              refinamento. Em branco, o motor assume "funcional" (nenhuma mudança de cálculo). */}
          <label className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Precisa melhorar</span>
            <SimNao
              valor={o.sub?.["melh"]}
              onChange={(v) => setCheck(it.key, "melh", v)}
              editavel={editavel}
            />
          </label>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <Textarea
          placeholder="Observações"
          rows={2}
          disabled={!editavel}
          defaultValue={o.obs ?? ""}
          onBlur={(e) =>
            e.target.value !== (o.obs ?? "") && setItem(it.key, { obs: e.target.value })
          }
        />
        <Textarea
          placeholder="Evidências e links"
          rows={2}
          disabled={!editavel}
          defaultValue={o.ev ?? ""}
          onBlur={(e) => e.target.value !== (o.ev ?? "") && setItem(it.key, { ev: e.target.value })}
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
        <Input
          placeholder="Recomendação específica (opcional — substitui a padrão)"
          disabled={!editavel}
          defaultValue={o.rec ?? ""}
          onBlur={(e) =>
            e.target.value !== (o.rec ?? "") && setItem(it.key, { rec: e.target.value })
          }
        />
        <select
          disabled={!editavel}
          value={o.prio ?? ""}
          onChange={(e) =>
            setItem(
              it.key,
              e.target.value
                ? { prio: e.target.value as M.Prioridade }
                : { prio: undefined as never },
            )
          }
          className="h-9 rounded-md border bg-card px-2 text-sm"
        >
          <option value="">Prioridade automática</option>
          <option value="critica">Crítica</option>
          <option value="alta">Alta</option>
          <option value="media">Média</option>
          <option value="baixa">Baixa</option>
        </select>
      </div>
    </div>
  );
}

/** Matriz de automações: uma linha por automação, colunas Sim/Não; o estado (Resultado) é calculado pelo motor. */
function MatrizAutomacoes({
  itens,
  valores,
  antes,
  editavel,
  setItem,
  setCheck,
  v2,
  v3,
}: {
  itens: Item[];
  valores: Record<string, M.ItemResp>;
  antes?: Record<string, M.ItemResp> | undefined;
  editavel: boolean;
  setItem: (k: string, p: Partial<M.ItemResp>) => void;
  setCheck: (k: string, c: string, v: "s" | "n" | "") => void;
  v2: boolean;
  /** P1 (refinamento final do questionário, 01/12/2026): só Implementada/Ativa, sem Funcional nem
   * coluna de Resultado visível. O estado continua calculado e salvo (necessário para o índice),
   * só não aparece mais nesta tabela — ver "Ajuste manual do resultado" em Detalhes. */
  v3: boolean;
}) {
  // Etapa 8 (redesenho, 30/11/2026): cada linha agora segue a mesma regra de abertura automática
  // dos itens simples (ver PRECISA_DETALHE) — abre sozinha quando o resultado precisa de contexto
  // (Falha/Ausente/Melhorar), em vez de exigir sempre o clique manual em "Detalhes". Antes era um
  // acordeão (só uma linha aberta por vez, nunca automático); agora cada linha tem sua própria
  // escolha manual, igual ao padrão já usado em LinhaItem.
  const [abertoManual, setAbertoManual] = useState<Record<string, boolean>>({});
  // v2: Implementada · Ativa · Funcional · Resultado — "Relatório" e "Precisa melhorar" saem da
  // linha principal (P1, 30/11/2026); v3: só Implementada · Ativa (P1, 01/12/2026, a pedido do
  // Vinícius — "não classificar como ativa uma automação não implementada" continua garantido
  // pelo próprio motor: estadoAutomacaoV3 só aceita Ativa=Sim quando Implementada=Sim).
  const cols = (A.MATRIX_COLS as [string, string][]).filter(([k]) =>
    v3 ? ["impl", "ativa"].includes(k) : !v2 || !["rel", "melh"].includes(k),
  );
  return (
    <div className="dcs-tabela mb-4 rounded-lg border">
      <table
        className={cx(
          "w-full text-sm",
          v3 ? "min-w-[480px]" : v2 ? "min-w-[680px]" : "min-w-[820px]",
        )}
      >
        <thead className="bg-surface-2 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-semibold">Automação</th>
            {cols.map(([k, r]) => (
              <th key={k} className="px-2 py-2 text-center font-semibold">
                {r === "Relatório de conversão"
                  ? "Relatório"
                  : r === "Precisa melhorar"
                    ? "Melhoria"
                    : r}
              </th>
            ))}
            {!v2 && (
              <th
                className="px-2 py-2 text-center font-semibold"
                title="Janela de atribuição exigida: 1 dia"
              >
                Janela
              </th>
            )}
            {!v3 && <th className="px-2 py-2 font-semibold">Resultado</th>}
            <th className="px-2 py-2">
              <span className="sr-only">Detalhes</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {itens.map((it) => {
            const o = valores[it.key] ?? {};
            const st = (o.s ?? "nao_analisado") as string;
            const dep = it.needs && !A.needsMet(it, valores);
            const win1 = (A.AUTO_WIN1 as string[]).includes(it.key);
            const ant = antes?.[it.key]?.s;
            const abertoRow = abertoManual[it.key] ?? PRECISA_DETALHE.includes(st as M.Estado);
            return (
              <FragmentoLinha key={it.key}>
                <tr className={cx("border-t align-middle", dep && "opacity-60")}>
                  <td className="px-3 py-2">
                    <span className="font-medium">{it.l}</span>
                    {it.e ? (
                      <span className="ml-1.5 rounded bg-accent px-1 text-[10px] font-medium uppercase text-accent-foreground">
                        essencial
                      </span>
                    ) : null}
                    {(o.obs || o.ev) && (
                      <span className="ml-1.5 text-[11px] text-muted-foreground">· anotações</span>
                    )}
                    {dep && (
                      <span className="block text-[11px] text-muted-foreground">
                        dispensado: depende de “{ITEM[it.needs!]?.l}”
                      </span>
                    )}
                    {ant && ant !== st && (
                      <span className="block text-[11px] text-muted-foreground">
                        ciclo anterior: {ROTULO_ESTADO[ant] ?? ant}
                      </span>
                    )}
                  </td>
                  {cols.map(([k, r]) => (
                    <td key={k} className="px-2 py-2 text-center" aria-label={`${it.l} — ${r}`}>
                      <SimNao
                        valor={o.sub?.[k]}
                        onChange={(v) => setCheck(it.key, k, v)}
                        editavel={editavel && !dep}
                      />
                    </td>
                  ))}
                  {!v2 && (
                    <td className="px-2 py-2 text-center">
                      {win1 ? (
                        <span className="inline-flex items-center gap-1">
                          <Input
                            type="number"
                            min={0}
                            aria-label={`${it.l} — janela de atribuição em dias`}
                            className={cx(
                              "h-7 w-14 px-1 text-center text-xs",
                              o.jan != null &&
                                o.jan !== "" &&
                                Number(o.jan) !== 1 &&
                                "border-red-400",
                            )}
                            disabled={!editavel || !!dep}
                            value={o.jan ?? ""}
                            onChange={(e) =>
                              setItem(it.key, {
                                jan: e.target.value === "" ? null : Number(e.target.value),
                              })
                            }
                          />
                          <span className="text-[11px] text-muted-foreground">d</span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  )}
                  {!v3 && (
                    <td className="px-2 py-2">
                      <span
                        className={cx(
                          "inline-flex rounded px-2 py-0.5 text-xs font-medium",
                          st === "nao_analisado" ? "bg-muted text-muted-foreground" : COR[st],
                        )}
                      >
                        {ROTULO_ESTADO[st] ?? st}
                      </span>
                    </td>
                  )}
                  <td className="px-2 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => setAbertoManual((m) => ({ ...m, [it.key]: !abertoRow }))}
                      aria-expanded={abertoRow}
                      className="rounded-md border px-2 py-1 text-xs hover:border-primary hover:text-primary"
                    >
                      {abertoRow ? "Fechar" : "Detalhes"}
                    </button>
                  </td>
                </tr>
                {abertoRow && (
                  <tr className="bg-surface-2/60">
                    <td colSpan={cols.length + (v3 ? 2 : v2 ? 3 : 4)} className="px-3 pb-3">
                      <div className="mb-2 mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">
                          {v3 ? "Resultado" : "Ajuste manual do resultado (opcional)"}:
                        </span>
                        <Estados
                          valor={st as M.Estado}
                          onChange={(s) => setItem(it.key, { s })}
                          editavel={editavel && !dep}
                          rotulo={`Ajuste manual: ${it.l}`}
                          simplificado={v3}
                        />
                      </div>
                      <DetalhesItem
                        it={it}
                        o={o}
                        editavel={editavel && !dep}
                        setItem={setItem}
                        setCheck={setCheck}
                        v3={v3}
                      />
                    </td>
                  </tr>
                )}
              </FragmentoLinha>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
const FragmentoLinha = ({ children }: { children: React.ReactNode }) => <>{children}</>;

/** Entregabilidade v2: um único período (últimos 60 dias) + fotografia atual da conta (D27). */
/**
 * Entregabilidade v3 (01/12/2026, refinamento final do questionário): só 3 indicadores de
 * período — entregabilidade, abertura e clique — cada um por faixa percentual (seletor único,
 * sem digitação). As demais métricas de 60 dias (volume enviado, bounces, descadastro, spam,
 * disparos, frequência) saem do formulário padrão; quem já tinha preenchido isso continua com o
 * dado salvo em metrics.m60, só não há mais campo para editar. A faixa escolhida é guardada como
 * o valor representativo do meio da faixa (M.valorFaixaPct) no MESMO campo numérico que o motor
 * já usa (patchEntregabilidade/calcScore) — nenhuma mudança na lógica de referência ou pontuação,
 * só na granularidade do que o analista informa.
 */
function MetricasV3({
  conteudo,
  editavel,
  mudar,
}: {
  conteudo: ConteudoDiag;
  editavel: boolean;
  mudar: (f: (c: ConteudoDiag) => ConteudoDiag) => void;
}) {
  const m = (conteudo.metricas["m60"] as Record<string, unknown> | undefined) ?? {};
  const setM60 = (patch: Record<string, unknown>) =>
    mudar((c) => ({
      ...c,
      metricas: {
        ...c.metricas,
        m60: { ...((c.metricas["m60"] as Record<string, unknown>) ?? {}), ...patch },
      },
    }));
  const faixa = (k: "deliv" | "open" | "click", rotulo: string) => {
    const codigo = M.codigoFaixaPct(m[k] as string | number | null | undefined);
    return (
      <label key={k} className="grid min-w-0 gap-1 text-xs">
        <span className="text-muted-foreground">{rotulo}</span>
        <select
          disabled={!editavel}
          value={codigo}
          onChange={(e) => setM60({ [k]: M.valorFaixaPct(e.target.value) ?? "" })}
          className="h-9 rounded-md border bg-card px-2 text-sm"
        >
          {M.FAIXAS_PCT.map((f) => (
            <option key={f.codigo} value={f.codigo}>
              {f.rotulo}
            </option>
          ))}
        </select>
      </label>
    );
  };
  const atual = M.METRICAS_V2.filter((x) => x.grupo === "atual");
  const campoAtual = (x: (typeof M.METRICAS_V2)[number]) => {
    const v = (m[x.k] ?? "") as string | number;
    return (
      <label key={x.k} className="grid min-w-0 gap-1 text-xs">
        <span className="truncate text-muted-foreground">{x.rotulo}</span>
        <Input
          type={x.tipo === "d" ? "date" : "number"}
          step={x.tipo === "dec" ? "0.1" : "any"}
          min={x.tipo === "d" ? undefined : 0}
          className="h-8 w-full min-w-0 text-sm"
          disabled={!editavel}
          value={v}
          onChange={(e) => setM60({ [x.k]: e.target.value })}
        />
      </label>
    );
  };
  const temAntigas = !!(
    conteudo.metricas["m30"] ||
    conteudo.metricas["m90"] ||
    m["sent"] ||
    m["disparos"]
  );
  return (
    <div className="mb-4 space-y-3 rounded-lg border p-3">
      <div>
        <p className="mb-2 text-xs font-semibold">Entregabilidade e engajamento</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {faixa("deliv", "Taxa de entregabilidade")}
          {faixa("open", "Taxa de abertura")}
          {faixa("click", "Taxa de cliques")}
        </div>
      </div>
      <div className="border-t pt-3">
        <p className="mb-2 text-xs font-semibold">Situação atual da conta</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{atual.map(campoAtual)}</div>
      </div>
      {temAntigas && (
        <p className="text-[11px] text-muted-foreground">
          Métricas detalhadas de ciclos anteriores (volume enviado, bounces, descadastro, spam,
          disparos, frequência) ficam preservadas no histórico e não são convertidas.
        </p>
      )}
    </div>
  );
}

function MetricasV2({
  conteudo,
  cfg,
  editavel,
  mudar,
}: {
  conteudo: ConteudoDiag;
  cfg: M.Config;
  editavel: boolean;
  mudar: (f: (c: ConteudoDiag) => ConteudoDiag) => void;
}) {
  const m = (conteudo.metricas["m60"] as Record<string, unknown> | undefined) ?? {};
  const refs = cfg.refs as Record<string, { min?: number; max?: number }>;
  const manual = m["freq_manual"] === true;
  const set = (patch: Record<string, unknown>) =>
    mudar((c) => {
      const atual = { ...((c.metricas["m60"] as Record<string, unknown>) ?? {}), ...patch };
      if ("disparos" in patch && atual["freq_manual"] !== true)
        atual["freq_sem"] = M.frequenciaSemanal(atual["disparos"]) ?? "";
      return { ...c, metricas: { ...c.metricas, m60: atual } };
    });
  const campo = (x: (typeof M.METRICAS_V2)[number]) => {
    const v = (m[x.k] ?? "") as string | number;
    const ref = refs[x.k];
    const fora =
      ref &&
      v !== "" &&
      ((ref.min != null && Number(v) < ref.min) || (ref.max != null && Number(v) > ref.max));
    const auto = x.k === "freq_sem" && !manual && m["disparos"] !== "" && m["disparos"] != null;
    return (
      <label key={x.k} className="grid min-w-0 gap-1 text-xs">
        <span className="flex items-center justify-between gap-1 text-muted-foreground">
          <span className="truncate">{x.rotulo}</span>
          {ref && (
            <span className="shrink-0 text-[10px]">
              {ref.min != null ? `≥ ${ref.min}` : `≤ ${ref.max}`}
            </span>
          )}
        </span>
        <Input
          type={x.tipo === "d" ? "date" : "number"}
          step={x.tipo === "dec" ? "0.1" : "any"}
          min={0}
          className={cx(
            "h-8 text-sm",
            fora && "border-red-400 text-red-700",
            auto && "bg-surface-2",
          )}
          disabled={!editavel}
          value={v}
          onChange={(e) =>
            x.k === "freq_sem"
              ? set({ freq_sem: e.target.value, freq_manual: e.target.value !== "" })
              : set({ [x.k]: e.target.value })
          }
        />
        {x.k === "freq_sem" && (
          <span className="text-[10px] text-muted-foreground">
            {auto
              ? "Calculada: disparos ÷ (60 ÷ 7)"
              : manual
                ? "Preenchida manualmente"
                : "Informe os disparos para calcular"}
            {manual && editavel && (
              <button
                type="button"
                className="ml-1 text-primary"
                onClick={() => set({ freq_manual: false, disparos: m["disparos"] ?? "" })}
              >
                recalcular
              </button>
            )}
          </span>
        )}
      </label>
    );
  };
  const periodo = M.METRICAS_V2.filter((x) => x.grupo === "periodo");
  const atual = M.METRICAS_V2.filter((x) => x.grupo === "atual");
  const temAntigas = !!(conteudo.metricas["m30"] || conteudo.metricas["m90"]);
  return (
    <div className="mb-4 space-y-3 rounded-lg border p-3">
      <div>
        <p className="mb-2 flex items-center gap-1 text-xs font-semibold">
          Últimos 60 dias <Dica termo="entregabilidade60" rotulo="Entregabilidade de 60 dias" />{" "}
          <Dica termo="frequencia" rotulo="Frequência média semanal" />
        </p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {periodo.filter((x) => x.principal).map(campo)}
        </div>
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-muted-foreground">
            Bounces, descadastros e spam
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
            {periodo.filter((x) => !x.principal).map(campo)}
          </div>
        </details>
      </div>
      <div className="border-t pt-3">
        <p className="mb-2 text-xs font-semibold">Situação atual da conta</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{atual.map(campo)}</div>
      </div>
      {temAntigas && (
        <p className="text-[11px] text-muted-foreground">
          Métricas de 30/90 dias registradas antes da mudança de metodologia ficam preservadas no
          histórico e não são convertidas.
        </p>
      )}
    </div>
  );
}

const ROTULO_MARCA: Record<RV.AcaoRevisao, string> = {
  igual: "Confirmado igual ao ciclo anterior",
  alterado: "Alterado neste ciclo",
  revalidar: "Marcado para revalidar",
  nao_aplica: "Não se aplica mais",
};
/** Ações rápidas para itens herdados do ciclo anterior (registra data e usuário em meta.revisao). */
function RevisaoItem({
  k,
  marca,
  revisar,
  editavel,
}: {
  k: string;
  marca?: RV.MarcaRevisao | undefined;
  revisar?: ((k: string, acao: "igual" | "revalidar" | "nao_aplica") => void) | undefined;
  editavel: boolean;
}) {
  const nomes = useAnalistas().data;
  const btn = "rounded border px-1.5 py-0.5 hover:border-primary hover:text-primary";
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-6 text-[11px] text-muted-foreground">
      {marca ? (
        <span className={cx(marca.acao === "revalidar" && "text-amber-700")}>
          {ROTULO_MARCA[marca.acao]} · {new Date(marca.em).toLocaleDateString("pt-BR")}
          {marca.por ? ` · ${nomes?.get(marca.por) ?? "usuário"}` : ""}
        </span>
      ) : (
        <span>Herdado do ciclo anterior — confirme ou ajuste:</span>
      )}
      {editavel && revisar && (
        <>
          {marca?.acao !== "igual" && (
            <button type="button" className={btn} onClick={() => revisar(k, "igual")}>
              Confirmar igual
            </button>
          )}
          {marca?.acao !== "revalidar" && (
            <button type="button" className={btn} onClick={() => revisar(k, "revalidar")}>
              Revalidar
            </button>
          )}
          {marca?.acao !== "nao_aplica" && (
            <button type="button" className={btn} onClick={() => revisar(k, "nao_aplica")}>
              Não se aplica mais
            </button>
          )}
        </>
      )}
    </div>
  );
}
