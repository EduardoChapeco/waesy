/**
 * Políticas Comerciais, Catálogo de Canais e Governança de Sincronização (SSOT).
 * Módulo 100% puro (zero DOM / zero dependências de servidor), compartilhado entre BFF, motores e UI.
 */

export type DataSourceMode = "manual" | "api_auto" | "hybrid";

export type SyncProvider =
  | "none"
  | "meta_ads"
  | "google_ads"
  | "crm_leads"
  | "whatsapp"
  | "operator_sync"
  | "orders"
  | "marketplace";

export type SyncPolicyKey =
  | "meta_ads"
  | "google_ads"
  | "crm_leads"
  | "operator_sync_sheets"
  | "operator_sync_commissions"
  | "marketplace_orders";

export type ConflictResolutionMode = "preserve_manual" | "api_wins" | "manual_only";

export interface SyncPolicyEntry {
  enabled: boolean;
  mode: DataSourceMode;
}

export type SyncPoliciesMap = Record<SyncPolicyKey, SyncPolicyEntry>;

export interface StoreCommercialPolicy {
  commissions_enabled: boolean;
  agency_commission_enabled: boolean;
  seller_commission_enabled: boolean;
  over_commission_enabled: boolean;
  tiered_goals_enabled: boolean;
  goals_enabled: boolean;
  goals_channels_enabled: boolean;
  goals_team_enabled: boolean;
  default_agency_commission_pct: number;
  default_seller_commission_pct: number;
  default_over_commission_pct: number;
  conflict_resolution_mode: ConflictResolutionMode;
  sync_policies: SyncPoliciesMap;
  updated_at?: string | null;
}

export interface StoreCommercialChannel {
  id?: string;
  channel_key: string;
  label: string;
  is_active: boolean;
  is_archived: boolean;
  include_in_global_goal: boolean;
  data_source_mode: DataSourceMode;
  sync_provider: SyncProvider;
  is_sync_enabled: boolean;
  track_revenue: boolean;
  track_orders: boolean;
  track_leads: boolean;
  track_conversion: boolean;
  track_ad_spend: boolean;
  display_order: number;
}

export const DEFAULT_SYNC_POLICIES: SyncPoliciesMap = {
  meta_ads: { enabled: true, mode: "hybrid" },
  google_ads: { enabled: true, mode: "hybrid" },
  crm_leads: { enabled: true, mode: "hybrid" },
  operator_sync_sheets: { enabled: true, mode: "hybrid" },
  operator_sync_commissions: { enabled: true, mode: "hybrid" },
  marketplace_orders: { enabled: false, mode: "api_auto" },
};

export const DEFAULT_STORE_COMMERCIAL_POLICY: StoreCommercialPolicy = {
  commissions_enabled: true,
  agency_commission_enabled: true,
  seller_commission_enabled: true,
  over_commission_enabled: true,
  tiered_goals_enabled: true,
  goals_enabled: true,
  goals_channels_enabled: true,
  goals_team_enabled: true,
  default_agency_commission_pct: 0,
  default_seller_commission_pct: 0,
  default_over_commission_pct: 0,
  conflict_resolution_mode: "preserve_manual",
  sync_policies: DEFAULT_SYNC_POLICIES,
  updated_at: null,
};

export function normalizeStoreCommercialPolicy(
  raw?: Partial<Record<string, any>> | null,
): StoreCommercialPolicy {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_STORE_COMMERCIAL_POLICY,
      sync_policies: {
        meta_ads: { ...DEFAULT_SYNC_POLICIES.meta_ads },
        google_ads: { ...DEFAULT_SYNC_POLICIES.google_ads },
        crm_leads: { ...DEFAULT_SYNC_POLICIES.crm_leads },
        operator_sync_sheets: { ...DEFAULT_SYNC_POLICIES.operator_sync_sheets },
        operator_sync_commissions: { ...DEFAULT_SYNC_POLICIES.operator_sync_commissions },
        marketplace_orders: { ...DEFAULT_SYNC_POLICIES.marketplace_orders },
      },
    };
  }

  const rawSync = (raw.sync_policies && typeof raw.sync_policies === "object"
    ? raw.sync_policies
    : {}) as Record<string, any>;

  const parseSyncEntry = (key: SyncPolicyKey): SyncPolicyEntry => {
    const def = DEFAULT_SYNC_POLICIES[key];
    const item = rawSync[key];
    if (!item || typeof item !== "object") return { ...def };
    const mode: DataSourceMode =
      item.mode === "manual" || item.mode === "api_auto" || item.mode === "hybrid"
        ? item.mode
        : def.mode;
    return {
      enabled: typeof item.enabled === "boolean" ? item.enabled : def.enabled,
      mode,
    };
  };

  const conflictMode: ConflictResolutionMode =
    raw.conflict_resolution_mode === "api_wins" ||
    raw.conflict_resolution_mode === "manual_only" ||
    raw.conflict_resolution_mode === "preserve_manual"
      ? raw.conflict_resolution_mode
      : "preserve_manual";

  return {
    commissions_enabled: raw.commissions_enabled !== false,
    agency_commission_enabled: raw.agency_commission_enabled !== false,
    seller_commission_enabled: raw.seller_commission_enabled !== false,
    over_commission_enabled: raw.over_commission_enabled !== false,
    tiered_goals_enabled: raw.tiered_goals_enabled !== false,
    goals_enabled: raw.goals_enabled !== false,
    goals_channels_enabled: raw.goals_channels_enabled !== false,
    goals_team_enabled: raw.goals_team_enabled !== false,
    default_agency_commission_pct: clampPct(raw.default_agency_commission_pct, 0),
    default_seller_commission_pct: clampPct(raw.default_seller_commission_pct, 0),
    default_over_commission_pct: clampPct(raw.default_over_commission_pct, 0),
    conflict_resolution_mode: conflictMode,
    sync_policies: {
      meta_ads: parseSyncEntry("meta_ads"),
      google_ads: parseSyncEntry("google_ads"),
      crm_leads: parseSyncEntry("crm_leads"),
      operator_sync_sheets: parseSyncEntry("operator_sync_sheets"),
      operator_sync_commissions: parseSyncEntry("operator_sync_commissions"),
      marketplace_orders: parseSyncEntry("marketplace_orders"),
    },
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : null,
  };
}

function clampPct(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Number(num.toFixed(2))));
}

export function normalizeChannelKey(input: string): string {
  return String(input || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

/**
 * Gera os canais iniciais (seed editavel) conforme o nicho da loja.
 * Apos o seed, a loja e soberana: pode editar, desativar, remover ou adicionar qualquer canal.
 */
export function buildDefaultChannelsForNiche(nicheId: string): StoreCommercialChannel[] {
  const norm = String(nicheId || "retail").toLowerCase().trim();

  if (norm === "tourism") {
    return [
      {
        channel_key: "meta_ads",
        label: "Meta Ads (Instagram / Facebook)",
        is_active: true,
        is_archived: false,
        include_in_global_goal: true,
        data_source_mode: "hybrid",
        sync_provider: "meta_ads",
        is_sync_enabled: true,
        track_revenue: true,
        track_orders: true,
        track_leads: true,
        track_conversion: true,
        track_ad_spend: true,
        display_order: 1,
      },
      {
        channel_key: "google_ads",
        label: "Google Ads / Pesquisa",
        is_active: true,
        is_archived: false,
        include_in_global_goal: true,
        data_source_mode: "hybrid",
        sync_provider: "google_ads",
        is_sync_enabled: true,
        track_revenue: true,
        track_orders: true,
        track_leads: true,
        track_conversion: true,
        track_ad_spend: true,
        display_order: 2,
      },
      {
        channel_key: "whatsapp",
        label: "WhatsApp / Atendimento Direto",
        is_active: true,
        is_archived: false,
        include_in_global_goal: true,
        data_source_mode: "hybrid",
        sync_provider: "whatsapp",
        is_sync_enabled: true,
        track_revenue: true,
        track_orders: true,
        track_leads: true,
        track_conversion: true,
        track_ad_spend: false,
        display_order: 3,
      },
      {
        channel_key: "balcao_presencial",
        label: "Balcão / Loja Física",
        is_active: true,
        is_archived: false,
        include_in_global_goal: true,
        data_source_mode: "manual",
        sync_provider: "none",
        is_sync_enabled: false,
        track_revenue: true,
        track_orders: true,
        track_leads: false,
        track_conversion: false,
        track_ad_spend: false,
        display_order: 4,
      },
      {
        channel_key: "indicacao",
        label: "Indicação / Recorrência",
        is_active: true,
        is_archived: false,
        include_in_global_goal: true,
        data_source_mode: "manual",
        sync_provider: "none",
        is_sync_enabled: false,
        track_revenue: true,
        track_orders: true,
        track_leads: false,
        track_conversion: false,
        track_ad_spend: false,
        display_order: 5,
      },
      {
        channel_key: "vitrine_online",
        label: "Vitrine Online / Site",
        is_active: true,
        is_archived: false,
        include_in_global_goal: true,
        data_source_mode: "hybrid",
        sync_provider: "crm_leads",
        is_sync_enabled: true,
        track_revenue: true,
        track_orders: true,
        track_leads: true,
        track_conversion: true,
        track_ad_spend: false,
        display_order: 6,
      },
      {
        channel_key: "corporativo",
        label: "Corporativo / B2B",
        is_active: true,
        is_archived: false,
        include_in_global_goal: true,
        data_source_mode: "manual",
        sync_provider: "none",
        is_sync_enabled: false,
        track_revenue: true,
        track_orders: true,
        track_leads: false,
        track_conversion: false,
        track_ad_spend: false,
        display_order: 7,
      },
    ];
  }

  if (norm === "gastronomy") {
    return [
      createSeedChannel("balcao_pos", "Balcão / Salão", "orders", "hybrid", true, 1),
      createSeedChannel("vitrine_online", "Cardápio Digital / Link", "orders", "hybrid", true, 2),
      createSeedChannel("whatsapp", "WhatsApp", "whatsapp", "hybrid", true, 3),
      createSeedChannel("ifood", "iFood", "marketplace", "api_auto", false, 4),
      createSeedChannel("outros", "Outros Canais", "none", "manual", false, 5),
    ];
  }

  if (
    [
      "services",
      "beauty_salon",
      "barbershop",
      "aesthetics_clinic",
      "healthcare",
      "dental",
      "psychology",
      "vet_petshop",
      "fitness",
      "education",
      "maintenance",
    ].includes(norm)
  ) {
    return [
      createSeedChannel("meta_ads", "Meta Ads (Instagram / Facebook)", "meta_ads", "hybrid", true, 1, true),
      createSeedChannel("google_ads", "Google Ads / Pesquisa", "google_ads", "hybrid", true, 2, true),
      createSeedChannel("whatsapp", "WhatsApp / Agendamento Direto", "whatsapp", "hybrid", true, 3, false),
      createSeedChannel("balcao_presencial", "Atendimento Presencial", "none", "manual", false, 4, false),
      createSeedChannel("indicacao", "Indicação / Recorrência", "none", "manual", false, 5, false),
      createSeedChannel("vitrine_online", "Agendamento Online / Site", "crm_leads", "hybrid", true, 6, false),
    ];
  }

  if (["real_estate", "vehicles", "law_firm", "accounting", "events"].includes(norm)) {
    return [
      createSeedChannel("meta_ads", "Meta Ads (Instagram / Facebook)", "meta_ads", "hybrid", true, 1, true),
      createSeedChannel("google_ads", "Google Ads / Portais", "google_ads", "hybrid", true, 2, true),
      createSeedChannel("whatsapp", "WhatsApp / Atendimento", "whatsapp", "hybrid", true, 3, false),
      createSeedChannel("balcao_presencial", "Plantão / Escritório", "none", "manual", false, 4, false),
      createSeedChannel("indicacao", "Indicação / Parceiros", "none", "manual", false, 5, false),
      createSeedChannel("vitrine_online", "Vitrine Online / Site", "crm_leads", "hybrid", true, 6, false),
    ];
  }

  return [
    createSeedChannel("balcao_pos", "Balcão / PDV", "orders", "hybrid", true, 1),
    createSeedChannel("vitrine_online", "Loja Virtual / Link", "orders", "hybrid", true, 2),
    createSeedChannel("whatsapp", "WhatsApp", "whatsapp", "hybrid", true, 3),
    createSeedChannel("mercadolivre", "Mercado Livre", "marketplace", "api_auto", false, 4),
    createSeedChannel("amazon", "Amazon", "marketplace", "api_auto", false, 5),
    createSeedChannel("outros", "Outros Canais", "none", "manual", false, 6),
  ];
}

function createSeedChannel(
  channelKey: string,
  label: string,
  syncProvider: SyncProvider,
  dataSourceMode: DataSourceMode,
  isSyncEnabled: boolean,
  displayOrder: number,
  isPaidMedia = false,
): StoreCommercialChannel {
  return {
    channel_key: channelKey,
    label,
    is_active: true,
    is_archived: false,
    include_in_global_goal: true,
    data_source_mode: dataSourceMode,
    sync_provider: syncProvider,
    is_sync_enabled: isSyncEnabled,
    track_revenue: true,
    track_orders: true,
    track_leads: isPaidMedia || syncProvider === "crm_leads" || syncProvider === "whatsapp",
    track_conversion: isPaidMedia || syncProvider === "crm_leads" || syncProvider === "whatsapp",
    track_ad_spend: isPaidMedia,
    display_order: displayOrder,
  };
}

/**
 * Resolve se a sincronizacao de API esta efetivamente ativa para um canal/provedor.
 */
export function isChannelApiSyncActive(
  policy: StoreCommercialPolicy,
  channel: Pick<StoreCommercialChannel, "data_source_mode" | "sync_provider" | "is_sync_enabled">,
): boolean {
  if (policy.conflict_resolution_mode === "manual_only") return false;
  if (channel.data_source_mode === "manual") return false;
  if (!channel.is_sync_enabled) return false;
  if (channel.sync_provider === "none") return false;

  if (channel.sync_provider === "meta_ads") {
    return policy.sync_policies.meta_ads.enabled && policy.sync_policies.meta_ads.mode !== "manual";
  }
  if (channel.sync_provider === "google_ads") {
    return policy.sync_policies.google_ads.enabled && policy.sync_policies.google_ads.mode !== "manual";
  }
  if (channel.sync_provider === "crm_leads" || channel.sync_provider === "whatsapp") {
    return policy.sync_policies.crm_leads.enabled && policy.sync_policies.crm_leads.mode !== "manual";
  }
  if (channel.sync_provider === "operator_sync") {
    return (
      policy.sync_policies.operator_sync_sheets.enabled &&
      policy.sync_policies.operator_sync_sheets.mode !== "manual"
    );
  }
  if (channel.sync_provider === "marketplace") {
    return (
      policy.sync_policies.marketplace_orders.enabled &&
      policy.sync_policies.marketplace_orders.mode !== "manual"
    );
  }
  return true;
}

/**
 * Mescla um payload vindo de sincronizacao de API sobre um registro existente,
 * respeitando `conflict_resolution_mode` e os campos travados manualmente (`manual_locked_fields`).
 */
export function mergeApiPayloadRespectingManualLocks<T extends Record<string, any>>(params: {
  existingRow: Record<string, any> | null;
  incomingPayload: T;
  conflictMode: ConflictResolutionMode;
  lockedFields?: string[] | null;
  alwaysPreserveWhenLocked?: string[];
}): { shouldUpdate: boolean; mergedPatch: Record<string, any>; skippedLockedFields: string[] } {
  const { existingRow, incomingPayload, conflictMode, lockedFields, alwaysPreserveWhenLocked = [] } = params;

  if (!existingRow) {
    return {
      shouldUpdate: true,
      mergedPatch: { ...incomingPayload },
      skippedLockedFields: [],
    };
  }

  if (conflictMode === "manual_only") {
    return {
      shouldUpdate: false,
      mergedPatch: {},
      skippedLockedFields: Object.keys(incomingPayload),
    };
  }

  if (conflictMode === "api_wins") {
    return {
      shouldUpdate: true,
      mergedPatch: { ...incomingPayload },
      skippedLockedFields: [],
    };
  }

  const lockedSet = new Set<string>([
    ...(Array.isArray(lockedFields) ? lockedFields : []),
    ...(Array.isArray(existingRow.manual_locked_fields) ? existingRow.manual_locked_fields : []),
  ]);

  if (lockedSet.has("*")) {
    return {
      shouldUpdate: false,
      mergedPatch: {},
      skippedLockedFields: Object.keys(incomingPayload),
    };
  }

  const mergedPatch: Record<string, any> = {};
  const skippedLockedFields: string[] = [];

  for (const [key, value] of Object.entries(incomingPayload)) {
    const isFieldLocked = lockedSet.has(key) || (lockedSet.size > 0 && alwaysPreserveWhenLocked.includes(key));
    if (isFieldLocked) {
      skippedLockedFields.push(key);
      continue;
    }
    mergedPatch[key] = value;
  }

  return {
    shouldUpdate: Object.keys(mergedPatch).length > 0,
    mergedPatch,
    skippedLockedFields,
  };
}

export interface ChannelMetricForGoalReconciliation {
  is_active: boolean;
  include_in_global_goal: boolean;
  realized_cents: number;
  order_count: number;
  manual_realized_cents?: number | null;
  manual_orders_count?: number | null;
}

export interface GlobalGoalReconciliationResult {
  adjusted: boolean;
  realizedCents: number;
  ordersCount: number;
  averageTicketCents: number;
  projectedClosingCents: number;
  dailyRunRateCents: number;
  requiredDailyRunRateCents: number;
  percentAchieved: number;
  projectedPercent: number;
  status: "on_track" | "ahead" | "behind" | "achieved";
}

/**
 * Reconcilia KPIs globais de meta mensal com canais ativos, inclusão na meta global
 * e sobrescritas manuais (realizado/vendas), preservando o escopo pessoal do consultor.
 */
export function reconcileGlobalGoalMetricsFromChannels(params: {
  isPersonalScope: boolean;
  channels: ChannelMetricForGoalReconciliation[];
  monthlyGoalCents: number;
  elapsedDays: number;
  remainingDays: number;
  statisticalRealizedGrossCents: number;
  statisticalRealizedSalesCount: number;
  statisticalAverageTicketCents: number;
  statisticalP50GrossCents: number;
  statisticalDailyVelocityCents: number;
  statisticalRequiredDailyCents: number;
}): GlobalGoalReconciliationResult {
  const {
    isPersonalScope,
    channels,
    monthlyGoalCents,
    elapsedDays,
    remainingDays,
    statisticalRealizedGrossCents,
    statisticalRealizedSalesCount,
    statisticalAverageTicketCents,
    statisticalP50GrossCents,
    statisticalDailyVelocityCents,
    statisticalRequiredDailyCents,
  } = params;

  const adjusted =
    !isPersonalScope &&
    channels.length > 0 &&
    channels.some(
      (ch) =>
        !ch.is_active ||
        !ch.include_in_global_goal ||
        ch.manual_realized_cents != null ||
        ch.manual_orders_count != null,
    );

  const included = channels.filter((ch) => ch.is_active && ch.include_in_global_goal);
  const realizedCents = adjusted
    ? included.reduce((acc, ch) => acc + Math.max(0, Math.round(ch.realized_cents || 0)), 0)
    : statisticalRealizedGrossCents;
  const ordersCount = adjusted
    ? included.reduce((acc, ch) => acc + Math.max(0, Math.round(ch.order_count || 0)), 0)
    : statisticalRealizedSalesCount;
  const averageTicketCents =
    ordersCount > 0 ? Math.round(realizedCents / ordersCount) : statisticalAverageTicketCents;
  const realizedDelta = realizedCents - statisticalRealizedGrossCents;
  const projectedClosingCents = adjusted
    ? Math.max(realizedCents, statisticalP50GrossCents + realizedDelta)
    : statisticalP50GrossCents;
  const dailyRunRateCents =
    adjusted && elapsedDays > 0
      ? Math.round(realizedCents / elapsedDays)
      : statisticalDailyVelocityCents;
  const requiredDailyRunRateCents =
    adjusted && remainingDays > 0
      ? Math.max(0, Math.round((monthlyGoalCents - realizedCents) / remainingDays))
      : statisticalRequiredDailyCents;

  const percentAchieved =
    monthlyGoalCents > 0 ? Math.round((realizedCents / monthlyGoalCents) * 100) : 0;
  const projectedPercent =
    monthlyGoalCents > 0 ? Math.round((projectedClosingCents / monthlyGoalCents) * 100) : 0;

  let status: "on_track" | "ahead" | "behind" | "achieved" = "on_track";
  if (percentAchieved >= 100 && monthlyGoalCents > 0) status = "achieved";
  else if (projectedPercent >= 105) status = "ahead";
  else if (projectedPercent < 90 && monthlyGoalCents > 0) status = "behind";

  return {
    adjusted,
    realizedCents,
    ordersCount,
    averageTicketCents,
    projectedClosingCents,
    dailyRunRateCents,
    requiredDailyRunRateCents,
    percentAchieved,
    projectedPercent,
    status,
  };
}
