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
  summary: string;
  baseTemplateId: BrandedAppTemplateId;
  headerStyle: AppHeaderStyle;
  bottomNavStyle: AppBottomNavStyle;
  theme: {
    primaryColor: string;
    backgroundColor: string;
    textColor: string;
    headingFont: string;
    bodyFont: string;
    borderRadius: string;
    surfaceStyle: "clean" | "flat" | "elevated";
  };
  sections: AiAppBlueprintSection[];
}

const VALID_HEADER_STYLES: AppHeaderStyle[] = ["immersive", "superapp", "editorial", "classic"];
const VALID_NAV_STYLES: AppBottomNavStyle[] = ["floating_pill", "solid", "minimal"];
const VALID_SURFACES = ["clean", "flat", "elevated"] as const;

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

  return {
    generationMode: "deterministic_niche",
    summary: `Arquitetura ${recommended.title} personalizada para ${params.storeName} no estilo ${params.tone}.`,
    baseTemplateId,
    headerStyle: isLuxury
      ? "editorial"
      : isVibrant
        ? "superapp"
        : recommended.headerStyle || "immersive",
    bottomNavStyle: isLuxury ? "minimal" : recommended.bottomNavStyle || "floating_pill",
    theme: {
      primaryColor,
      backgroundColor,
      textColor,
      headingFont: isLuxury
        ? "Playfair Display, serif"
        : recommended.theme?.headingFont || "Plus Jakarta Sans, sans-serif",
      bodyFont: recommended.theme?.bodyFont || "Inter, sans-serif",
      borderRadius: isLuxury ? "0.5rem" : "1rem",
      surfaceStyle: isLuxury ? "elevated" : "clean",
    },
    sections: recommended.sections.map((bp, idx) => ({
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
        .select("id, name, slug, description, category, primary_niche_id, city, state")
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
    const niche = String(storeRow?.primary_niche_id || storeRow?.category || "commerce");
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
      "Você é um Arquiteto Sênior de Aplicativos Mobile (padrão Apple HIG, Airbnb, iFood, Stripe).",
      "Retorne APENAS um JSON válido sem markdown extra.",
      "Schema obrigatório:",
      `{"summary":"string curta","headerStyle":"immersive|superapp|editorial|classic","bottomNavStyle":"floating_pill|solid|minimal","theme":{"primaryColor":"#RRGGBB","backgroundColor":"#RRGGBB","textColor":"#RRGGBB","headingFont":"Plus Jakarta Sans, sans-serif","bodyFont":"Inter, sans-serif","borderRadius":"0.75rem","surfaceStyle":"clean|flat|elevated"},"sections":[{"section_type":"um dos tipos permitidos","title":"string curta <= 6 palavras","subtitle":"string objetiva","badge":"string curta opcional","ctaLabel":"CTA curto","cards":[{"id":"c1","title":"string","subtitle":"string","tag":"string","priceLabel":"opcional"}]}]}`,
      `Tipos de seção permitidos: ${allowedSectionTypes}`,
      "Regras estritas: gere entre 5 e 8 seções distintas e complementares; nunca use emojis; nunca invente preços falsos nem URLs de imagem; escreva copy comercial real em PT-BR para a empresa informada.",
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

      const sections: AiAppBlueprintSection[] = parsed.sections
        .slice(0, 9)
        .map((item: any, idx: number) => {
          const secType = resolveNativeSectionType(String(item?.section_type || ""));
          const rawCards = Array.isArray(item?.cards)
            ? item.cards.slice(0, 6).map((c: any, cIdx: number) => ({
                id: `ai-c-${idx}-${cIdx}`,
                title: String(c?.title || "").trim().slice(0, 80),
                subtitle: c?.subtitle ? String(c.subtitle).trim().slice(0, 180) : undefined,
                tag: c?.tag ? String(c.tag).trim().slice(0, 32) : undefined,
                priceLabel: c?.priceLabel ? String(c.priceLabel).trim().slice(0, 32) : undefined,
              })).filter((c: any) => c.title.length > 0)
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
        .filter((s: AiAppBlueprintSection) => s.title.length > 0);

      if (sections.length === 0) {
        return fallback;
      }

      return {
        generationMode: "ai",
        summary: String(parsed.summary || fallback.summary).trim().slice(0, 240),
        baseTemplateId: fallback.baseTemplateId,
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
            ? (rawSurface as "clean" | "flat" | "elevated")
            : fallback.theme.surfaceStyle,
        },
        sections,
      };
    } catch {
      return fallback;
    }
  });
