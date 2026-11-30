/**
 * Agrupamento da Carteira em modo Kanban.
 *
 * Correção (30/11/2026, P0 da auditoria funcional): o Kanban agrupava por status do diagnóstico
 * (Aguardando/Em andamento/Concluído), que é um estado interno do Dinamize CS — não a etapa real
 * do negócio no Pipedrive. Isso não "espelhava o pipeline": um cliente em "Ongoing Automation" no
 * Pipedrive aparecia na mesma coluna que um em "Sem uso", só porque os dois ainda não tinham
 * diagnóstico. Corrigido: agora agrupa por `stage_id` real, na ordem real do funil (cfg.stages),
 * com o nome de cada etapa vindo de A.STAGES — a mesma fonte que a coluna "Etapa" da Lista já usa.
 * O status do diagnóstico continua visível no card (selo), só deixou de ser o critério da coluna.
 * Função pura: recebe as mesmas linhas já filtradas pela tela — nenhuma consulta nova.
 */
import * as M from "./motor";
import type { LinhaCarteira, StatusAnalise } from "./dados";

const STAGES = M.artefato.STAGES as Record<number, string>;

export const COLUNAS_KANBAN_CARTEIRA: { id: StatusAnalise; rotulo: string }[] = [
  { id: "aguardando", rotulo: "Aguardando" },
  { id: "em_andamento", rotulo: "Em andamento" },
  { id: "concluido", rotulo: "Concluído" },
  { id: "concluido_pendencias", rotulo: "Concluído com pendências" },
];

export function agruparPorStatus(
  linhas: LinhaCarteira[],
): Record<StatusAnalise, LinhaCarteira[]> {
  const out: Record<StatusAnalise, LinhaCarteira[]> = {
    aguardando: [],
    em_andamento: [],
    concluido: [],
    concluido_pendencias: [],
  };
  for (const l of linhas) out[l.status].push(l);
  return out;
}

/** As colunas do Kanban por etapa real do Pipedrive, na ordem do funil (cfg.stages), com o rótulo oficial. */
export function colunasKanbanPipeline(cfg: M.Config): { id: number; rotulo: string }[] {
  return (cfg.stages as number[]).map((id) => ({ id, rotulo: (STAGES[id] ?? `Etapa ${id}`).trim() }));
}

/** Agrupa a carteira já filtrada pela etapa real do negócio no Pipedrive (stage_id). */
export function agruparPorEtapaPipeline(linhas: LinhaCarteira[]): Map<number, LinhaCarteira[]> {
  const out = new Map<number, LinhaCarteira[]>();
  for (const l of linhas) {
    const k = l.c.stage_id;
    out.set(k, [...(out.get(k) ?? []), l]);
  }
  return out;
}
