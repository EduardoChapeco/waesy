import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { sanitizePublicProductAttributes } from "../unified-listing.functions";
import { blueprintFromPackage, blueprintToTravelProposalDTO } from "@/lib/tourism/travel-blueprint";

describe("Travel Catalog & Groups E2E Remediation (SPEC-20261207)", () => {
  it("REQ-01: sanitizePublicProductAttributes preserva attributes.travel e remove campos internos de custo/margem", () => {
    const sanitized = sanitizePublicProductAttributes({
      template_style: "editorial",
      showcase_mode: "travel",
      travel: {
        destination: { name: "Porto Seguro", region: "Bahia", country: "Brasil" },
        resort: { name: "La Torre Resort", meal_plan: "All Inclusive" },
        cost_cents: 150000,
        margin: 22,
        internal_notes: "segredo comercial",
        departure_options: [
          {
            id: "dep-1",
            departure_date: "2026-10-10",
            price_override_cents: 320000,
            supplier_cost_cents: 240000,
          },
        ],
      },
      unknown_internal_blob: { secret: true },
    });

    expect(sanitized.template_style).toBe("editorial");
    expect(sanitized.showcase_mode).toBe("travel");
    expect(sanitized.travel).toBeDefined();
    expect(sanitized.travel.destination.name).toBe("Porto Seguro");
    expect(sanitized.travel.resort.name).toBe("La Torre Resort");
    expect(sanitized.travel.cost_cents).toBeUndefined();
    expect(sanitized.travel.margin).toBeUndefined();
    expect(sanitized.travel.internal_notes).toBeUndefined();
    expect(sanitized.travel.departure_options[0].price_override_cents).toBe(320000);
    expect(sanitized.travel.departure_options[0].supplier_cost_cents).toBeUndefined();
    expect(sanitized.unknown_internal_blob).toBeUndefined();
  });

  it("REQ-04: blueprintFromPackage e blueprintToTravelProposalDTO preservam voo de volta, room_rates, itinerary multi-dia, pagamento e passageiros", () => {
    const bp = blueprintFromPackage(
      {
        destination: { name: "Gramado", country: "Brasil" },
        flight_details: {
          airline_name: "LATAM",
          departure_iata: "GRU",
          destination_iata: "POA",
          flight_number_out: "LA3410",
          departure_time_out: "08:00",
          flight_number_return: "LA3411",
          departure_time_return: "19:30",
          boarding_gateways: ["Guarulhos Terminal 2"],
          baggage_included: true,
        },
        room_rates: {
          single_cents: 350000,
          double_cents: 250000,
        },
        itinerary_days: [
          {
            day: 1,
            title: "Chegada na Serra Gaúcha",
            city: "Gramado",
            hotel_name: "Hotel Laghetto",
            overnight_city: "Gramado",
            included_meals: ["Jantar"],
          },
        ],
        payment_conditions: {
          installments_max: 10,
          installments_fee_free: 10,
          pix_discount_percent: 5,
          deposit_percent: 20,
          boleto_enabled: true,
          boleto_max_installments: 6,
        },
        adults_count: 2,
        children_count: 1,
      },
      {
        id: "pkg-1",
        title: "Gramado Inverno",
        priceCents: 250000,
      }
    );

    expect(bp.flights.length).toBe(2);
    expect(bp.flights[1].type).toBe("return");
    expect(bp.flights[1].flight_number).toBe("LA3411");
    expect(bp.boardingPoints.length).toBeGreaterThan(0);
    expect(bp.itinerary[0].hotel_name).toBe("Hotel Laghetto");
    expect(bp.itinerary[0].overnight_city).toBe("Gramado");
    expect(bp.paymentConditionsText).toContain("10x sem juros");
    expect(bp.paymentConditionsText).toContain("Sinal de 20%");
    expect(bp.paymentConditionsText).toContain("Boleto em até 6x");

    const dto = blueprintToTravelProposalDTO(bp);
    expect(dto.adults_count).toBe(2);
    expect(dto.children_count).toBe(1);
    expect(dto.rooms.length).toBe(2);
    expect(dto.rooms[0].price_cents).toBe(350000);
    expect(dto.rooms[1].price_cents).toBe(250000);
  });

  it("REQ-02..REQ-12: contratos estruturais E2E de BFF, Preview, Editor e Excursões", () => {
    const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

    const productFn = read("src/services/product.functions.ts");
    expect(productFn).not.toContain("rating: 5.0");
    expect(productFn).toContain("settings: storeSettings");
    expect(productFn).toContain("whatsapp:");

    const tourismFn = read("src/services/tourism.functions.ts");
    expect(tourismFn).toContain('.in("status", ["active", "open", "confirmed"])');
    expect(tourismFn).toContain("dep.price_override_cents || dep.price_cents");

    const groupToursFn = read("src/services/group-tours.functions.ts");
    expect(groupToursFn).toContain('z.enum(["draft", "open", "confirmed", "closed", "completed", "cancelled"])');
    expect(groupToursFn).not.toContain("patch.cruises = data.cruises");
    expect(groupToursFn).toContain("patch.available_seats = passengerSeats.filter");

    const boardingFn = read("src/services/group-tour-boarding.functions.ts");
    expect(boardingFn).toContain("seats, boarding_points");

    const detailView = read("src/components/commerce/travel/travel-package-detail-view.tsx");
    expect(detailView).toContain('"sticky bottom-0 z-20 w-full"');

    const travelForm = read("src/components/commerce/travel/travel-package-form.tsx");
    expect(travelForm).toContain("onComparePriceChange");
    expect(travelForm).toContain("linked_group_tour_id");

    const turismoDetailRoute = read("src/routes/_store.turismo.$id.tsx");
    expect(turismoDetailRoute).toContain("seats={Array.isArray((experience as any)?.seats)");

    const boardingTokensFn = read("src/services/group-tour-tokens.functions.ts");
    expect(boardingTokensFn).toContain('if (record.status === "completed")');
    expect(boardingTokensFn).toContain("departure_city, departure_date, departure_time");

    const excursionBlocks = read("src/components/tourism/studio/excursion-and-package-blocks.tsx");
    expect(excursionBlocks).toContain("dep.available_seats ?? dep.available_spots");
    expect(excursionBlocks).toContain("disabled={isSoldOut}");

    const adminCatalogFn = read("src/services/admin-catalog.functions.ts");
    expect(adminCatalogFn).toContain("aggregatedStock");
    expect(adminCatalogFn).toContain("manufacturer: input.manufacturer || null");
    expect(adminCatalogFn).toContain("sort_order: idx");

    const productsIndex = read("src/routes/workspace.catalogo.produtos.index.tsx");
    expect(productsIndex).toContain('if (res?.id || (res?.status === "success" && res?.data))');

    const rlsMigration = read(
      "supabase/migrations/20270722000000_security_harden_group_tour_tokens_rls_and_experience_links.sql"
    );
    expect(rlsMigration).toContain('DROP POLICY IF EXISTS "Public read passenger token by token value"');
    expect(rlsMigration).toContain('DROP POLICY IF EXISTS "Public update passenger token by token value"');
    expect(rlsMigration).toContain("REVOKE ALL ON TABLE public.group_tour_passenger_tokens FROM anon;");
    expect(rlsMigration).toContain("ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES public.products(id)");

    const gruposIndex = read("src/routes/workspace.turismo.grupos.index.tsx");
    expect(gruposIndex).not.toContain("BusOperationsAndCheckinSheet");
    expect(gruposIndex).toContain('to: "/workspace/turismo/frota"');
  });
});
