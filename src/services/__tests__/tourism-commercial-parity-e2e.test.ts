import { describe, expect, it, vi, beforeEach } from "vitest";

const hoisted = vi.hoisted(() => {
  const upsertedSheets: any[] = [];
  const state = {
    profiles: [
      { id: "11111111-1111-4111-8111-111111111111", full_name: "Eduardo Antônio Ramos", email: "eduardo@excelenciatour.com" },
      { id: "22222222-2222-4222-8222-222222222222", full_name: "Ana Paula Consultora", email: "ana@excelenciatour.com" },
    ],
    employees: [
      { id: "emp-1", store_id: "store-1", profile_id: "11111111-1111-4111-8111-111111111111", full_name: "Eduardo Ramos (RH)" },
    ],
    agentRules: [
      {
        id: "rule-ana",
        store_id: "store-1",
        profile_id: "22222222-2222-4222-8222-222222222222",
        agent_identifier: "22222222-2222-4222-8222-222222222222",
        agent_name: "Ana Paula",
        goal_evaluation_basis: "gross_sale",
        commission_calculation_basis: "agency_commission_share",
        base_commission_pct: 25,
        default_over_commission_pct: 30,
        tiers: [
          {
            tierName: "Ouro",
            minMonthlyRevenueCents: 2000000,
            maxMonthlyRevenueCents: null,
            commissionPct: 35,
            overCommissionPct: 40,
          },
        ],
        release_trigger: "na_emissao",
      },
    ],
    suppliers: [
      { id: "sup-1", name: "Orinter", base_agency_commission_pct: 12, commission_rate: 12, over_retention_pct_when_financed: 0 },
    ],
    sheets: [] as any[],
    stores: [{ id: "store-1", settings: { tourism_commission_defaults: { default_agency_commission_pct: 12 } } }],
  };

  function makeQuery(tableName: string) {
    const filters: Record<string, any> = {};
    let op: "select" | "upsert" | "update" = "select";
    let payload: any = null;

    const execute = async () => {
      if (op === "upsert") {
        upsertedSheets.push(payload);
        return { data: { id: "sheet-new", ...payload }, error: null };
      }
      let rows: any[] = [];
      if (tableName === "profiles") rows = [...state.profiles];
      else if (tableName === "employees") rows = [...state.employees];
      else if (tableName === "agency_agent_commission_profiles") rows = [...state.agentRules];
      else if (tableName === "travel_suppliers") rows = [...state.suppliers];
      else if (tableName === "travel_sale_financial_sheets") rows = [...state.sheets];
      else if (tableName === "stores") rows = [...state.stores];

      for (const [k, v] of Object.entries(filters)) {
        if (k === "ilike_name") {
          rows = rows.filter((r) => String(r.name || "").toLowerCase() === String(v).toLowerCase());
        } else {
          rows = rows.filter((r) => r[k] === v);
        }
      }
      return { data: rows, error: null };
    };

    const builder: any = {
      select: () => builder,
      eq: (col: string, val: any) => {
        filters[col] = val;
        return builder;
      },
      neq: () => builder,
      ilike: (_col: string, val: any) => {
        filters.ilike_name = val;
        return builder;
      },
      order: () => builder,
      limit: () => builder,
      upsert: (p: any) => {
        op = "upsert";
        payload = p;
        return builder;
      },
      maybeSingle: async () => {
        const res = await execute();
        return { data: Array.isArray(res.data) ? res.data[0] || null : res.data, error: null };
      },
      single: async () => {
        const res = await execute();
        return { data: Array.isArray(res.data) ? res.data[0] || null : res.data, error: null };
      },
      then: (resolve: any, reject: any) => execute().then(resolve, reject),
    };
    return builder;
  }

  return {
    upsertedSheets,
    state,
    supabase: {
      from: (table: string) => makeQuery(table),
    },
  };
});

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => hoisted.supabase,
}));

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: async () => ({ id: "11111111-1111-4111-8111-111111111111", store_id: "store-1", role: "admin" }),
  assertStoreAccess: () => true,
}));

import { syncTourismSaleToFinancialSheetServer } from "@/services/travel-commissions-unified.functions";

describe("Tourism Commercial Parity E2E", () => {
  beforeEach(() => {
    hoisted.upsertedSheets.length = 0;
  });

  it("resolve seller_name de employees/profiles sem cair em 'Consultor' nem herdar perfil de outro agente", async () => {
    const saved = await syncTourismSaleToFinancialSheetServer({
      supabase: hoisted.supabase as any,
      storeId: "store-1",
      actorProfileId: "11111111-1111-4111-8111-111111111111",
      sellerProfileId: "11111111-1111-4111-8111-111111111111",
      leadOriginChannel: "meta_ads",
      clientName: "Carlos Silva",
      destination: "Cancún",
      primaryOperator: "Orinter",
      grossSaleCents: 2264963,
      taxesAndFeesCents: 264963,
    });

    expect(saved.seller_name).toBe("Eduardo Ramos (RH)");
    expect(saved.employee_id).toBe("emp-1");
    expect(saved.lead_origin_channel).toBe("meta_ads");
    // Base comissionável deve descontar taxas (2264963 - 264963 = 2000000)
    expect(saved.net_sale_cents).toBe(2000000);
    // Comissão da agência da Orinter (12% sobre 2.000.000 = 240.000)
    expect(saved.commission_calculated_cents).toBe(240000);
    // Sem perfil próprio em agency_agent_commission_profiles, NÃO herda os 25%/35% da Ana
    expect(saved.agent_commission_total_cents).toBe(0);
    expect(saved.agent_tier_name).toBe("Base Padrão");
  });

  it("aplica faixa progressiva correta quando o consultor possui regra cadastrada", async () => {
    const saved = await syncTourismSaleToFinancialSheetServer({
      supabase: hoisted.supabase as any,
      storeId: "store-1",
      actorProfileId: "11111111-1111-4111-8111-111111111111",
      sellerProfileId: "22222222-2222-4222-8222-222222222222",
      leadOriginChannel: "whatsapp",
      clientName: "Maria Souza",
      destination: "Maceió",
      primaryOperator: "Orinter",
      grossSaleCents: 2200000,
      taxesAndFeesCents: 200000,
    });

    expect(saved.seller_name).toBe("Ana Paula Consultora");
    expect(saved.agent_tier_name).toBe("Ouro");
    expect(saved.agent_base_commission_pct).toBe(35);
    // 12% agência sobre 2.000.000 = 240.000; 35% da Ana sobre 240.000 = 84.000
    expect(saved.agent_commission_total_cents).toBe(84000);
    expect(saved.agent_commission_status).toBe("eligible");
  });
});
