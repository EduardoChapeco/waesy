import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const mocks = vi.hoisted(() => ({
  getServerClient: vi.fn(),
  getServerIdentity: vi.fn(),
  requireStaff: vi.fn(),
  assertStoreAccess: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const state: { schema?: any } = {};
    const builder: any = {
      validator: (schema: any) => {
        state.schema = schema;
        return builder;
      },
      handler: (handler: (args: any) => any) => {
        const invoke = (args: any) => {
          const parsed = state.schema ? state.schema.parse(args?.data) : args?.data;
          return handler({ data: parsed });
        };
        (invoke as any).schema = state.schema;
        return invoke;
      },
    };
    return builder;
  },
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: vi.fn(() => new Request("https://turis.waesy.com.br")),
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: mocks.getServerClient,
  getAnonServerClient: mocks.getServerClient,
}));

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: mocks.getServerIdentity,
  requireStaff: mocks.requireStaff,
  assertStoreAccess: mocks.assertStoreAccess,
}));

import {
  ensureStaffProposalAcceptanceForAction,
  normalizeAndValidateCpfCnpj,
} from "../travel-proposal-staff-acceptance.server";
import { issueCustomizedContractFromProposal } from "../contract-compiler.functions";
import { createContractFromProposal } from "../travel-contract.functions";

const STORE_ID = "11111111-1111-4111-8111-111111111111";
const STAFF_ID = "22222222-2222-4222-8222-222222222222";
const PROPOSAL_ID = "65372ae3-1907-4f74-ae7f-485d08fdaaab";
const CONTRACT_ID = "33333333-3333-4333-8333-333333333333";
const VERSION_ID = "44444444-4444-4444-8444-444444444444";
const LEAD_ID = "55555555-5555-4555-8555-555555555555";
const SNAPSHOT_V1 = "a".repeat(64);
const SNAPSHOT_V2 = "b".repeat(64);

function createAcceptanceMockDb(initial: {
  proposal: Record<string, any>;
  acceptances?: Array<Record<string, any>>;
  leadPaxList?: Array<Record<string, any>>;
  failInsertError?: { message: string; code?: string } | null;
}) {
  const proposalState = { ...initial.proposal };
  const acceptances = (initial.acceptances || []).map((a) => ({ ...a }));
  const operations: Array<{ table: string; op: string; payload?: any; opts?: any }> = [];

  const from = vi.fn((table: string) => {
    const filters: Array<[string, string, any]> = [];
    let pendingOp: "select" | "update" | "insert" | "upsert" = "select";
    let pendingPayload: any = null;

    const matchRows = (rows: any[]) =>
      rows.filter((row) =>
        filters.every(([kind, col, val]) => {
          if (kind === "eq") return row[col] === val;
          if (kind === "in") return Array.isArray(val) && val.includes(row[col]);
          return true;
        }),
      );

    const execute = async (mode: "list" | "single" | "maybeSingle") => {
      if (table === "travel_proposals") {
        if (pendingOp === "update") {
          Object.assign(proposalState, pendingPayload);
          operations.push({ table, op: "update", payload: { ...pendingPayload } });
          return { data: { ...proposalState }, error: null };
        }
        return { data: mode === "list" ? [{ ...proposalState }] : { ...proposalState }, error: null };
      }

      if (table === "leads_crm") {
        const data = initial.leadPaxList ? { id: LEAD_ID, pax_list: initial.leadPaxList } : null;
        return { data, error: null };
      }

      if (table === "travel_proposal_acceptances") {
        if (pendingOp === "upsert") {
          throw new Error(
            "there is no unique or exclusion constraint matching the ON CONFLICT specification",
          );
        }
        if (pendingOp === "insert") {
          operations.push({ table, op: "insert", payload: { ...pendingPayload } });
          if (initial.failInsertError) {
            return { data: null, error: initial.failInsertError };
          }
          // Simula índice único parcial WHERE status = 'accepted'
          if (pendingPayload.status === "accepted") {
            const clash = acceptances.find(
              (a) =>
                a.store_id === pendingPayload.store_id &&
                a.proposal_id === pendingPayload.proposal_id &&
                a.status === "accepted",
            );
            if (clash) {
              return {
                data: null,
                error: {
                  code: "23505",
                  message: "duplicate key value violates unique constraint uq_travel_proposal_acceptances_active_proposal",
                },
              };
            }
          }
          const created = { id: `acc-${acceptances.length + 1}`, ...pendingPayload };
          acceptances.push(created);
          return { data: created, error: null };
        }
        if (pendingOp === "update") {
          const matched = matchRows(acceptances);
          for (const row of matched) {
            Object.assign(row, pendingPayload);
          }
          operations.push({ table, op: "update", payload: { ...pendingPayload } });
          return {
            data: mode === "single" ? matched[0] || null : matched,
            error: null,
          };
        }
        const matched = matchRows(acceptances);
        if (mode === "maybeSingle") {
          if (matched.length > 1) {
            return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned" } };
          }
          return { data: matched[0] || null, error: null };
        }
        return { data: matched, error: null };
      }

      return { data: null, error: null };
    };

    const chain: any = {
      select: vi.fn(() => chain),
      eq: vi.fn((col: string, val: any) => {
        filters.push(["eq", col, val]);
        return chain;
      }),
      in: vi.fn((col: string, val: any) => {
        filters.push(["in", col, val]);
        return chain;
      }),
      order: vi.fn(() => chain),
      limit: vi.fn(() => chain),
      update: vi.fn((payload: any) => {
        pendingOp = "update";
        pendingPayload = payload;
        return chain;
      }),
      insert: vi.fn((payload: any) => {
        pendingOp = "insert";
        pendingPayload = payload;
        return chain;
      }),
      upsert: vi.fn((payload: any, opts?: any) => {
        pendingOp = "upsert";
        pendingPayload = payload;
        operations.push({ table, op: "upsert", payload, opts });
        return chain;
      }),
      single: vi.fn(() => execute("single")),
      maybeSingle: vi.fn(() => execute("maybeSingle")),
      then: (resolve: any, reject: any) => execute("list").then(resolve, reject),
    };
    return chain;
  });

  return { db: { from }, proposalState, acceptances, operations };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getServerIdentity.mockResolvedValue({ id: STAFF_ID, store_id: STORE_ID, role: "owner" });
  mocks.requireStaff.mockResolvedValue({ id: STAFF_ID, store_id: STORE_ID, role: "owner" });
});

describe("travel-proposal-staff-acceptance — regressão P0 ON CONFLICT e atomicidade", () => {
  it("nunca usa .upsert(..., { onConflict: 'store_id,proposal_id' }) contra o índice único parcial", () => {
    const src = readFileSync(
      new URL("../travel-proposal-staff-acceptance.server.ts", import.meta.url),
      "utf8",
    );
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(codeOnly).not.toMatch(/\.upsert\s*\(/);
    expect(codeOnly).not.toContain("onConflict");
  });

  it("rejeita CPF/CNPJ inválido ANTES de mutar travel_proposals", async () => {
    const { db, proposalState, operations } = createAcceptanceMockDb({
      proposal: {
        id: PROPOSAL_ID,
        store_id: STORE_ID,
        status: "sent",
        acceptance_status: "pending",
        canonical_status: "sent",
        snapshot_hash: SNAPSHOT_V1,
        client_name: "Juliana Cassol",
      },
    });

    await expect(
      ensureStaffProposalAcceptanceForAction({
        supabase: db,
        storeId: STORE_ID,
        proposalId: PROPOSAL_ID,
        actorProfileId: STAFF_ID,
        proposalRow: proposalState,
        clientDocument: "1234567",
      }),
    ).rejects.toThrow(/CPF ou CNPJ/i);

    expect(operations).toHaveLength(0);
    expect(proposalState.status).toBe("sent");
    expect(normalizeAndValidateCpfCnpj("123.456.789-01")).toBe("12345678901");
    expect(normalizeAndValidateCpfCnpj("")).toBeNull();
  });

  it("autoriza proposta 'sent' pela primeira vez, enriquece passageiros do lead e grava birthDate + birth_date", async () => {
    const { db, proposalState, acceptances, operations } = createAcceptanceMockDb({
      proposal: {
        id: PROPOSAL_ID,
        store_id: STORE_ID,
        lead_id: LEAD_ID,
        status: "sent",
        acceptance_status: "pending",
        canonical_status: "sent",
        snapshot_hash: SNAPSHOT_V1,
        client_name: "Juliana Cassol",
        client_email: "juliana@example.com",
        client_whatsapp: "49999999999",
        options: [],
      },
      leadPaxList: [
        { name: "Juliana Cassol", birth_date: "1988-05-10" },
        { name: "Carlos Cassol", cpf: "98765432100", birth_date: "1986-08-20" },
      ],
    });

    const result = await ensureStaffProposalAcceptanceForAction({
      supabase: db,
      storeId: STORE_ID,
      proposalId: PROPOSAL_ID,
      actorProfileId: STAFF_ID,
      proposalRow: proposalState,
      clientDocument: "123.456.789-01",
    });

    expect(result.snapshotHash).toBe(SNAPSHOT_V1);
    expect(proposalState.status).toBe("approved");
    expect(proposalState.acceptance_status).toBe("accepted");
    expect(acceptances).toHaveLength(1);
    expect(acceptances[0].status).toBe("accepted");
    expect(acceptances[0].idempotency_key).toBe(`staff-direct:${STORE_ID}:${PROPOSAL_ID}:${SNAPSHOT_V1}`);
    expect(acceptances[0].passenger_manifest).toHaveLength(2);
    expect(acceptances[0].passenger_manifest[0]).toMatchObject({
      name: "Juliana Cassol",
      document: "12345678901",
      birthDate: "1988-05-10",
      birth_date: "1988-05-10",
    });
    expect(acceptances[0].passenger_manifest[1]).toMatchObject({
      name: "Carlos Cassol",
      document: "98765432100",
      birthDate: "1986-08-20",
      birth_date: "1986-08-20",
    });
    expect(operations.some((op) => op.op === "upsert")).toBe(false);
  });

  it("auto-recupera proposta corrompida (status='approved' sem registro ativo) e ignora histórico 'superseded'", async () => {
    const { db, proposalState, acceptances } = createAcceptanceMockDb({
      proposal: {
        id: PROPOSAL_ID,
        store_id: STORE_ID,
        status: "approved",
        acceptance_status: "accepted",
        canonical_status: "approved",
        snapshot_hash: SNAPSHOT_V2,
        client_name: "Juliana Cassol",
        options: [],
      },
      acceptances: [
        {
          id: "acc-old-1",
          store_id: STORE_ID,
          proposal_id: PROPOSAL_ID,
          status: "superseded",
          proposal_snapshot_hash: SNAPSHOT_V1,
          acceptance_fingerprint: "c".repeat(64),
          passenger_manifest: [{ name: "Juliana Cassol" }],
        },
        {
          id: "acc-old-2",
          store_id: STORE_ID,
          proposal_id: PROPOSAL_ID,
          status: "revoked",
          proposal_snapshot_hash: SNAPSHOT_V1,
          acceptance_fingerprint: "d".repeat(64),
          passenger_manifest: [{ name: "Juliana Cassol" }],
        },
      ],
    });

    const result = await ensureStaffProposalAcceptanceForAction({
      supabase: db,
      storeId: STORE_ID,
      proposalId: PROPOSAL_ID,
      actorProfileId: STAFF_ID,
      proposalRow: proposalState,
    });

    expect(result.snapshotHash).toBe(SNAPSHOT_V2);
    const activeRows = acceptances.filter((a) => a.status === "accepted");
    expect(activeRows).toHaveLength(1);
    expect(activeRows[0].proposal_snapshot_hash).toBe(SNAPSHOT_V2);
    // Preserva histórico
    expect(acceptances.filter((a) => a.status !== "accepted")).toHaveLength(2);
  });

  it("supersede aceite ativo obsoleto antes de inserir novo aceite para snapshot atualizado", async () => {
    const { db, proposalState, acceptances } = createAcceptanceMockDb({
      proposal: {
        id: PROPOSAL_ID,
        store_id: STORE_ID,
        status: "approved",
        acceptance_status: "accepted",
        canonical_status: "approved",
        snapshot_hash: SNAPSHOT_V2,
        client_name: "Juliana Cassol",
        options: [],
      },
      acceptances: [
        {
          id: "acc-stale",
          store_id: STORE_ID,
          proposal_id: PROPOSAL_ID,
          status: "accepted",
          proposal_snapshot_hash: SNAPSHOT_V1,
          acceptance_fingerprint: "e".repeat(64),
          passenger_manifest: [{ name: "Juliana Cassol" }],
        },
      ],
    });

    await ensureStaffProposalAcceptanceForAction({
      supabase: db,
      storeId: STORE_ID,
      proposalId: PROPOSAL_ID,
      actorProfileId: STAFF_ID,
      proposalRow: proposalState,
    });

    expect(acceptances[0].status).toBe("superseded");
    const activeRows = acceptances.filter((a) => a.status === "accepted");
    expect(activeRows).toHaveLength(1);
    expect(activeRows[0].proposal_snapshot_hash).toBe(SNAPSHOT_V2);
  });

  it("faz rollback de travel_proposals se a persistência em travel_proposal_acceptances falhar", async () => {
    const { db, proposalState } = createAcceptanceMockDb({
      proposal: {
        id: PROPOSAL_ID,
        store_id: STORE_ID,
        status: "sent",
        acceptance_status: "pending",
        canonical_status: "sent",
        approved_at: null,
        snapshot_hash: SNAPSHOT_V1,
        client_name: "Juliana Cassol",
      },
      failInsertError: { message: "db connection lost" },
    });

    await expect(
      ensureStaffProposalAcceptanceForAction({
        supabase: db,
        storeId: STORE_ID,
        proposalId: PROPOSAL_ID,
        actorProfileId: STAFF_ID,
        proposalRow: proposalState,
      }),
    ).rejects.toThrow(/autorização administrativa da proposta.*db connection lost/i);

    expect(proposalState.status).toBe("sent");
    expect(proposalState.acceptance_status).toBe("pending");
    expect(proposalState.canonical_status).toBe("sent");
    expect(proposalState.approved_at).toBeNull();
  });
});

describe("issueCustomizedContractFromProposal e createContractFromProposal — fidelidade e integridade", () => {
  it("persiste signature_fields, page_count, client_document, payers e condições comerciais reais sem fabricar parcelas 1/10", async () => {
    let savedVersionPatch: Record<string, any> | null = null;
    const savedContractPatches: Array<Record<string, any>> = [];

    const { db: acceptanceDb } = createAcceptanceMockDb({
      proposal: {
        id: PROPOSAL_ID,
        store_id: STORE_ID,
        status: "sent",
        acceptance_status: "pending",
        canonical_status: "sent",
        snapshot_hash: SNAPSHOT_V1,
        title: "Viagem em Família All Inclusive",
        destination_city: "Maragogi",
        client_name: "Juliana Cassol",
        client_email: "juliana@example.com",
        client_whatsapp: "49999999999",
        adults_count: 2,
        children_count: 1,
        travel_start_date: "2027-06-02",
        travel_end_date: "2027-06-07",
        hotels: [{ hotel_name: "Grand Oca Maragogi Beach & Leisure Resort", board_basis: "All Inclusive", nights_count: 5 }],
        flights: [{ airline_name: "Azul", origin_iata: "XAP", destination_iata: "MCZ" }],
        transfers: [{ name: "Traslado Aeroporto Maceió / Maragogi" }],
        tours: [],
        itinerary: [],
        includes: ["All Inclusive", "Traslado ida e volta"],
        excludes: ["Seguro viagem"],
        options: [],
        pricing: {
          total_price_cents: 1918832,
          payment_terms: "PIX com 4% de desconto ou Cartão/Boleto em até 10x sem juros",
          installments_options: [
            { method: "pix", installments_count: 1, total_cents: 1842079 },
            { method: "cartao", installments_count: 10, installment_value_cents: 191883 },
          ],
        },
      },
    });

    const mockDb = {
      rpc: vi.fn(async () => ({
        data: { success: true, contract_id: CONTRACT_ID, public_token: "ct_maragogi_token" },
        error: null,
      })),
      from: vi.fn((table: string) => {
        if (table === "travel_proposals" || table === "travel_proposal_acceptances" || table === "leads_crm") {
          return acceptanceDb.from(table);
        }
        const chain: any = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          update: vi.fn((patch: any) => {
            if (table === "contract_versions") savedVersionPatch = patch;
            if (table === "contracts") savedContractPatches.push(patch);
            return chain;
          }),
          maybeSingle: vi.fn(async () => {
            if (table === "contracts") {
              return {
                data: {
                  id: CONTRACT_ID,
                  store_id: STORE_ID,
                  title: "Viagem em Família All Inclusive",
                  current_version: 1,
                  verification_code: "ct_maragogi_token",
                  metadata: {
                    proposal_id: PROPOSAL_ID,
                    client_name: "Juliana Cassol",
                    client_phone: "49999999999",
                    client_email: "juliana@example.com",
                    destination: "Maragogi",
                    travel_start_date: "2027-06-02",
                    travel_end_date: "2027-06-07",
                    total_value_cents: 1918832,
                    payment_conditions:
                      "Preferência pendente do cliente: não informada. Nenhum pagamento ou cobrança foi registrado.",
                    passengers: [{ name: "Juliana Cassol" }],
                  },
                },
                error: null,
              };
            }
            if (table === "contract_versions") {
              return {
                data: {
                  id: VERSION_ID,
                  contract_id: CONTRACT_ID,
                  version_number: 1,
                  title: "Viagem em Família All Inclusive",
                  is_sealed: false,
                },
                error: null,
              };
            }
            if (table === "stores") {
              return {
                data: { id: STORE_ID, name: "Excelência Tour", cnpj: "12345678000199", settings: {} },
                error: null,
              };
            }
            return { data: null, error: null };
          }),
          then: (resolve: any, reject: any) => Promise.resolve({ data: null, error: null }).then(resolve, reject),
        };
        return chain;
      }),
    };
    mocks.getServerClient.mockReturnValue(mockDb);

    const res = await issueCustomizedContractFromProposal({
      data: {
        proposalId: PROPOSAL_ID,
        allowAdminOverride: true,
        clientDocument: "123.456.789-01",
        templateId: "template-turismo-pacote-viagem",
      },
    });

    expect(res.success).toBe(true);
    expect(res.contractId).toBe(CONTRACT_ID);
    expect(savedVersionPatch).not.toBeNull();
    expect(Array.isArray(savedVersionPatch!.signature_fields)).toBe(true);
    expect(savedVersionPatch!.signature_fields.length).toBeGreaterThan(0);
    expect(savedVersionPatch!.page_count).toBeGreaterThanOrEqual(1);
    expect(savedVersionPatch!.content_markdown).toContain("PIX com 4% de desconto");
    expect(savedVersionPatch!.content_markdown).not.toContain("Preferência pendente do cliente: não informada");
    expect(savedVersionPatch!.content_markdown).not.toContain("| 1/10 |");
    const metadataPatch = savedContractPatches.find((p) => p?.metadata);
    const relationalPatch = savedContractPatches.find((p) => p?.entity_type === "travel_proposal");
    expect(metadataPatch?.metadata.client_document).toBe("12345678901");
    expect(metadataPatch?.metadata.payers).toHaveLength(1);
    expect(metadataPatch?.metadata.payers[0].name).toBe("Juliana Cassol");
    expect(relationalPatch?.entity_id).toBe(PROPOSAL_ID);
  });

  it("falha explicitamente se o UPDATE de contract_versions retornar erro em issueCustomizedContractFromProposal", async () => {
    const mockDb = {
      rpc: vi.fn(async () => ({
        data: { success: true, contract_id: CONTRACT_ID, public_token: "ct_tok" },
        error: null,
      })),
      from: vi.fn((table: string) => {
        let isUpdate = false;
        const chain: any = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          update: vi.fn(() => {
            isUpdate = true;
            return chain;
          }),
          maybeSingle: vi.fn(async () => {
            if (table === "contracts") {
              return {
                data: { id: CONTRACT_ID, store_id: STORE_ID, current_version: 1, title: "Teste", metadata: { client_name: "Ana" } },
                error: null,
              };
            }
            if (table === "contract_versions") {
              return { data: { id: VERSION_ID, contract_id: CONTRACT_ID, version_number: 1, is_sealed: false }, error: null };
            }
            return { data: { id: STORE_ID, name: "Agência", settings: {} }, error: null };
          }),
          then: (resolve: any, reject: any) =>
            Promise.resolve(
              isUpdate && table === "contract_versions"
                ? { data: null, error: { message: "permission denied" } }
                : { data: null, error: null },
            ).then(resolve, reject),
        };
        return chain;
      }),
    };
    mocks.getServerClient.mockReturnValue(mockDb);

    await expect(
      issueCustomizedContractFromProposal({
        data: { proposalId: PROPOSAL_ID },
      }),
    ).rejects.toThrow(/falhou ao salvar a minuta tabular.*permission denied/i);
  });

  it("createContractFromProposal consulta apenas destination_city e atualiza contract_versions (não travel_contracts)", async () => {
    const selectedCols: string[] = [];
    const updatedTables: string[] = [];

    const mockDb = {
      rpc: vi.fn(async () => ({
        data: { success: true, contract_id: CONTRACT_ID, public_token: "ct_tok_fast" },
        error: null,
      })),
      from: vi.fn((table: string) => {
        const chain: any = {
          select: vi.fn((cols: string) => {
            if (table === "travel_proposals") selectedCols.push(cols);
            return chain;
          }),
          eq: vi.fn(() => chain),
          update: vi.fn(() => {
            updatedTables.push(table);
            return chain;
          }),
          maybeSingle: vi.fn(async () => {
            if (table === "travel_proposals") {
              return {
                data: {
                  destination_city: "Fernando de Noronha",
                  title: "Pacote Fernando de Noronha",
                  flights: [],
                  adults_count: 2,
                  children_count: 0,
                  travel_start_date: "2027-07-01",
                  travel_end_date: "2027-07-06",
                  custom_fields: {},
                },
                error: null,
              };
            }
            if (table === "contracts") {
              return { data: { id: CONTRACT_ID, store_id: STORE_ID, current_version: 1, metadata: {} }, error: null };
            }
            if (table === "contract_versions") {
              return {
                data: { id: VERSION_ID, clauses: [], content_markdown: "# Contrato", is_sealed: false },
                error: null,
              };
            }
            return { data: null, error: null };
          }),
          then: (resolve: any, reject: any) => Promise.resolve({ data: null, error: null }).then(resolve, reject),
        };
        return chain;
      }),
    };
    mocks.getServerClient.mockReturnValue(mockDb);

    const res = await createContractFromProposal({ data: { proposalId: PROPOSAL_ID } });
    expect(res.success).toBe(true);
    expect(selectedCols.some((c) => /(?:^|,\s*)destination(?:,|\s|$)/.test(c))).toBe(false);
    expect(selectedCols.some((c) => c.includes("destination_city"))).toBe(true);
    expect(updatedTables).not.toContain("travel_contracts");
  });

  it("editor ContractWorkspaceStudio mantém contrato recém-emitido (signing + is_sealed=false sem assinatura concluída) editável e updateContractDraft preserva category='tourism'", () => {
    const studioSrc = readFileSync(
      new URL("../../components/contracts/contract-workspace-studio.tsx", import.meta.url),
      "utf8",
    );
    expect(studioSrc).toContain('existingEnvelopes.some((env: any) => env?.status === "signed")');
    expect(studioSrc).not.toContain('isContractSignedOrCompleted(contractStatus) || contractStatus === "signing";');

    const contractsFnSrc = readFileSync(
      new URL("../contracts.functions.ts", import.meta.url),
      "utf8",
    );
    expect(contractsFnSrc).toContain(
      'ownedContract.category === "tourism" && input.category === "tourism_package"',
    );
  });

  it("propagateProposalContractIssuance vincula lead_id, customer_id, trip_id, leads_crm, lead_activities e contract_audit_chain", async () => {
    const { propagateProposalContractIssuance } = await import(
      "../contract-proposal-propagation.server"
    );
    const writes: Array<{ table: string; op: string; payload: any }> = [];
    const mockDb = {
      from: vi.fn((table: string) => {
        const chain: any = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          limit: vi.fn(() => chain),
          update: vi.fn((payload: any) => {
            writes.push({ table, op: "update", payload });
            return chain;
          }),
          insert: vi.fn((payload: any) => {
            writes.push({ table, op: "insert", payload });
            return chain;
          }),
          maybeSingle: vi.fn(async () => {
            if (table === "leads_crm") {
              return { data: { id: LEAD_ID, customer_id: "cust-1", custom_fields: { contract_ids: [] } }, error: null };
            }
            if (table === "contracts") {
              return { data: { metadata: { proposal_id: PROPOSAL_ID } }, error: null };
            }
            return { data: null, error: null };
          }),
          then: (resolve: any, reject: any) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
        };
        return chain;
      }),
    };

    await propagateProposalContractIssuance({
      supabase: mockDb,
      storeId: STORE_ID,
      actorProfileId: STAFF_ID,
      contractId: CONTRACT_ID,
      publicToken: "ct_prop_token",
      contractTitle: "Viagem em Família All Inclusive",
      proposalId: PROPOSAL_ID,
      proposalRow: {
        id: PROPOSAL_ID,
        lead_id: LEAD_ID,
        converted_trip_id: "trip-999",
      },
      totalValueCents: 1918832,
    });

    const contractUpdate = writes.find((w) => w.table === "contracts" && w.op === "update");
    expect(contractUpdate?.payload).toMatchObject({
      lead_id: LEAD_ID,
      customer_id: "cust-1",
      entity_type: "travel_proposal",
      entity_id: PROPOSAL_ID,
    });
    expect(contractUpdate?.payload.metadata.trip_id).toBe("trip-999");

    const leadUpdate = writes.find((w) => w.table === "leads_crm" && w.op === "update");
    expect(leadUpdate?.payload.custom_fields.linked_contract_id).toBe(CONTRACT_ID);
    expect(leadUpdate?.payload.custom_fields.contract_ids).toContain(CONTRACT_ID);

    const activityInsert = writes.find((w) => w.table === "lead_activities" && w.op === "insert");
    expect(activityInsert?.payload.type).toBe("contract_issued");

    const auditInsert = writes.find((w) => w.table === "contract_audit_chain" && w.op === "insert");
    expect(auditInsert?.payload.action).toBe("CREATED");
  });
});
