import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockTableHandlers, mockInsertedOrders, mockDb } = vi.hoisted(() => {
  const handlers: Record<string, (op: string, payload?: any, filters?: any[]) => any> = {};
  const insertedOrders: any[] = [];

  function makeChain(table: string) {
    let op = "select";
    let payload: any = undefined;
    const filters: any[] = [];
    const execute = () => {
      if (op === "insert" && table === "orders") insertedOrders.push(payload);
      const fn = handlers[table];
      return fn ? fn(op, payload, filters) : { data: null, error: null };
    };
    const chain: any = {
      select: () => chain,
      insert: (d: any) => {
        op = "insert";
        payload = d;
        return chain;
      },
      update: (d: any) => {
        op = "update";
        payload = d;
        return chain;
      },
      delete: () => {
        op = "delete";
        return chain;
      },
      eq: (c: string, v: any) => {
        filters.push(["eq", c, v]);
        return chain;
      },
      limit: () => chain,
      maybeSingle: () => Promise.resolve(execute()),
      single: () => Promise.resolve(execute()),
      then: (resolve: (v: any) => any) => Promise.resolve(execute()).then(resolve),
    };
    return chain;
  }

  return {
    mockTableHandlers: handlers,
    mockInsertedOrders: insertedOrders,
    mockDb: {
      from: (table: string) => makeChain(table),
      rpc: vi.fn(async () => ({ data: { fee_cents: 0, rule_applied: "pickup" }, error: null })),
    },
  };
});

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any) => {
        const raw = args && typeof args === "object" && "data" in args ? args.data : args;
        const validated = schema && typeof schema.parse === "function" ? schema.parse(raw) : raw;
        return fn({ data: validated });
      },
    }),
  }),
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => mockDb,
}));

vi.mock("@/services/cart-helpers", () => ({
  getCurrentIdentity: vi.fn(async () => null),
  withDataPayload: (schema: any) => schema,
}));

const STORE_ID = "11111111-1111-4111-8111-111111111111";
const PROD_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CLASS_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("Micro-Onda 1.2 — QuickOrder Authoritative Pricing & Fresh-Weight Hardening", () => {
  beforeEach(() => {
    for (const k of Object.keys(mockTableHandlers)) delete mockTableHandlers[k];
    mockInsertedOrders.length = 0;
    mockDb.rpc.mockClear();
  });

  it("rejeita createQuickOrder com storeId apenas e sem productId/classifiedId (preço livre do cliente)", async () => {
    const { createQuickOrder } = await import("@/services/quick-order.functions");
    const res = await createQuickOrder({
      data: {
        storeId: STORE_ID,
        customerName: "Atacante",
        customerPhone: "49999999999",
        items: [{ title: "Item Arbitrário", quantity: 1, unitPriceCents: 1, totalCents: 1 }],
        subtotalCents: 1,
        deliveryFeeCents: 0,
        discountCents: 0,
        grandTotalCents: 1,
      },
    });
    expect(res.status).toBe("error");
    expect(mockInsertedOrders).toHaveLength(0);
  });

  it("rejeita item[1..N] adicional não autorizado quando productId é enviado", async () => {
    const { createQuickOrder } = await import("@/services/quick-order.functions");
    mockTableHandlers.products = () => ({
      data: { id: PROD_ID, store_id: STORE_ID, price_cents: 5000, status: "published", attributes: {} },
      error: null,
    });

    const res = await createQuickOrder({
      data: {
        storeId: STORE_ID,
        productId: PROD_ID,
        customerName: "Maria",
        customerPhone: "49999999999",
        items: [
          { title: "Produto Oficial", quantity: 1, unitPriceCents: 5000, totalCents: 5000 },
          { title: "Combo Grátis Fraudulento", quantity: 1, unitPriceCents: 1, totalCents: 1 },
        ],
        subtotalCents: 5001,
        deliveryFeeCents: 0,
        discountCents: 0,
        grandTotalCents: 5001,
      },
    });
    expect(res.status).toBe("error");
    expect(mockInsertedOrders).toHaveLength(0);
  });

  it("rejeita bypass de peso ('100g' / '1kg' por R$ 0,01) quando classified.attributes.fresh_pricing está ativo", async () => {
    const { createQuickOrder } = await import("@/services/quick-order.functions");
    mockTableHandlers.classifieds = () => ({
      data: {
        id: CLASS_ID,
        store_id: STORE_ID,
        price_cents: 4500,
        status: "active",
        attributes: {
          fresh_pricing: { enabled: true, price_per_kg_cents: 9000 },
        },
      },
      error: null,
    });

    const res = await createQuickOrder({
      data: {
        storeId: STORE_ID,
        classifiedId: CLASS_ID,
        customerName: "João",
        customerPhone: "49999999999",
        items: [
          {
            title: "Picanha Premium",
            quantity: 1,
            unitPriceCents: 1,
            totalCents: 1,
            itemDetails: "1.0kg",
          },
        ],
        subtotalCents: 1,
        deliveryFeeCents: 0,
        discountCents: 0,
        grandTotalCents: 1,
      },
    });
    expect(res.status).toBe("error");
    expect(mockInsertedOrders).toHaveLength(0);
  });

  it("permite peso legítimo (500g a R$ 90/kg = R$ 45,00) + desconto PIX válido no classifiedId", async () => {
    const { createQuickOrder } = await import("@/services/quick-order.functions");
    mockTableHandlers.classifieds = () => ({
      data: {
        id: CLASS_ID,
        store_id: STORE_ID,
        price_cents: 4500,
        status: "active",
        attributes: {
          grocery_fresh_pricing: { supports_fresh_pricing: true, price_per_kg_cents: 9000 },
          pix_discount_percent: 10,
          order_bump_offer: { enabled: true, target_title: "Carvão", special_price_cents: 1500 },
        },
      },
      error: null,
    });
    mockTableHandlers.orders = () => ({
      data: { id: "order-1", public_token: "tok1234567890123", order_number: "W-1001" },
      error: null,
    });
    mockTableHandlers.order_items = () => ({ data: null, error: null });

    const res = await createQuickOrder({
      data: {
        storeId: STORE_ID,
        classifiedId: CLASS_ID,
        customerName: "João Cliente",
        customerPhone: "49999999999",
        paymentMethod: "pix",
        items: [
          { title: "Picanha", quantity: 1, unitPriceCents: 4500, totalCents: 4500, itemDetails: "500g" },
          { title: "Carvão", quantity: 1, unitPriceCents: 1500, totalCents: 1500 },
        ],
        subtotalCents: 6000,
        deliveryFeeCents: 0,
        discountCents: 450,
        grandTotalCents: 5550,
      },
    });
    expect(res.status).toBe("success");
    expect(mockInsertedOrders).toHaveLength(1);
    expect(mockInsertedOrders[0].total_cents).toBe(5550);
  });
});
