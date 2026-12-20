import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";
import { isManagerialRole } from "@/lib/rbac-permissions";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import {
  buildDefaultChannelsForNiche,
  normalizeChannelKey,
  normalizeStoreCommercialPolicy,
  type StoreCommercialChannel,
  type StoreCommercialPolicy,
} from "@/lib/commercial/commercial-policies";

const MANAGER_ROLES = [
  "owner",
  "store_owner",
  "proprietario",
  "admin",
  "manager",
  "gerente",
  "diretor",
  "finance",
  "financeiro",
] as const;

const SyncPolicyEntrySchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(["manual", "api_auto", "hybrid"]),
});

export const SaveCommercialPoliciesSchema = z.object({
  storeId: z.string().uuid().optional(),
  commissions_enabled: z.boolean(),
  agency_commission_enabled: z.boolean(),
  seller_commission_enabled: z.boolean(),
  over_commission_enabled: z.boolean(),
  tiered_goals_enabled: z.boolean(),
  goals_enabled: z.boolean(),
  goals_channels_enabled: z.boolean(),
  goals_team_enabled: z.boolean(),
  default_agency_commission_pct: z.number().min(0).max(100),
  default_seller_commission_pct: z.number().min(0).max(100),
  default_over_commission_pct: z.number().min(0).max(100),
  conflict_resolution_mode: z.enum(["preserve_manual", "api_wins", "manual_only"]),
  sync_policies: z.object({
    meta_ads: SyncPolicyEntrySchema,
    google_ads: SyncPolicyEntrySchema,
    crm_leads: SyncPolicyEntrySchema,
    operator_sync_sheets: SyncPolicyEntrySchema,
    operator_sync_commissions: SyncPolicyEntrySchema,
    marketplace_orders: SyncPolicyEntrySchema,
  }),
});

export const UpsertCommercialChannelSchema = z.object({
  storeId: z.string().uuid().optional(),
  id: z.string().uuid().optional(),
  channel_key: z.string().min(1).max(60).optional(),
  label: z.string().trim().min(1).max(120),
  is_active: z.boolean().default(true),
  is_archived: z.boolean().default(false),
  include_in_global_goal: z.boolean().default(true),
  data_source_mode: z.enum(["manual", "api_auto", "hybrid"]).default("hybrid"),
  sync_provider: z
    .enum([
      "none",
      "meta_ads",
      "google_ads",
      "crm_leads",
      "whatsapp",
      "operator_sync",
      "orders",
      "marketplace",
    ])
    .default("none"),
  is_sync_enabled: z.boolean().default(true),
  track_revenue: z.boolean().default(true),
  track_orders: z.boolean().default(true),
  track_leads: z.boolean().default(false),
  track_conversion: z.boolean().default(false),
  track_ad_spend: z.boolean().default(false),
  display_order: z.number().int().min(0).default(0),
});

export const ToggleCommercialChannelSchema = z.object({
  storeId: z.string().uuid().optional(),
  channelKey: z.string().min(1).max(60),
  is_active: z.boolean().optional(),
  is_archived: z.boolean().optional(),
  include_in_global_goal: z.boolean().optional(),
  is_sync_enabled: z.boolean().optional(),
  data_source_mode: z.enum(["manual", "api_auto", "hybrid"]).optional(),
});

function isMissingRelationOrColumnError(error: any): boolean {
  const msg = String(error?.message || error || "");
  const code = String(error?.code || "");
  return (
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST205" ||
    /does not exist|could not find the table|schema cache/i.test(msg)
  );
}

/**
 * Carrega a loja com exclusivamente colunas canonicas existentes na tabela `stores`.
 */
export async function loadCanonicalStoreForCommercial(
  supabase: ReturnType<typeof getServerClient>,
  storeId: string,
) {
  const { data, error } = await supabase
    .from("stores")
    .select("id, name, primary_niche_id, vertical_sku, enabled_niches, settings")
    .eq("id", storeId)
    .maybeSingle();

  if (error && isMissingRelationOrColumnError(error)) {
    const fallback = await supabase
      .from("stores")
      .select("id, name, settings")
      .eq("id", storeId)
      .maybeSingle();
    return fallback.data || null;
  }

  return data || null;
}

/**
 * Carrega a politica comercial do tenant (SSOT em `store_commercial_policies` com fallback seguro para `stores.settings`).
 */
export async function loadStoreCommercialPolicyServer(
  supabase: ReturnType<typeof getServerClient>,
  storeId: string,
  storeSettings?: Record<string, any> | null,
): Promise<StoreCommercialPolicy> {
  const { data, error } = await supabase
    .from("store_commercial_policies")
    .select("*")
    .eq("store_id", storeId)
    .maybeSingle();

  if (!error && data) {
    return normalizeStoreCommercialPolicy(data);
  }

  const settingsPolicy =
    storeSettings && typeof storeSettings === "object"
      ? (storeSettings as any).commercial_policies
      : null;

  return normalizeStoreCommercialPolicy(settingsPolicy);
}

/**
 * Carrega o catalogo de canais comerciais do tenant.
 * Se a loja ainda nao tiver nenhum canal salvo, inicializa com o seed editavel do nicho.
 */
export async function loadStoreCommercialChannelsServer(
  supabase: ReturnType<typeof getServerClient>,
  storeId: string,
  nicheId: string,
  storeSettings?: Record<string, any> | null,
  includeArchived = false,
): Promise<StoreCommercialChannel[]> {
  let query = supabase
    .from("store_commercial_channels")
    .select("*")
    .eq("store_id", storeId)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true });

  const { data, error } = await query;

  if (!error && Array.isArray(data) && data.length > 0) {
    const mapped: StoreCommercialChannel[] = data.map((row: any, idx: number) => ({
      id: row.id,
      channel_key: String(row.channel_key),
      label: String(row.label || row.channel_key),
      is_active: row.is_active !== false,
      is_archived: Boolean(row.is_archived),
      include_in_global_goal: row.include_in_global_goal !== false,
      data_source_mode:
        row.data_source_mode === "manual" ||
        row.data_source_mode === "api_auto" ||
        row.data_source_mode === "hybrid"
          ? row.data_source_mode
          : "hybrid",
      sync_provider: row.sync_provider || "none",
      is_sync_enabled: row.is_sync_enabled !== false,
      track_revenue: row.track_revenue !== false,
      track_orders: row.track_orders !== false,
      track_leads: Boolean(row.track_leads),
      track_conversion: Boolean(row.track_conversion),
      track_ad_spend: Boolean(row.track_ad_spend),
      display_order: Number(row.display_order ?? idx),
    }));
    return includeArchived ? mapped : mapped.filter((c) => !c.is_archived);
  }

  // Fallback para settings.commercial_channels caso a tabela ainda nao exista ou esteja vazia
  const settingsChannels =
    storeSettings && Array.isArray((storeSettings as any).commercial_channels)
      ? ((storeSettings as any).commercial_channels as StoreCommercialChannel[])
      : null;

  if (settingsChannels && settingsChannels.length > 0) {
    return includeArchived ? settingsChannels : settingsChannels.filter((c) => !c.is_archived);
  }

  // Seed inicial editavel baseado no nicho real da loja (apenas 1 vez)
  const seeded = buildDefaultChannelsForNiche(nicheId);
  if (!error) {
    try {
      await supabase.from("store_commercial_channels").upsert(
        seeded.map((ch) => ({
          store_id: storeId,
          channel_key: ch.channel_key,
          label: ch.label,
          is_active: ch.is_active,
          is_archived: ch.is_archived,
          include_in_global_goal: ch.include_in_global_goal,
          data_source_mode: ch.data_source_mode,
          sync_provider: ch.sync_provider,
          is_sync_enabled: ch.is_sync_enabled,
          track_revenue: ch.track_revenue,
          track_orders: ch.track_orders,
          track_leads: ch.track_leads,
          track_conversion: ch.track_conversion,
          track_ad_spend: ch.track_ad_spend,
          display_order: ch.display_order,
        })),
        { onConflict: "store_id,channel_key" },
      );
    } catch {
      // Nao bloqueia leitura se seed concorrente ou RLS restrito a membro nao-gestor
    }
  }

  return seeded;
}

async function mirrorChannelsToStoreSettings(
  supabase: ReturnType<typeof getServerClient>,
  storeId: string,
  channels: StoreCommercialChannel[],
) {
  const { data: storeRow } = await supabase
    .from("stores")
    .select("settings")
    .eq("id", storeId)
    .maybeSingle();
  const currentSettings =
    storeRow?.settings && typeof storeRow.settings === "object"
      ? (storeRow.settings as Record<string, any>)
      : {};
  await supabase
    .from("stores")
    .update({
      settings: {
        ...currentSettings,
        commercial_channels: channels,
      },
      updated_at: new Date().toISOString(),
    })
    .eq("id", storeId);
}

export const getCommercialGovernanceConfigFn = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        storeId: z.string().uuid().optional(),
        includeArchived: z.boolean().optional(),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data?.storeId);
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não identificada.");

    const store = await loadCanonicalStoreForCommercial(supabase, storeId);
    const semantics = getNicheSemantics(store || {});
    const settingsObj = (store?.settings as Record<string, any>) || {};

    const [policy, channels] = await Promise.all([
      loadStoreCommercialPolicyServer(supabase, storeId, settingsObj),
      loadStoreCommercialChannelsServer(
        supabase,
        storeId,
        semantics.nicheId,
        settingsObj,
        Boolean(data?.includeArchived),
      ),
    ]);

    return {
      storeId,
      nicheId: semantics.nicheId,
      isTourism: semantics.nicheId === "tourism",
      canEdit: isManagerialRole(identity.role),
      policy,
      channels,
    };
  });

export const saveCommercialPoliciesFn = createServerFn({ method: "POST" })
  .validator(SaveCommercialPoliciesSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, [...MANAGER_ROLES], data.storeId);
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não identificada.");

    const nowIso = new Date().toISOString();
    const normalized = normalizeStoreCommercialPolicy({ ...data, updated_at: nowIso });

    const { error } = await supabase.from("store_commercial_policies").upsert(
      {
        store_id: storeId,
        commissions_enabled: normalized.commissions_enabled,
        agency_commission_enabled: normalized.agency_commission_enabled,
        seller_commission_enabled: normalized.seller_commission_enabled,
        over_commission_enabled: normalized.over_commission_enabled,
        tiered_goals_enabled: normalized.tiered_goals_enabled,
        goals_enabled: normalized.goals_enabled,
        goals_channels_enabled: normalized.goals_channels_enabled,
        goals_team_enabled: normalized.goals_team_enabled,
        default_agency_commission_pct: normalized.default_agency_commission_pct,
        default_seller_commission_pct: normalized.default_seller_commission_pct,
        default_over_commission_pct: normalized.default_over_commission_pct,
        conflict_resolution_mode: normalized.conflict_resolution_mode,
        sync_policies: normalized.sync_policies,
        updated_by: identity.id,
        updated_at: nowIso,
      },
      { onConflict: "store_id" },
    );

    if (error && !isMissingRelationOrColumnError(error)) {
      throw new Error(`Erro ao salvar política comercial: ${error.message}`);
    }

    // Espelho seguro em stores.settings para compatibilidade imediata
    const { data: storeRow } = await supabase
      .from("stores")
      .select("settings")
      .eq("id", storeId)
      .maybeSingle();
    const currentSettings =
      storeRow?.settings && typeof storeRow.settings === "object"
        ? (storeRow.settings as Record<string, any>)
        : {};

    await supabase
      .from("stores")
      .update({
        settings: {
          ...currentSettings,
          commercial_policies: normalized,
          tourism_commission_defaults: {
            ...(currentSettings.tourism_commission_defaults || {}),
            default_agency_commission_pct: normalized.default_agency_commission_pct,
            commissions_enabled: normalized.commissions_enabled,
          },
        },
        updated_at: nowIso,
      })
      .eq("id", storeId);

    return { success: true, policy: normalized };
  });

export const upsertCommercialChannelFn = createServerFn({ method: "POST" })
  .validator(UpsertCommercialChannelSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, [...MANAGER_ROLES], data.storeId);
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não identificada.");

    const channelKey = normalizeChannelKey(data.channel_key || data.label);
    if (!channelKey) {
      throw new Error("Informe um nome válido para o canal comercial.");
    }

    const nowIso = new Date().toISOString();
    const rowPayload = {
      store_id: storeId,
      channel_key: channelKey,
      label: data.label.trim(),
      is_active: data.is_active,
      is_archived: data.is_archived,
      include_in_global_goal: data.include_in_global_goal,
      data_source_mode: data.data_source_mode,
      sync_provider: data.sync_provider,
      is_sync_enabled: data.is_sync_enabled,
      track_revenue: data.track_revenue,
      track_orders: data.track_orders,
      track_leads: data.track_leads,
      track_conversion: data.track_conversion,
      track_ad_spend: data.track_ad_spend,
      display_order: data.display_order,
      created_by: identity.id,
      updated_at: nowIso,
    };

    const { data: saved, error } = await supabase
      .from("store_commercial_channels")
      .upsert(rowPayload, { onConflict: "store_id,channel_key" })
      .select("*")
      .single();

    if (error && !isMissingRelationOrColumnError(error)) {
      throw new Error(`Erro ao salvar canal comercial: ${error.message}`);
    }

    const store = await loadCanonicalStoreForCommercial(supabase, storeId);
    const semantics = getNicheSemantics(store || {});
    const existingAll = await loadStoreCommercialChannelsServer(
      supabase,
      storeId,
      semantics.nicheId,
      (store?.settings as Record<string, any>) || {},
      true,
    );

    const nextChannel: StoreCommercialChannel = {
      id: saved?.id || data.id,
      channel_key: channelKey,
      label: data.label.trim(),
      is_active: data.is_active,
      is_archived: data.is_archived,
      include_in_global_goal: data.include_in_global_goal,
      data_source_mode: data.data_source_mode,
      sync_provider: data.sync_provider,
      is_sync_enabled: data.is_sync_enabled,
      track_revenue: data.track_revenue,
      track_orders: data.track_orders,
      track_leads: data.track_leads,
      track_conversion: data.track_conversion,
      track_ad_spend: data.track_ad_spend,
      display_order: data.display_order,
    };

    const mergedAll = existingAll.some((c) => c.channel_key === channelKey)
      ? existingAll.map((c) => (c.channel_key === channelKey ? nextChannel : c))
      : [...existingAll, nextChannel];

    await mirrorChannelsToStoreSettings(supabase, storeId, mergedAll);

    return { success: true, channel: nextChannel };
  });

export const toggleCommercialChannelFn = createServerFn({ method: "POST" })
  .validator(ToggleCommercialChannelSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, [...MANAGER_ROLES], data.storeId);
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não identificada.");

    const store = await loadCanonicalStoreForCommercial(supabase, storeId);
    const semantics = getNicheSemantics(store || {});
    const existingAll = await loadStoreCommercialChannelsServer(
      supabase,
      storeId,
      semantics.nicheId,
      (store?.settings as Record<string, any>) || {},
      true,
    );

    const target = existingAll.find((c) => c.channel_key === data.channelKey);
    if (!target) {
      throw new Error("Canal comercial não encontrado.");
    }

    const updated: StoreCommercialChannel = {
      ...target,
      ...(data.is_active !== undefined ? { is_active: data.is_active } : {}),
      ...(data.is_archived !== undefined ? { is_archived: data.is_archived } : {}),
      ...(data.include_in_global_goal !== undefined
        ? { include_in_global_goal: data.include_in_global_goal }
        : {}),
      ...(data.is_sync_enabled !== undefined ? { is_sync_enabled: data.is_sync_enabled } : {}),
      ...(data.data_source_mode !== undefined ? { data_source_mode: data.data_source_mode } : {}),
    };

    const { error } = await supabase
      .from("store_commercial_channels")
      .upsert(
        {
          store_id: storeId,
          channel_key: updated.channel_key,
          label: updated.label,
          is_active: updated.is_active,
          is_archived: updated.is_archived,
          include_in_global_goal: updated.include_in_global_goal,
          data_source_mode: updated.data_source_mode,
          sync_provider: updated.sync_provider,
          is_sync_enabled: updated.is_sync_enabled,
          track_revenue: updated.track_revenue,
          track_orders: updated.track_orders,
          track_leads: updated.track_leads,
          track_conversion: updated.track_conversion,
          track_ad_spend: updated.track_ad_spend,
          display_order: updated.display_order,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "store_id,channel_key" },
      );

    if (error && !isMissingRelationOrColumnError(error)) {
      throw new Error(`Erro ao atualizar canal comercial: ${error.message}`);
    }

    const nextAll = existingAll.map((c) =>
      c.channel_key === updated.channel_key ? updated : c,
    );
    await mirrorChannelsToStoreSettings(supabase, storeId, nextAll);

    return { success: true, channel: updated };
  });
