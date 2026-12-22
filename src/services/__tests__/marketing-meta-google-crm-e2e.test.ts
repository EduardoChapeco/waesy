import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/lib/crypto-vault.server";
import {
  buildGoogleAdsHeaders,
  dispatchGoogleDataManagerConversion,
  GOOGLE_ADS_API_VERSION,
  META_GRAPH_API_VERSION,
  resolveMarketingCredentials,
  subscribeMetaPageLeadgenWebhook,
  syncB2bOnboardingFunnelEvent,
} from "@/services/marketing-credentials.server";
import {
  enrollLeadInMatchingWorkflows,
  processDueCadencesAndFollowUpsAndOutbox,
  stopActiveCadencesForContact,
} from "@/services/marketing-cadence.server";

function createInMemorySupabase(initialTables: Record<string, any[]> = {}) {
  const tables: Record<string, any[]> = {};
  for (const [k, rows] of Object.entries(initialTables)) {
    tables[k] = rows.map((r) => ({ ...r }));
  }

  const ensureTable = (name: string) => {
    if (!tables[name]) tables[name] = [];
    return tables[name];
  };

  const makeBuilder = (tableName: string) => {
    let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let payload: any = null;
    let headMode = false;
    let countMode = false;
    const filters: Array<(row: any) => boolean> = [];

    const matchesAll = (row: any) => filters.every((fn) => fn(row));

    const execute = async () => {
      const rows = ensureTable(tableName);
      if (op === "insert" || op === "upsert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: any[] = [];
        for (const item of items) {
          const id = item.id || `id_${tableName}_${rows.length + 1}`;
          const existingIdx = rows.findIndex(
            (r) =>
              (item.id && r.id === item.id) ||
              (tableName === "whatsapp_outbox" && r.store_id === item.store_id && r.idempotency_key === item.idempotency_key) ||
              (tableName === "marketing_conversion_outbox" &&
                r.store_id === item.store_id &&
                r.target_channel === item.target_channel &&
                r.event_id === item.event_id),
          );
          const nextRow = { id, created_at: new Date().toISOString(), ...item };
          if (existingIdx >= 0 && op === "upsert") {
            rows[existingIdx] = { ...rows[existingIdx], ...nextRow, id: rows[existingIdx].id };
            inserted.push(rows[existingIdx]);
          } else {
            rows.push(nextRow);
            inserted.push(nextRow);
          }
        }
        return { data: Array.isArray(payload) ? inserted : inserted[0], error: null, count: inserted.length };
      }

      if (op === "update") {
        const updated: any[] = [];
        for (let i = 0; i < rows.length; i++) {
          if (matchesAll(rows[i])) {
            rows[i] = { ...rows[i], ...payload };
            updated.push(rows[i]);
          }
        }
        return { data: updated, error: null, count: updated.length };
      }

      if (op === "delete") {
        const kept = rows.filter((r) => !matchesAll(r));
        const deletedCount = rows.length - kept.length;
        tables[tableName] = kept;
        return { data: null, error: null, count: deletedCount };
      }

      const matched = rows.filter(matchesAll);
      return {
        data: headMode ? null : matched,
        error: null,
        count: countMode ? matched.length : undefined,
      };
    };

    const builder: any = {
      select(_cols?: string, opts?: { count?: string; head?: boolean }) {
        if (opts?.head) headMode = true;
        if (opts?.count) countMode = true;
        return builder;
      },
      insert(val: any) {
        op = "insert";
        payload = val;
        return builder;
      },
      update(val: any) {
        op = "update";
        payload = val;
        return builder;
      },
      upsert(val: any) {
        op = "upsert";
        payload = val;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      eq(col: string, val: any) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      neq(col: string, val: any) {
        filters.push((r) => r[col] !== val);
        return builder;
      },
      in(col: string, vals: any[]) {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      is(col: string, val: any) {
        filters.push((r) => (val === null ? r[col] === null || r[col] === undefined : r[col] === val));
        return builder;
      },
      not(col: string, operator: string, val: any) {
        if (operator === "is" && val === null) {
          filters.push((r) => r[col] !== null && r[col] !== undefined);
        }
        return builder;
      },
      lte(col: string, val: any) {
        filters.push((r) => r[col] !== null && r[col] !== undefined && String(r[col]) <= String(val));
        return builder;
      },
      gt(col: string, val: any) {
        filters.push((r) => r[col] !== null && r[col] !== undefined && String(r[col]) > String(val));
        return builder;
      },
      or(_expr: string) {
        return builder;
      },
      order() {
        return builder;
      },
      limit() {
        return builder;
      },
      async maybeSingle() {
        const res = await execute();
        const row = Array.isArray(res.data) ? res.data[0] || null : res.data || null;
        return { data: row, error: res.error };
      },
      async single() {
        const res = await execute();
        const row = Array.isArray(res.data) ? res.data[0] || null : res.data || null;
        return { data: row, error: row ? null : { message: "Row not found" } };
      },
      then(onFulfilled: any, onRejected?: any) {
        return execute().then(onFulfilled, onRejected);
      },
    };
    return builder;
  };

  return {
    tables,
    from: (name: string) => makeBuilder(name),
  };
}

describe("Marketing Meta v22.0 + Google Ads v19 / Data Manager v1 + CRM Cadences E2E", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("resolves credentials strictly with Store BYOK overriding Platform Master and formats MCC headers", async () => {
    expect(META_GRAPH_API_VERSION).toBe("v22.0");
    expect(GOOGLE_ADS_API_VERSION).toBe("v26");

    const rootStoreId = "00000000-0000-4000-8000-000000000001";
    const tenantStoreId = "00000000-0000-4000-8000-000000000002";

    const db = createInMemorySupabase({
      stores: [
        {
          id: rootStoreId,
          slug: "waesy-root",
          is_platform_root: true,
          settings: {
            integrations: {
              meta_app_id: "master_app_111",
              meta_app_secret_encrypted: encryptSecret("master_secret_aaa"),
              google_client_id: "master_google_client",
              google_client_secret_encrypted: encryptSecret("master_google_secret"),
            },
            global_ad_network: {
              google_developer_token_encrypted: encryptSecret("master_dev_tok"),
            },
          },
        },
        {
          id: tenantStoreId,
          slug: "agencia-turismo",
          settings: {},
        },
      ],
      integration_credentials: [
        {
          store_id: tenantStoreId,
          provider: "meta_ads",
          is_active: true,
          public_metadata: { app_id: "tenant_byok_app_999", page_id: "page_777" },
          secret_payload_encrypted: encryptSecret(
            JSON.stringify({
              app_secret: "tenant_byok_secret_zzz",
              verify_token: "verify_tenant_123",
              system_user_token: "EAAB_TENANT_SYS_TOKEN",
            }),
          ),
        },
        {
          store_id: tenantStoreId,
          provider: "google_ads",
          is_active: true,
          public_metadata: {
            customer_id: "999-888-7777",
            login_customer_id: "111-222-3333",
            conversion_action_id: "conv_act_555",
          },
          secret_payload_encrypted: encryptSecret(
            JSON.stringify({
              developer_token: "tenant_dev_tok_xyz",
            }),
          ),
        },
      ],
      store_pixel_configs: [
        {
          store_id: tenantStoreId,
          meta_pixel_id: "123456789012345",
          meta_capi_token: "EAAB_CAPI_DIRECT",
        },
      ],
    });

    const resolved = await resolveMarketingCredentials(db, tenantStoreId);
    expect(resolved.meta.source).toBe("store_byok");
    expect(resolved.meta.appId).toBe("tenant_byok_app_999");
    expect(resolved.meta.appSecret).toBe("tenant_byok_secret_zzz");
    expect(resolved.meta.webhookVerifyToken).toBe("verify_tenant_123");
    expect(resolved.meta.systemUserAccessToken).toBe("EAAB_TENANT_SYS_TOKEN");
    expect(resolved.meta.pageId).toBe("page_777");
    expect(resolved.meta.pixelId).toBe("123456789012345");
    expect(resolved.meta.capiAccessToken).toBe("EAAB_CAPI_DIRECT");

    expect(resolved.google.source).toBe("store_byok");
    expect(resolved.google.developerToken).toBe("tenant_dev_tok_xyz");
    expect(resolved.google.loginCustomerId).toBe("111-222-3333");
    expect(resolved.google.customerId).toBe("999-888-7777");
    expect(resolved.google.conversionActionId).toBe("conv_act_555");
    // Client ID falls back to Master when Tenant didn't set a custom OAuth app
    expect(resolved.google.clientId).toBe("master_google_client");

    const gHeaders = buildGoogleAdsHeaders({
      accessToken: "ya29.test_token",
      developerToken: resolved.google.developerToken,
      loginCustomerId: resolved.google.loginCustomerId,
    });
    expect(gHeaders["login-customer-id"]).toBe("1112223333");
    expect(gHeaders["developer-token"]).toBe("tenant_dev_tok_xyz");
  });

  it("subscribes Meta Page to leadgen webhooks on Graph API v22.0 and dispatches Google Data Manager v1 with Consent Mode v2", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: any, init?: any) => {
      const url = String(input);
      if (url.includes("subscribed_apps")) {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      if (url.includes("datamanager.googleapis.com/v1/events:ingest")) {
        const parsed = JSON.parse(String(init?.body || "{}"));
        expect(parsed.consent).toEqual({
          adUserData: "GRANTED",
          adPersonalization: "GRANTED",
        });
        expect(parsed.validateOnly).toBe(true);
        expect(parsed.events[0].adIdentifiers.gclid).toBe("EAIaIQobChMI_test_gclid");
        expect(parsed.events[0].userData.userIdentifiers.length).toBeGreaterThanOrEqual(2);
        return new Response(JSON.stringify({ requestId: "gdm_req_1" }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });

    const subRes = await subscribeMetaPageLeadgenWebhook({
      pageId: "1029384756",
      pageAccessToken: "EAAB_PAGE_TOK",
    });
    expect(subRes.subscribed).toBe(true);
    expect(String(fetchSpy.mock.calls[0][0])).toContain("https://graph.facebook.com/v22.0/1029384756/subscribed_apps");

    const storeId = "00000000-0000-4000-8000-000000000003";
    const db = createInMemorySupabase({
      stores: [{ id: storeId, slug: "loja-gdm", settings: {} }],
      store_ad_accounts: [
        {
          store_id: storeId,
          platform: "google_ads",
          account_id: "123-456-7890",
          oauth_access_token: encryptSecret("ya29.valid_access_token"),
          conversion_action_id: "987654321",
          status: "connected",
        },
      ],
      store_pixel_configs: [
        {
          store_id: storeId,
          google_ads_conversion_action_id: "987654321",
        },
      ],
    });

    const dmRes = await dispatchGoogleDataManagerConversion({
      db,
      storeId,
      eventId: "conv_lead_001",
      conversionValue: 450,
      currency: "BRL",
      gclid: "EAIaIQobChMI_test_gclid",
      email: "Maria@Cliente.com.br",
      phone: "(49) 99911-2233",
      consentGranted: true,
      validateOnly: true,
    });
    expect(dmRes.sent).toBe(true);
    expect(dmRes.status).toBe("validated");
  });

  it("enrolls leads in nurture cadences, stops immediately on reply/conversion, alerts overdue follow-ups, and retries failed CAPI outbox", async () => {
    const storeId = "00000000-0000-4000-8000-000000000010";
    const sellerId = "00000000-0000-4000-8000-000000000099";
    const leadId = "00000000-0000-4000-8000-000000000055";

    const db = createInMemorySupabase({
      stores: [{ id: storeId, name: "Excelência Tour", slug: "excelencia-tour", settings: {} }],
      whatsapp_channel_instances: [
        { id: "inst_1", store_id: storeId, provider: "evolution_api", status: "connected" },
      ],
      store_workflows: [
        {
          id: "wf_welcome_cadence",
          store_id: storeId,
          title: "Cadência Lead Meta D+0 e D+1",
          channel: "whatsapp",
          status: "active",
          trigger_type: "lead_created",
          entry_conditions: { trigger_event: "lead_created" },
          nodes: [
            { id: "t1", type: "trigger", config: { event: "lead_created" } },
            { id: "a1", type: "action", title: "Boas-vindas imediata", config: { delay: "0s", message: "Olá {{nome_cliente}}, aqui é da {{loja}}!" } },
            { id: "a2", type: "action", title: "Follow-up D+1", config: { delay: "24h", message: "Oi {{nome_cliente}}, conseguiu ver nossa proposta?" } },
          ],
        },
      ],
      leads_crm: [
        {
          id: leadId,
          store_id: storeId,
          full_name: "Carlos Viajante",
          phone: "+5549999887766",
          status: "contacted",
          assigned_to: sellerId,
          follow_up_at: new Date(Date.now() - 3600_000).toISOString(),
          follow_up_notified_at: null,
          closed_at: null,
        },
      ],
      store_pixel_configs: [
        {
          store_id: storeId,
          meta_pixel_id: "555666777888",
          meta_capi_token: "EAAB_CAPI_RETRY_TOK",
        },
      ],
      marketing_conversion_outbox: [
        {
          id: "outbox_1",
          store_id: storeId,
          lead_id: leadId,
          event_id: "crm_qual_55",
          event_name: "QualifiedLead",
          target_channel: "meta_capi",
          status: "failed",
          attempts: 1,
          max_attempts: 5,
          next_attempt_at: new Date(Date.now() - 10_000).toISOString(),
          payload: {
            stage: "qualified",
            value: 1500,
            email: "carlos@viajante.com.br",
            phone: "+5549999887766",
            metaLeadgenId: "9988776655443322",
          },
        },
      ],
    });

    // 1. Enroll lead on lead_created -> Step 0 executes immediately into whatsapp_outbox, Step 1 stays active for D+1
    const enrollRes = await enrollLeadInMatchingWorkflows(db, {
      storeId,
      triggerType: "lead_created",
      leadId,
      recipientPhone: "49999887766",
      recipientName: "Carlos Viajante",
    });
    expect(enrollRes.enrolledCount).toBe(1);
    expect(db.tables.whatsapp_outbox.length).toBe(1);
    expect(db.tables.whatsapp_outbox[0].payload.text).toBe("Olá Carlos Viajante, aqui é da Excelência Tour!");
    expect(db.tables.crm_cadence_enrollments[0].status).toBe("active");
    expect(db.tables.crm_cadence_enrollments[0].current_step_index).toBe(1);
    expect(db.tables.crm_cadence_enrollments[0].recipient_name).toBe("Carlos Viajante");
    expect(db.tables.crm_cadence_enrollments[0].last_step_at).toBeTruthy();

    // 2. Customer replies on WhatsApp -> active cadence stops immediately!
    const stopRes = await stopActiveCadencesForContact(db, {
      storeId,
      phone: "+5549999887766",
      reason: "stopped_by_reply",
    });
    expect(stopRes.stoppedCount).toBeGreaterThanOrEqual(1);
    expect(db.tables.crm_cadence_enrollments[0].status).toBe("stopped_by_reply");
    expect(db.tables.crm_cadence_enrollments[0].stopped_reason).toBe("stopped_by_reply");

    // 3. Cron tick sends overdue follow_up_at notification to assigned salesperson and retries failed CAPI outbox!
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ events_received: 1 }), { status: 200 }),
    );

    const tickRes = await processDueCadencesAndFollowUpsAndOutbox(db, { storeId });
    expect(tickRes.followUpAlertsSent).toBe(1);
    expect(db.tables.notifications.length).toBe(1);
    expect(db.tables.notifications[0].user_id).toBe(sellerId);
    expect(db.tables.leads_crm[0].follow_up_notified_at).toBeTruthy();

    expect(tickRes.outboxRetried).toBe(1);
    expect(tickRes.outboxDelivered).toBe(1);
    expect(db.tables.marketing_conversion_outbox[0].status).toBe("delivered");
  });

  it("tracks B2B Commercial Onboarding stages from /home founder lead to Workspace Created and Paid Subscriber with attribution intact", async () => {
    const rootStoreId = "00000000-0000-4000-8000-000000000001";
    const createdStoreId = "00000000-0000-4000-8000-000000000077";
    const db = createInMemorySupabase({
      stores: [
        { id: rootStoreId, slug: "waesy-root", is_platform_root: true, settings: {} },
      ],
      launch_leads: [],
    });

    const step1 = await syncB2bOnboardingFunnelEvent({
      db,
      stage: "lead_captured",
      name: "Ana Lojista",
      companyName: "Boutique Ana",
      whatsapp: "(49) 98877-6655",
      cnpj: "12.345.678/0001-90",
      attribution: {
        utmSource: "meta_ads",
        utmCampaign: "b2b_lancamento_2027",
        fbclid: "IwAR_b2b_click_123",
      },
    });
    expect(step1.launchLeadId).toBeTruthy();
    expect(db.tables.launch_leads[0].pipeline_stage).toBe("lead_captured");
    expect(db.tables.launch_leads[0].utm_campaign).toBe("b2b_lancamento_2027");

    // Same merchant completes /onboarding/empresa -> matches by CNPJ/phone, links store_id, advances to workspace_created
    await syncB2bOnboardingFunnelEvent({
      db,
      stage: "workspace_created",
      storeId: createdStoreId,
      name: "Ana Lojista",
      companyName: "Boutique Ana",
      whatsapp: "49988776655",
      cnpj: "12345678000190",
      niche: "retail",
      planTier: "pro",
      onboardingProgress: 25,
    });
    expect(db.tables.launch_leads.length).toBe(1);
    expect(db.tables.launch_leads[0].store_id).toBe(createdStoreId);
    expect(db.tables.launch_leads[0].pipeline_stage).toBe("workspace_created");
    expect(db.tables.launch_leads[0].fbclid).toBe("IwAR_b2b_click_123");

    // Completes 100% onboarding and upgrades to Paid Subscriber
    await syncB2bOnboardingFunnelEvent({
      db,
      stage: "paid_subscriber",
      storeId: createdStoreId,
      estimatedMrrCents: 29700,
      onboardingProgress: 100,
    });
    expect(db.tables.launch_leads[0].pipeline_stage).toBe("paid_subscriber");
    expect(db.tables.launch_leads[0].status).toBe("converted");
    expect(db.tables.launch_leads[0].estimated_mrr_cents).toBe(29700);
  });

  it("supports Google Ads API v26 without developer-token and declares EU political advertising", () => {
    expect(GOOGLE_ADS_API_VERSION).toBe("v26");

    const headersWithoutDevToken = buildGoogleAdsHeaders({
      accessToken: "ya29.oauth_only",
      loginCustomerId: "111-222-3333",
    });
    expect(headersWithoutDevToken.Authorization).toBe("Bearer ya29.oauth_only");
    expect(headersWithoutDevToken["login-customer-id"]).toBe("1112223333");
    expect(headersWithoutDevToken["developer-token"]).toBeUndefined();

    const headersWithLegacyDevToken = buildGoogleAdsHeaders({
      accessToken: "ya29.oauth_legacy",
      developerToken: "legacy_dev_tok",
    });
    expect(headersWithLegacyDevToken["developer-token"]).toBe("legacy_dev_tok");

    const root = process.cwd();
    const adsContent = fs.readFileSync(path.resolve(root, "src/services/ads.functions.ts"), "utf8");
    const callbackContent = fs.readFileSync(path.resolve(root, "src/routes/api.auth.ads.callback.ts"), "utf8");
    const vaultContent = fs.readFileSync(path.resolve(root, "src/services/marketing-vault.functions.ts"), "utf8");

    expect(adsContent).not.toContain("googleads.googleapis.com/v17/");
    expect(adsContent).not.toContain("googleads.googleapis.com/v19/");
    expect(adsContent).not.toContain("if (cleanCustomerId && devToken)");
    expect(adsContent).toContain('containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING"');

    expect(callbackContent).not.toContain("if (devToken)");
    expect(vaultContent).not.toContain("!creds.google.developerToken ||");
  });
});
