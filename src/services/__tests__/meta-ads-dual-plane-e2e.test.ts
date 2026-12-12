import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  computeGroupCohortUnitEconomics,
  normalizeParticipantAction,
} from "@/lib/meta-ads-unit-economics";
import {
  assertSafeExternalMcpUrl,
  buildExternalMcpHeaders,
  discoverExternalMcpOAuthMetadata,
  generatePkcePair,
  META_ADS_OFFICIAL_MCP_ENDPOINT,
  META_ADS_OFFICIAL_MCP_SCOPES,
} from "@/lib/ai/mcp-client";
import { matchesPixelRoutingRules } from "@/lib/pixel-routing";
import {
  processGroupParticipantLifecycleEvent,
  recordGroupMemberPurchaseRevenue,
} from "@/services/whatsapp-group-lifecycle.server";
import {
  executePersistMetaSystemUserCredentials,
  executeSyncRetentionCustomAudience,
  persistOperationalAnomaliesForStore,
} from "@/services/meta-dual-plane.functions";

function createInMemorySupabaseMock(seed: Record<string, any[]> = {}) {
  const tables: Record<string, any[]> = {
    whatsapp_groups_directory: [],
    whatsapp_group_campaigns: [],
    whatsapp_group_campaign_pools: [],
    whatsapp_group_members: [],
    whatsapp_group_membership_events: [],
    group_click_sessions: [],
    leads_crm: [],
    customers_crm: [],
    orders: [],
    tourism_trips: [],
    ad_attribution_touchpoints: [],
    lead_conversion_telemetry: [],
    store_pixel_configs: [],
    integration_credentials: [],
    marketing_source_pixels: [],
    store_ad_accounts: [],
    stores: [],
    meta_audience_sync_logs: [],
    ...seed,
  };

  const makeQuery = (tableName: string) => {
    const filters: Array<(row: any) => boolean> = [];
    let pendingInsert: any[] | null = null;
    let pendingUpsert: { rows: any[]; onConflict?: string } | null = null;
    let pendingUpdate: Record<string, any> | null = null;
    let maxRows: number | null = null;

    const applyFilters = () => {
      const list = tables[tableName] || [];
      let res = list.filter((row) => filters.every((fn) => fn(row)));
      if (maxRows !== null) res = res.slice(0, maxRows);
      return res;
    };

    const execute = async (singleMode: "many" | "maybeSingle" | "single") => {
      if (!tables[tableName]) tables[tableName] = [];

      if (pendingInsert) {
        const inserted: any[] = [];
        for (const raw of pendingInsert) {
          if (tableName === "whatsapp_group_membership_events") {
            const dup = tables[tableName].find(
              (r) => r.store_id === raw.store_id && r.event_key === raw.event_key,
            );
            if (dup) {
              return { data: null, error: { code: "23505", message: "duplicate key" } };
            }
          }
          const row = { id: raw.id || `${tableName}_${tables[tableName].length + 1}`, ...raw };
          tables[tableName].push(row);
          inserted.push(row);
        }
        return {
          data: singleMode === "many" ? inserted : inserted[0] || null,
          error: null,
        };
      }

      if (pendingUpsert) {
        const conflictCols = (pendingUpsert.onConflict || "")
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean);
        const upserted: any[] = [];
        for (const raw of pendingUpsert.rows) {
          const idx =
            conflictCols.length > 0
              ? tables[tableName].findIndex((r) => conflictCols.every((col) => r[col] === raw[col]))
              : -1;
          if (idx >= 0) {
            tables[tableName][idx] = { ...tables[tableName][idx], ...raw };
            upserted.push(tables[tableName][idx]);
          } else {
            const row = { id: raw.id || `${tableName}_${tables[tableName].length + 1}`, ...raw };
            tables[tableName].push(row);
            upserted.push(row);
          }
        }
        return {
          data: singleMode === "many" ? upserted : upserted[0] || null,
          error: null,
        };
      }

      if (pendingUpdate) {
        const matched = applyFilters();
        for (const row of matched) {
          Object.assign(row, pendingUpdate);
        }
        return {
          data: singleMode === "many" ? matched : matched[0] || null,
          error: null,
        };
      }

      const matched = applyFilters();
      return {
        data: singleMode === "many" ? matched : matched[0] || null,
        error: null,
      };
    };

    const builder: any = {
      select: () => builder,
      insert: (payload: any) => {
        pendingInsert = Array.isArray(payload) ? payload : [payload];
        return builder;
      },
      upsert: (payload: any, opts?: { onConflict?: string }) => {
        pendingUpsert = { rows: Array.isArray(payload) ? payload : [payload], onConflict: opts?.onConflict };
        return builder;
      },
      update: (patch: Record<string, any>) => {
        pendingUpdate = patch;
        return builder;
      },
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      in: (col: string, vals: any[]) => {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r[col] == null : r[col] === val));
        return builder;
      },
      not: (col: string, op: string, val: any) => {
        if (op === "is" && val === null) filters.push((r) => r[col] != null);
        return builder;
      },
      gte: (col: string, val: any) => {
        filters.push((r) => r[col] != null && String(r[col]) >= String(val));
        return builder;
      },
      lte: (col: string, val: any) => {
        filters.push((r) => r[col] != null && Number(r[col]) <= Number(val) || String(r[col]) <= String(val));
        return builder;
      },
      gt: (col: string, val: any) => {
        filters.push((r) => Number(r[col] || 0) > Number(val));
        return builder;
      },
      or: () => builder,
      order: () => builder,
      limit: (n: number) => {
        maxRows = n;
        return builder;
      },
      maybeSingle: () => execute("maybeSingle"),
      single: () => execute("single"),
      then: (onFulfilled: any, onRejected?: any) =>
        execute("many").then(onFulfilled, onRejected),
    };

    return builder;
  };

  return {
    tables,
    db: {
      from: (table: string) => makeQuery(table),
    } as any,
  };
}

describe("Meta Ads Dual-Plane, Group Funnel, CAPI & OAuth 2.1 PKCE E2E", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("normalizes participant actions across Evolution API and WhatsApp Cloud API", () => {
    expect(normalizeParticipantAction("add")).toBe("joined");
    expect(normalizeParticipantAction("participant_joined")).toBe("joined");
    expect(normalizeParticipantAction("leave")).toBe("left");
    expect(normalizeParticipantAction("participant_left")).toBe("left");
    expect(normalizeParticipantAction("remove")).toBe("removed");
    expect(normalizeParticipantAction("participant_removed")).toBe("removed");
    expect(normalizeParticipantAction("promote")).toBe("promoted");
    expect(normalizeParticipantAction("unknown_action")).toBeNull();
  });

  it("matches CompleteRegistration and GroupJoin events in pixel routing", () => {
    const pixel = {
      id: "px_1",
      is_default: true,
      enabled_events: { lead: true, complete_registration: true, group_join: true },
      routing_rules: { campaign_ids: ["camp_100"] },
    };
    const matched = matchesPixelRoutingRules(pixel, { campaignId: "camp_100" }, "CompleteRegistration");
    expect(matched.matched).toBe(true);
    expect(matched.score).toBeGreaterThanOrEqual(40);

    const disabledPixel = {
      ...pixel,
      enabled_events: { complete_registration: false },
    };
    expect(
      matchesPixelRoutingRules(disabledPixel, { campaignId: "camp_100" }, "CompleteRegistration").matched,
    ).toBe(false);
  });

  it("processes group join with deterministic Lead Ads match, dispatches CAPI CompleteRegistration once, and tracks churn tenure on leave without negative Purchase", async () => {
    const capiCalls: Array<{ url: string; body: any }> = [];
    globalThis.fetch = vi.fn(async (url: any, init?: any) => {
      capiCalls.push({
        url: String(url),
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      return new Response(JSON.stringify({ events_received: 1 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as any;

    const storeId = "11111111-1111-4111-8111-111111111111";
    const groupId = "22222222-2222-4222-8222-222222222222";
    const instanceId = "33333333-3333-4333-8333-333333333333";

    const { db, tables } = createInMemorySupabaseMock({
      whatsapp_groups_directory: [
        {
          id: groupId,
          store_id: storeId,
          instance_id: instanceId,
          group_jid: "120363000000000001@g.us",
          subject: "Ofertas VIP Outubro",
          member_count: 10,
        },
      ],
      leads_crm: [
        {
          id: "lead_1",
          store_id: storeId,
          customer_id: "cust_1",
          full_name: "Maria Silva",
          email: "maria@example.com",
          phone: "+5549999991111",
          source: "meta_ads",
          status: "new",
          custom_fields: {
            meta_leadgen_id: "123456789012345",
            campaign_id: "camp_meta_01",
            adset_id: "adset_01",
            ad_id: "ad_01",
            fbp: "fb.1.1700000000.12345",
            fbc: "fb.1.1700000000.AbCdEf",
          },
        },
      ],
      store_pixel_configs: [
        {
          store_id: storeId,
          meta_pixel_id: "9988776655",
          meta_capi_token: "EAAG_VALID_CAPI_TOKEN",
          track_quotes: true,
          track_whatsapp_leads: true,
        },
      ],
    });

    // 1. Entrada no grupo (Evolution API)
    const joinRes = await processGroupParticipantLifecycleEvent(db, {
      storeId,
      instanceId,
      provider: "evolution_api",
      groupJid: "120363000000000001@g.us",
      groupSubject: "Ofertas VIP Outubro",
      rawAction: "add",
      participants: [{ jid: "5549999991111@s.whatsapp.net", phone: "5549999991111", name: "Maria Silva" }],
      occurredAt: "2026-12-01T10:00:00.000Z",
      rawEventId: "evt_join_1",
    });

    expect(joinRes.processed).toBe(1);
    expect(joinRes.capiDispatched).toBe(1);
    expect(joinRes.events[0].attributionConfidence).toBe("deterministic_leadgen");
    expect(tables.whatsapp_group_members).toHaveLength(1);
    expect(tables.whatsapp_group_members[0].status).toBe("active");
    expect(tables.whatsapp_group_members[0].attributed_campaign_id).toBe("camp_meta_01");
    expect(tables.whatsapp_groups_directory[0].member_count).toBe(11);
    expect(capiCalls).toHaveLength(1);
    expect(capiCalls[0].body.data[0].event_name).toBe("CompleteRegistration");
    expect(capiCalls[0].body.data[0].user_data.lead_id).toBe(123456789012345);
    expect(capiCalls[0].body.data[0].user_data.external_id).toHaveLength(1);

    // 2. Replay idempotente do mesmo webhook nao duplica evento nem CAPI
    const replayRes = await processGroupParticipantLifecycleEvent(db, {
      storeId,
      instanceId,
      provider: "evolution_api",
      groupJid: "120363000000000001@g.us",
      rawAction: "add",
      participants: [{ jid: "5549999991111@s.whatsapp.net", phone: "5549999991111" }],
      occurredAt: "2026-12-01T10:00:00.000Z",
      rawEventId: "evt_join_1",
    });
    expect(replayRes.processed).toBe(0);
    expect(replayRes.skippedDuplicates).toBe(1);
    expect(capiCalls).toHaveLength(1);

    // 3. Saida 6 horas depois (WhatsApp Cloud API format) — calcula tenure, marca left e NAO dispara CAPI
    const leaveRes = await processGroupParticipantLifecycleEvent(db, {
      storeId,
      instanceId,
      provider: "whatsapp_cloud_api",
      groupJid: "120363000000000001@g.us",
      rawAction: "participant_left",
      participants: [{ jid: "5549999991111@s.whatsapp.net", phone: "5549999991111" }],
      occurredAt: "2026-12-01T16:00:00.000Z",
      rawEventId: "evt_leave_1",
    });

    expect(leaveRes.processed).toBe(1);
    expect(leaveRes.capiDispatched).toBe(0);
    expect(leaveRes.events[0].eventType).toBe("left");
    expect(leaveRes.events[0].tenureSeconds).toBe(6 * 3600);
    expect(tables.whatsapp_group_members[0].status).toBe("left");
    expect(tables.whatsapp_groups_directory[0].member_count).toBe(10);
    expect(capiCalls).toHaveLength(1);
  });

  it("computes cohort unit economics (CPG, Churn D1/D7, LTV 30/90/365d, CAC, ROAS, Seller sales) and detects operational anomalies", () => {
    const now = new Date("2026-12-04T12:00:00.000Z");
    const result = computeGroupCohortUnitEconomics({
      now,
      dailyMetrics: [
        {
          metricDate: "2026-11-15",
          campaignId: "camp_A",
          campaignName: "Campanha Grupo VIP",
          spendCents: 100_000, // R$ 1.000,00
          impressions: 20_000,
          clicks: 800,
          leadsCount: 20,
          frequency: 4.2,
        },
        {
          metricDate: "2026-11-20",
          campaignId: "camp_B",
          campaignName: "Campanha Retargeting",
          spendCents: 50_000, // R$ 500,00
          impressions: 10_000,
          clicks: 300,
          leadsCount: 10,
          frequency: 1.8,
        },
      ],
      groupMembers: [
        // 6 membros da camp_A: 2 sairam em <24h (33.3% churn D1), 4 retidos >14d
        {
          groupId: "grp_1",
          groupSubject: "Grupo Ofertas #1",
          participantJid: "m1",
          phoneDigits: "554999990001",
          status: "active",
          joinedAt: "2026-11-10T10:00:00.000Z",
          customerId: "cust_1",
          attributedCampaignId: "camp_A",
        },
        {
          groupId: "grp_1",
          groupSubject: "Grupo Ofertas #1",
          participantJid: "m2",
          phoneDigits: "554999990002",
          status: "active",
          joinedAt: "2026-11-10T10:00:00.000Z",
          customerId: "cust_2",
          attributedCampaignId: "camp_A",
        },
        {
          groupId: "grp_1",
          groupSubject: "Grupo Ofertas #1",
          participantJid: "m3",
          phoneDigits: "554999990003",
          status: "active",
          joinedAt: "2026-11-10T10:00:00.000Z",
          attributedCampaignId: "camp_A",
        },
        {
          groupId: "grp_1",
          groupSubject: "Grupo Ofertas #1",
          participantJid: "m4",
          phoneDigits: "554999990004",
          status: "active",
          joinedAt: "2026-11-10T10:00:00.000Z",
          attributedCampaignId: "camp_A",
        },
        {
          groupId: "grp_1",
          groupSubject: "Grupo Ofertas #1",
          participantJid: "m5",
          phoneDigits: "554999990005",
          status: "left",
          joinedAt: "2026-11-15T10:00:00.000Z",
          leftAt: "2026-11-15T18:00:00.000Z",
          attributedCampaignId: "camp_A",
        },
        {
          groupId: "grp_1",
          groupSubject: "Grupo Ofertas #1",
          participantJid: "m6",
          phoneDigits: "554999990006",
          status: "left",
          joinedAt: "2026-11-15T10:00:00.000Z",
          leftAt: "2026-11-15T20:00:00.000Z",
          attributedCampaignId: "camp_A",
        },
      ],
      membershipEvents: [],
      leads: [],
      sales: [
        {
          id: "s1",
          amountCents: 300_000, // R$ 3.000,00
          occurredAt: "2026-11-15T10:00:00.000Z",
          customerId: "cust_1",
          groupId: "grp_1",
          sellerId: "seller_ana",
          sellerName: "Ana Paula",
          assistedChannel: "seller_dm",
        },
        {
          id: "s2",
          amountCents: 150_000, // R$ 1.500,00 (recompra)
          occurredAt: "2026-12-01T10:00:00.000Z",
          customerId: "cust_1",
          groupId: "grp_1",
          sellerId: "seller_ana",
          sellerName: "Ana Paula",
          assistedChannel: "seller_dm",
        },
        {
          id: "s3",
          amountCents: 200_000, // R$ 2.000,00
          occurredAt: "2026-11-20T10:00:00.000Z",
          customerId: "cust_2",
          groupId: "grp_1",
          sellerId: "seller_bruno",
          sellerName: "Bruno Costa",
          assistedChannel: "seller_dm",
        },
      ],
    });

    expect(result.totalSpendCents).toBe(150_000);
    expect(result.totalGroupJoins).toBe(6);
    expect(result.activeGroupMembers).toBe(4);
    expect(result.totalGroupLeaves).toBe(2);
    expect(result.cpgCents).toBe(25_000); // R$ 250 / entrada
    expect(result.churnRateD1).toBe(33.3);
    expect(result.retainedD7Count).toBe(4);
    expect(result.totalRevenueCents).toBe(650_000);
    expect(result.realRoas).toBe(4.33);
    expect(result.totalBuyersCount).toBe(2);
    expect(result.groupBuyersCount).toBe(2);
    expect(result.cacCents).toBe(75_000);
    expect(result.ltvTotalCents).toBe(325_000);
    expect(result.ltvToCacRatio).toBe(4.33);
    expect(result.breakdownBySeller).toHaveLength(2);
    expect(result.breakdownBySeller[0].sellerName).toBe("Ana Paula");
    expect(result.breakdownBySeller[0].fromGroupSalesCount).toBe(2);

    // Anomalias detectadas automaticamente: churn D1 > 20%, frequencia > 3.5 e ROAS < 1 na camp_B
    const codes = result.anomalies.map((a) => a.code);
    expect(codes).toContain("churn_d1_high");
    expect(codes).toContain("creative_frequency_fatigue");
    expect(codes).toContain("roas_below_breakeven");
  });

  it("generates valid PKCE S256 pair, sends Bearer header for oauth2_pkce, blocks SSRF, and resolves Meta Ads MCP OAuth fallback", async () => {
    const pkce = await generatePkcePair();
    expect(pkce.codeChallengeMethod).toBe("S256");
    expect(pkce.codeVerifier.length).toBeGreaterThanOrEqual(40);
    expect(pkce.codeChallenge.length).toBeGreaterThanOrEqual(40);
    expect(pkce.codeChallenge).not.toBe(pkce.codeVerifier);

    const headers = buildExternalMcpHeaders({
      authType: "oauth2_pkce",
      secret: "meta_oauth_token_123",
    });
    expect(headers.Authorization).toBe("Bearer meta_oauth_token_123");

    expect(() => assertSafeExternalMcpUrl("http://127.0.0.1/mcp")).toThrow();
    expect(() => assertSafeExternalMcpUrl("https://169.254.169.254/latest")).toThrow();
    expect(META_ADS_OFFICIAL_MCP_ENDPOINT).toBe("https://mcp.facebook.com/ads");
    expect(META_ADS_OFFICIAL_MCP_SCOPES).toContain("ads_mcp_management");

    globalThis.fetch = vi.fn(async () => new Response("Not Found", { status: 404 })) as any;
    const metaDiscovery = await discoverExternalMcpOAuthMetadata(META_ADS_OFFICIAL_MCP_ENDPOINT);
    expect(metaDiscovery.authorizationEndpoint).toContain("facebook.com");
    expect(metaDiscovery.tokenEndpoint).toContain("graph.facebook.com");
    expect(metaDiscovery.scopesSupported).toContain("ads_mcp_management");
  });

  it("hashes churn D1 exclusion audience safely in dry-run mode and persists audit log", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const { db, tables } = createInMemorySupabaseMock({
      whatsapp_group_membership_events: [
        {
          store_id: storeId,
          event_type: "left",
          phone_digits: "554999990005",
          tenure_seconds: 12_000,
          purchased_before_leave: false,
        },
        {
          store_id: storeId,
          event_type: "left",
          phone_digits: "554999990006",
          tenure_seconds: 18_000,
          purchased_before_leave: false,
        },
      ],
    });

    const res = await executeSyncRetentionCustomAudience(db, {
      storeId,
      audienceType: "churn_d1_exclusion",
      dryRun: true,
    });

    expect(res.status).toBe("dry_run");
    expect(res.recordsHashed).toBe(2);
    expect(tables.meta_audience_sync_logs).toHaveLength(1);
    expect(tables.meta_audience_sync_logs[0].records_hashed).toBe(2);
  });

  it("accumulates repeat purchase revenue and stamps first_purchase_at on group members for live LTV", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const { db, tables } = createInMemorySupabaseMock({
      whatsapp_group_members: [
        {
          id: "gm_1",
          store_id: storeId,
          group_id: "grp_1",
          participant_jid: "554999991111@s.whatsapp.net",
          phone_digits: "554999991111",
          customer_id: null,
          lead_id: "lead_99",
          first_purchase_at: null,
          lifetime_revenue_cents: 0,
        },
      ],
    });

    const first = await recordGroupMemberPurchaseRevenue(db, {
      storeId,
      leadId: "lead_99",
      customerId: "cust_99",
      amountCents: 120_000,
      occurredAt: "2026-12-01T12:00:00.000Z",
    });
    expect(first.updatedMembers).toBe(1);
    expect(tables.whatsapp_group_members[0].first_purchase_at).toBe("2026-12-01T12:00:00.000Z");
    expect(tables.whatsapp_group_members[0].lifetime_revenue_cents).toBe(120_000);
    expect(tables.whatsapp_group_members[0].customer_id).toBe("cust_99");

    const repeat = await recordGroupMemberPurchaseRevenue(db, {
      storeId,
      customerId: "cust_99",
      amountCents: 80_000,
      occurredAt: "2026-12-04T12:00:00.000Z",
    });
    expect(repeat.updatedMembers).toBe(1);
    expect(tables.whatsapp_group_members[0].first_purchase_at).toBe("2026-12-01T12:00:00.000Z");
    expect(tables.whatsapp_group_members[0].lifetime_revenue_cents).toBe(200_000);
  });

  it("inherits campaign, ad, and group attribution when a group member messages a seller in DM", async () => {
    const { correlateAndPersistInboundWhatsAppAttribution } = await import(
      "@/services/omnichannel-attribution.server"
    );
    const storeId = "11111111-1111-4111-8111-111111111111";
    const groupId = "22222222-2222-4222-8222-222222222222";
    const { db } = createInMemorySupabaseMock({
      whatsapp_group_members: [
        {
          id: "gm_dm_1",
          store_id: storeId,
          group_id: groupId,
          participant_jid: "554999992222@s.whatsapp.net",
          phone_digits: "554999992222",
          status: "active",
          joined_at: "2026-11-28T10:00:00.000Z",
          attributed_campaign_id: "camp_vip_nov",
          attributed_adset_id: "adset_vip_1",
          attributed_ad_id: "ad_video_03",
        },
      ],
      chat_threads: [
        {
          id: "thread_dm_1",
          store_id: storeId,
          metadata: {},
        },
      ],
      whatsapp_contact_identities: [],
    });

    const res = await correlateAndPersistInboundWhatsAppAttribution(db, {
      storeId,
      threadId: "thread_dm_1",
      phone: "+554999992222",
      pushName: "Carlos Souza",
      text: "Oi, vi a oferta no grupo e quero fechar!",
      payload: {},
    });

    expect(res.attribution?.campaign_id).toBe("camp_vip_nov");
    expect(res.attribution?.adset_id).toBe("adset_vip_1");
    expect(res.attribution?.ad_id).toBe("ad_video_03");
    expect(res.attribution?.captured_via).toBe("whatsapp_group_to_dm");
  });

  it("P0: safeDecryptSecret unwraps single/double AES-GCM payloads, preserves legacy plaintext, and fails closed on corrupted ciphertext", async () => {
    const prevKey = process.env.VAULT_MASTER_KEY;
    process.env.VAULT_MASTER_KEY = "test-vault-master-key-minimum-32-bytes-0001";
    try {
      const { encryptSecret, isEncryptedSecretPayload, safeDecryptSecret } = await import(
        "@/lib/crypto-vault.server"
      );
      const raw = "EAAG_TEST_FIXTURE_CAPI_TOKEN";
      const once = encryptSecret(raw);
      const twice = encryptSecret(once);

      expect(isEncryptedSecretPayload(raw)).toBe(false);
      expect(isEncryptedSecretPayload(once)).toBe(true);
      expect(safeDecryptSecret(raw)).toBe(raw);
      expect(safeDecryptSecret(once)).toBe(raw);
      expect(safeDecryptSecret(twice)).toBe(raw);
      expect(safeDecryptSecret("••••••••••1234")).toBe("");

      // Ciphertext adulterado deve falhar fechado ("") e nunca vazar como token
      const tampered = `${once.slice(0, -4)}ffff`;
      expect(isEncryptedSecretPayload(tampered)).toBe(true);
      expect(safeDecryptSecret(tampered)).toBe("");
    } finally {
      if (prevKey === undefined) delete process.env.VAULT_MASTER_KEY;
      else process.env.VAULT_MASTER_KEY = prevKey;
    }
  });

  it("P0: executePersistMetaSystemUserCredentials writes meta_pixel vault, nulls legacy column, preserves test_event_code, and CAPI dispatches decrypted token", async () => {
    const prevKey = process.env.VAULT_MASTER_KEY;
    process.env.VAULT_MASTER_KEY = "test-vault-master-key-minimum-32-bytes-0002";
    const capiCalls: Array<{ url: string; body: any }> = [];
    globalThis.fetch = vi.fn(async (url: any, init?: any) => {
      capiCalls.push({
        url: String(url),
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      return new Response(JSON.stringify({ events_received: 1 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as any;

    try {
      const { encryptSecret, decryptSecret } = await import("@/lib/crypto-vault.server");
      const { dispatchServerSidePixelConversion } = await import(
        "@/services/omnichannel-attribution.server"
      );
      const storeId = "11111111-1111-4111-8111-111111111111";
      const { db, tables } = createInMemorySupabaseMock({
        integration_credentials: [
          {
            store_id: storeId,
            provider: "meta_pixel",
            is_active: true,
            secret_payload_encrypted: encryptSecret(
              JSON.stringify({ access_token: "OLD_TOKEN", test_event_code: "TEST999" }),
            ),
          },
        ],
      });

      const saved = await executePersistMetaSystemUserCredentials(db, {
        storeId,
        systemUserToken: "EAAG_TEST_FIXTURE_SYSTEM_TOKEN_99",
        adAccountId: "act_1234567890",
        pixelId: "987654321098765",
        capiAccessToken: "EAAG_TEST_FIXTURE_CAPI_TOKEN_77",
        verifiedAccountName: "Conta Oficial Teste",
      });

      expect(saved.ok).toBe(true);
      expect(saved.pixelId).toBe("987654321098765");

      // Coluna legada deve ficar nula (zero ciphertext em store_pixel_configs.meta_capi_token)
      expect(tables.store_pixel_configs).toHaveLength(1);
      expect(tables.store_pixel_configs[0].meta_pixel_id).toBe("987654321098765");
      expect(tables.store_pixel_configs[0].meta_capi_token).toBeNull();

      // Cofre meta_pixel deve conter access_token novo e preservar test_event_code existente
      const pixelCred = tables.integration_credentials.find(
        (r) => r.store_id === storeId && r.provider === "meta_pixel",
      );
      expect(pixelCred).toBeTruthy();
      const dec = JSON.parse(decryptSecret(pixelCred.secret_payload_encrypted));
      expect(dec.access_token).toBe("EAAG_TEST_FIXTURE_CAPI_TOKEN_77");
      expect(dec.test_event_code).toBe("TEST999");

      // Disparo CAPI deve enviar o token descriptografado e o test_event_code preservado
      const res = await dispatchServerSidePixelConversion(db, {
        storeId,
        eventName: "CompleteRegistration",
        eventId: "evt_vault_capi_01",
        eventSource: "whatsapp_group_join",
        phone: "554999991111",
      });
      expect(res.sent).toBe(true);
      expect(capiCalls).toHaveLength(1);
      expect(capiCalls[0].url).toContain("access_token=EAAG_TEST_FIXTURE_CAPI_TOKEN_77");
      expect(capiCalls[0].body.test_event_code).toBe("TEST999");

      // Prova defensiva para linha legada ja gravada com ciphertext direto em store_pixel_configs.meta_capi_token
      const legacyStoreId = "99999999-9999-4999-8999-999999999999";
      const legacyMock = createInMemorySupabaseMock({
        store_pixel_configs: [
          {
            store_id: legacyStoreId,
            meta_pixel_id: "555444333222111",
            meta_capi_token: encryptSecret("EAAG_LEGACY_ENCRYPTED_TOKEN"),
          },
        ],
      });
      const legacyRes = await dispatchServerSidePixelConversion(legacyMock.db, {
        storeId: legacyStoreId,
        eventName: "Lead",
        eventId: "evt_legacy_enc_01",
        eventSource: "meta_leadgen",
        phone: "554999993333",
      });
      expect(legacyRes.sent).toBe(true);
      expect(capiCalls[1].url).toContain("access_token=EAAG_LEGACY_ENCRYPTED_TOKEN");
      expect(capiCalls[1].url).not.toMatch(/access_token=[0-9a-f]{24}:[0-9a-f]{32}:/i);
    } finally {
      if (prevKey === undefined) delete process.env.VAULT_MASTER_KEY;
      else process.env.VAULT_MASTER_KEY = prevKey;
    }
  });

  it("P1a: persistOperationalAnomaliesForStore persists alerts idempotently per day and notifies only managers", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const { db, tables } = createInMemorySupabaseMock({
      system_audit_logs: [],
      audit_logs: [],
      notifications: [],
      workspace_members: [
        { store_id: storeId, profile_id: "owner_1", role: "owner" },
        { store_id: storeId, profile_id: "manager_1", role: "manager" },
        { store_id: storeId, profile_id: "seller_1", role: "staff" },
      ],
    });

    const anomalies = [
      {
        code: "churn_d1_high" as const,
        severity: "critical" as const,
        title: "Saída rápida acima do normal",
        detail: "38% dos membros saíram em menos de 24h.",
        metricValue: 38,
        thresholdValue: 20,
      },
      {
        code: "roas_below_breakeven" as const,
        severity: "warning" as const,
        title: "ROAS abaixo do ponto de equilíbrio",
        detail: "ROAS atual em 0.72x com gasto ativo.",
        metricValue: 0.72,
        thresholdValue: 1,
      },
    ];
    const fixedDate = new Date("2026-12-08T09:00:00.000Z");

    const first = await persistOperationalAnomaliesForStore(db, {
      storeId,
      anomalies,
      source: "cron_global_twice_daily",
      now: fixedDate,
    });
    expect(first.persistedCount).toBe(2);
    expect(first.skippedDuplicates).toBe(0);
    expect(first.notifiedManagers).toBe(4); // 2 anomalies x 2 managers (excludes staff)
    expect(tables.system_audit_logs).toHaveLength(2);
    expect(tables.system_audit_logs[0].severity).toBe("ERROR");
    expect(tables.system_audit_logs[1].severity).toBe("WARN");
    expect(tables.audit_logs).toHaveLength(2);
    expect(tables.notifications.every((n) => n.user_id !== "seller_1")).toBe(true);

    // Reexecucao no mesmo dia nao duplica alertas nem notificacoes
    const second = await persistOperationalAnomaliesForStore(db, {
      storeId,
      anomalies,
      source: "cron_global_twice_daily",
      now: new Date("2026-12-08T21:00:00.000Z"),
    });
    expect(second.persistedCount).toBe(0);
    expect(second.skippedDuplicates).toBe(2);
    expect(second.notifiedManagers).toBe(0);
    expect(tables.system_audit_logs).toHaveLength(2);
  });

  it("P1a: handleMetaAdsSyncCron rejects unauthenticated triggers with 401", async () => {
    const prevToken = process.env.WAESY_CRON_TOKEN;
    process.env.WAESY_CRON_TOKEN = "cron-secret-test-value-1234";
    try {
      const { handleMetaAdsSyncCron } = await import("@/routes/api.cron.meta-ads-sync");
      const res = await handleMetaAdsSyncCron(
        new Request("https://waesy.com.br/api/cron/meta-ads-sync", { method: "POST" }),
      );
      expect(res.status).toBe(401);
    } finally {
      if (prevToken === undefined) delete process.env.WAESY_CRON_TOKEN;
      else process.env.WAESY_CRON_TOKEN = prevToken;
    }
  });

  it("P1b: invokeExternalMcpToolForUser enforces store_id tenant isolation even for the same user", async () => {
    const { invokeExternalMcpToolForUser } = await import("@/services/mcp-connectors.functions");
    const storeA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const storeB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const userId = "user_multi_store";

    const { db } = createInMemorySupabaseMock({
      ai_mcp_servers: [
        {
          id: "srv_b",
          user_id: userId,
          store_id: storeB,
          slug: "meta-ads-oficial",
          name: "Meta Ads Loja B",
          endpoint_url: "https://mcp.facebook.com/ads",
          transport: "streamable_http",
          auth_type: "none",
          is_active: true,
        },
        {
          id: "srv_foreign_personal",
          user_id: "other_user",
          store_id: null,
          slug: "personal-meta",
          name: "Pessoal Outro Usuario",
          endpoint_url: "https://mcp.facebook.com/ads",
          transport: "streamable_http",
          auth_type: "none",
          is_active: true,
        },
      ],
    });

    // Mesmo usuario, mas operando na Loja A tentando chamar conector da Loja B -> BLOQUEADO
    const crossTenantRes = await invokeExternalMcpToolForUser(
      userId,
      "mcp_ext:meta-ads-oficial:get_insights",
      {},
      { storeId: storeA, db },
    );
    expect(crossTenantRes.status).toBe("error");
    expect(crossTenantRes.content[0].text).toContain("não pertence à loja ativa");

    // Conector pessoal (store_id=null) de outro usuario -> BLOQUEADO
    const foreignPersonalRes = await invokeExternalMcpToolForUser(
      userId,
      "mcp_ext:personal-meta:get_insights",
      {},
      { storeId: storeA, db },
    );
    expect(foreignPersonalRes.status).toBe("error");
    expect(foreignPersonalRes.content[0].text).toContain("não pertence à loja ativa");

    // Prova positiva: operando na Loja B com conector da Loja B -> AUTORIZADO e executado
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: { content: [{ type: "text", text: "insights_loja_b_ok" }] },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as any;
    const sameStoreRes = await invokeExternalMcpToolForUser(
      userId,
      "mcp_ext:meta-ads-oficial:get_insights",
      { date_preset: "last_7d" },
      { storeId: storeB, db },
    );
    expect(sameStoreRes.status).toBe("success");
    expect(sameStoreRes.content[0].text).toContain("insights_loja_b_ok");
  });
});
