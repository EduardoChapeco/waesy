import { beforeEach, describe, expect, it, vi } from "vitest";

const authState = { role: "owner", isPlatformAdmin: false };
const dbState: {
  global_hotels: any[];
  hotel_aliases: any[];
  global_travel_services: any[];
  global_catalog_sync_runs: any[];
  writes: number;
} = {
  global_hotels: [],
  hotel_aliases: [],
  global_travel_services: [],
  global_catalog_sync_runs: [],
  writes: 0,
};

function createFakeDb() {
  return {
    from: (table: keyof typeof dbState) => {
      let pendingFilter: { field: string; value: any } | null = null;
      const chain: any = {
        select: () => chain,
        order: () => chain,
        limit: async () => ({ data: [...dbState[table]], error: null }),
        eq: (field: string, value: any) => {
          pendingFilter = { field, value };
          return chain;
        },
        insert: (row: any) => {
          dbState.writes += 1;
          const inserted = { id: `${table}-${dbState[table].length + 1}`, ...row };
          dbState[table].push(inserted);
          return {
            select: () => ({
              single: async () => ({ data: inserted, error: null }),
            }),
            then: (resolve: any) => resolve({ data: inserted, error: null }),
          };
        },
        update: (patch: any) => {
          dbState.writes += 1;
          return {
            eq: async (field: string, value: any) => {
              const target = dbState[table].find((r) => r[field] === value);
              if (target) Object.assign(target, patch);
              return { error: null };
            },
          };
        },
        upsert: async (row: any) => {
          dbState.writes += 1;
          const exists =
            table === "hotel_aliases" &&
            dbState.hotel_aliases.some((a) => a.normalized_alias === row.normalized_alias);
          if (!exists) {
            dbState[table].push({ id: `${table}-${dbState[table].length + 1}`, ...row });
          }
          return { error: null };
        },
        then: (resolve: any) => {
          const rows = pendingFilter
            ? dbState[table].filter((r) => r[pendingFilter!.field] === pendingFilter!.value)
            : dbState[table];
          return resolve({ data: [...rows], error: null });
        },
      };
      return chain;
    },
  };
}

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: () => ({
      handler: (fn: any) => fn,
    }),
    handler: (fn: any) => fn,
  }),
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => createFakeDb(),
}));

vi.mock("@/lib/server-access", () => ({
  requirePlatformAdmin: async () => {
    if (!authState.isPlatformAdmin) {
      throw new Error("Acesso restrito ao Administrador Master Global.");
    }
    return { id: "admin-1", role: "platform_admin" };
  },
}));

import {
  diffGlobalHotelRecord,
  executeGlobalCatalogMiningBatch,
  normalizeInfoteraStandaloneServicesBatch,
} from "@/services/global-catalog-miner.server";
import {
  listGlobalCatalogSyncRunsFn,
  previewOrCommitGlobalCatalogSnapshotFn,
} from "@/services/global-catalog-miner.functions";
import type { InfoteraParsedAvailability } from "@/services/infotera-b2c-adapter.server";

function buildAvailabilityFixture(overrides?: {
  hotelName?: string;
  extraPhoto?: string;
}): InfoteraParsedAvailability {
  const urls = ["https://media.omnibees.com/h/1/lg.jpg"];
  if (overrides?.extraPhoto) urls.push(overrides.extraPhoto);
  return {
    source: "infotera_b2c",
    totalCount: 1,
    totalFiltered: 1,
    nextCursor: null,
    expirationDate: null,
    flights: [],
    hotels: [
      {
        provider: "OMNIBEES",
        checkIn: "2027-02-20",
        checkOut: "2027-02-25",
        lowestFareCents: 300000,
        currency: "BRL",
        rooms: [],
        hotel: {
          provider: "infotravel_travelmenu",
          externalCode: "H-100",
          giataCode: 555666,
          name: overrides?.hotelName || "Hotel Beira Mar",
          city: "Florianópolis",
          country: "BR",
          stars: 4,
          imageUrls: urls,
          facilities: ["Piscina", "Wi-Fi"],
          descriptions: [{ type: "general", description: "Frente ao mar." }],
        },
      },
    ],
    services: [
      {
        provider: "infotravel_travelmenu",
        externalCode: "TK-99",
        serviceKind: "ticket",
        name: "Ingresso Parque das Águas",
        city: "Florianópolis",
        imageUrls: ["https://media.infotravel.com.br/t/99.jpg"],
      },
    ],
  };
}

describe("Global Catalog Miner (TravelMenu / InfoTravel)", () => {
  beforeEach(() => {
    dbState.global_hotels = [];
    dbState.hotel_aliases = [];
    dbState.global_travel_services = [];
    dbState.global_catalog_sync_runs = [];
    dbState.writes = 0;
    authState.role = "owner";
    authState.isPlatformAdmin = false;
  });

  it("diffGlobalHotelRecord detecta no-op e patch mínimo quando há nova mídia ou campo", () => {
    const existing = {
      id: "gh-1",
      name: "Hotel Beira Mar",
      normalized_name: "hotel beira mar",
      city: "Florianópolis",
      giata_code: 555666,
      external_refs: { infotravel_travelmenu: "H-100" },
      image_urls: ["https://media.omnibees.com/h/1/lg.jpg"],
      facilities_raw: ["Piscina"],
      descriptions: [{ type: "general", description: "Frente ao mar." }],
      stars: 4,
    };

    const noDiff = diffGlobalHotelRecord(
      existing,
      { provider: "infotravel_travelmenu", externalCode: "H-100", giataCode: 555666, name: "Hotel Beira Mar", city: "Florianópolis", stars: 4 },
      {
        mergedExternalRefs: { infotravel_travelmenu: "H-100" },
        mergedImageUrls: ["https://media.omnibees.com/h/1/lg.jpg"],
        mergedFacilities: ["Piscina"],
        mergedDescriptions: [{ type: "general", description: "Frente ao mar." }],
      },
    );
    expect(noDiff.hasChanges).toBe(false);

    const withDiff = diffGlobalHotelRecord(
      existing,
      { provider: "infotravel_travelmenu", externalCode: "H-100", giataCode: 555666, name: "Hotel Beira Mar", city: "Florianópolis" },
      {
        mergedExternalRefs: { infotravel_travelmenu: "H-100" },
        mergedImageUrls: ["https://media.omnibees.com/h/1/lg.jpg", "https://media.omnibees.com/h/1/2.jpg"],
        mergedFacilities: ["Piscina", "Spa"],
        mergedDescriptions: [{ type: "general", description: "Frente ao mar." }],
      },
    );
    expect(withDiff.hasChanges).toBe(true);
    expect(withDiff.changedFields).toEqual(["image_urls", "facilities_raw"]);
  });

  it("dryRun=true simula criação sem executar nenhuma escrita no banco", async () => {
    const db = createFakeDb();
    const summary = await executeGlobalCatalogMiningBatch(db, {
      providerCode: "infotravel_travelmenu",
      destinationLabel: "Florianópolis",
      availability: buildAvailabilityFixture(),
      dryRun: true,
    });
    expect(summary).toMatchObject({
      dryRun: true,
      itemsScanned: 2,
      itemsCreated: 2,
      itemsMerged: 0,
      itemsUnchanged: 0,
      binaryDownloads: 0,
    });
    expect(dbState.writes).toBe(0);
    expect(dbState.global_hotels).toHaveLength(0);
    expect(dbState.global_catalog_sync_runs).toHaveLength(0);
  });

  it("idempotência completa: cria -> re-execução gera 0 updates -> novo nome/foto cria merge e alias", async () => {
    const db = createFakeDb();

    // 1ª execução: cria hotel + ingresso + log
    const run1 = await executeGlobalCatalogMiningBatch(db, {
      providerCode: "infotravel_travelmenu",
      destinationLabel: "Florianópolis",
      availability: buildAvailabilityFixture(),
      dryRun: false,
    });
    expect(run1.itemsCreated).toBe(2);
    expect(run1.binaryDownloads).toBe(0);
    expect(dbState.global_hotels).toHaveLength(1);
    expect(dbState.global_travel_services).toHaveLength(1);
    expect(dbState.global_catalog_sync_runs).toHaveLength(1);

    // 2ª execução idêntica: 0 escritas em hotéis/serviços
    const writesAfterRun1 = dbState.writes;
    const run2 = await executeGlobalCatalogMiningBatch(db, {
      providerCode: "infotravel_travelmenu",
      destinationLabel: "Florianópolis",
      availability: buildAvailabilityFixture(),
      dryRun: false,
    });
    expect(run2.itemsUnchanged).toBe(2);
    expect(run2.itemsCreated).toBe(0);
    expect(run2.itemsMerged).toBe(0);
    // Apenas o insert de auditoria em global_catalog_sync_runs
    expect(dbState.writes - writesAfterRun1).toBe(1);

    // 3ª execução com nova foto e nome alternativo: merge + alias criado
    const run3 = await executeGlobalCatalogMiningBatch(db, {
      providerCode: "infotravel_travelmenu",
      destinationLabel: "Florianópolis",
      availability: buildAvailabilityFixture({
        hotelName: "Beira Mar Resort & Spa",
        extraPhoto: "https://media.omnibees.com/h/1/pool.jpg",
      }),
      dryRun: false,
    });
    expect(run3.itemsMerged).toBe(1);
    expect(run3.aliasesCreated).toBe(1);
    expect(dbState.global_hotels[0].image_urls).toHaveLength(2);
    expect(dbState.hotel_aliases).toHaveLength(1);
    expect(dbState.hotel_aliases[0].alias).toBe("Beira Mar Resort & Spa");
  });

  it("normalizeInfoteraStandaloneServicesBatch suporta todas as 8 procedures TravelMenu", () => {
    const items = normalizeInfoteraStandaloneServicesBatch(
      [
        { procedure: "main.getTicketsInfinity", payload: { items: [{ id: "1", name: "Parque" }] } },
        { procedure: "main.getTourInfinity", payload: { items: [{ id: "2", name: "City Tour" }] } },
        { procedure: "main.getTransfersInfinity", payload: { items: [{ id: "3", name: "Aeroporto-Hotel" }] } },
        { procedure: "main.getInsuranceInfinity", payload: { items: [{ id: "4", name: "Seguro 60k" }] } },
        { procedure: "main.getExperiencesInfinity", payload: { items: [{ id: "5", name: "Mergulho" }] } },
        { procedure: "main.getChipsInfinity", payload: { items: [{ id: "6", name: "Chip eSIM 10GB" }] } },
        { procedure: "main.getServicePackagesInfinity", payload: { items: [{ id: "7", name: "Combo Praias" }] } },
        { procedure: "main.getServiceOthersInfinity", payload: { items: [{ id: "8", name: "VIP Lounge" }] } },
      ],
      { fallbackCity: "Natal" },
    );
    expect(items.map((i) => i.serviceKind)).toEqual([
      "ticket",
      "tour",
      "transfer",
      "insurance",
      "experience",
      "chip",
      "service_package",
      "service_other",
    ]);
    expect(items.every((i) => i.city === "Natal")).toBe(true);
  });

  it("BFF de mineração bloqueia não-Master e permite platform_admin", async () => {
    const snapshot = JSON.stringify({
      json: [3, 0, [[{ package: { packageAvails: [] } }]]],
    });
    await expect(
      (previewOrCommitGlobalCatalogSnapshotFn as any)({
        data: { providerCode: "infotravel_travelmenu", snapshotJsonl: snapshot, dryRun: true },
      }),
    ).rejects.toThrow("Administrador Master Global");
    await expect((listGlobalCatalogSyncRunsFn as any)()).rejects.toThrow(
      "Administrador Master Global",
    );

    authState.isPlatformAdmin = true;
    const res = await (previewOrCommitGlobalCatalogSnapshotFn as any)({
      data: { providerCode: "infotravel_travelmenu", snapshotJsonl: snapshot, dryRun: true },
    });
    expect(res.dryRun).toBe(true);
    expect(res.binaryDownloads).toBe(0);
    const runs = await (listGlobalCatalogSyncRunsFn as any)();
    expect(Array.isArray(runs)).toBe(true);
  });
});
