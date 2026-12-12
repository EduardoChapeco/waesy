/**
 * whatsapp-group-lifecycle.server.ts — Motor de Eventos de Grupo WhatsApp, Atribuicao e Meta CAPI
 *
 * Responsavel por:
 * 1. Registrar sessoes de clique e pre-captura de atribuicao da rota publica `/g/$slug` em `group_click_sessions`.
 * 2. Processar em tempo real eventos de entrada e saida de participantes vindos tanto da
 *    Evolution API (`group-participants.update` / `group.participants.update`) quanto da
 *    WhatsApp Cloud API (`group_participants_update`).
 * 3. Correlacionar cada entrante com `leads_crm`, `group_click_sessions` (deterministico por telefone
 *    ou probabilistico em janela de 15 minutos) e `ad_attribution_touchpoints`.
 * 4. Atualizar estado atual em `whatsapp_group_members`, gravar ledger append-only em
 *    `whatsapp_group_membership_events` e disparar Meta CAPI idempotente (`CompleteRegistration` + opcional `GroupJoin`).
 * 5. Calcular `tenure_seconds` e `purchased_before_leave` na saida (churn) para monitoramento de LTV/CAC.
 */

import { createHash } from "node:crypto";
import { getServerClient } from "@/lib/supabase";
import {
  buildPhoneLookupCandidates,
  digitsOnly,
  dispatchServerSidePixelConversion,
  extractParticipantPhone,
  normalizePhoneE164,
} from "@/services/omnichannel-attribution.server";
import { normalizeParticipantAction, type GroupMembershipAction } from "@/lib/meta-ads-unit-economics";

type DbClient = ReturnType<typeof getServerClient>;

export interface RecordGroupClickSessionInput {
  storeId: string;
  groupCampaignId: string;
  groupId?: string | null;
  slug: string;
  phone?: string | null;
  fullName?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  fbclid?: string | null;
  ctwaClid?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  utmTerm?: string | null;
  campaignId?: string | null;
  adsetId?: string | null;
  adId?: string | null;
  sourcePixelId?: string | null;
  deviceId?: string | null;
  clientIp?: string | null;
  clientUserAgent?: string | null;
  landingUrl?: string | null;
}

export interface GroupParticipantWebhookInput {
  storeId: string;
  instanceId?: string | null;
  provider: "evolution_api" | "wasender_api" | "whatsapp_cloud_api";
  groupJid: string;
  groupSubject?: string | null;
  rawAction: string;
  participants: Array<{
    jid?: string | null;
    phone?: string | null;
    name?: string | null;
  }>;
  occurredAt?: string | null;
  rawEventId?: string | null;
}

export interface ProcessedGroupParticipantResult {
  processed: number;
  skippedDuplicates: number;
  capiDispatched: number;
  events: Array<{
    participantJid: string;
    phoneE164: string | null;
    eventType: string;
    attributionConfidence: string;
    capiSent: boolean;
    tenureSeconds: number | null;
  }>;
}

function buildStableEventKey(parts: Array<unknown>): string {
  return createHash("sha256")
    .update(parts.map((p) => String(p ?? "")).join("|"))
    .digest("hex");
}

function cleanStr(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Registra sessao de clique/pre-captura no `/g/$slug` com todos os parametros de midia.
 * Quando o visitante informa telefone, cria ou enriquece o lead no CRM para atribuicao 100% deterministica.
 */
export async function recordGroupClickSession(
  dbInput: DbClient | undefined,
  input: RecordGroupClickSessionInput,
): Promise<{ sessionId: string | null; leadId: string | null; phoneE164: string | null }> {
  const db = dbInput || getServerClient();
  const phoneE164 = input.phone ? normalizePhoneE164(input.phone) : null;
  const phoneDigits = phoneE164 ? digitsOnly(phoneE164) : null;
  let leadId: string | null = null;

  if (phoneE164) {
    try {
      const { ingestOmnichannelLead } = await import("@/services/omnichannel-lead-ingestion");
      const merged = await ingestOmnichannelLead(db, {
        storeId: input.storeId,
        source: input.campaignId || input.adId || input.fbclid ? "meta_ads" : "whatsapp_group",
        sourceDetail: `Link de Grupo /g/${input.slug}`,
        fullName: cleanStr(input.fullName) || `Visitante ${phoneE164.slice(-4)}`,
        phone: phoneE164,
        customFields: {
          group_campaign_id: input.groupCampaignId,
          group_slug: input.slug,
          group_id: input.groupId || undefined,
          fbp: cleanStr(input.fbp) || undefined,
          fbc: cleanStr(input.fbc) || undefined,
          fbclid: cleanStr(input.fbclid) || undefined,
          ctwa_clid: cleanStr(input.ctwaClid) || undefined,
          utm_source: cleanStr(input.utmSource) || undefined,
          utm_medium: cleanStr(input.utmMedium) || undefined,
          utm_campaign: cleanStr(input.utmCampaign) || undefined,
          utm_content: cleanStr(input.utmContent) || undefined,
          utm_term: cleanStr(input.utmTerm) || undefined,
          campaign_id: cleanStr(input.campaignId) || undefined,
          adset_id: cleanStr(input.adsetId) || undefined,
          ad_id: cleanStr(input.adId) || undefined,
          device_id: cleanStr(input.deviceId) || undefined,
          client_ip_address: cleanStr(input.clientIp) || undefined,
          client_user_agent: cleanStr(input.clientUserAgent) || undefined,
          attribution: {
            platform: input.fbclid || input.fbc || input.adId ? "meta_ads" : cleanStr(input.utmSource) || "direct",
            campaign_id: cleanStr(input.campaignId),
            adset_id: cleanStr(input.adsetId),
            ad_id: cleanStr(input.adId),
            fbp: cleanStr(input.fbp),
            fbc: cleanStr(input.fbc),
            fbclid: cleanStr(input.fbclid),
            ctwa_clid: cleanStr(input.ctwaClid),
            utm_source: cleanStr(input.utmSource),
            utm_campaign: cleanStr(input.utmCampaign),
            captured_via: "group_link_precapture",
            captured_at: new Date().toISOString(),
          },
        },
      }).catch(() => null);
      leadId = merged?.leadId || null;
    } catch {
      // Nao bloqueia redirecionamento publico caso CRM esteja indisponivel
    }
  }

  const { data: sessionRow, error } = await (db.from("group_click_sessions") as any)
    .insert({
      store_id: input.storeId,
      group_campaign_id: input.groupCampaignId,
      group_id: input.groupId || null,
      slug: input.slug,
      phone_e164: phoneE164,
      phone_digits: phoneDigits,
      full_name: cleanStr(input.fullName),
      lead_id: leadId,
      fbp: cleanStr(input.fbp),
      fbc: cleanStr(input.fbc),
      fbclid: cleanStr(input.fbclid),
      ctwa_clid: cleanStr(input.ctwaClid),
      utm_source: cleanStr(input.utmSource),
      utm_medium: cleanStr(input.utmMedium),
      utm_campaign: cleanStr(input.utmCampaign),
      utm_content: cleanStr(input.utmContent),
      utm_term: cleanStr(input.utmTerm),
      campaign_id: cleanStr(input.campaignId),
      adset_id: cleanStr(input.adsetId),
      ad_id: cleanStr(input.adId),
      source_pixel_id: cleanStr(input.sourcePixelId),
      device_id: cleanStr(input.deviceId),
      client_ip: cleanStr(input.clientIp),
      client_user_agent: cleanStr(input.clientUserAgent),
      landing_url: cleanStr(input.landingUrl),
    })
    .select("id")
    .maybeSingle();

  if (error) {
    console.warn("[whatsapp-group-lifecycle] Falha ao gravar group_click_sessions:", error.message);
  }

  return {
    sessionId: sessionRow?.id ? String(sessionRow.id) : null,
    leadId,
    phoneE164,
  };
}

interface ResolvedAttributionForJoin {
  leadId: string | null;
  customerId: string | null;
  email: string | null;
  fullName: string | null;
  campaignId: string | null;
  adsetId: string | null;
  adId: string | null;
  formId: string | null;
  metaLeadgenId: string | null;
  fbp: string | null;
  fbc: string | null;
  ctwaClid: string | null;
  clientIp: string | null;
  clientUserAgent: string | null;
  sourcePixelId: string | null;
  landingUrl: string | null;
  attributionConfidence:
    | "deterministic_phone"
    | "deterministic_leadgen"
    | "window_probabilistic"
    | "organic"
    | "unattributed";
  matchedSessionId: string | null;
}

async function resolveAttributionForJoiningParticipant(
  db: DbClient,
  params: {
    storeId: string;
    groupId: string | null;
    groupCampaignId: string | null;
    phoneE164: string | null;
    phoneDigits: string | null;
    displayName: string | null;
    occurredAtIso: string;
  },
): Promise<ResolvedAttributionForJoin> {
  const empty: ResolvedAttributionForJoin = {
    leadId: null,
    customerId: null,
    email: null,
    fullName: params.displayName,
    campaignId: null,
    adsetId: null,
    adId: null,
    formId: null,
    metaLeadgenId: null,
    fbp: null,
    fbc: null,
    ctwaClid: null,
    clientIp: null,
    clientUserAgent: null,
    sourcePixelId: null,
    landingUrl: null,
    attributionConfidence: "unattributed",
    matchedSessionId: null,
  };

  const lookup = params.phoneE164 || params.phoneDigits
    ? buildPhoneLookupCandidates(params.phoneE164 || params.phoneDigits)
    : { e164: null, digits: "", suffix8: null, variants: [] };

  // 1. Match deterministico via group_click_sessions (pre-captura com telefone)
  if (lookup.variants.length > 0) {
    const digitVariants = Array.from(
      new Set(lookup.variants.map((v) => digitsOnly(v)).filter((d) => d.length >= 8)),
    );
    if (digitVariants.length > 0) {
      const { data: sessionMatch } = await (db.from("group_click_sessions") as any)
        .select("*")
        .eq("store_id", params.storeId)
        .in("phone_digits", digitVariants)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
        .then((r: any) => r, () => ({ data: null }));

      if (sessionMatch?.id) {
        empty.matchedSessionId = String(sessionMatch.id);
        empty.leadId = sessionMatch.lead_id || null;
        empty.fullName = sessionMatch.full_name || empty.fullName;
        empty.campaignId = cleanStr(sessionMatch.campaign_id) || cleanStr(sessionMatch.utm_campaign);
        empty.adsetId = cleanStr(sessionMatch.adset_id);
        empty.adId = cleanStr(sessionMatch.ad_id);
        empty.fbp = cleanStr(sessionMatch.fbp);
        empty.fbc = cleanStr(sessionMatch.fbc);
        empty.ctwaClid = cleanStr(sessionMatch.ctwa_clid);
        empty.clientIp = cleanStr(sessionMatch.client_ip);
        empty.clientUserAgent = cleanStr(sessionMatch.client_user_agent);
        empty.sourcePixelId = cleanStr(sessionMatch.source_pixel_id);
        empty.landingUrl = cleanStr(sessionMatch.landing_url);
        empty.attributionConfidence = "deterministic_phone";
      }
    }

    // 2. Enriquecimento deterministico via leads_crm (Lead Ads, formulario web ou CTWA anterior)
    const { data: leadMatches } = await db
      .from("leads_crm")
      .select("id, customer_id, full_name, email, phone, source, custom_fields")
      .eq("store_id", params.storeId)
      .in("phone", lookup.variants)
      .order("created_at", { ascending: false })
      .limit(1)
      .then((r) => r, () => ({ data: null }));

    const matchedLead = Array.isArray(leadMatches) && leadMatches[0] ? (leadMatches[0] as any) : null;
    if (matchedLead) {
      const cf = (matchedLead.custom_fields && typeof matchedLead.custom_fields === "object"
        ? matchedLead.custom_fields
        : {}) as Record<string, any>;
      const attr = (cf.attribution && typeof cf.attribution === "object" ? cf.attribution : {}) as Record<string, any>;

      empty.leadId = empty.leadId || String(matchedLead.id);
      empty.customerId = matchedLead.customer_id ? String(matchedLead.customer_id) : empty.customerId;
      empty.email = cleanStr(matchedLead.email) || empty.email;
      empty.fullName = cleanStr(matchedLead.full_name) || empty.fullName;
      empty.metaLeadgenId = cleanStr(cf.meta_leadgen_id) || cleanStr(attr.meta_leadgen_id) || empty.metaLeadgenId;
      empty.campaignId =
        empty.campaignId ||
        cleanStr(cf.campaign_id) ||
        cleanStr(cf.meta_campaign_id) ||
        cleanStr(attr.campaign_id) ||
        cleanStr(attr.utm_campaign);
      empty.adsetId = empty.adsetId || cleanStr(cf.adset_id) || cleanStr(cf.meta_adset_id) || cleanStr(attr.adset_id);
      empty.adId = empty.adId || cleanStr(cf.ad_id) || cleanStr(cf.meta_ad_id) || cleanStr(attr.ad_id);
      empty.formId = empty.formId || cleanStr(cf.form_id) || cleanStr(cf.meta_form_id) || cleanStr(attr.form_id);
      empty.fbp = empty.fbp || cleanStr(cf.fbp) || cleanStr(attr.fbp);
      empty.fbc = empty.fbc || cleanStr(cf.fbc) || cleanStr(attr.fbc);
      empty.ctwaClid = empty.ctwaClid || cleanStr(cf.ctwa_clid) || cleanStr(attr.ctwa_clid);
      empty.clientIp = empty.clientIp || cleanStr(cf.client_ip_address) || cleanStr(cf.ip_address);
      empty.clientUserAgent = empty.clientUserAgent || cleanStr(cf.client_user_agent) || cleanStr(cf.user_agent);
      empty.sourcePixelId = empty.sourcePixelId || cleanStr(cf.source_pixel_id) || cleanStr(attr.source_pixel_id);

      if (empty.metaLeadgenId) {
        empty.attributionConfidence = "deterministic_leadgen";
      } else if (empty.campaignId || empty.adId || empty.fbp || empty.fbc || empty.ctwaClid) {
        empty.attributionConfidence = "deterministic_phone";
      } else if (empty.attributionConfidence === "unattributed") {
        empty.attributionConfidence = "organic";
      }
    }

    // 2b. Se ainda sem customer_id, verifica customers_crm por telefone
    if (!empty.customerId) {
      const { data: custMatch } = await db
        .from("customers_crm")
        .select("id, full_name, email")
        .eq("store_id", params.storeId)
        .in("phone", lookup.variants)
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle()
        .then((r) => r, () => ({ data: null }));
      if (custMatch?.id) {
        empty.customerId = String(custMatch.id);
        empty.email = empty.email || cleanStr((custMatch as any).email);
        empty.fullName = empty.fullName || cleanStr((custMatch as any).full_name);
      }
    }
  }

  // 3. Fallback probabilistico (janela de 15 minutos) para cliques diretos em /g/$slug sem pre-captura
  if (!empty.campaignId && !empty.adId && !empty.fbp && !empty.fbc && (params.groupId || params.groupCampaignId)) {
    const occurredMs = Date.parse(params.occurredAtIso) || Date.now();
    const windowStartIso = new Date(occurredMs - 15 * 60_000).toISOString();

    let sessQuery = (db.from("group_click_sessions") as any)
      .select("*")
      .eq("store_id", params.storeId)
      .is("consumed_at", null)
      .gte("created_at", windowStartIso)
      .order("created_at", { ascending: false })
      .limit(1);

    if (params.groupId) {
      sessQuery = sessQuery.eq("group_id", params.groupId);
    } else if (params.groupCampaignId) {
      sessQuery = sessQuery.eq("group_campaign_id", params.groupCampaignId);
    }

    const { data: probSession } = await sessQuery.maybeSingle().then((r: any) => r, () => ({ data: null }));
    if (probSession?.id) {
      empty.matchedSessionId = String(probSession.id);
      empty.campaignId = cleanStr(probSession.campaign_id) || cleanStr(probSession.utm_campaign);
      empty.adsetId = cleanStr(probSession.adset_id);
      empty.adId = cleanStr(probSession.ad_id);
      empty.fbp = cleanStr(probSession.fbp);
      empty.fbc = cleanStr(probSession.fbc);
      empty.ctwaClid = cleanStr(probSession.ctwa_clid);
      empty.clientIp = cleanStr(probSession.client_ip);
      empty.clientUserAgent = cleanStr(probSession.client_user_agent);
      empty.sourcePixelId = cleanStr(probSession.source_pixel_id);
      empty.landingUrl = cleanStr(probSession.landing_url);
      empty.attributionConfidence = "window_probabilistic";
    }
  }

  if (empty.matchedSessionId) {
    await (db.from("group_click_sessions") as any)
      .update({
        consumed_at: params.occurredAtIso,
        consumed_by_phone: params.phoneE164 || params.phoneDigits || "participant",
      })
      .eq("id", empty.matchedSessionId)
      .then(() => null, () => null);
  }

  return empty;
}

async function resolvePurchaseSnapshotForMember(
  db: DbClient,
  storeId: string,
  leadId: string | null,
  customerId: string | null,
): Promise<{ purchasedBeforeLeave: boolean; revenueCents: number }> {
  if (!leadId && !customerId) {
    return { purchasedBeforeLeave: false, revenueCents: 0 };
  }
  let revenueCents = 0;

  if (customerId) {
    const [{ data: orders }, { data: trips }] = await Promise.all([
      db
        .from("orders")
        .select("total_cents")
        .eq("store_id", storeId)
        .eq("customer_id", customerId)
        .in("status", ["paid", "delivered", "completed", "shipped"])
        .then((r) => r, () => ({ data: [] })),
      db
        .from("tourism_trips")
        .select("total_cents")
        .eq("store_id", storeId)
        .eq("customer_id", customerId)
        .in("status", ["confirmed", "active", "completed", "paid"])
        .then((r) => r, () => ({ data: [] })),
    ]);
    for (const o of (orders || []) as any[]) revenueCents += Math.max(0, Number(o?.total_cents || 0));
    for (const t of (trips || []) as any[]) revenueCents += Math.max(0, Number(t?.total_cents || 0));
  }

  if (revenueCents === 0 && leadId) {
    const { data: leadRow } = await db
      .from("leads_crm")
      .select("status, estimated_value_cents")
      .eq("store_id", storeId)
      .eq("id", leadId)
      .maybeSingle()
      .then((r) => r, () => ({ data: null }));
    const st = String((leadRow as any)?.status || "").toLowerCase();
    if (["won", "converted", "ganho", "closed", "fechado"].includes(st)) {
      revenueCents = Math.max(0, Number((leadRow as any)?.estimated_value_cents || 0));
      return { purchasedBeforeLeave: true, revenueCents };
    }
  }

  return { purchasedBeforeLeave: revenueCents > 0, revenueCents };
}

/**
 * Processa eventos de entrada/saida/promocao de participantes em grupos WhatsApp
 * (Evolution API e WhatsApp Cloud API) com idempotencia, persistencia de ciclo de vida e Meta CAPI.
 */
export async function processGroupParticipantLifecycleEvent(
  dbInput: DbClient | undefined,
  input: GroupParticipantWebhookInput,
): Promise<ProcessedGroupParticipantResult> {
  const db = dbInput || getServerClient();
  const action: GroupMembershipAction | null = normalizeParticipantAction(input.rawAction);
  if (!action || !Array.isArray(input.participants) || input.participants.length === 0) {
    return { processed: 0, skippedDuplicates: 0, capiDispatched: 0, events: [] };
  }

  const occurredAtIso = cleanStr(input.occurredAt) || new Date().toISOString();
  const occurredMs = Date.parse(occurredAtIso) || Date.now();
  const minuteBucket = Math.floor(occurredMs / 60_000);
  const dayBucket = occurredAtIso.slice(0, 10);

  // Localiza diretorio do grupo e campanha de transbordo vinculada
  let groupId: string | null = null;
  let groupSubject = cleanStr(input.groupSubject) || "Grupo WhatsApp";
  let resolvedInstanceId = cleanStr(input.instanceId);

  const { data: dirRow } = await db
    .from("whatsapp_groups_directory")
    .select("id, subject, instance_id, member_count")
    .eq("store_id", input.storeId)
    .eq("group_jid", input.groupJid)
    .limit(1)
    .maybeSingle()
    .then((r) => r, () => ({ data: null }));

  if (dirRow?.id) {
    groupId = String(dirRow.id);
    if (dirRow.subject) groupSubject = String(dirRow.subject);
    if (!resolvedInstanceId && dirRow.instance_id) resolvedInstanceId = String(dirRow.instance_id);
  } else if (resolvedInstanceId) {
    const { data: createdDir } = await db
      .from("whatsapp_groups_directory")
      .upsert(
        {
          store_id: input.storeId,
          instance_id: resolvedInstanceId,
          group_jid: input.groupJid,
          subject: groupSubject,
          last_synced_at: occurredAtIso,
          updated_at: occurredAtIso,
        },
        { onConflict: "store_id,instance_id,group_jid" },
      )
      .select("id")
      .maybeSingle()
      .then((r) => r, () => ({ data: null }));
    if (createdDir?.id) groupId = String(createdDir.id);
  }

  let groupCampaignId: string | null = null;
  if (groupId) {
    const { data: poolRow } = await db
      .from("whatsapp_group_campaign_pools")
      .select("campaign_id")
      .eq("store_id", input.storeId)
      .eq("group_id", groupId)
      .limit(1)
      .maybeSingle()
      .then((r) => r, () => ({ data: null }));
    if (poolRow?.campaign_id) {
      groupCampaignId = String(poolRow.campaign_id);
    } else {
      const { data: activeCamp } = await db
        .from("whatsapp_group_campaigns")
        .select("id")
        .eq("store_id", input.storeId)
        .eq("active_group_id", groupId)
        .limit(1)
        .maybeSingle()
        .then((r) => r, () => ({ data: null }));
      if (activeCamp?.id) groupCampaignId = String(activeCamp.id);
    }
  }

  let processed = 0;
  let skippedDuplicates = 0;
  let capiDispatched = 0;
  let memberCountDelta = 0;
  const processedEvents: ProcessedGroupParticipantResult["events"] = [];

  for (const participant of input.participants) {
    const rawJid = cleanStr(participant.jid) || cleanStr(participant.phone);
    if (!rawJid) continue;
    const phoneE164 =
      extractParticipantPhone(participant.phone) ||
      extractParticipantPhone(participant.jid) ||
      normalizePhoneE164(participant.phone || participant.jid);
    const phoneDigits = phoneE164 ? digitsOnly(phoneE164) : null;
    const participantJid = rawJid;
    const displayName = cleanStr(participant.name);

    const eventKey = buildStableEventKey([
      input.provider,
      input.groupJid,
      participantJid.toLowerCase(),
      action,
      input.rawEventId || minuteBucket,
    ]);

    // Checagem de idempotencia no ledger append-only
    const { data: existingEvent } = await (db.from("whatsapp_group_membership_events") as any)
      .select("id")
      .eq("store_id", input.storeId)
      .eq("event_key", eventKey)
      .maybeSingle()
      .then((r: any) => r, () => ({ data: null }));

    if (existingEvent?.id) {
      skippedDuplicates += 1;
      continue;
    }

    // Consulta estado atual do membro (se existir)
    const { data: existingMember } = groupId
      ? await (db.from("whatsapp_group_members") as any)
          .select("id, status, joined_at, left_at, rejoin_count, lead_id, customer_id, attributed_campaign_id, attributed_adset_id, attributed_ad_id, attribution_confidence")
          .eq("group_id", groupId)
          .eq("participant_jid", participantJid)
          .maybeSingle()
          .then((r: any) => r, () => ({ data: null }))
      : { data: null };

    if (action === "joined") {
      const isRejoin = Boolean(existingMember && existingMember.status !== "active");
      const eventType = isRejoin ? "rejoined" : "joined";

      const resolved = await resolveAttributionForJoiningParticipant(db, {
        storeId: input.storeId,
        groupId,
        groupCampaignId,
        phoneE164,
        phoneDigits,
        displayName,
        occurredAtIso,
      });

      const leadId = resolved.leadId || existingMember?.lead_id || null;
      const customerId = resolved.customerId || existingMember?.customer_id || null;
      const campaignId = resolved.campaignId || existingMember?.attributed_campaign_id || null;
      const adsetId = resolved.adsetId || existingMember?.attributed_adset_id || null;
      const adId = resolved.adId || existingMember?.attributed_ad_id || null;
      const attributionConfidence =
        resolved.attributionConfidence !== "unattributed"
          ? resolved.attributionConfidence
          : existingMember?.attribution_confidence || "unattributed";

      if (groupId && resolvedInstanceId) {
        await (db.from("whatsapp_group_members") as any)
          .upsert(
            {
              store_id: input.storeId,
              group_id: groupId,
              instance_id: resolvedInstanceId,
              participant_jid: participantJid,
              phone_e164: phoneE164,
              phone_digits: phoneDigits,
              display_name: resolved.fullName || displayName || phoneE164,
              role: "member",
              status: "active",
              joined_at: existingMember?.joined_at || occurredAtIso,
              left_at: null,
              rejoin_count: isRejoin ? Number(existingMember?.rejoin_count || 0) + 1 : Number(existingMember?.rejoin_count || 0),
              lead_id: leadId,
              customer_id: customerId,
              attributed_campaign_id: campaignId,
              attributed_adset_id: adsetId,
              attributed_ad_id: adId,
              attribution_confidence: attributionConfidence,
              last_seen_at: occurredAtIso,
            },
            { onConflict: "group_id,participant_jid" },
          )
          .then(() => null, () => null);
      }

      // Enriquecer lead no CRM para que vendas futuras em DM herdem o contexto do grupo
      if (leadId) {
        const { data: leadRow } = await db
          .from("leads_crm")
          .select("custom_fields")
          .eq("id", leadId)
          .eq("store_id", input.storeId)
          .maybeSingle()
          .then((r) => r, () => ({ data: null }));
        const prevCf = ((leadRow as any)?.custom_fields && typeof (leadRow as any).custom_fields === "object"
          ? (leadRow as any).custom_fields
          : {}) as Record<string, any>;
        await db
          .from("leads_crm")
          .update({
            custom_fields: {
              ...prevCf,
              group_id: groupId || prevCf.group_id,
              group_jid: input.groupJid,
              group_subject: groupSubject,
              group_joined_at: prevCf.group_joined_at || occurredAtIso,
              group_membership: {
                status: "active",
                group_id: groupId,
                group_jid: input.groupJid,
                group_subject: groupSubject,
                joined_at: prevCf.group_membership?.joined_at || occurredAtIso,
                left_at: null,
                attribution_confidence: attributionConfidence,
              },
            },
            updated_at: occurredAtIso,
          })
          .eq("id", leadId)
          .eq("store_id", input.storeId)
          .then(() => null, () => null);
      }

      // Registra touchpoint na jornada multi-touch
      await (db.from("ad_attribution_touchpoints") as any)
        .insert({
          store_id: input.storeId,
          lead_id: leadId,
          ad_platform: campaignId || adId || resolved.fbp || resolved.fbc ? "meta_ads" : "whatsapp_group",
          campaign_id: campaignId,
          adset_id: adsetId,
          ad_id: adId,
          source_pixel_id: resolved.sourcePixelId,
          fbp: resolved.fbp,
          fbc: resolved.fbc,
          ctwa_clid: resolved.ctwaClid,
          captured_via: "whatsapp_group_join",
          metadata: {
            group_id: groupId,
            group_jid: input.groupJid,
            group_subject: groupSubject,
            attribution_confidence: attributionConfidence,
            event_type: eventType,
          },
        })
        .then(() => null, () => null);

      // Disparo Meta CAPI em tempo real (CompleteRegistration para otimizacao de algoritmo)
      const capiEventId = `grp_join_${(groupId || input.groupJid).slice(0, 24)}_${phoneDigits || participantJid.slice(0, 16)}_${dayBucket}`;
      let capiSent = false;
      if (phoneE164 || resolved.email || resolved.fbp || resolved.fbc || resolved.metaLeadgenId) {
        const capiRes = await dispatchServerSidePixelConversion(db, {
          storeId: input.storeId,
          eventName: "CompleteRegistration",
          eventId: capiEventId,
          eventSource: "whatsapp_group_join_webhook",
          actionSource: resolved.ctwaClid
            ? "business_messaging"
            : resolved.metaLeadgenId
              ? "system_generated"
              : "website",
          metaLeadgenId: resolved.metaLeadgenId,
          leadId,
          externalId: customerId || leadId || phoneDigits,
          phone: phoneE164,
          email: resolved.email,
          fullName: resolved.fullName,
          fbp: resolved.fbp,
          fbc: resolved.fbc,
          ctwaClid: resolved.ctwaClid,
          clientIpAddress: resolved.clientIp,
          clientUserAgent: resolved.clientUserAgent,
          sourcePixelId: resolved.sourcePixelId,
          campaignId,
          adId,
          formId: resolved.formId,
          sourceUrl: resolved.landingUrl,
          customData: {
            content_name: groupSubject,
            content_category: "whatsapp_group",
            status: "joined",
            group_id: groupId || input.groupJid,
            group_campaign_id: groupCampaignId || undefined,
            attribution_confidence: attributionConfidence,
            ...(campaignId ? { campaign_id: campaignId } : {}),
            ...(adId ? { ad_id: adId } : {}),
          },
        }).catch(() => ({ sent: false }));
        capiSent = Boolean(capiRes?.sent);
        if (capiSent) capiDispatched += 1;
      }

      const { error: evInsertErr } = await (db.from("whatsapp_group_membership_events") as any).insert({
        store_id: input.storeId,
        group_id: groupId,
        group_jid: input.groupJid,
        group_subject: groupSubject,
        group_campaign_id: groupCampaignId,
        instance_id: resolvedInstanceId,
        provider: input.provider,
        participant_jid: participantJid,
        phone_e164: phoneE164,
        phone_digits: phoneDigits,
        event_type: eventType,
        event_key: eventKey,
        lead_id: leadId,
        customer_id: customerId,
        attributed_campaign_id: campaignId,
        attributed_adset_id: adsetId,
        attributed_ad_id: adId,
        attribution_confidence: attributionConfidence,
        capi_dispatched: capiSent,
        capi_event_id: capiEventId,
        metadata: {
          group_subject: groupSubject,
          rejoin: isRejoin,
          matched_session_id: resolved.matchedSessionId,
        },
        occurred_at: occurredAtIso,
      });

      if (evInsertErr?.code === "23505") {
        skippedDuplicates += 1;
        continue;
      }

      memberCountDelta += 1;
      processed += 1;
      processedEvents.push({
        participantJid,
        phoneE164,
        eventType,
        attributionConfidence,
        capiSent,
        tenureSeconds: null,
      });
      continue;
    }

    if (action === "left" || action === "removed") {
      const joinedMs = existingMember?.joined_at ? Date.parse(String(existingMember.joined_at)) : NaN;
      const tenureSeconds = Number.isFinite(joinedMs) ? Math.max(0, Math.round((occurredMs - joinedMs) / 1000)) : null;

      let leadId: string | null = existingMember?.lead_id || null;
      let customerId: string | null = existingMember?.customer_id || null;
      if (!leadId && phoneE164) {
        const lookup = buildPhoneLookupCandidates(phoneE164);
        if (lookup.variants.length > 0) {
          const { data: lm } = await db
            .from("leads_crm")
            .select("id, customer_id")
            .eq("store_id", input.storeId)
            .in("phone", lookup.variants)
            .limit(1)
            .maybeSingle()
            .then((r) => r, () => ({ data: null }));
          if (lm?.id) {
            leadId = String(lm.id);
            customerId = customerId || ((lm as any).customer_id ? String((lm as any).customer_id) : null);
          }
        }
      }

      const purchaseSnap = await resolvePurchaseSnapshotForMember(db, input.storeId, leadId, customerId);

      if (groupId && resolvedInstanceId) {
        await (db.from("whatsapp_group_members") as any)
          .upsert(
            {
              store_id: input.storeId,
              group_id: groupId,
              instance_id: resolvedInstanceId,
              participant_jid: participantJid,
              phone_e164: phoneE164,
              phone_digits: phoneDigits,
              display_name: displayName || phoneE164,
              status: action,
              left_at: occurredAtIso,
              lead_id: leadId,
              customer_id: customerId,
              attributed_campaign_id: existingMember?.attributed_campaign_id || null,
              attributed_adset_id: existingMember?.attributed_adset_id || null,
              attributed_ad_id: existingMember?.attributed_ad_id || null,
              attribution_confidence: existingMember?.attribution_confidence || "unattributed",
              lifetime_revenue_cents: purchaseSnap.revenueCents,
              last_seen_at: occurredAtIso,
            },
            { onConflict: "group_id,participant_jid" },
          )
          .then(() => null, () => null);
      }

      if (leadId) {
        const { data: leadRow } = await db
          .from("leads_crm")
          .select("custom_fields")
          .eq("id", leadId)
          .eq("store_id", input.storeId)
          .maybeSingle()
          .then((r) => r, () => ({ data: null }));
        const prevCf = ((leadRow as any)?.custom_fields && typeof (leadRow as any).custom_fields === "object"
          ? (leadRow as any).custom_fields
          : {}) as Record<string, any>;
        await db
          .from("leads_crm")
          .update({
            custom_fields: {
              ...prevCf,
              group_membership: {
                ...(prevCf.group_membership || {}),
                status: action,
                group_id: groupId,
                group_jid: input.groupJid,
                group_subject: groupSubject,
                left_at: occurredAtIso,
                tenure_seconds: tenureSeconds,
                purchased_before_leave: purchaseSnap.purchasedBeforeLeave,
              },
            },
            updated_at: occurredAtIso,
          })
          .eq("id", leadId)
          .eq("store_id", input.storeId)
          .then(() => null, () => null);
      }

      // Nunca dispara evento negativo como Purchase na Meta CAPI (REQ-06)
      const { error: evInsertErr } = await (db.from("whatsapp_group_membership_events") as any).insert({
        store_id: input.storeId,
        group_id: groupId,
        group_jid: input.groupJid,
        group_subject: groupSubject,
        group_campaign_id: groupCampaignId,
        instance_id: resolvedInstanceId,
        provider: input.provider,
        participant_jid: participantJid,
        phone_e164: phoneE164,
        phone_digits: phoneDigits,
        event_type: action,
        event_key: eventKey,
        lead_id: leadId,
        customer_id: customerId,
        attributed_campaign_id: existingMember?.attributed_campaign_id || null,
        attributed_adset_id: existingMember?.attributed_adset_id || null,
        attributed_ad_id: existingMember?.attributed_ad_id || null,
        attribution_confidence: existingMember?.attribution_confidence || "unattributed",
        tenure_seconds: tenureSeconds,
        purchased_before_leave: purchaseSnap.purchasedBeforeLeave,
        revenue_cents_at_event: purchaseSnap.revenueCents,
        capi_dispatched: false,
        metadata: {
          group_subject: groupSubject,
        },
        occurred_at: occurredAtIso,
      });

      if (evInsertErr?.code === "23505") {
        skippedDuplicates += 1;
        continue;
      }

      memberCountDelta -= 1;
      processed += 1;
      processedEvents.push({
        participantJid,
        phoneE164,
        eventType: action,
        attributionConfidence: existingMember?.attribution_confidence || "unattributed",
        capiSent: false,
        tenureSeconds,
      });
      continue;
    }

    // promoted / demoted
    if (groupId) {
      await (db.from("whatsapp_group_members") as any)
        .update({
          role: action === "promoted" ? "admin" : "member",
          last_seen_at: occurredAtIso,
        })
        .eq("group_id", groupId)
        .eq("participant_jid", participantJid)
        .then(() => null, () => null);
    }
    await (db.from("whatsapp_group_membership_events") as any)
      .insert({
        store_id: input.storeId,
        group_id: groupId,
        group_jid: input.groupJid,
        group_subject: groupSubject,
        group_campaign_id: groupCampaignId,
        instance_id: resolvedInstanceId,
        provider: input.provider,
        participant_jid: participantJid,
        phone_e164: phoneE164,
        phone_digits: phoneDigits,
        event_type: action,
        event_key: eventKey,
        occurred_at: occurredAtIso,
      })
      .then(() => null, () => null);
    processed += 1;
  }

  // Ajusta contador de membros no diretorio de forma incremental (sem sobrescrever com tamanho do delta)
  if (groupId && memberCountDelta !== 0 && dirRow) {
    const nextCount = Math.max(0, Number((dirRow as any).member_count || 0) + memberCountDelta);
    await db
      .from("whatsapp_groups_directory")
      .update({ member_count: nextCount, last_synced_at: occurredAtIso, updated_at: occurredAtIso })
      .eq("id", groupId)
      .then(() => null, () => null);
  }

  return {
    processed,
    skippedDuplicates,
    capiDispatched,
    events: processedEvents,
  };
}

/**
 * Atualiza receita acumulada (LTV) e data da primeira compra em `whatsapp_group_members`
 * sempre que um cliente ou lead oriundo de grupo conclui uma compra (1a venda ou recompra).
 */
export async function recordGroupMemberPurchaseRevenue(
  dbInput: DbClient | undefined,
  params: {
    storeId: string;
    customerId?: string | null;
    leadId?: string | null;
    phone?: string | null;
    amountCents: number;
    occurredAt?: string | null;
  },
): Promise<{ updatedMembers: number }> {
  const amount = Math.max(0, Math.round(Number(params.amountCents || 0)));
  if (amount <= 0) return { updatedMembers: 0 };
  if (!params.customerId && !params.leadId && !params.phone) return { updatedMembers: 0 };

  const db = dbInput || getServerClient();
  const occurredAt = cleanStr(params.occurredAt) || new Date().toISOString();
  const candidateRows = new Map<string, any>();

  if (params.customerId) {
    const { data } = await (db.from("whatsapp_group_members") as any)
      .select("id, first_purchase_at, lifetime_revenue_cents, customer_id, lead_id")
      .eq("store_id", params.storeId)
      .eq("customer_id", params.customerId)
      .limit(20)
      .then((r: any) => r, () => ({ data: [] }));
    for (const row of (data || []) as any[]) {
      if (row?.id) candidateRows.set(String(row.id), row);
    }
  }

  if (params.leadId) {
    const { data } = await (db.from("whatsapp_group_members") as any)
      .select("id, first_purchase_at, lifetime_revenue_cents, customer_id, lead_id")
      .eq("store_id", params.storeId)
      .eq("lead_id", params.leadId)
      .limit(20)
      .then((r: any) => r, () => ({ data: [] }));
    for (const row of (data || []) as any[]) {
      if (row?.id) candidateRows.set(String(row.id), row);
    }
  }

  if (candidateRows.size === 0 && params.phone) {
    const lookup = buildPhoneLookupCandidates(params.phone);
    const digitVariants = Array.from(
      new Set(lookup.variants.map((v) => digitsOnly(v)).filter((d) => d.length >= 8)),
    );
    if (digitVariants.length > 0) {
      const { data } = await (db.from("whatsapp_group_members") as any)
        .select("id, first_purchase_at, lifetime_revenue_cents, customer_id, lead_id")
        .eq("store_id", params.storeId)
        .in("phone_digits", digitVariants)
        .limit(20)
        .then((r: any) => r, () => ({ data: [] }));
      for (const row of (data || []) as any[]) {
        if (row?.id) candidateRows.set(String(row.id), row);
      }
    }
  }

  let updatedMembers = 0;
  for (const [memberId, row] of candidateRows.entries()) {
    const nextRevenue = Math.max(0, Number(row.lifetime_revenue_cents || 0)) + amount;
    const { error } = await (db.from("whatsapp_group_members") as any)
      .update({
        first_purchase_at: row.first_purchase_at || occurredAt,
        lifetime_revenue_cents: nextRevenue,
        ...(params.customerId && !row.customer_id ? { customer_id: params.customerId } : {}),
        ...(params.leadId && !row.lead_id ? { lead_id: params.leadId } : {}),
      })
      .eq("id", memberId)
      .eq("store_id", params.storeId);
    if (!error) updatedMembers += 1;
  }

  return { updatedMembers };
}
