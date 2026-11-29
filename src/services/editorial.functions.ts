import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { executeUnifiedAiCall } from "./api-orchestrator.functions";
import { createWhatsAppCampaignForStore } from "./whatsapp-automation.functions";
import {
  buildEditorialUtmUrl,
  composeDeterministicBrandDnaCopy,
  mapDestinationsToLegacyChannel,
  mapLegacyChannelToDestinations,
  normalizeEditorialStageAndStatus,
  sanitizeTextAgainstDontWords,
  slugifyCampaignParam,
  type BrandDnaCopyProfile,
  type EditorialApprovalEntry,
  type EditorialChannel,
  type EditorialDestinationChannel,
  type EditorialMediaItem,
  type EditorialPostType,
  type EditorialStage,
  type EditorialStatus,
  type ScheduledPost,
} from "@/lib/editorial/editorial-domain";

export type {
  EditorialApprovalEntry,
  EditorialChannel,
  EditorialDestinationChannel,
  EditorialMediaItem,
  EditorialPostType,
  EditorialStage,
  EditorialStatus,
  ScheduledPost,
};

const EDITORIAL_META_PREFIX = "[[WAESY_EDITORIAL:";

const EditorialDestinationSchema = z.enum([
  "instagram_feed",
  "instagram_reels",
  "instagram_stories",
  "whatsapp_campaign",
  "whatsapp_status",
  "app_vitrine",
  "google_business",
  "email_marketing",
]);

const EditorialMediaItemSchema = z.object({
  id: z.string().min(1),
  url: z.string().min(1),
  kind: z.enum(["image", "video"]).default("image"),
  alt: z.string().optional(),
  source: z.enum(["upload", "studio", "flyer", "catalog"]).optional(),
  order: z.number().int().min(0).default(0),
});

const EditorialStageSchema = z.enum([
  "idea",
  "in_production",
  "pending_approval",
  "scheduled",
  "published",
]);

const EditorialStatusSchema = z.enum([
  "draft",
  "pending_approval",
  "scheduled",
  "published",
  "failed",
  "cancelled",
]);

const EditorialPostTypeSchema = z.enum(["story", "flyer", "product_drop", "ad_campaign"]);
const LegacyChannelSchema = z.enum(["vitrine", "social", "whatsapp", "all"]);

interface EditorialExtendedMeta {
  channels?: EditorialDestinationChannel[];
  media_items?: EditorialMediaItem[];
  first_comment?: string;
  hashtags?: string[];
  editorial_stage?: EditorialStage;
  status?: EditorialStatus;
  seasonal_key?: string;
  seasonal_label?: string;
  campaign_name?: string;
  target_url?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  linked_catalog_item_id?: string | null;
  linked_catalog_item_title?: string | null;
  linked_studio_project_id?: string | null;
  linked_task_id?: string | null;
  linked_whatsapp_campaign_id?: string | null;
  approval_comment?: string | null;
  approved_by_profile_id?: string | null;
  approved_at?: string | null;
  approval_history?: EditorialApprovalEntry[];
  brand_dna_applied?: boolean;
  published_at?: string | null;
  error_message?: string | null;
}

function isMissingRelationError(err: any): boolean {
  const msg = String(err?.message || "");
  const code = String(err?.code || "");
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    /relation .* does not exist|could not find the table/i.test(msg)
  );
}

export function encodeEditorialDescription(
  type: ScheduledPost["type"],
  content?: string,
  imageUrl?: string,
  channel?: EditorialChannel,
  extended?: EditorialExtendedMeta,
): string {
  const payload: Record<string, unknown> = {
    type,
    imageUrl: imageUrl || undefined,
    channel: channel || "all",
  };
  if (extended) {
    for (const [k, v] of Object.entries(extended)) {
      if (v !== undefined && v !== null) {
        payload[k] = v;
      }
    }
  }
  const meta = JSON.stringify(payload);
  return `${EDITORIAL_META_PREFIX}${meta}]]\n${content || ""}`.trim();
}

export function decodeEditorialDescription(raw?: string | null): {
  type?: ScheduledPost["type"];
  content?: string;
  imageUrl?: string;
  channel?: EditorialChannel;
  extended?: EditorialExtendedMeta;
} {
  const str = String(raw || "");
  if (str.startsWith(EDITORIAL_META_PREFIX)) {
    const endIdx = str.indexOf("]]");
    if (endIdx > EDITORIAL_META_PREFIX.length) {
      try {
        const parsed = JSON.parse(str.slice(EDITORIAL_META_PREFIX.length, endIdx));
        const body = str.slice(endIdx + 2).trim();
        const {
          type,
          imageUrl,
          channel,
          ...rest
        } = parsed || {};
        const hasExtended = Object.keys(rest).length > 0;
        return {
          type,
          imageUrl,
          channel: channel || "all",
          content: body || undefined,
          ...(hasExtended ? { extended: rest as EditorialExtendedMeta } : {}),
        };
      } catch {
        // Fallback texto plano
      }
    }
  }
  return { content: str || undefined, channel: "all" };
}

function normalizeMediaItems(
  mediaItems?: EditorialMediaItem[] | null,
  fallbackImageUrl?: string | null,
): EditorialMediaItem[] {
  if (Array.isArray(mediaItems) && mediaItems.length > 0) {
    return mediaItems
      .filter((m) => m && typeof m.url === "string" && m.url.trim().length > 0)
      .map((m, idx): EditorialMediaItem => ({
        id: m.id || `media-${idx}`,
        url: m.url.trim(),
        kind:
          m.kind === "video" || /\.(mp4|webm|mov)(\?|$)/i.test(m.url) ? "video" : "image",
        alt: m.alt || undefined,
        source: m.source || "upload",
        order: typeof m.order === "number" ? m.order : idx,
      }))
      .sort((a, b) => a.order - b.order);
  }
  if (fallbackImageUrl && fallbackImageUrl.trim()) {
    return [
      {
        id: "media-0",
        url: fallbackImageUrl.trim(),
        kind: /\.(mp4|webm|mov)(\?|$)/i.test(fallbackImageUrl) ? "video" : "image",
        source: "upload",
        order: 0,
      },
    ];
  }
  return [];
}

function mapCalendarRowToPost(row: any): ScheduledPost {
  const channels: EditorialDestinationChannel[] =
    Array.isArray(row.channels) && row.channels.length > 0
      ? row.channels
      : ["instagram_feed"];
  const mediaItems = normalizeMediaItems(row.media_items, row.image_url);
  const { stage, status } = normalizeEditorialStageAndStatus({
    stage: row.editorial_stage,
    status: row.status,
  });

  return {
    id: row.id,
    store_id: row.store_id,
    title: row.title || "Publicação",
    content: row.caption || undefined,
    first_comment: row.first_comment || undefined,
    hashtags: Array.isArray(row.hashtags) ? row.hashtags : [],
    type: (row.post_type as EditorialPostType) || "story",
    channel: mapDestinationsToLegacyChannel(channels),
    channels,
    media_items: mediaItems,
    editorial_stage: stage,
    status,
    scheduled_for: row.scheduled_for || row.created_at,
    published_at: row.published_at || null,
    image_url: mediaItems[0]?.url || undefined,
    seasonal_key: row.seasonal_key || undefined,
    seasonal_label: row.seasonal_label || undefined,
    campaign_name: row.campaign_name || undefined,
    target_url: row.target_url || undefined,
    utm_source: row.utm_source || undefined,
    utm_medium: row.utm_medium || undefined,
    utm_campaign: row.utm_campaign || undefined,
    utm_content: row.utm_content || undefined,
    linked_catalog_item_id: row.linked_catalog_item_id || null,
    linked_catalog_item_title: row.linked_catalog_item_title || null,
    linked_studio_project_id: row.linked_studio_project_id || null,
    linked_task_id: row.linked_task_id || null,
    linked_whatsapp_campaign_id: row.linked_whatsapp_campaign_id || null,
    approval_comment: row.approval_comment || null,
    approved_by_profile_id: row.approved_by_profile_id || null,
    approved_at: row.approved_at || null,
    approval_history: Array.isArray(row.approval_history) ? row.approval_history : [],
    brand_dna_applied: Boolean(
      row.brand_dna_snapshot &&
        typeof row.brand_dna_snapshot === "object" &&
        Object.keys(row.brand_dna_snapshot).length > 0,
    ),
    error_message: row.error_message || null,
    storage_source: "editorial_calendar_posts",
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function _computeEditorialUtmMetricsForStore(
  supabase: any,
  storeId: string,
  campaignKeys: string[],
): Promise<Record<string, { clicks: number; leads: number }>> {
  const normalizedKeys = Array.from(
    new Set(campaignKeys.map((k) => slugifyCampaignParam(k)).filter(Boolean)),
  );
  if (!storeId || normalizedKeys.length === 0) return {};

  const keySet = new Set(normalizedKeys);
  const metrics: Record<string, { clicks: number; leads: number }> = {};
  for (const k of normalizedKeys) {
    metrics[k] = { clicks: 0, leads: 0 };
  }

  const [waConvRes, leadsRes] = await Promise.all([
    supabase
      .from("whatsapp_lead_conversions")
      .select("utm_campaign, status")
      .eq("store_id", storeId)
      .not("utm_campaign", "is", null)
      .limit(2000),
    supabase
      .from("leads_crm")
      .select("source, custom_fields, metadata")
      .eq("store_id", storeId)
      .limit(2000),
  ]);

  if (!waConvRes?.error && Array.isArray(waConvRes?.data)) {
    for (const row of waConvRes.data) {
      const k = slugifyCampaignParam(String(row?.utm_campaign || ""));
      if (!k || !keySet.has(k)) continue;
      metrics[k].clicks += 1;
      if (row?.status === "responded" || row?.status === "converted") {
        metrics[k].leads += 1;
      }
    }
  }

  if (!leadsRes?.error && Array.isArray(leadsRes?.data)) {
    for (const row of leadsRes.data) {
      const cf = (row?.custom_fields || {}) as Record<string, any>;
      const meta = (row?.metadata || {}) as Record<string, any>;
      const rawCampaign = cf.utm_campaign || meta.utm_campaign || row?.source || "";
      const k = slugifyCampaignParam(String(rawCampaign));
      if (!k || !keySet.has(k)) continue;
      metrics[k].leads += 1;
    }
  }

  return metrics;
}

export async function _listScheduledPostsForStore(
  supabase: any,
  storeId: string,
): Promise<ScheduledPost[]> {
  if (!storeId) return [];

  const [calendarRes, storiesRes, eventsRes] = await Promise.all([
    supabase
      .from("editorial_calendar_posts")
      .select("*")
      .eq("store_id", storeId)
      .order("scheduled_for", { ascending: true }),
    supabase
      .from("stories")
      .select("id, store_id, media_url, created_at, expires_at")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false }),
    supabase
      .from("events")
      .select("id, store_id, title, description, event_date, created_at")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false }),
  ]);

  const calendarMissing = Boolean(calendarRes?.error && isMissingRelationError(calendarRes.error));
  if (
    !calendarMissing &&
    calendarRes?.error &&
    storiesRes?.error &&
    eventsRes?.error
  ) {
    throw new Error(
      calendarRes.error.message ||
        eventsRes.error.message ||
        storiesRes.error.message ||
        "Falha ao consultar agendamentos editoriais.",
    );
  }
  if (calendarMissing && storiesRes?.error && eventsRes?.error) {
    throw new Error(
      eventsRes.error.message ||
        storiesRes.error.message ||
        "Falha ao consultar agendamentos editoriais.",
    );
  }

  const seenIds = new Set<string>();
  const items: ScheduledPost[] = [];

  if (!calendarRes?.error && Array.isArray(calendarRes?.data)) {
    for (const row of calendarRes.data) {
      if (!row?.id || seenIds.has(row.id)) continue;
      seenIds.add(row.id);
      items.push(mapCalendarRowToPost(row));
    }
  }

  (storiesRes?.data || []).forEach((s: any) => {
    if (!s?.id || seenIds.has(s.id)) return;
    seenIds.add(s.id);
    const mediaItems = normalizeMediaItems(null, s.media_url);
    items.push({
      id: s.id,
      store_id: s.store_id,
      title: s.title || "Story",
      type: "story",
      channel: "vitrine",
      channels: ["app_vitrine", "instagram_stories"],
      media_items: mediaItems,
      editorial_stage: "scheduled",
      status: "scheduled",
      scheduled_for: s.expires_at || s.created_at,
      image_url: s.media_url,
      storage_source: "stories",
      created_at: s.created_at,
    });
  });

  (eventsRes?.data || []).forEach((e: any) => {
    if (!e?.id || seenIds.has(e.id)) return;
    seenIds.add(e.id);
    const decoded = decodeEditorialDescription(e.description);
    const ext = decoded.extended || {};
    const legacyChannel = decoded.channel || "all";
    const channels =
      Array.isArray(ext.channels) && ext.channels.length > 0
        ? ext.channels
        : mapLegacyChannelToDestinations(legacyChannel);
    const mediaItems = normalizeMediaItems(ext.media_items, decoded.imageUrl);
    const { stage, status } = normalizeEditorialStageAndStatus({
      stage: ext.editorial_stage,
      status: ext.status,
    });

    items.push({
      id: e.id,
      store_id: e.store_id,
      title: e.title || "Publicação",
      content: decoded.content,
      first_comment: ext.first_comment,
      hashtags: Array.isArray(ext.hashtags) ? ext.hashtags : [],
      type: decoded.type || "flyer",
      channel: legacyChannel,
      channels,
      media_items: mediaItems,
      editorial_stage: stage,
      status,
      scheduled_for: e.event_date || e.created_at,
      published_at: ext.published_at || null,
      image_url: mediaItems[0]?.url || decoded.imageUrl,
      seasonal_key: ext.seasonal_key,
      seasonal_label: ext.seasonal_label,
      campaign_name: ext.campaign_name,
      target_url: ext.target_url,
      utm_source: ext.utm_source,
      utm_medium: ext.utm_medium,
      utm_campaign: ext.utm_campaign,
      utm_content: ext.utm_content,
      linked_catalog_item_id: ext.linked_catalog_item_id || null,
      linked_catalog_item_title: ext.linked_catalog_item_title || null,
      linked_studio_project_id: ext.linked_studio_project_id || null,
      linked_task_id: ext.linked_task_id || null,
      linked_whatsapp_campaign_id: ext.linked_whatsapp_campaign_id || null,
      approval_comment: ext.approval_comment || null,
      approved_by_profile_id: ext.approved_by_profile_id || null,
      approved_at: ext.approved_at || null,
      approval_history: Array.isArray(ext.approval_history) ? ext.approval_history : [],
      brand_dna_applied: Boolean(ext.brand_dna_applied),
      error_message: ext.error_message || null,
      storage_source: "events",
      created_at: e.created_at,
    });
  });

  // Enriquecimento opcional com métricas reais de cliques/leads por utm_campaign (zero dados sintéticos)
  const campaignKeys = items
    .map((p) => p.utm_campaign || p.campaign_name || "")
    .map((v) => slugifyCampaignParam(v))
    .filter(Boolean);
  if (campaignKeys.length > 0) {
    try {
      const utmMetricsMap = await _computeEditorialUtmMetricsForStore(
        supabase,
        storeId,
        campaignKeys,
      );
      for (const item of items) {
        const key = slugifyCampaignParam(item.utm_campaign || item.campaign_name || "");
        if (key && utmMetricsMap[key]) {
          item.utm_metrics = utmMetricsMap[key];
        }
      }
    } catch {
      // Não bloqueia listagem caso tabelas de telemetria estejam ausentes em stub leve
    }
  }

  // Sem fallbacks sintéticos (AGENTS.md B.33): lista vazia honesta quando não há agendamentos reais
  return items.sort(
    (a, b) => new Date(a.scheduled_for).getTime() - new Date(b.scheduled_for).getTime(),
  );
}

const SaveEditorialPostPayloadSchema = z.object({
  title: z.string().min(2),
  content: z.string().optional(),
  firstComment: z.string().optional(),
  hashtags: z.array(z.string()).optional(),
  type: EditorialPostTypeSchema.default("story"),
  channel: LegacyChannelSchema.optional(),
  channels: z.array(EditorialDestinationSchema).min(1).optional(),
  mediaItems: z.array(EditorialMediaItemSchema).optional(),
  editorialStage: EditorialStageSchema.optional(),
  status: EditorialStatusSchema.optional(),
  scheduledFor: z.string(),
  themeId: z.string().optional(),
  imageUrl: z.string().optional(),
  seasonalKey: z.string().optional(),
  seasonalLabel: z.string().optional(),
  campaignName: z.string().optional(),
  targetUrl: z.string().optional(),
  utmSource: z.string().optional(),
  utmMedium: z.string().optional(),
  utmCampaign: z.string().optional(),
  utmContent: z.string().optional(),
  linkedCatalogItemId: z.string().uuid().optional().nullable(),
  linkedCatalogItemTitle: z.string().optional().nullable(),
  linkedStudioProjectId: z.string().uuid().optional().nullable(),
  linkedTaskId: z.string().uuid().optional().nullable(),
  linkedWhatsappCampaignId: z.string().uuid().optional().nullable(),
  approvalComment: z.string().optional().nullable(),
  brandDnaApplied: z.boolean().optional(),
});

type SaveEditorialPostInput = z.infer<typeof SaveEditorialPostPayloadSchema>;

export async function _createScheduledPostForStore(
  supabase: any,
  storeId: string,
  actorProfileId: string | null,
  input: SaveEditorialPostInput,
): Promise<ScheduledPost> {
  const resolvedChannels: EditorialDestinationChannel[] =
    input.channels && input.channels.length > 0
      ? input.channels
      : mapLegacyChannelToDestinations(input.channel);
  const resolvedLegacyChannel = input.channel || mapDestinationsToLegacyChannel(resolvedChannels);
  const mediaItems = normalizeMediaItems(input.mediaItems, input.imageUrl);
  const { stage, status } = normalizeEditorialStageAndStatus({
    stage: input.editorialStage,
    status: input.status,
  });
  const nowIso = new Date().toISOString();
  const initialHistory: EditorialApprovalEntry[] =
    status === "pending_approval"
      ? [{ action: "submitted", at: nowIso, comment: input.approvalComment || undefined }]
      : [];

  const calendarInsert = {
    store_id: storeId,
    title: input.title,
    caption: input.content || null,
    first_comment: input.firstComment || null,
    hashtags: input.hashtags || [],
    post_type: input.type,
    channels: resolvedChannels,
    media_items: mediaItems,
    editorial_stage: stage,
    status,
    scheduled_for: input.scheduledFor,
    published_at: status === "published" ? nowIso : null,
    seasonal_key: input.seasonalKey || null,
    seasonal_label: input.seasonalLabel || null,
    campaign_name: input.campaignName || null,
    target_url: input.targetUrl || null,
    utm_source: input.utmSource || null,
    utm_medium: input.utmMedium || null,
    utm_campaign: input.utmCampaign || null,
    utm_content: input.utmContent || null,
    linked_catalog_item_id: input.linkedCatalogItemId || null,
    linked_catalog_item_title: input.linkedCatalogItemTitle || null,
    linked_studio_project_id: input.linkedStudioProjectId || null,
    linked_task_id: input.linkedTaskId || null,
    linked_whatsapp_campaign_id: input.linkedWhatsappCampaignId || null,
    approval_comment: input.approvalComment || null,
    approval_history: initialHistory,
    brand_dna_snapshot: input.brandDnaApplied ? { applied: true, applied_at: nowIso } : {},
    created_by_profile_id: actorProfileId,
  };

  const primaryRes = await supabase
    .from("editorial_calendar_posts")
    .insert(calendarInsert)
    .select("*")
    .single();

  if (!primaryRes.error && primaryRes.data) {
    return mapCalendarRowToPost(primaryRes.data);
  }

  if (primaryRes.error && !isMissingRelationError(primaryRes.error)) {
    throw new Error(primaryRes.error.message || "Erro ao agendar publicação editorial.");
  }

  // Fallback retrocompatível para ambientes onde a tabela editorial_calendar_posts ainda não foi migrada
  const extendedMeta: EditorialExtendedMeta = {
    channels: resolvedChannels,
    media_items: mediaItems,
    first_comment: input.firstComment,
    hashtags: input.hashtags,
    editorial_stage: stage,
    status,
    seasonal_key: input.seasonalKey,
    seasonal_label: input.seasonalLabel,
    campaign_name: input.campaignName,
    target_url: input.targetUrl,
    utm_source: input.utmSource,
    utm_medium: input.utmMedium,
    utm_campaign: input.utmCampaign,
    utm_content: input.utmContent,
    linked_catalog_item_id: input.linkedCatalogItemId || null,
    linked_catalog_item_title: input.linkedCatalogItemTitle || null,
    linked_studio_project_id: input.linkedStudioProjectId || null,
    linked_task_id: input.linkedTaskId || null,
    linked_whatsapp_campaign_id: input.linkedWhatsappCampaignId || null,
    approval_comment: input.approvalComment || null,
    approval_history: initialHistory,
    brand_dna_applied: Boolean(input.brandDnaApplied),
    published_at: status === "published" ? nowIso : null,
  };

  const { data: event, error } = await supabase
    .from("events")
    .insert({
      store_id: storeId,
      title: input.title,
      description: encodeEditorialDescription(
        input.type,
        input.content,
        mediaItems[0]?.url || input.imageUrl,
        resolvedLegacyChannel,
        extendedMeta,
      ),
      event_date: input.scheduledFor,
    })
    .select("id, store_id, title, description, event_date, created_at")
    .single();

  if (error || !event) {
    throw new Error(error?.message || "Erro ao agendar publicação editorial.");
  }

  return {
    id: event.id,
    store_id: storeId,
    title: event.title || input.title,
    content: input.content,
    first_comment: input.firstComment,
    hashtags: input.hashtags || [],
    type: input.type,
    channel: resolvedLegacyChannel,
    channels: resolvedChannels,
    media_items: mediaItems,
    editorial_stage: stage,
    status,
    scheduled_for: event.event_date || input.scheduledFor,
    image_url: mediaItems[0]?.url || input.imageUrl,
    seasonal_key: input.seasonalKey,
    seasonal_label: input.seasonalLabel,
    campaign_name: input.campaignName,
    target_url: input.targetUrl,
    utm_source: input.utmSource,
    utm_medium: input.utmMedium,
    utm_campaign: input.utmCampaign,
    utm_content: input.utmContent,
    linked_catalog_item_id: input.linkedCatalogItemId || null,
    linked_catalog_item_title: input.linkedCatalogItemTitle || null,
    linked_studio_project_id: input.linkedStudioProjectId || null,
    linked_task_id: input.linkedTaskId || null,
    linked_whatsapp_campaign_id: input.linkedWhatsappCampaignId || null,
    approval_comment: input.approvalComment || null,
    approval_history: initialHistory,
    brand_dna_applied: Boolean(input.brandDnaApplied),
    storage_source: "events",
    created_at: event.created_at || nowIso,
  };
}

export async function _updateScheduledPostForStore(
  supabase: any,
  storeId: string,
  input: SaveEditorialPostInput & { postId: string },
): Promise<ScheduledPost> {
  const resolvedChannels: EditorialDestinationChannel[] =
    input.channels && input.channels.length > 0
      ? input.channels
      : mapLegacyChannelToDestinations(input.channel);
  const resolvedLegacyChannel = input.channel || mapDestinationsToLegacyChannel(resolvedChannels);
  const mediaItems = normalizeMediaItems(input.mediaItems, input.imageUrl);
  const { stage, status } = normalizeEditorialStageAndStatus({
    stage: input.editorialStage,
    status: input.status,
  });
  const nowIso = new Date().toISOString();

  const calPatch = {
    title: input.title,
    caption: input.content || null,
    first_comment: input.firstComment || null,
    hashtags: input.hashtags || [],
    post_type: input.type,
    channels: resolvedChannels,
    media_items: mediaItems,
    editorial_stage: stage,
    status,
    scheduled_for: input.scheduledFor,
    published_at: status === "published" ? nowIso : null,
    seasonal_key: input.seasonalKey || null,
    seasonal_label: input.seasonalLabel || null,
    campaign_name: input.campaignName || null,
    target_url: input.targetUrl || null,
    utm_source: input.utmSource || null,
    utm_medium: input.utmMedium || null,
    utm_campaign: input.utmCampaign || null,
    utm_content: input.utmContent || null,
    linked_catalog_item_id: input.linkedCatalogItemId || null,
    linked_catalog_item_title: input.linkedCatalogItemTitle || null,
    linked_studio_project_id: input.linkedStudioProjectId || null,
    linked_task_id: input.linkedTaskId || null,
    linked_whatsapp_campaign_id: input.linkedWhatsappCampaignId || null,
    approval_comment: input.approvalComment ?? undefined,
    updated_at: nowIso,
  };

  const extendedMeta: EditorialExtendedMeta = {
    channels: resolvedChannels,
    media_items: mediaItems,
    first_comment: input.firstComment,
    hashtags: input.hashtags,
    editorial_stage: stage,
    status,
    seasonal_key: input.seasonalKey,
    seasonal_label: input.seasonalLabel,
    campaign_name: input.campaignName,
    target_url: input.targetUrl,
    utm_source: input.utmSource,
    utm_medium: input.utmMedium,
    utm_campaign: input.utmCampaign,
    utm_content: input.utmContent,
    linked_catalog_item_id: input.linkedCatalogItemId || null,
    linked_catalog_item_title: input.linkedCatalogItemTitle || null,
    linked_studio_project_id: input.linkedStudioProjectId || null,
    linked_task_id: input.linkedTaskId || null,
    linked_whatsapp_campaign_id: input.linkedWhatsappCampaignId || null,
    approval_comment: input.approvalComment || null,
    brand_dna_applied: Boolean(input.brandDnaApplied),
  };

  const [calUpd, eventUpd, storyUpd] = await Promise.all([
    supabase
      .from("editorial_calendar_posts")
      .update(calPatch)
      .eq("id", input.postId)
      .eq("store_id", storeId)
      .select("*")
      .maybeSingle(),
    supabase
      .from("events")
      .update({
        title: input.title,
        description: encodeEditorialDescription(
          input.type,
          input.content,
          mediaItems[0]?.url || input.imageUrl,
          resolvedLegacyChannel,
          extendedMeta,
        ),
        event_date: input.scheduledFor,
      })
      .eq("id", input.postId)
      .eq("store_id", storeId),
    supabase
      .from("stories")
      .update({
        media_url: mediaItems[0]?.url || input.imageUrl || "",
        expires_at: input.scheduledFor,
      })
      .eq("id", input.postId)
      .eq("store_id", storeId),
  ]);

  if (!calUpd?.error && calUpd?.data) {
    return mapCalendarRowToPost(calUpd.data);
  }
  const calErrFatal = calUpd?.error && !isMissingRelationError(calUpd.error);
  if (calErrFatal && eventUpd?.error && storyUpd?.error) {
    throw new Error(calUpd.error.message || eventUpd.error.message || "Falha ao atualizar publicação.");
  }

  return {
    id: input.postId,
    store_id: storeId,
    title: input.title,
    content: input.content,
    first_comment: input.firstComment,
    hashtags: input.hashtags || [],
    type: input.type,
    channel: resolvedLegacyChannel,
    channels: resolvedChannels,
    media_items: mediaItems,
    editorial_stage: stage,
    status,
    scheduled_for: input.scheduledFor,
    image_url: mediaItems[0]?.url || input.imageUrl,
    seasonal_key: input.seasonalKey,
    seasonal_label: input.seasonalLabel,
    campaign_name: input.campaignName,
    target_url: input.targetUrl,
    utm_source: input.utmSource,
    utm_medium: input.utmMedium,
    utm_campaign: input.utmCampaign,
    utm_content: input.utmContent,
    linked_catalog_item_id: input.linkedCatalogItemId || null,
    linked_catalog_item_title: input.linkedCatalogItemTitle || null,
    linked_studio_project_id: input.linkedStudioProjectId || null,
    linked_task_id: input.linkedTaskId || null,
    linked_whatsapp_campaign_id: input.linkedWhatsappCampaignId || null,
    approval_comment: input.approvalComment || null,
    brand_dna_applied: Boolean(input.brandDnaApplied),
    created_at: nowIso,
  };
}

export async function _reschedulePostForStore(
  supabase: any,
  storeId: string,
  postId: string,
  newScheduledFor: string,
) {
  const nowIso = new Date().toISOString();
  const [calRes, eventRes, storyRes] = await Promise.all([
    supabase
      .from("editorial_calendar_posts")
      .update({ scheduled_for: newScheduledFor, updated_at: nowIso })
      .eq("id", postId)
      .eq("store_id", storeId),
    supabase
      .from("events")
      .update({ event_date: newScheduledFor })
      .eq("id", postId)
      .eq("store_id", storeId),
    supabase
      .from("stories")
      .update({ expires_at: newScheduledFor })
      .eq("id", postId)
      .eq("store_id", storeId),
  ]);

  const calFatal = calRes?.error && !isMissingRelationError(calRes.error);
  if (calFatal && eventRes?.error && storyRes?.error) {
    throw new Error(calRes.error.message || eventRes.error.message || "Falha ao reagendar publicação.");
  }

  return { success: true, newScheduledFor };
}

export async function _updateEditorialStageForStore(
  supabase: any,
  storeId: string,
  actor: { id: string | null; name: string },
  input: {
    postId: string;
    editorialStage?: EditorialStage;
    status?: EditorialStatus;
    reviewAction?: "submit_approval" | "approve" | "request_changes" | "mark_published" | "mark_failed";
    comment?: string;
    errorMessage?: string;
  },
) {
  const nowIso = new Date().toISOString();
  let targetStage: EditorialStage = input.editorialStage || "scheduled";
  let targetStatus: EditorialStatus = input.status || "scheduled";
  let historyEntry: EditorialApprovalEntry | null = null;

  if (input.reviewAction === "submit_approval") {
    targetStage = "pending_approval";
    targetStatus = "pending_approval";
    historyEntry = {
      action: "submitted",
      actor_name: actor.name,
      comment: input.comment?.trim() || undefined,
      at: nowIso,
    };
  } else if (input.reviewAction === "approve") {
    targetStage = "scheduled";
    targetStatus = "scheduled";
    historyEntry = {
      action: "approved",
      actor_name: actor.name,
      comment: input.comment?.trim() || "Aprovado para agendamento",
      at: nowIso,
    };
  } else if (input.reviewAction === "request_changes") {
    targetStage = "in_production";
    targetStatus = "draft";
    historyEntry = {
      action: "changes_requested",
      actor_name: actor.name,
      comment: input.comment?.trim() || "Ajuste solicitado pelo gestor",
      at: nowIso,
    };
  } else if (input.reviewAction === "mark_published") {
    targetStage = "published";
    targetStatus = "published";
    historyEntry = {
      action: "published",
      actor_name: actor.name,
      at: nowIso,
    };
  } else if (input.reviewAction === "mark_failed") {
    targetStage = "in_production";
    targetStatus = "failed";
  } else {
    const normalized = normalizeEditorialStageAndStatus({
      stage: input.editorialStage,
      status: input.status,
    });
    targetStage = normalized.stage;
    targetStatus = normalized.status;
  }

  // 1. Tenta atualizar na tabela canônica editorial_calendar_posts
  const { data: existingCal, error: calSelectErr } = await supabase
    .from("editorial_calendar_posts")
    .select("id, approval_history, approval_comment")
    .eq("id", input.postId)
    .eq("store_id", storeId)
    .maybeSingle();

  if (!calSelectErr && existingCal) {
    const prevHistory: EditorialApprovalEntry[] = Array.isArray(existingCal.approval_history)
      ? existingCal.approval_history
      : [];
    const nextHistory = historyEntry ? [...prevHistory, historyEntry] : prevHistory;
    const patch: Record<string, unknown> = {
      editorial_stage: targetStage,
      status: targetStatus,
      approval_history: nextHistory,
      updated_at: nowIso,
    };
    if (input.comment !== undefined) {
      patch.approval_comment = input.comment.trim() || null;
    }
    if (input.reviewAction === "approve") {
      patch.approved_by_profile_id = actor.id;
      patch.approved_at = nowIso;
    }
    if (targetStatus === "published") {
      patch.published_at = nowIso;
    }
    if (targetStatus === "failed") {
      patch.error_message = input.errorMessage || input.comment || "Falha no disparo";
    }

    const { data: updated, error: updErr } = await supabase
      .from("editorial_calendar_posts")
      .update(patch)
      .eq("id", input.postId)
      .eq("store_id", storeId)
      .select("*")
      .single();

    if (updErr || !updated) {
      throw new Error(updErr?.message || "Falha ao atualizar status editorial.");
    }
    return mapCalendarRowToPost(updated);
  }

  // 2. Fallback para registros armazenados em public.events
  const { data: existingEv, error: evSelectErr } = await supabase
    .from("events")
    .select("id, store_id, title, description, event_date, created_at")
    .eq("id", input.postId)
    .eq("store_id", storeId)
    .maybeSingle();

  if (evSelectErr || !existingEv) {
    throw new Error("Publicação não encontrada para esta empresa.");
  }

  const decoded = decodeEditorialDescription(existingEv.description);
  const prevExt = decoded.extended || {};
  const prevHistory = Array.isArray(prevExt.approval_history) ? prevExt.approval_history : [];
  const nextHistory = historyEntry ? [...prevHistory, historyEntry] : prevHistory;
  const nextExt: EditorialExtendedMeta = {
    ...prevExt,
    editorial_stage: targetStage,
    status: targetStatus,
    approval_history: nextHistory,
    ...(input.comment !== undefined ? { approval_comment: input.comment.trim() || null } : {}),
    ...(input.reviewAction === "approve"
      ? { approved_by_profile_id: actor.id, approved_at: nowIso }
      : {}),
    ...(targetStatus === "published" ? { published_at: nowIso } : {}),
    ...(targetStatus === "failed"
      ? { error_message: input.errorMessage || input.comment || "Falha no disparo" }
      : {}),
  };

  const { error: evUpdErr } = await supabase
    .from("events")
    .update({
      description: encodeEditorialDescription(
        decoded.type || "flyer",
        decoded.content,
        decoded.imageUrl,
        decoded.channel || "all",
        nextExt,
      ),
    })
    .eq("id", input.postId)
    .eq("store_id", storeId);

  if (evUpdErr) {
    throw new Error(evUpdErr.message || "Falha ao atualizar estágio da publicação.");
  }

  const channels =
    Array.isArray(nextExt.channels) && nextExt.channels.length > 0
      ? nextExt.channels
      : mapLegacyChannelToDestinations(decoded.channel);
  const mediaItems = normalizeMediaItems(nextExt.media_items, decoded.imageUrl);

  return {
    id: existingEv.id,
    store_id: storeId,
    title: existingEv.title || "Publicação",
    content: decoded.content,
    first_comment: nextExt.first_comment,
    hashtags: nextExt.hashtags || [],
    type: decoded.type || "flyer",
    channel: decoded.channel || "all",
    channels,
    media_items: mediaItems,
    editorial_stage: targetStage,
    status: targetStatus,
    scheduled_for: existingEv.event_date || existingEv.created_at,
    published_at: nextExt.published_at || null,
    image_url: mediaItems[0]?.url || decoded.imageUrl,
    approval_comment: nextExt.approval_comment || null,
    approved_by_profile_id: nextExt.approved_by_profile_id || null,
    approved_at: nextExt.approved_at || null,
    approval_history: nextHistory,
    campaign_name: nextExt.campaign_name,
    target_url: nextExt.target_url,
    utm_source: nextExt.utm_source,
    utm_medium: nextExt.utm_medium,
    utm_campaign: nextExt.utm_campaign,
    utm_content: nextExt.utm_content,
    linked_task_id: nextExt.linked_task_id || null,
    linked_whatsapp_campaign_id: nextExt.linked_whatsapp_campaign_id || null,
    created_at: existingEv.created_at,
  } as ScheduledPost;
}

export async function _deleteScheduledPostForStore(
  supabase: any,
  storeId: string,
  postId: string,
) {
  const [calDel, eventDel, storyDel] = await Promise.all([
    supabase
      .from("editorial_calendar_posts")
      .delete()
      .eq("id", postId)
      .eq("store_id", storeId),
    supabase
      .from("events")
      .delete()
      .eq("id", postId)
      .eq("store_id", storeId),
    supabase
      .from("stories")
      .delete()
      .eq("id", postId)
      .eq("store_id", storeId),
  ]);

  const calFatal = calDel?.error && !isMissingRelationError(calDel.error);
  if (calFatal && eventDel?.error && storyDel?.error) {
    throw new Error(calDel.error.message || eventDel.error.message || "Falha ao remover publicação.");
  }

  return { success: true, postId };
}

export const listScheduledPosts = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "content", "seller"]);
  return _listScheduledPostsForStore(supabase, identity.store_id);
});

export const schedulePost = createServerFn({ method: "POST" })
  .validator(SaveEditorialPostPayloadSchema)
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "content"]);
    return _createScheduledPostForStore(supabase, identity.store_id, identity.id || null, input);
  });

export const updateScheduledPost = createServerFn({ method: "POST" })
  .validator(SaveEditorialPostPayloadSchema.extend({ postId: z.string().min(1) }))
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "content"]);
    return _updateScheduledPostForStore(supabase, identity.store_id, input);
  });

export const reschedulePost = createServerFn({ method: "POST" })
  .validator(
    z.object({
      postId: z.string().min(1),
      newScheduledFor: z.string(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "content"]);
    return _reschedulePostForStore(supabase, identity.store_id, input.postId, input.newScheduledFor);
  });

export const updateEditorialPostStage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      postId: z.string().min(1),
      editorialStage: EditorialStageSchema.optional(),
      status: EditorialStatusSchema.optional(),
      reviewAction: z
        .enum(["submit_approval", "approve", "request_changes", "mark_published", "mark_failed"])
        .optional(),
      comment: z.string().max(1000).optional(),
      errorMessage: z.string().max(500).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (input.reviewAction === "approve" || input.reviewAction === "request_changes") {
      assertStoreAccess(identity, ["owner", "admin", "manager"]);
    } else {
      assertStoreAccess(identity, ["owner", "admin", "manager", "content"]);
    }
    const actorName =
      (identity as any).fullName ||
      (identity as any).full_name ||
      identity.email ||
      "Gestor";
    return _updateEditorialStageForStore(
      supabase,
      identity.store_id,
      { id: identity.id || null, name: String(actorName) },
      input,
    );
  });

export const deleteScheduledPost = createServerFn({ method: "POST" })
  .validator(z.object({ postId: z.string().min(1) }))
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "content"]);
    return _deleteScheduledPostForStore(supabase, identity.store_id, input.postId);
  });

export interface EditorialStudioAssetOption {
  id: string;
  title: string;
  aspectRatio: string;
  thumbnailUrl: string | null;
  slideUrls: string[];
  canvasData?: Record<string, any> | null;
  updatedAt: string;
}

export interface EditorialCatalogItemOption {
  id: string;
  source: "product" | "classified";
  title: string;
  priceCents: number | null;
  imageUrl: string | null;
  publicUrl: string | null;
}

export interface EditorialWorkspaceContextDTO {
  store: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
  };
  brandDna: BrandDnaCopyProfile & {
    configured: boolean;
    primaryColor?: string;
    secondaryColor?: string;
    accentColor?: string;
    logoUrl?: string | null;
  };
  studioProjects: EditorialStudioAssetOption[];
  catalogItems: EditorialCatalogItemOption[];
  whatsappInstances: Array<{ id: string; label: string; provider: string }>;
  canApprove: boolean;
}

function extractSlideUrlsFromCanvas(canvasData: any, thumbnailUrl?: string | null): string[] {
  const urls: string[] = [];
  if (Array.isArray(canvasData?.slides)) {
    for (const slide of canvasData.slides) {
      const candidate = slide?.background_url || slide?.image_url || slide?.mediaUrl;
      if (typeof candidate === "string" && /^https?:\/\//i.test(candidate) && !urls.includes(candidate)) {
        urls.push(candidate);
      }
    }
  }
  if (thumbnailUrl && /^https?:\/\//i.test(thumbnailUrl) && !urls.includes(thumbnailUrl)) {
    urls.unshift(thumbnailUrl);
  }
  return urls;
}

export const getEditorialWorkspaceContext = createServerFn({ method: "GET" }).handler(
  async (): Promise<EditorialWorkspaceContextDTO> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "content", "seller"]);
    const storeId = identity.store_id;

    const [storeRes, dnaRes, brandKitRes, studioRes, productsRes, classifiedsRes, waRes] =
      await Promise.all([
        supabase
          .from("stores")
          .select("id, name, slug, logo_url")
          .eq("id", storeId)
          .maybeSingle(),
        supabase
          .from("brand_dna_profiles")
          .select("archetype, tone_of_voice, tone_rules, do_words, forbidden_words, content_pillars, color_palette, logos")
          .eq("store_id", storeId)
          .maybeSingle(),
        supabase
          .from("brand_kits")
          .select("brand_name, archetype, tone_of_voice, values, primary_color, secondary_color, accent_color, logo_url, icon_url")
          .eq("store_id", storeId)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("studio_projects")
          .select("id, title, aspect_ratio, thumbnail_url, canvas_data, updated_at")
          .eq("store_id", storeId)
          .order("updated_at", { ascending: false })
          .limit(20),
        supabase
          .from("products")
          .select("id, title, slug, price_cents, product_media(url, sort_order)")
          .eq("store_id", storeId)
          .neq("status", "archived")
          .order("created_at", { ascending: false })
          .limit(18),
        supabase
          .from("classifieds")
          .select("id, title, price_cents, images, status")
          .eq("store_id", storeId)
          .in("status", ["active", "published", "draft"])
          .order("created_at", { ascending: false })
          .limit(18),
        supabase
          .from("whatsapp_channel_instances")
          .select("id, instance_name, display_name, provider, is_active")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .limit(10),
      ]);

    const storeName = String(storeRes?.data?.name || brandKitRes?.data?.brand_name || "Empresa Oficial");
    const storeSlug = String(storeRes?.data?.slug || "");
    const storeLogo = storeRes?.data?.logo_url || null;

    const dna = dnaRes?.data as any;
    const kit = (!brandKitRes?.error ? brandKitRes?.data : null) as any;
    const dnaLogos = dna?.logos && typeof dna.logos === "object" ? dna.logos : {};
    const dnaColors = dna?.color_palette && typeof dna.color_palette === "object" ? dna.color_palette : {};
    const mergedArchetype = dna?.archetype || kit?.archetype || "";
    const mergedTone = dna?.tone_of_voice || kit?.tone_of_voice || "";
    const mergedPillars =
      Array.isArray(dna?.content_pillars) && dna.content_pillars.length > 0
        ? dna.content_pillars
        : Array.isArray(kit?.values)
          ? kit.values
          : [];
    const mergedLogo = dnaLogos.main_url || dnaLogos.icon_url || kit?.logo_url || kit?.icon_url || storeLogo;
    const brandConfigured = Boolean(mergedArchetype || mergedTone || mergedPillars.length > 0);

    const studioProjects: EditorialStudioAssetOption[] = (studioRes?.data || []).map((p: any) => ({
      id: p.id,
      title: p.title || "Projeto do Estúdio",
      aspectRatio: p.aspect_ratio || "4:5",
      thumbnailUrl: p.thumbnail_url || null,
      slideUrls: extractSlideUrlsFromCanvas(p.canvas_data, p.thumbnail_url),
      canvasData: p.canvas_data && typeof p.canvas_data === "object" ? p.canvas_data : null,
      updatedAt: p.updated_at,
    }));

    const catalogItems: EditorialCatalogItemOption[] = [];
    for (const prod of (productsRes?.data || []) as any[]) {
      const mediaArr = Array.isArray(prod.product_media)
        ? [...prod.product_media].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        : [];
      catalogItems.push({
        id: prod.id,
        source: "product",
        title: prod.title || "Item do Catálogo",
        priceCents: typeof prod.price_cents === "number" ? prod.price_cents : null,
        imageUrl: mediaArr[0]?.url || null,
        publicUrl: prod.slug ? `/produto/${prod.slug}` : null,
      });
    }
    for (const cls of (classifiedsRes?.data || []) as any[]) {
      const firstImg = Array.isArray(cls.images) && cls.images[0] ? String(cls.images[0]) : null;
      catalogItems.push({
        id: cls.id,
        source: "classified",
        title: cls.title || "Oferta",
        priceCents: typeof cls.price_cents === "number" ? cls.price_cents : null,
        imageUrl: firstImg,
        publicUrl: `/classificados/${cls.id}`,
      });
    }

    const whatsappInstances = (waRes?.data || []).map((w: any) => ({
      id: w.id,
      label: w.display_name || w.instance_name || "Canal WhatsApp",
      provider: w.provider || "evolution_api",
    }));

    const role = String(identity.role || "").toLowerCase();
    const canApprove =
      Boolean((identity as any).isPlatformAdmin) ||
      ["owner", "admin", "manager", "proprietario", "gerente", "platform_admin", "master"].includes(role);

    return {
      store: {
        id: storeId,
        name: storeName,
        slug: storeSlug,
        logoUrl: mergedLogo,
      },
      brandDna: {
        configured: brandConfigured,
        companyName: storeName,
        archetype: mergedArchetype,
        toneOfVoice: mergedTone,
        toneRules: Array.isArray(dna?.tone_rules) ? dna.tone_rules : [],
        doWords: Array.isArray(dna?.do_words) ? dna.do_words : [],
        dontWords: Array.isArray(dna?.forbidden_words) ? dna.forbidden_words : [],
        contentPillars: mergedPillars,
        primaryColor: dnaColors?.primary || kit?.primary_color || "",
        secondaryColor: dnaColors?.secondary || kit?.secondary_color || "",
        accentColor: dnaColors?.accent || kit?.accent_color || "",
        logoUrl: mergedLogo,
      },
      studioProjects,
      catalogItems,
      whatsappInstances,
      canApprove,
    };
  },
);

export const generateEditorialCopyWithBrandDna = createServerFn({ method: "POST" })
  .validator(
    z.object({
      topic: z.string().min(2).max(300),
      channels: z.array(EditorialDestinationSchema).min(1),
      postType: EditorialPostTypeSchema.default("story"),
      offerTitle: z.string().max(200).optional(),
      offerPriceCents: z.number().int().nonnegative().optional().nullable(),
      seasonalLabel: z.string().max(120).optional(),
      selectedPillar: z.string().max(120).optional(),
      targetUrl: z.string().max(500).optional(),
      campaignName: z.string().max(120).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "content"]);
    const storeId = identity.store_id;

    const [{ data: storeRow }, { data: dnaRow }, { data: kitRow }] = await Promise.all([
      supabase.from("stores").select("name, slug").eq("id", storeId).maybeSingle(),
      supabase
        .from("brand_dna_profiles")
        .select("archetype, tone_of_voice, tone_rules, do_words, forbidden_words, content_pillars")
        .eq("store_id", storeId)
        .maybeSingle(),
      supabase
        .from("brand_kits")
        .select("brand_name, archetype, tone_of_voice, values")
        .eq("store_id", storeId)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const companyName = String(storeRow?.name || kitRow?.brand_name || "Marca Oficial");
    const brandProfile: BrandDnaCopyProfile = {
      companyName,
      archetype: dnaRow?.archetype || kitRow?.archetype || "",
      toneOfVoice: dnaRow?.tone_of_voice || kitRow?.tone_of_voice || "",
      toneRules: Array.isArray(dnaRow?.tone_rules) ? dnaRow.tone_rules : [],
      doWords: Array.isArray(dnaRow?.do_words) ? dnaRow.do_words : [],
      dontWords: Array.isArray(dnaRow?.forbidden_words) ? dnaRow.forbidden_words : [],
      contentPillars:
        Array.isArray(dnaRow?.content_pillars) && dnaRow.content_pillars.length > 0
          ? dnaRow.content_pillars
          : Array.isArray(kitRow?.values)
            ? kitRow.values
            : [],
    };

    const offerPriceFormatted =
      typeof data.offerPriceCents === "number" && data.offerPriceCents > 0
        ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
            data.offerPriceCents / 100,
          )
        : undefined;

    const utmUrl = data.targetUrl
      ? buildEditorialUtmUrl({
          target_url: data.targetUrl,
          campaign_name: data.campaignName,
          utm_source: data.channels[0]?.startsWith("whatsapp") ? "whatsapp" : "instagram",
          utm_medium: "editorial",
        })
      : undefined;

    const systemPrompt = [
      "Você é o Copywriter Oficial da marca no Waesy.",
      "Retorne APENAS JSON válido sem markdown no formato: {\"title\":\"...\",\"caption\":\"...\",\"first_comment\":\"...\",\"hashtags\":[\"...\"]}.",
      "REGRAS OBRIGATÓRIAS:",
      "- Escreva em português brasileiro natural, direto e comercial, sem clichês genéricos e sem emojis.",
      "- Nunca invente descontos, preços ou datas que não foram fornecidos.",
      brandProfile.archetype ? `- Arquétipo da marca: ${brandProfile.archetype}` : "",
      brandProfile.toneOfVoice ? `- Tom de voz: ${brandProfile.toneOfVoice}` : "",
      brandProfile.toneRules?.length ? `- Regras de tom: ${brandProfile.toneRules.join("; ")}` : "",
      brandProfile.doWords?.length
        ? `- Palavras recomendadas (use quando natural): ${brandProfile.doWords.join(", ")}`
        : "",
      brandProfile.dontWords?.length
        ? `- Palavras PROIBIDAS (NUNCA escreva): ${brandProfile.dontWords.join(", ")}`
        : "",
      brandProfile.contentPillars?.length
        ? `- Pilares de conteúdo: ${brandProfile.contentPillars.join(", ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const userPrompt = [
      `Marca: ${companyName}`,
      `Tema / Briefing: ${data.topic}`,
      `Tipo: ${data.postType}`,
      `Canais de destino: ${data.channels.join(", ")}`,
      data.offerTitle ? `Oferta vinculada: ${data.offerTitle}` : "",
      offerPriceFormatted ? `Preço real da oferta: ${offerPriceFormatted}` : "",
      data.seasonalLabel ? `Data sazonal: ${data.seasonalLabel}` : "",
      data.selectedPillar ? `Pilar prioritário: ${data.selectedPillar}` : "",
      utmUrl ? `Link com UTM: ${utmUrl}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const aiRes = await executeUnifiedAiCall({
        systemPrompt,
        userPrompt,
        responseFormat: "json_object",
        temperature: 0.45,
      });
      let parsed: any = aiRes.parsedJson;
      if (!parsed && aiRes.content) {
        const cleaned = aiRes.content.replace(/```(?:json)?\s*([\s\S]*?)```/i, "$1").trim();
        parsed = JSON.parse(cleaned);
      }
      if (parsed && typeof parsed.caption === "string" && parsed.caption.trim()) {
        const dontWords = brandProfile.dontWords || [];
        return {
          title: sanitizeTextAgainstDontWords(String(parsed.title || data.topic), dontWords).slice(0, 120),
          caption: sanitizeTextAgainstDontWords(String(parsed.caption), dontWords),
          firstComment: sanitizeTextAgainstDontWords(String(parsed.first_comment || ""), dontWords),
          hashtags: (Array.isArray(parsed.hashtags)
            ? parsed.hashtags
                .map((h: unknown) => String(h || "").replace(/^#/, "").trim())
                .filter((h: string) => h.length >= 2)
                .filter(
                  (h: string) =>
                    !dontWords.some((dw) => dw.toLowerCase() === h.toLowerCase()),
                )
                .slice(0, 8)
            : []) as string[],
          generationMode: "ai" as const,
          brandDnaApplied: Boolean(brandProfile.archetype || brandProfile.toneOfVoice),
        };
      }
    } catch {
      // Fallback explícito e honesto baseado estritamente nas regras do Brand DNA sem falhar a UX
    }

    const fallback = composeDeterministicBrandDnaCopy({
      brand: brandProfile,
      topic: data.topic,
      channels: data.channels,
      offerTitle: data.offerTitle,
      offerPriceFormatted,
      seasonalLabel: data.seasonalLabel,
      selectedPillar: data.selectedPillar,
      utmUrl,
    });

    return {
      ...fallback,
      generationMode: "brand_dna_rules" as const,
      brandDnaApplied: Boolean(brandProfile.archetype || brandProfile.toneOfVoice),
    };
  });

async function patchLegacyEventMetaField(
  supabase: any,
  storeId: string,
  postId: string,
  metaPatch: Partial<EditorialExtendedMeta>,
) {
  const { data: ev } = await supabase
    .from("events")
    .select("id, description")
    .eq("id", postId)
    .eq("store_id", storeId)
    .maybeSingle();
  if (!ev) return;
  const decoded = decodeEditorialDescription(ev.description);
  await supabase
    .from("events")
    .update({
      description: encodeEditorialDescription(
        decoded.type || "flyer",
        decoded.content,
        decoded.imageUrl,
        decoded.channel || "all",
        { ...(decoded.extended || {}), ...metaPatch },
      ),
    })
    .eq("id", postId)
    .eq("store_id", storeId);
}

export async function _createEditorialPipeTaskForStore(
  supabase: any,
  storeId: string,
  actorProfileId: string | null,
  data: {
    postId: string;
    title: string;
    channels: EditorialDestinationChannel[];
    scheduledFor: string;
    briefing?: string;
    assigneeRole: "designer" | "social_media" | "copywriter";
  },
) {
  const taskCode = `EDT-${Math.floor(1000 + Math.random() * 9000)}`;
  const roleLabel =
    data.assigneeRole === "designer"
      ? "Design / Arte"
      : data.assigneeRole === "copywriter"
        ? "Copy / Legenda"
        : "Social Media";
  const description = [
    `Produção editorial (${roleLabel}) vinculada ao Calendário Editorial.`,
    data.channels.length ? `Canais: ${data.channels.join(", ")}` : "",
    data.briefing ? `Briefing: ${data.briefing}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const { data: createdTask, error } = await supabase
    .from("workspace_tasks")
    .insert({
      store_id: storeId,
      task_code: taskCode,
      created_by_profile_id: actorProfileId,
      title: `[Editorial] ${data.title}`.slice(0, 195),
      description,
      priority: "medium",
      status: "todo",
      kanban_column_id: "todo",
      due_date: new Date(data.scheduledFor).toISOString(),
      context_type: "service",
      context_id: data.postId,
      context_label: "Calendário Editorial",
      tags: ["editorial", data.assigneeRole, ...data.channels.slice(0, 3)],
      is_my_day: false,
      estimated_minutes: 45,
      recurrence: "none",
      custom_fields: {
        editorial_post_id: data.postId,
        editorial_channels: data.channels,
        role_hint: data.assigneeRole,
      },
    })
    .select("id, task_code, title")
    .single();

  if (error || !createdTask) {
    throw new Error(error?.message || "Falha ao criar tarefa no Pipe.");
  }

  const calLinkRes = await supabase
    .from("editorial_calendar_posts")
    .update({ linked_task_id: createdTask.id, updated_at: new Date().toISOString() })
    .eq("id", data.postId)
    .eq("store_id", storeId);

  if (calLinkRes?.error && isMissingRelationError(calLinkRes.error)) {
    await patchLegacyEventMetaField(supabase, storeId, data.postId, {
      linked_task_id: createdTask.id,
    });
  } else {
    await patchLegacyEventMetaField(supabase, storeId, data.postId, {
      linked_task_id: createdTask.id,
    });
  }

  return {
    taskId: createdTask.id as string,
    taskCode: createdTask.task_code as string,
    title: createdTask.title as string,
  };
}

export const createEditorialPipeTask = createServerFn({ method: "POST" })
  .validator(
    z.object({
      postId: z.string().min(1),
      title: z.string().min(2).max(200),
      channels: z.array(EditorialDestinationSchema).default([]),
      scheduledFor: z.string(),
      briefing: z.string().max(2000).optional(),
      assigneeRole: z.enum(["designer", "social_media", "copywriter"]).default("designer"),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "content"]);
    return _createEditorialPipeTaskForStore(supabase, identity.store_id, identity.id || null, data);
  });

export async function _syncEditorialPostToWhatsAppCampaignForStore(
  supabase: any,
  storeId: string,
  actorProfileId: string | null,
  data: {
    postId: string;
    channelInstanceId: string;
    name: string;
    messageText: string;
    scheduledFor?: string | null;
  },
) {
  const campaign = await createWhatsAppCampaignForStore(supabase, storeId, actorProfileId, {
    name: data.name.slice(0, 120),
    description: data.messageText,
    channelInstanceId: data.channelInstanceId,
    messageType: "text",
    templateParameters: [],
    audienceFilter: { respect_business_hours: true, editorial_post_id: data.postId },
    scheduledAt: data.scheduledFor || null,
  });

  await supabase
    .from("editorial_calendar_posts")
    .update({
      linked_whatsapp_campaign_id: campaign.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", data.postId)
    .eq("store_id", storeId);

  await patchLegacyEventMetaField(supabase, storeId, data.postId, {
    linked_whatsapp_campaign_id: campaign.id,
  });

  return {
    campaignId: campaign.id as string,
    name: campaign.name as string,
    status: campaign.status as string,
  };
}

export const syncEditorialPostToWhatsAppCampaign = createServerFn({ method: "POST" })
  .validator(
    z.object({
      postId: z.string().min(1),
      channelInstanceId: z.string().uuid(),
      name: z.string().min(2).max(120),
      messageText: z.string().min(2).max(2000),
      scheduledFor: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    return _syncEditorialPostToWhatsAppCampaignForStore(
      supabase,
      identity.store_id,
      identity.id || null,
      data,
    );
  });
