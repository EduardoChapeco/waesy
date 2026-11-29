import { describe, expect, it, vi } from "vitest";
import {
  _getWhatsAppOperationsMetrics,
  resolveOperationalWorkerStatus,
} from "../whatsapp-operations-metrics.functions";
import { isExcelenciaTourStore } from "../whatsapp-group-ingest.server";
import { formatCents } from "@/lib/utils";
import { autoBindLeadToMatchingWhatsAppThreads } from "../chat-quick-actions.functions";
import { filterCampaignAudienceIdentities } from "../whatsapp-automation.functions";

describe("WhatsApp/Chat Master E2E Remediation — Security, Identity, Finance & Sync", () => {
  it("P0-02: blocks cross-tenant IDOR in _getWhatsAppOperationsMetrics when owner of Store A queries Store B", async () => {
    const storeA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const storeB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    const identityStoreA = {
      id: "user-owner-a",
      role: "owner",
      store_id: storeA,
      memberships: [{ store_id: storeA, role: "owner" }],
    };

    const mockDb = {
      rpc: vi.fn(),
      from: vi.fn(),
    };

    await expect(
      _getWhatsAppOperationsMetrics({ storeId: storeB }, { db: mockDb, identity: identityStoreA }),
    ).rejects.toThrow();
    expect(mockDb.rpc).not.toHaveBeenCalled();
  });

  it("reports degraded worker health when outbox has pending items and workerCount is 0 even if channels are connected", () => {
    expect(
      resolveOperationalWorkerStatus({
        rawStatus: "idle",
        connectedChannels: 2,
        outboxPending: 5,
        outboxFailed: 0,
        outboxDeadLetter: 0,
        workerCount: 0,
      }),
    ).toBe("degraded");

    expect(
      resolveOperationalWorkerStatus({
        rawStatus: "running",
        connectedChannels: 1,
        outboxPending: 3,
        outboxFailed: 0,
        outboxDeadLetter: 0,
        workerCount: 1,
      }),
    ).toBe("healthy");
  });

  it("P0-05: formats cents accurately via formatCents without 100x currency inflation", () => {
    const formatted = formatCents(15000); // R$ 150,00
    expect(formatted).toContain("150,00");
    expect(formatted).not.toContain("15.000");
  });

  it("tightens isExcelenciaTourStore against unrelated slugs containing 'excelencia'", () => {
    expect(isExcelenciaTourStore({ slug: "salao-excelencia-beleza", name: "Salão Excelência Beleza" })).toBe(false);
    expect(isExcelenciaTourStore({ slug: "clinica-excelencia-smo", name: "Clínica Excelência SMO", city: "São Miguel do Oeste" })).toBe(false);
    expect(isExcelenciaTourStore({ slug: "excelencia-tour-smo", name: "Excelência Tour SMO" })).toBe(true);
  });

  it("Onda 3: autoBindLeadToMatchingWhatsAppThreads recovers cleanly from 23503 profiles FK constraint and writes crm_customer_id", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const leadId = "22222222-2222-4222-8222-222222222222";
    const crmCustomerId = "33333333-3333-4333-8333-333333333333";
    const threadId = "44444444-4444-4444-8444-444444444444";

    const updatedPayloads: any[] = [];

    const mockDb: any = {
      from: vi.fn((table: string) => {
        if (table === "chat_threads") {
          const selectTerminal = {
            maybeSingle: async () => ({
              data: { id: threadId, lead_id: leadId, customer_id: null, status: "open", metadata: {} },
              error: null,
            }),
            or: () => ({
              limit: async () => ({
                data: [{ id: threadId, lead_id: leadId, customer_id: null, status: "open", metadata: {} }],
                error: null,
              }),
            }),
          };
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  ...selectTerminal,
                  neq: () => selectTerminal,
                }),
              }),
            }),
            update: (payload: any) => {
              updatedPayloads.push(payload);
              // Simulate Postgres 23503 FK error when non-profile customers_crm UUID is passed into customer_id
              if (payload.customer_id) {
                return {
                  eq: () => ({
                    eq: async () => ({
                      data: null,
                      error: {
                        code: "23503",
                        message: 'insert or update on table "chat_threads" violates foreign key constraint "chat_threads_customer_id_fkey"',
                      },
                    }),
                  }),
                };
              }
              return {
                eq: () => ({
                  eq: async () => ({ data: null, error: null }),
                }),
              };
            },
          };
        }
        return {};
      }),
    };

    const res = await autoBindLeadToMatchingWhatsAppThreads(mockDb, {
      storeId,
      leadId,
      phone: "+5549988776655",
      customerId: crmCustomerId,
      threadId,
    });

    expect(res.linkedThreadIds).toEqual([threadId]);
    expect(updatedPayloads).toHaveLength(2);
    // Second retry omits customer_id (preventing FK crash) while persisting crm_customer_id + metadata
    expect(updatedPayloads[1].crm_customer_id).toBe(crmCustomerId);
    expect(updatedPayloads[1].customer_id).toBeUndefined();
    expect(updatedPayloads[1].metadata.crm_customer_id).toBe(crmCustomerId);
  });

  it("P0-06: filterCampaignAudienceIdentities returns 0 contacts when segment filter matches 0 CRM records (never blasts whole base)", () => {
    const identities = [
      { id: "id-1", phone_e164: "+5549999991111", display_name: "Ana", consent_status: "opted_in" },
      { id: "id-2", phone_e164: "+5549999992222", display_name: "Bruno", consent_status: "opted_in" },
    ];
    const crmRecords = [
      { phone: "+5549999991111", tags: ["cliente_antigo"] },
    ];

    const result = filterCampaignAudienceIdentities({
      identities: identities as any,
      crmRecords: crmRecords as any,
      optOutPhones: [],
      audienceFilter: { tag: "vip_inexistente" },
    });

    expect(result).toEqual([]);
  });
});
