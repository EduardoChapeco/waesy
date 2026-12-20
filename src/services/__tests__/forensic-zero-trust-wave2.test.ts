import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseReaisToCents } from "@/lib/money";
import { assertStoreAccess } from "@/lib/identity-core";

describe("Forensic Zero-Trust Wave 2 — Security, Multi-Tenant & Money Regression Suite", () => {
  it("F2-P0-07: parseReaisToCents converte valores BR com milhar sem erro de fator 1000x", () => {
    expect(parseReaisToCents("1.500,00")).toBe(150000);
    expect(parseReaisToCents("12.345,67")).toBe(1234567);
    expect(parseReaisToCents("R$ 2.000,00")).toBe(200000);
    expect(parseReaisToCents("1500.50")).toBe(150050);
    expect(parseReaisToCents("0,99")).toBe(99);
    expect(parseReaisToCents("", true)).toBe(0);
    expect(parseReaisToCents("", false)).toBeNull();
  });

  it("F2-P0-03..06: assertStoreAccess bloqueia acesso cross-tenant (Tenant A -> Tenant B)", () => {
    const tenantAIdentity = {
      id: "11111111-1111-1111-1111-111111111111",
      email: "staff-a@agencia-a.com",
      role: "admin",
      store_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      memberships: [{ store_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", role: "admin" }],
      organization_id: "org-a",
      isPlatformAdmin: false,
    } as any;

    // Acesso ao proprio tenant: permitido
    expect(() =>
      assertStoreAccess(tenantAIdentity, undefined, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"),
    ).not.toThrow();

    // Acesso ao tenant B: bloqueado (Zero-Trust BOLA)
    expect(() =>
      assertStoreAccess(tenantAIdentity, undefined, "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"),
    ).toThrow();
  });

  it("F2-P0-03..06: arquivos BFF de Turismo nao possuem assertStoreAccess(identity) sem targetStoreId", () => {
    const guardedFiles = [
      "src/services/travel-vouchers.functions.ts",
      "src/services/travel-visas.functions.ts",
      "src/services/travel-suppliers.functions.ts",
      "src/services/tourism-incidents.functions.ts",
    ];
    for (const rel of guardedFiles) {
      const content = fs.readFileSync(path.resolve(rel), "utf8");
      // Nenhum handler que recebe store_id/storeId pode chamar assertStoreAccess(identity) sem 3o argumento
      expect(content).not.toMatch(/assertStoreAccess\s*\(\s*identity\s*\)/);
    }
  });

  it("F2-P1-01..04: order.functions.ts e cart.functions.ts aplicam auth, rate-limit e cancelamento atomico", () => {
    const orderSrc = fs.readFileSync(path.resolve("src/services/order.functions.ts"), "utf8");
    expect(orderSrc).toContain("Autenticação obrigatória para validar PIN de entrega.");
    expect(orderSrc).toContain("Limite de tentativas excedido para este PIN de entrega.");
    expect(orderSrc).toContain("Não foi possível cancelar o pedido de forma atômica");
    expect(orderSrc).not.toContain("Fallback defensivo caso RPC encontre restrição leve");

    const cartSrc = fs.readFileSync(path.resolve("src/services/cart.functions.ts"), "utf8");
    expect(cartSrc).toContain("await requirePlatformAdmin();");
  });

  it("F2-P0-01..02: migration 20270821000000 revoga 19 RPCs SECURITY DEFINER de authenticated e fecha audit forgery", () => {
    const migPath = path.resolve(
      "supabase/migrations/20270821000000_forensic_zero_trust_rpc_audit_views_hardening.sql",
    );
    const sql = fs.readFileSync(migPath, "utf8");
    expect(sql).toContain("REVOKE ALL ON FUNCTION %s FROM authenticated");
    expect(sql).toContain("ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON ROUTINES FROM PUBLIC, anon, authenticated");
    expect(sql).toContain('DROP POLICY IF EXISTS "system_audit_logs_insert" ON public.system_audit_logs');
    expect(sql).toContain('DROP POLICY IF EXISTS "forensic_audit_events_insert_authenticated" ON public.forensic_audit_events');
    expect(sql).toContain("SET (security_invoker = true)");
    expect(sql).toContain("'settle_order_payout_atomic'");
    expect(sql).toContain("'transition_order_status_atomic'");
    expect(sql).toContain("'apply_travel_ocr_to_draft'");
  });

  it("Wave 3: affiliates, atomic-reservations e classifieds exigem autenticacao e ownership", () => {
    const aff = fs.readFileSync(path.resolve("src/services/affiliates.functions.ts"), "utf8");
    expect(aff).toContain("Autenticação obrigatória para registrar conversão de indicação.");
    expect(aff).toContain("Autoindicação não é permitida.");

    const res = fs.readFileSync(path.resolve("src/services/atomic-reservations.functions.ts"), "utf8");
    expect(res).toContain('.from("universal_reservations")');
    expect(res).toContain("assertStoreAccess(identity, undefined, targetStoreId)");

    const cls = fs.readFileSync(path.resolve("src/services/classifieds.functions.ts"), "utf8");
    expect(cls).toContain("await requirePlatformAdmin();");
  });
});
