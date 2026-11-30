/**
 * Atividades e pendências (Prioridade 4) — central de atividades abertas do Pipedrive (funil
 * CS), publicadas pelo workflow n8n #14 (dcs_atividades). Enquanto esse sync está inativo
 * (credencial pendente, igual ao Onboarding — ver docs/GESTOR_MVP_STATUS.md), as listas vêm
 * vazias corretamente, sem inventar atividade, prazo ou pendência.
 *
 * Esta tela só lê e abre o Pipedrive; não cria nem conclui atividades por aqui (isso exigiria
 * escrita confirmada pelo usuário via integração própria, fora do escopo desta primeira
 * versão) — não há agenda paralela desconectada do Pipedrive.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, LayoutGrid, List } from "lucide-react";
import { useAtividades, useCarteira } from "@/lib/dcs/dados";
import {
  agruparPorDia,
  diaAnterior,
  diasDaSemana,
  diaSeguinte,
  gradeCalendario,
  mesAnterior,
  mesSeguinte,
  NOME_MES,
  semanaAnterior,
  semanaSeguinte,
} from "@/lib/dcs/atividades-calendario";
import { Button } from "@/components/ui/button";
import { Estado, Kpi, Seletor, Tabela, Titulo, cx, dataBR, pipedriveDeal } from "@/components/dcs/ui";

export const Route = createFileRoute("/_authenticated/dcs/atividades")({
  component: Atividades,
});

const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
type Aba = "hoje" | "atrasadas" | "proximas" | "todas";
type VisaoCalendario = "mes" | "semana" | "dia";
const CHAVE_MODO = "dcs:atividades-modo";
const CHAVE_VISAO_CAL = "dcs:atividades-visao-cal";
const DIA_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DIA_SEMANA_LONGO = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

function Atividades() {
  const at = useAtividades();
  const carteira = useCarteira(false);
  const [aba, setAba] = useState<Aba>("atrasadas");
  const [resp, setResp] = useState("");
  const hoje = hojeSP();
  // D50 (25/11/2026): segunda forma de ver as atividades, ao lado da lista — grade de calendário.
  // Etapa 10 do redesenho (28/11/2026): o calendário ganhou 3 visões — Mês (D50), Semana e Dia.
  const [modo, setModo] = useState<"lista" | "calendario">("lista");
  const [visaoCal, setVisaoCal] = useState<VisaoCalendario>("mes");
  const [mes, setMes] = useState(() => hoje.slice(0, 7));
  const [refData, setRefData] = useState(hoje);
  useEffect(() => {
    try {
      if (localStorage.getItem(CHAVE_MODO) === "calendario") setModo("calendario");
      const v = localStorage.getItem(CHAVE_VISAO_CAL);
      if (v === "mes" || v === "semana" || v === "dia") setVisaoCal(v);
    } catch {
      /* padrão */
    }
  }, []);
  const alternarModo = (m: "lista" | "calendario") => {
    setModo(m);
    try {
      localStorage.setItem(CHAVE_MODO, m);
    } catch {
      /* sem armazenamento */
    }
  };
  const alternarVisaoCal = (v: VisaoCalendario) => {
    setVisaoCal(v);
    try {
      localStorage.setItem(CHAVE_VISAO_CAL, v);
    } catch {
      /* sem armazenamento */
    }
  };

  const todas = useMemo(() => at.data ?? [], [at.data]);
  const responsaveis = useMemo(
    () => [...new Set(todas.map((a) => a.owner_nome ?? "—"))].sort().map((r) => [r, r] as const),
    [todas],
  );

  // Clientes prioritários (ação crítica em aberto) com atividade pendente — cruza com a carteira,
  // já computada (não duplica a lógica de prioridade).
  const clientesCriticos = useMemo(
    () => new Set((carteira.data ?? []).filter((l) => l.acoesCriticas > 0).map((l) => l.c.key)),
    [carteira.data],
  );

  // Só o filtro de responsável vale nos dois modos; o período (Atrasadas/Hoje/Próximas/Todas)
  // só faz sentido no modo Lista — no Calendário, quem organiza por data é o período exibido.
  const porResp = useMemo(
    () => todas.filter((a) => !resp || (a.owner_nome ?? "—") === resp),
    [todas, resp],
  );
  const porAba = (a: (typeof todas)[number]) => {
    if (!a.data) return aba === "todas";
    if (aba === "hoje") return a.data === hoje;
    if (aba === "atrasadas") return a.data < hoje;
    if (aba === "proximas") return a.data > hoje;
    return true;
  };
  const lista = porResp.filter(porAba).sort((a, b) => (a.data ?? "9999").localeCompare(b.data ?? "9999"));
  const grade = useMemo(() => gradeCalendario(porResp, mes, hoje), [porResp, mes, hoje]);
  const [ano, mesNum] = mes.split("-").map(Number);
  const semana = useMemo(() => diasDaSemana(refData), [refData]);
  const gradeSemana = useMemo(() => agruparPorDia(porResp, semana, hoje), [porResp, semana, hoje]);
  const diaUnico = useMemo(() => agruparPorDia(porResp, [refData], hoje)[0]!, [porResp, refData, hoje]);

  // Clientes ativos (carteira visível) sem nenhuma atividade futura (hoje ou depois) agendada.
  const clientesComFutura = useMemo(
    () => new Set(todas.filter((a) => a.data && a.data >= hoje).map((a) => a.cliente_key)),
    [todas, hoje],
  );
  // Só calculamos esta lista quando o sync já rodou ao menos uma vez (há atividades publicadas);
  // sem isso, "sem atividade futura" incluiria todo mundo por falta de dado, não por pendência real.
  const semAtividadeFutura = useMemo(
    () =>
      todas.length
        ? (carteira.data ?? []).filter((l) => l.c.ativo && !clientesComFutura.has(l.c.key))
        : [],
    [carteira.data, clientesComFutura, todas.length],
  );

  const carregando = at.isLoading || carteira.isLoading;
  const n = (f: (a: (typeof todas)[number]) => boolean) => todas.filter(f).length;

  return (
    <>
      <Titulo
        titulo="Atividades e pendências"
        sub={
          at.data && !todas.length
            ? "Nenhuma atividade sincronizada ainda — a sincronização de atividades (n8n) está pendente de ativação."
            : "Atividades abertas do Pipedrive (funil CS), por vencimento."
        }
        acao={
          <div
            role="group"
            aria-label="Modo de visualização"
            className="inline-flex h-9 items-center rounded-lg border bg-card p-0.5 text-sm"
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
              aria-pressed={modo === "calendario"}
              onClick={() => alternarModo("calendario")}
              className={cx(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5",
                modo === "calendario" ? "bg-primary-soft text-primary" : "text-muted-foreground",
              )}
            >
              <LayoutGrid className="h-4 w-4" /> Calendário
            </button>
          </div>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi rotulo="Atrasadas" valor={n((a) => !!a.data && a.data < hoje)} tom="critico" />
        <Kpi rotulo="Hoje" valor={n((a) => a.data === hoje)} tom="aviso" />
        <Kpi rotulo="Próximas" valor={n((a) => !!a.data && a.data > hoje)} tom="info" />
        <Kpi
          rotulo="Clientes prioritários com atividade pendente"
          valor={n((a) => !!a.data && a.data <= hoje && clientesCriticos.has(a.cliente_key))}
          tom="marca"
        />
      </div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        {modo === "lista" && (
          <div className="dcs-tabela border-b" role="tablist" aria-label="Período">
            <div className="flex min-w-max gap-1">
              {(
                [
                  ["atrasadas", "Atrasadas"],
                  ["hoje", "Hoje"],
                  ["proximas", "Próximas"],
                  ["todas", "Todas"],
                ] as [Aba, string][]
              ).map(([k, r]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={aba === k}
                  onClick={() => setAba(k)}
                  className={
                    "-mb-px border-b-2 px-3 py-2 text-sm " +
                    (aba === k
                      ? "border-primary font-medium text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground")
                  }
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        )}
        {modo === "calendario" && (
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Período do calendário"
              className="inline-flex h-9 items-center rounded-lg border bg-card p-0.5 text-sm"
            >
              {(
                [
                  ["mes", "Mês"],
                  ["semana", "Semana"],
                  ["dia", "Dia"],
                ] as [VisaoCalendario, string][]
              ).map(([v, r]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={visaoCal === v}
                  onClick={() => alternarVisaoCal(v)}
                  className={cx(
                    "inline-flex h-8 items-center rounded-md px-2.5",
                    visaoCal === v ? "bg-primary-soft text-primary" : "text-muted-foreground",
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
            {visaoCal === "mes" ? (
              <div className="flex items-center gap-1 rounded-lg border bg-card px-1 py-1">
                <button
                  type="button"
                  onClick={() => setMes(mesAnterior(mes))}
                  aria-label="Mês anterior"
                  className="grid h-8 w-8 place-items-center rounded-md hover:bg-muted"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[140px] text-center text-sm font-medium">
                  {NOME_MES[mesNum! - 1]} de {ano}
                </span>
                <button
                  type="button"
                  onClick={() => setMes(mesSeguinte(mes))}
                  aria-label="Próximo mês"
                  className="grid h-8 w-8 place-items-center rounded-md hover:bg-muted"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setMes(hoje.slice(0, 7))}
                  className="ml-1 h-8 rounded-md border px-2 text-xs hover:border-primary"
                >
                  Hoje
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1 rounded-lg border bg-card px-1 py-1">
                <button
                  type="button"
                  onClick={() =>
                    setRefData(visaoCal === "semana" ? semanaAnterior(refData) : diaAnterior(refData))
                  }
                  aria-label={visaoCal === "semana" ? "Semana anterior" : "Dia anterior"}
                  className="grid h-8 w-8 place-items-center rounded-md hover:bg-muted"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[180px] text-center text-sm font-medium">
                  {visaoCal === "semana"
                    ? `${dataBR(semana[0])} – ${dataBR(semana[6])}`
                    : `${DIA_SEMANA_LONGO[new Date(refData + "T12:00:00").getDay()]}, ${dataBR(refData)}`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setRefData(visaoCal === "semana" ? semanaSeguinte(refData) : diaSeguinte(refData))
                  }
                  aria-label={visaoCal === "semana" ? "Próxima semana" : "Próximo dia"}
                  className="grid h-8 w-8 place-items-center rounded-md hover:bg-muted"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setRefData(hoje)}
                  className="ml-1 h-8 rounded-md border px-2 text-xs hover:border-primary"
                >
                  Hoje
                </button>
              </div>
            )}
          </div>
        )}
        <Seletor rotulo="Responsável" valor={resp} opcoes={responsaveis} onChange={setResp} />
      </div>
      <Estado
        carregando={carregando}
        erro={at.error}
        vazio={
          modo === "lista" &&
          !carregando &&
          !lista.length &&
          "Nenhuma atividade encontrada com esses filtros."
        }
      >
        {modo === "calendario" && visaoCal === "dia" ? (
          <div className="rounded-xl border bg-card">
            {!diaUnico.itens.length ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Nenhuma atividade para este dia.
              </p>
            ) : (
              <ul className="divide-y">
                {diaUnico.itens.map((a) => {
                  const prioritario = clientesCriticos.has(a.cliente_key);
                  return (
                    <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{a.assunto ?? a.tipo ?? "Atividade"}</p>
                        <p className="text-xs text-muted-foreground">
                          {a.tipo ?? "—"} ·{" "}
                          {a.cliente ? (
                            <Link
                              to="/dcs/cliente/$key"
                              params={{ key: a.cliente_key }}
                              className="hover:text-primary"
                            >
                              {a.cliente.nome}
                            </Link>
                          ) : (
                            a.cliente_key
                          )}
                          {prioritario && <span className="ml-1 text-red-700">· prioritário</span>}
                          {a.owner_nome && ` · ${a.owner_nome}`}
                        </p>
                      </div>
                      {a.cliente?.deal_id && (
                        <Button variant="ghost" size="sm" asChild>
                        <a
                          href={pipedriveDeal(a.cliente.deal_id)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Abrir negócio de ${a.cliente.nome} no Pipedrive`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        </a>
                      </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : modo === "calendario" && visaoCal === "semana" ? (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <div className="grid min-w-[700px] grid-cols-7 border-b bg-surface-2 text-xs font-semibold text-muted-foreground">
              {gradeSemana.map((dia, i) => (
                <div key={dia.data} className="px-2 py-2 text-center">
                  {DIA_SEMANA[i]}
                  <span
                    className={cx(
                      "ml-1 tabular-nums",
                      dia.hoje && "rounded-full bg-primary px-1.5 text-primary-foreground",
                    )}
                  >
                    {Number(dia.data.slice(8, 10))}
                  </span>
                </div>
              ))}
            </div>
            <div className="grid min-w-[700px] grid-cols-7">
              {gradeSemana.map((dia) => (
                <div
                  key={dia.data}
                  className="min-h-[220px] border-r p-1.5 last:border-r-0 [&:not(:last-child)]:border-r"
                >
                  <div className="flex flex-col gap-1">
                    {dia.itens.slice(0, 8).map((a) => {
                      const atrasada = !!a.data && a.data < hoje;
                      const prioritario = clientesCriticos.has(a.cliente_key);
                      const corpo = (
                        <span
                          className={cx(
                            "block truncate rounded px-1.5 py-0.5 text-[11px]",
                            atrasada
                              ? "bg-red-50 text-red-700"
                              : prioritario
                                ? "bg-primary-soft text-primary"
                                : "bg-muted text-foreground",
                          )}
                          title={`${a.assunto ?? a.tipo ?? "Atividade"} · ${a.cliente?.nome ?? a.cliente_key}`}
                        >
                          {a.cliente?.nome ?? a.cliente_key}
                        </span>
                      );
                      return a.cliente ? (
                        <Link key={a.id} to="/dcs/cliente/$key" params={{ key: a.cliente_key }}>
                          {corpo}
                        </Link>
                      ) : (
                        <div key={a.id}>{corpo}</div>
                      );
                    })}
                    {dia.itens.length > 8 && (
                      <span className="px-1.5 text-[11px] text-muted-foreground">
                        +{dia.itens.length - 8} outra(s)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : modo === "calendario" ? (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <div className="grid min-w-[700px] grid-cols-7 border-b bg-surface-2 text-xs font-semibold text-muted-foreground">
              {DIA_SEMANA.map((d) => (
                <div key={d} className="px-2 py-2 text-center">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid min-w-[700px] grid-cols-7">
              {grade.map((dia) => (
                <div
                  key={dia.data}
                  className={cx(
                    "min-h-[104px] border-b border-r p-1.5 last:border-r-0",
                    !dia.noMes && "bg-surface-2/60",
                  )}
                >
                  <span
                    className={cx(
                      "inline-grid h-6 w-6 place-items-center rounded-full text-xs",
                      dia.hoje
                        ? "bg-primary font-semibold text-primary-foreground"
                        : dia.noMes
                          ? "text-foreground"
                          : "text-muted-foreground",
                    )}
                  >
                    {Number(dia.data.slice(8, 10))}
                  </span>
                  <div className="mt-1 flex flex-col gap-1">
                    {dia.itens.slice(0, 4).map((a) => {
                      const atrasada = !!a.data && a.data < hoje;
                      const prioritario = clientesCriticos.has(a.cliente_key);
                      const corpo = (
                        <span
                          className={cx(
                            "block truncate rounded px-1.5 py-0.5 text-[11px]",
                            atrasada
                              ? "bg-red-50 text-red-700"
                              : prioritario
                                ? "bg-primary-soft text-primary"
                                : "bg-muted text-foreground",
                          )}
                          title={`${a.assunto ?? a.tipo ?? "Atividade"} · ${a.cliente?.nome ?? a.cliente_key}`}
                        >
                          {a.cliente?.nome ?? a.cliente_key}
                        </span>
                      );
                      return a.cliente ? (
                        <Link key={a.id} to="/dcs/cliente/$key" params={{ key: a.cliente_key }}>
                          {corpo}
                        </Link>
                      ) : (
                        <div key={a.id}>{corpo}</div>
                      );
                    })}
                    {dia.itens.length > 4 && (
                      <span className="px-1.5 text-[11px] text-muted-foreground">
                        +{dia.itens.length - 4} outra(s)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <Tabela>
            <thead className="bg-surface-2">
              <tr>
                <th>Vencimento</th>
                <th>Tipo</th>
                <th>Assunto</th>
                <th>Cliente</th>
                <th>Responsável</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.id} className="border-t">
                  <td className={a.data && a.data < hoje ? "font-medium text-red-700" : undefined}>
                    {dataBR(a.data)}
                  </td>
                  <td>{a.tipo ?? "—"}</td>
                  <td className="max-w-[320px] truncate">{a.assunto ?? "—"}</td>
                  <td>
                    {a.cliente ? (
                      <Link
                        to="/dcs/cliente/$key"
                        params={{ key: a.cliente_key }}
                        className="hover:text-primary"
                      >
                        {a.cliente.nome}
                        {clientesCriticos.has(a.cliente_key) && (
                          <span className="ml-1 text-xs text-red-700">· prioritário</span>
                        )}
                      </Link>
                    ) : (
                      a.cliente_key
                    )}
                  </td>
                  <td>{a.owner_nome ?? "—"}</td>
                  <td>
                    {a.cliente?.deal_id && (
                      <Button variant="ghost" size="sm" asChild>
                        <a
                          href={pipedriveDeal(a.cliente.deal_id)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Abrir negócio de ${a.cliente.nome} no Pipedrive`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        </a>
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        )}
      </Estado>
      <h2 className="mb-3 mt-6 text-base font-semibold">
        Clientes ativos sem atividade futura agendada ({semAtividadeFutura.length})
      </h2>
      <Estado
        carregando={carregando}
        vazio={
          !carregando &&
          !semAtividadeFutura.length &&
          (todas.length
            ? "Todos os clientes ativos têm atividade futura agendada."
            : "Sem atividades sincronizadas ainda para calcular esta lista.")
        }
      >
        <Tabela>
          <thead className="bg-surface-2">
            <tr>
              <th>Cliente</th>
              <th>Responsável</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {semAtividadeFutura.map((l) => (
              <tr key={l.c.key} className="border-t">
                <td>
                  <Link
                    to="/dcs/cliente/$key"
                    params={{ key: l.c.key }}
                    className="hover:text-primary"
                  >
                    {l.c.nome}
                  </Link>
                </td>
                <td>{l.c.owner_nome ?? "—"}</td>
                <td>
                  <a href={pipedriveDeal(l.c.deal_id)} target="_blank" rel="noreferrer">
                    <Button variant="ghost" size="sm" aria-label="Abrir no Pipedrive">
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Button>
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      </Estado>
    </>
  );
}
