import { describe, expect, it } from "vitest";
import {
  agruparPorDia,
  diaAnterior,
  diasDaSemana,
  diaSeguinte,
  gradeCalendario,
  mesAnterior,
  mesSeguinte,
  semanaAnterior,
  semanaSeguinte,
} from "@/lib/dcs/atividades-calendario";

describe("Atividades — modo Calendário (D50)", () => {
  it("novembro/2026 começa num domingo e termina num sábado, cobrindo o mês inteiro", () => {
    const g = gradeCalendario([], "2026-11", "2026-11-25");
    expect(g[0]!.data).toBe("2026-11-01"); // 01/11/2026 já é domingo
    expect(g.at(-1)!.data).toBe("2026-12-05"); // 30/11/2026 é segunda; grade fecha no sábado seguinte
    expect(g).toHaveLength(35); // 5 semanas completas
    expect(g.filter((d) => d.noMes)).toHaveLength(30);
  });
  it("encaixa cada atividade no seu dia, sem perder nem duplicar", () => {
    const itens = [
      { id: 1, data: "2026-11-10" },
      { id: 2, data: "2026-11-10" },
      { id: 3, data: "2026-11-30" },
    ];
    const g = gradeCalendario(itens, "2026-11", "2026-11-25");
    expect(g.find((d) => d.data === "2026-11-10")!.itens.map((i) => i.id)).toEqual([1, 2]);
    expect(g.find((d) => d.data === "2026-11-30")!.itens.map((i) => i.id)).toEqual([3]);
    const total = g.reduce((s, d) => s + d.itens.length, 0);
    expect(total).toBe(3);
  });
  it("ignora atividades sem data (quem chama trata essas à parte)", () => {
    const g = gradeCalendario([{ id: 1, data: null }], "2026-11", "2026-11-25");
    expect(g.reduce((s, d) => s + d.itens.length, 0)).toBe(0);
  });
  it("marca o dia de hoje na grade", () => {
    const g = gradeCalendario([], "2026-11", "2026-11-25");
    expect(g.filter((d) => d.hoje).map((d) => d.data)).toEqual(["2026-11-25"]);
  });
  it("mesAnterior/mesSeguinte viram o ano corretamente", () => {
    expect(mesAnterior("2026-01")).toBe("2025-12");
    expect(mesSeguinte("2026-12")).toBe("2027-01");
    expect(mesAnterior("2026-07")).toBe("2026-06");
    expect(mesSeguinte("2026-07")).toBe("2026-08");
  });
});

describe("Atividades — modos Semana e Dia (Etapa 10 do redesenho)", () => {
  it("diasDaSemana devolve domingo a sábado contendo a data informada", () => {
    // 25/11/2026 é quarta-feira (01/11/2026 é domingo, confirmado acima).
    expect(diasDaSemana("2026-11-25")).toEqual([
      "2026-11-22",
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
    ]);
  });
  it("dia/semana anterior e seguinte viram mês e ano corretamente", () => {
    expect(diaAnterior("2026-11-01")).toBe("2026-10-31");
    expect(diaSeguinte("2026-11-30")).toBe("2026-12-01");
    expect(semanaAnterior("2026-11-25")).toBe("2026-11-18");
    expect(semanaSeguinte("2026-11-25")).toBe("2026-12-02");
  });
  it("agruparPorDia encaixa itens nas datas dadas, sem perder nem duplicar", () => {
    const datas = ["2026-11-24", "2026-11-25", "2026-11-26"];
    const itens = [
      { id: 1, data: "2026-11-25" },
      { id: 2, data: "2026-11-25" },
      { id: 3, data: "2026-11-30" }, // fora do intervalo pedido — não deve aparecer
    ];
    const g = agruparPorDia(itens, datas, "2026-11-25");
    expect(g.map((d) => d.data)).toEqual(datas);
    expect(g[1]!.itens.map((i) => i.id)).toEqual([1, 2]);
    expect(g[1]!.hoje).toBe(true);
    expect(g.reduce((s, d) => s + d.itens.length, 0)).toBe(2);
  });
});
