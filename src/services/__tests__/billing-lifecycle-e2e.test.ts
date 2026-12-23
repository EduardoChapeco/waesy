import { describe, expect, it } from "vitest";
import { runBillingLifecycleSweep } from "../billing-lifecycle.server";
import { activateStorePlanFromInvoice } from "../plan-activation.server";

function createFakeDb(seed: {
  stores: any[];
  platform_invoices: any[];
  workspace_members?: any[];
}) {
  const dbState = {
    stores: seed.stores.map((s) => ({ ...s, settings: { ...(s.settings || {}) } })),
    platform_invoices: seed.platform_invoices.map((i) => ({ ...i })),
    workspace_members: seed.workspace_members || [],
    forensic_audit_events: [] as any[],
    notifications: [] as any[],
  };

  function makeQuery(table: keyof typeof dbState) {
    let filters: Array<(row: any) => boolean> = [];
    let pendingAction: "select" | "update" | "insert" = "select";
    let pendingPayload: any = null;
    let isSingle = false;
    let isMaybeSingle = false;

    const execute = () => {
      const rows = dbState[table] as any[];
      const matched = rows.filter((r) => filters.every((f) => f(r)));
      if (pendingAction === "update") {
        for (const r of matched) {
          Object.assign(r, pendingPayload);
        }
        return { data: matched, error: null };
      }
      if (pendingAction === "insert") {
        const toInsert = Array.isArray(pendingPayload) ? pendingPayload : [pendingPayload];
        const inserted = toInsert.map((item, idx) => {
          const rec = { id: item.id || `${table}-${rows.length + idx + 1}`, ...item };
          rows.push(rec);
          return rec;
        });
        return { data: isSingle ? inserted[0] : inserted, error: null };
      }
      if (isSingle) {
        return { data: matched[0] || null, error: matched[0] ? null : { message: "not found" } };
      }
      if (isMaybeSingle) {
        return { data: matched[0] || null, error: null };
      }
      return { data: matched, error: null };
    };

    const chain: any = {
      select: () => chain,
      update: (p: any) => {
        pendingAction = "update";
        pendingPayload = p;
        return chain;
      },
      insert: (p: any) => {
        pendingAction = "insert";
        pendingPayload = p;
        return chain;
      },
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return chain;
      },
      neq: (col: string, val: any) => {
        filters.push((r) => r[col] !== val);
        return chain;
      },
      in: (col: string, vals: any[]) => {
        filters.push((r) => vals.includes(r[col]));
        return chain;
      },
      not: (col: string, op: string, val: any) => {
        if (op === "is" && val === null) {
          filters.push((r) => r[col] !== null && r[col] !== undefined);
        }
        return chain;
      },
      lt: (col: string, val: any) => {
        filters.push((r) => r[col] && String(r[col]) < String(val));
        return chain;
      },
      limit: () => chain,
      single: () => {
        isSingle = true;
        return Promise.resolve(execute());
      },
      maybeSingle: () => {
        isMaybeSingle = true;
        return Promise.resolve(execute());
      },
      then: (resolve: any) => resolve(execute()),
    };
    return chain;
  }

  return {
    state: dbState,
    db: {
      from: (table: keyof typeof dbState) => makeQuery(table),
    },
  };
}

describe("E2E — Motor de Ciclo de Vida, Expiração e Reativação Pós-Pagamento", () => {
  const NOW = new Date("2026-12-23T12:00:00.000Z");

  it("simulação (dryRun=true) detecta tudo sem mutar o banco", async () => {
    const { db, state } = createFakeDb({
      stores: [
        { id: "root", name: "Waesy Root", is_platform_root: true, subscription_status: "exempt", settings: {} },
        {
          id: "turis-1",
          name: "EXCELENCIA TOUR",
          plan_tier: "enterprise",
          vertical_sku: "waesy_tourism_pro",
          subscription_status: "trialing",
          trial_ends_at: "2026-12-05T00:00:00.000Z",
          settings: {},
        },
        {
          id: "overdue-1",
          name: "Loja Atrasada",
          plan_tier: "starter",
          subscription_status: "active",
          settings: {},
        },
      ],
      platform_invoices: [
        {
          id: "inv-old",
          store_id: "overdue-1",
          status: "pending",
          amount_cents: 9900,
          due_date: "2026-12-10T00:00:00.000Z",
        },
      ],
    });

    const summary = await runBillingLifecycleSweep(db, { dryRun: true, now: NOW });
    expect(summary.invoicesMarkedOverdue).toBe(1);
    expect(summary.trialsExpired).toBe(1);
    expect(summary.storesBlockedForDebt).toBe(1);
    expect(state.stores.find((s) => s.id === "turis-1")?.subscription_status).toBe("trialing");
    expect(state.platform_invoices[0].status).toBe("pending");
  });

  it("execução real expira trial, gera fatura de conversão, marca fatura overdue, bloqueia inadimplente e notifica", async () => {
    const { db, state } = createFakeDb({
      stores: [
        { id: "root", name: "Waesy Root", is_platform_root: true, subscription_status: "exempt", settings: {} },
        {
          id: "turis-1",
          name: "EXCELENCIA TOUR",
          plan_tier: "enterprise",
          vertical_sku: "waesy_tourism_pro",
          subscription_status: "trialing",
          trial_ends_at: "2026-12-05T00:00:00.000Z",
          settings: {},
        },
        {
          id: "overdue-1",
          name: "Loja Atrasada",
          plan_tier: "starter",
          subscription_status: "active",
          settings: {},
        },
      ],
      platform_invoices: [
        {
          id: "inv-old",
          store_id: "overdue-1",
          status: "pending",
          amount_cents: 9900,
          due_date: "2026-12-10T00:00:00.000Z",
        },
      ],
      workspace_members: [
        { store_id: "turis-1", user_id: "owner-1", role: "owner", is_active: true },
        { store_id: "overdue-1", user_id: "owner-2", role: "owner", is_active: true },
      ],
    });

    const summary = await runBillingLifecycleSweep(db, { dryRun: false, now: NOW });
    expect(summary.invoicesMarkedOverdue).toBe(1);
    expect(summary.trialsExpired).toBe(1);
    expect(summary.trialInvoicesCreated).toBe(1);
    expect(summary.storesBlockedForDebt).toBe(1);
    expect(summary.notificationsSent).toBe(2);

    const turis = state.stores.find((s) => s.id === "turis-1")!;
    expect(turis.subscription_status).toBe("past_due");
    expect(turis.settings.blocked_due_to_debt).toBe(true);
    expect(turis.settings.debt_block_type).toBe("trial_expired");

    const overdueStore = state.stores.find((s) => s.id === "overdue-1")!;
    expect(overdueStore.subscription_status).toBe("past_due");
    expect(overdueStore.settings.blocked_due_to_debt).toBe(true);
    expect(overdueStore.settings.debt_block_type).toBe("invoice_overdue");

    expect(state.platform_invoices.find((i) => i.id === "inv-old")?.status).toBe("overdue");
    expect(state.platform_invoices.filter((i) => i.store_id === "turis-1").length).toBe(1);
    expect(state.forensic_audit_events.length).toBe(2);
  });

  it("reativa loja bloqueada por dívida/trial após baixa de fatura mesmo sem intenção de upgrade", async () => {
    const { db, state } = createFakeDb({
      stores: [
        {
          id: "turis-1",
          name: "EXCELENCIA TOUR",
          is_active: false,
          plan_tier: "enterprise",
          subscription_status: "past_due",
          trial_ends_at: "2026-12-05T00:00:00.000Z",
          billing_cycle: "monthly",
          settings: {
            blocked_due_to_debt: true,
            debt_block_type: "trial_expired",
            debt_block_reason: "Trial expirado",
            trial_expired_at: "2026-12-06T00:00:00.000Z",
          },
        },
      ],
      platform_invoices: [
        {
          id: "inv-paid-now",
          store_id: "turis-1",
          status: "paid",
          due_date: "2026-12-20T00:00:00.000Z",
        },
      ],
    });

    const result = await activateStorePlanFromInvoice(db, {
      invoiceId: "inv-paid-now",
      storeId: "turis-1",
      notes: "Fatura mensal avulsa paga via Pix",
    });

    expect(result.reactivated).toBe(true);
    const updated = state.stores[0];
    expect(updated.is_active).toBe(true);
    expect(updated.subscription_status).toBe("active");
    expect(updated.trial_ends_at).toBeNull();
    expect(updated.settings.blocked_due_to_debt).toBe(false);
    expect(updated.settings.debt_block_type).toBeNull();
    expect(updated.settings.trial_expired_at).toBeNull();
    expect(updated.settings.current_period_end).toBeTruthy();
  });

  it("não desbloqueia loja se ainda restar outra fatura vencida em aberto", async () => {
    const { db, state } = createFakeDb({
      stores: [
        {
          id: "turis-1",
          name: "EXCELENCIA TOUR",
          is_active: false,
          plan_tier: "enterprise",
          subscription_status: "past_due",
          settings: {
            blocked_due_to_debt: true,
            debt_block_type: "invoice_overdue",
          },
        },
      ],
      platform_invoices: [
        {
          id: "inv-1",
          store_id: "turis-1",
          status: "paid",
          due_date: "2026-11-10T00:00:00.000Z",
        },
        {
          id: "inv-2",
          store_id: "turis-1",
          status: "overdue",
          due_date: "2020-12-10T00:00:00.000Z",
        },
      ],
    });

    const result = await activateStorePlanFromInvoice(db, {
      invoiceId: "inv-1",
      storeId: "turis-1",
      notes: "Fatura novembro",
    });
    expect(result.reactivated).toBe(false);
    expect(state.stores[0].is_active).toBe(false);
    expect(state.stores[0].settings.blocked_due_to_debt).toBe(true);
  });
});
