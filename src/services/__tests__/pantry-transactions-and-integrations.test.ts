import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  executeOrderSupplyDeduction,
  executeServiceSupplyDeduction,
} from "../gastronomy-supplies.functions";

interface FakeRow {
  [key: string]: any;
}

function createFakeSupabase(initial: Record<string, FakeRow[]>) {
  const db: Record<string, FakeRow[]> = {};
  for (const [table, rows] of Object.entries(initial)) {
    db[table] = rows.map((r) => ({ ...r }));
  }

  const makeQuery = (table: string) => {
    const filters: Array<(row: FakeRow) => boolean> = [];
    let op: "select" | "update" | "insert" = "select";
    let updatePatch: FakeRow = {};
    let insertRows: FakeRow[] = [];
    let limitCount: number | null = null;

    const getMatches = () => (db[table] || []).filter((r) => filters.every((fn) => fn(r)));

    const execute = () => {
      if (op === "insert") {
        const created = insertRows.map((r, idx) => ({
          id: r.id || `fake-${table}-${(db[table]?.length || 0) + idx + 1}`,
          ...r,
        }));
        db[table] = [...(db[table] || []), ...created];
        return { data: created, error: null };
      }
      if (op === "update") {
        const matches = getMatches();
        for (const m of matches) {
          Object.assign(m, updatePatch);
        }
        return { data: matches, error: null };
      }
      const rows = getMatches();
      return { data: limitCount !== null ? rows.slice(0, limitCount) : rows, error: null };
    };

    const builder: any = {
      select: () => builder,
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      in: (col: string, vals: any[]) => {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      limit: (n: number) => {
        limitCount = n;
        return builder;
      },
      update: (patch: FakeRow) => {
        op = "update";
        updatePatch = patch;
        return builder;
      },
      insert: (payload: FakeRow | FakeRow[]) => {
        op = "insert";
        insertRows = Array.isArray(payload) ? payload : [payload];
        return execute();
      },
      maybeSingle: async () => {
        const { data, error } = execute();
        return { data: data[0] ?? null, error };
      },
      single: async () => {
        const { data, error } = execute();
        return { data: data[0] ?? null, error: data[0] ? null : { message: "Not found" } };
      },
      then: (onFulfilled: any, onRejected: any) => Promise.resolve(execute()).then(onFulfilled, onRejected),
    };
    return builder;
  };

  return {
    db,
    from: (table: string) => makeQuery(table),
  };
}

describe("Integridade transacional e contratos DB (unit/mock)", () => {
  it("executeServiceSupplyDeduction consome service_consumed_materials + product_recipes sem duplicar e com idempotência", async () => {
    const storeId = "store-a";
    const otherStoreId = "store-b";
    const fake = createFakeSupabase({
      supplies: [
        { id: "sup-1", store_id: storeId, name: "Coloração 7.1", stock_on_hand: 100, cost_cents_per_unit: 300, unit: "g", min_stock_alert: 10 },
        { id: "sup-2", store_id: storeId, name: "Oxidante 20vol", stock_on_hand: 50, cost_cents_per_unit: 150, unit: "ml", min_stock_alert: 5 },
        { id: "sup-other", store_id: otherStoreId, name: "Insumo Outra Loja", stock_on_hand: 10, cost_cents_per_unit: 999, unit: "un", min_stock_alert: 1 },
      ],
      service_consumed_materials: [
        { store_id: storeId, service_id: "srv-1", supply_id: "sup-1", recipe_id: null, quantity: 30 },
        { store_id: storeId, service_id: "srv-1", supply_id: "sup-other", recipe_id: null, quantity: 5 },
      ],
      product_recipes: [
        { store_id: storeId, booking_service_id: "srv-1", supply_id: "sup-1", recipe_id: null, quantity: 30 },
        { store_id: storeId, booking_service_id: "srv-1", supply_id: "sup-2", recipe_id: null, quantity: 20 },
      ],
      supply_inventory_movements: [],
    });

    const first = await executeServiceSupplyDeduction(fake, storeId, {
      appointmentId: "appt-1",
      bookingServiceId: "srv-1",
      serviceTitle: "Coloração Completa",
    });

    expect(first.success).toBe(true);
    expect(first.suppliesDeductedCount).toBe(2);

    expect(fake.db.supplies.find((s) => s.id === "sup-1")!.stock_on_hand).toBe(70);
    expect(fake.db.supplies.find((s) => s.id === "sup-2")!.stock_on_hand).toBe(30);
    // Isolamento multi-tenant: insumo de outra loja não pode ser abatido
    expect(fake.db.supplies.find((s) => s.id === "sup-other")!.stock_on_hand).toBe(10);

    // Todos os registros no Kardex usam movement_type válido 'order_sale' e unit_cost_cents preenchido
    expect(fake.db.supply_inventory_movements.length).toBe(2);
    for (const m of fake.db.supply_inventory_movements) {
      expect(m.movement_type).toBe("order_sale");
      expect(m.unit_cost_cents).toBeGreaterThan(0);
      expect(m.reference_id).toBe("appt-1");
    }

    // Segunda execução deve ser idempotente (não abate novamente)
    const second = await executeServiceSupplyDeduction(fake, storeId, {
      appointmentId: "appt-1",
      bookingServiceId: "srv-1",
      serviceTitle: "Coloração Completa",
    });
    expect(second.alreadyDeducted).toBe(true);
    expect(fake.db.supplies.find((s) => s.id === "sup-1")!.stock_on_hand).toBe(70);
  });

  it("executeOrderSupplyDeduction expande receita, grava order_sale + unit_cost_cents e garante idempotência", async () => {
    const storeId = "store-a";
    const fake = createFakeSupabase({
      order_items: [
        { order_id: "ord-1", item_id: "prod-1", product_title: "Kit Hidratação", qty: 2, selected_options: [] },
      ],
      product_recipes: [
        { store_id: storeId, product_id: "prod-1", supply_id: null, recipe_id: "rec-1", quantity: 1, modifier_id: null, is_primary_gargalo: false },
      ],
      recipes: [
        { id: "rec-1", store_id: storeId, yield_quantity: 2, recipe_items: [{ supply_id: "sup-1", quantity: 40 }] },
      ],
      supplies: [
        { id: "sup-1", store_id: storeId, name: "Máscara", stock_on_hand: 100, cost_cents_per_unit: 200, unit: "g", min_stock_alert: 5 },
      ],
      supply_inventory_movements: [],
    });

    const first = await executeOrderSupplyDeduction(fake, storeId, "ord-1");
    expect(first.success).toBe(true);
    expect(first.suppliesDeductedCount).toBe(1);
    expect(fake.db.supplies[0].stock_on_hand).toBe(60);
    expect(fake.db.supply_inventory_movements[0].movement_type).toBe("order_sale");
    expect(fake.db.supply_inventory_movements[0].unit_cost_cents).toBe(200);

    const second = await executeOrderSupplyDeduction(fake, storeId, "ord-1");
    expect(second.alreadyDeducted).toBe(true);
    expect(fake.db.supplies[0].stock_on_hand).toBe(60);
  });
});

describe("Regressão estática de wiring, Hooks e constraints Postgres", () => {
  const root = process.cwd();
  const read = (p: string) => readFileSync(resolve(root, p), "utf8");

  const suppliesBff = read("src/services/gastronomy-supplies.functions.ts");
  const pantryHub = read("src/components/kitchen/gastronomy-pantry-hub.tsx");
  const productBom = read("src/components/admin/catalog/product-bom-card.tsx");
  const serviceBom = read("src/components/admin/services/service-bom-card.tsx");
  const complementsTab = read("src/components/commerce/catalog-complements-tab.tsx");
  const bookingBff = read("src/services/booking.functions.ts");
  const orderBff = read("src/services/order.functions.ts");
  const servicesRoute = read("src/routes/workspace.agenda.servicos.index.tsx");
  const alertsRoute = read("src/routes/workspace.estoque.alertas.tsx");
  const movementsRoute = read("src/routes/workspace.estoque.movimentos.tsx");

  it("gastronomy-supplies.functions.ts respeita CHECK constraints e nomes reais de colunas", () => {
    expect(suppliesBff).not.toContain('"order_consumption"');
    expect(suppliesBff).not.toContain('"semi_acabado"');
    expect(suppliesBff).not.toContain('porcoes: "porcao"');
    expect(suppliesBff).not.toContain("document_number:");
    expect(suppliesBff).toContain("cnpj_cpf:");
    expect(suppliesBff).toContain('movement_type: "order_sale"');
    expect(suppliesBff).toContain("export const listSupplyMovements");
  });

  it("todos os callers UI passam { data: ... } para createServerFn", () => {
    expect(pantryHub).not.toMatch(/\(listSupplies as any\)\(/);
    expect(pantryHub).not.toMatch(/\(createSupply as any\)\(/);
    expect(pantryHub).not.toMatch(/\(createRecipe as any\)\(/);
    expect(pantryHub).not.toMatch(/\(updateRecipe as any\)\(/);
    expect(pantryHub).not.toMatch(/\(createProductionOrder as any\)\(/);
    expect(pantryHub).not.toMatch(/\(registerWaste as any\)\(/);
    expect(pantryHub).not.toMatch(/\(recordSupplyPurchaseEntry as any\)\(/);
    expect(pantryHub).not.toMatch(/\(listWasteLogs as any\)\(/);
    expect(pantryHub).not.toMatch(/\(listExpirationLabels as any\)\(/);
    expect(pantryHub).not.toContain("listRecipes({})");
    expect(pantryHub).not.toContain("listSuppliers({})");
    expect(productBom).not.toContain("listSupplies({})");
    expect(serviceBom).not.toContain("listSupplies({})");
    expect(complementsTab).not.toContain("listRecipes()");
  });

  it("service-bom-card.tsx mantém todos os useMemo antes de qualquer early return", () => {
    const firstReturnIdx = serviceBom.indexOf("return <Skeleton");
    const lastUseMemoIdx = serviceBom.lastIndexOf("useMemo(");
    expect(firstReturnIdx).toBeGreaterThan(-1);
    expect(lastUseMemoIdx).toBeLessThan(firstReturnIdx);
  });

  it("integrações cross-módulo estão conectadas (Serviços, Agenda, Pedidos, Alertas, Movimentações)", () => {
    expect(bookingBff).toContain("executeServiceSupplyDeduction");
    expect(orderBff).toContain("await deductSuppliesForOrder(");
    expect(orderBff).not.toContain("void deductSuppliesForOrder(");
    expect(servicesRoute).toContain("recipe_id:");
    expect(alertsRoute).toContain("listSupplies({ data: { lowStockOnly: true } })");
    expect(movementsRoute).toContain("listSupplyMovements({ data: { limit: 100 } })");
  });
});
