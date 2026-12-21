import { describe, expect, it } from "vitest";
import {
  canonicalizeExternalImageUrl,
  deduplicateGlobalHotel,
  deduplicateGlobalService,
  deduplicateImageUrls,
  haversineDistanceMeters,
  jaccardTokenSimilarity,
  type ExistingGlobalHotelRecord,
  type ExistingGlobalServiceRecord,
} from "@/lib/travel/global-catalog-dedup";
import {
  assertInfoteraLiveSearchReady,
  assertSafeInfoteraBaseUrl,
  InfoteraB2cAdapterConfigSchema,
  normalizeInfoteraAvailabilityPayloads,
  parseInfoteraTrpcJsonlStream,
  planCatalogMiningBatch,
} from "@/services/infotera-b2c-adapter.server";
import {
  buildWhatsAppQuoteCarousel,
  DEFAULT_TRAVEL_CHANNEL_POLICY,
  evaluateConciergeTurn,
} from "@/lib/travel/whatsapp-travel-concierge";

const SYNTHETIC_JSONL = [
  JSON.stringify({ json: { "0": [[0], [null, 0, 0]] } }),
  JSON.stringify({ json: [1, 0, [[{ result: 0 }], ["result", 0, 2]]] }),
  JSON.stringify({
    json: [
      3,
      0,
      [
        [
          {
            package: {
              totalCount: 2,
              totalFiltered: 1,
              nextCursor: 20,
              expirationDate: "2027-02-20T18:00:00Z",
              packageAvails: [
                {
                  hotel: {
                    hotelAvail: [
                      {
                        provider: "OMNIBEES PAC - synthetic",
                        checkIn: "2027-02-20",
                        checkOut: "2027-02-25",
                        hotel: {
                          id: 1001,
                          externalCode: "EXT-HOTEL-1001",
                          giataCode: 998877,
                          name: "Resort Sol Dourado",
                          propertyType: "Resort",
                          stars: 5,
                          address: {
                            address: "Av. Beira Mar, 100",
                            city: { name: "Maceió", country: { code: "BR" } },
                            coordinates: { latitude: -9.6498, longitude: -35.7089 },
                          },
                          images: [
                            {
                              large: "https://media.omnibees.com/hotel/1001/large.jpg?v=1",
                              medium: "https://media.omnibees.com/hotel/1001/medium.jpg",
                              small: "https://media.omnibees.com/hotel/1001/small.jpg",
                            },
                            {
                              large: "https://media.omnibees.com/hotel/1001/large.jpg?v=2",
                              medium: "https://media.omnibees.com/hotel/1001/medium.jpg",
                            },
                          ],
                          ratings: [{ score: 4.8, source: "SyntheticReview", reviewCount: 142 }],
                          facilities: [
                            { name: "Lazer", items: [{ id: 1, name: "Piscina" }, { id: 2, name: "Spa" }] },
                          ],
                          descriptions: [{ type: "general", description: "Resort pé na areia em Maceió." }],
                        },
                        lowestFare: {
                          fares: [{ price: { currency: "BRL", amount: 4520.5 } }],
                        },
                        roomGroups: [
                          {
                            rooms: [
                              {
                                key: "rm-1",
                                roomType: { code: "LUXO", name: "Apartamento Luxo" },
                                boardType: { name: "All Inclusive" },
                                fares: [
                                  {
                                    price: { currency: "BRL", amount: 4520.5 },
                                    priceNet: { currency: "BRL", amount: 3980.0 },
                                    comissionPayable: { amount: 540.5, percent: 11.96, currency: "BRL" },
                                  },
                                ],
                                cancellationPolicies: {
                                  refundable: true,
                                  immediateFine: false,
                                  penalties: [
                                    { name: "Multa 1", from: "2027-02-10", price: { amount: 450 } },
                                  ],
                                },
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                  flight: {
                    flightAvail: [
                      {
                        provider: "AIR-SYNTH",
                        directPaymentCia: false,
                        routes: [
                          {
                            numberRoute: 1,
                            flights: [
                              {
                                airline: { name: "Azul", code: "AD" },
                                number: "AD4010",
                                origin: { iata: "GRU", name: "Guarulhos" },
                                destination: { iata: "MCZ", name: "Maceió" },
                                departure: "2027-02-20T08:15:00",
                                arrival: "2027-02-20T11:20:00",
                                duration: "03h05",
                                stopsCount: 0,
                                available: true,
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                  ticket: [
                    {
                      id: "tk-1",
                      name: "Parque Aquático Maceió",
                      city: "Maceió",
                      images: ["https://media.infotravel.com.br/tickets/tk-1.jpg"],
                      price: { amount: 180.0 },
                    },
                  ],
                  tour: [
                    {
                      id: "tr-1",
                      name: "Passeio Maragogi",
                      city: "Maceió",
                      images: ["https://media.infotravel.com.br/tours/tr-1.jpg"],
                      price: { amount: 240.0 },
                    },
                  ],
                },
              ],
            },
          },
        ],
      ],
    ],
  }),
].join("\n");

describe("Infotera B2C, Catálogo Global URL-only, Deduplicação e Concierge WhatsApp (23 cenários)", () => {
  // 1
  it("01. adapter fica desativado por padrão (fail-closed)", () => {
    const cfg = InfoteraB2cAdapterConfigSchema.parse({});
    expect(cfg.enabled).toBe(false);
    expect(() => assertInfoteraLiveSearchReady(cfg)).toThrow("INFOTERA_ADAPTER_DISABLED");
  });

  // 2
  it("02. adapter bloqueia HTTP inseguro", () => {
    expect(() =>
      assertSafeInfoteraBaseUrl("http://portal.example.org/b2c", ["portal.example.org"]),
    ).toThrow("INFOTERA_SSRF_BLOCKED");
  });

  // 3
  it("03. adapter bloqueia credenciais embutidas na URL", () => {
    expect(() =>
      assertSafeInfoteraBaseUrl("https://user:pass@portal.example.org/b2c", ["portal.example.org"]),
    ).toThrow("INFOTERA_SSRF_BLOCKED");
  });

  // 4
  it("04. adapter bloqueia loopback e IPs privados (SSRF)", () => {
    expect(() =>
      assertSafeInfoteraBaseUrl("https://127.0.0.1/b2c", ["127.0.0.1"]),
    ).toThrow("INFOTERA_SSRF_BLOCKED");
    expect(() =>
      assertSafeInfoteraBaseUrl("https://192.168.0.10/b2c", ["192.168.0.10"]),
    ).toThrow("INFOTERA_SSRF_BLOCKED");
  });

  // 5
  it("05. adapter bloqueia host fora da allowlist e aceita host autorizado", () => {
    expect(() =>
      assertSafeInfoteraBaseUrl("https://evil.example.org/b2c", ["portal.example.org"]),
    ).toThrow("INFOTERA_HOST_NOT_ALLOWED");
    const ok = assertInfoteraLiveSearchReady(
      InfoteraB2cAdapterConfigSchema.parse({
        enabled: true,
        baseUrl: "https://portal.example.org/b2c",
        allowedHosts: ["portal.example.org"],
      }),
    );
    expect(ok.hostname).toBe("portal.example.org");
  });

  // 6
  it("06. parser JSONL tRPC extrai payload real ignorando linhas de envelope", () => {
    const payloads = parseInfoteraTrpcJsonlStream(SYNTHETIC_JSONL);
    expect(payloads).toHaveLength(1);
    expect(payloads[0].package.totalCount).toBe(2);
  });

  // 7
  it("07. normalizador extrai hotel, giataCode, fotos, estrelas, rating e facilities", () => {
    const avail = normalizeInfoteraAvailabilityPayloads(parseInfoteraTrpcJsonlStream(SYNTHETIC_JSONL));
    expect(avail.hotels).toHaveLength(1);
    const h = avail.hotels[0].hotel;
    expect(h.giataCode).toBe(998877);
    expect(h.externalCode).toBe("EXT-HOTEL-1001");
    expect(h.stars).toBe(5);
    expect(h.ratingScore).toBe(4.8);
    expect(h.facilities).toEqual(["Piscina", "Spa"]);
    expect(h.imageUrls).toHaveLength(1); // v=1 e v=2 deduplicadas
  });

  // 8
  it("08. normalizador extrai quarto, priceNet, comissão e política de cancelamento em centavos", () => {
    const avail = normalizeInfoteraAvailabilityPayloads(parseInfoteraTrpcJsonlStream(SYNTHETIC_JSONL));
    const room = avail.hotels[0].rooms[0];
    expect(room.boardName).toBe("All Inclusive");
    expect(room.priceCents).toBe(452050);
    expect(room.priceNetCents).toBe(398000);
    expect(room.commissionAmountCents).toBe(54050);
    expect(room.refundable).toBe(true);
    expect(room.penalties[0].amountCents).toBe(45000);
  });

  // 9
  it("09. normalizador extrai voos, ingressos e passeios", () => {
    const avail = normalizeInfoteraAvailabilityPayloads(parseInfoteraTrpcJsonlStream(SYNTHETIC_JSONL));
    expect(avail.flights).toHaveLength(1);
    expect(avail.flights[0].routes[0]).toMatchObject({
      airline: "Azul",
      origin: "GRU",
      destination: "MCZ",
      stopsCount: 0,
    });
    expect(avail.services.map((s) => s.serviceKind)).toEqual(["ticket", "tour"]);
  });

  // 10
  it("10. canonicalizador de URL bloqueia HTTP, data:, javascript: e blob:", () => {
    expect(canonicalizeExternalImageUrl("http://media.omnibees.com/a.jpg")).toBeNull();
    expect(canonicalizeExternalImageUrl("data:image/png;base64,abc")).toBeNull();
    expect(canonicalizeExternalImageUrl("javascript:alert(1)")).toBeNull();
    expect(canonicalizeExternalImageUrl("blob:https://waesy.com/1")).toBeNull();
    expect(canonicalizeExternalImageUrl("https://media.omnibees.com/a.jpg?v=9")?.canonicalKey).toBe(
      "media.omnibees.com/a.jpg",
    );
  });

  // 11
  it("11. dedup de imagens escolhe maior resolução (large) e deduplica query volátil", () => {
    const urls = deduplicateImageUrls(
      [
        {
          large: "https://media.omnibees.com/h/1/lg.jpg?v=1",
          medium: "https://media.omnibees.com/h/1/md.jpg",
        },
        {
          large: "https://media.omnibees.com/h/1/lg.jpg?utm_source=x",
        },
      ],
      ["https://media.omnibees.com/h/1/lg.jpg?cache=99"],
    );
    expect(urls).toEqual(["https://media.omnibees.com/h/1/lg.jpg?v=1"]);
  });

  // 12
  it("12. dedup de hotel casa primeiro por giataCode e mescla fotos/facilities", () => {
    const existing: ExistingGlobalHotelRecord[] = [
      {
        id: "gh-1",
        name: "Sol Dourado Maceió",
        normalized_name: "sol dourado maceio",
        city: "Maceió",
        giata_code: 998877,
        external_refs: { infotravel: "IT-55" },
        image_urls: ["https://media.infotravel.com.br/h/old.jpg"],
        facilities_raw: ["Wi-Fi"],
      },
    ];
    const res = deduplicateGlobalHotel(
      {
        provider: "infotera_orinter",
        externalCode: "EXT-1",
        giataCode: 998877,
        name: "Resort Sol Dourado",
        city: "Maceió",
        imageUrls: ["https://media.omnibees.com/h/new.jpg"],
        facilities: ["Piscina"],
      },
      existing,
    );
    expect(res.action).toBe("merge");
    expect(res.reason).toBe("giata_code");
    expect(res.matchedId).toBe("gh-1");
    expect(res.mergedImageUrls).toHaveLength(2);
    expect(res.mergedFacilities).toEqual(["Wi-Fi", "Piscina"]);
    expect(res.aliasToRecord).toBe("Resort Sol Dourado");
  });

  // 13
  it("13. dedup de hotel casa por alias e por proximidade geo + similaridade lexical", () => {
    expect(haversineDistanceMeters(-9.6498, -35.7089, -9.6499, -35.709)).toBeLessThan(30);
    expect(jaccardTokenSimilarity("Resort Sol Dourado", "Hotel Sol Dourado Maceio")).toBeGreaterThanOrEqual(0.65);

    const byAlias = deduplicateGlobalHotel(
      { provider: "p", externalCode: "2", name: "Sol Dourado Beach", city: "Maceió" },
      [
        {
          id: "gh-2",
          name: "Resort Sol Dourado",
          normalized_name: "resort sol dourado",
          city: "Maceió",
          aliases: ["Sol Dourado Beach"],
        },
      ],
    );
    expect(byAlias.reason).toBe("alias_city");

    const byGeo = deduplicateGlobalHotel(
      {
        provider: "p",
        externalCode: "3",
        name: "Hotel Sol Dourado Maceio",
        city: "Maceió",
        latitude: -9.6499,
        longitude: -35.709,
      },
      [
        {
          id: "gh-3",
          name: "Resort Sol Dourado",
          normalized_name: "resort sol dourado",
          city: "Maceió",
          latitude: -9.6498,
          longitude: -35.7089,
        },
      ],
    );
    expect(byGeo.reason).toBe("geo_and_name_similarity");
  });

  // 14
  it("14. dedup de serviços e plano de mineração garantem binaryDownloads = 0", () => {
    const existingServices: ExistingGlobalServiceRecord[] = [
      {
        id: "svc-1",
        service_kind: "ticket",
        name: "Parque Aquático Maceió",
        normalized_name: "parque aquatico maceio",
        city: "Maceió",
        external_refs: { legacy: "L-1" },
        image_urls: ["https://media.infotravel.com.br/tickets/tk-1.jpg"],
      },
    ];
    const svcMerge = deduplicateGlobalService(
      {
        provider: "infotera_orinter",
        externalCode: "tk-1",
        serviceKind: "ticket",
        name: "Parque Aquático Maceió",
        city: "Maceió",
        imageUrls: ["https://media.infotravel.com.br/tickets/tk-1.jpg"],
      },
      existingServices,
    );
    expect(svcMerge.action).toBe("merge");
    expect(svcMerge.mergedImageUrls).toHaveLength(1);

    const plan = planCatalogMiningBatch({
      availability: normalizeInfoteraAvailabilityPayloads(parseInfoteraTrpcJsonlStream(SYNTHETIC_JSONL)),
      existingHotels: [],
      existingServices,
    });
    expect(plan.summary).toMatchObject({
      itemsScanned: 3,
      itemsCreated: 2,
      itemsMerged: 1,
      binaryDownloads: 0,
    });
  });

  // 15
  it("15. concierge pergunta slot faltante quando pedido está incompleto (não dispara busca cega)", () => {
    const turn = evaluateConciergeTurn({
      message: "Quero viajar para Maceió",
      today: new Date("2026-12-21T12:00:00Z"),
      referenceYear: 2026,
    });
    expect(turn.nextAction).toBe("ask_clarification");
    expect(turn.missingSlots).toContain("originCity");
    expect(turn.missingSlots).toContain("departureDate");
    expect(turn.missingSlots).toContain("adultsCount");
  });

  // 16
  it("16. concierge acumula slots em múltiplos turnos até ficar pronto para busca", () => {
    const t1 = evaluateConciergeTurn({
      message: "Quero pacote para Maceió saindo de Chapecó",
      today: new Date("2026-12-21T12:00:00Z"),
      referenceYear: 2026,
    });
    const t2 = evaluateConciergeTurn({
      message: "De 20/02/2027 a 25/02/2027 para 2 adultos",
      previousSlots: t1.slots,
      today: new Date("2026-12-21T12:00:00Z"),
      referenceYear: 2026,
    });
    expect(t2.missingSlots).toEqual([]);
    expect(["ready_to_search", "confirm_before_search"]).toContain(t2.nextAction);
    expect(t2.slots.destinationCity).toMatch(/Macei/i);
    expect(t2.slots.departureDate).toBe("2027-02-20");
    expect(t2.slots.returnDate).toBe("2027-02-25");
    expect(t2.slots.adultsCount).toBe(2);
  });

  // 17
  it("17. modo só hotel não exige cidade de origem", () => {
    const turn = evaluateConciergeTurn({
      message: "Quero só hotel em Gramado de 10/07/2027 a 15/07/2027 para 2 adultos",
      today: new Date("2026-12-21T12:00:00Z"),
      referenceYear: 2027,
    });
    expect(turn.slots.serviceMode).toBe("hotel_only");
    expect(turn.missingSlots).not.toContain("originCity");
  });

  // 18
  it("18. modo só passagem não exige data de volta obrigatória", () => {
    const turn = evaluateConciergeTurn({
      message: "Só passagem de Chapecó para Florianópolis dia 12/05/2027 para 1 adulto",
      today: new Date("2026-12-21T12:00:00Z"),
      referenceYear: 2027,
    });
    expect(turn.slots.serviceMode).toBe("flight_only");
    expect(turn.missingSlots).not.toContain("returnDate");
  });

  // 19
  it("19. pedido de passeio/transfer opcional atualiza flags sem perder destino", () => {
    const t1 = evaluateConciergeTurn({
      message: "Pacote Maceió saindo de Chapecó 20/02/2027 a 25/02/2027 para 2 adultos",
      today: new Date("2026-12-21T12:00:00Z"),
      referenceYear: 2027,
    });
    const t2 = evaluateConciergeTurn({
      message: "Adicionar traslado e passeio",
      previousSlots: t1.slots,
      today: new Date("2026-12-21T12:00:00Z"),
      referenceYear: 2027,
    });
    expect(t2.intent).toBe("modify_package");
    expect(t2.slots.includeTransfers).toBe(true);
    expect(t2.slots.includeOptionalTours).toBe(true);
    expect(t2.slots.destinationCity).toMatch(/Macei/i);
  });

  // 20
  it("20. 2 turnos seguidos sem entendimento acionam transbordo humano automático", () => {
    const t1 = evaluateConciergeTurn({ message: "blabla xyz ???" });
    expect(t1.nextAction).toBe("ask_clarification");
    expect(t1.slots.failedUnderstandingTurns).toBe(1);
    const t2 = evaluateConciergeTurn({ message: "asdfg !!!", previousSlots: t1.slots });
    expect(t2.nextAction).toBe("handoff_to_human");
  });

  // 21
  it("21. palavra-chave de suporte humano transfere imediatamente", () => {
    const turn = evaluateConciergeTurn({ message: "Quero falar com um atendente humano" });
    expect(turn.intent).toBe("human_support");
    expect(turn.nextAction).toBe("handoff_to_human");
  });

  // 22
  it("22. intenção de reserva é Waesy-only: nunca reserva nem cria cotação no InfoTravel", () => {
    expect(DEFAULT_TRAVEL_CHANNEL_POLICY.allowExternalBooking).toBe(false);
    expect(DEFAULT_TRAVEL_CHANNEL_POLICY.allowExternalQuoteCreation).toBe(false);
    const turn = evaluateConciergeTurn({ message: "Quero reservar esse pacote agora" });
    expect(turn.intent).toBe("reserve");
    expect(turn.nextAction).toBe("collect_passenger_data_for_waesy");
    expect(turn.reservationPolicy).toMatchObject({
      externalBookingAllowed: false,
      createInfotravelQuoteAllowed: false,
      targetSystem: "waesy_crm_proposal",
    });
  });

  // 23
  it("23. carrossel estilo Passabot usa apenas URL HTTPS e link exclusivo Waesy", () => {
    const cards = buildWhatsAppQuoteCarousel({
      waesyProposalBaseUrl: "https://waesy.com.br/",
      proposalToken: "prop_synth_123",
      options: [
        {
          title: "Resort Sol Dourado",
          subtitle: "Maceió · 5 noites",
          boardName: "All Inclusive",
          totalCents: 452050,
          imageUrl: "https://media.omnibees.com/hotel/1001/large.jpg",
        },
        {
          title: "Hotel Sem Foto Segura",
          totalCents: 199000,
          imageUrl: "http://inseguro.example.com/foto.jpg",
        },
      ],
    });
    expect(cards).toHaveLength(2);
    expect(cards[0].imageUrl).toBe("https://media.omnibees.com/hotel/1001/large.jpg");
    expect(cards[0].buttonUrl).toBe("https://waesy.com.br/proposta/prop_synth_123");
    expect(cards[0].subtitle).toContain("All Inclusive");
    expect(cards[1].imageUrl).toBeNull();
  });
});
