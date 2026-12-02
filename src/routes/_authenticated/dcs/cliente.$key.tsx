import { Dica } from "@/components/dcs/Ajuda";
import { DICA_KPI, type Termo } from "@/lib/dcs/ajuda";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ArrowLeft, Copy, ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth";
import * as M from "@/lib/dcs/motor";
import type { DcsAcao, DcsDiagnostico, StatusAcao } from "@/lib/dcs/db";
import { mensagemErro } from "@/lib/dcs/db";
import {
  hojeSP,
  toDiag,
  useAcessoDcs,
  useAtividades,
  useAtividadesManuais,
  useAtualizarAcao,
  useCliente,
  useConfig,
  useCriarAtividadeManual,
  useIniciarAnalise,
  useNotasCliente,
  useRegistrarNota,
  useTiposAtividade,
} from "@/lib/dcs/dados";
import { useAnalistas, useUtilizacao, useCarteira } from "@/lib/dcs/dados";
import { proximoElegivel } from "@/lib/dcs/fila";
import { agruparPorCausaRaiz } from "@/lib/dcs/plano";
import { nomeEtapaOnboarding, ETAPA_CANCELAMENTO_ONBOARDING } from "@/lib/dcs/onboarding";
import { TIPO as TIPO_ALERTA, detalhe as detalheAlerta } from "./alertas";
import type { DcsAlerta, DcsPipelineOnboarding } from "@/lib/dcs/db";

const buscaCarteira = () => {
  try {
    return JSON.parse(sessionStorage.getItem("dcs:carteira-busca") ?? "{}") as Record<
      string,
      unknown
    >;
  } catch {
    return {};
  }
};
import { PainelUtilizacao, RegistroPipedrive } from "@/components/dcs/Utilizacao";
import * as SU from "@/lib/dcs/semuso";
import { EditorDiagnostico } from "@/components/dcs/Diagnostico";
import { AcoesAnalise } from "@/components/dcs/AcoesAnalise";
import { NovaAcao } from "@/components/dcs/NovaAcao";
import {
  cx,
  dataBR,
  dataHoraBR,
  Estado,
  Indice,
  moeda,
  Painel,
  pipedriveDeal,
  Selo,
  SeloCobertura,
  SeloPrioridade,
  type Tom,
} from "@/components/dcs/ui";

/**
 * Redesenho do Cliente 360 (Incremento B, 01/12/2026): o menu interno passa a ser Resumo e
 * histórico / Análise da conta / Oportunidades / Relacionamento / Onboarding (quando aplicável) —
 * "Evolução" deixou de ser aba própria; a comparação entre ciclos que ela mostrava virou parte do
 * Resumo. "Histórico" também deixou de ser aba própria pelo mesmo motivo. "Mensagens sugeridas"
 * (texto gerado a partir do diagnóstico, não histórico real) segue acessível, só reposicionada.
 */
type Aba = "resumo" | "diagnostico" | "plano" | "notas" | "onboarding" | "mensagens";
export const Route = createFileRoute("/_authenticated/dcs/cliente/$key")({
  validateSearch: (s: Record<string, unknown>): { aba?: Aba | undefined } => ({
    aba: (["diagnostico", "plano", "notas", "onboarding", "mensagens"] as const).find(
      (a) => a === s["aba"],
    ),
  }),
  component: Cliente,
});

const A = M.artefato;
/** Categorias da metodologia (mesma ordem usada nas abas do diagnóstico), para o agrupamento do plano (D52). */
const CATS_PLANO = A.CATS as unknown as { id: string; name: string }[];
/** Os três campos editáveis de uma ação do plano, usados por LinhaAcao e pela função salvar() de Plano. */
type CamposAcao = Partial<Pick<DcsAcao, "status" | "prioridade" | "responsavel" | "prazo" | "observacoes">>;

function Cliente() {
  const { key } = Route.useParams();
  const { session, perfil } = useAuth();
  const eu = session?.user.id;
  const qc = useQueryClient();
  const q = useCliente(key);
  const conf = useConfig();
  const acesso = useAcessoDcs();
  const iniciar = useIniciarAnalise();
  const nomesAnalistas = useAnalistas();
  const util = useUtilizacao();
  const carteira = useCarteira();
  const busca = Route.useSearch();
  const navegar = Route.useNavigate();
  const aba: Aba = busca.aba ?? "resumo";
  const setAba = (a: Aba) =>
    void navegar({ search: { aba: a === "resumo" ? undefined : a }, replace: true });
  const podeEditar = !!acesso.data?.editar;
  const recarregar = () => {
    void qc.invalidateQueries({ queryKey: ["dcs"] });
  };

  const dados = q.data;
  const atual = dados?.diagnosticos[0] ?? null;
  const cfg = conf.data?.cfg;
  const uso = util.data?.get(key) ?? null;
  const ultimoConcluido = dados?.diagnosticos.find((d) => d.status === "concluido") ?? null;
  const indiceUso = SU.indiceExibido(ultimoConcluido, uso);
  const cob = useMemo(() => {
    if (!dados || !cfg) return null;
    const lim = M.limitesCobertura(
      { ownerId: dados.cliente?.owner_id ?? null, mrr: dados.mrr },
      cfg.cov,
    );
    return M.statusCobertura(
      dados.cobertura?.data_contato_efetivo,
      lim,
      hojeSP(),
      !!dados.cobertura,
    );
  }, [dados, cfg]);
  // Principal alerta (resumo executivo): o primeiro risco já vem ordenado por relevância da
  // própria consulta (useCliente) — reaproveita dados.riscos, sem nova consulta.
  const principalRisco = dados?.riscos[0];

  const comecar = () =>
    iniciar.mutate(key, {
      onSuccess: () => toast.success("Análise iniciada e vinculada a você."),
      onError: (e) => toast.error(mensagemErro(e)),
    });

  return (
    <Estado
      carregando={q.isLoading || conf.isLoading}
      erro={q.error}
      vazio={!q.isLoading && !dados?.cliente && "Cliente não encontrado ou sem permissão."}
    >
      {dados?.cliente && cfg && (
        <>
          <Link
            to="/dcs/carteira"
            search={buscaCarteira() as never}
            className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Carteira de clientes
          </Link>
          <section className="mb-5 rounded-xl border bg-card p-5 shadow-[var(--glow-sm)]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight">{dados.cliente.nome}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  {dados.cliente.codigo && <span>Código {dados.cliente.codigo}</span>}
                  <span>Responsável: {dados.cliente.owner_nome ?? "—"}</span>
                  <span>
                    {(A.STAGES as Record<number, string>)[dados.cliente.stage_id]?.trim()}
                  </span>
                  {dados.cliente.segmento === "ecommerce" && <Selo tom="info">e-commerce</Selo>}
                  {!dados.cliente.ativo && <Selo tom="aviso">Inativo na carteira</Selo>}
                  {dados.onboarding.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAba("onboarding")}
                      className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800 hover:bg-sky-200"
                    >
                      Em onboarding
                    </button>
                  )}
                  {/* Resumo executivo (Incremento B, 01/12/2026): principal alerta no cabeçalho, para
                      leitura rápida sem precisar abrir o Radar nem rolar até o painel de riscos. */}
                  {principalRisco && (
                    <Selo tom={TIPO_ALERTA[principalRisco.tipo][1]} title={detalheAlerta(principalRisco)}>
                      {TIPO_ALERTA[principalRisco.tipo][0]}
                    </Selo>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <AcoesAnalise
                  clienteKey={key}
                  clienteNome={dados.cliente.nome}
                  ativo={dados.cliente.ativo}
                  status={
                    !atual
                      ? "aguardando"
                      : atual.status === "em_analise"
                        ? "em_andamento"
                        : "concluido"
                  }
                  diag={atual}
                  aoAbrirAba={(a) => setAba(a === "historico" ? "resumo" : a)}
                  utilizacao={{ atual: uso, ownerId: dados.cliente.owner_id, mrr: dados.mrr }}
                />
                <Button variant="outline" size="sm" asChild>
                  <a href={pipedriveDeal(dados.cliente.deal_id)} target="_blank" rel="noreferrer">
                    <ExternalLink className="mr-1 h-4 w-4" /> Abrir no Pipedrive
                  </a>
                </Button>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t pt-4 text-sm sm:grid-cols-3 xl:grid-cols-6">
              <Dado rotulo="Índice">
                {!indiceUso.disponivel ? (
                  <span
                    className="text-muted-foreground"
                    title="Conta sem utilização: índice não aplicável"
                  >
                    Indisponível
                    {indiceUso.ultimo && (
                      <span className="block text-xs">
                        Último {indiceUso.ultimo.valor} · {dataBR(indiceUso.ultimo.data)}
                      </span>
                    )}
                  </span>
                ) : atual?.status === "concluido" ? (
                  <Indice
                    valor={atual.indice}
                    faixa={(atual.derivado as { band?: string } | null)?.band ?? null}
                  />
                ) : atual ? (
                  <span className="text-muted-foreground">Em análise</span>
                ) : (
                  <span className="text-muted-foreground">Sem diagnóstico</span>
                )}
              </Dado>
              <Dado rotulo="% analisado">
                {atual?.completude != null ? `${atual.completude}%` : "—"}
              </Dado>
              <Dado rotulo="Cobertura">
                {cob ? <SeloCobertura k={cob.k} dias={cob.dias} /> : "—"}
              </Dado>
              <Dado rotulo="Último contato efetivo">
                {dataBR(dados.cobertura?.data_contato_efetivo)}
                {dados.cobertura?.contato_por_atividade?.subject && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {dados.cobertura.contato_por_atividade.subject}
                  </span>
                )}
              </Dado>
              <Dado rotulo="Próxima atividade">
                {dataBR(dados.cobertura?.proximo?.date)}
                {dados.cobertura?.proximo?.subject && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {dados.cobertura.proximo.subject}
                  </span>
                )}
              </Dado>
              <Dado rotulo="Valor (Pipedrive)">
                {acesso.data?.financeiro ? moeda(dados.mrr) : "Restrito"}
              </Dado>
            </dl>
          </section>
          <PainelUtilizacao
            cliente={{
              key,
              nome: dados.cliente.nome,
              ownerId: dados.cliente.owner_id,
              mrr: dados.mrr,
              criticidade: dados.acoes.some(
                (a) =>
                  !a.obsoleta &&
                  a.prioridade === "critica" &&
                  !["implementado", "nao_aprovado"].includes(a.status),
              )
                ? "critica"
                : dados.acoes.some(
                      (a) =>
                        !a.obsoleta &&
                        a.prioridade === "alta" &&
                        !["implementado", "nao_aprovado"].includes(a.status),
                    )
                  ? "alta"
                  : null,
            }}
            atual={uso}
            podeEditar={podeEditar && dados.cliente.ativo}
            ultimoIndice={indiceUso.ultimo}
          />
          <div
            className="dcs-tabela mb-4 mt-5 border-b"
            role="tablist"
            aria-label="Seções do cliente"
            data-tour="abas-cliente360"
          >
            <div className="flex min-w-max gap-1">
              {(
                [
                  ["resumo", "Resumo e histórico"],
                  ["diagnostico", "Análise da conta"],
                  [
                    "plano",
                    `Oportunidades (${dados.acoes.filter((a) => !a.obsoleta && !["implementado", "nao_aprovado"].includes(a.status)).length})`,
                  ],
                  ["notas", "Relacionamento"],
                  ...(dados.onboarding.length
                    ? ([["onboarding", `Onboarding (${dados.onboarding.length})`]] as [
                        Aba,
                        string,
                      ][])
                    : []),
                  ["mensagens", "Mensagens sugeridas"],
                ] as [Aba, string][]
              ).map(([k, r]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={aba === k}
                  onClick={() => setAba(k)}
                  className={cx(
                    "-mb-px border-b-2 px-3 py-2 text-sm",
                    aba === k
                      ? "border-primary font-medium text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {aba === "resumo" && (
            <ResumoHistorico
              clienteKey={key}
              nome={dados.cliente.nome}
              dealId={dados.cliente.deal_id}
              dealIds={dados.cliente.deal_ids}
              riscos={dados.riscos}
              onboarding={dados.onboarding}
              diags={dados.diagnosticos}
              eu={eu}
              cfg={cfg}
            />
          )}

          {aba === "diagnostico" &&
            (!atual || atual.status === "concluido" ? (
              <div className="rounded-lg border bg-card p-6">
                <p className="text-sm">
                  {atual
                    ? `Último ciclo (${atual.ciclo}) concluído em ${dataBR(atual.concluido_em)}. Próxima revisão: ${dataBR(atual.proxima_revisao)}.`
                    : "Este cliente ainda não tem diagnóstico."}
                </p>
                {atual && (
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <Indice valor={atual.indice} />
                    <RegistroPipedrive
                      diagId={atual.id}
                      dealId={dados.cliente.deal_id}
                      podeReprocessar={atual.analista_id === eu || acesso.data?.perfil === "admin"}
                    />
                  </div>
                )}
                {atual?.status === "concluido" &&
                  (() => {
                    const prox = proximoElegivel(
                      carteira.data ?? [],
                      util.data ?? new Map(),
                      key,
                      dados.cliente.owner_id,
                    );
                    return prox ? (
                      <p className="mt-3 text-sm">
                        Próximo cliente elegível:{" "}
                        <Link
                          to="/dcs/cliente/$key"
                          params={{ key: prox.c.key }}
                          className="font-medium text-primary hover:underline"
                        >
                          {prox.c.nome} →
                        </Link>
                        <span className="ml-1 text-xs text-muted-foreground">
                          ({prox.c.owner_nome ?? "sem responsável"}, ainda sem diagnóstico)
                        </span>
                      </p>
                    ) : null;
                  })()}
                {uso?.status === "sem_uso" && (
                  <p className="mt-3 rounded-lg bg-surface-2 p-3 text-sm text-muted-foreground">
                    Diagnóstico dispensado temporariamente: a conta está sem utilização. Use a
                    revisão rápida acima; quando a utilização for retomada, a conta volta ao fluxo
                    normal.
                  </p>
                )}
                {dados.cliente.ativo && podeEditar && (
                  <Button
                    className="mt-4"
                    variant={uso?.status === "sem_uso" ? "outline" : "default"}
                    onClick={comecar}
                    disabled={iniciar.isPending}
                  >
                    {atual ? `Iniciar ciclo ${atual.ciclo + 1}` : "Iniciar análise"}
                  </Button>
                )}
                {atual && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    O novo ciclo parte das respostas anteriores; o ciclo concluído fica preservado
                    no histórico.
                  </p>
                )}
              </div>
            ) : (atual.analista_id !== eu && acesso.data?.perfil !== "admin") || !podeEditar ? (
              <>
                <div className="mb-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-800">
                  {podeEditar
                    ? "Análise em andamento por outro analista. Você vê em modo leitura."
                    : "Seu perfil permite apenas consulta."}
                </div>
                <EditorDiagnostico
                  key={atual.id + atual.versao}
                  diag={atual}
                  cfg={cfg}
                  editavel={false}
                  cliente={dados.cliente}
                  analistaNome={nomesAnalistas.data?.get(atual.analista_id) ?? ""}
                  acoes={dados.acoes}
                  anterior={dados.diagnosticos[1] ?? null}
                  onMudou={recarregar}
                />
              </>
            ) : (
              <EditorDiagnostico
                key={atual.id}
                diag={atual}
                cfg={cfg}
                editavel
                cliente={dados.cliente}
                analistaNome={nomesAnalistas.data?.get(atual.analista_id) ?? perfil?.nome ?? ""}
                acoes={dados.acoes}
                anterior={dados.diagnosticos[1] ?? null}
                onMudou={recarregar}
              />
            ))}

          {aba === "plano" && <Plano clienteKey={key} acoes={dados.acoes} />}
          {aba === "notas" && <Relacionamento clienteKey={key} />}
          {aba === "onboarding" && <OnboardingAba negocios={dados.onboarding} />}
          {aba === "mensagens" && <Mensagens nome={dados.cliente.nome} diag={atual} cfg={cfg} />}
        </>
      )}
    </Estado>
  );
}

const DICA_DADO: Record<string, Termo> = {
  ...DICA_KPI,
  "% analisado": "analisado",
  Utilização: "semUso",
  "Próxima atividade": "diasSemContato",
};

/**
 * Resumo e histórico (Incremento B, 01/12/2026): linha do tempo cronológica única combinando
 * atividades reais do Pipedrive, notas manuais, diagnósticos concluídos e entrada na etapa de
 * onboarding — sem duplicar nenhuma das fontes, só lendo e ordenando por data. Substitui as
 * antigas abas "Evolução" (comparação entre ciclos, preservada abaixo) e "Histórico" (tabela de
 * ciclos, preservada abaixo).
 */
type ItemLinha = { data: string; tipo: string; titulo: string; sub?: string };
function ResumoHistorico({
  clienteKey,
  nome,
  dealId,
  dealIds,
  riscos,
  onboarding,
  diags,
  eu,
  cfg,
}: {
  clienteKey: string;
  nome: string;
  dealId: number;
  dealIds: number[];
  riscos: DcsAlerta[];
  onboarding: DcsPipelineOnboarding[];
  diags: DcsDiagnostico[];
  eu?: string | undefined;
  cfg: M.Config;
}) {
  const notas = useNotasCliente(clienteKey);
  const todasAtividades = useAtividades();
  const [verTudo, setVerTudo] = useState(false);
  const linha = useMemo(() => {
    const itens: ItemLinha[] = [];
    for (const a of todasAtividades.data ?? [])
      if (a.cliente_key === clienteKey && a.data)
        itens.push({
          data: a.data,
          tipo: "atividade",
          titulo: a.assunto ?? a.tipo ?? "Atividade",
          ...(a.owner_nome ? { sub: a.owner_nome } : {}),
        });
    for (const n of notas.data ?? [])
      itens.push({
        data: n.criado_em.slice(0, 10),
        tipo: "nota",
        titulo: n.texto.length > 140 ? n.texto.slice(0, 140) + "…" : n.texto,
        ...(n.autor_nome ? { sub: n.autor_nome } : {}),
      });
    for (const d of diags)
      if (d.status === "concluido" && d.concluido_em)
        itens.push({
          data: d.concluido_em.slice(0, 10),
          tipo: "diagnostico",
          titulo: `Diagnóstico concluído (ciclo ${d.ciclo}) — índice ${d.indice ?? "indisponível"}`,
        });
    for (const n of onboarding)
      if (n.entrada_etapa_em)
        itens.push({
          data: n.entrada_etapa_em.slice(0, 10),
          tipo: "onboarding",
          titulo: `Onboarding: entrou na etapa "${nomeEtapaOnboarding(n.stage_id)}"`,
        });
    return itens.sort((a, b) => b.data.localeCompare(a.data));
  }, [todasAtividades.data, notas.data, diags, onboarding, clienteKey]);
  const visiveis = verTudo ? linha : linha.slice(0, 15);
  const ROTULO_TIPO: Record<string, [string, Tom]> = {
    atividade: ["Atividade", "info"],
    nota: ["Nota", "neutro"],
    diagnostico: ["Diagnóstico", "ok"],
    onboarding: ["Onboarding", "aviso"],
  };
  return (
    <div className="space-y-4">
      {/* Negócios relacionados (resumo executivo): voltou a existir após ter sido removida por
          engano do cabeçalho nesta mesma rodada — uma organização pode ter vários negócios. */}
      {dealIds.length > 1 && (
        <Painel titulo="Negócios relacionados">
          <ul className="space-y-1.5 text-sm">
            {dealIds.map((id) => (
              <li key={id} className="flex items-center justify-between gap-2">
                <span>
                  Negócio #{id}
                  {id === dealId && <span className="ml-1 text-xs text-muted-foreground">(principal)</span>}
                </span>
                <Button variant="ghost" size="sm" asChild>
                  <a
                    href={pipedriveDeal(id)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Abrir negócio #${id} no Pipedrive`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        </Painel>
      )}
      {riscos.length > 0 && (
        <Painel titulo={`Riscos (${riscos.length})`}>
          <ul className="space-y-2 text-sm">
            {riscos.map((r) => (
              <li key={r.id}>
                <Selo tom={TIPO_ALERTA[r.tipo][1]}>{TIPO_ALERTA[r.tipo][0]}</Selo>
                <p className="mt-1 text-xs text-muted-foreground">{detalheAlerta(r)}</p>
              </li>
            ))}
          </ul>
        </Painel>
      )}
      <Painel
        titulo="Linha do tempo"
        sub="Atividades, notas, diagnósticos e onboarding — na ordem real em que aconteceram."
        semPadding
      >
        {todasAtividades.isLoading || notas.isLoading ? (
          <p className="p-4 text-sm text-muted-foreground">Carregando…</p>
        ) : !linha.length ? (
          <p className="p-4 text-sm text-muted-foreground">
            Nenhum evento registrado ainda para este cliente.
          </p>
        ) : (
          <>
            <ul className="divide-y">
              {visiveis.map((it, i) => {
                const [rot, tom] = ROTULO_TIPO[it.tipo] ?? [it.tipo, "neutro" as Tom];
                return (
                  <li key={i} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Selo tom={tom}>{rot}</Selo>
                        {it.sub && <span className="text-xs text-muted-foreground">{it.sub}</span>}
                      </div>
                      <p className="mt-0.5 truncate">{it.titulo}</p>
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {dataBR(it.data)}
                    </span>
                  </li>
                );
              })}
            </ul>
            {linha.length > 15 && !verTudo && (
              <button
                type="button"
                onClick={() => setVerTudo(true)}
                className="w-full border-t px-4 py-2.5 text-center text-xs font-medium text-primary hover:bg-surface-2"
              >
                Carregar histórico anterior ({linha.length - 15} evento(s))
              </button>
            )}
          </>
        )}
      </Painel>
      <Historico diags={diags} eu={eu} cfg={cfg} />
    </div>
  );
}

/**
 * Onboarding (Etapa 7 do redesenho, 29/11/2026): virou aba própria, condicional — só aparece
 * quando a organização tem negócio no funil Pipedrive id 1 (antes era um painel sempre fixo na
 * ficha, mesmo para a maioria dos clientes que nunca tiveram onboarding). Lê
 * dcs_pipeline_onboarding pela mesma organização; o workflow de sincronização (n8n #13) ainda
 * está inativo (aguardando credencial manual — ver docs/GESTOR_MVP_STATUS.md), então até lá isto
 * mostra corretamente "indisponível" em vez de qualquer dado inventado.
 */
function OnboardingAba({ negocios }: { negocios: DcsPipelineOnboarding[] }) {
  return (
    <Painel titulo={`Negócios de onboarding (${negocios.length})`}>
      <Onboarding360 negocios={negocios} />
    </Painel>
  );
}
function Onboarding360({ negocios }: { negocios: DcsPipelineOnboarding[] }) {
  if (!negocios.length)
    return (
      <p className="text-sm text-muted-foreground">
        Sem negócio de onboarding sincronizado para esta organização.
      </p>
    );
  return (
    <ul className="space-y-2 text-sm">
      {negocios.map((n) => (
        <li key={n.key}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{n.titulo ?? `Negócio #${n.deal_id}`}</span>
            <Button variant="ghost" size="sm" asChild>
              <a
                href={pipedriveDeal(n.deal_id)}
                target="_blank"
                rel="noreferrer"
                aria-label={`Abrir ${n.titulo ?? `negócio #${n.deal_id}`} no Pipedrive`}
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              </a>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {nomeEtapaOnboarding(n.stage_id)}
            {n.stage_id === ETAPA_CANCELAMENTO_ONBOARDING && (
              <span className="ml-1 text-red-700">· bloqueado/suspenso/cancelado</span>
            )}
            {!n.ativo && " · inativo"}
            {n.entrada_etapa_em && ` · desde ${dataBR(n.entrada_etapa_em)}`}
          </p>
        </li>
      ))}
    </ul>
  );
}
function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        {rotulo}
        {DICA_DADO[rotulo] && <Dica termo={DICA_DADO[rotulo]} rotulo={rotulo} />}
      </dt>
      <dd className="mt-0.5 font-medium">{children}</dd>
    </div>
  );
}

export const STATUS_ACAO: [StatusAcao, string][] = [
  ["aguardando_contato", "Aguardando contato"],
  ["aguardando_cliente", "Aguardando retorno do cliente"],
  ["aguardando_aprovacao", "Aguardando aprovação"],
  ["em_implementacao", "Em implementação"],
  ["aguardando_ativacao", "Aguardando ativação pelo cliente"],
  ["implementado", "Implementado"],
  ["nao_aprovado", "Não aprovado"],
];
const QUEM: Record<string, string> = {
  dinamize: "Dinamize",
  cliente: "Cliente",
  ambos: "Dinamize e cliente",
};

function Plano({ clienteKey, acoes }: { clienteKey: string; acoes: DcsAcao[] }) {
  const atualizar = useAtualizarAcao(clienteKey);
  const [verObsoletas, setVerObsoletas] = useState(false);
  const [agrupado, setAgrupado] = useState(true);
  const lista = acoes.filter((a) => verObsoletas || !a.obsoleta);
  const salvar = (a: DcsAcao, campos: CamposAcao) =>
    atualizar.mutate(
      { id: a.id, versao: a.versao, campos },
      {
        onError: (e) => toast.error(mensagemErro(e)),
        onSuccess: () => toast.success("Ação atualizada"),
      },
    );
  // Agrupamento visual por causa raiz (D52): mesma ordem das categorias do diagnóstico; categorias
  // sem correspondência (ação manual sem categoria reconhecida) caem em "Outros", sempre por último.
  const grupos = useMemo(
    () => agruparPorCausaRaiz(lista, CATS_PLANO, agrupado),
    [lista, agrupado],
  );
  return (
    <Painel
      titulo="Plano de ação"
      acao={
        <span className="flex flex-wrap items-center gap-3">
          <NovaAcao clienteKey={clienteKey} />
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={agrupado}
              onChange={(e) => setAgrupado(e.target.checked)}
            />{" "}
            Agrupar por causa raiz
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={verObsoletas}
              onChange={(e) => setVerObsoletas(e.target.checked)}
            />{" "}
            Mostrar resolvidas em ciclos anteriores
          </label>
        </span>
      }
    >
      {!lista.length ? (
        <p className="text-sm text-muted-foreground">
          O plano é gerado ao concluir a análise. Você também pode criar ações manuais.
        </p>
      ) : (
        <div className="space-y-5">
          {grupos.map((g) => (
            <div key={g.id || "flat"}>
              {g.nome && (
                <h3 className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {g.nome}
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-normal normal-case tabular-nums text-muted-foreground">
                    {g.itens.length}
                  </span>
                </h3>
              )}
              <div className="divide-y">
                {g.itens.map((a) => (
                  <LinhaAcao key={a.id} a={a} salvar={salvar} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Painel>
  );
}

/** Uma ação do plano: prioridade/ganho rápido/reincidência, texto, observações e os 3 campos editáveis. */
function LinhaAcao({
  a,
  salvar,
}: {
  a: DcsAcao;
  salvar: (a: DcsAcao, campos: CamposAcao) => void;
}) {
  const atrasada =
    a.prazo && a.prazo < hojeSP() && !["implementado", "nao_aprovado"].includes(a.status);
  return (
    <div
      className={cx("grid gap-3 py-3 md:grid-cols-[1fr_220px_150px]", a.obsoleta && "opacity-60")}
    >
      <div className="text-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <SeloPrioridade p={a.prioridade} />
          {a.ganho_rapido && <Selo tom="ok">Ganho rápido</Selo>}
          {a.reincidencias > 0 && <Selo tom="critico">Reincidência ×{a.reincidencias}</Selo>}
          {a.obsoleta && <Selo>Não reapareceu no ciclo {a.ultimo_ciclo + 1}</Selo>}
        </div>
        <p className="mt-1 font-medium">{a.acao}</p>
        <p className="text-muted-foreground">{a.problema}</p>
        {a.beneficio && <p className="text-xs text-muted-foreground">Benefício: {a.beneficio}</p>}
        <p className="mt-1 text-xs text-muted-foreground">
          Execução: {QUEM[a.quem ?? "ambos"]} · Complexidade {a.complexidade ?? "—"} · Ciclo{" "}
          {a.primeiro_ciclo}
          {a.primeiro_ciclo !== a.ultimo_ciclo ? `–${a.ultimo_ciclo}` : ""}
        </p>
        <Textarea
          className="mt-2"
          rows={1}
          placeholder="Observações"
          defaultValue={a.observacoes ?? ""}
          onBlur={(e) =>
            e.target.value !== (a.observacoes ?? "") &&
            salvar(a, { observacoes: e.target.value })
          }
        />
      </div>
      <div className="space-y-2">
        <select
          value={a.status}
          onChange={(e) => salvar(a, { status: e.target.value as StatusAcao })}
          className="h-9 w-full rounded-md border bg-card px-2 text-sm"
        >
          {STATUS_ACAO.map(([k, r]) => (
            <option key={k} value={k}>
              {r}
            </option>
          ))}
        </select>
        <input
          className="h-9 w-full rounded-md border bg-card px-2 text-sm"
          placeholder="Responsável interno"
          defaultValue={a.responsavel ?? ""}
          onBlur={(e) =>
            e.target.value !== (a.responsavel ?? "") &&
            salvar(a, { responsavel: e.target.value })
          }
        />
      </div>
      <div>
        <input
          type="date"
          className={cx(
            "h-9 w-full rounded-md border bg-card px-2 text-sm",
            atrasada && "border-red-400 text-red-700",
          )}
          defaultValue={a.prazo ?? ""}
          onBlur={(e) =>
            e.target.value !== (a.prazo ?? "") && salvar(a, { prazo: e.target.value || null })
          }
        />
        {atrasada && <p className="mt-1 text-xs text-red-700">Atrasada</p>}
      </div>
    </div>
  );
}

/** Status de envio da nota/atividade ao Pipedrive (D51/Etapa 12): represada até o próximo "Atualizar carteira". */
const STATUS_NOTA: Record<string, [string, Tom]> = {
  aguardando_autorizacao: ["Aguardando Atualizar carteira", "aviso"],
  pendente: ["Na fila de envio", "info"],
  processando: ["Enviando…", "info"],
  concluido: ["Registrado no Pipedrive", "ok"],
  falha: ["Falha no envio", "critico"],
  ambiguo: ["Falha no envio", "critico"],
  cancelado: ["Cancelado", "neutro"],
};

/**
 * Relacionamento (Etapa 7 do redesenho, 28/11/2026 — antes "Notas e registros", D51): reúne o
 * histórico real de contato com o cliente — atividades do Pipedrive (dcs_atividades, mesma fonte
 * da central de Atividades), notas manuais e, agora (Etapa 12), criação de novas atividades para
 * o Pipedrive — em vez de ficar espalhado em abas separadas.
 *
 * IMPORTANTE sobre a nova atividade (Etapa 12): ela é salva aqui e represada como job, igual à
 * nota — mas até o workflow n8n que processa esse tipo de job ser construído e autorizado a
 * rodar, o status fica para sempre em "Aguardando Atualizar carteira". Isso é esperado: a
 * funcionalidade já pode ser usada e testada sem nenhum risco de escrever de verdade no
 * Pipedrive antes da hora (ver docs/GESTOR_MVP_STATUS.md).
 */
function Relacionamento({ clienteKey }: { clienteKey: string }) {
  const notas = useNotasCliente(clienteKey);
  const criar = useRegistrarNota(clienteKey);
  const ativManuais = useAtividadesManuais(clienteKey);
  const criarAtiv = useCriarAtividadeManual(clienteKey);
  const tipos = useTiposAtividade(true);
  const todasAtividades = useAtividades();
  const [texto, setTexto] = useState("");
  const [novaAtiv, setNovaAtiv] = useState({
    tipo: "",
    assunto: "",
    descricao: "",
    data: hojeSP(),
    hora: "",
  });
  const hoje = hojeSP();
  const atividades = useMemo(
    () =>
      (todasAtividades.data ?? [])
        .filter((a) => a.cliente_key === clienteKey)
        .sort((a, b) => (b.data ?? "").localeCompare(a.data ?? "")),
    [todasAtividades.data, clienteKey],
  );
  const proxima = useMemo(() => atividades.find((a) => !!a.data && a.data >= hoje), [atividades, hoje]);
  const enviar = () => {
    const t = texto.trim();
    if (!t) return;
    criar.mutate(t, {
      onSuccess: () => {
        setTexto("");
        toast.success("Nota registrada. Será enviada ao Pipedrive na próxima Atualizar carteira.");
      },
      onError: (e) => toast.error(mensagemErro(e)),
    });
  };
  const criarAtividade = () => {
    if (!novaAtiv.tipo || !novaAtiv.assunto.trim() || !novaAtiv.data) return;
    criarAtiv.mutate(
      { ...novaAtiv, assunto: novaAtiv.assunto.trim() },
      {
        onSuccess: () => {
          setNovaAtiv({ tipo: "", assunto: "", descricao: "", data: hojeSP(), hora: "" });
          toast.success(
            "Atividade registrada. Fica represada até o workflow de envio ao Pipedrive ser autorizado.",
          );
        },
        onError: (e) => toast.error(mensagemErro(e)),
      },
    );
  };
  return (
    <div className="space-y-4">
      {proxima && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-900">
          Próximo compromisso: <strong>{proxima.assunto ?? proxima.tipo ?? "Atividade"}</strong> em{" "}
          {dataBR(proxima.data)}
          {proxima.owner_nome && ` · ${proxima.owner_nome}`}
        </div>
      )}
      <Painel titulo="Nova atividade">
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr]">
            <select
              value={novaAtiv.tipo}
              onChange={(e) => setNovaAtiv({ ...novaAtiv, tipo: e.target.value })}
              className="h-9 rounded-md border bg-card px-2 text-sm"
            >
              <option value="">Tipo de atividade…</option>
              {(tipos.data ?? []).map((t) => (
                <option key={t.chave} value={t.chave}>
                  {t.nome}
                </option>
              ))}
            </select>
            <input
              value={novaAtiv.assunto}
              onChange={(e) => setNovaAtiv({ ...novaAtiv, assunto: e.target.value })}
              placeholder="Assunto"
              className="h-9 rounded-md border bg-card px-2 text-sm"
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr]">
            <input
              type="date"
              value={novaAtiv.data}
              onChange={(e) => setNovaAtiv({ ...novaAtiv, data: e.target.value })}
              className="h-9 rounded-md border bg-card px-2 text-sm"
            />
            <input
              type="time"
              value={novaAtiv.hora}
              onChange={(e) => setNovaAtiv({ ...novaAtiv, hora: e.target.value })}
              placeholder="Horário (opcional)"
              className="h-9 rounded-md border bg-card px-2 text-sm"
            />
          </div>
          <Textarea
            rows={2}
            placeholder="Descrição (opcional)"
            value={novaAtiv.descricao}
            onChange={(e) => setNovaAtiv({ ...novaAtiv, descricao: e.target.value })}
          />
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Fica represada aqui até o envio ao Pipedrive ser autorizado e ativado — ver status
              abaixo.
            </p>
            <Button
              size="sm"
              disabled={!novaAtiv.tipo || !novaAtiv.assunto.trim() || !novaAtiv.data || criarAtiv.isPending}
              onClick={criarAtividade}
            >
              Registrar
            </Button>
          </div>
        </div>
      </Painel>
      {!!ativManuais.data?.length && (
        <Painel titulo={`Atividades registradas aqui (${ativManuais.data.length})`} semPadding>
          <ul className="divide-y">
            {ativManuais.data.map((a) => {
              const [rot, tom] = STATUS_NOTA[a.status] ?? [a.status, "neutro" as Tom];
              return (
                <li key={a.id} className="flex flex-col gap-1 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium">{a.assunto}</span>
                    <Selo tom={tom}>{rot}</Selo>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {a.tipo} · {dataBR(a.data)}
                    {a.hora && ` ${a.hora.slice(0, 5)}`} · {a.autor_nome ?? "Analista"}
                  </p>
                  {a.descricao && <p className="text-sm">{a.descricao}</p>}
                  {a.erro && <p className="text-xs text-red-700">{a.erro}</p>}
                </li>
              );
            })}
          </ul>
        </Painel>
      )}
      <Painel titulo="Nova nota">
        <div className="space-y-2">
          <Textarea
            rows={4}
            placeholder="Registre um contato, observação ou atualização sobre este cliente…"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Fica salva aqui e entra na fila para o Pipedrive; o envio real só acontece no próximo
              clique em "Atualizar carteira" (Integrações).
            </p>
            <Button size="sm" disabled={!texto.trim() || criar.isPending} onClick={enviar}>
              Registrar
            </Button>
          </div>
        </div>
      </Painel>
      <Painel titulo={`Notas (${notas.data?.length ?? 0})`} semPadding>
        {!notas.data || notas.data.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Nenhuma nota registrada ainda.</p>
        ) : (
          <ul className="divide-y">
            {notas.data.map((n) => {
              const [rot, tom] = STATUS_NOTA[n.status] ?? [n.status, "neutro" as Tom];
              return (
                <li key={n.id} className="flex flex-col gap-1 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {n.autor_nome ?? "Analista"} · {dataHoraBR(n.criado_em)}
                    </span>
                    <Selo tom={tom}>{rot}</Selo>
                  </div>
                  <p className="whitespace-pre-wrap text-sm">{n.texto}</p>
                  {n.erro && <p className="text-xs text-red-700">{n.erro}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </Painel>
      <Painel
        titulo={`Atividades do Pipedrive (${atividades.length})`}
        sub="Mesma fonte da central de Atividades e pendências — real, não estimada."
        semPadding
      >
        {todasAtividades.isLoading ? (
          <p className="p-4 text-sm text-muted-foreground">Carregando…</p>
        ) : !atividades.length ? (
          <p className="p-4 text-sm text-muted-foreground">
            Nenhuma atividade sincronizada do Pipedrive para este cliente.
          </p>
        ) : (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {atividades.slice(0, 30).map((a) => {
              const futura = !!a.data && a.data >= hoje;
              return (
                <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{a.assunto ?? a.tipo ?? "Atividade"}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.tipo ?? "—"} · {a.owner_nome ?? "Sem responsável"}
                    </p>
                  </div>
                  <span
                    className={cx(
                      "shrink-0 text-xs tabular-nums",
                      futura ? "text-sky-700" : "text-muted-foreground",
                    )}
                  >
                    {dataBR(a.data)}
                  </span>
                </li>
              );
            })}
            {atividades.length > 30 && (
              <li className="px-4 py-2 text-xs text-muted-foreground">
                Mostrando as 30 mais recentes de {atividades.length}.
              </li>
            )}
          </ul>
        )}
      </Painel>
    </div>
  );
}

function Historico({
  diags,
  eu,
  cfg,
}: {
  diags: DcsDiagnostico[];
  eu?: string | undefined;
  cfg: M.Config;
}) {
  const [comparar, setComparar] = useState<string | null>(null);
  const base = diags.find((d) => d.id === comparar);
  const atual = diags[0];
  return (
    <div className="space-y-4">
      <Painel titulo="Ciclos de diagnóstico">
        {!diags.length ? (
          <p className="text-sm text-muted-foreground">Sem ciclos registrados.</p>
        ) : (
          <div className="dcs-tabela overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-1">Ciclo</th>
                <th>Status</th>
                <th>Analista</th>
                <th>Iniciado</th>
                <th>Concluído</th>
                <th>Índice</th>
                <th>Analisado</th>
                <th>Próxima revisão</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {diags.map((d) => (
                <tr key={d.id} className="border-t">
                  <td className="py-2">{d.ciclo}</td>
                  <td>
                    {d.status === "concluido" ? (
                      <Selo tom="ok">Concluído</Selo>
                    ) : (
                      <Selo tom="info">Em andamento</Selo>
                    )}
                  </td>
                  <td>{d.analista_id === eu ? "Você" : "Outro analista"}</td>
                  <td>{dataHoraBR(d.iniciado_em)}</td>
                  <td>{dataHoraBR(d.concluido_em)}</td>
                  <td>
                    <Indice valor={d.indice} />
                  </td>
                  <td>{d.completude ?? "—"}%</td>
                  <td>{dataBR(d.proxima_revisao)}</td>
                  <td>
                    {d.id !== atual?.id && (
                      <button
                        className="text-xs text-primary underline"
                        onClick={() => setComparar(d.id)}
                      >
                        Comparar com o atual
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </Painel>
      {base && atual && <Comparacao base={base} atual={atual} cfg={cfg} />}
      {diags
        .filter((d) => d.resumo)
        .slice(0, 1)
        .map((d) => (
          <Painel key={d.id} titulo={`Resumo do ciclo ${d.ciclo}`}>
            <pre className="whitespace-pre-wrap text-xs">{d.resumo}</pre>
          </Painel>
        ))}
    </div>
  );
}

function Comparacao({
  base,
  atual,
  cfg,
}: {
  base: DcsDiagnostico;
  atual: DcsDiagnostico;
  cfg: M.Config;
}) {
  const a = M.calcularIndice({ items: base.itens }, cfg);
  const b = M.calcularIndice({ items: atual.itens }, cfg);
  const mudou = (A.MAINS as unknown as { key: string; l: string }[]).filter(
    (it) =>
      (base.itens[it.key]?.s ?? "nao_analisado") !== (atual.itens[it.key]?.s ?? "nao_analisado"),
  );
  const ROT: Record<string, string> = {
    nao_analisado: "Não analisado",
    funcional: "Funcional",
    melhoria: "Melhoria",
    nao_funciona: "Não funciona",
    nao_impl: "Não implementado",
    na: "N/A",
  };
  return (
    <Painel titulo={`Ciclo ${base.ciclo} → ciclo ${atual.ciclo}`}>
      <p className="mb-3 text-sm">
        Índice: {a.score ?? "indisponível"} → {b.score ?? "indisponível"}
      </p>
      {mudou.length ? (
        <ul className="space-y-1 text-sm">
          {mudou.map((it) => (
            <li key={it.key}>
              {it.l}:{" "}
              <span className="text-muted-foreground">
                {ROT[base.itens[it.key]?.s ?? "nao_analisado"]}
              </span>{" "}
              → <strong>{ROT[atual.itens[it.key]?.s ?? "nao_analisado"]}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhuma mudança de estado entre os ciclos.</p>
      )}
    </Painel>
  );
}

function Mensagens({
  nome,
  diag,
  cfg,
}: {
  nome: string;
  diag: DcsDiagnostico | null;
  cfg: M.Config;
}) {
  const [variacao, setVariacao] = useState(0);
  if (!diag)
    return (
      <p className="text-sm text-muted-foreground">Inicie uma análise para gerar mensagens.</p>
    );
  const msg = M.mensagemTemplate(
    M.fatosMensagem(
      nome,
      toDiag({
        itens: diag.itens,
        metricas: diag.metricas as Record<string, unknown>,
        resultados: diag.resultados,
        meta: diag.meta,
      }),
      cfg,
    ),
    variacao,
  );
  const copiar = (t: string) =>
    void navigator.clipboard.writeText(t).then(() => toast.success("Copiado"));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <p className="text-sm text-muted-foreground lg:col-span-2">
        Texto sugerido a partir do diagnóstico — não é um histórico de mensagens reais trocadas
        com o cliente. Revise e ajuste antes de enviar por fora do Dinamize CS.
      </p>
      <Painel
        titulo="WhatsApp"
        acao={
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => setVariacao(variacao + 1)}>
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="ghost" onClick={() => copiar(msg.whatsapp)}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        }
      >
        <Textarea key={`w${variacao}`} rows={14} defaultValue={msg.whatsapp} />
      </Painel>
      <Painel
        titulo={`E-mail — ${msg.assunto}`}
        acao={
          <Button size="sm" variant="ghost" onClick={() => copiar(msg.email)}>
            <Copy className="h-4 w-4" />
          </Button>
        }
      >
        <Textarea key={`e${variacao}`} rows={14} defaultValue={msg.email} />
      </Painel>
    </div>
  );
}
