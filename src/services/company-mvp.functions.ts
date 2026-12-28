import { createServerFn } from "@tanstack/react-start";
import { setCookie } from "@tanstack/start-server-core";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getSSRClient, getServerIdentity, assertStoreAccess, clearIdentityCache, STAFF_ROLES, MANAGER_ROLES } from "@/lib/server-access";
import { getIdentity } from "./identity.functions";
import { enrichCnpj } from "@/lib/mining/cnpj-enrichment.engine";
import { generateSlug, resolveUniqueStoreSlug } from "@/lib/slug-utils";
import { getUnifiedNicheSpec, type UnifiedNicheId } from "@/lib/niches/niche-ssot";
import {
  COMMERCIAL_MODULE_CATALOG,
  STORE_PLANS,
  VERTICAL_PLAN_CATALOG,
  calculateStorePlanChargeCents,
  type CommercialModuleId,
  type StorePlanTier,
  type VerticalPlanSkuId,
} from "@/lib/architecture/module-plan-governance";
import { buildDefaultStoreBiolinks } from "@/lib/onboarding/company-autofill";
import { buildPlatformInvoiceInsertRow } from "./billing.functions";
import { buildPlanUpgradeNotes } from "./plan-activation.server";
import { createGatewayPayment } from "./payment-gateway.server";
import { getIbgeMarketIntelligence } from "./ibge-market-intelligence.functions";
import { executeUnifiedAiCall, hasActiveAiProvider } from "./api-orchestrator.functions";
import { TOKEN_HEX } from "@/lib/design-tokens";

export type OnboardingSelectedPlanInput =
  | "free"
  | "basic"
  | "ultra_basic"
  | "starter"
  | "professional"
  | "pro"
  | "enterprise"
  | "master_full";

export interface OnboardingPlanProvisioningDecision {
  requestedTier: StorePlanTier;
  provisionedTier: StorePlanTier;
  subscriptionStatus: "active" | "trialing";
  trialEndsAt: string | null;
  verticalSku: VerticalPlanSkuId | null;
  enabledModules: CommercialModuleId[];
  allowsCustomDomain: boolean;
  maxStaffUsers: number;
  maxWhatsAppInstances: number;
  requiresCheckout: boolean;
  billingCycle: "monthly" | "annual";
  chargeAmountCents: number;
}

/**
 * Resolve de forma determinística e Zero-Trust o provisionamento de plano/módulos no onboarding.
 * - Plano Free: ativa estritamente limites Free (`maxStaffUsers: 1`, `allowsCustomDomain: false`, `enabled_modules: []`).
 * - Planos Pagos: nunca liberam acesso pago/ilimitado sem confirmação de pagamento ou regra explícita de trial do Admin Master.
 */
export function resolveOnboardingPlanProvisioning(params: {
  selectedPlan?: OnboardingSelectedPlanInput | null;
  billingCycle?: "monthly" | "annual" | null;
  paymentMethod?: "pix" | "credit_card" | "trial" | null;
  adminTrialDays?: number;
  nicheVerticalSku?: VerticalPlanSkuId | null;
  operationalModel?: "single" | "condo_salon_partner" | null;
}): OnboardingPlanProvisioningDecision {
  const isCondoHost = params.operationalModel === "condo_salon_partner";
  const rawPlan = String(params.selectedPlan || "free").trim().toLowerCase();
  const requestedTier: StorePlanTier =
    rawPlan === "pro" || rawPlan === "professional"
      ? "professional"
      : rawPlan === "basic"
        ? "basic"
        : rawPlan === "ultra_basic"
          ? "ultra_basic"
          : rawPlan === "starter"
            ? "starter"
            : rawPlan === "enterprise"
              ? "enterprise"
              : rawPlan === "master_full"
                ? "master_full"
                : "free";
  const billingCycle: "monthly" | "annual" = params.billingCycle === "annual" ? "annual" : "monthly";
  const requestedDef = STORE_PLANS[requestedTier];
  const chargeAmountCents =
    isCondoHost || requestedTier === "free"
      ? 0
      : calculateStorePlanChargeCents(requestedTier, billingCycle);

  if (isCondoHost) {
    return {
      requestedTier: requestedTier === "free" ? "starter" : requestedTier,
      provisionedTier: requestedTier === "free" ? "starter" : requestedTier,
      subscriptionStatus: "active",
      trialEndsAt: null,
      verticalSku: params.nicheVerticalSku || null,
      enabledModules: [...STORE_PLANS[requestedTier === "free" ? "starter" : requestedTier].includedModules],
      allowsCustomDomain: STORE_PLANS[requestedTier === "free" ? "starter" : requestedTier].allowsCustomDomain,
      maxStaffUsers: 100,
      maxWhatsAppInstances: 3,
      requiresCheckout: false,
      billingCycle,
      chargeAmountCents: 0,
    };
  }

  const adminTrialDays =
    typeof params.adminTrialDays === "number" && Number.isFinite(params.adminTrialDays) && params.adminTrialDays > 0
      ? Math.min(30, Math.floor(params.adminTrialDays))
      : 0;

  if (requestedTier === "free") {
    const freeDef = STORE_PLANS.free;
    return {
      requestedTier: "free",
      provisionedTier: "free",
      subscriptionStatus: "active",
      trialEndsAt: null,
      verticalSku: null,
      enabledModules: [],
      allowsCustomDomain: freeDef.allowsCustomDomain,
      maxStaffUsers: freeDef.maxStaffUsers,
      maxWhatsAppInstances: freeDef.maxWhatsAppInstances,
      requiresCheckout: false,
      billingCycle,
      chargeAmountCents: 0,
    };
  }

  // Trial somente quando explicitamente configurado pelo Admin Master
  if (params.paymentMethod === "trial" && adminTrialDays > 0) {
    const trialEndsAt = new Date(Date.now() + adminTrialDays * 24 * 60 * 60 * 1000).toISOString();
    return {
      requestedTier,
      provisionedTier: requestedTier,
      subscriptionStatus: "trialing",
      trialEndsAt,
      verticalSku: params.nicheVerticalSku || null,
      enabledModules: [...requestedDef.includedModules],
      allowsCustomDomain: requestedDef.allowsCustomDomain,
      maxStaffUsers: requestedDef.maxStaffUsers,
      maxWhatsAppInstances: requestedDef.maxWhatsAppInstances,
      requiresCheckout: false,
      billingCycle,
      chargeAmountCents,
    };
  }

  // Plano pago aguardando checkout/confirmação: cria a loja em limites Free até o webhook confirmar o pagamento
  const freeDef = STORE_PLANS.free;
  return {
    requestedTier,
    provisionedTier: "free",
    subscriptionStatus: "active",
    trialEndsAt: null,
    verticalSku: null,
    enabledModules: [],
    allowsCustomDomain: freeDef.allowsCustomDomain,
    maxStaffUsers: freeDef.maxStaffUsers,
    maxWhatsAppInstances: freeDef.maxWhatsAppInstances,
    requiresCheckout: true,
    billingCycle,
    chargeAmountCents,
  };
}

export interface OnboardingBriefingPayload {
  teamSize?: string;
  monthlyVolumeBand?: string;
  primaryGoals?: string[];
  targetAudience?: string;
  averageTicket?: string;
  differentiators?: string;
  mainBottleneck?: string;
  viabilitySnapshot?: {
    city?: string;
    state?: string;
    population?: number;
    populationFormatted?: string;
    gdpFormatted?: string;
    perCapitaGdpEstimatedBrl?: number;
    localDirectoryCount?: number;
    mappedCompetitorsCount?: number;
    source?: string;
    summary?: string;
  };
}

/**
 * Monta os artefatos estratégicos canônicos (Briefing, Brand DNA, Brand Kit, BMC 9 Blocos e Concorrentes)
 * aderentes estritamente às colunas reais do Postgres (`supabase/types.ts`).
 */
export function buildOnboardingStrategicArtifacts(params: {
  storeId: string;
  companyName: string;
  nicheId: UnifiedNicheId;
  nicheLabel: string;
  city: string;
  state: string;
  bio?: string;
  tagline?: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  brandColors?: { primary?: string; secondary?: string; accent?: string };
  brandTypography?: { heading?: string; body?: string };
  brandVoice?: string;
  moodboardStyle?: string;
  moodboardImages?: string[];
  moodboardInsight?: string;
  competitors?: string[];
  briefing?: OnboardingBriefingPayload;
  suggestedProducts?: Array<{ name: string; description?: string; price_cents?: number; category?: string }>;
}) {
  const cleanCompetitors = (params.competitors || [])
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 3);
  const briefing = params.briefing || {};
  const viability = briefing.viabilitySnapshot;
  const goals = Array.isArray(briefing.primaryGoals) ? briefing.primaryGoals.filter(Boolean) : [];
  const diffs = briefing.differentiators?.trim() || "";
  const audience = briefing.targetAudience?.trim() || `Clientes de ${params.nicheLabel} em ${params.city}/${params.state}`;
  const bottleneck = briefing.mainBottleneck?.trim() || "";

  const swotStrengths = [
    diffs || `Atuação especializada em ${params.nicheLabel} com presença local em ${params.city}/${params.state}.`,
    params.brandVoice ? `Posicionamento com tom de voz ${params.brandVoice}.` : null,
    params.logoUrl ? "Identidade visual oficial configurada desde o dia 1." : null,
  ].filter(Boolean) as string[];

  const swotWeaknesses = [
    bottleneck || "Processos digitais e recorrência comercial ainda em fase de estruturação no Workspace.",
    briefing.teamSize ? `Estrutura de equipe atual: ${briefing.teamSize}.` : null,
  ].filter(Boolean) as string[];

  const swotOpportunities = [
    viability?.summary ||
      `Demanda regional em ${params.city}/${params.state} para ${params.nicheLabel} via App Oficial, WhatsApp e busca local.`,
    ...goals.slice(0, 2).map((g) => `Prioridade imediata de crescimento: ${g}.`),
  ];

  const swotThreats = [
    cleanCompetitors.length > 0
      ? `Concorrência ativa monitorada: ${cleanCompetitors.join(", ")}.`
      : `Concorrentes locais de ${params.nicheLabel} disputando atenção digital em ${params.city}.`,
  ];

  const competitorRows = cleanCompetitors.map((raw) => {
    const isHandle = raw.startsWith("@");
    const isUrl = /^https?:\/\//i.test(raw) || (raw.includes(".") && !raw.includes(" "));
    const websiteUrl = isUrl ? (/^https?:\/\//i.test(raw) ? raw : `https://${raw}`) : null;
    const instagramHandle = isHandle ? raw : null;
    const cleanName = isHandle
      ? raw.slice(1)
      : isUrl
        ? raw.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0]
        : raw;

    return {
      store_id: params.storeId,
      name: cleanName.slice(0, 120) || "Concorrente de Referência",
      website_url: websiteUrl,
      instagram_handle: instagramHandle,
      notes: `Mapeado no onboarding estratégico (${params.nicheLabel} · ${params.city}/${params.state}).`,
      is_active: true,
    };
  });

  const briefingRow = {
    store_id: params.storeId,
    title: `Briefing Estratégico — ${params.companyName}`.slice(0, 160),
    business_model: [
      `Segmento: ${params.nicheLabel} (${params.city}/${params.state}).`,
      briefing.teamSize ? `Equipe: ${briefing.teamSize}.` : "",
      briefing.monthlyVolumeBand ? `Volume/Faturamento: ${briefing.monthlyVolumeBand}.` : "",
      goals.length > 0 ? `Objetivos prioritários: ${goals.join(", ")}.` : "",
      viability?.summary ? `Viabilidade local (${viability.source || "IBGE"}): ${viability.summary}` : "",
    ]
      .filter(Boolean)
      .join(" "),
    ideal_customer_profile: {
      target_audience: audience,
      average_ticket: briefing.averageTicket || null,
      team_size: briefing.teamSize || null,
      monthly_volume_band: briefing.monthlyVolumeBand || null,
      primary_goals: goals,
      differentiators: diffs || null,
      main_bottleneck: bottleneck || null,
      viability_snapshot: viability || null,
    },
    competitors: competitorRows.map((c) => ({
      name: c.name,
      website_url: c.website_url,
      instagram_handle: c.instagram_handle,
    })),
    swot_strengths: swotStrengths,
    swot_weaknesses: swotWeaknesses,
    swot_opportunities: swotOpportunities,
    swot_threats: swotThreats,
  };

  const brandDnaRow = {
    store_id: params.storeId,
    archetype:
      params.moodboardStyle === "luxury_editorial"
        ? "Governante / Criador"
        : params.moodboardStyle === "vibrant_local"
          ? "Explorador / Cara Comum"
          : params.moodboardStyle === "corporate_trust"
            ? "Sábio / Cuidador"
            : "Criador / Sábio",
    archetype_justification:
      params.moodboardInsight ||
      `Direção visual ${params.moodboardStyle || "minimal_apple"} definida no onboarding de ${params.companyName} para ${params.nicheLabel}.`,
    tone_of_voice: params.brandVoice || "Consultivo, direto e confiável",
    tone_rules: [
      "Comunicação clara, sem jargões vazios",
      `Vocabulário fiel ao nicho ${params.nicheLabel}`,
    ],
    color_palette: {
      primary: params.brandColors?.primary || "",
      secondary: params.brandColors?.secondary || "",
      accent: params.brandColors?.accent || "",
      background: "",
      text: "",
    },
    typography: {
      heading: params.brandTypography?.heading || "Inter, sans-serif",
      body: params.brandTypography?.body || "Inter, sans-serif",
      mono: "JetBrains Mono, monospace",
    },
    logos: {
      main_url: params.logoUrl || null,
      icon_url: params.logoUrl || null,
      cover_url: params.bannerUrl || null,
    },
    visual_style: {
      moodboard_style: params.moodboardStyle || "minimal_apple",
      moodboard_images: (params.moodboardImages || []).slice(0, 6),
      moodboard_insight: params.moodboardInsight || null,
      border_radius: params.moodboardStyle === "corporate_trust" ? "small" : "medium",
      shadow: "subtle",
      icon_set: "lucide",
    },
    swot_analysis: {
      strengths: swotStrengths,
      weaknesses: swotWeaknesses,
      opportunities: swotOpportunities,
      threats: swotThreats,
    },
    edited_by_human: true,
  };

  const brandKitRow = {
    store_id: params.storeId,
    brand_name: params.companyName,
    logo_url: params.logoUrl || null,
    icon_url: params.logoUrl || null,
    primary_color: params.brandColors?.primary || null,
    secondary_color: params.brandColors?.secondary || null,
    accent_color: params.brandColors?.accent || null,
    typography: {
      heading: params.brandTypography?.heading || "Inter, sans-serif",
      body: params.brandTypography?.body || "Inter, sans-serif",
    },
    tone_of_voice: params.brandVoice || null,
    tagline: params.tagline || null,
    target_audience: audience,
    archetype: brandDnaRow.archetype,
  };

  const offerTitles = (params.suggestedProducts || [])
    .map((p) => p.name?.trim())
    .filter(Boolean)
    .slice(0, 4);

  const bmcRow = {
    store_id: params.storeId,
    key_partners: [
      { id: "kp-1", text: `Fornecedores e parceiros estratégicos de ${params.nicheLabel}` },
      { id: "kp-2", text: "Ecossistema Waesy (App Oficial, Pagamentos Pix e CRM)" },
    ],
    key_activities: [
      { id: "ka-1", text: `Operação e entrega de ${params.nicheLabel} em ${params.city}/${params.state}` },
      ...(goals[0] ? [{ id: "ka-2", text: goals[0] }] : []),
    ],
    key_resources: [
      { id: "kr-1", text: `Marca ${params.companyName}, equipe (${briefing.teamSize || "time comercial"}) e catálogo digital` },
    ],
    value_propositions: [
      { id: "vp-1", text: diffs || `Oferta especializada de ${params.nicheLabel} com atendimento ágil e transparente` },
      ...(offerTitles.length > 0 ? [{ id: "vp-2", text: `Portfólio inicial: ${offerTitles.join(", ")}` }] : []),
    ],
    customer_relationships: [
      { id: "cr-1", text: "Atendimento consultivo via WhatsApp, App Oficial e pós-venda acompanhado" },
    ],
    channels: [
      { id: "ch-1", text: "App Oficial PWA (/app), Bio Link, WhatsApp Comercial e Marketplace Waesy" },
    ],
    customer_segments: [
      { id: "cs-1", text: audience },
      ...(viability?.populationFormatted
        ? [{ id: "cs-2", text: `Mercado local em ${params.city}/${params.state} (${viability.populationFormatted} hab. — IBGE)` }]
        : []),
    ],
    cost_structure: [
      { id: "co-1", text: "Operação local, equipe, aquisição de clientes e insumos/fornecedores do nicho" },
    ],
    revenue_streams: [
      {
        id: "rs-1",
        text: briefing.averageTicket
          ? `Vendas diretas e recorrência em ${params.nicheLabel} (ticket médio estimado: ${briefing.averageTicket})`
          : `Vendas diretas, Pix e recorrência em ${params.nicheLabel}`,
      },
    ],
    edited_by_human: true,
  };

  return {
    briefingRow,
    brandDnaRow,
    brandKitRow,
    bmcRow,
    competitorRows,
  };
}

// ---------------------------------------------------------------------------
// 0. SERVIÇOS AUXILIARES DO ONBOARDING UNIFICADO (PLANOS, VIABILIDADE IBGE, MOODBOARD)
// ---------------------------------------------------------------------------

export const getOnboardingPlanCatalogFn = createServerFn({ method: "GET" })
  .validator(z.object({ niche: z.string().optional() }).optional())
  .handler(async ({ data }) => {
    const db = getServerClient();
    let adminTrialDays = 0;
    try {
      const { data: rootStore } = await db
        .from("stores")
        .select("settings")
        .eq("is_platform_root", true)
        .limit(1)
        .maybeSingle();
      const rawDays = Number((rootStore?.settings as Record<string, any> | null)?.onboarding_trial_days ?? 0);
      if (Number.isFinite(rawDays) && rawDays > 0) {
        adminTrialDays = Math.min(30, Math.floor(rawDays));
      }
    } catch {
      adminTrialDays = 0;
    }

    const nicheSpec = getUnifiedNicheSpec(data?.niche || "services");
    const plans = (["free", "starter", "professional", "enterprise"] as StorePlanTier[]).map((tier) => {
      const def = STORE_PLANS[tier];
      const annualPriceCents =
        def.monthlyPriceCents > 0 ? Math.round(def.monthlyPriceCents * 12 * 0.85) : 0;
      const applicableModules = def.includedModules
        .map((id) => COMMERCIAL_MODULE_CATALOG[id])
        .filter(
          (mod) =>
            mod &&
            (mod.applicableVerticals === "all" ||
              mod.applicableVerticals.includes(nicheSpec.macroVertical)),
        )
        .map((mod) => ({ id: mod.id, name: mod.name, tagline: mod.tagline }));

      return {
        ...def,
        annualPriceCents,
        applicableModules,
      };
    });

    return {
      nicheId: nicheSpec.id,
      nicheLabel: nicheSpec.label,
      adminTrialDays,
      plans,
    };
  });

export const getOnboardingViabilityPreviewFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      city: z.string().min(2),
      state: z.string().min(2).max(2).optional(),
      niche: z.string().min(2),
      competitors: z.array(z.string()).max(5).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const nicheSpec = getUnifiedNicheSpec(data.niche);
    const db = getServerClient();

    const [ibgeResult, directoryCountRes] = await Promise.all([
      getIbgeMarketIntelligence({ data: { cityName: data.city } }).catch(() => null),
      Promise.resolve(
        db
          .from("directory_listings")
          .select("id", { count: "exact", head: true })
          .ilike("city", `%${data.city.trim()}%`)
          .eq("status", "active"),
      )
        .then((r) => r.count ?? 0)
        .catch(() => 0),
    ]);

    const mappedCompetitorsCount = (data.competitors || []).filter((c) => c.trim().length > 0).length;
    const population = ibgeResult?.population ?? 0;
    const perCapita = ibgeResult?.perCapitaGdpEstimatedBrl ?? 0;

    const opportunities: string[] = [];
    if (population > 0) {
      opportunities.push(
        `Base potencial de ${ibgeResult?.populationFormatted} habitantes em ${ibgeResult?.city}/${ibgeResult?.state} (IBGE Censo 2022).`,
      );
    }
    if (perCapita > 0) {
      opportunities.push(
        `PIB per capita oficial estimado em R$ ${perCapita.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}/ano.`,
      );
    }
    opportunities.push(
      directoryCountRes > 0
        ? `${directoryCountRes} empresa(s) ativa(s) no diretório local — oportunidade de destaque com App Oficial e SEO local.`
        : `Baixa saturação registrada no diretório local para ${nicheSpec.label} — vantagem de pioneirismo regional.`,
    );

    const summary = ibgeResult
      ? `${ibgeResult.city}/${ibgeResult.state} (${ibgeResult.populationFormatted} hab., PIB ${ibgeResult.gdpFormatted}) apresenta ambiente propício para ${nicheSpec.label}${mappedCompetitorsCount > 0 ? ` com ${mappedCompetitorsCount} concorrente(s) monitorado(s) no Radar` : ""}.`
      : `Análise local preparada para ${data.city}${data.state ? `/${data.state}` : ""} no segmento ${nicheSpec.label}.`;

    return {
      city: ibgeResult?.city || data.city,
      state: ibgeResult?.state || data.state || "SC",
      population,
      populationFormatted: ibgeResult?.populationFormatted || "A consultar",
      gdpFormatted: ibgeResult?.gdpFormatted || "A consultar",
      perCapitaGdpEstimatedBrl: perCapita,
      localDirectoryCount: directoryCountRes,
      mappedCompetitorsCount,
      source: ibgeResult?.source || "Diretório Local Waesy",
      summary,
      opportunities,
    };
  });

export const analyzeOnboardingMoodboardFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      images: z.array(z.string().min(4)).max(6).default([]),
      companyName: z.string().optional(),
      niche: z.string().default("services"),
      website: z.string().optional(),
      currentStyle: z
        .enum(["minimal_apple", "luxury_editorial", "vibrant_local", "corporate_trust"])
        .optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity().catch(() => null);
    const nicheSpec = getUnifiedNicheSpec(data.niche);

    const styleDefaults: Record<
      "minimal_apple" | "luxury_editorial" | "vibrant_local" | "corporate_trust",
      {
        primary: string;
        secondary: string;
        accent: string;
        heading: string;
        body: string;
        tone: string;
        direction: string;
      }
    > = {
      minimal_apple: {
        primary: TOKEN_HEX.neutral950,
        secondary: TOKEN_HEX.neutral600,
        accent: TOKEN_HEX.accentDefault,
        heading: "'Plus Jakarta Sans', sans-serif",
        body: "Inter, sans-serif",
        tone: "Direto, claro e moderno",
        direction: "Superfícies amplas, tipografia geométrica limpa e contraste alto sem ruído visual.",
      },
      luxury_editorial: {
        primary: TOKEN_HEX.neutral950,
        secondary: TOKEN_HEX.amber600,
        accent: TOKEN_HEX.accentDefault,
        heading: "'Playfair Display', Georgia, serif",
        body: "Inter, sans-serif",
        tone: "Sofisticado, consultivo e aspiracional",
        direction: "Fotografia ampla, títulos serifados de destaque e ritmo editorial espaçado.",
      },
      vibrant_local: {
        primary: TOKEN_HEX.blue600,
        secondary: TOKEN_HEX.green600,
        accent: TOKEN_HEX.amber600,
        heading: "Outfit, sans-serif",
        body: "Inter, sans-serif",
        tone: "Próximo, energético e orientado a conversão",
        direction: "CTAs táteis imediatos, destaque de ofertas locais e navegação de acesso rápido.",
      },
      corporate_trust: {
        primary: TOKEN_HEX.blue700,
        secondary: TOKEN_HEX.neutral900,
        accent: TOKEN_HEX.green600,
        heading: "'Space Grotesk', sans-serif",
        body: "Inter, sans-serif",
        tone: "Institucional, técnico e confiável",
        direction: "Estrutura modular sóbria, foco em credibilidade, garantias e propostas organizadas.",
      },
    };

    const fallbackStyle = data.currentStyle || "minimal_apple";
    const fallbackPreset = styleDefaults[fallbackStyle];

    const aiCheck = identity?.id
      ? await hasActiveAiProvider({ ownerId: identity.id, storeId: identity.store_id || undefined }).catch(
          () => ({ available: false }),
        )
      : { available: false };

    if (!aiCheck.available || data.images.length === 0) {
      return {
        suggestedStyle: fallbackStyle,
        colors: {
          primary: fallbackPreset.primary,
          secondary: fallbackPreset.secondary,
          accent: fallbackPreset.accent,
        },
        typography: {
          heading: fallbackPreset.heading,
          body: fallbackPreset.body,
        },
        toneOfVoice: fallbackPreset.tone,
        creativeDirection: `${fallbackPreset.direction} Calibrado para ${nicheSpec.label}.`,
        aiUsed: false,
      };
    }

    try {
      const prompt = [
        `Atue como Diretor de Arte e Estrategista de Marca do Waesy.`,
        `Empresa: ${data.companyName || "Nova empresa"} | Nicho: ${nicheSpec.label} | Site: ${data.website || "não informado"}.`,
        `Analise as ${data.images.length} imagens de referência do Moodboard enviadas e retorne APENAS JSON válido no formato:`,
        `{"suggestedStyle":"minimal_apple|luxury_editorial|vibrant_local|corporate_trust","primary":"#RRGGBB","secondary":"#RRGGBB","accent":"#RRGGBB","headingFont":"Inter, sans-serif","bodyFont":"Inter, sans-serif","toneOfVoice":"...","creativeDirection":"..."}`,
      ].join("\n");

      const aiRes = await executeUnifiedAiCall({
        taskType: "vision",
        ownerId: identity?.id || undefined,
        storeId: identity?.store_id || undefined,
        systemPrompt: "Você retorna estritamente JSON válido em pt-BR sem blocos markdown extras.",
        prompt,
        imageUrls: data.images.slice(0, 4),
        maxTokens: 500,
      } as any);

      const rawText = String((aiRes as any)?.text || (aiRes as any)?.content || "").trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const validStyles = ["minimal_apple", "luxury_editorial", "vibrant_local", "corporate_trust"];
        const chosenStyle = validStyles.includes(parsed.suggestedStyle)
          ? (parsed.suggestedStyle as typeof fallbackStyle)
          : fallbackStyle;
        const hexOk = (v: unknown, fb: string) =>
          typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : fb;

        return {
          suggestedStyle: chosenStyle,
          colors: {
            primary: hexOk(parsed.primary, styleDefaults[chosenStyle].primary),
            secondary: hexOk(parsed.secondary, styleDefaults[chosenStyle].secondary),
            accent: hexOk(parsed.accent, styleDefaults[chosenStyle].accent),
          },
          typography: {
            heading: typeof parsed.headingFont === "string" && parsed.headingFont.trim()
              ? parsed.headingFont.trim()
              : styleDefaults[chosenStyle].heading,
            body: typeof parsed.bodyFont === "string" && parsed.bodyFont.trim()
              ? parsed.bodyFont.trim()
              : styleDefaults[chosenStyle].body,
          },
          toneOfVoice:
            typeof parsed.toneOfVoice === "string" && parsed.toneOfVoice.trim()
              ? parsed.toneOfVoice.trim()
              : styleDefaults[chosenStyle].tone,
          creativeDirection:
            typeof parsed.creativeDirection === "string" && parsed.creativeDirection.trim()
              ? parsed.creativeDirection.trim()
              : styleDefaults[chosenStyle].direction,
          aiUsed: true,
        };
      }
    } catch (err: any) {
      console.warn("[analyzeOnboardingMoodboardFn] Fallback determinístico:", err?.message);
    }

    return {
      suggestedStyle: fallbackStyle,
      colors: {
        primary: fallbackPreset.primary,
        secondary: fallbackPreset.secondary,
        accent: fallbackPreset.accent,
      },
      typography: {
        heading: fallbackPreset.heading,
        body: fallbackPreset.body,
      },
      toneOfVoice: fallbackPreset.tone,
      creativeDirection: `${fallbackPreset.direction} Calibrado para ${nicheSpec.label}.`,
      aiUsed: false,
    };
  });

// ---------------------------------------------------------------------------
// 1. FAST 1-PAGE COMPANY ONBOARDING
// ---------------------------------------------------------------------------

export const FastRegisterCompanySchema = z.object({
  name: z.string().min(2, "Nome da empresa é obrigatório"),
  corporateName: z.string().max(160).optional(),
  category: z.string().default("servicos"),
  niche: z.string().optional(),
  primary_niche_id: z.string().optional(),
  vertical_sku: z.string().optional(),
  brand_origin: z.string().optional(),
  waesy_marketplace_enabled: z.boolean().optional(),
  phone: z.string().min(8, "Telefone/WhatsApp de atendimento é obrigatório"),
  email: z.string().optional(),
  city: z.string().min(2, "Cidade é obrigatória"),
  state: z.string().default("SC"),
  address: z.string().optional(),
  street: z.string().optional(),
  number: z.string().optional(),
  complement: z.string().optional(),
  neighborhood: z.string().optional(),
  zip_code: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  referencePoint: z.string().max(160).optional(),
  moodboardStyle: z
    .enum(["minimal_apple", "luxury_editorial", "vibrant_local", "corporate_trust"])
    .optional(),
  moodboardImages: z.array(z.string().trim().min(4)).max(6).optional(),
  moodboardInsight: z.string().max(600).optional(),
  competitors: z.array(z.string().trim().min(1).max(160)).max(10).optional(),
  briefing: z
    .object({
      teamSize: z.string().max(60).optional(),
      monthlyVolumeBand: z.string().max(80).optional(),
      primaryGoals: z.array(z.string().max(120)).max(8).optional(),
      targetAudience: z.string().max(240).optional(),
      averageTicket: z.string().max(80).optional(),
      differentiators: z.string().max(400).optional(),
      mainBottleneck: z.string().max(300).optional(),
      viabilitySnapshot: z
        .object({
          city: z.string().optional(),
          state: z.string().optional(),
          population: z.number().optional(),
          populationFormatted: z.string().optional(),
          gdpFormatted: z.string().optional(),
          perCapitaGdpEstimatedBrl: z.number().optional(),
          localDirectoryCount: z.number().optional(),
          mappedCompetitorsCount: z.number().optional(),
          source: z.string().optional(),
          summary: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
  selectedPlan: z
    .enum(["free", "basic", "ultra_basic", "starter", "professional", "pro", "enterprise", "master_full"])
    .optional(),
  billingCycle: z.enum(["monthly", "annual"]).optional(),
  paymentMethod: z.enum(["pix", "credit_card", "trial"]).optional(),
  bio: z.string().optional(),
  tagline: z.string().max(160).optional(),
  brandVoice: z.string().max(240).optional(),
  brandTypography: z
    .object({
      heading: z.string().max(120).optional(),
      body: z.string().max(120).optional(),
    })
    .optional(),
  logoUrl: z.string().optional(),
  bannerUrl: z.string().optional(),
  website: z.string().optional(),
  instagram: z.string().optional(),
  cnpj: z.string().optional(),
  onboardingJobId: z.string().optional(),
  brandKitColors: z
    .object({
      primary: z.string().optional(),
      secondary: z.string().optional(),
      accent: z.string().optional(),
    })
    .optional(),
  suggestedProducts: z
    .array(
      z.object({
        name: z.string().min(2),
        description: z.string().optional(),
        price_cents: z.number().int().min(0).default(0),
        category: z.string().optional(),
      })
    )
    .optional(),
  activateBrandedApp: z.boolean().default(true).optional(),
  appTemplateId: z
    .enum([
      "tourism_cvc",
      "delivery_ifood",
      "events_sympla",
      "services_agenda",
      "ecommerce_retail",
      "news_portal",
      "digital_magazine",
      "standard_catalog",
    ])
    .optional(),
  appNicheFeatures: z
    .object({
      enablePackages: z.boolean().optional(),
      enableFlights: z.boolean().optional(),
      enableHotels: z.boolean().optional(),
      enableBus: z.boolean().optional(),
      enableCars: z.boolean().optional(),
      enableApiQuoter: z.boolean().optional(),
      enableCorporateTravel: z.boolean().optional(),
      enableDelivery: z.boolean().optional(),
      enablePickup: z.boolean().optional(),
      enableTicketing: z.boolean().optional(),
      enableClientPortal: z.boolean().optional(),
      enableInstallPrompt: z.boolean().optional(),
      corporateAppUrl: z.string().optional(),
      corporateAppLabel: z.string().optional(),
      corporateTravelUrl: z.string().optional(),
      corporateTravelLabel: z.string().optional(),
    })
    .optional(),
  operationalModel: z.enum(["single", "condo_salon_partner"]).default("single").optional(),
  offersHomeService: z.boolean().optional(),
  condoRules: z
    .object({
      defaultSplitMode: z.enum(["percentage", "fixed_monthly", "fixed_per_service"]).default("percentage"),
      defaultPartnerPct: z.number().min(0).max(100).default(70),
      defaultHostPct: z.number().min(0).max(100).default(30),
      perPartnerFeeCents: z.number().int().min(0).default(0),
      autoSplitPix: z.boolean().default(true),
    })
    .optional(),
  rooms: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        code: z.string().max(24).optional(),
        capacity: z.number().int().min(1).default(1),
        splitMode: z.enum(["percentage", "fixed_monthly", "fixed_per_service"]).default("percentage"),
        splitPartnerPct: z.number().min(0).max(100).default(70),
        fixedFeeCents: z.number().int().min(0).default(0),
      })
    )
    .max(50)
    .optional(),
  additionalLocations: z
    .array(
      z.object({
        label: z.string().min(1).max(80),
        zipcode: z.string().max(16).optional(),
        street: z.string().max(160).optional(),
        number: z.string().max(24).optional(),
        complement: z.string().max(120).optional(),
        neighborhood: z.string().max(120).optional(),
        city: z.string().min(2).max(100),
        state: z.string().min(2).max(4).default("SC"),
        latitude: z.number().optional(),
        longitude: z.number().optional(),
        referencePoint: z.string().max(160).optional(),
        acceptsPickup: z.boolean().default(true),
        acceptsDelivery: z.boolean().default(true),
      })
    )
    .max(20)
    .optional(),
  teamMembers: z
    .array(
      z.object({
        fullName: z.string().min(2).max(160),
        email: z.string().email().optional().or(z.literal("")),
        phone: z.string().max(40).optional(),
        role: z
          .enum([
            "admin",
            "manager",
            "seller",
            "cashier",
            "finance",
            "stock",
            "content",
            "support",
            "partner_professional",
            "courier",
          ])
          .default("seller"),
        jobTitle: z.string().max(100).optional(),
        employmentType: z
          .enum(["clt", "pj", "internship", "apprentice", "temporary", "freelancer"])
          .default("clt"),
        baseSalaryCents: z.number().int().min(0).default(0),
        commissionPct: z.number().min(0).max(100).default(0),
        partnerSplitPct: z.number().min(0).max(100).default(70),
        roomIndex: z.number().int().min(0).optional().nullable(),
        generateMagicLink: z.boolean().default(true),
      })
    )
    .max(50)
    .optional(),
  selectedModules: z.array(z.string().max(80)).max(20).optional(),
  paymentConfig: z
    .object({
      acceptedMethods: z.array(z.string().max(40)).max(12).default(["pix", "credit_card"]),
      pixKey: z.string().max(160).optional(),
      pixKeyType: z.enum(["cpf_cnpj", "email", "phone", "random"]).optional(),
      pixReceiverName: z.string().max(160).optional(),
      maxInstallments: z.number().int().min(1).max(24).default(6),
      pixDiscountPct: z.number().min(0).max(50).default(0),
      gatewayProvider: z.enum(["waesy_integrated", "mercado_pago", "stripe", "asaas", "manual"]).default("waesy_integrated"),
    })
    .optional(),
  channelsConfig: z
    .object({
      enableWhatsapp: z.boolean().default(true),
      enableInstagram: z.boolean().default(true),
      enableEmail: z.boolean().default(true),
    })
    .optional(),
  workingHoursText: z.string().max(160).optional(),
  attribution: z.record(z.unknown()).optional(),
});

export function buildCnpjLookupCandidates(rawCnpj?: string | null): {
  digits: string;
  candidates: string[];
} {
  const digits = String(rawCnpj || "").replace(/\D/g, "");
  if (!digits) return { digits: "", candidates: [] };
  if (digits.length !== 14) return { digits, candidates: [digits] };
  const formatted = `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
  return {
    digits,
    candidates: formatted === digits ? [digits] : [digits, formatted],
  };
}

export const fastRegisterCompany = createServerFn({ method: "POST" })
  .validator(FastRegisterCompanySchema)
  .handler(async ({ data }) => {
    const db = getServerClient();

    // 0. Resolver identidade da sessão
    let userId: string | null = null;
    let userEmail: string | null = null;
    try {
      const identity = await getServerIdentity();
      userId = identity?.id || null;
      userEmail = identity?.email || null;
    } catch {
      userId = null;
    }

    if (!userId || Boolean(userEmail) === false) {
      try {
        const ssr = await getSSRClient();
        const { data: authData } = await ssr.auth.getUser();
        userId = userId || authData?.user?.id || null;
        userEmail = userEmail || authData?.user?.email || null;
      } catch {
        userId = null;
      }
    }

    if (!userId) {
      throw new Error("Sessão não autenticada. Acesse sua conta antes de cadastrar sua empresa.");
    }

    // 0.0 Auto-enriquecimento nativo via motor CNPJ (se informado)
    let enrichedData: any = null;
    if (data.cnpj) {
      try {
        enrichedData = await enrichCnpj(data.cnpj);
      } catch (e: any) {
        console.warn("[fastRegisterCompany] Aviso de enriquecimento CNPJ:", e?.message);
      }
    }

    // 0.1 Garantir profile
    const { data: existingProfile } = await db
      .from("profiles")
      .select("id, role")
      .eq("id", userId)
      .maybeSingle();

    if (!existingProfile) {
      await db.from("profiles").insert({
        id: userId,
        role: "owner",
      });
    } else if (existingProfile.role === "customer" || !existingProfile.role) {
      await db.from("profiles").update({ role: "owner" }).eq("id", userId);
    }

    // 0.1.5 Pré-checagem de CNPJ único (evita erro bruto de constraint e permite recuperação de empresa já existente)
    const { digits: normalizedCnpj, candidates: cnpjCandidates } = buildCnpjLookupCandidates(
      enrichedData?.cnpj || data.cnpj || null
    );
    if (cnpjCandidates.length > 0) {
      const { data: existingStore } = await db
        .from("stores")
        .select("id, name, slug, cnpj, context_profile_id")
        .in("cnpj", cnpjCandidates)
        .limit(1)
        .maybeSingle();

      if (existingStore?.id) {
        let isOwnerMember = existingStore.context_profile_id === userId;
        if (!isOwnerMember) {
          const { data: memberRow } = await db
            .from("workspace_members")
            .select("id")
            .eq("store_id", existingStore.id)
            .eq("user_id", userId)
            .eq("is_active", true)
            .limit(1)
            .maybeSingle();
          isOwnerMember = Boolean(memberRow?.id);
        }

        if (isOwnerMember) {
          return {
            success: false as const,
            code: "CNPJ_ALREADY_OWNED" as const,
            storeId: existingStore.id,
            existingStoreName: existingStore.name,
            message: `A empresa "${existingStore.name}" já está cadastrada com este CNPJ na sua conta.`,
          };
        }

        return {
          success: false as const,
          code: "CNPJ_ALREADY_REGISTERED" as const,
          storeId: null,
          existingStoreName: null,
          message:
            "Este CNPJ já está vinculado a outra empresa na Waesy. Verifique o número informado ou solicite acesso ao administrador.",
        };
      }
    }

    // 1. Criar Organização (colunas reais: id, name, slug — estritamente sem coluna cnpj)
    const resolvedName = data.name.trim() || enrichedData?.nome_fantasia || enrichedData?.razao_social;
    const orgName = (data.corporateName?.trim() || enrichedData?.razao_social || resolvedName).slice(0, 120);
    const orgSlug = await resolveUniqueStoreSlug(db, resolvedName);
    const { data: org, error: orgError } = await db
      .from("organizations")
      .insert({ name: orgName, slug: orgSlug })
      .select("id")
      .single();

    if (orgError) {
      throw new Error("Erro ao criar organização: " + orgError.message);
    }

    // 1.1 Mapeamento Canônico de Nicho & Governança Zero-Trust de Plano
    const nicheSpec = getUnifiedNicheSpec(data.niche || data.primary_niche_id || data.category || "services");
    const resolvedNiche = nicheSpec.id;
    const requestedSku = (data as Record<string, unknown>).vertical_sku as string | undefined;
    const resolvedSku =
      requestedSku && requestedSku in VERTICAL_PLAN_CATALOG
        ? (requestedSku as VerticalPlanSkuId)
        : nicheSpec.defaultVerticalSku;
    const resolvedBrandOrigin = String(data.brand_origin || "waesy").trim().toLowerCase() || "waesy";
    const resolvedMarketplaceOptIn =
      typeof data.waesy_marketplace_enabled === "boolean"
        ? data.waesy_marketplace_enabled
        : resolvedBrandOrigin === "waesy" || resolvedBrandOrigin === "waesy_studio";

    // Consultar política real de trial do Admin Master (0 dias por padrão — sem trial ilimitado sem regra Master)
    let adminTrialDays = 0;
    try {
      const { data: rootStore } = await db
        .from("stores")
        .select("settings")
        .eq("is_platform_root", true)
        .limit(1)
        .maybeSingle();
      const rawDays = Number((rootStore?.settings as Record<string, any> | null)?.onboarding_trial_days ?? 0);
      if (Number.isFinite(rawDays) && rawDays > 0) adminTrialDays = Math.min(30, Math.floor(rawDays));
    } catch {
      adminTrialDays = 0;
    }

    const planDecision = resolveOnboardingPlanProvisioning({
      selectedPlan: data.selectedPlan || "free",
      billingCycle: data.billingCycle || "monthly",
      paymentMethod: data.paymentMethod || null,
      adminTrialDays,
      nicheVerticalSku: resolvedSku,
      operationalModel: data.operationalModel || "single",
    });

    // 1.2 Formatar Endereço Estruturado Completo
    const formattedAddress = data.address || (
      data.street
        ? `${data.street}, ${data.number || "S/N"}${data.neighborhood ? ` - ${data.neighborhood}` : ""}, ${data.city} - ${data.state}`
        : (enrichedData?.endereco?.logradouro ? `${enrichedData.endereco.logradouro}, ${enrichedData.endereco.numero || "S/N"}` : data.city)
    );

    const defaultBiolinks = buildDefaultStoreBiolinks({
      slug: orgSlug,
      phone: enrichedData?.telefones?.[0] || data.phone,
      instagram: data.instagram || undefined,
      website: data.website || undefined,
      city: enrichedData?.endereco?.municipio || data.city,
      state: enrichedData?.endereco?.uf || data.state || "SC",
    });

    // 2. Settings estruturado
    const settings = {
      category: data.category,
      segment: resolvedNiche,
      niche: resolvedNiche,
      type: resolvedNiche,
      primary_niche_id: resolvedNiche,
      macro_vertical: nicheSpec.macroVertical,
      vertical_sku: planDecision.verticalSku,
      plan_tier: planDecision.provisionedTier,
      subscription_tier: planDecision.provisionedTier,
      subscription_status: planDecision.subscriptionStatus,
      active_modules: planDecision.enabledModules,
      enabled_modules: planDecision.enabledModules,
      pending_plan_upgrade: planDecision.requiresCheckout
        ? {
            target_tier: planDecision.requestedTier,
            billing_cycle: planDecision.billingCycle,
            amount_cents: planDecision.chargeAmountCents,
            requested_at: new Date().toISOString(),
          }
        : null,
      user_id: userId,
      created_by: userId,
      corporate_name: orgName,
      bio: data.bio || (enrichedData?.cnae_principal?.descricao ? `Atividade: ${enrichedData.cnae_principal.descricao}` : ""),
      tagline: data.tagline || null,
      brand_voice: data.brandVoice || null,
      brand_typography: data.brandTypography || null,
      logoUrl: data.logoUrl || null,
      bannerUrl: data.bannerUrl || null,
      cover_url: data.bannerUrl || null,
      website: data.website || null,
      instagram: data.instagram || null,
      street: data.street || null,
      number: data.number || null,
      complement: data.complement || null,
      neighborhood: data.neighborhood || null,
      zip_code: data.zip_code || null,
      latitude: data.latitude || null,
      longitude: data.longitude || null,
      reference_point: data.referencePoint?.trim() || null,
      moodboard_style: data.moodboardStyle || "minimal_apple",
      moodboard_images: Array.isArray(data.moodboardImages) ? data.moodboardImages.slice(0, 6) : [],
      moodboard_insight: data.moodboardInsight || null,
      competitors: Array.isArray(data.competitors) ? data.competitors.filter(Boolean).slice(0, 3) : [],
      onboarding_briefing: data.briefing || null,
      selected_plan_intent: planDecision.requestedTier,
      is_address_public: true,
      coverage_cities: [data.city],
      working_hours: data.workingHoursText ? { summary: data.workingHoursText } : null,
      created_via: "unified_5step_onboarding",
      operational_model: data.operationalModel || "single",
          ...(typeof data.offersHomeService === "boolean"
            ? {
                order_types: {
                  delivery: data.offersHomeService ? false : true,
                  takeout: true,
                  in_person: true,
                  dine_in: true,
                  at_home: data.offersHomeService,
                  in_loco: data.offersHomeService,
                  remote_online: true,
                },
                home_service: {
                  enabled: data.offersHomeService,
                  pricingModel: "free_radius_plus_per_km",
                  baseFeeCents: 0,
                  freeRadiusKm: 0,
                  perKmCents: 0,
                  maxRadiusKm: null,
                  minOrderFreeCents: null,
                  zones: [],
                  defaultHours: [1, 2, 3, 4, 5].map((dayOfWeek) => ({
                    dayOfWeek,
                    enabled: true,
                    startTime: "08:00",
                    endTime: "18:00",
                    breakStart: null,
                    breakEnd: null,
                  })),
                },
              }
            : {}),
      requested_modules: data.selectedModules || planDecision.enabledModules,
      payment_preferences: data.paymentConfig || null,
      channels_preferences: data.channelsConfig || null,
      biolinks: defaultBiolinks,
      cnae: enrichedData?.cnae_principal?.codigo || null,
      socios: enrichedData?.socios || [],
    };

    // 3. Criar Loja sob governança Zero-Trust de Plano (Free real ou Trial autorizado pelo Master; Pago libera só pós-pagamento)
    const storePayload = {
      organization_id: org.id,
      name: resolvedName,
      slug: orgSlug,
      email: data.email || userEmail || undefined,
      city: enrichedData?.endereco?.municipio || data.city,
      state: enrichedData?.endereco?.uf || data.state || "SC",
      address: formattedAddress,
      zip_code: data.zip_code || enrichedData?.endereco?.cep || null,
      phone: enrichedData?.telefones?.[0] || data.phone,
      cnpj: normalizedCnpj || null,
      logo_url: data.logoUrl || null,
      banner_url: data.bannerUrl || null,
      primary_niche_id: resolvedNiche,
      enabled_niches: [resolvedNiche],
      brand_origin: resolvedBrandOrigin,
      operational_model: data.operationalModel || "single",
      waesy_marketplace_enabled: resolvedMarketplaceOptIn,
      publish_to_marketplace: resolvedMarketplaceOptIn,
      vertical_sku: planDecision.verticalSku,
      plan_tier: planDecision.provisionedTier,
      subscription_tier: planDecision.provisionedTier,
      subscription_status: planDecision.subscriptionStatus,
      trial_ends_at: planDecision.trialEndsAt,
      billing_cycle: planDecision.billingCycle,
      enabled_modules: planDecision.enabledModules,
      settings,
      context_profile_id: userId,
      is_active: true,
    };

    const { data: store, error: storeError } = await db
      .from("stores")
      .insert(storePayload)
      .select("id, name, slug, logo_url, city, phone, banner_url")
      .single();

    if (storeError) {
      await db.from("organizations").delete().eq("id", org.id);
      if (storeError.code === "23505" || storeError.message?.includes("stores_cnpj_unique_idx")) {
        return {
          success: false as const,
          code: "CNPJ_ALREADY_REGISTERED" as const,
          storeId: null,
          existingStoreName: null,
          message:
            "Este CNPJ já está vinculado a uma empresa na Waesy. Verifique o número informado ou acesse a empresa existente.",
        };
      }
      throw new Error("Erro ao criar loja da empresa: " + storeError.message);
    }

    // 4. Vincular Usuário como Owner
    const { error: membershipError } = await db.from("workspace_members").upsert(
      {
        profile_id: userId,
        user_id: userId,
        store_id: store.id,
        role: "owner",
        is_active: true,
      },
      { onConflict: "profile_id,store_id" }
    );
    if (membershipError) {
      await db.from("stores").delete().eq("id", store.id);
      await db.from("organizations").delete().eq("id", org.id);
      throw new Error("A loja não foi ativada porque o vínculo seguro do proprietário falhou: " + membershipError.message);
    }

    // 4.1 Categorias & Setores Iniciais do Nicho via SSOT
    try {
      const defaultCategories =
        nicheSpec.onboardingBlueprint.defaultCategories.length > 0
          ? nicheSpec.onboardingBlueprint.defaultCategories
          : ["Destaques", "Mais Vendidos", "Novidades"];

      const catPayload = defaultCategories.map((catName, idx) => ({
        store_id: store.id,
        name: catName.slice(0, 100),
        slug: `${generateSlug(catName) || "categoria"}-${idx + 1}`,
        sort_order: idx,
        status: "active",
      }));
      await db.from("categories").insert(catPayload);

      const defaultDepartments = nicheSpec.onboardingBlueprint.defaultDepartments || [];
      if (defaultDepartments.length > 0) {
        const deptPayload = defaultDepartments.map((dept) => ({
          store_id: store.id,
          slug: dept.slug || generateSlug(dept.name) || "geral",
          name: dept.name,
          description: `Fila automática provisionada para ${nicheSpec.label}`,
          sla_minutes: 15,
          is_active: true,
        }));
        await db
          .from("chat_departments")
          .upsert(deptPayload, { onConflict: "store_id,slug", ignoreDuplicates: true });
      }
    } catch (catErr: any) {
      console.warn("[fastRegisterCompany] Blueprint inicial:", catErr?.message);
    }

    // 5. Cadastrar no Guia / Diretório Oficial (Single Source of Truth — upsert compatível com trigger trg_sync_store_to_directory)
    try {
      await db.from("directory_listings").upsert(
        {
          store_id: store.id,
          category: data.category,
          address: storePayload.address,
          city: storePayload.city,
          state: storePayload.state,
          neighborhood: data.neighborhood || null,
          latitude: typeof data.latitude === "number" ? data.latitude : null,
          longitude: typeof data.longitude === "number" ? data.longitude : null,
          business_name: resolvedName,
          cnpj: storePayload.cnpj,
          contact_phone: storePayload.phone || null,
          contact_whatsapp: (storePayload.phone || "").replace(/\D/g, "") || null,
          contact_email: storePayload.email || null,
          website_url: data.website || null,
          avatar_url: storePayload.logo_url,
          banner_url: storePayload.banner_url,
          data_quality_score: enrichedData?.dataQualityScore ?? null,
          is_crawled: false,
          status: "active",
        },
        { onConflict: "store_id" }
      );
    } catch (e: any) {
      console.warn("[fastRegisterCompany] Aviso directory_listings:", e?.message);
    }

    // 6.1 Persistir Inteligência Estratégica, Brand DNA, Brand Kit, BMC e Concorrentes
    const artifacts = buildOnboardingStrategicArtifacts({
      storeId: store.id,
      companyName: resolvedName,
      nicheId: resolvedNiche,
      nicheLabel: nicheSpec.label,
      city: storePayload.city,
      state: storePayload.state,
      bio: data.bio,
      tagline: data.tagline,
      logoUrl: data.logoUrl || null,
      bannerUrl: data.bannerUrl || null,
      brandColors: data.brandKitColors,
      brandTypography: data.brandTypography,
      brandVoice: data.brandVoice,
      moodboardStyle: data.moodboardStyle,
      moodboardImages: data.moodboardImages,
      moodboardInsight: data.moodboardInsight,
      competitors: data.competitors,
      briefing: data.briefing,
      suggestedProducts: data.suggestedProducts,
    });

    if (data.onboardingJobId) {
      try {
        const { persistOnboardingForJob } = await import("./magic-onboarding.functions");
        await persistOnboardingForJob(store.id, data.onboardingJobId, {
          preserveStoreFields: true,
          brandKitColors: data.brandKitColors,
          selectedProducts: data.suggestedProducts?.map((p) => ({
            name: p.name,
            description: p.description || p.name,
            price_cents: p.price_cents ?? 0,
            category: p.category,
          })),
          logoUrl: data.logoUrl || undefined,
          coverUrl: data.bannerUrl || undefined,
        });
      } catch (e: any) {
        console.warn("[fastRegisterCompany] Aviso ao persistir IA do onboarding:", e?.message);
      }
    } else {
      if (data.suggestedProducts && data.suggestedProducts.length > 0) {
        for (const [idx, item] of data.suggestedProducts.slice(0, 8).entries()) {
          try {
            const cleanTitle = item.name.trim().slice(0, 300);
            if (cleanTitle.length < 2) continue;
            const productSlug = `${generateSlug(cleanTitle) || "item"}-${idx + 1}-${Date.now().toString(36).slice(-4)}`;
            await db.from("products").insert({
              store_id: store.id,
              title: cleanTitle,
              slug: productSlug,
              description: item.description || cleanTitle,
              price_cents: Math.max(0, Math.round(Number(item.price_cents || 0))),
              status: "active",
              attributes: {
                source: "onboarding_manual_or_extracted",
                category_name: item.category || data.category,
              },
            });
          } catch {
            // Segue com os demais itens
          }
        }
      }
    }

    // Persistência canônica garantida (briefings, brand_dna_profiles, brand_kits, store_business_model_canvas, market_competitors)
    await Promise.allSettled([
      db.from("briefings").upsert(artifacts.briefingRow, { onConflict: "store_id" }),
      db.from("brand_dna_profiles").upsert(artifacts.brandDnaRow, { onConflict: "store_id" }),
      db.from("brand_kits").upsert(artifacts.brandKitRow, { onConflict: "store_id" }),
      db.from("store_business_model_canvas").upsert(artifacts.bmcRow, { onConflict: "store_id" }),
      ...(artifacts.competitorRows.length > 0
        ? [db.from("market_competitors").insert(artifacts.competitorRows)]
        : []),
    ]);

    // 6.1B Fluxo Real de Checkout para Planos Pagos (Zero bypass sem pagamento confirmado)
    let checkoutSummary: {
      required: boolean;
      targetTier: StorePlanTier;
      invoiceId: string | null;
      amountCents: number;
      method: "pix" | "credit_card" | null;
      pix?: { qrCode?: string; qrCodeBase64?: string };
      checkoutUrl: string | null;
      gatewayMessage?: string;
    } = {
      required: planDecision.requiresCheckout,
      targetTier: planDecision.requestedTier,
      invoiceId: null,
      amountCents: planDecision.chargeAmountCents,
      method: planDecision.requiresCheckout
        ? data.paymentMethod === "credit_card"
          ? "credit_card"
          : "pix"
        : null,
      checkoutUrl: null,
    };

    if (planDecision.requiresCheckout && planDecision.chargeAmountCents > 0) {
      try {
        const start = new Date();
        const end = new Date(start);
        end.setMonth(end.getMonth() + (planDecision.billingCycle === "annual" ? 12 : 1));
        const planDef = STORE_PLANS[planDecision.requestedTier];
        const invoiceRow = buildPlatformInvoiceInsertRow({
          storeId: store.id,
          periodStart: start.toISOString().slice(0, 10),
          periodEnd: end.toISOString().slice(0, 10),
          platformFeeCents: planDecision.chargeAmountCents,
          description: `Assinatura Plano ${planDef.name} (${planDecision.billingCycle === "annual" ? "Anual" : "Mensal"})`,
          notes: buildPlanUpgradeNotes({
            kind: "tier",
            targetTier: planDecision.requestedTier,
            billingCycle: planDecision.billingCycle,
          }),
        });
        const { data: invoice } = await db
          .from("platform_invoices")
          .insert(invoiceRow)
          .select("id")
          .single();

        if (invoice?.id) {
          await db
            .from("stores")
            .update({
              settings: {
                ...settings,
                pending_plan_upgrade: {
                  ...(settings.pending_plan_upgrade || {}),
                  invoice_id: invoice.id,
                },
              },
            })
            .eq("id", store.id);
        }

        checkoutSummary.invoiceId = invoice?.id || null;
        checkoutSummary.checkoutUrl = invoice?.id
          ? `/workspace/configuracoes/planos?invoice=${invoice.id}&target=${planDecision.requestedTier}`
          : `/workspace/configuracoes/planos?target=${planDecision.requestedTier}`;

        const payerEmail = storePayload.email || userEmail;
        if (invoice?.id && payerEmail) {
          try {
            const gateway = await createGatewayPayment({
              orderId: invoice.id,
              amountCents: planDecision.chargeAmountCents,
              method: checkoutSummary.method === "credit_card" ? "credit_card" : "pix",
              idempotencyKey: `onboarding_plan_${invoice.id}`,
              payer: {
                name: resolvedName,
                email: payerEmail,
                cpf: storePayload.cnpj || undefined,
              },
              context: "invoice",
            });
            checkoutSummary.pix = gateway.pix;
            checkoutSummary.gatewayMessage =
              gateway.status === "paid"
                ? "Pagamento confirmado pelo gateway."
                : "Cobrança gerada. O plano será liberado automaticamente após a confirmação do pagamento.";
          } catch (gwErr: any) {
            checkoutSummary.gatewayMessage =
              gwErr?.message ||
              "Fatura registrada. Conclua o pagamento em Configurações > Planos para liberar os módulos pagos.";
          }
        }
      } catch (invErr: any) {
        console.warn("[fastRegisterCompany] Aviso ao gerar fatura de upgrade:", invErr?.message);
        checkoutSummary.checkoutUrl = `/workspace/configuracoes/planos?target=${planDecision.requestedTier}`;
      }
    }

    // 6.2 Provisionar App Oficial Padronizado (/app/:slug) & Seções do Nicho
    if (data.activateBrandedApp !== false) {
      try {
        const { provisionDefaultBrandedAppForStore } = await import("./branded-app.functions");
        await provisionDefaultBrandedAppForStore({
          storeId: store.id,
          storeName: resolvedName,
          storeSlug: orgSlug,
          nicheOrCategory: resolvedNiche || data.category,
          verticalOrigin: data.brand_origin || undefined,
          logoUrl: data.logoUrl || null,
          bannerUrl: data.bannerUrl || null,
          templateId: data.appTemplateId,
          isAppEnabled: true,
          tagline: data.tagline || null,
          nicheFeatures: data.appNicheFeatures
            ? {
                ...data.appNicheFeatures,
                corporateAppUrl:
                  data.appNicheFeatures.corporateAppUrl || data.appNicheFeatures.corporateTravelUrl,
                corporateAppLabel:
                  data.appNicheFeatures.corporateAppLabel || data.appNicheFeatures.corporateTravelLabel,
              }
            : undefined,
        });
      } catch (e: any) {
        console.warn("[fastRegisterCompany] Aviso ao provisionar App Oficial:", e?.message);
      }
    }

    // 6.3 Propagar Múltiplos Endereços / Filiais (store_locations)
    try {
      const locationsToInsert = [
        {
          store_id: store.id,
          label: "Matriz",
          is_primary: true,
          zipcode: data.zip_code || enrichedData?.endereco?.cep || null,
          street: data.street || null,
          number: data.number || null,
          complement: data.complement || null,
          neighborhood: data.neighborhood || null,
          city: storePayload.city,
          state: storePayload.state,
          latitude: typeof data.latitude === "number" ? data.latitude : null,
          longitude: typeof data.longitude === "number" ? data.longitude : null,
          reference_point: data.referencePoint?.trim() || null,
          accepts_pickup: settings?.order_types?.takeout ?? true,
          accepts_delivery: settings?.order_types?.delivery ?? (settings?.order_types?.at_home ? false : true),
          is_active: true,
        },
        ...(data.additionalLocations || []).map((loc) => ({
          store_id: store.id,
          label: loc.label.trim(),
          is_primary: false,
          zipcode: loc.zipcode || null,
          street: loc.street || null,
          number: loc.number || null,
          complement: loc.complement || null,
          neighborhood: loc.neighborhood || null,
          city: loc.city.trim(),
          state: loc.state.trim().toUpperCase(),
          latitude: typeof loc.latitude === "number" ? loc.latitude : null,
          longitude: typeof loc.longitude === "number" ? loc.longitude : null,
          reference_point: loc.referencePoint?.trim() || null,
          accepts_pickup: loc.acceptsPickup ?? true,
          accepts_delivery: loc.acceptsDelivery ?? true,
          is_active: true,
        })),
      ];
      await db.from("store_locations").insert(locationsToInsert);
    } catch (locErr: any) {
      console.warn("[fastRegisterCompany] Aviso store_locations:", locErr?.message);
    }

    // 6.4 Propagar Modelo Condomínio / Salão-Parceiro & Salas (store_rooms + condo_partner_rules)
    const createdRoomIdsByIndex: string[] = [];
    if (data.operationalModel === "condo_salon_partner") {
      try {
        const rules = data.condoRules || {
          defaultSplitMode: "percentage" as const,
          defaultPartnerPct: 70,
          defaultHostPct: 30,
          perPartnerFeeCents: 0,
          autoSplitPix: true,
        };
        await db.from("condo_partner_rules").upsert(
          {
            store_id: store.id,
            operational_model: "condo_salon_partner",
            host_base_fee_cents: 0,
            per_partner_fee_cents: rules.perPartnerFeeCents ?? 0,
            default_split_mode: rules.defaultSplitMode,
            default_partner_pct: rules.defaultPartnerPct,
            default_host_pct: rules.defaultHostPct,
            auto_split_pix: rules.autoSplitPix,
          },
          { onConflict: "store_id" },
        );

        if (Array.isArray(data.rooms) && data.rooms.length > 0) {
          const { data: insertedRooms } = await db
            .from("store_rooms")
            .insert(
              data.rooms.map((r, idx) => ({
                store_id: store.id,
                name: r.name.trim(),
                code: r.code?.trim() || `S${String(idx + 1).padStart(2, "0")}`,
                capacity: r.capacity || 1,
                split_mode: r.splitMode || rules.defaultSplitMode,
                split_partner_pct: r.splitPartnerPct ?? rules.defaultPartnerPct,
                fixed_fee_cents: r.fixedFeeCents ?? 0,
                is_active: true,
              })),
            )
            .select("id");
          for (const roomRow of insertedRooms || []) {
            if (roomRow?.id) createdRoomIdsByIndex.push(roomRow.id);
          }
        }
      } catch (condoErr: any) {
        console.warn("[fastRegisterCompany] Aviso condo/salas:", condoErr?.message);
      }
    }

    // 6.5 Propagar Equipe, RH & Magic Links Criptográficos
    const generatedMagicLinks: Array<{
      fullName: string;
      email: string;
      phone?: string | null;
      role: string;
      magicLinkUrl: string;
      expiresAt: string;
    }> = [];
    if (Array.isArray(data.teamMembers) && data.teamMembers.length > 0) {
      try {
        const { _generateStaffMagicLink } = await import("./staff-magic-link.functions");
        const ownerIdentity = { id: userId, store_id: store.id, role: "owner", isPlatformAdmin: false };
        for (const member of data.teamMembers) {
          const linkedRoomId =
            typeof member.roomIndex === "number" ? createdRoomIdsByIndex[member.roomIndex] || null : null;
          const { data: insertedEmployee } = await db
            .from("employees")
            .insert({
              store_id: store.id,
              full_name: member.fullName.trim(),
              email: member.email?.trim() || null,
              phone: member.phone?.trim() || null,
              job_title: member.jobTitle?.trim() || member.role,
              employment_type: member.employmentType || "clt",
              status: "active",
              base_salary_cents: member.baseSalaryCents || 0,
              hire_date: new Date().toISOString().slice(0, 10),
              metadata: {
                onboarding_role: member.role,
                commission_pct: member.commissionPct ?? 0,
                partner_split_pct: member.partnerSplitPct ?? 70,
                room_id: linkedRoomId,
              },
            })
            .select("id")
            .maybeSingle();

          if (member.generateMagicLink !== false && member.email && member.email.includes("@")) {
            const link = await _generateStaffMagicLink(
              {
                storeId: store.id,
                employeeId: insertedEmployee?.id || null,
                roomId: linkedRoomId,
                email: member.email.trim(),
                phone: member.phone?.trim() || null,
                fullName: member.fullName.trim(),
                role: member.role,
                expiresInHours: 72,
                maxUses: 1,
              },
              { db, identity: ownerIdentity },
            );
            generatedMagicLinks.push({
              fullName: link.fullName,
              email: link.email,
              phone: member.phone || null,
              role: link.role,
              magicLinkUrl: link.magicLinkUrl,
              expiresAt: link.expiresAt,
            });
          }
        }
      } catch (teamErr: any) {
        console.warn("[fastRegisterCompany] Aviso equipe/magic links:", teamErr?.message);
      }
    }

    // 6.6 Propagar Formas de Pagamento & Pix
    if (data.paymentConfig) {
      try {
        const methodLabels: Record<string, { name: string; instructions: string }> = {
          pix: {
            name: "Pix Instantâneo",
            instructions: data.paymentConfig.pixKey
              ? `Chave Pix (${data.paymentConfig.pixKeyType || "chave"}): ${data.paymentConfig.pixKey}`
              : "Pagamento via Pix na finalização.",
          },
          credit_card: {
            name: "Cartão de Crédito",
            instructions:
              Number(data.paymentConfig.maxInstallments) > 1
                ? `Parcelamento em até ${Number(data.paymentConfig.maxInstallments)}x.`
                : "Pagamento no cartão de crédito.",
          },
          debit_card: { name: "Cartão de Débito", instructions: "Débito presencial ou link." },
          boleto: { name: "Boleto / Carnê", instructions: "Emissão com vencimento programado." },
          payment_link: { name: "Link de Pagamento", instructions: "Link seguro enviado no WhatsApp." },
          cash: { name: "Dinheiro no Local / Entrega", instructions: "Pagamento em espécie." },
          salon_partner_split: {
            name: "Split Salão-Parceiro",
            instructions: "Repasse automático configurado entre espaço anfitrião e profissional.",
          },
        };
        const rows = (data.paymentConfig.acceptedMethods || [])
          .filter((m) => Boolean(methodLabels[m]))
          .map((m) => ({
            store_id: store.id,
            name: methodLabels[m].name,
            instructions: methodLabels[m].instructions,
            surcharge_percentage: 0,
            discount_percentage: m === "pix" ? data.paymentConfig?.pixDiscountPct || 0 : 0,
            is_active: true,
          }));
        if (rows.length > 0) {
          await db.from("manual_payment_methods").insert(rows);
        }
        if (data.paymentConfig.pixKey) {
          await db
            .from("profiles")
            .update({
              pix_settings: {
                pix_key: data.paymentConfig.pixKey,
                pix_key_type: data.paymentConfig.pixKeyType || "cpf_cnpj",
                pix_receiver_name: data.paymentConfig.pixReceiverName || resolvedName,
              },
              updated_at: new Date().toISOString(),
            })
            .eq("id", userId);
        }
      } catch (payErr: any) {
        console.warn("[fastRegisterCompany] Aviso pagamento:", payErr?.message);
      }
    }

    // 7. Limpar Cache em Memória de Identidades no Servidor (Zero Desconexão de Tenant)
    try {
      await clearIdentityCache();
    } catch (cacheErr: any) {
      console.warn("[fastRegisterCompany] Aviso clearIdentityCache:", cacheErr?.message);
    }

    // 8. Definir Cookies de Tenant e Contexto Canônico
    try {
      const isProd = process.env.NODE_ENV === "production";
      const cookieOpts = {
        path: "/",
        maxAge: 60 * 60 * 24 * 365, // 1 ano
        sameSite: "lax" as const,
        secure: isProd,
      };
      setCookie("waesy_active_context", "store", cookieOpts);
      setCookie("waesy_active_tenant", store.id, cookieOpts);
      setCookie("waesy_store_id", store.id, cookieOpts);
      setCookie("waesy_active_creator", "", { path: "/", maxAge: 0, sameSite: "lax", secure: isProd });
    } catch (e: any) {
      console.warn("[fastRegisterCompany] Aviso ao setar cookie:", e?.message);
    }

    try {
      const { syncB2bOnboardingFunnelEvent } = await import("./marketing-credentials.server");
      await syncB2bOnboardingFunnelEvent({
        db,
        stage: "workspace_created",
        storeId: store.id,
        name: data.name.trim(),
        companyName: store.name,
        whatsapp: data.phone || null,
        email: data.email || userEmail || null,
        cnpj: data.cnpj || null,
        city: `${data.city.trim()} - ${(data.state || "SC").trim().toUpperCase()}`,
        niche: data.primary_niche_id || data.niche || data.category,
        planTier: String(data.selectedPlan || "free"),
        onboardingProgress: 20,
        attribution: (data.attribution as Record<string, any>) || null,
      });
    } catch (err) { console.warn("[company-mvp.functions] non-blocking operation failed:", err); }

    return {
      success: true,
      store,
      storeId: store.id,
      slug: orgSlug,
      redirectUrl: "/workspace/onboarding",
      appUrl: `/app/${orgSlug}`,
      marketplaceUrl: resolvedMarketplaceOptIn ? `/loja/${orgSlug}` : null,
      planProvisioning: planDecision,
      checkout: checkoutSummary,
      generatedMagicLinks,
    };
  });

// ---------------------------------------------------------------------------
// 2. MINI GESTÃO: LEADS, PEDIDOS E NEGOCIAÇÕES DA EMPRESA
// ---------------------------------------------------------------------------

export const listCompanyLeadsAndOrders = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        storeId: z.string().uuid().optional(),
        status: z.string().optional(),
        limit: z.number().int().min(1).max(100).optional().default(50),
      })
      .optional()
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) return { leads: [], currentStore: null };

    // Buscar loja do usuário garantindo isolamento estrito
    let targetStoreId = data?.storeId || identity.store_id;

    if (targetStoreId) {
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
    } else {
      const validMembership = identity.memberships?.find((m) => STAFF_ROLES.includes(m.role as any));
      if (validMembership) {
        targetStoreId = validMembership.store_id;
      }
    }

    if (!targetStoreId) {
      return { leads: [], currentStore: null };
    }

    const { data: store } = await supabase
      .from("stores")
      .select("id, name, slug, logo_url, phone, city, address, settings")
      .eq("id", targetStoreId)
      .maybeSingle();

    // Buscar classificados pertencentes EXCLUSIVAMENTE a esta loja (Zero Context Bleeding)
    const { data: storeClassifieds } = await supabase
      .from("classifieds")
      .select("id")
      .eq("store_id", targetStoreId);

    const classifiedIds = (storeClassifieds || []).map((c) => c.id);

    if (classifiedIds.length === 0) {
      return { leads: [], currentStore: store };
    }

    // STRICT IDENTITY WALL: Apenas deals vinculados aos anúncios da loja. NUNCA misturar com vendas civis da pessoa física (seller_id = identity.id).
    let query = supabase
      .from("deals")
      .select("*, classifieds(id, title, price_cents, images, category)")
      .in("classified_id", classifiedIds)
      .order("created_at", { ascending: false })
      .limit(data?.limit || 50);

    if (data?.status && data.status !== "todos") {
      query = query.eq("status", data.status);
    }

    const { data: deals, error } = await query;
    if (error) {
      console.warn("[company-mvp] Erro ao buscar deals:", error);
      return { leads: [], currentStore: store };
    }

    // Buscar dados dos compradores
    const buyerIds = Array.from(new Set((deals || []).map((d) => d.buyer_id).filter(Boolean)));
    let buyerProfiles: Record<string, any> = {};

    if (buyerIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, phone, avatar_url")
        .in("id", buyerIds);

      (profiles || []).forEach((p) => {
        buyerProfiles[p.id] = p;
      });
    }

    const formattedLeads = (deals || []).map((d) => ({
      ...d,
      buyer: buyerProfiles[d.buyer_id] || {
        id: d.buyer_id,
        full_name: "Cliente Interessado",
        phone: null,
        avatar_url: null,
      },
    }));

    return {
      leads: formattedLeads,
      currentStore: store,
    };
  });

export const UpdateCompanyLeadStatusSchema = z.object({
  dealId: z.string().uuid(),
  status: z.enum(["pending", "negotiating", "accepted", "rejected", "completed", "cancelled"]),
  notes: z.string().optional(),
});

export const updateCompanyLeadStatus = createServerFn({ method: "POST" })
  .validator(UpdateCompanyLeadStatusSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const { data: existingDeal } = await supabase
      .from("deals")
      .select("id, classified_id")
      .eq("id", data.dealId)
      .maybeSingle();
    if (!existingDeal) throw new Error("Negociação não encontrada.");
    const { data: classified } = await supabase
      .from("classifieds")
      .select("id, store_id")
      .eq("id", existingDeal.classified_id)
      .maybeSingle();
    if (!classified?.store_id) throw new Error("Negociação não pertence a um workspace empresarial.");
    assertStoreAccess(identity, MANAGER_ROLES, classified.store_id);

    const { data: deal, error } = await supabase
      .from("deals")
      .update({
        status: data.status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.dealId)
      .eq("classified_id", classified.id)
      .select()
      .single();

    if (error) {
      throw new Error("Erro ao atualizar status: " + error.message);
    }

    return { success: true, deal };
  });

// ---------------------------------------------------------------------------
// 3. RECIBO & COMPROVANTE TIMBRADO
// ---------------------------------------------------------------------------

export const getCompanyReceiptData = createServerFn({ method: "GET" })
  .validator(z.object({ dealId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const { data: deal, error } = await supabase
      .from("deals")
      .select("*, classifieds(*)")
      .eq("id", data.dealId)
      .single();

    if (error || !deal) {
      throw new Error("Negociação não encontrada");
    }
    const receiptStoreId = deal.classifieds?.store_id;
    if (identity.id !== deal.buyer_id) {
      if (!receiptStoreId) throw new Error("Negociação sem workspace verificável.");
      assertStoreAccess(identity, STAFF_ROLES, receiptStoreId);
    }

    // Buscar comprador
    const { data: buyer } = await supabase
      .from("profiles")
      .select("id, full_name, phone")
      .eq("id", deal.buyer_id)
      .maybeSingle();

    if (!receiptStoreId) throw new Error("Não é possível emitir recibo empresarial sem loja associada à negociação.");
    const { data: store } = await supabase
      .from("stores")
      .select("id, name, cnpj, phone, address, city, state, logo_url")
      .eq("id", receiptStoreId)
      .maybeSingle();
    if (!store) throw new Error("Workspace associado à negociação não encontrado.");
    if (!buyer) throw new Error("Perfil do comprador não encontrado; os dados não serão substituídos por valores fictícios.");

    const receiptSerial = `REC-${deal.id.slice(0, 8).toUpperCase()}-${new Date().getFullYear()}`;

    return {
      deal,
      buyer,
      store,
      serial: receiptSerial,
      issueDate: new Date().toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
  });

// ---------------------------------------------------------------------------
// 4. CATÁLOGO DIGITAL DA EMPRESA (CLASSIFICADOS COM STORE_ID)
// ---------------------------------------------------------------------------

export const listCompanyCatalogClassifieds = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        storeId: z.string().uuid().optional(),
        limit: z.number().int().optional().default(50),
      })
      .optional()
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) return { classifieds: [], stats: { active: 0, paused: 0, resolved: 0 } };

    let targetStoreId = data?.storeId || identity.store_id;

    if (targetStoreId) {
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
    } else {
      const validMembership = identity.memberships?.find((m) => STAFF_ROLES.includes(m.role as any));
      if (validMembership) {
        targetStoreId = validMembership.store_id;
      }
    }

    if (!targetStoreId) {
      return { classifieds: [], stats: { active: 0, paused: 0, resolved: 0 } };
    }

    // STRICT IDENTITY WALL: Empresa NUNCA vê itens civis de author_profile_id. Somente produtos da loja.
    const { data: classifieds, error } = await supabase
      .from("classifieds")
      .select("*")
      .eq("store_id", targetStoreId)
      .order("created_at", { ascending: false })
      .limit(data?.limit || 50);

    if (error) {
      console.warn("[company-mvp] Erro ao listar catálogo:", error);
      return { classifieds: [], stats: { active: 0, paused: 0, resolved: 0 } };
    }

    const stats = {
      active: (classifieds || []).filter((c) => c.status === "active").length,
      paused: (classifieds || []).filter((c) => c.status === "expired" || c.status === "paused").length,
      resolved: (classifieds || []).filter((c) => c.status === "resolved").length,
    };

    return {
      classifieds: classifieds || [],
      stats,
    };
  });

export const ToggleCompanyClassifiedStatusSchema = z.object({
  classifiedId: z.string().uuid(),
  newStatus: z.enum(["active", "resolved", "expired"]),
});

export const toggleCompanyClassifiedStatus = createServerFn({ method: "POST" })
  .validator(ToggleCompanyClassifiedStatusSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const { data: existingClassified } = await supabase
      .from("classifieds")
      .select("id, store_id")
      .eq("id", data.classifiedId)
      .maybeSingle();
    if (!existingClassified?.store_id) throw new Error("Anúncio empresarial não encontrado.");
    assertStoreAccess(identity, MANAGER_ROLES, existingClassified.store_id);

    const { data: classified, error } = await supabase
      .from("classifieds")
      .update({ status: data.newStatus, updated_at: new Date().toISOString() })
      .eq("id", data.classifiedId)
      .eq("store_id", existingClassified.store_id)
      .select()
      .single();

    if (error) {
      throw new Error("Erro ao atualizar status: " + error.message);
    }

    return { success: true, classified };
  });

// ---------------------------------------------------------------------------
// 4.1 REGISTRO INSTANTÂNEO DE LEAD DE CLASSIFICADOS (INTEGRAÇÃO TABELA DEALS)
// ---------------------------------------------------------------------------

export const RegisterClassifiedLeadSchema = z.object({
  classifiedId: z.string().uuid(),
  buyerName: z.string().optional(),
  buyerPhone: z.string().optional(),
  message: z.string().optional(),
  proposedPriceCents: z.number().int().min(0).optional(),
  customAnswers: z.record(z.any()).optional(),
});

export const registerClassifiedLead = createServerFn({ method: "POST" })
  .validator(RegisterClassifiedLeadSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();

    // 1. Obter o anúncio
    const { data: classified, error: cErr } = await supabase
      .from("classifieds")
      .select("id, title, city, price_cents, niche_id, images, attributes, author_profile_id, store_id")
      .eq("id", data.classifiedId)
      .maybeSingle();

    if (cErr || !classified) {
      throw new Error("Anúncio não encontrado para registrar o lead.");
    }

    // O buyer_id deve ser a identidade autenticada, nunca uma pessoa encontrada por telefone/fallback.
    const buyerIdentity = await getServerIdentity();
    if (!buyerIdentity.id) throw new Error("Entre na sua conta para registrar uma negociação.");
    if (buyerIdentity.id === classified.author_profile_id) throw new Error("O autor do anúncio não pode registrar interesse como comprador.");
    const buyerId = buyerIdentity.id;

    // 3. Inserir negócio (deal) no banco de dados
    const price = data.proposedPriceCents ?? (classified.price_cents || 0);
    const { data: deal, error: dealErr } = await supabase
      .from("deals")
      .insert({
        classified_id: classified.id,
        buyer_id: buyerId,
        seller_id: classified.author_profile_id,
        proposed_price_cents: price,
        status: "negotiating",
        deal_type: "sale",
        terms: data.message || `Lead WhatsApp/Reserva rápida: ${data.buyerName || "Visitante"} (${data.buyerPhone || "Sem telefone"})`,
      })
      .select()
      .single();

    if (dealErr) {
      console.warn("[company-mvp] Erro ao registrar lead deal:", dealErr);
      throw new Error("Erro ao gravar lead da negociação: " + dealErr.message);
    }

    // 4. Registrar histórico em deal_events
    try {
      await supabase.from("deal_events").insert({
        deal_id: deal.id,
        sender_id: buyerId,
        event_type: "proposal",
        payload: {
          buyer_name: data.buyerName,
          buyer_phone: data.buyerPhone,
          message: data.message,
          source: "whatsapp_click",
          classified_title: classified.title,
        },
      });
    } catch (e: any) {
      console.warn("[company-mvp] Aviso ao registrar deal_event:", e?.message);
    }

    // 5. Espelhar lead no CRM Kanban (leads_crm + customers_crm) quando pertence a uma loja
    let crmLeadId: string | null = null;
    if (classified.store_id) {
      try {
        const { data: buyerProfile } = await supabase
          .from("profiles")
          .select("full_name, phone")
          .eq("id", buyerId)
          .maybeSingle();
        const { extractClassifiedLeadContext } = await import("./lead-forms.functions");
        const listingCtx = extractClassifiedLeadContext(classified as any);
        const { ingestOmnichannelLead } = await import("./omnichannel-lead-ingestion");
        const ingested = await ingestOmnichannelLead(supabase, {
          storeId: classified.store_id,
          source: "classified_quick_lead",
          sourceDetail: classified.title,
          fullName: data.buyerName || buyerProfile?.full_name || "Cliente Interessado",
          phone: data.buyerPhone || buyerProfile?.phone || null,
          email: null,
          destination: listingCtx?.destination || undefined,
          travelStart: listingCtx?.travelStart || undefined,
          travelEnd: listingCtx?.travelEnd || undefined,
          nicheId: listingCtx?.nicheId,
          estimatedValueCents: price || listingCtx?.estimatedValueCents || undefined,
          message: data.message || null,
          sourceDealId: deal.id,
          sourceListingId: classified.id,
          sourceListingOrigin: "classified",
          sourceListingTitle: classified.title,
          customFields: {
            ...(data.customAnswers || {}),
            ...(listingCtx?.packageImages?.length ? { package_images: listingCtx.packageImages } : {}),
            ...(listingCtx?.packageUrl ? { package_url: listingCtx.packageUrl } : {}),
            ...(listingCtx?.originCity ? { origin_city: listingCtx.originCity } : {}),
          },
        });
        crmLeadId = ingested.leadId;
      } catch (crmSyncErr: any) {
        console.warn("[company-mvp] Aviso ao espelhar em leads_crm:", crmSyncErr?.message);
      }
    }

    // 6. Inserir notificação para o lojista/anunciante
    try {
      const destinationUrl = classified.store_id
        ? crmLeadId
          ? `/workspace/comercial?leadId=${crmLeadId}&dealId=${deal.id}`
          : `/workspace/comercial?dealId=${deal.id}`
        : `/conta/negociacoes`;

      await supabase.from("notifications").insert({
        user_id: classified.author_profile_id,
        type: "new_lead",
        title: "Novo Lead Recebido!",
        message: `${data.buyerName || "Cliente"} demonstrou interesse em "${classified.title}".`,
        link_url: destinationUrl,
        author_name: data.buyerName || "Cliente Interessado",
      });
    } catch (nErr: any) {
      console.warn("[company-mvp] Aviso ao criar notification:", nErr?.message);
    }

    return {
      success: true,
      dealId: deal.id,
      leadId: crmLeadId,
      deal,
    };
  });

// ---------------------------------------------------------------------------
// 5. LISTA DE ESPERA / BETA DO WORKSPACE PRO
// ---------------------------------------------------------------------------

export const RegisterWorkspaceProWaitlistSchema = z.object({
  modulesOfInterest: z.array(z.string()).optional().default([]),
  notes: z.string().optional(),
});

export const registerWorkspaceProWaitlist = createServerFn({ method: "POST" })
  .validator(RegisterWorkspaceProWaitlistSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Você precisa estar conectado para entrar na lista.");
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Selecione um workspace empresarial para entrar na lista.");
    assertStoreAccess(identity, STAFF_ROLES, storeId);
    const { data: st } = await supabase
      .from("stores")
      .select("id, name, phone")
      .eq("id", storeId)
      .maybeSingle();
    if (!st) throw new Error("Workspace não encontrado.");
    const companyName = st.name;
    const whatsapp = st.phone || "";

    const { data: record, error } = await supabase
      .from("workspace_pro_waitlist")
      .insert({
        store_id: storeId,
        profile_id: identity.id,
        company_name: companyName,
        whatsapp,
        modules_of_interest: data.modulesOfInterest,
        notes: data.notes || null,
        status: "pending",
      })
      .select()
      .single();

    if (error) {
      throw new Error("Erro ao registrar interesse: " + error.message);
    }

    return { success: true, record };
  });

// ---------------------------------------------------------------------------
// 7. GESTÃO DE CANDIDATURAS & VAGAS DE EMPREGO DA EMPRESA
// ---------------------------------------------------------------------------

export const ListCompanyJobApplicationsSchema = z.object({
  status: z.string().optional(),
  limit: z.number().int().min(1).max(100).optional().default(50),
});

export const listCompanyJobApplications = createServerFn({ method: "GET" })
  .validator(ListCompanyJobApplicationsSchema.optional())
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) return { applications: [], total: 0 };

    let storeId = identity.store_id;
    if (!storeId) {
      const { data: member } = await supabase
        .from("workspace_members")
        .select("store_id")
        .eq("profile_id", identity.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      storeId = member?.store_id || null;
    }

    if (!storeId) return { applications: [], total: 0 };
    assertStoreAccess(identity, STAFF_ROLES, storeId);

    // Buscar vagas/anúncios de emprego da empresa em classifieds
    const { data: storeJobs } = await supabase
      .from("classifieds")
      .select("id, title, category, status")
      .eq("store_id", storeId)
      .in("category", ["job", "vaga", "job_offer"]);

    const jobIds = (storeJobs || []).map((j) => j.id);

    if (jobIds.length === 0) {
      // Verificar se há leads do tipo candidatura em leads_crm
      const { data: crmLeads } = await supabase
        .from("leads_crm")
        .select("*")
        .eq("store_id", storeId)
        .eq("lead_source_detail", "Classificados / Vagas")
        .order("created_at", { ascending: false });

      if (crmLeads && crmLeads.length > 0) {
        const mapped = crmLeads.map((l) => ({
          id: l.id,
          classified_id: null,
          job_title: l.title?.replace("Candidatura: ", "") || "Vaga da Empresa",
          candidate_name: l.full_name,
          candidate_email: l.email,
          candidate_phone: l.phone,
          status: l.status === "new" ? "submitted" : l.status,
          cover_letter: l.notes,
          resume_url: null,
          applied_at: l.created_at,
        }));
        return { applications: mapped, total: mapped.length };
      }
      return { applications: [], total: 0 };
    }

    // Buscar candidaturas vinculadas a essas vagas
    let query = supabase
      .from("classified_applications")
      .select("*")
      .in("classified_id", jobIds)
      .order("applied_at", { ascending: false })
      .limit(data?.limit || 50);

    if (data?.status) {
      query = query.eq("status", data.status);
    }

    const { data: apps, error } = await query;

    if (error) {
      console.warn("[listCompanyJobApplications] Erro ao buscar candidaturas:", error.message);
      return { applications: [], total: 0 };
    }

    const jobsMap = new Map((storeJobs || []).map((j) => [j.id, j.title]));

    const enriched = (apps || []).map((app) => ({
      id: app.id,
      classified_id: app.classified_id,
      job_title: jobsMap.get(app.classified_id) || "Vaga de Emprego",
      candidate_name: app.name || (app as any).candidate_name || "Candidato",
      candidate_email: app.email || (app as any).candidate_email || null,
      candidate_phone: app.phone || (app as any).candidate_phone || null,
      education_level: (app as any).education_level || null,
      experience_years: (app as any).experience_years || null,
      candidate_role: (app as any).candidate_role || null,
      cover_letter: app.cover_letter || (app as any).cover_note || null,
      resume_url: app.resume_url || null,
      status: app.status || "submitted",
      feedback_notes: app.feedback_notes || null,
      applied_at: app.applied_at || (app as any).created_at || new Date().toISOString(),
    }));

    return { applications: enriched, total: enriched.length };
  });

export const UpdateCompanyJobApplicationStatusSchema = z.object({
  applicationId: z.string().uuid("ID da candidatura inválido"),
  status: z.enum(["submitted", "reviewing", "shortlisted", "rejected", "hired", "pending"]),
  feedbackNotes: z.string().optional(),
});

export const updateCompanyJobApplicationStatus = createServerFn({ method: "POST" })
  .validator(UpdateCompanyJobApplicationStatusSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Acesso não autorizado.");

    const { data: application } = await supabase
      .from("classified_applications")
      .select("id, classified_id")
      .eq("id", data.applicationId)
      .maybeSingle();
    if (!application) throw new Error("Candidatura não encontrada.");
    const { data: classified } = await supabase
      .from("classifieds")
      .select("id, store_id")
      .eq("id", application.classified_id)
      .maybeSingle();
    if (!classified?.store_id) throw new Error("Candidatura sem vaga empresarial verificável.");
    assertStoreAccess(identity, MANAGER_ROLES, classified.store_id);

    const updatePayload: any = {
      status: data.status,
      updated_at: new Date().toISOString(),
    };
    if (data.feedbackNotes !== undefined) {
      updatePayload.feedback_notes = data.feedbackNotes;
    }

    const { data: updated, error } = await supabase
      .from("classified_applications")
      .update(updatePayload)
      .eq("id", data.applicationId)
      .eq("classified_id", classified.id)
      .select()
      .maybeSingle();

    if (error) {
      throw new Error("Erro ao atualizar status do candidato: " + error.message);
    }

    return { success: true, application: updated };
  });

// ---------------------------------------------------------------------------
// 8. PERSONALIZAÇÃO DE FORMULÁRIO / PERGUNTAS PELO LOJISTA
// ---------------------------------------------------------------------------

export const CompanyCustomFormFieldSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(2, "O rótulo da pergunta é obrigatório"),
  type: z.enum(["text", "textarea", "select", "checkbox"]),
  required: z.boolean().default(false),
  options: z.array(z.string()).optional(),
});

export const UpdateCompanyCustomFormSettingsSchema = z.object({
  fields: z.array(CompanyCustomFormFieldSchema),
});

export const getCompanyCustomFormSettings = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Autenticação necessária.");

    let targetStoreId = data?.storeId || identity?.store_id;
    if (!targetStoreId && identity?.id) {
      const { data: member } = await supabase
        .from("workspace_members")
        .select("store_id")
        .eq("profile_id", identity.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      targetStoreId = member?.store_id || null;
    }

    if (!targetStoreId) return { fields: [] };
    assertStoreAccess(identity, STAFF_ROLES, targetStoreId);

    const { data: store } = await supabase
      .from("stores")
      .select("settings")
      .eq("id", targetStoreId)
      .maybeSingle();

    const fields = store?.settings?.custom_inquiry_fields || [];
    return { fields };
  });

export const updateCompanyCustomFormSettings = createServerFn({ method: "POST" })
  .validator(UpdateCompanyCustomFormSettingsSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Acesso não autorizado.");

    let storeId = identity.store_id;
    if (!storeId) {
      const { data: member } = await supabase
        .from("workspace_members")
        .select("store_id")
        .eq("profile_id", identity.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      storeId = member?.store_id || null;
    }

    if (!storeId) throw new Error("Nenhuma empresa vinculada ao perfil.");
    assertStoreAccess(identity, MANAGER_ROLES, storeId);

    const { data: store } = await supabase
      .from("stores")
      .select("settings")
      .eq("id", storeId)
      .single();

    const currentSettings = store?.settings || {};
    const updatedSettings = {
      ...currentSettings,
      custom_inquiry_fields: data.fields,
    };

    const { error } = await supabase
      .from("stores")
      .update({ settings: updatedSettings })
      .eq("id", storeId);

    if (error) {
      throw new Error("Erro ao salvar formulário personalizado: " + error.message);
    }

    return { success: true, fields: data.fields };
  });
