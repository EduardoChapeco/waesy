/**
 * meta-dual-plane.functions.ts — BFF Unificado Meta Ads (Plano Tempo Real + Conector Remoto)
 *
 * Centraliza:
 * 1. Diagnostico simultaneo dos dois planos: API Oficial/CAPI/System Token e Conector Remoto (OAuth 2.1).
 * 2. Motor de Unit Economics de grupos WhatsApp, vendas assistidas por vendedor e LTV/Churn.
 * 3. Provisionamento cifrado de System User Token permanente no cofre da loja.
 * 4. Sincronizacao de Publicos Personalizados (exclusao de churn D1, retidos D14 e compradores LTV).
 * 5. Agendamento de rotina recorrente de verificacao e alertas de anomalia.
 */

import { createHash } from "node:crypto";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, MANAGER_ROLES, STAFF_ROLES } from "@/lib/server-access";
import { cleanApiKey, decryptSecret, encryptSecret, maskSecret } from "@/lib/crypto-vault.server";
import { META_ADS_OFFICIAL_MCP_ENDPOINT } from "@/lib/ai/mcp-client";
import {
  computeGroupCohortUnitEconomics,
  type DailyAdMetricInput,
  type GroupCohortUnitEconomicsDTO,
  type GroupMemberStateInput,
  type GroupMembershipEventInput,
  type LeadSummaryInput,
  type OperationalAnomalyDTO,
  type SaleEventInput,
} from "@/lib/meta-ads-unit-economics";
import { digitsOnly } from "@/services/omnichannel-attribution.server";

export type RetentionAudienceType =
  | "churn_d1_exclusion"
  | "retained_d14_seed"
  | "buyers_high_ltv_seed"
  | "group_active_members";

export interface MetaDualPlaneStatusDTO {
  directApi: {
    connected: boolean;
    hasSystemUserToken: boolean;
    hasOAuthToken: boolean;
    adAccountId: string | null;
    pixelId: string | null;
    hasCapiToken: boolean;
    source: string;
    lastSyncedAt: string | null;
    dailyRowsCount: number;
  };
  remoteConnector: {
    connected: boolean;
    serverId: string | null;
    serverSlug: string | null;
    endpointUrl: string;
    authType: string | null;
    toolCount: number;
    toolsPreview: Array<{ name: string; description: string }>;
    healthStatus: string;
    tokenExpiresAt: string | null;
    lastSyncedAt: string | null;
    lastError: string | null;
  };
  scheduledMonitoring: {
    enabled: boolean;
    taskId: string | null;
    cronExpression: string | null;
    lastRunAt: string | null;
    nextRunAt: string | null;
  };
}

export interface RecentGroupLifecycleEventDTO {
  id: string;
  groupId: string | null;
  groupSubject: string;
  eventType: string;
  phoneMasked: string;
  attributedCampaignId: string | null;
  attributionConfidence: string;
  capiDispatched: boolean;
  tenureSeconds: number | null;
  purchasedBeforeLeave: boolean;
  occurredAt: string;
}

export interface AudienceSyncLogDTO {
  id: string;
  audienceType: RetentionAudienceType;
  audienceName: string;
  externalAudienceId: string | null;
  recordsHashed: number;
  status: string;
  errorMessage: string | null;
  syncedAt: string;
}

export interface MetaDualPlaneDashboardDTO {
  storeId: string;
  windowDays: number;
  status: MetaDualPlaneStatusDTO;
  unitEconomics: GroupCohortUnitEconomicsDTO;
  recentGroupEvents: RecentGroupLifecycleEventDTO[];
  audienceLogs: AudienceSyncLogDTO[];
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

function maskPhoneSafe(phone: string | null | undefined): string {
  const digits = digitsOnly(phone);
  if (digits.length < 6) return "—";
  return `${digits.slice(0, 4)}****${digits.slice(-2)}`;
}

/**
 * Helper server-side SSOT consumido tanto pela UI quanto pelo registro interno de ferramentas e cron.
 */
export async function executeComputeStoreMetaDualPlaneDashboard(
  dbInput: ReturnType<typeof getServerClient> | undefined,
  storeId: string,
  userId?: string | null,
  windowDays = 90,
): Promise<MetaDualPlaneDashboardDTO> {
  const db = dbInput || getServerClient();
  const safeDays = Math.max(7, Math.min(365, Number(windowDays) || 90));
  const sinceIso = new Date(Date.now() - safeDays * 86_400_000).toISOString();
  const sinceDate = sinceIso.slice(0, 10);

  const { resolveMarketingCredentials } = await import("@/services/marketing-credentials.server");
  const creds = await resolveMarketingCredentials(db, storeId).catch(() => null);

  const [
    dailyRes,
    campaignsRes,
    membersRes,
    eventsRes,
    groupsRes,
    leadsRes,
    ordersRes,
    tripsRes,
    proposalsRes,
    staffRes,
    mcpRes,
    scheduleRes,
    audienceLogsRes,
  ] = await Promise.all([
    (db.from("store_ad_daily_metrics") as any)
      .select("metric_date, external_campaign_id, campaign_name, external_adset_id, external_ad_id, ad_name, spend_cents, impressions, clicks, leads_count, frequency, synced_at")
      .eq("store_id", storeId)
      .gte("metric_date", sinceDate)
      .order("metric_date", { ascending: false })
      .limit(1000)
      .then((r: any) => r, () => ({ data: [] })),
    (db.from("store_ad_campaigns") as any)
      .select("id, name, title, external_campaign_id, spend_cents, impressions, clicks, leads_count, last_synced_at, updated_at, metadata")
      .eq("store_id", storeId)
      .eq("channel", "meta_ads")
      .limit(200)
      .then((r: any) => r, () => ({ data: [] })),
    (db.from("whatsapp_group_members") as any)
      .select("id, group_id, participant_jid, phone_digits, status, joined_at, left_at, lead_id, customer_id, attributed_campaign_id, attributed_ad_id, lifetime_revenue_cents")
      .eq("store_id", storeId)
      .limit(2000)
      .then((r: any) => r, () => ({ data: [] })),
    (db.from("whatsapp_group_membership_events") as any)
      .select("id, group_id, group_jid, group_subject, participant_jid, phone_e164, phone_digits, event_type, lead_id, customer_id, attributed_campaign_id, attributed_ad_id, attribution_confidence, tenure_seconds, purchased_before_leave, revenue_cents_at_event, capi_dispatched, occurred_at")
      .eq("store_id", storeId)
      .gte("occurred_at", sinceIso)
      .order("occurred_at", { ascending: false })
      .limit(1000)
      .then((r: any) => r, () => ({ data: [] })),
    db
      .from("whatsapp_groups_directory")
      .select("id, subject")
      .eq("store_id", storeId)
      .limit(200)
      .then((r) => r, () => ({ data: [] })),
    db
      .from("leads_crm")
      .select("id, customer_id, phone, assigned_to, status, estimated_value_cents, custom_fields, created_at")
      .eq("store_id", storeId)
      .gte("created_at", sinceIso)
      .limit(1500)
      .then((r) => r, () => ({ data: [] })),
    db
      .from("orders")
      .select("id, total_cents, created_at, customer_id, attributed_campaign_id, utm_campaign")
      .eq("store_id", storeId)
      .gte("created_at", sinceIso)
      .in("status", ["paid", "delivered", "completed", "shipped"])
      .limit(1500)
      .then((r) => r, () => ({ data: [] })),
    db
      .from("tourism_trips")
      .select("id, total_cents, created_at, customer_id, proposal_id, seller_id")
      .eq("store_id", storeId)
      .gte("created_at", sinceIso)
      .in("status", ["confirmed", "active", "completed", "paid"])
      .limit(1000)
      .then((r) => r, () => ({ data: [] })),
    db
      .from("travel_proposals")
      .select("id, customer_id, lead_id, created_at, approved_at, pricing, seller_id, status, canonical_status, acceptance_status")
      .eq("store_id", storeId)
      .gte("created_at", sinceIso)
      .limit(1000)
      .then((r) => r, () => ({ data: [] })),
    db
      .from("workspace_members")
      .select("profile_id, profiles(full_name)")
      .eq("store_id", storeId)
      .limit(100)
      .then((r) => r, () => ({ data: [] })),
    (db.from("ai_mcp_servers") as any)
      .select("id, slug, store_id, user_id, endpoint_url, auth_type, key_hint, token_expires_at, tool_count, tools_manifest, health_status, last_synced_at, last_error, is_active")
      .ilike("endpoint_url", "%mcp.facebook.com%")
      .or(userId ? `store_id.eq.${storeId},and(store_id.is.null,user_id.eq.${userId})` : `store_id.eq.${storeId}`)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then((r: any) => r, () => ({ data: null })),
    (db.from("ai_scheduled_tasks") as any)
      .select("id, cron_expression, is_active, last_run_at, next_run_at")
      .eq("workspace_id", storeId)
      .eq("task_type", "meta_dual_plane_monitor")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then((r: any) => r, () => ({ data: null })),
    (db.from("meta_audience_sync_logs") as any)
      .select("id, audience_type, audience_name, external_audience_id, records_hashed, status, error_message, synced_at")
      .eq("store_id", storeId)
      .order("synced_at", { ascending: false })
      .limit(12)
      .then((r: any) => r, () => ({ data: [] })),
  ]);

  const groupSubjectById = new Map<string, string>();
  for (const g of (groupsRes.data || []) as any[]) {
    if (g?.id) groupSubjectById.set(String(g.id), String(g.subject || "Grupo WhatsApp"));
  }

  const sellerNameById = new Map<string, string>();
  for (const s of (staffRes.data || []) as any[]) {
    if (s?.profile_id) {
      const fullName = Array.isArray(s.profiles) ? s.profiles[0]?.full_name : s.profiles?.full_name;
      if (fullName) sellerNameById.set(String(s.profile_id), String(fullName));
    }
  }

  // Metricas diarias (ou fallback honesto das campanhas sincronizadas caso ainda sem linhas diarias)
  const rawDaily = (dailyRes?.data || []) as any[];
  const rawCampaigns = (campaignsRes?.data || []) as any[];
  const dailyMetrics: DailyAdMetricInput[] =
    rawDaily.length > 0
      ? rawDaily.map((d) => ({
          metricDate: String(d.metric_date),
          campaignId: String(d.external_campaign_id),
          campaignName: d.campaign_name ? String(d.campaign_name) : null,
          adsetId: d.external_adset_id ? String(d.external_adset_id) : null,
          adId: d.external_ad_id ? String(d.external_ad_id) : null,
          adName: d.ad_name ? String(d.ad_name) : null,
          spendCents: Number(d.spend_cents || 0),
          impressions: Number(d.impressions || 0),
          clicks: Number(d.clicks || 0),
          leadsCount: Number(d.leads_count || 0),
          frequency: d.frequency != null ? Number(d.frequency) : null,
        }))
      : rawCampaigns.map((c) => {
          const meta = (c.metadata && typeof c.metadata === "object" ? c.metadata : {}) as Record<string, any>;
          return {
            metricDate: String(c.last_synced_at || c.updated_at || new Date().toISOString()).slice(0, 10),
            campaignId: String(c.external_campaign_id || c.id),
            campaignName: String(c.name || c.title || c.external_campaign_id || "Campanha"),
            spendCents: Number(c.spend_cents ?? meta.spent_cents ?? 0) || 0,
            impressions: Number(c.impressions ?? meta.meta_impressions ?? 0) || 0,
            clicks: Number(c.clicks ?? meta.meta_clicks ?? 0) || 0,
            leadsCount: Number(c.leads_count ?? 0) || 0,
            frequency: null,
          };
        });

  const groupMembers: GroupMemberStateInput[] = ((membersRes?.data || []) as any[]).map((m) => ({
    groupId: String(m.group_id),
    groupSubject: groupSubjectById.get(String(m.group_id)) || "Grupo WhatsApp",
    participantJid: String(m.participant_jid),
    phoneDigits: m.phone_digits ? String(m.phone_digits) : null,
    status: (m.status || "active") as "active" | "left" | "removed",
    joinedAt: String(m.joined_at || new Date().toISOString()),
    leftAt: m.left_at ? String(m.left_at) : null,
    leadId: m.lead_id ? String(m.lead_id) : null,
    customerId: m.customer_id ? String(m.customer_id) : null,
    attributedCampaignId: m.attributed_campaign_id ? String(m.attributed_campaign_id) : null,
    attributedAdId: m.attributed_ad_id ? String(m.attributed_ad_id) : null,
    lifetimeRevenueCents: Number(m.lifetime_revenue_cents || 0),
  }));

  const rawEvents = (eventsRes?.data || []) as any[];
  const membershipEvents: GroupMembershipEventInput[] = rawEvents.map((ev) => ({
    id: String(ev.id),
    groupId: ev.group_id ? String(ev.group_id) : null,
    groupJid: ev.group_jid ? String(ev.group_jid) : null,
    groupSubject: ev.group_subject
      ? String(ev.group_subject)
      : ev.group_id
        ? groupSubjectById.get(String(ev.group_id)) || "Grupo WhatsApp"
        : "Grupo WhatsApp",
    phoneDigits: ev.phone_digits ? String(ev.phone_digits) : null,
    participantJid: ev.participant_jid ? String(ev.participant_jid) : null,
    eventType: ev.event_type,
    leadId: ev.lead_id ? String(ev.lead_id) : null,
    customerId: ev.customer_id ? String(ev.customer_id) : null,
    attributedCampaignId: ev.attributed_campaign_id ? String(ev.attributed_campaign_id) : null,
    attributedAdId: ev.attributed_ad_id ? String(ev.attributed_ad_id) : null,
    attributionConfidence: ev.attribution_confidence ? String(ev.attribution_confidence) : null,
    tenureSeconds: ev.tenure_seconds != null ? Number(ev.tenure_seconds) : null,
    purchasedBeforeLeave: Boolean(ev.purchased_before_leave),
    revenueCentsAtEvent: Number(ev.revenue_cents_at_event || 0),
    occurredAt: String(ev.occurred_at),
  }));

  const leadMapById = new Map<string, any>();
  const leads: LeadSummaryInput[] = ((leadsRes?.data || []) as any[]).map((l) => {
    leadMapById.set(String(l.id), l);
    const cf = (l.custom_fields && typeof l.custom_fields === "object" ? l.custom_fields : {}) as Record<string, any>;
    const attr = (cf.attribution && typeof cf.attribution === "object" ? cf.attribution : {}) as Record<string, any>;
    return {
      id: String(l.id),
      customerId: l.customer_id ? String(l.customer_id) : null,
      phoneDigits: l.phone ? digitsOnly(l.phone) : null,
      campaignId: String(cf.campaign_id || cf.meta_campaign_id || attr.campaign_id || attr.utm_campaign || "").trim() || null,
      adId: String(cf.ad_id || cf.meta_ad_id || attr.ad_id || "").trim() || null,
      groupId: String(cf.group_id || cf.group_membership?.group_id || "").trim() || null,
      createdAt: String(l.created_at),
    };
  });

  // Consolida vendas deduplicadas (pedidos + viagens + propostas aceitas + leads ganhos sem pedido/viagem)
  const sales: SaleEventInput[] = [];
  const tripProposalIds = new Set<string>();
  const coveredLeadIds = new Set<string>();

  for (const o of (ordersRes?.data || []) as any[]) {
    sales.push({
      id: `order:${o.id}`,
      amountCents: Math.max(0, Number(o.total_cents || 0)),
      occurredAt: String(o.created_at),
      customerId: o.customer_id ? String(o.customer_id) : null,
      campaignId: o.attributed_campaign_id ? String(o.attributed_campaign_id) : o.utm_campaign ? String(o.utm_campaign) : null,
      assistedChannel: "checkout",
    });
  }

  for (const tr of (tripsRes?.data || []) as any[]) {
    if (tr.proposal_id) tripProposalIds.add(String(tr.proposal_id));
    const sId = tr.seller_id ? String(tr.seller_id) : null;
    sales.push({
      id: `trip:${tr.id}`,
      amountCents: Math.max(0, Number(tr.total_cents || 0)),
      occurredAt: String(tr.created_at),
      customerId: tr.customer_id ? String(tr.customer_id) : null,
      sellerId: sId,
      sellerName: sId ? sellerNameById.get(sId) || null : null,
      assistedChannel: sId ? "seller_dm" : "crm",
    });
  }

  for (const p of (proposalsRes?.data || []) as any[]) {
    if (tripProposalIds.has(String(p.id))) continue;
    const st = String(p.canonical_status || p.acceptance_status || p.status || "").toLowerCase();
    if (!["accepted", "approved", "converted", "paid", "completed"].includes(st)) continue;
    const pricing = (p.pricing && typeof p.pricing === "object" ? p.pricing : {}) as Record<string, any>;
    const amountCents = Math.max(
      0,
      Number(pricing.total_cents || (pricing.total ? Math.round(Number(pricing.total) * 100) : 0)),
    );
    if (p.lead_id) coveredLeadIds.add(String(p.lead_id));
    const linkedLead = p.lead_id ? leadMapById.get(String(p.lead_id)) : null;
    const cf = (linkedLead?.custom_fields || {}) as Record<string, any>;
    const sId = p.seller_id ? String(p.seller_id) : linkedLead?.assigned_to ? String(linkedLead.assigned_to) : null;
    sales.push({
      id: `proposal:${p.id}`,
      amountCents,
      occurredAt: String(p.approved_at || p.created_at),
      customerId: p.customer_id ? String(p.customer_id) : linkedLead?.customer_id ? String(linkedLead.customer_id) : null,
      leadId: p.lead_id ? String(p.lead_id) : null,
      phoneDigits: linkedLead?.phone ? digitsOnly(linkedLead.phone) : null,
      groupId: cf.group_id || cf.group_membership?.group_id || null,
      sellerId: sId,
      sellerName: sId ? sellerNameById.get(sId) || null : null,
      assistedChannel: sId ? "seller_dm" : "crm",
    });
  }

  for (const l of (leadsRes?.data || []) as any[]) {
    if (coveredLeadIds.has(String(l.id))) continue;
    const st = String(l.status || "").toLowerCase();
    if (!["won", "converted", "ganho", "closed", "fechado"].includes(st)) continue;
    const amountCents = Math.max(0, Number(l.estimated_value_cents || 0));
    if (amountCents <= 0) continue;
    const cf = (l.custom_fields || {}) as Record<string, any>;
    const sId = l.assigned_to ? String(l.assigned_to) : null;
    sales.push({
      id: `lead:${l.id}`,
      amountCents,
      occurredAt: String(l.created_at),
      customerId: l.customer_id ? String(l.customer_id) : null,
      leadId: String(l.id),
      phoneDigits: l.phone ? digitsOnly(l.phone) : null,
      groupId: cf.group_id || cf.group_membership?.group_id || null,
      sellerId: sId,
      sellerName: sId ? sellerNameById.get(sId) || null : null,
      assistedChannel: sId ? "seller_dm" : "crm",
    });
  }

  const unitEconomics = computeGroupCohortUnitEconomics({
    dailyMetrics,
    membershipEvents,
    groupMembers,
    sales,
    leads,
  });

  const lastCampaignSync = rawCampaigns
    .map((c) => c.last_synced_at)
    .filter(Boolean)
    .sort()
    .pop() || null;

  const mcpRow = mcpRes?.data || null;
  const schedRow = scheduleRes?.data || null;

  const status: MetaDualPlaneStatusDTO = {
    directApi: {
      connected: Boolean(creds?.meta?.effectiveAccessToken && creds?.meta?.adAccountId),
      hasSystemUserToken: Boolean(creds?.meta?.systemUserAccessToken),
      hasOAuthToken: Boolean(creds?.meta?.oauthAccessToken),
      adAccountId: creds?.meta?.adAccountId || null,
      pixelId: creds?.meta?.pixelId || null,
      hasCapiToken: Boolean(creds?.meta?.capiAccessToken),
      source: creds?.meta?.source || "unconfigured",
      lastSyncedAt: rawDaily[0]?.synced_at || lastCampaignSync,
      dailyRowsCount: rawDaily.length,
    },
    remoteConnector: {
      connected: Boolean(mcpRow?.is_active && (mcpRow?.key_hint || mcpRow?.health_status === "healthy")),
      serverId: mcpRow?.id ? String(mcpRow.id) : null,
      serverSlug: mcpRow?.slug ? String(mcpRow.slug) : null,
      endpointUrl: mcpRow?.endpoint_url ? String(mcpRow.endpoint_url) : META_ADS_OFFICIAL_MCP_ENDPOINT,
      authType: mcpRow?.auth_type ? String(mcpRow.auth_type) : null,
      toolCount: Number(mcpRow?.tool_count || 0),
      toolsPreview: Array.isArray(mcpRow?.tools_manifest)
        ? mcpRow.tools_manifest.slice(0, 20).map((t: any) => ({
            name: String(t?.name || ""),
            description: String(t?.description || t?.name || "").slice(0, 140),
          })).filter((t: any) => t.name)
        : [],
      healthStatus: mcpRow?.health_status ? String(mcpRow.health_status) : "unconfigured",
      tokenExpiresAt: mcpRow?.token_expires_at ? String(mcpRow.token_expires_at) : null,
      lastSyncedAt: mcpRow?.last_synced_at ? String(mcpRow.last_synced_at) : null,
      lastError: mcpRow?.last_error ? String(mcpRow.last_error) : null,
    },
    scheduledMonitoring: {
      enabled: Boolean(schedRow?.is_active),
      taskId: schedRow?.id ? String(schedRow.id) : null,
      cronExpression: schedRow?.cron_expression ? String(schedRow.cron_expression) : null,
      lastRunAt: schedRow?.last_run_at ? String(schedRow.last_run_at) : null,
      nextRunAt: schedRow?.next_run_at ? String(schedRow.next_run_at) : null,
    },
  };

  const recentGroupEvents: RecentGroupLifecycleEventDTO[] = rawEvents.slice(0, 25).map((ev) => ({
    id: String(ev.id),
    groupId: ev.group_id ? String(ev.group_id) : null,
    groupSubject: ev.group_subject
      ? String(ev.group_subject)
      : ev.group_id
        ? groupSubjectById.get(String(ev.group_id)) || "Grupo WhatsApp"
        : "Grupo WhatsApp",
    eventType: String(ev.event_type),
    phoneMasked: maskPhoneSafe(ev.phone_e164 || ev.phone_digits),
    attributedCampaignId: ev.attributed_campaign_id ? String(ev.attributed_campaign_id) : null,
    attributionConfidence: String(ev.attribution_confidence || "unattributed"),
    capiDispatched: Boolean(ev.capi_dispatched),
    tenureSeconds: ev.tenure_seconds != null ? Number(ev.tenure_seconds) : null,
    purchasedBeforeLeave: Boolean(ev.purchased_before_leave),
    occurredAt: String(ev.occurred_at),
  }));

  const audienceLogs: AudienceSyncLogDTO[] = ((audienceLogsRes?.data || []) as any[]).map((row) => ({
    id: String(row.id),
    audienceType: row.audience_type as RetentionAudienceType,
    audienceName: String(row.audience_name),
    externalAudienceId: row.external_audience_id ? String(row.external_audience_id) : null,
    recordsHashed: Number(row.records_hashed || 0),
    status: String(row.status || "synced"),
    errorMessage: row.error_message ? String(row.error_message) : null,
    syncedAt: String(row.synced_at),
  }));

  return {
    storeId,
    windowDays: safeDays,
    status,
    unitEconomics,
    recentGroupEvents,
    audienceLogs,
  };
}

/**
 * Sincroniza um Publico Personalizado (SHA-256) na Meta Marketing API a partir de retencao/churn/LTV real.
 */
export async function executeSyncRetentionCustomAudience(
  dbInput: ReturnType<typeof getServerClient> | undefined,
  params: {
    storeId: string;
    audienceType: RetentionAudienceType;
    dryRun?: boolean;
  },
): Promise<{
  status: "synced" | "dry_run" | "failed";
  audienceName: string;
  externalAudienceId: string | null;
  recordsHashed: number;
  message: string;
}> {
  const db = dbInput || getServerClient();
  const nowMs = Date.now();
  const labels: Record<RetentionAudienceType, string> = {
    churn_d1_exclusion: "Waesy — Exclusao Saida 24h sem Compra",
    retained_d14_seed: "Waesy — Membros Retidos 14+ Dias",
    buyers_high_ltv_seed: "Waesy — Compradores Recorrentes de Alto Valor",
    group_active_members: "Waesy — Membros Ativos em Grupos",
  };
  const audienceName = labels[params.audienceType];

  const hashedPhones = new Set<string>();

  if (params.audienceType === "churn_d1_exclusion") {
    const { data: evs } = await (db.from("whatsapp_group_membership_events") as any)
      .select("phone_digits, tenure_seconds, purchased_before_leave")
      .eq("store_id", params.storeId)
      .in("event_type", ["left", "removed"])
      .eq("purchased_before_leave", false)
      .lte("tenure_seconds", 86_400)
      .limit(2000)
      .then((r: any) => r, () => ({ data: [] }));
    for (const row of (evs || []) as any[]) {
      const d = digitsOnly(row.phone_digits);
      if (d.length >= 10) hashedPhones.add(sha256Hex(d));
    }
  } else if (params.audienceType === "retained_d14_seed") {
    const cutoffIso = new Date(nowMs - 14 * 86_400_000).toISOString();
    const { data: members } = await (db.from("whatsapp_group_members") as any)
      .select("phone_digits")
      .eq("store_id", params.storeId)
      .eq("status", "active")
      .lte("joined_at", cutoffIso)
      .limit(2000)
      .then((r: any) => r, () => ({ data: [] }));
    for (const row of (members || []) as any[]) {
      const d = digitsOnly(row.phone_digits);
      if (d.length >= 10) hashedPhones.add(sha256Hex(d));
    }
  } else if (params.audienceType === "buyers_high_ltv_seed") {
    const { data: members } = await (db.from("whatsapp_group_members") as any)
      .select("phone_digits, lifetime_revenue_cents")
      .eq("store_id", params.storeId)
      .gt("lifetime_revenue_cents", 0)
      .limit(2000)
      .then((r: any) => r, () => ({ data: [] }));
    for (const row of (members || []) as any[]) {
      const d = digitsOnly(row.phone_digits);
      if (d.length >= 10) hashedPhones.add(sha256Hex(d));
    }
    const { data: wonLeads } = await db
      .from("leads_crm")
      .select("phone")
      .eq("store_id", params.storeId)
      .in("status", ["won", "converted", "ganho"])
      .limit(2000)
      .then((r) => r, () => ({ data: [] }));
    for (const l of (wonLeads || []) as any[]) {
      const d = digitsOnly(l.phone);
      if (d.length >= 10) hashedPhones.add(sha256Hex(d));
    }
  } else {
    const { data: members } = await (db.from("whatsapp_group_members") as any)
      .select("phone_digits")
      .eq("store_id", params.storeId)
      .eq("status", "active")
      .limit(2000)
      .then((r: any) => r, () => ({ data: [] }));
    for (const row of (members || []) as any[]) {
      const d = digitsOnly(row.phone_digits);
      if (d.length >= 10) hashedPhones.add(sha256Hex(d));
    }
  }

  const hashList = Array.from(hashedPhones);
  const { resolveMarketingCredentials } = await import("@/services/marketing-credentials.server");
  const creds = await resolveMarketingCredentials(db, params.storeId).catch(() => null);
  const token = creds?.meta?.effectiveAccessToken || "";
  const rawAccountId = creds?.meta?.adAccountId || "";
  const actId = rawAccountId ? (rawAccountId.startsWith("act_") ? rawAccountId : `act_${rawAccountId}`) : "";

  if (params.dryRun || !token || !actId || hashList.length === 0) {
    const reason =
      hashList.length === 0
        ? "Nenhum contato elegivel nesta coorte no momento."
        : !token || !actId
          ? "Simulacao concluida: conecte a conta Meta Ads para enviar o publico."
          : "Simulacao concluida com sucesso.";
    await (db.from("meta_audience_sync_logs") as any)
      .insert({
        store_id: params.storeId,
        audience_type: params.audienceType,
        audience_name: audienceName,
        records_hashed: hashList.length,
        status: "dry_run",
        metadata: { reason },
      })
      .then(() => null, () => null);
    return {
      status: "dry_run",
      audienceName,
      externalAudienceId: null,
      recordsHashed: hashList.length,
      message: reason,
    };
  }

  try {
    // Reutiliza audience_id ja criado anteriormente para esta loja e tipo
    const { data: prevLog } = await (db.from("meta_audience_sync_logs") as any)
      .select("external_audience_id")
      .eq("store_id", params.storeId)
      .eq("audience_type", params.audienceType)
      .not("external_audience_id", "is", null)
      .order("synced_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then((r: any) => r, () => ({ data: null }));

    let externalAudienceId: string | null = prevLog?.external_audience_id
      ? String(prevLog.external_audience_id)
      : null;

    if (!externalAudienceId) {
      const createRes = await fetch(
        `https://graph.facebook.com/v22.0/${encodeURIComponent(actId)}/customaudiences?access_token=${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: audienceName,
            subtype: "CUSTOM",
            customer_file_source: "USER_PROVIDED_ONLY",
            description: "Sincronizacao automatica de retencao e conversoes do Waesy.",
          }),
          signal: AbortSignal.timeout(12_000),
        },
      );
      const createJson = (await createRes.json().catch(() => ({}))) as Record<string, any>;
      if (!createRes.ok || !createJson.id) {
        throw new Error(createJson?.error?.message || `HTTP ${createRes.status} ao criar publico Meta.`);
      }
      externalAudienceId = String(createJson.id);
    }

    // Envia lote SHA-256 de telefones
    const uploadRes = await fetch(
      `https://graph.facebook.com/v22.0/${encodeURIComponent(externalAudienceId)}/users?access_token=${encodeURIComponent(token)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payload: {
            schema: ["PHONE"],
            data: hashList.slice(0, 10_000).map((h) => [h]),
          },
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as Record<string, any>;
    if (!uploadRes.ok) {
      throw new Error(uploadJson?.error?.message || `HTTP ${uploadRes.status} ao enviar usuarios para o publico.`);
    }

    await (db.from("meta_audience_sync_logs") as any)
      .insert({
        store_id: params.storeId,
        audience_type: params.audienceType,
        external_audience_id: externalAudienceId,
        audience_name: audienceName,
        records_hashed: hashList.length,
        status: "synced",
        metadata: { num_received: uploadJson.num_received ?? hashList.length },
      })
      .then(() => null, () => null);

    return {
      status: "synced",
      audienceName,
      externalAudienceId,
      recordsHashed: hashList.length,
      message: `${hashList.length} contato(s) enviados para o publico na Meta.`,
    };
  } catch (err: any) {
    const errMsg = err?.message || "Falha ao sincronizar publico na Meta.";
    await (db.from("meta_audience_sync_logs") as any)
      .insert({
        store_id: params.storeId,
        audience_type: params.audienceType,
        audience_name: audienceName,
        records_hashed: hashList.length,
        status: "failed",
        error_message: errMsg,
      })
      .then(() => null, () => null);
    return {
      status: "failed",
      audienceName,
      externalAudienceId: null,
      recordsHashed: hashList.length,
      message: errMsg,
    };
  }
}

/**
 * Persiste credenciais permanentes Meta Ads (System User Token + CAPI) de forma canonica no cofre cifrado.
 * Mantem `store_pixel_configs.meta_capi_token = null` para evitar ciphertext na coluna legada.
 */
export async function executePersistMetaSystemUserCredentials(
  dbInput: ReturnType<typeof getServerClient> | undefined,
  params: {
    storeId: string;
    systemUserToken: string;
    adAccountId: string;
    pixelId?: string | null;
    capiAccessToken?: string | null;
    verifiedAccountName?: string | null;
  },
): Promise<{
  ok: true;
  adAccountId: string;
  accountName: string | null;
  pixelId: string | null;
  tokenHint: string;
}> {
  const db = dbInput || getServerClient();
  const cleanedToken = cleanApiKey(params.systemUserToken);
  const cleanActId = params.adAccountId.replace(/^act_/i, "").replace(/\D/g, "");
  if (!cleanActId) {
    throw new Error("ID da conta de anuncios Meta invalido.");
  }
  const cleanedCapiToken = params.capiAccessToken ? cleanApiKey(params.capiAccessToken) : cleanedToken;
  const cleanPixelId = params.pixelId ? params.pixelId.replace(/\D/g, "") : "";
  const verifiedAccountName = params.verifiedAccountName ?? null;
  const nowIso = new Date().toISOString();

  const secretPayload = encryptSecret(
    JSON.stringify({
      system_user_access_token: cleanedToken,
      access_token: cleanedToken,
      capi_access_token: cleanedCapiToken,
    }),
  );

  await db.from("integration_credentials").upsert(
    {
      store_id: params.storeId,
      provider: "meta_ads",
      is_active: true,
      public_metadata: {
        account_id: cleanActId,
        ad_account_id: `act_${cleanActId}`,
        pixel_id: cleanPixelId || null,
        token_type: "system_user_permanent",
        token_hint: maskSecret(cleanedToken),
        verified_name: verifiedAccountName,
      },
      secret_payload_encrypted: secretPayload,
      updated_at: nowIso,
    },
    { onConflict: "store_id,provider" },
  );

  await db.from("store_ad_accounts").upsert(
    {
      store_id: params.storeId,
      platform: "meta_ads",
      account_id: cleanActId,
      account_name: verifiedAccountName || `Conta Meta ${cleanActId}`,
      pixel_id: cleanPixelId || null,
      status: "connected",
      access_token_encrypted: encryptSecret(cleanedToken),
      updated_at: nowIso,
    } as any,
    { onConflict: "store_id,platform" },
  );

  if (cleanPixelId) {
    // Preserva test_event_code ja existente no cofre meta_pixel ou na configuracao do pixel
    let existingTestEventCode = "";
    try {
      const { data: prevPixelCred } = await db
        .from("integration_credentials")
        .select("secret_payload_encrypted")
        .eq("store_id", params.storeId)
        .eq("provider", "meta_pixel")
        .maybeSingle();
      if (prevPixelCred?.secret_payload_encrypted) {
        const parsed = JSON.parse(decryptSecret(prevPixelCred.secret_payload_encrypted));
        if (typeof parsed?.test_event_code === "string" && parsed.test_event_code.trim()) {
          existingTestEventCode = parsed.test_event_code.trim();
        }
      }
    } catch (err) { console.warn("[meta-dual-plane.functions] non-blocking operation failed:", err); }

    const pixelPublicMeta = {
      pixel_id: cleanPixelId,
      token_hint: maskSecret(cleanedCapiToken),
      source: "meta_dual_plane",
    };

    await db.from("integration_credentials").upsert(
      {
        store_id: params.storeId,
        provider: "meta_pixel",
        is_active: true,
        token_payload: pixelPublicMeta,
        public_metadata: pixelPublicMeta,
        secret_payload_encrypted: encryptSecret(
          JSON.stringify({
            access_token: cleanedCapiToken,
            capi_access_token: cleanedCapiToken,
            ...(existingTestEventCode ? { test_event_code: existingTestEventCode } : {}),
          }),
        ),
        updated_at: nowIso,
      },
      { onConflict: "store_id,provider" },
    );

    await (db.from("store_pixel_configs") as any).upsert(
      {
        store_id: params.storeId,
        meta_pixel_id: cleanPixelId,
        meta_capi_token: null,
        updated_at: nowIso,
      },
      { onConflict: "store_id" },
    );
  }

  return {
    ok: true,
    adAccountId: `act_${cleanActId}`,
    accountName: verifiedAccountName,
    pixelId: cleanPixelId || null,
    tokenHint: maskSecret(cleanedToken),
  };
}

/**
 * Persiste alertas operacionais de anomalias Meta Ads/Grupos de forma idempotente (deduplicacao diaria por loja+codigo)
 * em `system_audit_logs`, `audit_logs` e `notifications` para os gestores ativos da loja (REQ-12).
 */
export async function persistOperationalAnomaliesForStore(
  dbInput: ReturnType<typeof getServerClient> | undefined,
  params: {
    storeId: string;
    anomalies: OperationalAnomalyDTO[];
    route?: string;
    source?: string;
    now?: Date;
  },
): Promise<{
  persistedCount: number;
  skippedDuplicates: number;
  notifiedManagers: number;
}> {
  if (!params.anomalies || params.anomalies.length === 0) {
    return { persistedCount: 0, skippedDuplicates: 0, notifiedManagers: 0 };
  }

  const db = dbInput || getServerClient();
  const nowDate = params.now || new Date();
  const dayIso = nowDate.toISOString().slice(0, 10);
  const todayStartIso = `${dayIso}T00:00:00.000Z`;
  const route = params.route || "/api/cron/meta-ads-sync";
  const source = params.source || "cron_meta_ads_sync";

  // Deduplicacao diaria por (store_id, anomaly.code, YYYY-MM-DD)
  const existingKeys = new Set<string>();
  const { data: todayLogs } = await (db.from("system_audit_logs") as any)
    .select("error_payload")
    .eq("subsystem", "meta_ads_dual_plane")
    .gte("created_at", todayStartIso)
    .limit(250)
    .then((r: any) => r, () => ({ data: [] }));

  for (const row of (todayLogs || []) as any[]) {
    const key = row?.error_payload?.dedup_key;
    if (typeof key === "string" && key) {
      existingKeys.add(key);
    }
  }

  const freshAnomalies = params.anomalies.filter((a) => {
    const key = `${params.storeId}:${a.code}:${dayIso}`;
    return !existingKeys.has(key);
  });

  const skippedDuplicates = params.anomalies.length - freshAnomalies.length;
  if (freshAnomalies.length === 0) {
    return { persistedCount: 0, skippedDuplicates, notifiedManagers: 0 };
  }

  const { data: managerRows } = await db
    .from("workspace_members")
    .select("profile_id, role")
    .eq("store_id", params.storeId)
    .in("role", ["owner", "admin", "manager"])
    .limit(10)
    .then((r) => r, () => ({ data: [] }));

  const managerIds = Array.from(
    new Set(
      ((managerRows || []) as any[])
        .map((m) => (m?.profile_id ? String(m.profile_id) : ""))
        .filter(Boolean),
    ),
  );

  let persistedCount = 0;
  let notifiedManagers = 0;

  for (const anomaly of freshAnomalies) {
    const dedupKey = `${params.storeId}:${anomaly.code}:${dayIso}`;
    const dbSeverity = anomaly.severity === "critical" ? "ERROR" : "WARN";
    const anomalyDetail = `${anomaly.metricLabel}: ${anomaly.currentValue} (limite ${anomaly.thresholdValue}) — ${anomaly.recommendedAction}`;

    const { error: sysErr } = await (db.from("system_audit_logs") as any)
      .insert({
        severity: dbSeverity,
        subsystem: "meta_ads_dual_plane",
        route,
        message: `[${anomaly.code}] ${anomaly.title} — ${anomalyDetail}`,
        error_payload: {
          store_id: params.storeId,
          dedup_key: dedupKey,
          source,
          detected_at: nowDate.toISOString(),
          anomaly,
        },
        created_at: nowDate.toISOString(),
      })
      .then((r: any) => r, (err: any) => ({ error: err }));

    if (!sysErr) {
      persistedCount += 1;
      existingKeys.add(dedupKey);
    }

    if (managerIds.length > 0) {
      await (db.from("audit_logs") as any)
        .insert({
          store_id: params.storeId,
          user_id: managerIds[0],
          action: "META_ADS_ANOMALY_DETECTED",
          entity_type: "meta_ads_campaign",
          payload_snapshot: {
            dedup_key: dedupKey,
            source,
            anomaly,
          },
          description: `${anomaly.title}: ${anomalyDetail}`,
          route,
        })
        .then(() => null, () => null);

      const notifRows = managerIds.map((userId) => ({
        user_id: userId,
        type: "meta_ads_anomaly",
        title: anomaly.title,
        message: anomalyDetail,
        link_url: "/workspace/marketing/anuncios?tab=grupos",
        is_read: false,
      }));
      const { error: notifErr } = await (db.from("notifications") as any)
        .insert(notifRows)
        .then((r: any) => r, (err: any) => ({ error: err }));
      if (!notifErr) {
        notifiedManagers += managerIds.length;
      }
    }
  }

  return {
    persistedCount,
    skippedDuplicates,
    notifiedManagers,
  };
}

// ─── Server Functions Autenticadas (Tenant-Scoped) ───────────────────────────

export const getMetaDualPlaneDashboardFn = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        storeId: z.string().uuid().optional(),
        windowDays: z.number().int().min(7).max(365).default(90),
      })
      .optional(),
  )
  .handler(async ({ data }): Promise<MetaDualPlaneDashboardDTO> => {
    const identity = await getServerIdentity();
    const targetStoreId = data?.storeId || identity.store_id;
    assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
    const db = getServerClient();
    return executeComputeStoreMetaDualPlaneDashboard(db, targetStoreId!, identity.id, data?.windowDays ?? 90);
  });

export const saveMetaSystemUserTokenFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      systemUserToken: z.string().trim().min(20, "Informe um System User Token valido.").max(4096),
      adAccountId: z.string().trim().min(4, "Informe o ID da conta de anuncios.").max(64),
      pixelId: z.string().trim().max(64).optional().nullable(),
      capiAccessToken: z.string().trim().max(4096).optional().nullable(),
      verifyLive: z.boolean().default(true),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    assertStoreAccess(identity, MANAGER_ROLES, storeId);
    const db = getServerClient();

    const cleanedToken = cleanApiKey(data.systemUserToken);
    const cleanActId = data.adAccountId.replace(/^act_/i, "").replace(/\D/g, "");
    if (!cleanActId) {
      throw new Error("ID da conta de anuncios Meta invalido.");
    }
    const cleanedCapiToken = data.capiAccessToken ? cleanApiKey(data.capiAccessToken) : cleanedToken;
    const cleanPixelId = data.pixelId ? data.pixelId.replace(/\D/g, "") : "";

    let verifiedAccountName: string | null = null;
    if (data.verifyLive) {
      try {
        const res = await fetch(
          `https://graph.facebook.com/v22.0/act_${encodeURIComponent(cleanActId)}?fields=id,name,account_status&access_token=${encodeURIComponent(cleanedToken)}`,
          { signal: AbortSignal.timeout(8000) },
        );
        const json = (await res.json().catch(() => ({}))) as Record<string, any>;
        if (!res.ok) {
          throw new Error(json?.error?.message || `Token rejeitado pela Meta (HTTP ${res.status}).`);
        }
        verifiedAccountName = typeof json.name === "string" ? json.name : null;
      } catch (err: any) {
        throw new Error(err?.message || "Nao foi possivel validar o token na Meta Graph API.");
      }
    }

    return executePersistMetaSystemUserCredentials(db, {
      storeId: storeId!,
      systemUserToken: cleanedToken,
      adAccountId: cleanActId,
      pixelId: cleanPixelId || null,
      capiAccessToken: cleanedCapiToken,
      verifiedAccountName,
    });
  });

export const syncMetaDualPlaneNowFn = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        storeId: z.string().uuid().optional(),
        windowDays: z.number().int().min(7).max(365).default(90),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data?.storeId || identity.store_id;
    assertStoreAccess(identity, MANAGER_ROLES, storeId);
    const db = getServerClient();

    const { syncStoreMetaAdsHierarchy } = await import("@/services/meta-ads-sync.server");
    const syncSummary = await syncStoreMetaAdsHierarchy({ db, storeId: storeId! });
    const dashboard = await executeComputeStoreMetaDualPlaneDashboard(db, storeId!, identity.id, data?.windowDays ?? 90);

    return {
      syncSummary,
      dashboard,
    };
  });

export const syncRetentionCustomAudienceFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      audienceType: z.enum([
        "churn_d1_exclusion",
        "retained_d14_seed",
        "buyers_high_ltv_seed",
        "group_active_members",
      ]),
      dryRun: z.boolean().default(false),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    assertStoreAccess(identity, MANAGER_ROLES, storeId);
    const db = getServerClient();
    return executeSyncRetentionCustomAudience(db, {
      storeId: storeId!,
      audienceType: data.audienceType,
      dryRun: data.dryRun,
    });
  });

export const scheduleDualPlaneMonitoringFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      enabled: z.boolean(),
      cronExpression: z.string().trim().min(5).max(80).default("0 8 * * *"),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    assertStoreAccess(identity, MANAGER_ROLES, storeId);
    const db = getServerClient();

    const { computeNextRunFromCron } = await import("@/services/ai-scheduled-tasks.functions");
    const nextRunAt = computeNextRunFromCron(data.cronExpression);

    const { data: existing } = await (db.from("ai_scheduled_tasks") as any)
      .select("id")
      .eq("workspace_id", storeId)
      .eq("task_type", "meta_dual_plane_monitor")
      .limit(1)
      .maybeSingle()
      .then((r: any) => r, () => ({ data: null }));

    const payload = {
      user_id: identity.id,
      workspace_id: storeId,
      title: "Monitoramento diario Meta Ads e Grupos",
      prompt:
        "Consolidar métricas diárias de Meta Ads, entradas e saídas de grupos WhatsApp, vendas assistidas, valor do cliente e custo de aquisição, sinalizando anomalias de saída em 24h ou retorno.",
      cron_expression: data.cronExpression,
      task_type: "meta_dual_plane_monitor",
      is_active: data.enabled,
      next_run_at: nextRunAt,
    };

    const { data: saved, error } = existing?.id
      ? await (db.from("ai_scheduled_tasks") as any)
          .update(payload)
          .eq("id", existing.id)
          .select("id, cron_expression, is_active, next_run_at")
          .single()
      : await (db.from("ai_scheduled_tasks") as any)
          .insert(payload)
          .select("id, cron_expression, is_active, next_run_at")
          .single();

    if (error || !saved) {
      throw new Error(error?.message || "Falha ao atualizar agendamento automatico.");
    }

    return {
      ok: true,
      taskId: String(saved.id),
      enabled: Boolean(saved.is_active),
      cronExpression: String(saved.cron_expression),
      nextRunAt: String(saved.next_run_at),
    };
  });

/**
 * Executa uma acao do conector remoto Meta conectado diretamente pelo painel de controle.
 */
export const runMetaRemoteConnectorActionFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      serverSlug: z.string().trim().min(2).max(80),
      toolName: z.string().trim().min(1).max(120),
      args: z.record(z.unknown()).default({}),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    assertStoreAccess(identity, MANAGER_ROLES, storeId);

    const { invokeExternalMcpToolForUser } = await import("@/services/mcp-connectors.functions");
    const res = await invokeExternalMcpToolForUser(
      identity.id,
      `mcp_ext:${data.serverSlug}:${data.toolName}`,
      data.args || {},
      { storeId: storeId! },
    );
    return {
      status: res.status,
      toolName: res.toolName,
      summary: res.content?.[0]?.text || "",
    };
  });

export type { OperationalAnomalyDTO };
