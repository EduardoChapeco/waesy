import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerIdentity: vi.fn(),
  assertStoreAccess: vi.fn(),
  getServerClient: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: () => ({
      handler: (fn: any) => fn,
    }),
  }),
}));

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: mocks.getServerIdentity,
  assertStoreAccess: mocks.assertStoreAccess,
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: mocks.getServerClient,
}));

import {
  createDraftVoucherForStudio,
  deleteTravelVoucher,
  getVoucherStudioById,
  saveVoucherStudio,
} from "./travel-vouchers.functions";

const STORE_ID = "11111111-1111-4111-8111-111111111111";
const TRIP_ID = "22222222-2222-4222-8222-222222222222";
const VOUCHER_ID = "33333333-3333-4333-8333-333333333333";

function makeChain(result: any) {
  const chain: any = {
    select: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    delete: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    single: vi.fn(async () => result),
    maybeSingle: vi.fn(async () => result),
    then: (resolve: any) => resolve(result),
  };
  return chain;
}

describe("Voucher Studio E2E BFF", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getServerIdentity.mockResolvedValue({
      id: "user-1",
      store_id: STORE_ID,
      role: "owner",
    });
  });

  it("createDraftVoucherForStudio cria rascunho em travel_vouchers quando sem trip_id", async () => {
    const insertChain = makeChain({
      data: { id: VOUCHER_ID, voucher_number: "VCH-ABC123-9999" },
      error: null,
    });
    mocks.getServerClient.mockReturnValue({
      from: vi.fn(() => insertChain),
    });

    const res = await (createDraftVoucherForStudio as any)({
      data: { destination: "Porto de Galinhas" },
    });

    expect(res.id).toBe(VOUCHER_ID);
    expect(res.voucher_number).toBe("VCH-ABC123-9999");
    expect(insertChain.insert).toHaveBeenCalled();
  });

  it("saveVoucherStudio mapeia template para CHECK válido do Postgres e persiste studio_config", async () => {
    const updateCalls: any[] = [];
    mocks.getServerClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "tourism_vouchers") {
          const c = makeChain({
            data: { id: VOUCHER_ID, public_token: "vch_tok123", voucher_code: "VCH-1" },
            error: null,
          });
          c.update = vi.fn((payload: any) => {
            updateCalls.push(payload);
            return c;
          });
          return c;
        }
        return makeChain({ data: null, error: null });
      }),
    });

    const res = await (saveVoucherStudio as any)({
      data: {
        id: VOUCHER_ID,
        source_table: "tourism_vouchers",
        trip_id: TRIP_ID,
        voucher_type: "package",
        template: "executive-dark",
        destination: "Gramado",
        passengers: [{ name: "Cleonice Simon" }],
        flights: [],
        hotels: [],
        transfers: [],
        tours: [],
        itinerary: [],
        emergency_contacts: [],
        studio_config: {
          theme_preset: "dark",
          hero_layout: "immersive",
          general_locator: "MCFBRFQ",
          font_preset: "luxury",
          canvas_bg_color: "#FAF8F5",
          hidden_sections: ["gallery"],
          rules: [{ title: "Embarque", description: "2h antes", badge: "Voo" }],
          media_gallery: [{ url: "https://cdn.waesy.test/gramado.jpg", type: "image" }],
        },
      },
    });

    expect(res.success).toBe(true);
    expect(res.public_token).toBe("vch_tok123");
    expect(updateCalls[0].template).toBe("minimal");
    expect(updateCalls[0].voucher_type).toBe("general");
    expect(updateCalls[0].insurance.studio_config.pdf_template).toBe("executive-dark");
    expect(updateCalls[0].insurance.studio_config.theme_preset).toBe("dark");
    expect(updateCalls[0].insurance.studio_config.general_locator).toBe("MCFBRFQ");
    expect(updateCalls[0].insurance.studio_config.font_preset).toBe("luxury");
    expect(updateCalls[0].insurance.studio_config.hidden_sections).toEqual(["gallery"]);
    expect(updateCalls[0].insurance.studio_config.rules).toHaveLength(1);
  });

  it("getVoucherStudioById restaura pdf_template completo a partir de studio_config", async () => {
    mocks.getServerClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "stores") {
          return makeChain({ data: { id: STORE_ID, name: "Excelência Tour", settings: {} }, error: null });
        }
        if (table === "tourism_trips") {
          return makeChain({ data: [], error: null });
        }
        if (table === "tourism_vouchers") {
          return makeChain({
            data: {
              id: VOUCHER_ID,
              store_id: STORE_ID,
              trip_id: TRIP_ID,
              public_token: "vch_tok123",
              voucher_code: "VCH-1",
              voucher_type: "general",
              template: "minimal",
              destination: "Gramado",
              passengers: [{ name: "Samuel Schorr" }],
              flights: [],
              hotels: [],
              transfers: [],
              tours: [],
              itinerary: [],
              emergency_contacts: [],
              insurance: {
                studio_config: {
                  pdf_template: "editorial-clean",
                  theme_preset: "boutique",
                },
              },
            },
            error: null,
          });
        }
        return makeChain({ data: null, error: null });
      }),
    });

    const res = await (getVoucherStudioById as any)({ data: { id: VOUCHER_ID } });
    expect(res.voucher).not.toBeNull();
    expect(res.voucher.template).toBe("editorial-clean");
    expect(res.voucher.studio_config.theme_preset).toBe("boutique");
  });

  it("deleteTravelVoucher faz fallback para tourism_vouchers quando não está em travel_vouchers", async () => {
    const deletedTables: string[] = [];
    mocks.getServerClient.mockReturnValue({
      from: vi.fn((table: string) => {
        deletedTables.push(table);
        if (table === "travel_vouchers") {
          return makeChain({ data: [], error: null });
        }
        return makeChain({ data: [{ id: VOUCHER_ID }], error: null });
      }),
    });

    const res = await (deleteTravelVoucher as any)({ data: { id: VOUCHER_ID } });
    expect(res.success).toBe(true);
    expect(deletedTables).toEqual(["travel_vouchers", "tourism_vouchers"]);
  });
});
