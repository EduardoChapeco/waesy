import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeStoreUnitsList } from "@/lib/multi-store-units";

describe("normalizeStoreUnitsList — regression for l.find is not a function", () => {
  it("extrai o array units do objeto retornado por listStoreUnitsOverviewFn()", () => {
    const overview = {
      store: { id: "s1" },
      kpis: { totalCount: 2, onlineCount: 2 },
      units: [
        { id: "u1", label: "Matriz", is_primary: true },
        { id: "u2", label: "Filial Centro", is_primary: false },
      ],
      allUnitsCount: 2,
    };

    const result = normalizeStoreUnitsList<{ id: string; label: string; is_primary: boolean }>(overview);
    expect(result).toHaveLength(2);
    expect(result.find((u) => u.id === "u2")?.label).toBe("Filial Centro");
    expect(result.find((u) => u.is_primary)?.id).toBe("u1");
  });

  it("preserva arrays diretos e degrada com segurança para [] em entradas inválidas", () => {
    const arr = [{ id: "u1", label: "Única" }];
    expect(normalizeStoreUnitsList(arr)).toBe(arr);
    expect(normalizeStoreUnitsList(null)).toEqual([]);
    expect(normalizeStoreUnitsList(undefined)).toEqual([]);
    expect(normalizeStoreUnitsList({})).toEqual([]);
    expect(normalizeStoreUnitsList({ units: "invalido" })).toEqual([]);
    expect(normalizeStoreUnitsList("texto")).toEqual([]);
  });

  it("garante que os 5 callers irmãos usam normalizeStoreUnitsList", () => {
    const callers = [
      "src/routes/workspace.pedidos.index.tsx",
      "src/routes/workspace.catalogo.produtos.index.tsx",
      "src/routes/workspace.ordens-servico.index.tsx",
      "src/routes/workspace.pdv.index.tsx",
      "src/components/booking/manual-appointment-modal.tsx",
    ];

    for (const rel of callers) {
      const src = readFileSync(resolve(process.cwd(), rel), "utf-8");
      expect(src, `${rel} deve importar normalizeStoreUnitsList`).toContain("normalizeStoreUnitsList");
      expect(src, `${rel} não deve assumir array em catch de listStoreUnitsOverviewFn`).not.toContain(
        "listStoreUnitsOverviewFn().catch(() => [])",
      );
    }
  });
});
