import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

const STORE_ID = "550e8400-e29b-41d4-a716-446655440010";
const USER_ID = "550e8400-e29b-41d4-a716-446655440099";

const mockState = vi.hoisted(() => ({
  identity: {
    id: "550e8400-e29b-41d4-a716-446655440099" as string | null,
    role: "owner",
    store_id: "550e8400-e29b-41d4-a716-446655440010" as string | null,
    memberships: [{ store_id: "550e8400-e29b-41d4-a716-446655440010", role: "owner" }],
  } as any,
  storeRow: null as any,
  productRows: [] as any[],
  directoryRow: null as any,
  viabilityRows: [] as any[],
  viabilityEqCalls: [] as Array<[string, any]>,
  existingStudyRow: null as any,
  deletedTables: [] as string[],
  uploadedContentType: null as string | null,
  uploadedStoragePath: null as string | null,
  uploadError: null as { message: string } | null,
  marketCompetitorRows: [] as Array<{ id: string; name: string }>,
  insertedCompetitorRows: [] as any[],
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any = {}) => {
        const parsed =
          typeof schema === "function"
            ? schema(args?.data)
            : typeof schema?.parse === "function"
              ? schema.parse(args?.data)
              : args?.data;
        return fn({ data: parsed });
      },
    }),
    handler: (fn: any) => async (args: any = {}) => fn(args || {}),
  }),
}));

vi.mock("@/lib/server-access", async () => {
  const actual = await vi.importActual<typeof import("@/lib/server-access")>("@/lib/server-access");
  return {
    ...actual,
    getServerIdentity: async () => mockState.identity,
  };
});

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (table: string) => {
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: any) => {
          if (table === "market_viability_studies") {
            mockState.viabilityEqCalls.push([col, val]);
          }
          return chain;
        },
        order: () => chain,
        ilike: () => chain,
        limit: () => chain,
        update: () => chain,
        insert: (payload: any) => {
          if (table === "market_competitors") {
            mockState.insertedCompetitorRows.push(payload);
          }
          return chain;
        },
        delete: () => {
          mockState.deletedTables.push(table);
          return chain;
        },
        maybeSingle: async () => {
          if (table === "stores") return { data: mockState.storeRow, error: null };
          if (table === "directory_listings") return { data: mockState.directoryRow, error: null };
          if (table === "market_viability_studies") return { data: mockState.existingStudyRow, error: null };
          if (table === "market_competitors") return { data: { id: "radar-comp-1" }, error: null };
          return { data: null, error: null };
        },
        then: (resolve: any) => {
          if (table === "products") return resolve({ data: mockState.productRows, error: null });
          if (table === "market_viability_studies") return resolve({ data: mockState.viabilityRows, error: null });
          if (table === "store_viability_studies") return resolve({ data: null, error: null });
          if (table === "market_competitors") return resolve({ data: mockState.marketCompetitorRows, error: null });
          return resolve({ data: [], error: null });
        },
      };
      return chain;
    },
    storage: {
      from: () => ({
        upload: async (storagePath: string, _bytes: any, opts?: any) => {
          mockState.uploadedStoragePath = storagePath;
          mockState.uploadedContentType = opts?.contentType ?? null;
          return { data: mockState.uploadError ? null : { path: storagePath }, error: mockState.uploadError };
        },
        getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn.example.test/${p}` } }),
      }),
    },
  }),
}));

import {
  askViabilityAdvisor,
  buildDeterministicSwotAndBmc,
  classifyOsmPoiIsAnchor,
  deleteViabilityStudy,
  exportViabilityStudyDossier,
  inspectCompetitorWebPresence,
  listViabilityStudies,
  promoteViabilityCompetitorToRadar,
} from "@/services/geomarketing-cortex.functions";

describe("Schema Sync & Anti-Fake — support-tickets e geomarketing-cortex", () => {
  beforeEach(() => {
    mockState.identity = {
      id: USER_ID,
      role: "owner",
      store_id: STORE_ID,
      memberships: [{ store_id: STORE_ID, role: "owner" }],
    };
    mockState.storeRow = null;
    mockState.productRows = [];
    mockState.directoryRow = null;
    mockState.viabilityRows = [];
    mockState.viabilityEqCalls = [];
    mockState.existingStudyRow = null;
    mockState.deletedTables = [];
    mockState.uploadedContentType = null;
    mockState.uploadedStoragePath = null;
    mockState.uploadError = null;
    mockState.marketCompetitorRows = [];
    mockState.insertedCompetitorRows = [];
  });

  it("elimina referencias inexistentes a chat_threads.guest_phone em support-tickets.functions.ts", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/support-tickets.functions.ts"),
      "utf8",
    );
    expect(src).not.toContain("guest_phone");
    expect(src).toContain("primary_phone_e164");
  });

  it("elimina geradores sinteticos (heuristic_local, checkerboard % 2, 4.3, 62 e || 5500) do geomarketing", () => {
    const geoSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/geomarketing-cortex.functions.ts"),
      "utf8",
    );
    const routeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.viabilidade.tsx"),
      "utf8",
    );
    expect(geoSrc).not.toContain("heuristic_local");
    expect(geoSrc).not.toContain("fallbackAnchors");
    expect(geoSrc).not.toContain("deterministicOffset");
    expect(geoSrc).not.toContain("(idx + fIdx) % 2");
    expect(geoSrc).not.toContain("estimatedRating: 4.3");
    expect(geoSrc).not.toContain("digitalMaturityScore: 62");
    expect(routeSrc).not.toContain("comp.estimatedTicketCents || 5500");
  });

  it("bloqueia inspecao e exportacao de viabilidade sem usuario autenticado", async () => {
    mockState.identity = { id: null, role: "guest" };

    await expect(
      (inspectCompetitorWebPresence as any)({
        data: {
          competitorId: `dir-${STORE_ID}`,
          competitorName: "Concorrente Teste",
          city: "Chapecó",
        },
      }),
    ).rejects.toThrow("Não autorizado");

    await expect(
      (exportViabilityStudyDossier as any)({
        data: {
          studyId: "study-1",
          storeId: STORE_ID,
          htmlContent: "<div>Relatório</div>",
        },
      }),
    ).rejects.toThrow("Não autorizado");
  });

  it("retorna null (zero nota/maturidade inventada) quando estabelecimento não possui avaliacoes nem website no banco", async () => {
    mockState.directoryRow = {
      id: STORE_ID,
      website_url: null,
      contact_whatsapp: "(49) 99988-7766",
      contact_phone: null,
      contact_email: null,
      rating: 5.0,
      reviews_count: 0,
      price_level: null,
    };

    const audit = await (inspectCompetitorWebPresence as any)({
      data: {
        competitorId: `dir-${STORE_ID}`,
        competitorName: "Loja Sem Reviews",
        city: "Chapecó",
      },
    });

    expect(audit.estimatedRating).toBeNull();
    expect(audit.channelsDetected).toEqual(["WhatsApp Comercial"]);
    expect(audit.publicPriceRange).toBeNull();
  });

  it("propaga erro real ao falhar upload de PDF em vez de retornar success: true no catch", async () => {
    mockState.uploadError = { message: "Bucket offline" };

    await expect(
      (exportViabilityStudyDossier as any)({
        data: {
          studyId: "study-fail",
          storeId: STORE_ID,
          htmlContent: "<div>Conteudo HTML valido</div>",
        },
      }),
    ).rejects.toThrow("Bucket offline");
  });

  it("classifica supermarket e pharmacy segundo o nicho do estudo", () => {
    expect(classifyOsmPoiIsAnchor("supermarket", "varejo")).toBe(false);
    expect(classifyOsmPoiIsAnchor("supermarket", "gastronomia")).toBe(true);
    expect(classifyOsmPoiIsAnchor("pharmacy", "servicos")).toBe(false);
    expect(classifyOsmPoiIsAnchor("pharmacy", "turismo")).toBe(true);
    expect(classifyOsmPoiIsAnchor("bank", "varejo")).toBe(true);
    expect(classifyOsmPoiIsAnchor("school", "servicos")).toBe(true);
    expect(classifyOsmPoiIsAnchor("school", "educacao")).toBe(false);
    expect(classifyOsmPoiIsAnchor("pharmacy", "farmacia")).toBe(false);
  });

  it("filtra estudos por storeId e rehidrata blocos estratégicos salvos em simlab_synthesis", async () => {
    mockState.viabilityRows = [
      {
        id: "study-rehydrated",
        store_id: STORE_ID,
        user_id: USER_ID,
        business_name: "Excelência Tour",
        niche_slug: "turismo",
        idea_description: "Excursões e roteiros",
        target_address: "Rua La Salle, 1917",
        city: "São Miguel do Oeste",
        state: "SC",
        latitude: -26.7253,
        longitude: -53.5183,
        radius_km: 2,
        base_ticket_cents: 45000,
        estimated_rent_cents: 350000,
        viability_score: 79,
        verdict: "GO",
        tam_monthly_cents: 50000000,
        sam_monthly_cents: 12000000,
        som_monthly_cents: 4200000,
        cortex_dynamic_price_cents: 46500,
        discovered_competitors: [],
        comperator_matrix: [],
        swot_analysis: { strengths: ["F1"], weaknesses: [], opportunities: [], threats: [] },
        bmc_canvas: {
          key_partners: [],
          key_activities: [],
          key_resources: [],
          value_propositions: ["V1"],
          customer_relationships: [],
          channels: [],
          customer_segments: [],
          cost_structure: [],
          revenue_streams: [],
        },
        simlab_synthesis: {
          sampleSize: 24,
          municipalityPreset: "São Miguel do Oeste",
          ibge_density_hab_km2: 1711.6,
          ibge_vehicle_fleet: 30144,
          ibge_schooling_rate_pct: 98.4,
          tactical_recommendations: ["Ação tática 1"],
          sexy_canvas: {
            lust_desire: "Desejo",
            sloth_convenience: "Conveniência",
            pride_belonging: "Pertencimento",
            greed_advantage: "Vantagem",
            security_trust: "Confiança",
          },
          porter_five_forces: {
            rivalry_among_competitors: { score: 30, level: "Baixa", diagnosis: "Pouca rivalidade" },
            buyer_bargaining_power: { score: 40, level: "Moderada", diagnosis: "Equilibrado" },
            supplier_bargaining_power: { score: 42, level: "Moderada", diagnosis: "Polo regional" },
            threat_of_new_entrants: { score: 50, level: "Moderada", diagnosis: "Moderada" },
            threat_of_substitutes: { score: 45, level: "Moderada", diagnosis: "Mitigada" },
          },
        },
        executive_summary: "Resumo salvo",
        created_at: "2026-12-08T18:00:00.000Z",
      },
    ];

    const list = await (listViabilityStudies as any)({ data: { storeId: STORE_ID, limit: 10 } });
    expect(mockState.viabilityEqCalls).toContainEqual(["store_id", STORE_ID]);
    expect(list).toHaveLength(1);
    expect(list[0].ibge_density_hab_km2).toBe(1711.6);
    expect(list[0].ibge_vehicle_fleet).toBe(30144);
    expect(list[0].tactical_recommendations).toEqual(["Ação tática 1"]);
    expect(list[0].porter_five_forces?.rivalry_among_competitors.level).toBe("Baixa");
    expect(list[0].sexy_canvas?.security_trust).toBe("Confiança");
  });

  it("usa endpoints IBGE Censo 2022 (4714) e PIB atual (5938/-1) e erradica fallbacks falsos e Sparkles", () => {
    const ibgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/ibge-market-intelligence.functions.ts"),
      "utf8",
    );
    const geoSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/geomarketing-cortex.functions.ts"),
      "utf8",
    );
    const floatingSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/simlab/ViabilityFloatingCard.tsx"),
      "utf8",
    );

    expect(ibgeSrc).toContain("agregados/4714/periodos/2022/variaveis/93|614|6318");
    expect(ibgeSrc).toContain("agregados/5938/periodos/-1/variaveis/37");
    expect(ibgeSrc).toContain("agregados/9509/periodos/-1/variaveis/706|367|708");
    expect(ibgeSrc).not.toContain("agregados/6579/periodos/2022/variaveis/9324");
    expect(geoSrc).not.toContain("ibge_schooling_rate_pct: 98.4");
    expect(geoSrc).not.toContain("Number(sim.ibge_population || 254785)");
    expect(geoSrc).toContain("viability_poi_catalog");
    expect(geoSrc).toContain("persistAdvisorTurn");
    expect(floatingSrc).not.toContain("Sparkles");
  });

  it("audita metadados reais do OpenStreetMap e exporta dossiê como HTML válido", async () => {
    const audit = await (inspectCompetitorWebPresence as any)({
      data: {
        competitorId: "osm-node-12345",
        competitorName: "Agência Centro",
        category: "travel_agency",
        city: "São Miguel do Oeste",
        osmMetadata: {
          website: "https://agencia.example.com",
          phone: "+55 49 3622-0000",
          openingHours: "Mo-Fr 08:00-18:00",
        },
      },
    });
    expect(audit.channelsDetected).toContain("Site Institucional");
    expect(audit.channelsDetected).toContain("Telefone Direto");
    expect(audit.digitalMaturityScore).toBe(60);

    const exported = await (exportViabilityStudyDossier as any)({
      data: {
        studyId: "550e8400-e29b-41d4-a716-446655440777",
        storeId: STORE_ID,
        htmlContent: "<!DOCTYPE html><html><body>Dossiê</body></html>",
      },
    });
    expect(exported.success).toBe(true);
    expect(exported.storagePath.endsWith(".html")).toBe(true);
    expect(mockState.uploadedContentType).toBe("text/html; charset=utf-8");
  });

  it("valida tenant em deleteViabilityStudy e remove estudo autorizado", async () => {
    mockState.existingStudyRow = {
      id: "550e8400-e29b-41d4-a716-446655440888",
      store_id: STORE_ID,
      user_id: USER_ID,
    };

    const res = await (deleteViabilityStudy as any)({
      data: {
        studyId: "550e8400-e29b-41d4-a716-446655440888",
        storeId: STORE_ID,
      },
    });
    expect(res.success).toBe(true);
    expect(mockState.deletedTables).toContain("market_viability_studies");
    expect(mockState.deletedTables).toContain("store_viability_studies");
  });

  it("gera SWOT/BMC especifico para turismo sem jargao de entrega MotoLink e com microrregiao", () => {
    const out = buildDeterministicSwotAndBmc({
      businessName: "Excelência Tour",
      nicheSlug: "turismo",
      ideaDescription: "Excursões rodoviárias e pacotes aéreos regionais",
      city: "São Miguel do Oeste",
      state: "SC",
      targetAddress: "Rua La Salle, 1917",
      baseTicketCents: 45000,
      dynamicPriceCents: 47250,
      somMonthlyCents: 3800000,
      competitorCount: 2,
      accessibilityIndex: 74,
      microregionPopulation: 172124,
      microregionName: "São Miguel do Oeste",
    });

    const fullText = JSON.stringify(out);
    expect(fullText).not.toContain("MotoLink");
    expect(fullText).not.toContain("delivery local");
    expect(fullText).not.toContain("Taxa fixa logística");
    expect(fullText).toContain("172.124");
    expect(fullText).toContain("São Miguel do Oeste");
  });

  it("rehidrata microrregiao, macrorregiao, BCB, CNPJ e fontes reais em listViabilityStudies", async () => {
    mockState.viabilityRows = [
      {
        id: "study-real-v3",
        store_id: STORE_ID,
        user_id: USER_ID,
        business_name: "Excelência Tour",
        niche_slug: "turismo",
        idea_description: "Excursões e roteiros",
        target_address: "Rua La Salle, 1917",
        city: "São Miguel do Oeste",
        state: "SC",
        latitude: -26.7253,
        longitude: -53.5183,
        radius_km: 2,
        base_ticket_cents: 45000,
        estimated_rent_cents: 350000,
        viability_score: 81,
        verdict: "GO",
        tam_monthly_cents: 50000000,
        sam_monthly_cents: 12000000,
        som_monthly_cents: 4200000,
        cortex_dynamic_price_cents: 46500,
        discovered_competitors: [],
        comperator_matrix: [],
        swot_analysis: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
        bmc_canvas: {
          key_partners: [],
          key_activities: [],
          key_resources: [],
          value_propositions: [],
          customer_relationships: [],
          channels: [],
          customer_segments: [],
          cost_structure: [],
          revenue_streams: [],
        },
        simlab_synthesis: {
          sampleSize: 24,
          municipalityPreset: "São Miguel do Oeste",
          geocode_precision: "exact_address",
          geocode_source: "Nominatim OSM (Endereço exato)",
          ibge_microregion: {
            immediateRegionId: 420009,
            immediateRegionName: "São Miguel do Oeste",
            municipalitiesCount: 20,
            population: 172124,
            populationFormatted: "172.124",
            neighboringCities: ["Maravilha", "Guaraciaba"],
          },
          ibge_macroregion: {
            intermediateRegionId: 4204,
            intermediateRegionName: "Chapecó",
            mesoregionName: "Oeste Catarinense",
          },
          macro_indicators: [
            { name: "Taxa SELIC", value: 14.25, unit: "% a.a.", referenceDate: "2026-12-08", source: "BCB SGS" },
          ],
          company_cnpj_profile: {
            cnpj: "12345678000195",
            razaoSocial: "EXCELENCIA TOUR LTDA",
            source: "BrasilAPI CNPJ",
          },
          data_sources: [
            { id: "ibge", label: "IBGE Censo 2022 + PIB", status: "verified", detail: "44.330 hab." },
          ],
        },
        executive_summary: "Resumo",
        created_at: "2026-12-08T18:00:00.000Z",
      },
    ];

    const list = await (listViabilityStudies as any)({ data: { storeId: STORE_ID, limit: 10 } });
    expect(list).toHaveLength(1);
    expect(list[0].geocode_precision).toBe("exact_address");
    expect(list[0].geocode_source).toContain("Nominatim");
    expect(list[0].ibge_microregion?.municipalitiesCount).toBe(20);
    expect(list[0].ibge_macroregion?.intermediateRegionName).toBe("Chapecó");
    expect(list[0].macro_indicators?.[0]?.value).toBe(14.25);
    expect(list[0].company_cnpj_profile?.razaoSocial).toBe("EXCELENCIA TOUR LTDA");
    expect(list[0].data_sources?.[0]?.status).toBe("verified");
  });

  it("exige autenticacao e promove/deduplica concorrente real no Radar de Marca", async () => {
    mockState.identity = { id: null, role: "guest" };
    await expect(
      (promoteViabilityCompetitorToRadar as any)({
        data: { storeId: STORE_ID, name: "CVC São Miguel" },
      }),
    ).rejects.toThrow("Não autorizado");

    mockState.identity = {
      id: USER_ID,
      role: "owner",
      store_id: STORE_ID,
      memberships: [{ store_id: STORE_ID, role: "owner" }],
    };

    const inserted = await (promoteViabilityCompetitorToRadar as any)({
      data: {
        storeId: STORE_ID,
        name: "CVC São Miguel",
        websiteUrl: "https://cvc.com.br",
        cnpj: "10760260000119",
        sourceLabel: "Web + BrasilAPI CNPJ",
      },
    });
    expect(inserted.success).toBe(true);
    expect(inserted.alreadyTracked).toBe(false);
    expect(mockState.insertedCompetitorRows).toHaveLength(1);

    mockState.marketCompetitorRows = [{ id: "existing-radar-1", name: "CVC Sao Miguel" }];
    const dedup = await (promoteViabilityCompetitorToRadar as any)({
      data: { storeId: STORE_ID, name: "CVC São Miguel" },
    });
    expect(dedup.success).toBe(true);
    expect(dedup.alreadyTracked).toBe(true);
    expect(dedup.competitorId).toBe("existing-radar-1");
  });

  it("exige autenticacao em askViabilityAdvisor e gera resposta deterministica com numeros reais no fallback", async () => {
    const payload = {
      studyId: "study-advisor-1",
      storeId: STORE_ID,
      question: "Como melhorar minha conversão no ponto atual?",
      contextSnapshot: {
        businessName: "Excelência Tour",
        nicheSlug: "turismo",
        city: "São Miguel do Oeste",
        state: "SC",
        viabilityScore: 78,
        verdict: "GO",
        baseTicketCents: 45000,
        dynamicPriceCents: 48500,
        estimatedRentCents: 350000,
        somMonthlyCents: 4200000,
        breakevenOrdersPerMonth: 12,
        ibgePopulation: 44333,
        competitors: ["CVC Centro"],
        anchorsCount: 5,
      },
    };

    mockState.identity = { id: null, role: "guest" };
    await expect((askViabilityAdvisor as any)({ data: payload })).rejects.toThrow(
      "Autenticação obrigatória",
    );

    mockState.identity = {
      id: USER_ID,
      role: "owner",
      store_id: STORE_ID,
      memberships: [{ store_id: STORE_ID, role: "owner" }],
    };

    const res = await (askViabilityAdvisor as any)({ data: payload });
    expect(typeof res.answer).toBe("string");
    expect(res.answer).toContain("Excelência Tour");
    expect(res.answer).toContain("São Miguel do Oeste/SC");
    expect(res.answer).toContain("12 vendas/mês");
    expect(res.answer).toContain("R$ 485.00");
  });

  it("leitura de viability_geo_cache respeita TTL expirado e retorna payload quando valido", async () => {
    const { readGeoIntelligenceCache } = await import(
      "@/services/mining/viability-real-miner.server"
    );

    const makeFakeSb = (row: any) => ({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: row, error: null }),
          }),
        }),
      }),
    });

    const expired = await readGeoIntelligenceCache<{ population: number }>(
      makeFakeSb({
        payload: { population: 44333 },
        fetched_at: "2025-01-01T00:00:00Z",
        expires_at: "2025-02-01T00:00:00Z",
      }),
      "ibge:sc:sao_miguel_do_oeste",
    );
    expect(expired).toBeNull();

    const valid = await readGeoIntelligenceCache<{ population: number }>(
      makeFakeSb({
        payload: { population: 44333 },
        fetched_at: "2026-12-09T00:00:00Z",
        expires_at: "2028-12-09T00:00:00Z",
      }),
      "ibge:sc:sao_miguel_do_oeste",
    );
    expect(valid?.data.population).toBe(44333);
  }, 15000);
});
