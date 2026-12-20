import { describe, expect, it, vi, beforeEach } from "vitest";
import { ensureStaffProposalAcceptanceForAction } from "../travel-proposal-staff-acceptance.server";
import {
  getProposalApprovalProvenance,
  getProposalStatusMeta,
  isProposalPendingClientReview,
} from "@/components/tourism/proposals/proposal-ui-helpers";

const STORE_ID = "11111111-1111-4111-8111-111111111111";
const PROPOSAL_CLIENT_ID = "22222222-2222-4222-8222-222222222222";
const PROPOSAL_STAFF_ID = "33333333-3333-4333-8333-333333333333";
const PROPOSAL_LEGACY_ID = "44444444-4444-4444-8444-444444444444";
const STAFF_PROFILE_ID = "55555555-5555-4555-8555-555555555555";
const TRIP_ID = "66666666-6666-4666-8666-666666666666";

const mockState = vi.hoisted(() => ({
  identity: { id: "55555555-5555-4555-8555-555555555555", store_id: "11111111-1111-4111-8111-111111111111", role: "owner" },
  db: null as any,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      validator(schema: any) {
        chain._schema = schema;
        return chain;
      },
      handler(fn: any) {
        const callable: any = async (arg: any) => {
          const parsed = chain._schema ? chain._schema.parse(arg?.data) : arg?.data;
          return fn({ data: parsed });
        };
        return callable;
      },
    };
    return chain;
  },
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => mockState.db,
}));

vi.mock("@/lib/server-access", () => ({
  requireStaff: async () => mockState.identity,
  getServerIdentity: async () => mockState.identity,
  requireStoreVerticalAccess: async () => undefined,
}));

import {
  hydrateTravelProposalsAcceptanceMetadata,
  revokeTravelProposalApproval,
  type TravelProposalDTO,
} from "../travel-proposal.functions";

function makeBaseProposal(overrides: Partial<TravelProposalDTO> = {}): TravelProposalDTO {
  return {
    id: PROPOSAL_STAFF_ID,
    public_token: "prop_test_123",
    title: "Viagem em Família All Inclusive",
    client_name: "Juliana Cassol",
    destination_city: "Maragogi",
    adults_count: 2,
    children_count: 1,
    canvas_format: "a4-portrait",
    template_theme: "editorial",
    flights: [],
    hotels: [],
    itinerary: [],
    transfers: [],
    tours: [],
    includes: [],
    excludes: [],
    pricing: { total_price_cents: 1918832 },
    status: "approved",
    acceptance_status: "accepted",
    views_count: 0,
    converted_trip_id: null,
    created_at: "2026-12-10T10:00:00.000Z",
    updated_at: "2026-12-13T10:00:00.000Z",
    ...overrides,
  };
}

describe("travel-proposal approval provenance — E2E truth & anti-false-positive", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ensureStaffProposalAcceptanceForAction registra nome real do colaborador e nunca atribui aceite interno ao cliente", async () => {
    const insertedAcceptances: any[] = [];

    const mockDb = {
      from(table: string) {
        const chain: any = {
          select: () => chain,
          update: () => chain,
          insert: (payload: any) => {
            if (table === "travel_proposal_acceptances") {
              insertedAcceptances.push(payload);
            }
            return chain;
          },
          eq: () => chain,
          in: () => chain,
          order: () => chain,
          limit: () => chain,
          maybeSingle: async () => {
            if (table === "profiles") {
              return { data: { full_name: "Eduardo Antônio Ramos" }, error: null };
            }
            if (table === "leads_crm") {
              return { data: { pax_list: [] }, error: null };
            }
            return { data: null, error: null };
          },
          single: async () => {
            if (table === "travel_proposals") {
              return {
                data: {
                  id: PROPOSAL_STAFF_ID,
                  budget_id: null,
                  lead_id: null,
                  snapshot_hash: "snap-abc-123",
                  options: [],
                  client_name: "Juliana Cassol",
                  client_email: "juliana@example.com",
                  client_whatsapp: "554999242233",
                  adults_count: 2,
                  children_count: 1,
                  pricing: { total_price_cents: 1918832 },
                },
                error: null,
              };
            }
            if (table === "travel_proposal_acceptances") {
              return { data: { id: "acc-staff-1" }, error: null };
            }
            return { data: null, error: null };
          },
          then: (resolve: any) => {
            if (table === "travel_proposal_acceptances") {
              return resolve({ data: [], error: null });
            }
            return resolve({ data: null, error: null });
          },
        };
        return chain;
      },
    };

    const res = await ensureStaffProposalAcceptanceForAction({
      supabase: mockDb,
      storeId: STORE_ID,
      proposalId: PROPOSAL_STAFF_ID,
      actorProfileId: STAFF_PROFILE_ID,
      proposalRow: {
        id: PROPOSAL_STAFF_ID,
        status: "sent",
        acceptance_status: "pending",
        client_name: "Juliana Cassol",
        client_email: "juliana@example.com",
        options: [],
      },
      reason: "staff_direct_trip_conversion",
    });

    expect(res.acceptanceId).toBe("acc-staff-1");
    expect(insertedAcceptances).toHaveLength(1);
    expect(insertedAcceptances[0].accepted_by_name).toBe("Eduardo Antônio Ramos");
    expect(insertedAcceptances[0].accepted_by_name).not.toBe("Juliana Cassol");
    expect(insertedAcceptances[0].evidence.source).toBe("staff_admin_direct");
    expect(insertedAcceptances[0].evidence.actor_name).toBe("Eduardo Antônio Ramos");
    expect(insertedAcceptances[0].evidence.client_name).toBe("Juliana Cassol");
    expect(insertedAcceptances[0].passenger_manifest[0].name).toBe("Juliana Cassol");
  });

  it("hydrateTravelProposalsAcceptanceMetadata diferencia public_link, staff_admin_direct e legacy_unknown e reconcilia converted_trip_id", async () => {

    const proposals = [
      makeBaseProposal({ id: PROPOSAL_CLIENT_ID, views_count: 4 }),
      makeBaseProposal({ id: PROPOSAL_STAFF_ID, views_count: 0 }),
      makeBaseProposal({ id: PROPOSAL_LEGACY_ID, views_count: 0 }),
    ];

    const mockDb = {
      from(table: string) {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          in: () => chain,
          order: () => chain,
          then: (resolve: any) => {
            if (table === "travel_proposal_acceptances") {
              return resolve({
                data: [
                  {
                    id: "acc-client",
                    proposal_id: PROPOSAL_CLIENT_ID,
                    status: "accepted",
                    accepted_by_name: "Juliana Cassol",
                    accepted_by_email: "juliana@example.com",
                    accepted_at: "2026-12-13T14:20:00.000Z",
                    payment_preference: "pix",
                    payment_installments: null,
                    acceptance_fingerprint: "fp-client-1234567890",
                    passenger_manifest: [{ name: "Juliana Cassol" }],
                    evidence: { source: "public_link", version: 1 },
                  },
                  {
                    id: "acc-staff",
                    proposal_id: PROPOSAL_STAFF_ID,
                    status: "accepted",
                    accepted_by_name: "Juliana Cassol", // registro histórico antigo antes do fix
                    accepted_at: "2026-12-13T15:00:00.000Z",
                    acceptance_fingerprint: "fp-staff-1234567890",
                    passenger_manifest: [{ name: "Juliana Cassol" }],
                    evidence: {
                      source: "staff_admin_direct",
                      actor_profile_id: STAFF_PROFILE_ID,
                      reason: "staff_direct_trip_conversion",
                    },
                  },
                ],
                error: null,
              });
            }
            if (table === "tourism_trips") {
              return resolve({
                data: [{ id: TRIP_ID, proposal_id: PROPOSAL_STAFF_ID }],
                error: null,
              });
            }
            if (table === "profiles") {
              return resolve({
                data: [{ id: STAFF_PROFILE_ID, full_name: "Eduardo Antônio Ramos" }],
                error: null,
              });
            }
            return resolve({ data: [], error: null });
          },
        };
        return chain;
      },
    };

    await hydrateTravelProposalsAcceptanceMetadata(mockDb, STORE_ID, proposals);

    // 1. Aceite real do cliente aguardando conversão
    expect(proposals[0].acceptance_source).toBe("public_link");
    expect(proposals[0].acceptance_summary?.is_client_verified).toBe(true);
    expect(proposals[0].acceptance_summary?.actor_name).toBe("Juliana Cassol");
    expect(getProposalStatusMeta(proposals[0]).label).toBe("Aceita pelo Cliente");
    expect(isProposalPendingClientReview(proposals[0])).toBe(true);

    // 2. Autorização interna da agência (mesmo com registro histórico) + viagem reconciliada
    expect(proposals[1].acceptance_source).toBe("staff_admin_direct");
    expect(proposals[1].acceptance_summary?.is_client_verified).toBe(false);
    expect(proposals[1].acceptance_summary?.actor_name).toBe("Eduardo Antônio Ramos");
    expect(proposals[1].converted_trip_id).toBe(TRIP_ID);
    expect(getProposalStatusMeta(proposals[1]).label).toBe("Autorizada pela Agência");
    expect(getProposalApprovalProvenance(proposals[1]).reasonLabel).toBe("Conversão direta em viagem");
    expect(isProposalPendingClientReview(proposals[1])).toBe(false);

    // 3. Aprovação legada sem registro em travel_proposal_acceptances
    expect(proposals[2].acceptance_source).toBe("legacy_unknown");
    expect(proposals[2].acceptance_summary?.is_client_verified).toBe(false);
    expect(getProposalStatusMeta(proposals[2]).label).toBe("Aprovada (Legado)");
    expect(isProposalPendingClientReview(proposals[2])).toBe(false);
  });

  it("isProposalPendingClientReview retorna false quando proposta aceita pelo cliente já foi convertida em viagem", () => {
    const convertedClientProposal = makeBaseProposal({
      id: PROPOSAL_CLIENT_ID,
      acceptance_source: "public_link",
      converted_trip_id: TRIP_ID,
    });
    expect(isProposalPendingClientReview(convertedClientProposal)).toBe(false);
  });

  it("revokeTravelProposalApproval revoga aceite sem viagem/contrato e bloqueia quando há viagem vinculada", async () => {

    const updatedAcceptances: any[] = [];
    const updatedProposals: any[] = [];

    mockState.db = {
      from(table: string) {
        let currentUpdate: any = null;
        const chain: any = {
          select: () => chain,
          update: (patch: any) => {
            currentUpdate = patch;
            if (table === "travel_proposal_acceptances") updatedAcceptances.push(patch);
            if (table === "travel_proposals") updatedProposals.push(patch);
            return chain;
          },
          eq: () => chain,
          in: () => chain,
          limit: () => chain,
          maybeSingle: async () => {
            if (table === "travel_proposals") {
              return {
                data: {
                  id: PROPOSAL_STAFF_ID,
                  store_id: STORE_ID,
                  status: "approved",
                  acceptance_status: "accepted",
                  converted_trip_id: null,
                },
                error: null,
              };
            }
            return { data: null, error: null };
          },
          then: (resolve: any) => {
            if (table === "travel_proposal_acceptances" && !currentUpdate) {
              return resolve({
                data: [{ id: "acc-1", evidence: { source: "staff_admin_direct" } }],
                error: null,
              });
            }
            return resolve({ data: null, error: null });
          },
        };
        return chain;
      },
    };

    const okRes = await (revokeTravelProposalApproval as any)({
      data: { proposalId: PROPOSAL_STAFF_ID, reason: "test_reopen" },
    });
    expect(okRes).toEqual({ success: true, status: "sent" });
    expect(updatedAcceptances[0].status).toBe("revoked");
    expect(updatedAcceptances[0].evidence.revoke_reason).toBe("test_reopen");
    expect(updatedProposals[0].status).toBe("sent");
    expect(updatedProposals[0].acceptance_status).toBe("pending");

    // Agora testa bloqueio quando já existe viagem convertida
    mockState.db = {
      from(table: string) {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          in: () => chain,
          limit: () => chain,
          maybeSingle: async () => {
            if (table === "travel_proposals") {
              return {
                data: {
                  id: PROPOSAL_STAFF_ID,
                  store_id: STORE_ID,
                  status: "approved",
                  acceptance_status: "accepted",
                  converted_trip_id: TRIP_ID,
                },
                error: null,
              };
            }
            return { data: null, error: null };
          },
        };
        return chain;
      },
    };

    await expect(
      (revokeTravelProposalApproval as any)({ data: { proposalId: PROPOSAL_STAFF_ID } }),
    ).rejects.toThrow(/já foi convertida em viagem/i);
  });
});
