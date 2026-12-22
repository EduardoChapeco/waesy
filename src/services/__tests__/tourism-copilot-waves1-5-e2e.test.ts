import { describe, expect, it } from "vitest";
import {
  computeTripOperationalPendings,
  resolveTravelDocumentConflicts,
} from "@/lib/travel-document-conflicts";
import {
  computeCanonicalPayloadSha256,
  evaluateContractBeforeIssuancePolicy,
  resolveEffectiveUnitPolicy,
  validateBoundActionApproval,
  type TravelUnitPolicyRecord,
} from "@/lib/tourism/unit-policy-and-approvals";
import {
  buildSanitizedTravelShareArt,
  buildTrelloBoardingProjection,
} from "@/lib/tourism/traveler-pack-and-kanban";
import {
  buildInvalidatedCheckinMonitors,
  evaluateCheckinWindowPolicy,
} from "@/lib/tourism/checkin-window-policy";
import { getAllMcpTools } from "@/registries/mcp-tool-registry";
import { MCP_REGISTRY_DB_HANDLERS } from "@/services/mcp-tools-db.server";

const TENANT_A_CHAPECO = "11111111-1111-4111-8111-111111111111";
const TENANT_B_OTHER = "22222222-2222-4222-8222-222222222222";
const TRIP_A_ID = "33333333-3333-4333-8333-333333333333";
const ACTOR_A_ID = "44444444-4444-4444-8444-444444444444";

describe("Ondas 1–5 (SPEC-001) — Turismo Piloto Chapecó & Copilot Agêntico", () => {
  it("Onda 2: isola políticas versionadas por unidade (SMO XAP/5 noites não vaza para Chapecó)", () => {
    const policies: TravelUnitPolicyRecord[] = [
      {
        id: "pol-smo-v1",
        store_id: TENANT_A_CHAPECO,
        unit_id: "smo",
        unit_label: "São Miguel do Oeste",
        effective_from: "2026-01-01T00:00:00Z",
        require_signed_contract_before_issuance: true,
        allow_tight_deadline_exception: false,
        default_origin_iata: "XAP",
        default_nights: 5,
      },
      {
        id: "pol-chapeco-v1",
        store_id: TENANT_A_CHAPECO,
        unit_id: "chapeco",
        unit_label: "Chapecó",
        effective_from: "2026-06-01T00:00:00Z",
        require_signed_contract_before_issuance: true,
        allow_tight_deadline_exception: true,
        default_origin_iata: null,
        default_nights: null,
      },
    ];

    const chapeco = resolveEffectiveUnitPolicy(policies, TENANT_A_CHAPECO, "chapeco", "2026-12-12T12:00:00Z");
    expect(chapeco.policyVersionId).toBe("pol-chapeco-v1");
    expect(chapeco.defaultOriginIata).toBeNull();
    expect(chapeco.defaultNights).toBeNull();
    expect(chapeco.requireSignedContractBeforeIssuance).toBe(true);

    const otherTenant = resolveEffectiveUnitPolicy(policies, TENANT_B_OTHER, "smo", "2026-12-12T12:00:00Z");
    expect(otherTenant.policyVersionId).toBeNull();
    expect(otherTenant.defaultOriginIata).toBeNull();
  });

  it("Onda 3: reconcilia conflitos (R$ 8.900 vs R$ 9.150) e bloqueia emissão sem contrato assinado (zero auto-emissão)", () => {
    const conflicts = resolveTravelDocumentConflicts([
      {
        id: "ing-quote-1",
        kind: "operator_quote",
        createdAt: "2026-12-10T10:00:00Z",
        extraction: { reservation: { total: 890000, hotel: "Resort A" } },
      },
      {
        id: "ing-res-1",
        kind: "reservation_confirmation",
        createdAt: "2026-12-11T10:00:00Z",
        extraction: { reservation: { total: 915000, hotel: "Resort A" } },
      },
    ]);

    expect(conflicts.length).toBeGreaterThan(0);

    const pendings = computeTripOperationalPendings({
      contractStatus: "draft",
      requireSignedContractBeforeIssuance: true,
      openConflictsCount: conflicts.length,
      hasConfirmedPaymentReceipt: false,
      hasIssuedVoucherOrTicket: false,
      departureDateIso: "2026-12-14T10:00:00Z",
      nowIso: "2026-12-12T10:00:00Z",
    });

    const codes = pendings.pendings.map((p) => p.code);
    expect(codes).toContain("missing_signed_contract");
    expect(codes).toContain("open_document_conflicts");
    expect(codes).toContain("missing_payment_confirmation");
    expect(codes).toContain("missing_voucher_or_ticket");
    expect(codes).toContain("boarding_window_attention");
    expect(pendings.readyForIssuance).toBe(false);

    const issuance = evaluateContractBeforeIssuancePolicy({
      contractStatus: "sent",
      openDocumentConflictsCount: 0,
      hoursUntilTicketingDeadline: 3,
      unitPolicy: {
        requireSignedContractBeforeIssuance: true,
        allowTightDeadlineException: true,
      },
    });
    expect(issuance.canIssue).toBe(false);
    expect(issuance.autoIssueAllowed).toBe(false);
    expect(issuance.requiresManualManagerOverride).toBe(true);
  });

  it("Onda 3 (Copilot MCP READ + Isolamento Tenant A × B): consulta ficha reconciliada no Tenant A e recusa Tenant B", async () => {
    const tool = getAllMcpTools().find((t) => t.name === "tourism_get_trip_reconciliation_brief");
    expect(tool).toBeDefined();
    expect(tool?.requiredScope).toBe("store:tourism:read");
    expect(tool?.idempotent).toBe(true);

    const makeMockDb = (allowedStoreId: string) => ({
      from: (table: string) => {
        const filters: Record<string, unknown> = {};
        const builder: any = {
          select: () => builder,
          eq: (col: string, val: unknown) => {
            filters[col] = val;
            return builder;
          },
          order: () => builder,
          limit: () => builder,
          maybeSingle: async () => {
            if (table === "tourism_trips" && filters.store_id === allowedStoreId && filters.id === TRIP_A_ID) {
              return {
                data: {
                  id: TRIP_A_ID,
                  title: "Maragogi — Família Sintética",
                  destination_city: "Maragogi - AL",
                  travel_start_date: "2026-12-20",
                  travel_end_date: "2026-12-25",
                  status: "confirmed",
                },
                error: null,
              };
            }
            return { data: null, error: null };
          },
          then: (resolve: (v: any) => void) => {
            if (filters.store_id !== allowedStoreId) return resolve({ data: [], error: null });
            if (table === "travel_document_ingestions") {
              return resolve({
                data: [
                  {
                    id: "ing-1",
                    source_kind: "reservation_confirmation",
                    operator_code: "orinter",
                    stable_external_id: "OR-99881",
                    extraction_status: "needs_review",
                    created_at: "2026-12-12T10:00:00Z",
                  },
                ],
                error: null,
              });
            }
            if (table === "travel_document_conflicts") {
              return resolve({ data: [{ id: "cf-1", field_path: "reservation.total", status: "open", severity: "high" }], error: null });
            }
            if (table === "travel_contracts") {
              return resolve({ data: [{ id: "ct-1", status: "draft", signed_at: null, updated_at: "2026-12-12T10:00:00Z" }], error: null });
            }
            return resolve({ data: [], error: null });
          },
        };
        return builder;
      },
    });

    const resultA = await MCP_REGISTRY_DB_HANDLERS.tourism_get_trip_reconciliation_brief(
      { supabase: makeMockDb(TENANT_A_CHAPECO) } as any,
      { storeId: TENANT_A_CHAPECO, tripId: TRIP_A_ID, unitId: "chapeco" },
    );

    expect(resultA.mode).toBe("read_only_no_external_effects");
    expect(resultA.readyForIssuance).toBe(false);
    expect(resultA.openConflictsCount).toBe(1);
    expect(resultA.sources[0].stableExternalId).toBe("OR-99881");

    await expect(
      MCP_REGISTRY_DB_HANDLERS.tourism_get_trip_reconciliation_brief(
        { supabase: makeMockDb(TENANT_A_CHAPECO) } as any,
        { storeId: TENANT_B_OTHER, tripId: TRIP_A_ID },
      ),
    ).rejects.toThrow(/não encontrada/i);
  });

  it("Onda 4: valida aprovação durável por hash/expiração, sanitiza arte sem PII/QR/localizador e projeta Trello sem duplicar", async () => {
    const payload = { tripId: TRIP_A_ID, action: "publish_pack" };
    const hash = await computeCanonicalPayloadSha256(payload);
    const approval = {
      id: "appr-1",
      store_id: TENANT_A_CHAPECO,
      execution_id: "exec-1",
      actor_id: ACTOR_A_ID,
      tool_name: "tourism_publish_traveler_pack",
      action_tier: "WRITE" as const,
      target_ref: TRIP_A_ID,
      payload_sha256: hash,
      status: "approved" as const,
      expires_at: "2026-12-12T15:00:00Z",
    };

    const ok = await validateBoundActionApproval(approval, {
      storeId: TENANT_A_CHAPECO,
      actorId: ACTOR_A_ID,
      toolName: "tourism_publish_traveler_pack",
      targetRef: TRIP_A_ID,
      payload,
      nowIso: "2026-12-12T12:00:00Z",
    });
    expect(ok.valid).toBe(true);

    const mutated = await validateBoundActionApproval(approval, {
      storeId: TENANT_A_CHAPECO,
      actorId: ACTOR_A_ID,
      toolName: "tourism_publish_traveler_pack",
      targetRef: TRIP_A_ID,
      payload: { tripId: TRIP_A_ID, action: "issue_ticket" },
      nowIso: "2026-12-12T12:00:00Z",
    });
    expect(mutated.valid).toBe(false);
    expect(mutated.reason).toBe("payload_mutated_requires_reapproval");

    const art = buildSanitizedTravelShareArt({
      destination: "Maragogi — Localizador: ZX99KQ",
      dateRangeLabel: "20 a 25 Dez",
      hotelDisplayName: "Jatiúca Resort",
      rawHighlights: [
        "Passageiro CPF 123.456.789-00 contato joao@example.com (49) 99999-8888",
        "QR code data:image/png;base64,AAAA embarque confirmado",
      ],
      knownLocators: ["ZX99KQ"],
    });
    expect(art.destination).not.toContain("ZX99KQ");
    expect(art.highlights.join(" ")).not.toMatch(/123\.456\.789-00|joao@example\.com|99999-8888|data:image/i);
    expect(art.strippedSensitiveItemsCount).toBeGreaterThanOrEqual(4);

    const proj1 = buildTrelloBoardingProjection({
      storeId: TENANT_A_CHAPECO,
      tripId: TRIP_A_ID,
      travelerDisplayName: "Família Sintética",
      destination: "Maragogi",
      departureDateIso: "2026-12-20",
      operationalStage: "pre_boarding",
      pendingsCount: 2,
      existingCardsByProjectionKey: {},
    });
    expect(proj1.action).toBe("create_card");

    const proj2 = buildTrelloBoardingProjection({
      storeId: TENANT_A_CHAPECO,
      tripId: TRIP_A_ID,
      travelerDisplayName: "Família Sintética",
      destination: "Maragogi",
      departureDateIso: "2026-12-20",
      operationalStage: "pre_boarding",
      pendingsCount: 2,
      existingCardsByProjectionKey: {
        [proj1.externalProjectionKey]: { cardId: "trello-card-01", payloadFingerprint: proj1.payloadFingerprint },
      },
    });
    expect(proj2.action).toBe("noop");
    expect(proj2.existingCardId).toBe("trello-card-01");
  });

  it("Onda 5: aplica janela de check-in por cia (LATAM auto vs Azul/GOL), bloqueia ações pagas e invalida monitores em reacomodação", () => {
    const latam = evaluateCheckinWindowPolicy({
      airlineCode: "LA",
      isInternational: false,
      departureAtUtc: "2026-12-13T12:00:00Z",
      nowUtc: "2026-12-12T12:00:00Z",
      passengerDataConfirmedForLatamAuto: true,
    });
    expect(latam.mustCheckExistingStatusFirst).toBe(true);
    expect(latam.latamAutoCheckinEligible).toBe(true);
    expect(latam.recommendedStatus).toBe("eligible_latam_auto");

    const blockedPaid = evaluateCheckinWindowPolicy({
      airlineCode: "AD",
      isInternational: false,
      departureAtUtc: "2026-12-13T12:00:00Z",
      nowUtc: "2026-12-12T12:00:00Z",
      requestedAction: "paid_seat_selection",
    });
    expect(blockedPaid.windowOpenHoursBeforeDeparture).toBe(72);
    expect(blockedPaid.notes).toMatch(/bloqueada por política/i);

    const invalidated = buildInvalidatedCheckinMonitors(
      [
        { id: "m1", trip_id: TRIP_A_ID, segment_key: "XAP-GRU", status: "eligible_latam_auto" },
        { id: "m2", trip_id: TRIP_A_ID, segment_key: "GRU-MCZ", status: "requested_manual" },
      ],
      "Reacomodação aberta (schedule_change)",
      "2026-12-12T14:00:00Z",
    );
    expect(invalidated.every((m) => m.status === "invalidated_by_reaccommodation")).toBe(true);
  });

  it("Ondas 4–5 (MCP Tools & BFF Exports): registra e executa as 3 novas ferramentas tipadas do Copilot sem efeitos externos", async () => {
    const names = getAllMcpTools().map((t) => t.name);
    expect(names).toContain("tourism_prepare_traveler_pack_art");
    expect(names).toContain("tourism_project_trello_boarding_card");
    expect(names).toContain("tourism_evaluate_flight_checkin");

    const checkinRes = await MCP_REGISTRY_DB_HANDLERS.tourism_evaluate_flight_checkin(
      {} as any,
      {
        storeId: TENANT_A_CHAPECO,
        airlineCode: "LA",
        departureAtUtc: "2026-12-13T12:00:00Z",
        isInternational: false,
        alreadyCheckedInByAirline: false,
        passengerDataConfirmedForLatamAuto: true,
      },
    );
    expect(checkinRes.mode).toBe("read_only_policy_evaluation");
    expect(checkinRes.evaluation.latamAutoCheckinEligible).toBe(true);

    const makeTripDb = () => ({
      from: (table: string) => {
        const builder: any = {
          select: () => builder,
          eq: () => builder,
          maybeSingle: async () =>
            table === "tourism_trips"
              ? {
                  data: {
                    id: TRIP_A_ID,
                    title: "Maragogi Família",
                    destination_city: "Maragogi — Localizador: QWER12",
                    travel_start_date: "2026-12-20",
                    travel_end_date: "2026-12-25",
                    status: "confirmed",
                    notes: "CPF 123.456.789-00",
                  },
                  error: null,
                }
              : { data: null, error: null },
          then: (resolve: (v: any) => void) =>
            resolve({
              data: table === "trip_confirmation_items" ? [{ locator_code: "QWER12", provider_name: "Orinter" }] : [],
              error: null,
            }),
        };
        return builder;
      },
    });

    const artRes = await MCP_REGISTRY_DB_HANDLERS.tourism_prepare_traveler_pack_art(
      { supabase: makeTripDb() } as any,
      { storeId: TENANT_A_CHAPECO, tripId: TRIP_A_ID },
    );
    expect(artRes.mode).toBe("draft_sanitized_no_external_effects");
    expect(artRes.art.destination).not.toContain("QWER12");
    expect(artRes.art.highlights.join(" ")).not.toContain("123.456.789-00");

    const trelloRes = await MCP_REGISTRY_DB_HANDLERS.tourism_project_trello_boarding_card(
      { supabase: makeTripDb() } as any,
      { storeId: TENANT_A_CHAPECO, tripId: TRIP_A_ID },
    );
    expect(trelloRes.mode).toBe("dry_run_projection_no_external_write");
    expect(trelloRes.projection.externalProjectionKey).toBe(`waesy:trip:${TENANT_A_CHAPECO}:${TRIP_A_ID}`);
    expect(trelloRes.projection.action).toBe("create_card");
  });
});
