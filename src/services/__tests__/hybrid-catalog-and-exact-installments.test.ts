import { describe, expect, it } from "vitest";
import { buildInstallmentTable } from "@/lib/tourism/proposal-payment-calc";
import { splitAmountIntoInstallments } from "@/lib/payment/installment-calculator";
import {
  hydrateOfferWithGlobalCatalog,
  lookupGlobalCatalogForDestination,
  type GlobalCatalogHotelSummary,
} from "@/services/global-catalog-lookup.server";

describe("Parcelamento exato (R21 Zero-Float Drift) e Lookup Híbrido Global", () => {
  it("buildInstallmentTable preserva soma exata em 10x sobre R$ 11.965,75 (sem virar R$ 11.965,80)", () => {
    const table = buildInstallmentTable(1196575, 10, true);
    const tenX = table.find((o) => o.count === 10)!;
    expect(tenX.installmentCents).toBe(119657);
    expect(tenX.remainderCents).toBe(5);
    expect(tenX.firstInstallmentCents).toBe(119662);
    expect(tenX.firstInstallmentCents! + 9 * tenX.installmentCents).toBe(1196575);

    const split = splitAmountIntoInstallments(1196575, 10);
    expect(split.reduce((acc, v) => acc + v, 0)).toBe(1196575);
  });

  it("buildInstallmentTable mantém remainderCents = 0 quando divisão é exata", () => {
    const table = buildInstallmentTable(1200000, 10, true);
    const tenX = table.find((o) => o.count === 10)!;
    expect(tenX.installmentCents).toBe(120000);
    expect(tenX.firstInstallmentCents).toBe(120000);
    expect(tenX.remainderCents).toBe(0);
  });

  it("hydrateOfferWithGlobalCatalog enriquece tarifa leve por giataCode, external_ref e nome+cidade", () => {
    const catalog: GlobalCatalogHotelSummary[] = [
      {
        id: "gh-10",
        name: "Resort Sol Dourado",
        normalized_name: "resort sol dourado",
        city: "Maceió",
        giata_code: 998877,
        external_refs: { infotravel_travelmenu: "TM-10" },
        stars: 5,
        latitude: -9.6498,
        longitude: -35.7089,
        image_urls: ["https://media.omnibees.com/h/10/lg.jpg"],
        facilities_raw: ["Piscina", "Spa"],
        descriptions: [{ type: "general", description: "Frente ao mar." }],
        rating_score: 4.9,
        rating_count: 200,
        rating_source: "Verified",
      },
    ];

    const byGiata = hydrateOfferWithGlobalCatalog(
      {
        provider: "infotravel_travelmenu",
        externalCode: "OTHER",
        giataCode: 998877,
        hotelName: "Sol Dourado",
        city: "Maceió",
        priceCents: 450000,
        priceNetCents: 390000,
      },
      catalog,
    );
    expect(byGiata.hydratedFromGlobalCatalog).toBe(true);
    expect(byGiata.matchKey).toBe("giata_code");
    expect(byGiata.stars).toBe(5);
    expect(byGiata.imageUrls).toEqual(["https://media.omnibees.com/h/10/lg.jpg"]);
    expect(byGiata.facilities).toEqual(["Piscina", "Spa"]);

    const byRef = hydrateOfferWithGlobalCatalog(
      {
        provider: "infotravel_travelmenu",
        externalCode: "TM-10",
        hotelName: "Qualquer Alias",
        city: "Maceió",
        priceCents: 450000,
      },
      catalog,
    );
    expect(byRef.matchKey).toBe("external_ref");

    const byName = hydrateOfferWithGlobalCatalog(
      {
        provider: "outro_fornecedor",
        externalCode: "X-99",
        hotelName: "Resort Sol Dourado",
        city: "Maceió",
        priceCents: 440000,
      },
      catalog,
    );
    expect(byName.matchKey).toBe("name_city");
  });

  it("oferta sem match no catálogo global não inventa estrelas, fotos nem descrições", () => {
    const res = hydrateOfferWithGlobalCatalog(
      {
        provider: "infotravel_travelmenu",
        externalCode: "NOPE-1",
        hotelName: "Pousada Desconhecida",
        city: "Bonito",
        priceCents: 180000,
      },
      [],
    );
    expect(res.hydratedFromGlobalCatalog).toBe(false);
    expect(res.matchKey).toBe("none");
    expect(res.stars).toBeNull();
    expect(res.ratingScore).toBeNull();
    expect(res.imageUrls).toEqual([]);
    expect(res.facilities).toEqual([]);
  });

  it("lookupGlobalCatalogForDestination consulta hotéis e serviços filtrando cidade de forma segura", async () => {
    const capturedCalls: string[] = [];
    const fakeDb = {
      from: (table: string) => {
        const chain: any = {
          select: () => chain,
          ilike: (_col: string, pat: string) => {
            capturedCalls.push(`${table}:${pat}`);
            return chain;
          },
          in: () => chain,
          limit: async () => ({
            data:
              table === "global_hotels"
                ? [{ id: "gh-1", name: "Hotel Natal", normalized_name: "hotel natal", city: "Natal", image_urls: [] }]
                : [{ id: "svc-1", service_kind: "tour", name: "Buggy Dunas", city: "Natal", image_urls: [], external_refs: {} }],
            error: null,
          }),
        };
        return chain;
      },
    };
    const res = await lookupGlobalCatalogForDestination(fakeDb, {
      city: "Natal,(*)",
      serviceKinds: ["tour"],
    });
    expect(capturedCalls).toEqual(["global_hotels:%Natal%", "global_travel_services:%Natal%"]);
    expect(res.hotels).toHaveLength(1);
    expect(res.services).toHaveLength(1);
  });
});
