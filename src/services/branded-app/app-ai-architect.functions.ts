/**
 * app-ai-architect.functions.ts — Arquiteto IA Real Zero-Trust do App Próprio.
 * Gera estrutura de seções nativas, copy sob medida, paleta e chrome (header/bottom bar)
 * a partir do contexto real da empresa, Brand Kit e objetivo do gestor.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import {
  MANAGER_ROLES,
  assertStoreAccess,
  getServerIdentity,
} from "@/lib/server-access";
import { executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import {
  BRANDED_APP_SECTION_TYPE_LIST,
  resolveNativeSectionType,
} from "@/lib/branded-app-sections-registry";
import {
  resolveBaseTemplateIdForTemplate,
  resolveRecommendedTemplateForNiche,
} from "@/lib/branded-app-templates-library";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { DESIGN_PACKS, DESIGN_PACK_ID_LIST, type DesignPackId } from "@/features/branded-app/theme/design-packs";
import type { AppSurfaceStyle } from "@/features/branded-app/model/app-document.schema";
import type {
  AppBottomNavStyle,
  AppHeaderStyle,
  BrandedAppSectionType,
  BrandedAppTemplateId,
} from "@/types/branded-app";

const GenerateBlueprintInputSchema = z.object({
  storeId: z.string().uuid().optional(),
  prompt: z.string().trim().min(3).max(800),
  tone: z.enum(["minimal", "luxury", "vibrant", "corporate"]).default("minimal"),
});

export interface AiAppBlueprintSection {
  section_type: BrandedAppSectionType;
  title: string;
  subtitle?: string;
  badge?: string;
  ctaLabel?: string;
  cards?: Array<{
    id: string;
    title: string;
    subtitle?: string;
    tag?: string;
    priceLabel?: string;
  }>;
}

export interface GeneratedBrandedAppBlueprintDTO {
  generationMode: "ai" | "deterministic_niche";
  providerErrorReason?: string;
  summary: string;
  baseTemplateId: BrandedAppTemplateId;
  designPackId?: DesignPackId;
  headerStyle: AppHeaderStyle;
  bottomNavStyle: AppBottomNavStyle;
  theme: {
    primaryColor: string;
    backgroundColor: string;
    textColor: string;
    headingFont: string;
    bodyFont: string;
    borderRadius: string;
    surfaceStyle: AppSurfaceStyle;
  };
  sections: AiAppBlueprintSection[];
}

const VALID_HEADER_STYLES: AppHeaderStyle[] = [
  "discovery_greeting",
  "cover_profile",
  "immersive_bleed",
  "editorial_typo",
  "compact",
  "minimal_detail",
  "immersive",
  "superapp",
  "editorial",
  "classic",
];
const VALID_NAV_STYLES: AppBottomNavStyle[] = [
  "floating_pill",
  "solid",
  "minimal",
  "chatgpt_dock",
  "instagram_bar",
  "center_fab",
  "glass_morphism",
  "pill_indicator",
  "split_island",
  "underline_modern",
  "vertical_notch",
  "compact_icons",
];
const VALID_SURFACES: readonly AppSurfaceStyle[] = [
  "clean",
  "flat",
  "elevated",
  "editorial",
  "outlined",
  "dark_luxury",
];

function sanitizeHex(raw: unknown, fallback: string): string {
  const clean = String(raw || "").trim();
  return /^#[0-9a-f]{6}$/i.test(clean) ? clean : fallback;
}

function tryParseJsonObject(raw: string): Record<string, any> | null {
  const clean = String(raw || "").trim();
  if (!clean) return null;
  const fenced = clean.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : clean;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function buildDeterministicBlueprint(params: {
  storeName: string;
  niche: string;
  prompt: string;
  tone: "minimal" | "luxury" | "vibrant" | "corporate";
  brandPrimary?: string | null;
  brandBg?: string | null;
}): GeneratedBrandedAppBlueprintDTO {
  const recommended = resolveRecommendedTemplateForNiche(`${params.niche} ${params.prompt}`);
  const baseTemplateId = resolveBaseTemplateIdForTemplate(recommended);
  const isLuxury = params.tone === "luxury";
  const isVibrant = params.tone === "vibrant";
  const isCorporate = params.tone === "corporate";

  const primaryColor =
    params.brandPrimary ||
    (isLuxury
      ? TOKEN_HEX.amber500
      : isVibrant
        ? TOKEN_HEX.red600
        : isCorporate
          ? TOKEN_HEX.blue700
          : recommended.theme?.primaryColor || TOKEN_HEX.neutral900);

  const backgroundColor = isLuxury
    ? TOKEN_HEX.neutral950
    : params.brandBg || recommended.theme?.backgroundColor || TOKEN_HEX.white;

  const textColor = isLuxury ? TOKEN_HEX.neutral50 : TOKEN_HEX.neutral950;

  const hay = `${params.niche} ${params.prompt}`.toLowerCase();
  const matchedPack =
    (isLuxury
      ? DESIGN_PACKS.find((p) => p.id === "dark_luxury")
      : isVibrant
        ? DESIGN_PACKS.find((p) => p.id === "quick_commerce")
        : isCorporate
          ? DESIGN_PACKS.find((p) => p.id === "corporate_saas")
          : /academ|fitness|treino|pilates|crossfit|yoga/.test(hay)
            ? DESIGN_PACKS.find((p) => p.id === "organic_wellness")
            : DESIGN_PACKS.find((p) => p.id === "minimal_editorial")) || DESIGN_PACKS[0];

  const nicheExtendedSections: AiAppBlueprintSection[] = [];
  if (/academ|fitness|treino|pilates|crossfit|yoga|aluno/.test(hay)) {
    nicheExtendedSections.push(
      { section_type: "programs_challenges_grid", title: "Programas e Treinos" },
      { section_type: "schedule_capacity_list", title: "Agenda de Aulas" },
      { section_type: "membership_pricing_cards", title: "Planos e Assinaturas" },
      { section_type: "on_demand_video_library", title: "Aulas Sob Demanda" },
    );
  } else if (/food|restaur|delivery|mercado|supermerc|hortifruti/.test(hay)) {
    nicheExtendedSections.push(
      { section_type: "quick_shopping_list", title: "Lista Rápida" },
      { section_type: "offer_ribbon_countdown", title: "Ofertas Relâmpago" },
      { section_type: "coupon_hero_copy", title: "Cupom do Dia" },
    );
  } else if (/turis|viag|hotel|ota|excurs/.test(hay)) {
    nicheExtendedSections.push(
      { section_type: "map_split_results", title: "Mapa de Destinos" },
      { section_type: "offer_ribbon_countdown", title: "Ofertas de Temporada" },
      { section_type: "qr_pin_pass_card", title: "Carteirinha do Viajante" },
    );
  } else if (/classif|imove|veic|auto|achad/.test(hay)) {
    nicheExtendedSections.push(
      { section_type: "tinted_channel_rail", title: "Seleção em Destaque" },
      { section_type: "price_benchmark_meter", title: "Referência de Preço" },
    );
  } else if (/creator|biolink|influenc|comunidad/.test(hay)) {
    nicheExtendedSections.push(
      { section_type: "two_line_color_buttons", title: "Atalhos Oficiais" },
      { section_type: "invite_code_qr_row", title: "Convite e QR Code" },
      { section_type: "ai_prompt_bar_footer", title: "Assistente do App" },
    );
  }

  return {
    generationMode: "deterministic_niche",
    summary: `Arquitetura ${recommended.title} personalizada para ${params.storeName} no estilo ${matchedPack.label}.`,
    baseTemplateId,
    designPackId: matchedPack.id,
    headerStyle: isLuxury
      ? "editorial_typo"
      : isVibrant
        ? "discovery_greeting"
        : isCorporate
          ? "compact"
          : recommended.headerStyle || "discovery_greeting",
    bottomNavStyle: isLuxury
      ? "minimal"
      : isVibrant
        ? "center_fab"
        : isCorporate
          ? "solid"
          : recommended.bottomNavStyle || "floating_pill",
    theme: {
      primaryColor,
      backgroundColor,
      textColor,
      headingFont: isLuxury
        ? "Playfair Display, serif"
        : recommended.theme?.headingFont || matchedPack.headingFont,
      bodyFont: recommended.theme?.bodyFont || matchedPack.bodyFont,
      borderRadius: isLuxury ? "0.5rem" : matchedPack.borderRadius,
      surfaceStyle: isLuxury ? "dark_luxury" : matchedPack.surfaceStyle,
    },
    sections: [
      ...recommended.sections.map((bp, idx) => ({
        section_type: bp.section_type,
        title: idx === 0 ? `${params.storeName} — ${bp.title || "Destaque"}` : bp.title || "Seção",
        subtitle: typeof bp.config?.subtitle === "string" ? bp.config.subtitle : undefined,
        badge: typeof bp.config?.badge === "string" ? bp.config.badge : undefined,
        ctaLabel: typeof bp.config?.ctaLabel === "string" ? bp.config.ctaLabel : undefined,
        cards: Array.isArray(bp.config?.cards)
          ? bp.config.cards.slice(0, 6).map((c) => ({
              id: c.id,
              title: c.title,
              subtitle: c.subtitle ?? undefined,
              tag: c.tag ?? undefined,
              priceLabel: c.priceLabel ?? undefined,
            }))
          : undefined,
      })),
      ...nicheExtendedSections.filter(
        (ext) => !recommended.sections.some((bp) => bp.section_type === ext.section_type),
      ),
    ].slice(0, 9),
  };
}

export const generateBrandedAppBlueprintWithAiFn = createServerFn({ method: "POST" })
  .validator(GenerateBlueprintInputSchema)
  .handler(async ({ data }): Promise<GeneratedBrandedAppBlueprintDTO> => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) {
      throw new Error("Loja não identificada para gerar arquitetura do App.");
    }
    assertStoreAccess(identity, MANAGER_ROLES, storeId);

    const db = getServerClient();
    const [
      { data: storeRow },
      { data: brandKitRow },
      { count: productsCount },
      { count: servicesCount },
      { count: tourismCount },
      { count: eventsCount },
    ] = await Promise.all([
      db
        .from("stores")
        .select("id, name, slug, description, primary_niche_id, city, state, settings")
        .eq("id", storeId)
        .maybeSingle(),
      db
        .from("brand_kits")
        .select("colors, fonts")
        .eq("store_id", storeId)
        .maybeSingle(),
      db.from("products").select("id", { count: "exact", head: true }).eq("store_id", storeId),
      db.from("booking_services").select("id", { count: "exact", head: true }).eq("store_id", storeId),
      db.from("tourism_experiences").select("id", { count: "exact", head: true }).eq("store_id", storeId),
      db.from("events").select("id", { count: "exact", head: true }).eq("store_id", storeId),
    ]);

    const storeName = String(storeRow?.name || "Empresa");
    const storeSettings = (storeRow?.settings && typeof storeRow.settings === "object" ? storeRow.settings : {}) as Record<string, any>;
    const niche = String(
      storeRow?.primary_niche_id ||
        storeSettings.primary_niche_id ||
        storeSettings.niche ||
        storeSettings.segment ||
        storeSettings.category ||
        "commerce",
    );
    const bkColors = (brandKitRow?.colors || {}) as Record<string, any>;
    const brandPrimary =
      typeof bkColors.primary === "string" && /^#[0-9a-f]{6}$/i.test(bkColors.primary)
        ? bkColors.primary
        : null;
    const brandBg =
      typeof bkColors.background === "string" && /^#[0-9a-f]{6}$/i.test(bkColors.background)
        ? bkColors.background
        : null;

    const fallback = buildDeterministicBlueprint({
      storeName,
      niche,
      prompt: data.prompt,
      tone: data.tone,
      brandPrimary,
      brandBg,
    });

    const allowedSectionTypes = BRANDED_APP_SECTION_TYPE_LIST.join(", ");
    const systemPrompt = [
      "Você é um Arquiteto Sênior de Aplicativos Mobile (foco em clareza, hierarquia visual e conversão mobile).",
      "Retorne APENAS um JSON válido sem markdown extra.",
      "Schema obrigatório:",
      `{"summary":"string curta","designPackId":"${DESIGN_PACK_ID_LIST.join("|")}","headerStyle":"${VALID_HEADER_STYLES.slice(0, 6).join("|")}","bottomNavStyle":"${VALID_NAV_STYLES.join("|")}","theme":{"primaryColor":"#RRGGBB","backgroundColor":"#RRGGBB","textColor":"#RRGGBB","headingFont":"Plus Jakarta Sans, sans-serif","bodyFont":"Inter, sans-serif","borderRadius":"0.75rem","surfaceStyle":"clean|flat|elevated|editorial|outlined|dark_luxury"},"sections":[{"section_type":"um dos tipos permitidos","title":"string curta <= 6 palavras","subtitle":"string objetiva","badge":"string curta opcional","ctaLabel":"CTA curto","cards":[{"id":"c1","title":"string","subtitle":"string","tag":"string"}]}]}`,
      `Tipos de seção permitidos: ${allowedSectionTypes}`,
      "Dica de composição avançada por nicho: combine navegação rápida, prova social, catálogos reais e módulos verticais ricos — Academia/Fitness (programs_challenges_grid, schedule_capacity_list, calendar_dots_view, membership_pricing_cards, on_demand_video_library); Delivery/Mercado (quick_shopping_list, offer_ribbon_countdown, coupon_hero_copy, installment_radio_list); Turismo (map_split_results, qr_pin_pass_card, offer_ribbon_countdown); Classificados (tinted_channel_rail, price_benchmark_meter); Creator/BioLink (two_line_color_buttons, invite_code_qr_row, web_to_app_sms_qr, ai_prompt_bar_footer); CMS Dinâmico (cms_collection_view); Editorial (editorial_slider, mixed_media_spotlight, media_gallery_carousel, video_story_reel).",
      "Regras estritas: gere entre 5 e 8 seções distintas e complementares; nunca use emojis; nunca use termos técnicos internos como 'App Oficial', 'Workspace', 'PWA' ou 'Standalone'; nunca invente preços falsos nem URLs de imagem; escreva copy comercial real e humana em PT-BR para a empresa informada.",
    ].join("\n");

    const userPrompt = JSON.stringify({
      empresa: storeName,
      nicho: niche,
      cidade: storeRow?.city || null,
      descricao: storeRow?.description || null,
      inventarioReal: {
        produtos: productsCount || 0,
        servicos: servicesCount || 0,
        turismo: tourismCount || 0,
        eventos: eventsCount || 0,
      },
      brandKit: { primaryColor: brandPrimary, backgroundColor: brandBg },
      tomDesejado: data.tone,
      pedidoDoGestor: data.prompt,
    });

    try {
      const aiRes = await executeUnifiedAiCall({
        storeId,
        ownerId: identity.id,
        taskType: "fast_json",
        jsonMode: true,
        systemPrompt,
        userPrompt,
        maxTokens: 1600,
      });

      const parsed = tryParseJsonObject(aiRes?.content || "");
      if (!parsed || !Array.isArray(parsed.sections) || parsed.sections.length === 0) {
        return fallback;
      }

      const rawHeader = String(parsed.headerStyle || "").trim() as AppHeaderStyle;
      const rawNav = String(parsed.bottomNavStyle || "").trim() as AppBottomNavStyle;
      const rawSurface = String(parsed.theme?.surfaceStyle || "").trim();

      const allowedSet = new Set<string>(BRANDED_APP_SECTION_TYPE_LIST);
      const sections: AiAppBlueprintSection[] = parsed.sections
        .slice(0, 9)
        .map((item: any, idx: number): AiAppBlueprintSection | null => {
          const rawType = String(item?.section_type || "").trim();
          // V07 (O27): Rejeitar tipos desconhecidos em vez de converter silenciosamente.
          if (!allowedSet.has(rawType)) {
            return null;
          }
          const secType = resolveNativeSectionType(rawType);
          // V07 (O27): Proibido IA inventar priceLabel comercial sem entityRef/quoteRef real.
          const rawCards = Array.isArray(item?.cards)
            ? item.cards
                .slice(0, 6)
                .map((c: any, cIdx: number) => ({
                  id: `ai-c-${idx}-${cIdx}`,
                  title: String(c?.title || "").trim().slice(0, 80),
                  subtitle: c?.subtitle ? String(c.subtitle).trim().slice(0, 180) : undefined,
                  tag: c?.tag ? String(c.tag).trim().slice(0, 32) : undefined,
                }))
                .filter((c: any) => c.title.length > 0)
            : undefined;

          return {
            section_type: secType,
            title: String(item?.title || "Seção").trim().slice(0, 72),
            subtitle: item?.subtitle ? String(item.subtitle).trim().slice(0, 220) : undefined,
            badge: item?.badge ? String(item.badge).trim().slice(0, 32) : undefined,
            ctaLabel: item?.ctaLabel ? String(item.ctaLabel).trim().slice(0, 32) : undefined,
            cards: rawCards && rawCards.length > 0 ? rawCards : undefined,
          };
        })
        .filter((s: AiAppBlueprintSection | null): s is AiAppBlueprintSection =>
          Boolean(s && s.title.length > 0),
        );

      if (sections.length === 0) {
        return fallback;
      }

      const rawPackId = String(parsed.designPackId || "").trim() as DesignPackId;
      const validPackId = (DESIGN_PACK_ID_LIST as readonly string[]).includes(rawPackId)
        ? rawPackId
        : fallback.designPackId;

      return {
        generationMode: "ai",
        summary: String(parsed.summary || fallback.summary).trim().slice(0, 240),
        baseTemplateId: fallback.baseTemplateId,
        designPackId: validPackId,
        headerStyle: VALID_HEADER_STYLES.includes(rawHeader) ? rawHeader : fallback.headerStyle,
        bottomNavStyle: VALID_NAV_STYLES.includes(rawNav) ? rawNav : fallback.bottomNavStyle,
        theme: {
          primaryColor: sanitizeHex(parsed.theme?.primaryColor, fallback.theme.primaryColor),
          backgroundColor: sanitizeHex(parsed.theme?.backgroundColor, fallback.theme.backgroundColor),
          textColor: sanitizeHex(parsed.theme?.textColor, fallback.theme.textColor),
          headingFont: String(parsed.theme?.headingFont || fallback.theme.headingFont).trim(),
          bodyFont: String(parsed.theme?.bodyFont || fallback.theme.bodyFont).trim(),
          borderRadius: String(parsed.theme?.borderRadius || fallback.theme.borderRadius).trim(),
          surfaceStyle: (VALID_SURFACES as readonly string[]).includes(rawSurface)
            ? (rawSurface as AppSurfaceStyle)
            : fallback.theme.surfaceStyle,
        },
        sections,
      };
    } catch (providerErr: any) {
      const providerReason =
        providerErr instanceof Error && providerErr.message
          ? providerErr.message.slice(0, 160)
          : "Indisponibilidade temporária do provedor de IA";
      return {
        ...fallback,
        providerErrorReason: providerReason,
        summary: `${fallback.summary} (Fallback determinístico: ${providerReason})`.slice(0, 240),
      };
    }
  });
