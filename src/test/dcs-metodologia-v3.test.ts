import { describe, expect, it } from "vitest";
import * as M from "@/lib/dcs/motor";
import * as A from "@/lib/dcs/artefato-v1";

const cfg = M.configPadrao();

describe("metodologia v3 (refinamento final do questionário, 01/12/2026)", () => {
  it("38 → 36 perguntas principais: 3 saíram (viram role=hide), 1 nova entrou", () => {
    const mains = (A.MAINS as unknown as { key: string }[]).map((i) => i.key);
    expect(mains).not.toContain("cap_segpop");
    expect(mains).not.toContain("cap_intbv");
    expect(mains).not.toContain("mul_coord");
    expect(mains).toContain("cap_lp");
    expect(mains.length).toBe(36);
  });

  it("estadoAutomacao v3: só Implementada → Ativa, sem Funcional/Relatório/Melhoria", () => {
    const e = (sub: NonNullable<M.ItemResp["sub"]>) => M.estadoAutomacao({ sub }, "v3");
    expect(e({ impl: "n" })).toBe("nao_impl");
    expect(e({ impl: "s", ativa: "n" })).toBe("nao_funciona");
    // "func"/"rel"/"melh" preenchidos não mudam nada — não são lidos pela v3.
    expect(e({ impl: "s", ativa: "s", func: "n", rel: "n", melh: "s" })).toBe("funcional");
    expect(e({ impl: "s", ativa: "s" })).toBe("funcional");
    expect(e({ impl: "s" })).toBe("nao_analisado");
    expect(e({})).toBeNull();
  });

  it("não classifica como ativa uma automação não implementada", () => {
    // impl="n" sempre vence, mesmo se ativa="s" for marcado por engano/dado legado.
    expect(M.estadoAutomacao({ sub: { impl: "n", ativa: "s" } }, "v3")).toBe("nao_impl");
  });

  it("codigoFaixaPct / valorFaixaPct: ida e volta sem perda", () => {
    for (const f of M.FAIXAS_PCT.filter((x) => x.codigo)) {
      expect(M.valorFaixaPct(f.codigo)).toBe(f.valor);
      expect(M.codigoFaixaPct(f.valor)).toBe(f.codigo);
    }
    expect(M.valorFaixaPct("")).toBeNull();
    expect(M.codigoFaixaPct(null)).toBe("");
    expect(M.codigoFaixaPct("")).toBe("");
    // valor fora de qualquer faixa conhecida (ex.: dado legado digitado à mão) não casa com nada.
    expect(M.codigoFaixaPct(99)).toBe("");
  });

  it("faixas são mutuamente exclusivas (sem sobreposição de limites)", () => {
    const valores = M.FAIXAS_PCT.filter((f) => f.valor != null).map((f) => f.valor as number);
    expect(new Set(valores).size).toBe(valores.length);
  });

  it("migrarParaV3: preserva tudo e recalcula só automações cujo estado era o calculado", () => {
    const c: { itens: Record<string, M.ItemResp>; meta: Record<string, unknown> } = {
      itens: {
        aut_cart: {
          s: "melhoria",
          sub: { impl: "s", ativa: "s", func: "s", melh: "s" },
        },
        // ajuste manual do analista — nunca sobrescrito pela migração.
        aut_boas: { s: "na", sub: { impl: "s", ativa: "s", func: "s" } },
        tec_dom: { s: "funcional", obs: "nota manual preservada" },
      },
      meta: {},
    };
    const v3 = M.migrarParaV3(c);
    expect(v3.meta["metodologia"]).toBe(M.METODOLOGIA_V3);
    expect(v3.itens["aut_cart"]!.s).toBe("funcional"); // recalculado pela matriz v3 (sem melh)
    expect(v3.itens["aut_boas"]!.s).toBe("na"); // ajuste manual preservado
    expect(v3.itens["tec_dom"]).toEqual(c.itens["tec_dom"]); // item simples intocado
    // idempotente: migrar de novo não faz nada.
    expect(M.migrarParaV3(v3)).toBe(v3);
  });

  it("entregabilidade v3 não quebra o cálculo do índice (mesmo campo numérico de sempre)", () => {
    const d: M.Diagnostico = {
      items: { ent_entreg: { s: "funcional" } },
      metrics: { m60: { deliv: M.valorFaixaPct("95-100") } },
      meta: { metodologia: M.METODOLOGIA_V3 },
    };
    const sc = M.calcularIndice(d, cfg);
    // raw é sempre calculado, independente do mínimo de 40% analisado (score passa a existir só
    // quando a análise é completa o bastante — não é isso que este teste verifica).
    expect(sc.raw).not.toBeNull();
    expect((sc.cat as Record<string, { score: number | null }>)["ent"]?.score).not.toBeNull();
  });
});
