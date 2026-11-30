import { describe, expect, it } from "vitest";
import {
  agruparPorEtapaPipeline,
  agruparPorStatus,
  colunasKanbanPipeline,
  COLUNAS_KANBAN_CARTEIRA,
} from "@/lib/dcs/carteira-kanban";
import * as M from "@/lib/dcs/motor";
import type { LinhaCarteira } from "@/lib/dcs/dados";

function linha(status: LinhaCarteira["status"], nome: string, stage_id = 103): LinhaCarteira {
  return {
    c: { key: nome, nome, stage_id } as never,
    mrr: null,
    cob: null,
    cobStatus: { k: "sem_registro", dias: null },
    divergencia: null,
    diag: null,
    status,
    acoesAbertas: 0,
    maxPrioridade: null,
    acoesAtrasadas: 0,
    acoesCriticas: 0,
    ganhosRapidos: 0,
  };
}

describe("agruparPorStatus", () => {
  it("separa as linhas pelas 4 colunas de status", () => {
    const linhas = [
      linha("aguardando", "A"),
      linha("em_andamento", "B"),
      linha("concluido", "C"),
      linha("concluido_pendencias", "D"),
      linha("aguardando", "E"),
    ];
    const g = agruparPorStatus(linhas);
    expect(g.aguardando.map((l) => l.c.nome)).toEqual(["A", "E"]);
    expect(g.em_andamento.map((l) => l.c.nome)).toEqual(["B"]);
    expect(g.concluido.map((l) => l.c.nome)).toEqual(["C"]);
    expect(g.concluido_pendencias.map((l) => l.c.nome)).toEqual(["D"]);
  });

  it("preserva a ordem de entrada dentro de cada coluna", () => {
    const linhas = [linha("aguardando", "Z"), linha("aguardando", "A")];
    const g = agruparPorStatus(linhas);
    expect(g.aguardando.map((l) => l.c.nome)).toEqual(["Z", "A"]);
  });

  it("não perde nem duplica linhas", () => {
    const linhas = [
      linha("aguardando", "1"),
      linha("em_andamento", "2"),
      linha("concluido", "3"),
      linha("concluido_pendencias", "4"),
    ];
    const g = agruparPorStatus(linhas);
    const total =
      g.aguardando.length +
      g.em_andamento.length +
      g.concluido.length +
      g.concluido_pendencias.length;
    expect(total).toBe(linhas.length);
  });

  it("devolve as 4 colunas vazias quando não há linhas", () => {
    const g = agruparPorStatus([]);
    expect(g).toEqual({
      aguardando: [],
      em_andamento: [],
      concluido: [],
      concluido_pendencias: [],
    });
  });

  it("COLUNAS_KANBAN_CARTEIRA cobre exatamente os 4 status, na ordem do fluxo", () => {
    expect(COLUNAS_KANBAN_CARTEIRA.map((c) => c.id)).toEqual([
      "aguardando",
      "em_andamento",
      "concluido",
      "concluido_pendencias",
    ]);
  });
});

describe("Kanban por etapa real do Pipedrive (P0, 30/11/2026)", () => {
  const cfg = M.configPadrao();
  it("colunasKanbanPipeline segue a ordem e os rótulos reais do funil (cfg.stages)", () => {
    const cols = colunasKanbanPipeline(cfg);
    expect(cols.map((c) => c.id)).toEqual(cfg.stages);
    // Etiqueta real do Pipedrive (A.STAGES), não inventada.
    expect(cols.find((c) => c.id === 103)?.rotulo).toBe("Ongoing Automation");
    expect(cols.find((c) => c.id === 104)?.rotulo).toBe("Sem uso");
    // Cancelados (105) não faz parte do funil ativo — já excluído antes de chegar na carteira.
    expect(cols.some((c) => c.id === 105)).toBe(false);
  });

  it("agrupa cada cliente na coluna da sua etapa real — não pela etapa de outro cliente nem pelo status do diagnóstico", () => {
    const linhas = [
      linha("aguardando", "Loja A", 103), // Ongoing Automation, sem diagnóstico
      linha("aguardando", "Loja B", 104), // Sem uso, sem diagnóstico — etapa DIFERENTE de A
      linha("concluido", "Loja C", 103), // Ongoing Automation, diagnóstico concluído
    ];
    const g = agruparPorEtapaPipeline(linhas);
    expect(g.get(103)?.map((l) => l.c.nome)).toEqual(["Loja A", "Loja C"]);
    expect(g.get(104)?.map((l) => l.c.nome)).toEqual(["Loja B"]);
    // Antes da correção, A e B cairiam na MESMA coluna ("Aguardando") só por não terem diagnóstico.
    expect(g.get(103)).not.toEqual(g.get(104));
  });

  it("não perde nem duplica linhas ao agrupar por etapa", () => {
    const linhas = [
      linha("aguardando", "1", 101),
      linha("em_andamento", "2", 102),
      linha("concluido", "3", 147),
      linha("aguardando", "4", 101),
    ];
    const g = agruparPorEtapaPipeline(linhas);
    const total = [...g.values()].reduce((s, arr) => s + arr.length, 0);
    expect(total).toBe(linhas.length);
  });
});
