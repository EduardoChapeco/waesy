import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";
import {
  buildHybridTemplateFromQuickAnswer,
  renderHybridTemplateForProvider,
  resolveHybridTemplateBySlug,
} from "@/lib/whatsapp-hybrid-templates";
import { buildBrazilPhoneVariants, sanitizePhoneDigits } from "@/lib/phone-match";
import {
  computeNextShiftStartIso,
  resolveAutoRouteForIncomingMessage,
  type CompanyScheduleConfig,
  type ScheduleHolidayException,
  type SectorScheduleRule,
} from "@/lib/atendimento/auto-routing-schedule";
import { canonicalizeWhatsAppPhoneDigits } from "@/lib/whatsapp-canonical-phone";

const nodeSchema = z.object({ id: z.string().min(1), type: z.enum(["trigger", "condition", "action"]), title: z.string().min(1), config: z.record(z.any()).default({}) });
const edgeSchema = z.object({ id: z.string().min(1), source: z.string().min(1), target: z.string().min(1) });
export const whatsappFlowInputSchema = z.object({ title: z.string().trim().min(2).max(120), description: z.string().trim().max(500).optional().nullable(), nodes: z.array(nodeSchema).min(1).max(100), edges: z.array(edgeSchema).max(200).default([]), entryConditions: z.record(z.any()).default({}), channelInstanceId: z.string().uuid().optional().nullable() });

function normalizeCampaignFilterToken(raw: unknown): string {
  return String(raw || "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export interface CampaignAudienceContact {
  id: string;
  phone_e164: string | null;
  display_name?: string | null;
  consent_status: string;
}

export interface CampaignCrmRecord {
  phone?: string | null;
  source?: string | null;
  status?: string | null;
  pipeline_stage?: string | null;
  tags?: string[] | null;
  rfv_segment?: string | null;
  last_purchase_at?: string | null;
  custom_fields?: Record<string, any> | null;
  metadata?: Record<string, any> | null;
  whatsapp_opt_out?: boolean | null;
}

function extractCampaignPhoneKeys(raw: unknown): string[] {
  const keys = new Set<string>();
  const str = typeof raw === "string" ? raw : String(raw || "");
  const digits = sanitizePhoneDigits(str);
  if (digits.length >= 8) keys.add(digits);
  for (const variant of buildBrazilPhoneVariants(str)) {
    if (variant.length >= 8) keys.add(variant);
  }
  const suffix = digits.slice(-8);
  if (suffix.length === 8) keys.add(suffix);
  return Array.from(keys);
}

export function hasCampaignSegmentCriteria(filter: Record<string, any> | null | undefined): boolean {
  if (!filter || typeof filter !== "object") return false;
  const rfvNeedle = normalizeCampaignFilterToken(filter.rfv_segment || filter.segment);
  const tagNeedle = normalizeCampaignFilterToken(filter.tag);
  const tagsList = Array.isArray(filter.tags)
    ? filter.tags.map((t: unknown) => normalizeCampaignFilterToken(t)).filter(Boolean)
    : [];
  const srcNeedle = normalizeCampaignFilterToken(filter.source);
  const stageNeedle = normalizeCampaignFilterToken(filter.status || filter.stage || filter.pipeline_stage);
  const lastPurchaseDays = Number(filter.last_purchase_days || 0);
  return Boolean(
    rfvNeedle ||
      tagNeedle ||
      tagsList.length > 0 ||
      srcNeedle ||
      stageNeedle ||
      (Number.isFinite(lastPurchaseDays) && lastPurchaseDays > 0),
  );
}

/**
 * Filtra audiência de campanha aplicando:
 * 1) Opt-in obrigatório + barreira de opt-out em identidades, leads e clientes
 * 2) Segmentação estrita por RFV, Tags, Origem, Etapa e Última Compra (0 matches = 0 envios).
 */
export function filterCampaignAudienceIdentities(params: {
  identities: CampaignAudienceContact[];
  crmRecords: CampaignCrmRecord[];
  optOutPhones: Array<string | null | undefined>;
  audienceFilter: Record<string, any>;
  now?: Date;
}): CampaignAudienceContact[] {
  const now = params.now || new Date();
  const filter = params.audienceFilter || {};
  const rfvNeedle = normalizeCampaignFilterToken(filter.rfv_segment || filter.segment);
  const tagNeedles = [
    normalizeCampaignFilterToken(filter.tag),
    ...(Array.isArray(filter.tags) ? filter.tags.map((t: unknown) => normalizeCampaignFilterToken(t)) : []),
  ].filter(Boolean);
  const srcNeedle = normalizeCampaignFilterToken(filter.source);
  const stageNeedle = normalizeCampaignFilterToken(filter.status || filter.stage || filter.pipeline_stage);
  const lastPurchaseDays = Number(filter.last_purchase_days || 0);
  const hasSegmentFilter = hasCampaignSegmentCriteria(filter);

  const optOutSuffixes = new Set<string>();
  for (const p of params.optOutPhones) {
    for (const k of extractCampaignPhoneKeys(p)) optOutSuffixes.add(k);
  }
  for (const ident of params.identities) {
    if (ident.consent_status === "opted_out") {
      for (const k of extractCampaignPhoneKeys(ident.phone_e164)) optOutSuffixes.add(k);
    }
  }
  for (const r of params.crmRecords) {
    if (r.whatsapp_opt_out === true) {
      for (const k of extractCampaignPhoneKeys(r.phone)) optOutSuffixes.add(k);
    }
  }

  let allowedSuffixes: Set<string> | null = null;
  if (hasSegmentFilter) {
    allowedSuffixes = new Set<string>();
    const cutoffMs = lastPurchaseDays > 0 ? now.getTime() - lastPurchaseDays * 86_400_000 : null;
    for (const rec of params.crmRecords) {
      if (rec.whatsapp_opt_out === true) continue;
      const cf = (rec.custom_fields || {}) as Record<string, any>;
      const meta = (rec.metadata || {}) as Record<string, any>;
      const rfvVal = normalizeCampaignFilterToken(
        rec.rfv_segment || cf.rfv_stage || cf.rfv_segment || meta.rfv_stage || meta.rfv_segment,
      );
      const tagsList = Array.isArray(rec.tags)
        ? rec.tags.map((t) => normalizeCampaignFilterToken(t)).filter(Boolean)
        : [];
      const srcVal = normalizeCampaignFilterToken(rec.source || cf.source || meta.source);
      const stageVal = normalizeCampaignFilterToken(rec.pipeline_stage || rec.status || cf.stage || meta.stage);
      const lastPurchaseRaw = rec.last_purchase_at || cf.last_purchase_at || meta.last_purchase_at;

      if (rfvNeedle && (!rfvVal || (!rfvVal.includes(rfvNeedle) && rfvVal !== rfvNeedle))) continue;
      if (
        tagNeedles.length > 0 &&
        !tagNeedles.some((needle) => tagsList.some((t) => t === needle || t.includes(needle)))
      ) {
        continue;
      }
      if (srcNeedle && (!srcVal || !srcVal.includes(srcNeedle))) continue;
      if (stageNeedle && (!stageVal || !stageVal.includes(stageNeedle))) continue;
      if (cutoffMs !== null) {
        const parsedMs = lastPurchaseRaw ? new Date(String(lastPurchaseRaw)).getTime() : NaN;
        if (!Number.isFinite(parsedMs) || parsedMs < cutoffMs) continue;
      }

      for (const k of extractCampaignPhoneKeys(rec.phone)) {
        allowedSuffixes.add(k);
      }
    }

    // P0-06 Guard: Segmento especificado com 0 destinatários elegíveis retorna 0 envios imediatamente!
    if (allowedSuffixes !== null && allowedSuffixes.size === 0) {
      return [];
    }
  }

  return params.identities.filter((contact) => {
    if (contact.consent_status === "opted_out" || contact.consent_status !== "opted_in") return false;
    const phoneKeys = extractCampaignPhoneKeys(contact.phone_e164);
    if (phoneKeys.length === 0) return false;
    if (phoneKeys.some((k) => optOutSuffixes.has(k))) return false;
    if (allowedSuffixes !== null && !phoneKeys.some((k) => allowedSuffixes.has(k))) return false;
    return true;
  });
}

/**
 * Calcula `next_attempt_at` escalonado conforme `rate_limit_per_min` e expediente comercial.
 */
export function computeCampaignStaggerSchedule(params: {
  queueIndex: number;
  ratePerMin: number;
  respectBusinessHours: boolean;
  companySchedule?: CompanyScheduleConfig;
  sectorSchedules?: SectorScheduleRule[];
  holidays?: ScheduleHolidayException[];
  now?: Date;
}): { nextAttemptAt: string; staggerMs: number; deferredToBusinessHours: boolean } {
  const now = params.now || new Date();
  const safeRate = Math.max(1, Math.min(60, Math.round(params.ratePerMin || 15)));
  let baseMs = now.getTime();
  let deferredToBusinessHours = false;

  if (params.respectBusinessHours && params.companySchedule) {
    const decision = resolveAutoRouteForIncomingMessage({
      sectorSchedules: params.sectorSchedules || [],
      agentSchedules: [],
      companySchedule: params.companySchedule,
      holidays: params.holidays || [],
      activeLoadByAgentId: {},
      now,
      timeZone: params.companySchedule.timeZone || "America/Sao_Paulo",
    });
    if (decision.mode === "after_hours") {
      const nextShiftIso = computeNextShiftStartIso({
        companySchedule: params.companySchedule,
        holidays: params.holidays || [],
        now,
        timeZone: params.companySchedule.timeZone || "America/Sao_Paulo",
      });
      const parsedNext = new Date(nextShiftIso).getTime();
      if (Number.isFinite(parsedNext) && parsedNext > baseMs) {
        baseMs = parsedNext;
        deferredToBusinessHours = true;
      }
    }
  }

  const stepMs = Math.ceil(60_000 / safeRate);
  const staggerMs = Math.max(0, params.queueIndex) * stepMs;
  return {
    nextAttemptAt: new Date(baseMs + staggerMs).toISOString(),
    staggerMs,
    deferredToBusinessHours,
  };
}

export const listWhatsAppFlows = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "support"]);
  const { data, error } = await getServerClient().from("store_workflows").select("id, title, description, trigger_type, status, nodes, edges, schema_version, workflow_version, published_at, entry_conditions, channel_instance_id, execution_count, last_run_at, created_at, updated_at").eq("store_id", identity.store_id).eq("channel", "whatsapp").order("updated_at", { ascending: false });
  if (error) throw new Error(`Falha ao listar fluxos WhatsApp: ${error.message}`);
  return data || [];
});

export const createWhatsAppFlow = createServerFn({ method: "POST" }).validator(whatsappFlowInputSchema).handler(async ({ data }) => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager"]);
  const db = getServerClient();
  const trigger = data.nodes.find((node) => node.type === "trigger");
  const triggerEvent = String(trigger?.config?.event || "whatsapp_inbound").trim() || "whatsapp_inbound";
  const mergedConditions = { ...(data.entryConditions || {}), trigger_event: triggerEvent };
  let { data: flow, error } = await (db as any).from("store_workflows").insert({ store_id: identity.store_id, title: data.title, description: data.description || null, trigger_type: triggerEvent, channel: "whatsapp", channel_instance_id: data.channelInstanceId || null, nodes: data.nodes, edges: data.edges, entry_conditions: mergedConditions, schema_version: 1, workflow_version: 1, status: "draft", created_by: identity.id }).select().single();
  if (error && /invalid input value for enum/i.test(error.message || "")) {
    const fallback = await db.from("store_workflows").insert({ store_id: identity.store_id, title: data.title, description: data.description || null, trigger_type: "whatsapp_inbound", channel: "whatsapp", channel_instance_id: data.channelInstanceId || null, nodes: data.nodes, edges: data.edges, entry_conditions: mergedConditions, schema_version: 1, workflow_version: 1, status: "draft", created_by: identity.id }).select().single();
    flow = fallback.data;
    error = fallback.error;
  }
  if (error || !flow) throw new Error(`Falha ao criar fluxo WhatsApp: ${error?.message || "sem retorno"}`);
  return { ...flow, trigger_node: trigger?.id || null };
});

export const updateWhatsAppFlow = createServerFn({ method: "POST" }).validator(z.object({ id: z.string().uuid(), title: z.string().trim().min(2).max(120).optional(), description: z.string().trim().max(500).optional().nullable(), nodes: z.array(nodeSchema).max(100).optional(), edges: z.array(edgeSchema).max(200).optional(), entryConditions: z.record(z.any()).optional(), channelInstanceId: z.string().uuid().optional().nullable() })).handler(async ({ data }) => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager"]);
  const db = getServerClient();
  const { data: current } = await db.from("store_workflows").select("workflow_version, entry_conditions").eq("id", data.id).eq("store_id", identity.store_id).eq("channel", "whatsapp").single();
  if (!current) throw new Error("Fluxo WhatsApp não encontrado.");
  const patch: Record<string, unknown> = { workflow_version: (current.workflow_version || 1) + 1, updated_at: new Date().toISOString() };
  if (data.title !== undefined) patch.title = data.title;
  if (data.description !== undefined) patch.description = data.description;
  if (data.nodes !== undefined) {
    patch.nodes = data.nodes;
    const trigger = data.nodes.find((n) => n.type === "trigger");
    if (trigger?.config?.event) {
      patch.trigger_type = String(trigger.config.event);
      patch.entry_conditions = {
        ...((current as any).entry_conditions || {}),
        ...(data.entryConditions || {}),
        trigger_event: String(trigger.config.event),
      };
    }
  }
  if (data.edges !== undefined) patch.edges = data.edges;
  if (data.entryConditions !== undefined && !patch.entry_conditions) patch.entry_conditions = data.entryConditions;
  if (data.channelInstanceId !== undefined) patch.channel_instance_id = data.channelInstanceId;
  let { data: updated, error } = await (db as any).from("store_workflows").update(patch).eq("id", data.id).eq("store_id", identity.store_id).eq("channel", "whatsapp").select().single();
  if (error && /invalid input value for enum/i.test(error.message || "")) {
    delete patch.trigger_type;
    const fallback = await db.from("store_workflows").update(patch).eq("id", data.id).eq("store_id", identity.store_id).eq("channel", "whatsapp").select().single();
    updated = fallback.data;
    error = fallback.error;
  }
  if (error) throw new Error(`Falha ao atualizar fluxo WhatsApp: ${error.message}`);
  return updated;
});

export const publishWhatsAppFlow = createServerFn({ method: "POST" }).validator(z.object({ id: z.string().uuid(), active: z.boolean() })).handler(async ({ data }) => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager"]);
  const patch = data.active ? { status: "active", published_at: new Date().toISOString() } : { status: "inactive" };
  const { data: updated, error } = await getServerClient().from("store_workflows").update(patch).eq("id", data.id).eq("store_id", identity.store_id).eq("channel", "whatsapp").select("id, status, published_at, workflow_version").single();
  if (error) throw new Error(`Falha ao publicar fluxo WhatsApp: ${error.message}`);
  return updated;
});

export const whatsappCampaignInputSchema = z.object({ name: z.string().trim().min(2).max(120), description: z.string().trim().max(500).optional().nullable(), channelInstanceId: z.string().uuid(), messageType: z.enum(["template", "text", "flow"]), templateName: z.string().trim().max(120).optional().nullable(), templateLanguage: z.string().trim().max(20).optional().nullable(), templateParameters: z.array(z.any()).default([]), audienceFilter: z.record(z.any()).default({}), scheduledAt: z.string().datetime().optional().nullable() }).superRefine((value, context) => {
  if (value.messageType === "template" && !value.templateName) context.addIssue({ code: z.ZodIssueCode.custom, path: ["templateName"], message: "Template Meta aprovado é obrigatório." });
  if (value.messageType === "flow" && !value.scheduledAt) context.addIssue({ code: z.ZodIssueCode.custom, path: ["scheduledAt"], message: "Fluxos de campanha precisam de agendamento explícito." });
});

export const listWhatsAppCampaigns = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "support"]);
  const db = getServerClient();
  const [{ data, error }, { data: recipientRows }, { data: wonLeads }] = await Promise.all([
    db
      .from("whatsapp_campaigns")
      .select("id, name, description, status, message_type, template_name, template_language, audience_filter, scheduled_at, started_at, completed_at, created_at, updated_at")
      .eq("store_id", identity.store_id)
      .order("updated_at", { ascending: false }),
    db
      .from("whatsapp_campaign_recipients")
      .select("campaign_id, identity_id, status, updated_at")
      .eq("store_id", identity.store_id)
      .limit(5000),
    db
      .from("leads_crm")
      .select("phone, updated_at")
      .eq("store_id", identity.store_id)
      .eq("status", "won")
      .limit(1000),
  ]);
  if (error) throw new Error(`Falha ao listar campanhas WhatsApp: ${error.message}`);

  // Mapeia identity_id -> phone_e164 para atribuir conversões reais pós-disparo
  const recipientList = (recipientRows || []) as any[];
  const identityIds = Array.from(new Set(recipientList.map((r) => r.identity_id).filter(Boolean))).slice(0, 1000);
  const phoneByIdentityId = new Map<string, string>();
  if (identityIds.length > 0 && (wonLeads || []).length > 0) {
    const { data: idRows } = await db
      .from("whatsapp_contact_identities")
      .select("id, phone_e164")
      .eq("store_id", identity.store_id)
      .in("id", identityIds);
    for (const idr of (idRows || []) as any[]) {
      const suffix = String(idr.phone_e164 || "").replace(/\D/g, "").slice(-8);
      if (suffix.length === 8) phoneByIdentityId.set(idr.id, suffix);
    }
  }
  const wonBySuffix = new Map<string, number>();
  for (const wl of (wonLeads || []) as any[]) {
    const suffix = String(wl.phone || "").replace(/\D/g, "").slice(-8);
    const ts = wl.updated_at ? new Date(wl.updated_at).getTime() : 0;
    if (suffix.length === 8 && ts > (wonBySuffix.get(suffix) || 0)) {
      wonBySuffix.set(suffix, ts);
    }
  }

  const campaignStartMs = new Map<string, number>();
  for (const c of (data || []) as any[]) {
    campaignStartMs.set(c.id, new Date(c.started_at || c.created_at || 0).getTime());
  }

  const statsByCampaign = new Map<string, { sent: number; delivered: number; read: number; replied: number; conversions: number }>();
  for (const r of recipientList) {
    const cid = String(r.campaign_id || "");
    if (!cid) continue;
    const acc = statsByCampaign.get(cid) || { sent: 0, delivered: 0, read: 0, replied: 0, conversions: 0 };
    const st = String(r.status || "").toLowerCase();
    if (["queued", "accepted", "sent", "delivered", "read", "replied", "converted"].includes(st)) acc.sent += 1;
    if (["delivered", "read", "replied", "converted"].includes(st)) acc.delivered += 1;
    if (["read", "replied", "converted"].includes(st)) acc.read += 1;
    if (["replied", "converted"].includes(st)) acc.replied += 1;
    const suffix = phoneByIdentityId.get(r.identity_id);
    const wonTs = suffix ? wonBySuffix.get(suffix) || 0 : 0;
    const startTs = campaignStartMs.get(cid) || 0;
    if (st === "converted" || (wonTs > 0 && startTs > 0 && wonTs >= startTs)) {
      acc.conversions += 1;
    }
    statsByCampaign.set(cid, acc);
  }
  return (data || []).map((c: any) => ({
    ...c,
    metrics: statsByCampaign.get(c.id) || { sent: 0, delivered: 0, read: 0, replied: 0, conversions: 0 },
  }));
});

export async function createWhatsAppCampaignForStore(
  db: any,
  storeId: string,
  createdBy: string | null,
  data: {
    name: string;
    description?: string | null;
    channelInstanceId: string;
    messageType: "template" | "text" | "flow";
    templateName?: string | null;
    templateLanguage?: string | null;
    templateParameters?: any[];
    audienceFilter?: Record<string, any>;
    scheduledAt?: string | null;
  },
) {
  if (data.messageType === "template" && !data.templateName) {
    throw new Error("Campanhas de template exigem um template selecionado.");
  }
  const { data: instance } = await db
    .from("whatsapp_channel_instances")
    .select("id, provider, store_id, is_active")
    .eq("id", data.channelInstanceId)
    .eq("store_id", storeId)
    .maybeSingle();
  if (!instance?.is_active) throw new Error("Instância WhatsApp não está ativa.");
  const effectiveMessageType =
    data.messageType === "template" && instance.provider !== "meta_cloud_api" ? "text" : data.messageType;
  const { data: campaign, error } = await db
    .from("whatsapp_campaigns")
    .insert({
      store_id: storeId,
      channel_instance_id: data.channelInstanceId,
      name: data.name,
      description: data.description || null,
      message_type: effectiveMessageType,
      template_name: data.templateName || null,
      template_language: data.templateLanguage || null,
      template_parameters: data.templateParameters || [],
      audience_filter: data.audienceFilter || {},
      scheduled_at: data.scheduledAt || null,
      status: data.scheduledAt ? "scheduled" : "draft",
      created_by: createdBy,
    })
    .select()
    .single();
  if (error || !campaign) {
    throw new Error(`Falha ao criar campanha WhatsApp: ${error?.message || "sem retorno"}`);
  }
  return { ...campaign, metrics: { sent: 0, delivered: 0, read: 0, replied: 0, conversions: 0 } };
}

export const createWhatsAppCampaign = createServerFn({ method: "POST" }).validator(whatsappCampaignInputSchema).handler(async ({ data }) => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager"]);
  const db = getServerClient();
  return createWhatsAppCampaignForStore(db, identity.store_id, identity.id || null, data);
});

export async function executeLaunchWhatsAppCampaign(
  db: ReturnType<typeof getServerClient>,
  storeId: string,
  campaignId: string,
) {
  const { data: campaign } = await db.from("whatsapp_campaigns").select("*").eq("id", campaignId).eq("store_id", storeId).maybeSingle();
  if (!campaign) throw new Error("Campanha não encontrada.");
  if (["running", "completed"].includes(campaign.status)) throw new Error("Campanha já está em execução ou concluída.");
  const { data: instance } = await db.from("whatsapp_channel_instances").select("id, provider, is_active").eq("id", campaign.channel_instance_id).eq("store_id", storeId).maybeSingle();
  if (!instance?.is_active) throw new Error("Instância da campanha está inativa.");
  if (!["meta_cloud_api", "evolution_api", "wasender_api"].includes(instance.provider)) throw new Error("Provider da instância não suporta campanhas.");
  if (!["template", "text"].includes(campaign.message_type)) throw new Error("Campanhas flow ainda exigem um workflow publicado; não foram enfileiradas.");

  const filter = (campaign.audience_filter || {}) as Record<string, any>;
  const hasSegment = hasCampaignSegmentCriteria(filter);
  const [
    { data: identities, error: identitiesError },
    { data: optOutIdentities },
    { data: optOutLeads },
    { data: optOutCustomers },
    { data: crmLeads },
    { data: crmCustomers },
    { data: storeRow },
    { data: quickTplRow },
  ] = await Promise.all([
    db.from("whatsapp_contact_identities").select("id, phone_e164, display_name, consent_status").eq("store_id", storeId).eq("channel_instance_id", campaign.channel_instance_id).eq("provider", instance.provider).eq("consent_status", "opted_in").not("phone_e164", "is", null),
    db.from("whatsapp_contact_identities").select("phone_e164").eq("store_id", storeId).eq("consent_status", "opted_out").not("phone_e164", "is", null),
    db.from("leads_crm").select("phone").eq("store_id", storeId).eq("whatsapp_opt_out", true),
    db.from("customers_crm").select("phone").eq("store_id", storeId).eq("whatsapp_opt_out", true),
    hasSegment
      ? db.from("leads_crm").select("phone, source, status, pipeline_stage, tags, custom_fields, whatsapp_opt_out").eq("store_id", storeId).limit(2000)
      : Promise.resolve({ data: [] as any[] }),
    hasSegment
      ? db.from("customers_crm").select("phone, rfv_segment, tags, last_purchase_at, metadata, whatsapp_opt_out").eq("store_id", storeId).is("deleted_at", null).neq("status", "merged").limit(2000)
      : Promise.resolve({ data: [] as any[] }),
    db.from("stores").select("name").eq("id", storeId).maybeSingle(),
    campaign.template_name
      ? (db as any).from("store_quick_answers").select("*").eq("store_id", storeId).eq("shortcut", String(campaign.template_name).replace(/^\//, "").toLowerCase()).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (identitiesError) throw new Error(`Falha ao materializar audiência: ${identitiesError.message}`);

  const eligibleContacts = filterCampaignAudienceIdentities({
    identities: (identities || []) as CampaignAudienceContact[],
    crmRecords: [...((crmLeads || []) as CampaignCrmRecord[]), ...((crmCustomers || []) as CampaignCrmRecord[])],
    optOutPhones: [
      ...((optOutIdentities || []) as any[]).map((r) => r.phone_e164),
      ...((optOutLeads || []) as any[]).map((r) => r.phone),
      ...((optOutCustomers || []) as any[]).map((r) => r.phone),
    ],
    audienceFilter: filter,
  });

  const ratePerMinEarly = Math.max(1, Math.min(60, Number(filter.rate_limit_per_min) || 15));
  if (eligibleContacts.length === 0) {
    const emptyIso = new Date().toISOString();
    await db
      .from("whatsapp_campaigns")
      .update({ status: "completed", started_at: emptyIso, completed_at: emptyIso, updated_at: emptyIso })
      .eq("id", campaign.id)
      .eq("store_id", storeId);
    return {
      campaign_id: campaign.id,
      queued: 0,
      consent_rule: "opted_in_only",
      rate_limit_per_min: ratePerMinEarly,
      provider: instance.provider,
      deferred_to_business_hours: false,
    };
  }

  // Carrega expediente da loja caso `respect_business_hours` esteja ativo
  const respectBusinessHours = filter.respect_business_hours !== false;
  let companySchedule: CompanyScheduleConfig | undefined;
  let sectorSchedules: SectorScheduleRule[] | undefined;
  let holidays: ScheduleHolidayException | any;
  if (respectBusinessHours) {
    try {
      const { loadStoreRoutingSnapshot } = await import("@/services/attendance-routing-engine.server");
      const snapshot = await loadStoreRoutingSnapshot(db, storeId);
      companySchedule = snapshot.companySchedule;
      sectorSchedules = snapshot.sectors;
      holidays = snapshot.holidays;
    } catch {
      // mantém envio imediato caso snapshot falhe em mock leve
    }
  }

  const storeName = String(storeRow?.name || "Atendimento Oficial").trim();
  const resolvedHybridDef = quickTplRow
    ? buildHybridTemplateFromQuickAnswer(quickTplRow, storeName)
    : campaign.template_name
      ? resolveHybridTemplateBySlug(campaign.template_name)
      : null;

  const ratePerMin = Math.max(1, Math.min(60, Number(filter.rate_limit_per_min) || 15));
  let queued = 0;
  let deferredToBusinessHours = false;
  const now = new Date();

  for (const contact of eligibleContacts) {
    const { data: recipient } = await db.from("whatsapp_campaign_recipients").upsert({ campaign_id: campaign.id, store_id: storeId, identity_id: contact.id, status: "eligible" }, { onConflict: "campaign_id,identity_id", ignoreDuplicates: true }).select("id, outbox_id, status").maybeSingle();
    if (!recipient || recipient.outbox_id || ["accepted", "sent", "delivered", "read", "replied", "converted"].includes(recipient.status)) continue;

    const idempotencyKey = `campaign:${campaign.id}:identity:${contact.id}`;
    const schedule = computeCampaignStaggerSchedule({
      queueIndex: queued,
      ratePerMin,
      respectBusinessHours,
      companySchedule,
      sectorSchedules,
      holidays,
      now,
    });
    if (schedule.deferredToBusinessHours) deferredToBusinessHours = true;

    const contactName = String(contact.display_name || "Cliente").trim();
    let outboxMessageType: string = instance.provider === "meta_cloud_api" ? campaign.message_type : "text";
    let payload: Record<string, unknown>;

    if (resolvedHybridDef) {
      const rendered = renderHybridTemplateForProvider({
        template: resolvedHybridDef,
        provider: instance.provider,
        variables: {
          nome_cliente: contactName,
          nome: contactName,
          loja: storeName,
          empresa: storeName,
        },
      });
      if (rendered.mode === "meta_template") {
        outboxMessageType = "template";
        payload = {
          template: rendered.template,
          campaign_id: campaign.id,
          rate_limit_per_min: ratePerMin,
          stagger_ms: schedule.staggerMs,
          respect_business_hours: respectBusinessHours,
          opt_out_keyword: "SAIR",
        };
      } else if (rendered.mode === "media") {
        outboxMessageType = rendered.mediaType;
        payload = {
          media_url: rendered.mediaUrl,
          caption: rendered.renderedText,
          text: rendered.renderedText,
          campaign_id: campaign.id,
          simulate_presence: true,
          typing_delay_ms: 1800,
          rate_limit_per_min: ratePerMin,
          stagger_ms: schedule.staggerMs,
          respect_business_hours: respectBusinessHours,
          opt_out_keyword: "SAIR",
        };
      } else {
        outboxMessageType = "text";
        payload = {
          text: rendered.renderedText,
          campaign_id: campaign.id,
          simulate_presence: true,
          typing_delay_ms: 1800,
          rate_limit_per_min: ratePerMin,
          stagger_ms: schedule.staggerMs,
          respect_business_hours: respectBusinessHours,
          opt_out_keyword: "SAIR",
        };
      }
    } else {
      payload = campaign.message_type === "template" && instance.provider === "meta_cloud_api"
        ? { template: { name: campaign.template_name, language: { code: campaign.template_language || "pt_BR" }, components: campaign.template_parameters || [] }, campaign_id: campaign.id, rate_limit_per_min: ratePerMin, stagger_ms: schedule.staggerMs, respect_business_hours: respectBusinessHours, opt_out_keyword: "SAIR" }
        : { text: String(campaign.description || "").replace(/\{\{\s*(nome_cliente|nome)\s*\}\}/gi, contactName).replace(/\{\{\s*loja\s*\}\}/gi, storeName), campaign_id: campaign.id, simulate_presence: true, typing_delay_ms: 1800, rate_limit_per_min: ratePerMin, stagger_ms: schedule.staggerMs, respect_business_hours: respectBusinessHours, opt_out_keyword: "SAIR" };
    }

    const { data: outbox } = await db.from("whatsapp_outbox").upsert({
      store_id: storeId,
      channel_instance_id: instance.id,
      provider: instance.provider,
      idempotency_key: idempotencyKey,
      recipient_phone: contact.phone_e164,
      message_type: outboxMessageType,
      payload,
      next_attempt_at: schedule.nextAttemptAt,
      status: "pending",
    }, { onConflict: "store_id,idempotency_key", ignoreDuplicates: true }).select("id").maybeSingle();
    if (outbox?.id) {
      await db.from("whatsapp_campaign_recipients").update({ outbox_id: outbox.id, status: "queued", updated_at: new Date().toISOString() }).eq("id", recipient.id);
      queued++;
    }
  }
  await db.from("whatsapp_campaigns").update({ status: queued ? "running" : "completed", started_at: new Date().toISOString(), completed_at: queued ? null : new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", campaign.id).eq("store_id", storeId);
  return { campaign_id: campaign.id, queued, consent_rule: "opted_in_only", rate_limit_per_min: ratePerMin, provider: instance.provider, deferred_to_business_hours: deferredToBusinessHours };
}

export const launchWhatsAppCampaign = createServerFn({ method: "POST" }).validator(z.object({ id: z.string().uuid() })).handler(async ({ data }) => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager"]);
  const db = getServerClient();
  return executeLaunchWhatsAppCampaign(db, identity.store_id, data.id);
});

export const pauseWhatsAppCampaign = createServerFn({ method: "POST" }).validator(z.object({ id: z.string().uuid() })).handler(async ({ data }) => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager"]);
  const db = getServerClient();
  const nowIso = new Date().toISOString();
  await db.from("whatsapp_campaigns").update({ status: "paused", updated_at: nowIso }).eq("id", data.id).eq("store_id", identity.store_id);
  const { data: queuedRecipients } = await db
    .from("whatsapp_campaign_recipients")
    .select("id, outbox_id")
    .eq("campaign_id", data.id)
    .eq("store_id", identity.store_id)
    .in("status", ["eligible", "queued"]);
  const outboxIds = (queuedRecipients || []).map((r: any) => r.outbox_id).filter(Boolean);
  if (outboxIds.length > 0) {
    await db
      .from("whatsapp_outbox")
      .update({ status: "dead_letter", last_error_code: "CAMPAIGN_PAUSED", last_error_message: "Campanha pausada pelo operador", updated_at: nowIso })
      .eq("store_id", identity.store_id)
      .in("id", outboxIds)
      .in("status", ["pending", "failed"]);
  }
  await db.from("whatsapp_campaign_recipients").update({ status: "cancelled", updated_at: nowIso }).eq("campaign_id", data.id).eq("store_id", identity.store_id).in("status", ["eligible", "queued"]);
  return { success: true, cancelledOutboxCount: outboxIds.length };
});

const agencyAutoQuoteSettingsSchema = z.object({
  enabled: z.boolean(),
  autoQuoteGds: z.boolean(),
  sendCarousel: z.boolean(),
  sendWebProposalLink: z.boolean(),
  templateShortcut: z.string().trim().min(1).max(80),
  customMessage: z.string().trim().max(1500).default(""),
  gdsProviders: z.array(z.enum(["infotravel", "wooba"])).min(1).default(["infotravel", "wooba"]),
});

export const getAgencyWhatsAppAutoQuoteSettings = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "support"]);
  const db = getServerClient();
  const { data } = await db
    .from("stores")
    .select("settings")
    .eq("id", identity.store_id)
    .maybeSingle();
  const { normalizeAgencyAutoQuoteSettings } = await import("./travel-auto-quote-whatsapp.server");
  return normalizeAgencyAutoQuoteSettings((data?.settings as any)?.whatsapp_auto_quote);
});

export const updateAgencyWhatsAppAutoQuoteSettings = createServerFn({ method: "POST" })
  .validator(agencyAutoQuoteSettingsSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const db = getServerClient();
    const { data: storeRow } = await db
      .from("stores")
      .select("settings")
      .eq("id", identity.store_id)
      .maybeSingle();
    const currentSettings = (storeRow?.settings && typeof storeRow.settings === "object" ? storeRow.settings : {}) as Record<string, any>;
    const { normalizeAgencyAutoQuoteSettings } = await import("./travel-auto-quote-whatsapp.server");
    const nextConfig = normalizeAgencyAutoQuoteSettings(data);
    const { error } = await db
      .from("stores")
      .update({
        settings: {
          ...currentSettings,
          whatsapp_auto_quote: nextConfig,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", identity.store_id);
    if (error) throw new Error(`Falha ao salvar configuração de auto-cotação: ${error.message}`);
    return nextConfig;
  });
