import { describe, expect, it } from "vitest";
import {
  evaluateWorkspacePermission,
  isAccountingOrManagerRole,
  isHrOrManagerRole,
  normalizeWorkspaceRole,
  resolveSectorPresetByCbo,
} from "./rbac-permissions";

describe("Onda 2: Sector + Role + CBO Least-Privilege RBAC", () => {
  it("isolates accounting (contador) from finance and blocks HR salary access for finance", () => {
    expect(normalizeWorkspaceRole("contador")).toBe("accounting");
    expect(isAccountingOrManagerRole("contador")).toBe(true);
    expect(isHrOrManagerRole("finance")).toBe(false);
    expect(isHrOrManagerRole("rh")).toBe(true);
  });

  it("restricts accounting role to read/reconcile/export on accounting/fiscal/dre modules", () => {
    expect(
      evaluateWorkspacePermission({
        rawRole: "contador",
        moduleKey: "contabilidade",
        actionKey: "reconcile",
      }),
    ).toBe(true);

    expect(
      evaluateWorkspacePermission({
        rawRole: "contador",
        moduleKey: "folha_rh",
        actionKey: "edit_salaries",
      }),
    ).toBe(false);
  });

  it("resolves canonical sector presets by CBO code", () => {
    const travelAgent = resolveSectorPresetByCbo("3548-15");
    expect(travelAgent?.sector).toBe("sales");
    expect(travelAgent?.defaultRole).toBe("seller");

    const accountant = resolveSectorPresetByCbo("2522-10");
    expect(accountant?.sector).toBe("accounting");
    expect(accountant?.defaultRole).toBe("accounting");
  });
});
