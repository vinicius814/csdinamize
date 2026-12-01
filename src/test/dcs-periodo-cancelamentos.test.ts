import { describe, expect, it } from "vitest";
import { faixaPeriodo } from "@/components/dcs/filtros";
import { cancelamentosPeriodo, periodoAnterior } from "@/lib/dcs/indicadores";

const HOJE = "2026-12-01";

describe("faixaPeriodo (P1, auditoria funcional 01/12/2026)", () => {
  it("hoje: desde = ate = hoje", () => {
    expect(faixaPeriodo({ periodo: "hoje" }, HOJE)).toEqual({ desde: HOJE, ate: HOJE });
  });
  it("7/30/90/180/365: janelas relativas terminando hoje", () => {
    expect(faixaPeriodo({ periodo: "7" }, HOJE)).toEqual({ desde: "2026-11-24", ate: HOJE });
    expect(faixaPeriodo({ periodo: "30" }, HOJE)).toEqual({ desde: "2026-11-01", ate: HOJE });
  });
  it("este_mes: do dia 1 do mês atual até hoje", () => {
    expect(faixaPeriodo({ periodo: "este_mes" }, HOJE)).toEqual({
      desde: "2026-12-01",
      ate: HOJE,
    });
  });
  it("mes_passado: mês de novembro inteiro, não inclui dezembro", () => {
    expect(faixaPeriodo({ periodo: "mes_passado" }, HOJE)).toEqual({
      desde: "2026-11-01",
      ate: "2026-11-30",
    });
  });
  it("personalizado: usa de/ate informados", () => {
    expect(
      faixaPeriodo({ periodo: "personalizado", de: "2026-01-01", ate: "2026-01-31" }, HOJE),
    ).toEqual({ desde: "2026-01-01", ate: "2026-01-31" });
  });
  it("tudo: desde o início dos tempos até hoje", () => {
    expect(faixaPeriodo({ periodo: "tudo" }, HOJE)).toEqual({ desde: "0000-01-01", ate: HOJE });
  });
  it("sem período definido: padrão de 30 dias (compatibilidade)", () => {
    expect(faixaPeriodo({}, HOJE)).toEqual({ desde: "2026-11-01", ate: HOJE });
  });
});

describe("periodoAnterior", () => {
  it("devolve uma janela de mesma duração, imediatamente anterior", () => {
    expect(periodoAnterior("2026-11-01", "2026-11-30")).toEqual({
      desde: "2026-10-02",
      ate: "2026-10-31",
    });
  });
  it("funciona para um único dia (hoje)", () => {
    expect(periodoAnterior("2026-12-01", "2026-12-01")).toEqual({
      desde: "2026-11-30",
      ate: "2026-11-30",
    });
  });
});

describe("cancelamentosPeriodo", () => {
  const todos = [
    { cancelado_em: "2026-11-05", owner_nome: "Ana", motivo: "Preço", valor: 500 },
    { cancelado_em: "2026-11-20", owner_nome: "Ana", motivo: "Preço", valor: 300 },
    { cancelado_em: "2026-11-25", owner_nome: "Bruno", motivo: "Concorrência", valor: 200 },
    { cancelado_em: "2026-10-15", owner_nome: "Bruno", motivo: "Preço", valor: 999 }, // fora do período
    { cancelado_em: null, owner_nome: "Ana", motivo: null, valor: 100 }, // sem data, nunca entra
  ];
  it("filtra pelo intervalo [desde, ate] inclusive e agrega motivo/responsável", () => {
    const r = cancelamentosPeriodo(todos, "2026-11-01", "2026-11-30");
    expect(r.qtd).toBe(3);
    expect(r.valor).toBe(1000);
    expect(r.motivos).toEqual([
      { motivo: "Preço", n: 2 },
      { motivo: "Concorrência", n: 1 },
    ]);
    expect(r.responsaveis).toEqual([
      { responsavel: "Ana", n: 2 },
      { responsavel: "Bruno", n: 1 },
    ]);
  });
  it("sem cancelamentos no período: zera tudo, sem erro", () => {
    const r = cancelamentosPeriodo(todos, "2026-01-01", "2026-01-31");
    expect(r).toEqual({ qtd: 0, valor: 0, motivos: [], responsaveis: [] });
  });
});
