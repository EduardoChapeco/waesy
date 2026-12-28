import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import {
  calculateSponsorRoiMetrics,
  type SponsorBillingCycle,
  type SponsorBillingModel,
  type SponsorContractStatus,
  type SponsorTier,
} from "@/lib/sponsors/sponsor-constants";

export interface SponsorFullDTO {
  id: string;
  store_id: string;
  name: string;
  legal_name?: string | null;
  document_id?: string | null;
  contact_name?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  whatsapp_number?: string | null;
  industry_category?: string | null;
  internal_notes?: string | null;
  contract_reference?: string | null;
  logo_url?: string | null;
  banner_url?: string | null;
  video_url?: string | null;
  website_url?: string | null;
  cta_label?: string | null;
  description?: string | null;
  tier: SponsorTier;
  active: boolean;
  contract_status?: SponsorContractStatus;
  billing_model?: SponsorBillingModel;
  billing_cycle?: SponsorBillingCycle;
  investment_cents?: number;
  target_leads_goal?: number | null;
  show_investment_on_report?: boolean;
  placement_mode?: "all" | "specific";
  allowed_placements?: string[];
  target_cities?: string[];
  target_categories?: string[];
  creatives_by_placement?: Record<
    string,
    {
      banner_url?: string | null;
      video_url?: string | null;
      headline?: string | null;
      cta_label?: string | null;
      target_url?: string | null;
      utm_campaign?: string | null;
      aspect_ratio?: string | null;
    }
  >;
  starts_at?: string | null;
  ends_at?: string | null;
  max_impressions_quota?: number | null;
  max_clicks_quota?: number | null;
  priority_weight?: number;
  sponsor_store_id?: string | null;
  magic_token?: string | null;
  public_report_token?: string | null;
  views_count?: number;
  clicks_count?: number;
  creatives_count?: number;
  created_at: string;
  updated_at?: string;
}

export interface SponsorCreativeRecordDTO {
  id: string;
  store_id: string;
  sponsor_id: string;
  title: string;
  placement_zone: string;
  media_type: "image" | "video";
  aspect_ratio: "16:9" | "1:1" | "9:16" | "4:3" | "banner";
  image_url?: string | null;
  video_url?: string | null;
  headline?: string | null;
  cta_label: string;
  target_url?: string | null;
  utm_campaign?: string | null;
  sort_order: number;
  active: boolean;
  views_count: number;
  clicks_count: number;
  created_at: string;
  updated_at: string;
}

export interface SponsorZoneBreakdownDTO {
  zone: string;
  impressions: number;
  viewableImpressions: number;
  clicks: number;
  durationSeconds: number;
  ctrPercent: number;
}

export interface SponsorDeviceBreakdownDTO {
  device: string;
  impressions: number;
  clicks: number;
}

export interface SponsorCityBreakdownDTO {
  city: string;
  impressions: number;
  clicks: number;
}

export interface SponsorLinkedArticleDTO {
  id: string;
  title: string;
  slug: string;
  category: string;
  ad_policy: string;
  views_count: number;
  placementZones: string[];
  isExclusive: boolean;
}

export interface SponsorDailyPointDTO {
  date: string;
  impressions: number;
  clicks: number;
}

export interface SponsorDossierDTO {
  sponsor: SponsorFullDTO;
  creatives: SponsorCreativeRecordDTO[];
  linkedArticles: SponsorLinkedArticleDTO[];
  metrics: {
    totalLoaded: number;
    totalViewable: number;
    viewabilityRatePercent: number;
    totalClicks: number;
    ctrPercent: number;
    totalDurationSeconds: number;
    cpmBRL: number | null;
    cpcBRL: number | null;
    impressionsQuotaPercent: number | null;
    clicksQuotaPercent: number | null;
  };
  byZone: SponsorZoneBreakdownDTO[];
  byDevice: SponsorDeviceBreakdownDTO[];
  byCity: SponsorCityBreakdownDTO[];
  dailyPoints: SponsorDailyPointDTO[];
  periodDays: number;
}

export interface SponsorsSuperPanelSummaryDTO {
  sponsors: SponsorFullDTO[];
  kpis: {
    totalSponsors: number;
    activeSponsors: number;
    totalInvestmentCents: number;
    totalImpressions: number;
    totalClicks: number;
    avgCtrPercent: number;
    avgCpmBRL: number | null;
    avgCpcBRL: number | null;
    totalCreatives: number;
  };
}

const isSafeUrlString = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
};

const optionalUrlOrEmpty = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine((v) => !v || isSafeUrlString(v), {
    message: "URL inválida — use apenas http://, https:// ou caminho relativo.",
  })
  .transform((v) => (v && v.length > 0 ? v : null));

const sponsorPayloadSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da marca ou empresa."),
  legal_name: z.string().trim().nullable().optional(),
  document_id: z.string().trim().nullable().optional(),
  contact_name: z.string().trim().nullable().optional(),
  contact_email: z.string().trim().nullable().optional(),
  contact_phone: z.string().trim().nullable().optional(),
  whatsapp_number: z.string().trim().nullable().optional(),
  industry_category: z.string().trim().nullable().optional(),
  internal_notes: z.string().trim().nullable().optional(),
  contract_reference: z.string().trim().nullable().optional(),
  logo_url: optionalUrlOrEmpty,
  banner_url: optionalUrlOrEmpty,
  video_url: optionalUrlOrEmpty,
  website_url: optionalUrlOrEmpty,
  cta_label: z.string().trim().min(1).default("Saiba Mais"),
  description: z.string().trim().nullable().optional(),
  tier: z.enum(["diamond", "gold", "silver", "standard", "supporter"]).default("standard"),
  active: z.boolean().default(true),
  contract_status: z
    .enum(["prospect", "negotiating", "active", "paused", "completed", "cancelled"])
    .default("active"),
  billing_model: z
    .enum(["fixed_monthly", "fixed_campaign", "cpm", "cpc", "barter", "courtesy"])
    .default("fixed_monthly"),
  billing_cycle: z
    .enum(["monthly", "quarterly", "semiannual", "annual", "one_time"])
    .default("monthly"),
  investment_cents: z.number().int().min(0).default(0),
  target_leads_goal: z.number().int().min(0).nullable().optional(),
  show_investment_on_report: z.boolean().default(false),
  placement_mode: z.enum(["all", "specific"]).default("all"),
  allowed_placements: z.array(z.string()).default([]),
  target_cities: z.array(z.string()).default([]),
  target_categories: z.array(z.string()).default([]),
  starts_at: z.string().nullable().optional(),
  ends_at: z.string().nullable().optional(),
  max_impressions_quota: z.number().int().min(0).nullable().optional(),
  max_clicks_quota: z.number().int().min(0).nullable().optional(),
  priority_weight: z.number().int().min(1).max(100).default(10),
  sponsor_store_id: z.string().uuid().nullable().optional(),
});

async function syncCreativesByPlacement(
  supabase: ReturnType<typeof getServerClient>,
  storeId: string,
  sponsorId: string,
) {
  const { data: creatives } = await supabase
    .from("sponsor_creatives")
    .select("*")
    .eq("store_id", storeId)
    .eq("sponsor_id", sponsorId)
    .eq("active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  const map: Record<
    string,
    {
      banner_url?: string | null;
      video_url?: string | null;
      headline?: string | null;
      cta_label?: string | null;
      target_url?: string | null;
      utm_campaign?: string | null;
      aspect_ratio?: string | null;
    }
  > = {};

  for (const c of creatives || []) {
    if (!map[c.placement_zone]) {
      map[c.placement_zone] = {
        banner_url: c.image_url || null,
        video_url: c.video_url || null,
        headline: c.headline || c.title || null,
        cta_label: c.cta_label || "Saiba Mais",
        target_url: c.target_url || null,
        utm_campaign: c.utm_campaign || null,
        aspect_ratio: c.aspect_ratio || "16:9",
      };
    }
  }

  await supabase
    .from("sponsors")
    .update({
      creatives_by_placement: map,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sponsorId)
    .eq("store_id", storeId);
}

export const getSponsorsSuperPanelFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<SponsorsSuperPanelSummaryDTO> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity.store_id) {
      return {
        sponsors: [],
        kpis: {
          totalSponsors: 0,
          activeSponsors: 0,
          totalInvestmentCents: 0,
          totalImpressions: 0,
          totalClicks: 0,
          avgCtrPercent: 0,
          avgCpmBRL: null,
          avgCpcBRL: null,
          totalCreatives: 0,
        },
      };
    }
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor", "staff"]);

    const [sponsorsRes, creativesRes] = await Promise.all([
      supabase
        .from("sponsors")
        .select("*")
        .eq("store_id", identity.store_id)
        .order("created_at", { ascending: false }),
      supabase
        .from("sponsor_creatives")
        .select("sponsor_id")
        .eq("store_id", identity.store_id),
    ]);

    const creativeCountMap = new Map<string, number>();
    for (const c of creativesRes.data || []) {
      creativeCountMap.set(c.sponsor_id, (creativeCountMap.get(c.sponsor_id) || 0) + 1);
    }

    const sponsors: SponsorFullDTO[] = (sponsorsRes.data || []).map((s: any) => ({
      ...s,
      creatives_count: creativeCountMap.get(s.id) || 0,
    }));

    const activeSponsors = sponsors.filter((s) => s.active).length;
    const totalInvestmentCents = sponsors.reduce((acc, s) => acc + (s.investment_cents || 0), 0);
    const totalImpressions = sponsors.reduce((acc, s) => acc + (s.views_count || 0), 0);
    const totalClicks = sponsors.reduce((acc, s) => acc + (s.clicks_count || 0), 0);
    const totalCreatives = Array.from(creativeCountMap.values()).reduce((a, b) => a + b, 0);

    const roi = calculateSponsorRoiMetrics({
      investmentCents: totalInvestmentCents,
      impressions: totalImpressions,
      clicks: totalClicks,
    });

    return {
      sponsors,
      kpis: {
        totalSponsors: sponsors.length,
        activeSponsors,
        totalInvestmentCents,
        totalImpressions,
        totalClicks,
        avgCtrPercent: roi.ctrPercent,
        avgCpmBRL: roi.cpmBRL,
        avgCpcBRL: roi.cpcBRL,
        totalCreatives,
      },
    };
  },
);

export const createSponsorFullFn = createServerFn({ method: "POST" })
  .validator(sponsorPayloadSchema)
  .handler(async ({ data: input }): Promise<SponsorFullDTO> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Acesso negado.");
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"]);

    const { data, error } = await supabase
      .from("sponsors")
      .insert({
        store_id: identity.store_id,
        name: input.name,
        legal_name: input.legal_name || null,
        document_id: input.document_id || null,
        contact_name: input.contact_name || null,
        contact_email: input.contact_email || null,
        contact_phone: input.contact_phone || null,
        whatsapp_number: input.whatsapp_number || null,
        industry_category: input.industry_category || null,
        internal_notes: input.internal_notes || null,
        contract_reference: input.contract_reference || null,
        logo_url: input.logo_url || null,
        banner_url: input.banner_url || null,
        video_url: input.video_url || null,
        website_url: input.website_url || null,
        cta_label: input.cta_label,
        description: input.description || null,
        tier: input.tier,
        active: input.active,
        contract_status: input.contract_status,
        billing_model: input.billing_model,
        billing_cycle: input.billing_cycle,
        investment_cents: input.investment_cents,
        target_leads_goal: input.target_leads_goal ?? null,
        show_investment_on_report: input.show_investment_on_report,
        placement_mode: input.placement_mode,
        allowed_placements: input.allowed_placements,
        target_cities: input.target_cities,
        target_categories: input.target_categories,
        starts_at: input.starts_at || null,
        ends_at: input.ends_at || null,
        max_impressions_quota: input.max_impressions_quota ?? null,
        max_clicks_quota: input.max_clicks_quota ?? null,
        priority_weight: input.priority_weight,
        sponsor_store_id: input.sponsor_store_id || null,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as SponsorFullDTO;
  });

export const updateSponsorFullFn = createServerFn({ method: "POST" })
  .validator(
    sponsorPayloadSchema.partial().extend({
      id: z.string().uuid(),
    }),
  )
  .handler(async ({ data: { id, ...patch } }): Promise<SponsorFullDTO> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"]);
    if (!identity.store_id) throw new Error("Acesso negado.");

    const { data, error } = await supabase
      .from("sponsors")
      .update({
        ...patch,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("store_id", identity.store_id)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as SponsorFullDTO;
  });

export const deleteSponsorFullFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"]);
    if (!identity.store_id) throw new Error("Acesso negado.");

    const { error } = await supabase
      .from("sponsors")
      .delete()
      .eq("id", id)
      .eq("store_id", identity.store_id);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const regenerateSponsorReportTokenFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"]);
    if (!identity.store_id) throw new Error("Acesso negado.");

    const newToken = crypto.randomUUID();
    const { data, error } = await supabase
      .from("sponsors")
      .update({
        magic_token: newToken,
        public_report_token: newToken,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("store_id", identity.store_id)
      .select("id, magic_token, public_report_token")
      .single();

    if (error) throw new Error(error.message);
    return data;
  });

export const getSponsorDossierFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      sponsorId: z.string().uuid(),
      days: z.number().int().min(1).max(365).default(30),
    }),
  )
  .handler(async ({ data: { sponsorId, days } }): Promise<SponsorDossierDTO | null> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"]);
    if (!identity.store_id) return null;

    const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const [sponsorRes, creativesRes, modernEventsRes, legacyEventsRes, articlesRes] =
      await Promise.all([
        supabase
          .from("sponsors")
          .select("*")
          .eq("id", sponsorId)
          .eq("store_id", identity.store_id)
          .maybeSingle(),
        supabase
          .from("sponsor_creatives")
          .select("*")
          .eq("sponsor_id", sponsorId)
          .eq("store_id", identity.store_id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: false }),
        supabase
          .from("sponsor_ad_events")
          .select(
            "placement_zone, article_id, event_type, viewer_city, device_type, duration_seconds, created_at",
          )
          .eq("sponsor_id", sponsorId)
          .eq("store_id", identity.store_id)
          .gte("created_at", sinceIso)
          .order("created_at", { ascending: true }),
        supabase
          .from("ad_telemetry_events")
          .select("article_id, event_type, duration_seconds, created_at")
          .eq("sponsor_id", sponsorId)
          .eq("store_id", identity.store_id)
          .gte("created_at", sinceIso)
          .order("created_at", { ascending: true }),
        supabase
          .from("news_articles")
          .select("id, title, slug, category, ad_policy, views_count, exclusive_sponsor_ids, placement_overrides")
          .eq("store_id", identity.store_id)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

    const sponsor = sponsorRes.data as SponsorFullDTO | null;
    if (!sponsor) return null;

    const creatives = (creativesRes.data || []) as SponsorCreativeRecordDTO[];
    const modernEvents = modernEventsRes.data || [];
    const legacyEvents = legacyEventsRes.data || [];

    const zoneMap = new Map<
      string,
      { impressions: number; viewable: number; clicks: number; duration: number }
    >();
    const deviceMap = new Map<string, { impressions: number; clicks: number }>();
    const cityMap = new Map<string, { impressions: number; clicks: number }>();
    const dailyMap = new Map<string, { impressions: number; clicks: number }>();

    let totalLoaded = 0;
    let totalViewable = 0;
    let totalClicks = 0;
    let totalDurationSeconds = 0;

    for (const ev of modernEvents) {
      const zone = ev.placement_zone || "global_feed";
      if (!zoneMap.has(zone)) {
        zoneMap.set(zone, { impressions: 0, viewable: 0, clicks: 0, duration: 0 });
      }
      const z = zoneMap.get(zone)!;

      const device = ev.device_type || "desktop";
      if (!deviceMap.has(device)) {
        deviceMap.set(device, { impressions: 0, clicks: 0 });
      }
      const dev = deviceMap.get(device)!;

      const city = ev.viewer_city || "Não informada";
      if (!cityMap.has(city)) {
        cityMap.set(city, { impressions: 0, clicks: 0 });
      }
      const c = cityMap.get(city)!;

      const dateKey = new Date(ev.created_at).toISOString().split("T")[0];
      if (!dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, { impressions: 0, clicks: 0 });
      }
      const d = dailyMap.get(dateKey)!;

      if (ev.event_type === "ad_loaded") {
        totalLoaded += 1;
        z.impressions += 1;
      } else if (ev.event_type === "viewable_impression") {
        totalViewable += 1;
        z.viewable += 1;
        dev.impressions += 1;
        c.impressions += 1;
        d.impressions += 1;
      } else if (ev.event_type === "click") {
        totalClicks += 1;
        z.clicks += 1;
        dev.clicks += 1;
        c.clicks += 1;
        d.clicks += 1;
      } else if (ev.event_type === "view_duration") {
        const dur = ev.duration_seconds || 0;
        totalDurationSeconds += dur;
        z.duration += dur;
      }
    }

    for (const ev of legacyEvents) {
      const dateKey = new Date(ev.created_at).toISOString().split("T")[0];
      if (!dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, { impressions: 0, clicks: 0 });
      }
      const d = dailyMap.get(dateKey)!;

      if (ev.event_type === "view_impression") {
        totalViewable += 1;
        d.impressions += 1;
      } else if (ev.event_type === "click") {
        totalClicks += 1;
        d.clicks += 1;
      } else if (ev.event_type === "view_duration") {
        totalDurationSeconds += ev.duration_seconds || 0;
      }
    }

    const effectiveImpressions = Math.max(totalViewable, sponsor.views_count || 0);
    const effectiveClicks = Math.max(totalClicks, sponsor.clicks_count || 0);
    const effectiveLoaded = Math.max(totalLoaded, effectiveImpressions);
    const viewabilityRatePercent =
      effectiveLoaded > 0
        ? Math.min(100, Number(((effectiveImpressions / effectiveLoaded) * 100).toFixed(1)))
        : 0;

    const roi = calculateSponsorRoiMetrics({
      investmentCents: sponsor.investment_cents,
      impressions: effectiveImpressions,
      clicks: effectiveClicks,
      maxImpressionsQuota: sponsor.max_impressions_quota,
      maxClicksQuota: sponsor.max_clicks_quota,
    });

    const linkedArticles: SponsorLinkedArticleDTO[] = [];
    for (const art of articlesRes.data || []) {
      const exclusiveIds: string[] = Array.isArray(art.exclusive_sponsor_ids)
        ? art.exclusive_sponsor_ids
        : [];
      const overrides: Record<string, string> =
        art.placement_overrides && typeof art.placement_overrides === "object"
          ? art.placement_overrides
          : {};

      const matchedZones = Object.entries(overrides)
        .filter(([, sId]) => sId === sponsorId)
        .map(([zone]) => zone);
      const isExclusive = exclusiveIds.includes(sponsorId);

      if (isExclusive || matchedZones.length > 0) {
        linkedArticles.push({
          id: art.id,
          title: art.title,
          slug: art.slug,
          category: art.category || "geral",
          ad_policy: art.ad_policy || "inherit_network",
          views_count: art.views_count || 0,
          placementZones: matchedZones,
          isExclusive,
        });
      }
    }

    return {
      sponsor: {
        ...sponsor,
        creatives_count: creatives.length,
      },
      creatives,
      linkedArticles,
      metrics: {
        totalLoaded: effectiveLoaded,
        totalViewable: effectiveImpressions,
        viewabilityRatePercent,
        totalClicks: effectiveClicks,
        ctrPercent: roi.ctrPercent,
        totalDurationSeconds,
        cpmBRL: roi.cpmBRL,
        cpcBRL: roi.cpcBRL,
        impressionsQuotaPercent: roi.impressionsQuotaPercent,
        clicksQuotaPercent: roi.clicksQuotaPercent,
      },
      byZone: Array.from(zoneMap.entries())
        .map(([zone, z]) => ({
          zone,
          impressions: z.impressions,
          viewableImpressions: z.viewable,
          clicks: z.clicks,
          durationSeconds: z.duration,
          ctrPercent: z.viewable > 0 ? Number(((z.clicks / z.viewable) * 100).toFixed(2)) : 0,
        }))
        .sort((a, b) => b.viewableImpressions - a.viewableImpressions),
      byDevice: Array.from(deviceMap.entries())
        .map(([device, d]) => ({ device, impressions: d.impressions, clicks: d.clicks }))
        .sort((a, b) => b.impressions - a.impressions),
      byCity: Array.from(cityMap.entries())
        .map(([city, c]) => ({ city, impressions: c.impressions, clicks: c.clicks }))
        .sort((a, b) => b.impressions - a.impressions),
      dailyPoints: Array.from(dailyMap.entries()).map(([date, d]) => ({
        date,
        impressions: d.impressions,
        clicks: d.clicks,
      })),
      periodDays: days,
    };
  });

const creativePayloadSchema = z.object({
  sponsor_id: z.string().uuid(),
  title: z.string().trim().min(2, "Informe um nome para o criativo."),
  placement_zone: z.string().trim().min(2).default("feed_in_stream"),
  media_type: z.enum(["image", "video"]).default("image"),
  aspect_ratio: z.enum(["16:9", "1:1", "9:16", "4:3", "banner"]).default("16:9"),
  image_url: optionalUrlOrEmpty,
  video_url: optionalUrlOrEmpty,
  headline: z.string().trim().nullable().optional(),
  cta_label: z.string().trim().min(1).default("Saiba Mais"),
  target_url: optionalUrlOrEmpty,
  utm_campaign: z.string().trim().nullable().optional(),
  sort_order: z.number().int().min(0).default(0),
  active: z.boolean().default(true),
});

export const createSponsorCreativeFn = createServerFn({ method: "POST" })
  .validator(creativePayloadSchema)
  .handler(async ({ data: input }): Promise<SponsorCreativeRecordDTO> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"]);
    if (!identity.store_id) throw new Error("Acesso negado.");

    const { data: parentSponsor, error: sponsorErr } = await supabase
      .from("sponsors")
      .select("id")
      .eq("id", input.sponsor_id)
      .eq("store_id", identity.store_id)
      .maybeSingle();

    if (sponsorErr || !parentSponsor) {
      throw new Error("Patrocinador não encontrado neste espaço de trabalho.");
    }

    const { data, error } = await supabase
      .from("sponsor_creatives")
      .insert({
        store_id: identity.store_id,
        sponsor_id: input.sponsor_id,
        title: input.title,
        placement_zone: input.placement_zone,
        media_type: input.media_type,
        aspect_ratio: input.aspect_ratio,
        image_url: input.image_url || null,
        video_url: input.video_url || null,
        headline: input.headline || null,
        cta_label: input.cta_label,
        target_url: input.target_url || null,
        utm_campaign: input.utm_campaign || null,
        sort_order: input.sort_order,
        active: input.active,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    await syncCreativesByPlacement(supabase, identity.store_id, input.sponsor_id);
    return data as SponsorCreativeRecordDTO;
  });

export const updateSponsorCreativeFn = createServerFn({ method: "POST" })
  .validator(
    creativePayloadSchema
      .omit({ sponsor_id: true })
      .partial()
      .extend({
        id: z.string().uuid(),
        sponsor_id: z.string().uuid(),
      }),
  )
  .handler(async ({ data: { id, sponsor_id, ...patch } }): Promise<SponsorCreativeRecordDTO> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"]);
    if (!identity.store_id) throw new Error("Acesso negado.");

    const { data, error } = await supabase
      .from("sponsor_creatives")
      .update({
        ...patch,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("store_id", identity.store_id)
      .eq("sponsor_id", sponsor_id)
      .select()
      .single();

    if (error) throw new Error(error.message);

    await syncCreativesByPlacement(supabase, identity.store_id, sponsor_id);
    return data as SponsorCreativeRecordDTO;
  });

export const deleteSponsorCreativeFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid(), sponsor_id: z.string().uuid() }))
  .handler(async ({ data: { id, sponsor_id } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"]);
    if (!identity.store_id) throw new Error("Acesso negado.");

    const { error } = await supabase
      .from("sponsor_creatives")
      .delete()
      .eq("id", id)
      .eq("store_id", identity.store_id)
      .eq("sponsor_id", sponsor_id);

    if (error) throw new Error(error.message);

    await syncCreativesByPlacement(supabase, identity.store_id, sponsor_id);
    return { success: true };
  });

export const toggleSponsorActiveFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid(), active: z.boolean() }))
  .handler(async ({ data: { id, active } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"]);
    if (!identity.store_id) throw new Error("Acesso negado.");

    const { data, error } = await supabase
      .from("sponsors")
      .update({
        active,
        contract_status: active ? "active" : "paused",
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("store_id", identity.store_id)
      .select("id, active, contract_status")
      .single();

    if (error) throw new Error(error.message);
    return data;
  });

export const listArticlesForSponsorLinkingFn = createServerFn({ method: "GET" })
  .validator(z.object({ query: z.string().optional() }).optional())
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"]);
    if (!identity.store_id) return [];

    let q = supabase
      .from("news_articles")
      .select("id, title, slug, category, ad_policy, exclusive_sponsor_ids, views_count")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false })
      .limit(30);

    if (data?.query?.trim()) {
      q = q.ilike("title", `%${data.query.trim()}%`);
    }

    const { data: rows } = await q;
    return (rows || []).map((a: any) => ({
      id: a.id as string,
      title: a.title as string,
      slug: a.slug as string,
      category: (a.category || "geral") as string,
      ad_policy: (a.ad_policy || "inherit_network") as string,
      exclusive_sponsor_ids: Array.isArray(a.exclusive_sponsor_ids)
        ? (a.exclusive_sponsor_ids as string[])
        : [],
      views_count: Number(a.views_count || 0),
    }));
  });

export const toggleSponsorArticleExclusiveFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      sponsorId: z.string().uuid(),
      articleId: z.string().uuid(),
      exclusive: z.boolean(),
    }),
  )
  .handler(async ({ data: { sponsorId, articleId, exclusive } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"]);
    if (!identity.store_id) throw new Error("Acesso negado.");

    const { data: article, error: fetchErr } = await supabase
      .from("news_articles")
      .select("id, store_id, exclusive_sponsor_ids, ad_policy")
      .eq("id", articleId)
      .eq("store_id", identity.store_id)
      .single();

    if (fetchErr || !article) throw new Error("Matéria não encontrada.");

    const currentIds: string[] = Array.isArray(article.exclusive_sponsor_ids)
      ? article.exclusive_sponsor_ids
      : [];

    const nextIds = exclusive
      ? Array.from(new Set([...currentIds, sponsorId]))
      : currentIds.filter((id) => id !== sponsorId);

    const nextPolicy =
      nextIds.length > 0
        ? "exclusive_lock"
        : article.ad_policy === "exclusive_lock"
          ? "inherit_network"
          : article.ad_policy || "inherit_network";

    const { error: updErr } = await supabase
      .from("news_articles")
      .update({
        exclusive_sponsor_ids: nextIds,
        ad_policy: nextPolicy,
        updated_at: new Date().toISOString(),
      })
      .eq("id", articleId)
      .eq("store_id", identity.store_id);

    if (updErr) throw new Error(updErr.message);
    return { success: true, exclusive_sponsor_ids: nextIds, ad_policy: nextPolicy };
  });
