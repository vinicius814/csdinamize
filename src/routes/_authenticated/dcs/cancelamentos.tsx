/**
 * Cancelamentos e retenção (Prioridade 5). Cancelamentos = negócios do funil CS na etapa
 * "Cancelados" (stage_id=105, validada via API em 23/11/2026), com motivo (lost_reason) e data
 * (lost_time) reais do Pipedrive — dcs_cancelamentos, publicada pelo workflow n8n #15 (inativo,
 * credencial pendente; até lá a lista vem vazia, corretamente).
 *
 * Os três grupos abaixo NÃO são a mesma coisa (o pedido pede explicitamente para não confundir):
 * - Cancelado: aqui, nesta lista — saiu do funil ativo.
 * - Sem utilização: cliente ATIVO, só não está usando o produto (dcs_utilizacao, workflow já ativo).
 * - Sem acompanhamento: cliente ATIVO sem próximo contato agendado (dcs_cobertura.proximo, já ativo).
 *
 * Não calculamos taxa de churn (percentual sobre uma base de receita recorrente) — só o valor
 * registrado no Pipedrive no momento do cancelamento, rotulado como tal, nunca como "MRR".
 *
 * Incremento D (auditoria funcional, 01/12/2026): voltou ao menu principal (ver navegacao.ts) e
 * ganhou o "Relatório de cancelamento" — formulário curto, salvo em dcs_relatorios_cancelamento e
 * represado como nota ao Pipedrive (mesmo padrão de notas/atividades manuais, D51/Etapa 12: fica
 * "Aguardando Atualizar carteira" até o workflow correspondente existir e ser autorizado). Nunca
 * move o negócio de etapa nem cria/edita dcs_cancelamentos (que só vem do Pipedrive via sync).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  useAcessoDcs,
  useAlertas,
  useCancelamentos,
  useCarteira,
  useRegistrarRelatorioCancelamento,
  useRelatoriosCancelamento,
  useUtilizacao,
  type LinhaCarteira,
} from "@/lib/dcs/dados";
import { mensagemErro } from "@/lib/dcs/db";
import {
  cx,
  dataBR,
  dataHoraBR,
  Estado,
  Kpi,
  Selo,
  Seletor,
  Tabela,
  Titulo,
  moeda,
  type Tom,
} from "@/components/dcs/ui";

export const Route = createFileRoute("/_authenticated/dcs/cancelamentos")({
  component: Cancelamentos,
});

/** Cliente selecionado para registrar um relatório de cancelamento (dados já conhecidos, pré-preenchidos). */
type AlvoRelatorio = { key: string; nome: string; owner_nome: string | null; motivoSugerido?: string };

function Cancelamentos() {
  const acesso = useAcessoDcs();
  const fin = !!acesso.data?.financeiro;
  const canc = useCancelamentos();
  const carteira = useCarteira(true);
  const alertas = useAlertas();
  const uso = useUtilizacao();
  const [alvo, setAlvo] = useState<AlvoRelatorio | null>(null);

  const [periodo, setPeriodo] = useState("");
  const [resp, setResp] = useState("");
  const [motivo, setMotivo] = useState("");

  const todos = useMemo(() => canc.data ?? [], [canc.data]);
  const responsaveis = useMemo(
    () => [...new Set(todos.map((c) => c.owner_nome ?? "—"))].sort().map((r) => [r, r] as const),
    [todos],
  );
  const motivos = useMemo(
    () =>
      [...new Set(todos.map((c) => c.motivo ?? "Sem motivo registrado"))]
        .sort()
        .map((m) => [m, m] as const),
    [todos],
  );
  const periodos = useMemo(
    () =>
      [...new Set(todos.filter((c) => c.cancelado_em).map((c) => c.cancelado_em!.slice(0, 7)))]
        .sort()
        .reverse()
        .map((p) => [p, p] as const),
    [todos],
  );

  const lista = todos.filter(
    (c) =>
      (!periodo || (c.cancelado_em ?? "").startsWith(periodo)) &&
      (!resp || (c.owner_nome ?? "—") === resp) &&
      (!motivo || (c.motivo ?? "Sem motivo registrado") === motivo),
  );
  const valorTotal = lista.reduce((s, c) => s + (c.valor ?? 0), 0);

  // Clientes ATIVOS em risco (alertas distintos) / sem utilização / sem acompanhamento — para
  // retenção preventiva, nunca confundidos com a lista de cancelados acima.
  const clientesEmRisco = useMemo(() => {
    const set = new Set<string>();
    for (const a of alertas.data ?? []) set.add(a.cliente_key);
    return (carteira.data ?? []).filter((l) => l.c.ativo && set.has(l.c.key));
  }, [alertas.data, carteira.data]);
  const clientesSemUso = useMemo(
    () =>
      (carteira.data ?? []).filter(
        (l) => l.c.ativo && uso.data?.get(l.c.key)?.status === "sem_uso",
      ),
    [carteira.data, uso.data],
  );
  const clientesSemAcompanhamento = useMemo(
    () => (carteira.data ?? []).filter((l) => l.c.ativo && !l.cob?.proximo),
    [carteira.data],
  );

  const carregando = canc.isLoading;

  return (
    <>
      <Titulo
        titulo="Cancelamentos e retenção"
        sub={
          canc.data && !todos.length
            ? "Nenhum cancelamento sincronizado ainda — a sincronização (n8n) está pendente de ativação."
            : `${lista.length} cancelamento(s) no período filtrado`
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi rotulo="Cancelamentos (filtro atual)" valor={lista.length} tom="critico" />
        {fin && (
          <Kpi
            rotulo="Valor cancelado (Pipedrive)"
            valor={moeda(valorTotal)}
            detalhe="Valor do negócio no Pipedrive no momento do cancelamento — não é taxa de churn"
            tom="neutro"
          />
        )}
        <Kpi rotulo="Clientes ativos em risco" valor={clientesEmRisco.length} tom="aviso" />
        <Kpi
          rotulo="Clientes ativos sem acompanhamento"
          valor={clientesSemAcompanhamento.length}
          tom="info"
        />
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Seletor rotulo="Período" valor={periodo} opcoes={periodos} onChange={setPeriodo} />
        <Seletor rotulo="Responsável" valor={resp} opcoes={responsaveis} onChange={setResp} />
        <Seletor rotulo="Motivo" valor={motivo} opcoes={motivos} onChange={setMotivo} />
      </div>
      <Estado
        carregando={carregando}
        erro={canc.error}
        vazio={!carregando && !lista.length && "Nenhum cancelamento encontrado com esses filtros."}
      >
        <Tabela>
          <thead className="bg-surface-2">
            <tr>
              <th>Cancelado em</th>
              <th>Cliente</th>
              <th>Responsável</th>
              {fin && <th className="text-right">Valor (Pipedrive)</th>}
              <th>Motivo</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.deal_id} className="border-t">
                <td>{dataBR(c.cancelado_em)}</td>
                <td>{c.codigo ? `${c.codigo} — ${c.nome}` : (c.nome ?? "—")}</td>
                <td>{c.owner_nome ?? "—"}</td>
                {fin && <td className="text-right tabular-nums">{moeda(c.valor)}</td>}
                <td className="max-w-[320px] truncate">{c.motivo ?? "—"}</td>
                <td className="text-right">
                  <button
                    type="button"
                    onClick={() =>
                      setAlvo({
                        key: c.key,
                        nome: c.nome ?? "—",
                        owner_nome: c.owner_nome,
                        ...(c.motivo ? { motivoSugerido: c.motivo } : {}),
                      })
                    }
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Relatório
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      </Estado>

      <h2 className="mb-3 mt-8 text-base font-semibold">Retenção preventiva (clientes ativos)</h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Grupos distintos — um cliente pode aparecer em mais de um: estar em risco não significa
        estar sem uso, e sem uso não significa cancelado.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        <PainelClientes
          titulo={`Com risco identificado (${clientesEmRisco.length})`}
          linhas={clientesEmRisco}
          abrirRelatorio={setAlvo}
        />
        <PainelClientes
          titulo={`Sem utilização (${clientesSemUso.length})`}
          linhas={clientesSemUso}
          abrirRelatorio={setAlvo}
        />
        <PainelClientes
          titulo={`Sem acompanhamento agendado (${clientesSemAcompanhamento.length})`}
          linhas={clientesSemAcompanhamento}
          abrirRelatorio={setAlvo}
        />
      </div>
      <RelatorioCancelamentoSheet alvo={alvo} fechar={() => setAlvo(null)} />
    </>
  );
}

function PainelClientes({
  titulo,
  linhas,
  abrirRelatorio,
}: {
  titulo: string;
  linhas: LinhaCarteira[];
  abrirRelatorio: (a: AlvoRelatorio) => void;
}) {
  const lista = linhas;
  return (
    <div className="rounded-xl border bg-card p-4 shadow-[var(--glow-sm)]">
      <h3 className="mb-2 text-sm font-semibold">{titulo}</h3>
      {!lista.length ? (
        <p className="text-sm text-muted-foreground">Nenhum cliente neste grupo.</p>
      ) : (
        <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
          {lista.slice(0, 50).map((l) => (
            <li key={l.c.key} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">
                <Link
                  to="/dcs/cliente/$key"
                  params={{ key: l.c.key }}
                  className="hover:text-primary"
                >
                  {l.c.nome}
                </Link>
                <span className="ml-1 text-xs text-muted-foreground">
                  {l.c.owner_nome ?? "—"}
                </span>
              </span>
              <button
                type="button"
                onClick={() =>
                  abrirRelatorio({ key: l.c.key, nome: l.c.nome, owner_nome: l.c.owner_nome })
                }
                className="shrink-0 text-xs font-medium text-primary hover:underline"
              >
                Relatório
              </button>
            </li>
          ))}
          {lista.length > 50 && (
            <li className="text-xs text-muted-foreground">
              +{lista.length - 50} cliente(s) — refine pela Carteira para ver todos.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

const STATUS_RELATORIO: Record<string, [string, Tom]> = {
  aguardando_autorizacao: ["Aguardando Atualizar carteira", "aviso"],
  pendente: ["Na fila de envio", "info"],
  processando: ["Enviando…", "info"],
  concluido: ["Registrado no Pipedrive", "ok"],
  falha: ["Falha no envio", "critico"],
  ambiguo: ["Falha no envio", "critico"],
  cancelado: ["Cancelado", "neutro"],
};

/**
 * Formulário curto de relatório de cancelamento (Incremento D): os 7 campos pedidos, com
 * cliente/responsável/data já preenchidos a partir do alvo selecionado. Campos condicionais —
 * "Ação realizada" só aparece se houve tentativa de retenção. Mostra os relatórios já registrados
 * para o mesmo cliente, com o status real de envio ao Pipedrive (nunca sucesso falso).
 */
function RelatorioCancelamentoSheet({
  alvo,
  fechar,
}: {
  alvo: AlvoRelatorio | null;
  fechar: () => void;
}) {
  const registrar = useRegistrarRelatorioCancelamento(alvo?.key ?? "");
  const anteriores = useRelatoriosCancelamento(alvo?.key ?? "");
  const [motivoPrincipal, setMotivoPrincipal] = useState("");
  const [contexto, setContexto] = useState("");
  const [problema, setProblema] = useState("");
  const [tentouRetencao, setTentouRetencao] = useState<"" | "sim" | "nao">("");
  const [acaoRetencao, setAcaoRetencao] = useState("");
  const [desfecho, setDesfecho] = useState("");
  const [observacao, setObservacao] = useState("");
  const limpar = () => {
    setMotivoPrincipal("");
    setContexto("");
    setProblema("");
    setTentouRetencao("");
    setAcaoRetencao("");
    setDesfecho("");
    setObservacao("");
  };
  const enviar = () => {
    if (!motivoPrincipal.trim() || tentouRetencao === "" || !desfecho.trim()) return;
    registrar.mutate(
      {
        motivoPrincipal: motivoPrincipal.trim(),
        contexto: contexto.trim(),
        problema: problema.trim(),
        tentouRetencao: tentouRetencao === "sim",
        acaoRetencao: acaoRetencao.trim(),
        desfecho: desfecho.trim(),
        observacao: observacao.trim(),
      },
      {
        onSuccess: () => {
          limpar();
          toast.success(
            "Relatório registrado. A nota no Pipedrive fica represada até o próximo Atualizar carteira.",
          );
        },
        onError: (e) => toast.error(mensagemErro(e)),
      },
    );
  };
  return (
    <Sheet
      open={!!alvo}
      onOpenChange={(o) => {
        if (!o) {
          fechar();
          limpar();
        }
      }}
    >
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        {alvo && (
          <div className="mt-2 space-y-4">
            <div>
              <SheetTitle className="pr-6 text-base">
                Relatório de cancelamento · {alvo.nome}
              </SheetTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                {alvo.owner_nome ?? "Sem responsável"} · Data: hoje (preenchida automaticamente ao
                registrar)
              </p>
            </div>
            <div className="space-y-3">
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Motivo principal *</span>
                <input
                  value={motivoPrincipal}
                  onChange={(e) => setMotivoPrincipal(e.target.value)}
                  placeholder={alvo.motivoSugerido ?? "Ex.: preço, concorrência, falta de uso…"}
                  className="h-9 w-full rounded-md border bg-card px-2 text-sm"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Contexto resumido</span>
                <Textarea
                  rows={2}
                  value={contexto}
                  onChange={(e) => setContexto(e.target.value)}
                  placeholder="O que levou a esse pedido, resumidamente"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Problema identificado</span>
                <Textarea
                  rows={2}
                  value={problema}
                  onChange={(e) => setProblema(e.target.value)}
                  placeholder="Causa raiz, se identificada (opcional)"
                />
              </label>
              <div>
                <span className="mb-1 block text-sm font-medium">
                  Houve tentativa de retenção? *
                </span>
                <div className="flex gap-2">
                  {(["sim", "nao"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setTentouRetencao(v)}
                      className={cx(
                        "h-9 rounded-md border px-3 text-sm",
                        tentouRetencao === v
                          ? "border-primary bg-primary-soft text-primary"
                          : "bg-card text-muted-foreground",
                      )}
                    >
                      {v === "sim" ? "Sim" : "Não"}
                    </button>
                  ))}
                </div>
              </div>
              {/* Campo condicional (o pedido explicitamente pede isso): só aparece quando há
                  tentativa de retenção a descrever — evita pergunta redundante. */}
              {tentouRetencao === "sim" && (
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Ação realizada</span>
                  <Textarea
                    rows={2}
                    value={acaoRetencao}
                    onChange={(e) => setAcaoRetencao(e.target.value)}
                    placeholder="O que foi oferecido/feito para tentar reter"
                  />
                </label>
              )}
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Desfecho *</span>
                <Textarea
                  rows={2}
                  value={desfecho}
                  onChange={(e) => setDesfecho(e.target.value)}
                  placeholder="Resultado final — cancelou, reverteu, aguardando…"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Observação complementar</span>
                <Textarea
                  rows={2}
                  value={observacao}
                  onChange={(e) => setObservacao(e.target.value)}
                  placeholder="Opcional"
                />
              </label>
              <p className="text-xs text-muted-foreground">
                Ao registrar, fica salvo aqui e uma nota estruturada entra na fila para o
                Pipedrive — o envio real só acontece no próximo "Atualizar carteira"
                (Integrações).
              </p>
              <Button
                className="w-full"
                disabled={
                  !motivoPrincipal.trim() ||
                  tentouRetencao === "" ||
                  !desfecho.trim() ||
                  registrar.isPending
                }
                onClick={enviar}
              >
                {registrar.isPending ? "Registrando…" : "Registrar relatório"}
              </Button>
            </div>
            {!!anteriores.data?.length && (
              <div className="border-t pt-3">
                <h3 className="mb-2 text-sm font-semibold">
                  Relatórios já registrados ({anteriores.data.length})
                </h3>
                <ul className="space-y-2">
                  {anteriores.data.map((r) => {
                    const [rot, tom] = STATUS_RELATORIO[r.status] ?? [r.status, "neutro" as Tom];
                    return (
                      <li key={r.id} className="rounded-lg border bg-surface-2 p-2.5 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            {r.autor_nome ?? "Analista"} · {dataHoraBR(r.criado_em)}
                          </span>
                          <Selo tom={tom}>{rot}</Selo>
                        </div>
                        <p className="mt-1 font-medium">{r.motivo_principal}</p>
                        <p className="text-xs text-muted-foreground">
                          Tentou retenção: {r.tentou_retencao ? "Sim" : "Não"} · Desfecho:{" "}
                          {r.desfecho}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
