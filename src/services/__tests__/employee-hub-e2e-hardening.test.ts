import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("Employee Hub & Service Provider E2E Hardening (Ondas A–D)", () => {
  const hrSrc = readRepoFile("src/services/hr.functions.ts");
  const migrationSrc = readRepoFile(
    "supabase/migrations/20271226100000_hr_employee_hub_zero_trust_rls.sql",
  );
  const garcomSrc = readRepoFile("src/routes/_store.garcom.tsx");
  const colaboradorSrc = readRepoFile("src/routes/_store.conta.colaborador.tsx");
  const contaIndexSrc = readRepoFile("src/routes/_store.conta.index.tsx");
  const comissoesSrc = readRepoFile("src/routes/_store.conta.comissoes.tsx");
  const orderSrc = readRepoFile("src/services/order.functions.ts");

  it("EMP-P0-01..04: hr.functions.ts fecha IDORs de holerite/solicitação e usa timingSafeEqual no PIN", () => {
    expect(hrSrc).toContain("colaboradores só podem consultar os próprios holerites");
    expect(hrSrc).toContain("você só pode assinar o próprio holerite");
    expect(hrSrc).toContain("você só pode criar solicitações para o próprio cadastro");
    expect(hrSrc).toContain("crypto.timingSafeEqual(testHashBuf, storedHashBuf)");
    expect(hrSrc).toContain("export const listMyEmployeeRequests = createServerFn");
    expect(hrSrc).toContain("export const listMyCommissions = createServerFn");
  });

  it("EMP-P0-05: migration aplica FORCE RLS nas 9 tabelas de RH, append-only e trigger salarial", () => {
    expect(migrationSrc).toContain("ALTER TABLE public.employees FORCE ROW LEVEL SECURITY;");
    expect(migrationSrc).toContain("ALTER TABLE public.employee_time_entries FORCE ROW LEVEL SECURITY;");
    expect(migrationSrc).toContain("ALTER TABLE public.employee_payslips FORCE ROW LEVEL SECURITY;");
    expect(migrationSrc).toContain("ALTER TABLE public.employee_pins FORCE ROW LEVEL SECURITY;");
    expect(migrationSrc).toContain("ALTER TABLE public.employee_pin_audit_logs FORCE ROW LEVEL SECURITY;");
    expect(migrationSrc).toContain("REVOKE UPDATE, DELETE ON public.employee_pin_audit_logs FROM anon, authenticated;");
    expect(migrationSrc).toContain("CREATE OR REPLACE FUNCTION public.fn_guard_employee_payslip_self_ack");
    expect(migrationSrc).toContain("e.store_id = employee_time_entries.store_id");
  });

  it("EMP-P0-06..07: getMyEmployeeRecord não falsifica id=profile_id e folha é idempotente", () => {
    const getMyStart = hrSrc.indexOf("export const getMyEmployeeRecord");
    const getMySlice = hrSrc.slice(getMyStart, getMyStart + 1600);
    expect(getMySlice).toContain("hasHrRecord: false");
    expect(getMySlice).toContain("id: null");
    expect(getMySlice).not.toMatch(/\bid:\s*member\.profile_id/);
    expect(hrSrc).toContain("const payrollMarker = `[payroll:${data.referencePeriod}]`;");
    expect(hrSrc).toContain("commission_amount_cents");
  });

  it("EMP-P0-08: _store.garcom.tsx usa addItemsToTableComanda real e BFF aceita waiter/garcom", () => {
    expect(garcomSrc).toContain("addItemsToTableComanda");
    expect(garcomSrc).not.toContain("Itens enviados com sucesso para o KDS da Cozinha!");
    expect(orderSrc).toContain('"waiter"');
    expect(orderSrc).toContain('"garcom"');
  });

  it("Ondas C+D: hub unificado, comissões reais, minhas solicitações e tokens limpos", () => {
    expect(contaIndexSrc).toContain('label: "Colaborador"');
    expect(contaIndexSrc).toContain('"/profissional"');
    expect(contaIndexSrc).toContain('"/garcom"');
    expect(colaboradorSrc).toContain("listMyEmployeeRequests");
    expect(colaboradorSrc).toContain("listMyCommissions");
    expect(colaboradorSrc).toContain("Minhas Solicitações");
    expect(colaboradorSrc).toContain("Extrato de Comissões");
    expect(colaboradorSrc).not.toContain("min-h-13");
    expect(colaboradorSrc).not.toContain("bg-emerald-600");
    expect(colaboradorSrc).not.toContain("bg-rose-600");
    expect(colaboradorSrc).not.toContain("<select");
    expect(colaboradorSrc).not.toContain("<textarea");
    expect(comissoesSrc).toContain("listMyCommissions");
  });
});
