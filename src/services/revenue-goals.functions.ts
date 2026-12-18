import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { logSystemError } from "@/lib/logger";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { isManagerialRole } from "@/lib/rbac-permissions";
import {
  computeStatisticalGoalForecast,
  type DailySaleObservation,
  type HistoricalMonthPoint,
  type OpenPipelineDealInput,
  type StatisticalForecastResult,
} from "@/lib/goals/statistical-forecast";
import { executeAiCoreGateway } from "@/services/ai-core-gateway.functions";
import {
  buildDefaultChannelsForNiche,
  isChannelApiSyncActive,
  normalizeChannelKey,
  reconcileGlobalGoalMetricsFromChannels,
  type DataSourceMode,
  type StoreCommercialChannel,
  type StoreCommercialPolicy,
  type SyncProvider,
} from "@/lib/commercial/commercial-policies";
import {
  loadCanonicalStoreForCommercial,
  loadStoreCommercialChannelsServer,
  loadStoreCommercialPolicyServer,
} from "@/services/commercial-policies.functions";

export interface ChannelGoalProgressDTO {
  channel: string;
  channel_label: string;
  is_active: boolean;
  include_in_global_goal: boolean;
  data_source_mode: DataSourceMode;
  sync_provider: SyncProvider;
  is_sync_enabled: boolean;
  effective_sync_active: boolean;
  track_revenue: boolean;
  track_orders: boolean;
  track_leads: boolean;
  track_conversion: boolean;
  track_ad_spend: boolean;
  target_cents: number;
  realized_cents: number;
  api_realized_cents?: number;
  manual_realized_cents?: number | null;
  agency_revenue_cents?: number;
  percent_achieved: number;
  order_count: number;
  manual_orders_count?: number | null;
  leads_goal?: number;
  leads_count?: number;
  api_leads_count?: number;
  manual_leads_count?: number | null;
  conversion_rate_pct?: number;
  benchmark_conversion_pct?: number;
  ad_spend_budget_cents?: number;
  ad_spend_cents?: number;
  api_ad_spend_cents?: number;
  manual_ad_spend_cents?: number | null;
  benchmark_cpl_cents?: number;
  cpl_cents?: number;
}

export interface AgentGoalBreakdownDTO {
  profile_id: string | null;
  agent_name: string;
  is_active_in_goals: boolean;
  is_commission_enabled: boolean;
  sales_count: number;
  gross_realized_cents: number;
  agency_revenue_cents: number;
  gross_goal_cents: number;
  agency_revenue_goal_cents?: number;
  percent_achieved: number;
}

export interface RevenueGoalsAndForecastDTO {
  niche_id: string;
  is_tourism: boolean;
  can_edit_goals: boolean;
  is_personal_scope: boolean;
  competence_month: string;
  month_label: string;
  days_in_month: number;
  elapsed_days: number;
  remaining_days: number;
  monthly_goal_cents: number;
  agency_revenue_goal_cents: number;
  realized_cents: number;
  realized_agency_revenue_cents: number;
  realized_net_profit_cents: number;
  percent_achieved: number;
  projected_closing_cents: number;
  projected_percent: number;
  daily_run_rate_cents: number;
  required_daily_run_rate_cents: number;
  orders_count: number;
  orders_goal: number;
  average_ticket_cents: number;
  average_ticket_goal_cents: number;
  status: "on_track" | "ahead" | "behind" | "achieved";
  policy: StoreCommercialPolicy;
  channels: ChannelGoalProgressDTO[];
  all_channels: StoreCommercialChannel[];
  archived_channels: StoreCommercialChannel[];
  agents_breakdown: AgentGoalBreakdownDTO[];
  statistical: StatisticalForecastResult;
}

function getNicheChannelLabels(nicheId: string): Record<string, string> {
  const seeded = buildDefaultChannelsForNiche(nicheId);
  return Object.fromEntries(seeded.map((ch) => [ch.channel_key, ch.label]));
}

export const getRevenueGoalsAndForecast = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        storeId: z.string().uuid().optional(),
        year: z.number().int().optional(),
        month: z.number().int().min(1).max(12).optional(),
        agentProfileId: z.string().uuid().optional(),
      })
      .optional(),
  )
  .handler(async ({ data }): Promise<RevenueGoalsAndForecastDTO> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data?.storeId);

    const targetStoreId = identity.store_id;
    const canManageGoals = isManagerialRole(identity.role);
    const isPersonalScope = !canManageGoals;
    const scopedAgentId = isPersonalScope
      ? identity.id
      : data?.agentProfileId || undefined;

    const now = new Date();
    const targetYear = data?.year || now.getFullYear();
    const targetMonthNum = data?.month || now.getMonth() + 1;
    const targetMonthIdx = targetMonthNum - 1;
    const competenceMonth = `${targetYear}-${String(targetMonthNum).padStart(2, "0")}`;

    const monthNames = [
      "Janeiro",
      "Fevereiro",
      "Março",
      "Abril",
      "Maio",
      "Junho",
      "Julho",
      "Agosto",
      "Setembro",
      "Outubro",
      "Novembro",
      "Dezembro",
    ];
    const monthLabel = `${monthNames[targetMonthIdx]} de ${targetYear}`;

    const store = await loadCanonicalStoreForCommercial(supabase, targetStoreId);
    const semantics = getNicheSemantics(store || {});
    const isTourism = semantics.nicheId === "tourism";
    const storeSettingsObj =
      store?.settings && typeof store.settings === "object"
        ? (store.settings as Record<string, any>)
        : {};
    const settingsGoals = storeSettingsObj.revenue_goals || {};
    const settingsByMonth =
      (storeSettingsObj.revenue_goals_by_month?.[competenceMonth] as Record<string, any>) || {};
    const settingsChannelOverrides =
      (settingsByMonth.channel_overrides as Record<string, any>) || {};

    const [policy, configuredChannels, { data: targetRows }, { data: agentProfilesRows }] =
      await Promise.all([
        loadStoreCommercialPolicyServer(supabase, targetStoreId, storeSettingsObj),
        loadStoreCommercialChannelsServer(
          supabase,
          targetStoreId,
          semantics.nicheId,
          storeSettingsObj,
          true,
        ),
        supabase
          .from("agency_goal_targets")
          .select("*")
          .eq("store_id", targetStoreId)
          .eq("competence_month", competenceMonth),
        supabase
          .from("agency_agent_commission_profiles")
          .select("profile_id, user_id, is_commission_enabled, include_in_team_goals")
          .eq("store_id", targetStoreId)
          .then((r) => r, () => ({ data: [] as any[] })),
      ]);

    const agentFlagsByProfile = new Map<
      string,
      { isCommissionEnabled: boolean; includeInTeamGoals: boolean }
    >();
    for (const ap of (agentProfilesRows as any[]) || []) {
      const pid = ap.profile_id || ap.user_id;
      if (!pid) continue;
      agentFlagsByProfile.set(String(pid), {
        isCommissionEnabled: ap.is_commission_enabled !== false,
        includeInTeamGoals: ap.include_in_team_goals !== false,
      });
    }

    const agencyGoalRow = (targetRows || []).find((t: any) => t.target_scope === "agency");
    const personalGoalRow = scopedAgentId
      ? (targetRows || []).find(
          (t: any) => t.target_scope === "agent" && t.agent_profile_id === scopedAgentId,
        )
      : null;

    const monthlyGoalCents = isPersonalScope
      ? Number(personalGoalRow?.gross_goal_cents || 0)
      : Number(
          agencyGoalRow?.gross_goal_cents ??
            settingsByMonth.monthly_goal_cents ??
            settingsGoals.monthly_goal_cents ??
            0,
        );

    const agencyRevenueGoalCents = isPersonalScope
      ? Number(personalGoalRow?.agency_revenue_goal_cents || 0)
      : Number(
          agencyGoalRow?.agency_revenue_goal_cents ??
            settingsByMonth.agency_revenue_goal_cents ??
            settingsGoals.agency_revenue_goal_cents ??
            0,
        );

    const ordersGoal = isPersonalScope
      ? Number(personalGoalRow?.sales_count_goal || 0)
      : Number(
          agencyGoalRow?.sales_count_goal ??
            settingsByMonth.orders_goal ??
            settingsGoals.orders_goal ??
            0,
        );

    const averageTicketGoalCents = isPersonalScope
      ? Number(personalGoalRow?.avg_ticket_goal_cents || 0)
      : Number(
          agencyGoalRow?.avg_ticket_goal_cents ??
            settingsByMonth.average_ticket_goal_cents ??
            settingsGoals.average_ticket_goal_cents ??
            0,
        );

    const configuredChannelGoals: Record<string, number> = {
      ...(settingsGoals.channel_goals || {}),
      ...(settingsByMonth.channel_goals || {}),
    };
    for (const row of targetRows || []) {
      if (row.target_scope === "channel" && row.channel_key) {
        configuredChannelGoals[row.channel_key] = Number(row.gross_goal_cents || 0);
      }
    }

    const nonArchivedChannels = configuredChannels.filter((c) => !c.is_archived);
    const archivedChannels = configuredChannels.filter((c) => c.is_archived);
    const channelConfigByKey = new Map<string, StoreCommercialChannel>(
      nonArchivedChannels.map((c) => [c.channel_key, c]),
    );

    // Buscar histórico dos últimos 12 meses para sazonalidade empírica
    const histStartDate = new Date(Date.UTC(targetYear - 1, targetMonthIdx, 1)).toISOString().slice(0, 10);
    const monthEndStr = new Date(Date.UTC(targetYear, targetMonthIdx + 1, 0, 23, 59, 59, 999)).toISOString();

    const dailyObservations: DailySaleObservation[] = [];
    const historicalMonthsMap = new Map<string, HistoricalMonthPoint>();
    const openPipelineDeals: OpenPipelineDealInput[] = [];
    const channelsList: ChannelGoalProgressDTO[] = [];
    const agentsBreakdown: AgentGoalBreakdownDTO[] = [];

    if (isTourism) {
      let sheetsQuery = supabase
        .from("travel_sale_financial_sheets")
        .select("id, trip_id, sale_date, competence_month, gross_sale_cents, agency_revenue_cents, net_result_cents, primary_operator, seller_profile_id, seller_name, lead_origin_channel, booking_status")
        .eq("store_id", targetStoreId)
        .neq("booking_status", "cancelada")
        .gte("sale_date", histStartDate);

      if (scopedAgentId) {
        sheetsQuery = sheetsQuery.eq("seller_profile_id", scopedAgentId);
      }

      let leadsQuery = supabase
        .from("leads_crm")
        .select("id, full_name, destination, status, pipeline_stage, estimated_value_cents, assigned_to, source, lead_source_detail, custom_fields, created_at")
        .eq("store_id", targetStoreId)
        .gte("created_at", `${competenceMonth}-01T00:00:00-03:00`)
        .lte("created_at", monthEndStr);

      if (scopedAgentId) {
        leadsQuery = leadsQuery.eq("assigned_to", scopedAgentId);
      }

      let openLeadsQuery = supabase
        .from("leads_crm")
        .select("id, full_name, destination, status, pipeline_stage, estimated_value_cents, assigned_to, created_at")
        .eq("store_id", targetStoreId)
        .not("status", "in", "(won,lost,cancelled)");

      if (scopedAgentId) {
        openLeadsQuery = openLeadsQuery.eq("assigned_to", scopedAgentId);
      }

      let propsQuery = supabase
        .from("travel_proposals")
        .select("id, title, client_name, status, pricing, seller_profile_id:created_by_profile_id, created_at")
        .eq("store_id", targetStoreId)
        .in("status", ["sent", "viewed", "negotiation"]);

      if (scopedAgentId) {
        propsQuery = propsQuery.eq("created_by_profile_id", scopedAgentId);
      }

      const [
        { data: sheets },
        { data: monthLeads },
        { data: leads },
        { data: proposals },
        { data: members },
        { data: employees },
        { data: tripsOrigin },
        { data: adMetrics },
      ] = await Promise.all([
        sheetsQuery,
        leadsQuery,
        openLeadsQuery,
        propsQuery,
        supabase
          .from("workspace_members")
          .select("profile_id, role, profiles(id, full_name)")
          .eq("store_id", targetStoreId)
          .eq("is_active", true),
        supabase
          .from("employees")
          .select("id, profile_id, full_name")
          .eq("store_id", targetStoreId),
        supabase
          .from("tourism_trips")
          .select("id, financial_details")
          .eq("store_id", targetStoreId)
          .gte("created_at", `${histStartDate}T00:00:00-03:00`),
        supabase
          .from("store_ad_daily_metrics")
          .select("channel, spend_cents, leads_count, metric_date")
          .eq("store_id", targetStoreId)
          .gte("metric_date", `${competenceMonth}-01`)
          .lte("metric_date", monthEndStr.slice(0, 10))
          .then((r) => r, () => ({ data: [] as any[] })),
      ]);

      const normalizeLeadChannel = (rawSource?: string | null, customFields?: any): string => {
        const utm = String(customFields?.utm_source || "").toLowerCase();
        const src = String(rawSource || "").toLowerCase();
        if (utm.includes("facebook") || utm.includes("instagram") || utm.includes("meta") || src.includes("meta") || src.includes("instagram") || src.includes("facebook")) {
          return "meta_ads";
        }
        if (utm.includes("google") || src.includes("google")) return "google_ads";
        if (src.includes("balcao") || src.includes("presencial") || src.includes("loja")) return "balcao_presencial";
        if (src.includes("indicacao")) return "indicacao";
        if (src.includes("site") || src.includes("vitrine")) return "vitrine_online";
        if (src.includes("corp")) return "corporativo";
        return "whatsapp";
      };

      const leadsCountByChannel = new Map<string, number>();
      for (const ml of monthLeads || []) {
        const ch = normalizeLeadChannel((ml as any).source || (ml as any).lead_source_detail, (ml as any).custom_fields);
        leadsCountByChannel.set(ch, (leadsCountByChannel.get(ch) || 0) + 1);
      }

      const adSpendByChannel = new Map<string, number>();
      for (const m of (adMetrics as any[]) || []) {
        const rawChan = String(m.channel || m.platform || "").toLowerCase();
        const ch = rawChan.includes("google") ? "google_ads" : "meta_ads";
        adSpendByChannel.set(ch, (adSpendByChannel.get(ch) || 0) + Number(m.spend_cents || 0));
      }

      const tripOriginMap = new Map<string, string>();
      for (const tr of tripsOrigin || []) {
        const origin = (tr.financial_details as any)?.lead_origin_channel;
        if (tr.id && typeof origin === "string" && origin.trim()) {
          tripOriginMap.set(tr.id, origin.trim());
        }
      }

      const empNameByProfile = new Map<string, string>();
      for (const emp of employees || []) {
        if (emp.profile_id && emp.full_name) {
          empNameByProfile.set(emp.profile_id, emp.full_name);
        }
      }

      const channelTotals = new Map<string, { gross: number; rev: number; count: number }>();
      const agentTotals = new Map<string, AgentGoalBreakdownDTO>();

      if (!isPersonalScope) {
        for (const m of members || []) {
          const pid = String(m.profile_id);
          const prof = (m.profiles as any) || {};
          const targetRow = (targetRows || []).find(
            (t: any) => t.target_scope === "agent" && t.agent_profile_id === pid,
          );
          const agName =
            empNameByProfile.get(pid) ||
            prof.full_name ||
            (prof.email ? String(prof.email).split("@")[0] : "Consultor");
          const flags = agentFlagsByProfile.get(pid);
          agentTotals.set(pid, {
            profile_id: pid,
            agent_name: agName,
            is_active_in_goals:
              targetRow?.is_active !== undefined
                ? Boolean(targetRow.is_active)
                : flags?.includeInTeamGoals ?? true,
            is_commission_enabled: flags?.isCommissionEnabled ?? policy.commissions_enabled,
            sales_count: 0,
            gross_realized_cents: 0,
            agency_revenue_cents: 0,
            gross_goal_cents: Number(targetRow?.gross_goal_cents || 0),
            agency_revenue_goal_cents: Number(targetRow?.agency_revenue_goal_cents || 0),
            percent_achieved: 0,
          });
        }
      }

      for (const s of sheets || []) {
        const comp = String(s.competence_month || String(s.sale_date || "").slice(0, 7));
        const gross = Number(s.gross_sale_cents || 0);
        const rev = Number(s.agency_revenue_cents || 0);
        const netProfit = Number(s.net_result_cents || 0);

        const histPt = historicalMonthsMap.get(comp) || {
          competenceMonth: comp,
          grossCents: 0,
          agencyRevenueCents: 0,
          salesCount: 0,
        };
        histPt.grossCents += gross;
        histPt.agencyRevenueCents += rev;
        histPt.salesCount += 1;
        historicalMonthsMap.set(comp, histPt);

        if (comp === competenceMonth) {
          dailyObservations.push({
            date: String(s.sale_date || "").slice(0, 10),
            grossCents: gross,
            agencyRevenueCents: rev,
            netProfitCents: netProfit,
            count: 1,
          });

          const chKey =
            (s as any).lead_origin_channel ||
            (s.trip_id ? tripOriginMap.get(s.trip_id) : null) ||
            "whatsapp";
          const curCh = channelTotals.get(chKey) || { gross: 0, rev: 0, count: 0 };
          curCh.gross += gross;
          curCh.rev += rev;
          curCh.count += 1;
          channelTotals.set(chKey, curCh);

          if (!isPersonalScope) {
            const agKey = s.seller_profile_id || `name:${s.seller_name || "Consultor"}`;
            const targetRow = (targetRows || []).find(
              (t: any) => t.target_scope === "agent" && t.agent_profile_id === s.seller_profile_id,
            );
            const agGoal = Number(targetRow?.gross_goal_cents || 0);
            const flags = s.seller_profile_id ? agentFlagsByProfile.get(s.seller_profile_id) : undefined;
            const curAg = agentTotals.get(agKey) || {
              profile_id: s.seller_profile_id || null,
              agent_name:
                (s.seller_profile_id ? empNameByProfile.get(s.seller_profile_id) : null) ||
                s.seller_name ||
                "Consultor",
              is_active_in_goals:
                targetRow?.is_active !== undefined
                  ? Boolean(targetRow.is_active)
                  : flags?.includeInTeamGoals ?? true,
              is_commission_enabled: flags?.isCommissionEnabled ?? policy.commissions_enabled,
              sales_count: 0,
              gross_realized_cents: 0,
              agency_revenue_cents: 0,
              gross_goal_cents: agGoal,
              agency_revenue_goal_cents: Number(targetRow?.agency_revenue_goal_cents || 0),
              percent_achieved: 0,
            };
            curAg.sales_count += 1;
            curAg.gross_realized_cents += gross;
            curAg.agency_revenue_cents += rev;
            agentTotals.set(agKey, curAg);
          }
        }
      }

      const tourismLabels = getNicheChannelLabels("tourism");
      const archivedKeys = new Set<string>(archivedChannels.map((c) => c.channel_key));

      // Mantém canais ativos e inativos sempre visíveis (ativos primeiro); apenas arquivados ficam na lista de restauração
      const orderedTourismKeys: string[] = [
        ...nonArchivedChannels.filter((c) => c.is_active).map((c) => c.channel_key),
        ...nonArchivedChannels.filter((c) => !c.is_active).map((c) => c.channel_key),
      ];
      for (const extraKey of [...Object.keys(configuredChannelGoals), ...channelTotals.keys()]) {
        if (
          !orderedTourismKeys.includes(extraKey) &&
          !archivedKeys.has(extraKey) &&
          !["ifood", "mercadolivre", "amazon"].includes(extraKey)
        ) {
          orderedTourismKeys.push(extraKey);
        }
      }

      for (const chKey of orderedTourismKeys) {
        const chCfg = channelConfigByKey.get(chKey) || {
          channel_key: chKey,
          label: tourismLabels[chKey] || chKey,
          is_active: true,
          is_archived: false,
          include_in_global_goal: true,
          data_source_mode: "hybrid" as DataSourceMode,
          sync_provider: (chKey === "meta_ads" || chKey === "google_ads"
            ? chKey
            : chKey === "whatsapp"
              ? "whatsapp"
              : "none") as SyncProvider,
          is_sync_enabled: chKey === "meta_ads" || chKey === "google_ads" || chKey === "whatsapp",
          track_revenue: true,
          track_orders: true,
          track_leads: chKey === "meta_ads" || chKey === "google_ads" || chKey === "whatsapp",
          track_conversion: chKey === "meta_ads" || chKey === "google_ads" || chKey === "whatsapp",
          track_ad_spend: chKey === "meta_ads" || chKey === "google_ads",
          display_order: 99,
        };

        const st = channelTotals.get(chKey) || { gross: 0, rev: 0, count: 0 };
        const tCents = configuredChannelGoals[chKey] || 0;
        const targetChannelRow = (targetRows || []).find(
          (t: any) => t.target_scope === "channel" && t.channel_key === chKey,
        );
        const fallbackOverride = settingsChannelOverrides[chKey] || {};
        const effectiveSyncActive = isChannelApiSyncActive(policy, chCfg);

        const manualRealized =
          (targetChannelRow as any)?.manual_realized_cents ??
          fallbackOverride.manual_realized_cents ??
          null;
        const manualOrders =
          (targetChannelRow as any)?.manual_orders_count ??
          fallbackOverride.manual_orders_count ??
          null;
        const manualLeads =
          (targetChannelRow as any)?.manual_leads_count ??
          fallbackOverride.manual_leads_count ??
          null;
        const manualAdSpend =
          (targetChannelRow as any)?.manual_ad_spend_cents ??
          fallbackOverride.manual_ad_spend_cents ??
          null;

        const apiLeads = leadsCountByChannel.get(chKey) || 0;
        const apiAdSpend = adSpendByChannel.get(chKey) || 0;

        const useApiMetrics = effectiveSyncActive && chCfg.data_source_mode !== "manual";
        const realizedCents =
          chCfg.data_source_mode === "manual"
            ? Number(manualRealized ?? st.gross ?? 0)
            : chCfg.data_source_mode === "hybrid" && manualRealized != null
              ? Number(manualRealized)
              : st.gross;
        const orderCount =
          chCfg.data_source_mode === "manual"
            ? Number(manualOrders ?? st.count ?? 0)
            : chCfg.data_source_mode === "hybrid" && manualOrders != null
              ? Number(manualOrders)
              : st.count;
        const leadsCount = !useApiMetrics
          ? Number(manualLeads ?? 0)
          : chCfg.data_source_mode === "hybrid" && manualLeads != null
            ? Number(manualLeads)
            : apiLeads;
        const adSpendCents = !useApiMetrics
          ? Number(manualAdSpend ?? 0)
          : chCfg.data_source_mode === "hybrid" && manualAdSpend != null
            ? Number(manualAdSpend)
            : apiAdSpend;

        const conversionRatePct =
          leadsCount > 0 ? Number(((orderCount / leadsCount) * 100).toFixed(1)) : 0;
        const cplCents = leadsCount > 0 && adSpendCents > 0 ? Math.round(adSpendCents / leadsCount) : 0;

        channelsList.push({
          channel: chKey,
          channel_label: chCfg.label,
          is_active: chCfg.is_active,
          include_in_global_goal: chCfg.include_in_global_goal,
          data_source_mode: chCfg.data_source_mode,
          sync_provider: chCfg.sync_provider,
          is_sync_enabled: chCfg.is_sync_enabled,
          effective_sync_active: effectiveSyncActive,
          track_revenue: chCfg.track_revenue,
          track_orders: chCfg.track_orders,
          track_leads: chCfg.track_leads,
          track_conversion: chCfg.track_conversion,
          track_ad_spend: chCfg.track_ad_spend,
          target_cents: tCents,
          realized_cents: realizedCents,
          api_realized_cents: st.gross,
          manual_realized_cents: manualRealized != null ? Number(manualRealized) : null,
          agency_revenue_cents: st.rev,
          percent_achieved: tCents > 0 ? Math.round((realizedCents / tCents) * 100) : 0,
          order_count: orderCount,
          manual_orders_count: manualOrders != null ? Number(manualOrders) : null,
          leads_goal: Number((targetChannelRow as any)?.leads_goal || fallbackOverride.leads_goal || 0),
          leads_count: leadsCount,
          api_leads_count: apiLeads,
          manual_leads_count: manualLeads != null ? Number(manualLeads) : null,
          conversion_rate_pct: conversionRatePct,
          benchmark_conversion_pct: Number(
            (targetChannelRow as any)?.benchmark_conversion_pct ||
              fallbackOverride.benchmark_conversion_pct ||
              0,
          ),
          ad_spend_budget_cents: Number(
            (targetChannelRow as any)?.ad_spend_budget_cents ||
              fallbackOverride.ad_spend_budget_cents ||
              0,
          ),
          ad_spend_cents: adSpendCents,
          api_ad_spend_cents: apiAdSpend,
          manual_ad_spend_cents: manualAdSpend != null ? Number(manualAdSpend) : null,
          benchmark_cpl_cents: Number((targetChannelRow as any)?.benchmark_cpl_cents || 0),
          cpl_cents: cplCents,
        });
      }

      for (const ag of agentTotals.values()) {
        agentsBreakdown.push({
          ...ag,
          percent_achieved:
            ag.gross_goal_cents > 0
              ? Math.round((ag.gross_realized_cents / ag.gross_goal_cents) * 100)
              : 0,
        });
      }
      agentsBreakdown.sort((a, b) => b.gross_realized_cents - a.gross_realized_cents);

      const seenLeadTitles = new Set<string>();
      for (const p of proposals || []) {
        const pricing = (p.pricing as any) || {};
        const val = Number(pricing.total_cents || pricing.grand_total_cents || 0);
        if (val > 0) {
          openPipelineDeals.push({
            id: p.id,
            title: p.title || p.client_name || "Proposta",
            stage: p.status || "proposal",
            valueCents: val,
            sellerProfileId: p.seller_profile_id || null,
          });
          if (p.client_name) seenLeadTitles.add(String(p.client_name).toLowerCase());
        }
      }
      for (const l of leads || []) {
        if (l.full_name && seenLeadTitles.has(String(l.full_name).toLowerCase())) continue;
        const val = Number(l.estimated_value_cents || 0);
        if (val > 0) {
          openPipelineDeals.push({
            id: l.id,
            title: `${l.full_name || "Lead"}${l.destination ? ` • ${l.destination}` : ""}`,
            stage: l.pipeline_stage || l.status || "qualified",
            valueCents: val,
            sellerProfileId: l.assigned_to || null,
          });
        }
      }
    } else {
      const { data: orders, error: ordersError } = await supabase
        .from("orders")
        .select("id, total_cents, channel_origin, origin_channel, status, created_at")
        .eq("store_id", targetStoreId)
        .neq("status", "cancelled")
        .gte("created_at", `${histStartDate}T00:00:00-03:00`)
        .lte("created_at", monthEndStr);

      if (ordersError) {
        logSystemError({
          errorMessage: "Falha ao buscar pedidos para cálculo de forecast",
          error: ordersError,
          payload: { storeId: targetStoreId },
        });
      }

      const channelSales: Record<string, { cents: number; count: number }> = {};
      for (const ord of orders || []) {
        const cents = Number(ord.total_cents) || 0;
        const dateStr = String(ord.created_at || "").slice(0, 10);
        const comp = dateStr.slice(0, 7);

        const histPt = historicalMonthsMap.get(comp) || {
          competenceMonth: comp,
          grossCents: 0,
          agencyRevenueCents: 0,
          salesCount: 0,
        };
        histPt.grossCents += cents;
        histPt.agencyRevenueCents += cents;
        histPt.salesCount += 1;
        historicalMonthsMap.set(comp, histPt);

        if (comp === competenceMonth) {
          dailyObservations.push({
            date: dateStr,
            grossCents: cents,
            agencyRevenueCents: cents,
            netProfitCents: cents,
            count: 1,
          });

          const nicheChannelMap = getNicheChannelLabels(semantics.nicheId);
          const rawChannel = ord.channel_origin || ord.origin_channel || "balcao_pos";
          const chKey = Object.keys(nicheChannelMap).includes(rawChannel) ? rawChannel : "outros";
          if (!channelSales[chKey]) channelSales[chKey] = { cents: 0, count: 0 };
          channelSales[chKey].cents += cents;
          channelSales[chKey].count += 1;
        }
      }

      const nicheChannelMap = getNicheChannelLabels(semantics.nicheId);
      const archivedKeys = new Set<string>(archivedChannels.map((c) => c.channel_key));
      const orderedNonTourismKeys: string[] = [
        ...nonArchivedChannels.filter((c) => c.is_active).map((c) => c.channel_key),
        ...nonArchivedChannels.filter((c) => !c.is_active).map((c) => c.channel_key),
      ];
      for (const extraKey of [...Object.keys(configuredChannelGoals), ...Object.keys(channelSales)]) {
        if (!orderedNonTourismKeys.includes(extraKey) && !archivedKeys.has(extraKey)) {
          orderedNonTourismKeys.push(extraKey);
        }
      }

      for (const channelKey of orderedNonTourismKeys) {
        const chCfg = channelConfigByKey.get(channelKey) || {
          channel_key: channelKey,
          label: nicheChannelMap[channelKey] || channelKey,
          is_active: true,
          is_archived: false,
          include_in_global_goal: true,
          data_source_mode: "hybrid" as DataSourceMode,
          sync_provider: "orders" as SyncProvider,
          is_sync_enabled: true,
          track_revenue: true,
          track_orders: true,
          track_leads: false,
          track_conversion: false,
          track_ad_spend: false,
          display_order: 99,
        };
        const sales = channelSales[channelKey] || { cents: 0, count: 0 };
        const targetCents = configuredChannelGoals[channelKey] || 0;
        const targetChannelRow = (targetRows || []).find(
          (t: any) => t.target_scope === "channel" && t.channel_key === channelKey,
        );
        const fallbackOverride = settingsChannelOverrides[channelKey] || {};
        const effectiveSyncActive = isChannelApiSyncActive(policy, chCfg);

        const manualRealized =
          (targetChannelRow as any)?.manual_realized_cents ??
          fallbackOverride.manual_realized_cents ??
          null;
        const manualOrders =
          (targetChannelRow as any)?.manual_orders_count ??
          fallbackOverride.manual_orders_count ??
          null;
        const manualLeads =
          (targetChannelRow as any)?.manual_leads_count ??
          fallbackOverride.manual_leads_count ??
          null;
        const manualAdSpend =
          (targetChannelRow as any)?.manual_ad_spend_cents ??
          fallbackOverride.manual_ad_spend_cents ??
          null;

        const realizedCents =
          chCfg.data_source_mode === "manual" || !effectiveSyncActive
            ? Number(manualRealized ?? sales.cents ?? 0)
            : chCfg.data_source_mode === "hybrid" && manualRealized != null
              ? Number(manualRealized)
              : sales.cents;
        const orderCount =
          chCfg.data_source_mode === "manual" || !effectiveSyncActive
            ? Number(manualOrders ?? sales.count ?? 0)
            : chCfg.data_source_mode === "hybrid" && manualOrders != null
              ? Number(manualOrders)
              : sales.count;

        channelsList.push({
          channel: channelKey,
          channel_label: chCfg.label,
          is_active: chCfg.is_active,
          include_in_global_goal: chCfg.include_in_global_goal,
          data_source_mode: chCfg.data_source_mode,
          sync_provider: chCfg.sync_provider,
          is_sync_enabled: chCfg.is_sync_enabled,
          effective_sync_active: effectiveSyncActive,
          track_revenue: chCfg.track_revenue,
          track_orders: chCfg.track_orders,
          track_leads: chCfg.track_leads,
          track_conversion: chCfg.track_conversion,
          track_ad_spend: chCfg.track_ad_spend,
          target_cents: targetCents,
          realized_cents: realizedCents,
          api_realized_cents: sales.cents,
          manual_realized_cents: manualRealized != null ? Number(manualRealized) : null,
          percent_achieved: targetCents > 0 ? Math.round((realizedCents / targetCents) * 100) : 0,
          order_count: orderCount,
          manual_orders_count: manualOrders != null ? Number(manualOrders) : null,
          leads_goal: Number((targetChannelRow as any)?.leads_goal || fallbackOverride.leads_goal || 0),
          leads_count: Number(manualLeads ?? 0),
          manual_leads_count: manualLeads != null ? Number(manualLeads) : null,
          benchmark_conversion_pct: Number(
            (targetChannelRow as any)?.benchmark_conversion_pct ||
              fallbackOverride.benchmark_conversion_pct ||
              0,
          ),
          ad_spend_budget_cents: Number(
            (targetChannelRow as any)?.ad_spend_budget_cents ||
              fallbackOverride.ad_spend_budget_cents ||
              0,
          ),
          ad_spend_cents: Number(manualAdSpend ?? 0),
          manual_ad_spend_cents: manualAdSpend != null ? Number(manualAdSpend) : null,
        });
      }
    }

    const statistical = computeStatisticalGoalForecast({
      targetYear,
      targetMonth: targetMonthNum,
      nowDate: now,
      dailyObservations,
      historicalMonths: [...historicalMonthsMap.values()],
      openPipelineDeals,
      monthlyGrossGoalCents: monthlyGoalCents,
      monthlyAgencyRevenueGoalCents: agencyRevenueGoalCents,
    });

    const reconciled = reconcileGlobalGoalMetricsFromChannels({
      isPersonalScope,
      channels: channelsList,
      monthlyGoalCents,
      elapsedDays: statistical.elapsedDays,
      remainingDays: statistical.remainingDays,
      statisticalRealizedGrossCents: statistical.realizedGrossCents,
      statisticalRealizedSalesCount: statistical.realizedSalesCount,
      statisticalAverageTicketCents: statistical.averageTicketCents,
      statisticalP50GrossCents: statistical.p50GrossCents,
      statisticalDailyVelocityCents: statistical.ewmaDailyVelocityGrossCents,
      statisticalRequiredDailyCents: statistical.requiredDailyGrossCents,
    });

    return {
      niche_id: semantics.nicheId,
      is_tourism: isTourism,
      can_edit_goals: canManageGoals,
      is_personal_scope: isPersonalScope,
      competence_month: competenceMonth,
      month_label: monthLabel,
      days_in_month: statistical.daysInMonth,
      elapsed_days: statistical.elapsedDays,
      remaining_days: statistical.remainingDays,
      monthly_goal_cents: monthlyGoalCents,
      agency_revenue_goal_cents: agencyRevenueGoalCents,
      realized_cents: reconciled.realizedCents,
      realized_agency_revenue_cents: isPersonalScope ? 0 : statistical.realizedAgencyRevenueCents,
      realized_net_profit_cents: isPersonalScope ? 0 : statistical.realizedNetProfitCents,
      percent_achieved: reconciled.percentAchieved,
      projected_closing_cents: reconciled.projectedClosingCents,
      projected_percent: reconciled.projectedPercent,
      daily_run_rate_cents: reconciled.dailyRunRateCents,
      required_daily_run_rate_cents: reconciled.requiredDailyRunRateCents,
      orders_count: reconciled.ordersCount,
      orders_goal: ordersGoal,
      average_ticket_cents: reconciled.averageTicketCents,
      average_ticket_goal_cents: averageTicketGoalCents,
      status: reconciled.status,
      policy,
      channels: channelsList,
      all_channels: nonArchivedChannels,
      archived_channels: archivedChannels,
      agents_breakdown: agentsBreakdown,
      statistical,
    };
  });

export const saveRevenueGoals = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      competenceMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      monthlyGoalCents: z.number().int().min(0),
      agencyRevenueGoalCents: z.number().int().min(0).optional(),
      ordersGoal: z.number().int().min(0),
      averageTicketGoalCents: z.number().int().min(0),
      channelGoals: z.record(z.string(), z.number().int().min(0)).optional(),
      channelBenchmarks: z
        .record(
          z.string(),
          z.object({
            leadsGoal: z.number().int().min(0).optional(),
            adSpendBudgetCents: z.number().int().min(0).optional(),
            benchmarkCplCents: z.number().int().min(0).optional(),
            benchmarkConversionPct: z.number().min(0).max(100).optional(),
            manualRealizedCents: z.number().int().min(0).nullable().optional(),
            manualOrdersCount: z.number().int().min(0).nullable().optional(),
            manualLeadsCount: z.number().int().min(0).nullable().optional(),
            manualAdSpendCents: z.number().int().min(0).nullable().optional(),
            dataSourceMode: z.enum(["manual", "api_auto", "hybrid"]).optional(),
            isSyncEnabled: z.boolean().optional(),
            isActive: z.boolean().optional(),
          }),
        )
        .optional(),
      agentGoals: z
        .array(
          z.object({
            agentProfileId: z.string().uuid(),
            grossGoalCents: z.number().int().min(0),
            agencyRevenueGoalCents: z.number().int().min(0).optional(),
            isActiveInGoals: z.boolean().optional(),
          }),
        )
        .optional(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "diretor"], data.storeId);

    const targetStoreId = identity.store_id;
    const now = new Date();
    const competenceMonth =
      data.competenceMonth ||
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    // 1. Gravar meta global na tabela histórica `agency_goal_targets`
    await supabase
      .from("agency_goal_targets")
      .delete()
      .eq("store_id", targetStoreId)
      .eq("competence_month", competenceMonth)
      .eq("target_scope", "agency");

    const goalPolicy = await loadStoreCommercialPolicyServer(supabase, targetStoreId);
    const derivedAgencyGoalPct =
      goalPolicy.commissions_enabled && goalPolicy.agency_commission_enabled
        ? Math.max(0, Number(goalPolicy.default_agency_commission_pct || 0))
        : 0;
    const derivedAgencyRevenueGoalCents =
      data.agencyRevenueGoalCents !== undefined && data.agencyRevenueGoalCents !== null
        ? data.agencyRevenueGoalCents
        : Math.round((data.monthlyGoalCents * derivedAgencyGoalPct) / 100);

    const { error: insertAgencyErr } = await supabase.from("agency_goal_targets").insert({
      store_id: targetStoreId,
      competence_month: competenceMonth,
      target_scope: "agency",
      gross_goal_cents: data.monthlyGoalCents,
      agency_revenue_goal_cents: derivedAgencyRevenueGoalCents,
      sales_count_goal: data.ordersGoal,
      avg_ticket_goal_cents: data.averageTicketGoalCents,
      created_by: identity.id,
      updated_at: now.toISOString(),
    });

    if (insertAgencyErr) {
      throw new Error(`Erro ao salvar meta mensal: ${insertAgencyErr.message}`);
    }

    // 2. Gravar metas por canal/origem na tabela histórica `agency_goal_targets`
    if (data.channelGoals && typeof data.channelGoals === "object") {
      await supabase
        .from("agency_goal_targets")
        .delete()
        .eq("store_id", targetStoreId)
        .eq("competence_month", competenceMonth)
        .eq("target_scope", "channel");

      const channelRows = Object.entries(data.channelGoals).map(([rawKey, val]) => {
        const chKey = normalizeChannelKey(rawKey) || rawKey;
        const bm = data.channelBenchmarks?.[rawKey] || data.channelBenchmarks?.[chKey];
        return {
          store_id: targetStoreId,
          competence_month: competenceMonth,
          target_scope: "channel",
          channel_key: chKey,
          gross_goal_cents: Math.max(0, Math.round(Number(val) || 0)),
          leads_goal: Math.max(0, Math.round(Number(bm?.leadsGoal || 0))),
          ad_spend_budget_cents: Math.max(0, Math.round(Number(bm?.adSpendBudgetCents || 0))),
          benchmark_cpl_cents: Math.max(0, Math.round(Number(bm?.benchmarkCplCents || 0))),
          benchmark_conversion_pct: Math.max(0, Number(bm?.benchmarkConversionPct || 0)),
          is_active: bm?.isActive !== false,
          data_source_mode: bm?.dataSourceMode || "hybrid",
          is_sync_enabled: bm?.isSyncEnabled !== false,
          manual_realized_cents: bm?.manualRealizedCents ?? null,
          manual_orders_count: bm?.manualOrdersCount ?? null,
          manual_leads_count: bm?.manualLeadsCount ?? null,
          manual_ad_spend_cents: bm?.manualAdSpendCents ?? null,
          created_by: identity.id,
          updated_at: now.toISOString(),
        };
      });
      if (channelRows.length > 0) {
        const { error: chErr } = await supabase.from("agency_goal_targets").insert(channelRows);
        if (
          chErr &&
          /leads_goal|ad_spend_budget_cents|benchmark_cpl_cents|benchmark_conversion_pct|is_active|data_source_mode|is_sync_enabled|manual_/i.test(
            chErr.message,
          )
        ) {
          await supabase.from("agency_goal_targets").insert(
            channelRows.map((r) => ({
              store_id: r.store_id,
              competence_month: r.competence_month,
              target_scope: r.target_scope,
              channel_key: r.channel_key,
              gross_goal_cents: r.gross_goal_cents,
              created_by: r.created_by,
              updated_at: r.updated_at,
            })),
          );
        }
      }
    }

    // 3. Gravar metas individuais por consultor quando fornecidas
    if (Array.isArray(data.agentGoals) && data.agentGoals.length > 0) {
      for (const ag of data.agentGoals) {
        await supabase
          .from("agency_goal_targets")
          .delete()
          .eq("store_id", targetStoreId)
          .eq("competence_month", competenceMonth)
          .eq("target_scope", "agent")
          .eq("agent_profile_id", ag.agentProfileId);

        const agentInsert = {
          store_id: targetStoreId,
          competence_month: competenceMonth,
          target_scope: "agent",
          agent_profile_id: ag.agentProfileId,
          gross_goal_cents: ag.grossGoalCents,
          agency_revenue_goal_cents: ag.agencyRevenueGoalCents ?? 0,
          is_active: ag.isActiveInGoals !== false,
          created_by: identity.id,
          updated_at: now.toISOString(),
        };
        const { error: agErr } = await supabase.from("agency_goal_targets").insert(agentInsert);
        if (agErr && /is_active/i.test(agErr.message)) {
          const { is_active: _ia, ...legacyAgentInsert } = agentInsert;
          await supabase.from("agency_goal_targets").insert(legacyAgentInsert);
        }

        if (ag.isActiveInGoals !== undefined) {
          await supabase
            .from("agency_agent_commission_profiles")
            .update({ include_in_team_goals: ag.isActiveInGoals, updated_at: now.toISOString() })
            .eq("store_id", targetStoreId)
            .eq("profile_id", ag.agentProfileId)
            .then(() => null, () => null);
        }
      }
    }

    // 4. Espelho compatível em stores.settings.revenue_goals
    const { data: store } = await supabase
      .from("stores")
      .select("settings")
      .eq("id", targetStoreId)
      .maybeSingle();

    const currentSettings = (store?.settings as Record<string, any>) || {};
    const currentByMonth = (currentSettings.revenue_goals_by_month as Record<string, any>) || {};
    const channelOverridesMirror = Object.fromEntries(
      Object.entries(data.channelBenchmarks || {}).map(([k, bm]) => [
        k,
        {
          leads_goal: bm.leadsGoal ?? 0,
          ad_spend_budget_cents: bm.adSpendBudgetCents ?? 0,
          benchmark_conversion_pct: bm.benchmarkConversionPct ?? 0,
          manual_realized_cents: bm.manualRealizedCents ?? null,
          manual_orders_count: bm.manualOrdersCount ?? null,
          manual_leads_count: bm.manualLeadsCount ?? null,
          manual_ad_spend_cents: bm.manualAdSpendCents ?? null,
        },
      ]),
    );
    await supabase
      .from("stores")
      .update({
        settings: {
          ...currentSettings,
          revenue_goals: {
            monthly_goal_cents: data.monthlyGoalCents,
            agency_revenue_goal_cents: data.agencyRevenueGoalCents ?? 0,
            orders_goal: data.ordersGoal,
            average_ticket_goal_cents: data.averageTicketGoalCents,
            channel_goals: data.channelGoals || {},
            updated_at: now.toISOString(),
          },
          revenue_goals_by_month: {
            ...currentByMonth,
            [competenceMonth]: {
              monthly_goal_cents: data.monthlyGoalCents,
              agency_revenue_goal_cents: data.agencyRevenueGoalCents ?? 0,
              orders_goal: data.ordersGoal,
              average_ticket_goal_cents: data.averageTicketGoalCents,
              channel_goals: data.channelGoals || {},
              channel_overrides: channelOverridesMirror,
              updated_at: now.toISOString(),
            },
          },
        },
      })
      .eq("id", targetStoreId);

    return { success: true };
  });

export const generateGoalsAiInsightsFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      year: z.number().int().optional(),
      month: z.number().int().min(1).max(12).optional(),
    }).optional(),
  )
  .handler(async ({ data }) => {
    const goalsData = await getRevenueGoalsAndForecast({ data });
    const stat = goalsData.statistical;

    // Fallback determinístico baseado exclusivamente nos dados reais calculados
    const gapGrossCents = Math.max(0, goalsData.monthly_goal_cents - stat.realizedGrossCents);
    const deterministicRecommendations: string[] = [];
    if (gapGrossCents > 0 && stat.remainingDays > 0) {
      deterministicRecommendations.push(
        `Necessário ritmo médio de R$ ${(stat.requiredBusinessDailyGrossCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} por dia útil para atingir a meta de R$ ${(goalsData.monthly_goal_cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}.`,
      );
    } else if (gapGrossCents === 0 && goalsData.monthly_goal_cents > 0) {
      deterministicRecommendations.push(
        "Meta atingida. Priorize vendas com pagamento à vista/PIX ou operadoras de menor retenção de Over para maximizar o lucro líquido.",
      );
    }
    if (stat.pipeline.topHighImpactDeals.length > 0) {
      const top = stat.pipeline.topHighImpactDeals[0];
      deterministicRecommendations.push(
        `Negociação em destaque: ${top.title} (R$ ${(top.valueCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}, chance de ${top.winProbabilityPct}%).`,
      );
    }
    if (stat.momGrowthGrossPct < 0) {
      deterministicRecommendations.push(
        `Queda de ${Math.abs(stat.momGrowthGrossPct)}% em relação ao mês anterior; retome cotações paradas em proposta enviada nos últimos 10 dias.`,
      );
    }

    const aiPromptPayload = {
      roleScope: goalsData.is_personal_scope ? "consultor_individual" : "gestao_agencia",
      competenceMonth: goalsData.competence_month,
      realizedGrossBRL: Number((stat.realizedGrossCents / 100).toFixed(2)),
      goalGrossBRL: Number((goalsData.monthly_goal_cents / 100).toFixed(2)),
      takeRatePct: stat.takeRatePct,
      p10GrossBRL: Number((stat.p10GrossCents / 100).toFixed(2)),
      p50GrossBRL: Number((stat.p50GrossCents / 100).toFixed(2)),
      p90GrossBRL: Number((stat.p90GrossCents / 100).toFixed(2)),
      goalHitProbabilityPct: stat.goalHitProbabilityPct,
      momGrowthGrossPct: stat.momGrowthGrossPct,
      seasonalityFactor: stat.seasonalityFactor,
      topPipelineDeals: stat.pipeline.topHighImpactDeals.slice(0, 3),
    };

    try {
      const identity = await getServerIdentity();
      const aiRes = await executeAiCoreGateway({
        task: "resumo",
        mode: "sync",
        systemPrompt:
          "Você é um consultor comercial e financeiro para gestores de empresas. Nunca invente números; use apenas os dados fornecidos. Escreva em português claro e comercial, sem jargões técnicos ou estatísticos (proibido usar EWMA, P10, P50, P90, MoM, take rate, S_m ou pipeline ponderado). Responda em JSON puro: {\"headline\": string, \"recommendations\": string[], \"riskLevel\": \"low\"|\"medium\"|\"high\"}.",
        prompt: JSON.stringify(aiPromptPayload),
        constraints: { maxTokens: 450, temperature: 0.2, responseFormat: "json_object" },
        authContext: { userId: identity.id || undefined, storeId: identity.store_id || undefined },
      });

      const rawText = (aiRes as any)?.result?.text || (aiRes as any)?.text || "";
      if (aiRes.success && (rawText || (aiRes as any)?.result?.parsedJson)) {
        const parsed = (aiRes as any)?.result?.parsedJson || (rawText ? JSON.parse(rawText) : null);
        if (parsed && Array.isArray(parsed.recommendations) && parsed.recommendations.length > 0) {
          return {
            source: "ai_gateway" as const,
            provider: aiRes.metadata?.provider || "gateway",
            headline: String(parsed.headline || "Resumo de Metas"),
            riskLevel: (["low", "medium", "high"].includes(parsed.riskLevel) ? parsed.riskLevel : "medium") as "low" | "medium" | "high",
            recommendations: parsed.recommendations.map(String).slice(0, 4),
          };
        }
      }
    } catch {
      // Fallback determinístico quando sem chave BYOK configurada
    }

    return {
      source: "statistical_engine" as const,
      provider: "Previsão Automática",
      headline: `Chance estimada de bater a meta: ${stat.goalHitProbabilityPct}% (previsão de fechamento: R$ ${(stat.p50GrossCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })})`,
      riskLevel: (stat.goalHitProbabilityPct >= 75 ? "low" : stat.goalHitProbabilityPct >= 45 ? "medium" : "high") as "low" | "medium" | "high",
      recommendations:
        deterministicRecommendations.length > 0
          ? deterministicRecommendations
          : ["Continue registrando suas vendas e acompanhando as propostas em aberto para aumentar a precisão da previsão."],
    };
  });
