/**
 * branded-app.functions.ts — Motor Unificado do App Padronizado da Empresa (/app/:slug),
 * Catálogo Digital por Nicho, Seções Configuráveis, Scroll Infinito e Portal do Cliente Escopado.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient, getAnonServerClient } from "@/lib/supabase";
import { logSystemError } from "@/lib/logger";
import { getSSRClient, getServerIdentity, assertStoreAccess, MANAGER_ROLES } from "@/lib/server-access";
import { TOKEN_HEX } from "@/lib/design-tokens";
import {
  buildBrandedAppBaseUrl,
  buildBrandedClientPortalUrl,
  hasControlChar,
  isSafeHttpUrl,
  normalizeClientAccessCode,
  sanitizeBrandedAppHref,
} from "@/lib/branded-app-links";
import { resolveBrandedAppNicheTaxonomy } from "@/lib/branded-app-niche-taxonomy";
import {
  buildDefaultSectionsForTemplate,
  buildDefaultSectionsForVerticalPreset,
  buildDefaultTabsForTemplate,
  buildDefaultTabsForVerticalPreset,
  type BrandedAppPresetKey,
} from "@/lib/branded-app-defaults";
import {
  getOnboardingPresetPalette,
  resolveVerticalPresetForOnboarding,
} from "@/lib/onboarding/niche-onboarding-defaults";
export {
  buildDefaultSectionsForTemplate,
  buildDefaultSectionsForVerticalPreset,
  buildDefaultTabsForTemplate,
  buildDefaultTabsForVerticalPreset,
};
import {
  BRANDED_APP_LAYOUT_MODE_LIST,
  BRANDED_APP_SECTION_TYPE_LIST,
  BRANDED_APP_SOURCE_TYPE_LIST,
  isBrandedAppSectionVisibleNow,
  resolveNativeSectionType,
} from "@/lib/branded-app-sections-registry";
import {
  BRANDED_APP_NATIVE_TEMPLATES,
  convertMarketplaceSurfaceToVitrineTemplate,
  materializeTemplateSectionsForApp,
} from "@/lib/branded-app-templates-library";
import {
  escapePostgrestLikePattern,
  sanitizePublicStoreSettings,
} from "@/services/branded-app/branded-app-queries.server";
import { isSyntheticPlaceholderEmail } from "@/lib/contact-sanitize";
import { buildBrazilPhoneVariants, sanitizePhoneDigits } from "@/lib/phone-match";
import type {
  AppEntryAnimation,
  AppNavTabConfig,
  BrandedAppBrandKitSummaryDTO,
  BrandedAppCollectionDTO,
  BrandedAppConfigDTO,
  BrandedAppNicheFeatures,
  BrandedAppReusableVitrineTemplateDTO,
  BrandedAppRuntimeBundleDTO,
  BrandedAppSectionDTO,
  BrandedAppTemplateId,
  ClientStorePortalSummaryDTO,
  CustomerAppMagicAccessDTO,
} from "@/types/branded-app";

const STAFF_PORTAL_ROLES = [
  "platform_admin",
  "owner",
  "admin",
  "manager",
  "seller",
  "support",
  "attendant",
  "agent",
];

function createCryptoMagicToken(): string {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error("Web Crypto API indisponível para gerar magic token seguro.");
  }
  const bytes = new Uint8Array(20);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `wca_${hex}`;
}

const SAFE_EMAIL_REGEX = /^[^\s,()*\\"'`;<>@]+@[^\s,()*\\"'`;<>@]+\.[^\s,()*\\"'`;<>@]{2,}$/;

function sanitizeRealCustomerEmail(raw?: string | null): string | null {
  const clean = String(raw || "").trim().toLowerCase();
  if (!clean || clean.length > 254 || !SAFE_EMAIL_REGEX.test(clean) || isSyntheticPlaceholderEmail(clean)) {
    return null;
  }
  return clean;
}

function safePostgrestScalar(raw?: string | null): string | null {
  const clean = String(raw || "").trim();
  if (!clean || /[,()*\\\s]/.test(clean) || hasControlChar(clean)) {
    return null;
  }
  return clean;
}

function sanitizeRealPhoneDigits(raw?: string | null): string | null {
  const digits = sanitizePhoneDigits(raw);
  if (!digits || digits.length < 8 || digits.length > 14) {
    return null;
  }
  return digits;
}

function deriveBaseClientCode(params: {
  clientCode?: string | null;
  customerId?: string | null;
  crmCustomerId?: string | null;
  phoneDigits?: string | null;
  leadId?: string | null;
  threadId?: string | null;
}): string {
  const explicit = normalizeClientAccessCode(params.clientCode);
  if (explicit && explicit !== "CLI-SYNC") return explicit;
  const seed =
    params.customerId ||
    params.crmCustomerId ||
    params.phoneDigits ||
    params.leadId ||
    params.threadId ||
    "0000";
  const suffix =
    String(seed)
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase()
      .slice(-4) || "0000";
  return `CLI-${suffix}`;
}

export async function resolveScopedClientPortalToken(
  db: any,
  storeId: string,
  accessToken?: string | null,
): Promise<any | null> {
  const cleanToken = String(accessToken || "").trim();
  if (!cleanToken || cleanToken.length < 8) return null;

  const { data: row, error } = await db
    .from("store_app_client_tokens")
    .select(
      "id, store_id, customer_id, crm_customer_id, lead_id, thread_id, customer_name, customer_phone, customer_phone_digits, customer_document, customer_email, client_code, magic_token, is_active, expires_at, revoked_at, last_accessed_at, access_count",
    )
    .eq("magic_token", cleanToken)
    .eq("store_id", storeId)
    .eq("is_active", true)
    .is("revoked_at", null)
    .maybeSingle();

  if (error || !row) return null;
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
    return null;
  }
  return row;
}

function parseSafeJson<T>(val: unknown, fallback: T): T {
  if (!val) return fallback;
  if (typeof val === "object") return val as T;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return (parsed || fallback) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function buildBrandKitSummary(
  dnaRow: any,
  legacyKitRow: any,
): BrandedAppBrandKitSummaryDTO | null {
  if (!dnaRow && !legacyKitRow) return null;
  const dnaColors = parseSafeJson<Record<string, any>>(dnaRow?.color_palette, {});
  const kitColors = parseSafeJson<Record<string, any>>(legacyKitRow?.colors, {});
  const dnaLogos = parseSafeJson<Record<string, any>>(dnaRow?.logos, {});
  const kitLogos = parseSafeJson<Record<string, any>>(legacyKitRow?.logos, {});
  const dnaFonts = parseSafeJson<Record<string, any>>(dnaRow?.typography, {});
  const kitFonts = parseSafeJson<Record<string, any>>(legacyKitRow?.fonts, {});

  return {
    archetype: dnaRow?.archetype || legacyKitRow?.archetype || null,
    toneOfVoice: dnaRow?.tone_of_voice || legacyKitRow?.voice?.tone || null,
    primaryColor: dnaColors?.primary || kitColors?.primary || null,
    secondaryColor: dnaColors?.secondary || kitColors?.secondary || null,
    accentColor: dnaColors?.accent || kitColors?.accent || null,
    backgroundColor: dnaColors?.background || kitColors?.background || null,
    textColor: dnaColors?.text || kitColors?.text || null,
    palette: Array.isArray(dnaColors?.palette)
      ? dnaColors.palette
      : Array.isArray(kitColors?.palette)
        ? kitColors.palette
        : [],
    headingFont: dnaFonts?.heading || kitFonts?.heading || null,
    bodyFont: dnaFonts?.body || kitFonts?.body || null,
    mainLogoUrl: dnaLogos?.main_url || kitLogos?.main_url || null,
    iconUrl: dnaLogos?.icon_url || kitLogos?.icon_url || null,
    coverUrl: dnaLogos?.cover_url || kitLogos?.cover_url || null,
    contentPillars: Array.isArray(dnaRow?.content_pillars) ? dnaRow.content_pillars : [],
  };
}

export function resolveBrandedAppTemplateForNiche(nicheOrCategory?: string | null): BrandedAppTemplateId {
  const tax = resolveBrandedAppNicheTaxonomy("standard_catalog", nicheOrCategory);
  if (tax.templateId !== "standard_catalog") {
    return tax.templateId;
  }
  const norm = String(nicheOrCategory || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (
    norm.includes("turis") ||
    norm.includes("travel") ||
    norm.includes("viag") ||
    norm.includes("hosped") ||
    norm.includes("hotel") ||
    norm.includes("pousada")
  ) {
    return "tourism_cvc";
  }
  if (
    norm.includes("gastro") ||
    norm.includes("food") ||
    norm.includes("restaur") ||
    norm.includes("alimenta") ||
    norm.includes("delivery") ||
    norm.includes("lanch") ||
    norm.includes("pizz") ||
    norm.includes("mercad") ||
    norm.includes("supermarket") ||
    norm.includes("bebida") ||
    norm.includes("acoug")
  ) {
    return "delivery_ifood";
  }
  if (norm.includes("event") || norm.includes("show") || norm.includes("passhub") || norm.includes("ingresso")) {
    return "events_sympla";
  }
  if (
    norm.includes("servic") ||
    norm.includes("saude") ||
    norm.includes("belez") ||
    norm.includes("salao") ||
    norm.includes("beauty") ||
    norm.includes("barbear") ||
    norm.includes("clinic") ||
    norm.includes("health") ||
    norm.includes("agend") ||
    norm.includes("wowbook")
  ) {
    return "services_agenda";
  }
  if (norm.includes("revista") || norm.includes("magazine")) {
    return "digital_magazine";
  }
  if (
    norm.includes("jornal") ||
    norm.includes("notic") ||
    norm.includes("news") ||
    norm.includes("imprensa") ||
    norm.includes("editorial") ||
    norm.includes("portal")
  ) {
    return "news_portal";
  }
  if (norm.includes("retail") || norm.includes("comerc") || norm.includes("moda") || norm.includes("ecomm")) {
    return "ecommerce_retail";
  }
  return "standard_catalog";
}

export async function provisionDefaultBrandedAppForStore(params: {
  storeId: string;
  storeName: string;
  storeSlug: string;
  nicheOrCategory?: string | null;
  verticalOrigin?: string | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  templateId?: BrandedAppTemplateId;
  presetId?: BrandedAppPresetKey;
  isAppEnabled?: boolean;
  tagline?: string | null;
  nicheFeatures?: BrandedAppNicheFeatures;
}) {
  const db = getServerClient();
  const templateId = params.templateId || resolveBrandedAppTemplateForNiche(params.nicheOrCategory);
  const resolvedPreset: BrandedAppPresetKey =
    params.presetId ||
    resolveVerticalPresetForOnboarding({
      vertical: params.verticalOrigin,
      category: params.nicheOrCategory,
      niche: params.nicheOrCategory,
      templateId,
    });
  const presetPalette = getOnboardingPresetPalette(resolvedPreset);
  const isDedicatedVerticalPreset =
    resolvedPreset === "wowbook_salons" ||
    resolvedPreset === "auto_workshop" ||
    resolvedPreset === "real_estate";
  const isTourismTemplate = templateId === "tourism_cvc";
  const nicheFeatures: BrandedAppNicheFeatures = {
    enablePackages: isTourismTemplate,
    enableFlights: isTourismTemplate,
    enableHotels: isTourismTemplate,
    enableBus: isTourismTemplate,
    enableCars: isTourismTemplate,
    enableApiQuoter: isTourismTemplate,
    enableCorporateTravel: isTourismTemplate,
    enableDelivery: templateId === "delivery_ifood",
    enablePickup: true,
    enableTicketing: templateId === "events_sympla",
    enableClientPortal: true,
    enableInstallPrompt: true,
    ...(params.nicheFeatures || {}),
    // Blindagem: nunca habilitar recursos exclusivos de turismo em apps de outros nichos
    ...(isTourismTemplate
      ? {}
      : {
          enableApiQuoter: false,
          enableCorporateTravel: false,
        }),
  };

  const defaultTabs = buildDefaultTabsForVerticalPreset(resolvedPreset, nicheFeatures);
  const shortName = params.storeName.trim().slice(0, 24) || "App";

  const [{ data: existingPwa }, { data: dnaRow }, { data: kitRow }] = await Promise.all([
    db.from("store_pwa_configs").select("id, settings").eq("store_id", params.storeId).maybeSingle(),
    db.from("brand_dna_profiles").select("color_palette, logos, typography").eq("store_id", params.storeId).maybeSingle(),
    db.from("brand_kits").select("colors, logos, fonts").eq("store_id", params.storeId).maybeSingle(),
  ]);

  const brandSummary = buildBrandKitSummary(dnaRow, kitRow);
  const resolvedLogoUrl = params.logoUrl || brandSummary?.iconUrl || brandSummary?.mainLogoUrl || null;
  const resolvedCoverUrl = params.bannerUrl || brandSummary?.coverUrl || null;
  const hydratedBrandSettings = {
    provisionedBy: "auto_onboarding",
    vertical_preset_id: resolvedPreset,
    secondary_color: brandSummary?.secondaryColor || presetPalette.secondary,
    accent_color: brandSummary?.accentColor || presetPalette.accent,
    typography: {
      heading: brandSummary?.headingFont || presetPalette.headingFont,
      body: brandSummary?.bodyFont || presetPalette.bodyFont,
    },
    tagline: params.tagline?.trim() || null,
  };

  if (!existingPwa) {
    await db.from("store_pwa_configs").insert({
      store_id: params.storeId,
      app_name: params.storeName.trim().slice(0, 90) || "Meu App Oficial",
      short_name: shortName,
      theme_color: brandSummary?.primaryColor || presetPalette.primary,
      background_color: brandSummary?.backgroundColor || presetPalette.background || TOKEN_HEX.white,
      icon_192_url: resolvedLogoUrl,
      icon_512_url: resolvedLogoUrl,
      maskable_icon_512_url: resolvedLogoUrl,
      logo_square_url: resolvedLogoUrl,
      cover_url: resolvedCoverUrl,
      start_url: `/app/${params.storeSlug}?source=pwa`,
      display_mode: "standalone",
      orientation: "portrait",
      template_id: templateId,
      is_app_enabled: params.isAppEnabled !== false,
      is_published: params.isAppEnabled !== false,
      published_at: params.isAppEnabled !== false ? new Date().toISOString() : null,
      entry_animation: "pulse",
      navigation_tabs: defaultTabs as any,
      niche_features: nicheFeatures as any,
      cache_version: 1,
      settings: hydratedBrandSettings,
    });
  } else if ((existingPwa as any)?.settings?.provisionedBy === "auto_onboarding") {
    const autoUpdates: Record<string, any> = {};
    if (brandSummary?.primaryColor) autoUpdates.theme_color = brandSummary.primaryColor;
    if (brandSummary?.backgroundColor) autoUpdates.background_color = brandSummary.backgroundColor;
    if (resolvedLogoUrl) {
      autoUpdates.icon_192_url = resolvedLogoUrl;
      autoUpdates.icon_512_url = resolvedLogoUrl;
      autoUpdates.maskable_icon_512_url = resolvedLogoUrl;
      autoUpdates.logo_square_url = resolvedLogoUrl;
    }
    if (resolvedCoverUrl) autoUpdates.cover_url = resolvedCoverUrl;
    autoUpdates.settings = {
      ...((existingPwa as any)?.settings || {}),
      ...hydratedBrandSettings,
    };
    if (Object.keys(autoUpdates).length > 0) {
      await db.from("store_pwa_configs").update(autoUpdates).eq("id", existingPwa.id);
    }
  }

  const { count: existingSectionsCount } = await db
    .from("store_page_sections")
    .select("id", { count: "exact", head: true })
    .eq("store_id", params.storeId);

  if (!existingSectionsCount || existingSectionsCount === 0) {
    const nativeTemplateIdMap: Partial<Record<BrandedAppTemplateId, string>> = {
      tourism_cvc: "tpl_tourism_ota_pro",
      delivery_ifood: "tpl_delivery_ifood_pro",
      services_agenda: "tpl_beauty_clinic_pro",
      digital_magazine: "tpl_editorial_magazine_pro",
      news_portal: "tpl_editorial_magazine_pro",
      ecommerce_retail: "tpl_waesy_super_vitrine",
    };
    const matchedNativeTemplate = isDedicatedVerticalPreset
      ? undefined
      : BRANDED_APP_NATIVE_TEMPLATES.find(
          (t) => t.id === nativeTemplateIdMap[templateId],
        );
    const rawSections = isDedicatedVerticalPreset
      ? buildDefaultSectionsForVerticalPreset(params.storeId, resolvedPreset, nicheFeatures)
      : matchedNativeTemplate
        ? materializeTemplateSectionsForApp(matchedNativeTemplate, {
            storeId: params.storeId,
            tabId: "home",
          })
        : buildDefaultSectionsForTemplate(params.storeId, templateId, nicheFeatures);
    const defaultSections = rawSections.map((sec, idx) => {
      if (idx === 0) {
        return {
          ...sec,
          title: params.tagline?.trim() || sec.title,
          config: {
            ...(sec.config || {}),
            ...(resolvedCoverUrl ? { imageUrl: resolvedCoverUrl, bannerUrl: resolvedCoverUrl } : {}),
            ...(brandSummary?.primaryColor
              ? { primaryColor: brandSummary.primaryColor }
              : { primaryColor: presetPalette.primary }),
          },
        };
      }
      return sec;
    });
    await db.from("store_page_sections").insert(
      defaultSections.map((sec, idx) => ({
        store_id: params.storeId,
        section_type: sec.section_type,
        section_order: idx,
        title: sec.title,
        is_active: sec.is_active,
        layout_mode: sec.layout_mode,
        source_type: sec.source_type,
        source_id: sec.source_id || null,
        tab_id: sec.tab_id || "home",
        city_filter: sec.city_filter || null,
        items_limit: sec.items_limit || 12,
        config: sec.config as any,
      })),
    );
  }

  return {
    templateId,
    isAppEnabled: params.isAppEnabled !== false,
    appUrl: `/app/${params.storeSlug}`,
  };
}

function normalizeSectionRow(row: any): BrandedAppSectionDTO {
  const rawSource = String(row.source_type || "all").trim();
  const safeSource = (
    (BRANDED_APP_SOURCE_TYPE_LIST as readonly string[]).includes(rawSource)
      ? rawSource
      : "custom"
  ) as BrandedAppSectionDTO["source_type"];

  return {
    id: String(row.id),
    store_id: String(row.store_id),
    section_type: resolveNativeSectionType(row.section_type),
    section_order: Number(row.section_order ?? 0),
    title: row.title ?? null,
    is_active: row.is_active !== false,
    layout_mode: (row.layout_mode || "carousel") as BrandedAppSectionDTO["layout_mode"],
    source_type: safeSource,
    source_id: row.source_id ?? null,
    tab_id: row.tab_id || "home",
    city_filter: row.city_filter ?? null,
    items_limit: Number(row.items_limit ?? 12),
    config: (row.config || {}) as BrandedAppSectionDTO["config"],
  };
}

export const getPublicBrandedAppBySlugFn = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string().min(1) }))
  .handler(async ({ data }): Promise<BrandedAppRuntimeBundleDTO | null> => {
    const db = getAnonServerClient();
    const target = data.slug.trim().replace(/^@/, "");
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(target);

    let storeQuery = db
      .from("stores")
      .select(
        "id, name, slug, description, phone, email, address, city, state, cnpj, verified_badge_url, logo_url, banner_url, primary_niche_id, waesy_marketplace_enabled, publish_to_marketplace, custom_domain, ai_sales_agent_enabled, payment_instructions, pix_key, seo_title, seo_description, seo_keywords, settings",
      );

    if (isUuid) {
      storeQuery = storeQuery.eq("id", target);
    } else {
      storeQuery = storeQuery.eq("slug", target);
    }

    const { data: storeRow, error: storeErr } = await storeQuery.maybeSingle();
    if (storeErr || !storeRow) {
      return null;
    }

    const storeId = storeRow.id;
    const settings = (storeRow.settings || {}) as Record<string, any>;
    const inferredNiche =
      storeRow.primary_niche_id ||
      settings.primary_niche_id ||
      settings.niche ||
      settings.segment ||
      settings.category ||
      "standard_catalog";
    const defaultTemplate = resolveBrandedAppTemplateForNiche(inferredNiche);

    const [
      pwaRes,
      sectionsRes,
      categoriesRes,
      collectionsRes,
      productsRes,
      tourismRes,
      eventsRes,
      bannersRes,
      flyersRes,
      jobsRes,
      reviewsRes,
      postsRes,
      formsRes,
      brandDnaRes,
      brandKitRes,
      servicesRes,
      resourcesRes,
      classifiedsRes,
      storiesRes,
      hotOffersRes,
      couponsRes,
      giftCardProductsRes,
      newsArticlesRes,
      magazineIssuesRes,
      nextMagazineIssueRes,
      subscriptionPlansRes,
      sponsorsRes,
    ] = await Promise.all([
      db.from("store_pwa_configs").select("*").eq("store_id", storeId).maybeSingle(),
      db
        .from("store_page_sections")
        .select("*")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .order("section_order", { ascending: true }),
      db
        .from("categories")
        .select("id, name, slug, cover_url")
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("name", { ascending: true }),
      db
        .from("collections")
        .select("id, name, slug, description, cover_url, product_collections(product_id)")
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("name", { ascending: true }),
      db
        .from("products")
        .select(
          `
          id, title, slug, description, price_cents, compare_at_cents, status, attributes,
          product_media(url, alt, sort_order),
          product_variants(id, sku, price_override_cents, stock_on_hand, attributes),
          product_collections(collection_id),
          product_categories(category_id),
          product_option_groups(
            sort_order,
            option_groups(
              id, display_name, internal_name, description, selection_type, min_selections, max_selections, is_required,
              option_values(id, label, description, price_modifier_cents, image_url, is_active, is_default)
            )
          ),
          product_modifier_groups(
            id, title, description, min_selections, max_selections, is_required, sort_order,
            product_modifiers(id, title, price_delta_cents, is_default, is_available, sort_order)
          )
          `,
        )
        .eq("store_id", storeId)
        .in("status", ["published", "active"])
        .order("created_at", { ascending: false })
        .limit(60),
      db
        .from("tourism_experiences")
        .select("*")
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(40),
      db
        .from("events")
        .select(
          "id, store_id, title, description, event_date, end_date, location, venue, city, state, cover_image, status, category, is_free, price_min_cents, price_max_cents",
        )
        .eq("store_id", storeId)
        .eq("status", "published")
        .is("deleted_at", null)
        .order("event_date", { ascending: true })
        .limit(30),
      db
        .from("banners")
        .select("*")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .order("sort_order", { ascending: true }),
      db
        .from("store_promotional_flyers")
        .select("*")
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(12),
      db
        .from("jobs")
        .select("id, title, description, contract_type, workplace_type, category, location, salary_display, salary_min_cents, status, created_at")
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("reviews")
        .select("id, rating, comment, reviewer_name, verified_purchase, source_channel, created_at, products(title)")
        .eq("store_id", storeId)
        .eq("status", "approved")
        .order("created_at", { ascending: false })
        .limit(30),
      db
        .from("posts")
        .select("*")
        .eq("author_store_id", storeId)
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("lead_forms")
        .select(
          "id, store_id, title, slug, description, niche_id, headline, subheadline, submit_button_text, after_submit_action, whatsapp_target_phone, whatsapp_message_template, success_message, redirect_url, trigger_mode, quick_signup_enabled, status, views_count, submissions_count, created_at, updated_at, fields:lead_form_fields(*)",
        )
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("created_at", { ascending: false }),
      db.from("brand_dna_profiles").select("*").eq("store_id", storeId).maybeSingle(),
      db.from("brand_kits").select("*").eq("store_id", storeId).maybeSingle(),
      db
        .from("booking_services")
        .select("*")
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("title", { ascending: true })
        .limit(40),
      db
        .from("booking_resources")
        .select("id, name, resource_type, capacity, status")
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("name", { ascending: true }),
      db
        .from("classifieds")
        .select(
          "id, category, deal_type, title, content, price_cents, images, contact_whatsapp, location_name, city, state, condition, negotiable, attributes, status, created_at",
        )
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(40),
      db
        .from("stories")
        .select(
          "id, store_id, author_profile_id, creator_id, media_url, link_url, link_cta, story_kind, hot_offer_id, source_proposal_id, offer_badge_label, offer_price_cents, flame_style, duration_seconds, is_long_format, expires_at, created_at",
        )
        .eq("store_id", storeId)
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("hot_offers")
        .select("*")
        .eq("store_id", storeId)
        .eq("status", "active")
        .eq("is_published_in_app", true)
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .order("created_at", { ascending: false })
        .limit(20),
      Promise.resolve(
        db
          .from("coupons")
          .select("id, code, discount_type, discount_value, min_order_cents, expires_at")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
          .order("created_at", { ascending: false })
          .limit(20),
      ).catch((err) => {
        logSystemError({
          route: "branded-app/getPublicBrandedAppBySlugFn",
          operation: "load_coupons",
          error: err,
          payload: { storeId },
          severity: "warn",
        });
        return { data: [] };
      }),
      Promise.resolve(
        db
          .from("gift_card_products")
          .select("id, store_id, name, slug, headline, description, min_amount_wz, max_amount_wz, fixed_denominations_wz, allow_custom_amount")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .limit(12),
      ).catch((err) => {
        logSystemError({
          route: "branded-app/getPublicBrandedAppBySlugFn",
          operation: "load_gift_card_products",
          error: err,
          payload: { storeId },
          severity: "warn",
        });
        return { data: [] };
      }),
      Promise.resolve(
        db
          .from("news_articles")
          .select(
            "id, store_id, author_profile_id, author_name, title, slug, kicker, subtitle, content_sections, cover_media_url, cover_media_type, category, tags, city, state, reading_time_minutes, views_count, status, editorial_stage, is_members_only, published_at, created_at",
          )
          .eq("store_id", storeId)
          .eq("status", "published")
          .order("published_at", { ascending: false })
          .limit(30),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("magazine_issues")
          .select("*, magazine_issue_articles(id)")
          .eq("store_id", storeId)
          .eq("status", "published")
          .order("year", { ascending: false })
          .order("month", { ascending: false })
          .order("edition_number", { ascending: false })
          .limit(12),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("magazine_issues")
          .select("id, store_id, edition_number, month, year, title, subtitle, slug, cover_image_url, teaser_headline, teaser_description, scheduled_publish_at, is_subscribers_only, status")
          .eq("store_id", storeId)
          .eq("is_next_issue_promo", true)
          .eq("status", "published")
          .order("scheduled_publish_at", { ascending: true })
          .limit(1)
          .maybeSingle(),
      ).catch(() => ({ data: null })),
      Promise.resolve(
        db
          .from("news_subscription_plans")
          .select("*")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .order("price_cents", { ascending: true }),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("sponsors")
          .select("id, store_id, name, logo_url, banner_url, link_url, cta_label, placement_zone, priority_weight, active, starts_at, ends_at, category, tagline")
          .eq("store_id", storeId)
          .eq("active", true)
          .order("priority_weight", { ascending: false })
          .limit(20),
      ).catch(() => ({ data: [] })),
    ]);

    const brandKit = buildBrandKitSummary(brandDnaRes.data, brandKitRes.data);
    const eventRows = (eventsRes.data || []) as any[];
    const eventIds = eventRows.map((ev) => ev.id).filter(Boolean);
    const lotsByEventId = new Map<string, any[]>();
    if (eventIds.length > 0) {
      const { data: lotRows } = await db
        .from("ticket_lots")
        .select("id, event_id, name, price_cents, capacity, sold_count, status")
        .in("event_id", eventIds);
      for (const lot of lotRows || []) {
        const key = String(lot.event_id);
        const list = lotsByEventId.get(key) || [];
        list.push(lot);
        lotsByEventId.set(key, list);
      }
    }
    const events = eventRows.map((ev) => ({
      ...ev,
      ticket_lots: lotsByEventId.get(String(ev.id)) || [],
    }));

    const pwaRow = pwaRes.data as any;
    const resolvedTemplateId: BrandedAppTemplateId =
      (pwaRow?.template_id as BrandedAppTemplateId) || defaultTemplate;
    const nicheFeatures: BrandedAppNicheFeatures = {
      enableApiQuoter: resolvedTemplateId === "tourism_cvc",
      enableCorporateTravel: resolvedTemplateId === "tourism_cvc",
      enableClientPortal: true,
      enableInstallPrompt: true,
      ...((pwaRow?.niche_features || {}) as BrandedAppNicheFeatures),
    };

    const resolvedTabs: AppNavTabConfig[] =
      Array.isArray(pwaRow?.navigation_tabs) && pwaRow.navigation_tabs.length > 0
        ? pwaRow.navigation_tabs
        : buildDefaultTabsForTemplate(resolvedTemplateId, nicheFeatures);

    const rawSections: BrandedAppSectionDTO[] =
      Array.isArray(sectionsRes.data) && sectionsRes.data.length > 0
        ? sectionsRes.data.map(normalizeSectionRow)
        : buildDefaultSectionsForTemplate(storeId, resolvedTemplateId, nicheFeatures);
    const now = new Date();
    const resolvedSections: BrandedAppSectionDTO[] = rawSections.filter((sec) =>
      isBrandedAppSectionVisibleNow(sec, now),
    );

    const resolvedLogo =
      pwaRow?.logo_square_url ||
      brandKit?.iconUrl ||
      brandKit?.mainLogoUrl ||
      storeRow.logo_url ||
      settings.avatar_url ||
      settings.logoUrl ||
      settings.logo_url ||
      null;
    const resolvedBanner =
      pwaRow?.cover_url ||
      brandKit?.coverUrl ||
      storeRow.banner_url ||
      settings.cover_url ||
      settings.bannerUrl ||
      null;

    const appConfig: BrandedAppConfigDTO = {
      id: pwaRow?.id,
      store_id: storeId,
      app_name: pwaRow?.app_name || storeRow.name,
      short_name: pwaRow?.short_name || storeRow.name.slice(0, 16),
      description: pwaRow?.description || storeRow.description || null,
      template_id: resolvedTemplateId,
      is_app_enabled: pwaRow?.is_app_enabled !== false,
      is_published: pwaRow?.is_published !== false,
      theme_color:
        pwaRow?.theme_color || brandKit?.primaryColor || settings.primaryColor || TOKEN_HEX.neutral900,
      background_color:
        pwaRow?.background_color || brandKit?.backgroundColor || TOKEN_HEX.white,
      logo_square_url: resolvedLogo,
      icon_192_url: pwaRow?.icon_192_url || resolvedLogo,
      icon_512_url: pwaRow?.icon_512_url || resolvedLogo,
      maskable_icon_512_url: pwaRow?.maskable_icon_512_url || pwaRow?.icon_512_url || resolvedLogo,
      cover_url: resolvedBanner,
      splash_image_url: pwaRow?.splash_image_url || resolvedLogo,
      entry_animation: (pwaRow?.entry_animation || "pulse") as AppEntryAnimation,
      display_mode: (pwaRow?.display_mode || "standalone") as BrandedAppConfigDTO["display_mode"],
      orientation: (pwaRow?.orientation || "portrait") as BrandedAppConfigDTO["orientation"],
      start_url: `/app/${storeRow.slug}?source=pwa`,
      custom_domain: pwaRow?.custom_domain || storeRow.custom_domain || null,
      custom_domain_status: pwaRow?.custom_domain_status || settings.custom_domain_status || null,
      omni_page_id: pwaRow?.omni_page_id || null,
      allow_customer_self_signup: pwaRow?.allow_customer_self_signup !== false,
      city_targeting_enabled: Boolean(pwaRow?.city_targeting_enabled),
      cache_version: Number(pwaRow?.cache_version || 1),
      navigation_tabs: resolvedTabs,
      niche_features: nicheFeatures,
      settings: (pwaRow?.settings || {}) as Record<string, unknown>,
      updated_at: pwaRow?.updated_at || null,
    };

    const collections: BrandedAppCollectionDTO[] = (collectionsRes.data || []).map((c: any) => ({
      id: String(c.id),
      name: c.name,
      slug: c.slug,
      description: c.description || null,
      cover_url: c.cover_url || null,
      product_ids: Array.isArray(c.product_collections)
        ? c.product_collections.map((pc: any) => String(pc.product_id)).filter(Boolean)
        : [],
    }));

    const products = (productsRes.data || []).map((p: any) => {
      const media = Array.isArray(p.product_media)
        ? [...p.product_media].sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0))
        : [];
      const optionGroups = (p.product_option_groups || []).map((pog: any) => pog.option_groups).filter(Boolean);
      const modifierGroups = (p.product_modifier_groups || [])
        .filter(Boolean)
        .sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0));
      const variants = Array.isArray(p.product_variants) ? p.product_variants : [];
      const mediaUrls = media.map((m: any) => m.url).filter(Boolean);
      const collectionIds = (p.product_collections || []).map((pc: any) => pc.collection_id).filter(Boolean);
      const categoryIds = (p.product_categories || []).map((pc: any) => pc.category_id).filter(Boolean);
      const attrs = (p.attributes && typeof p.attributes === "object" ? p.attributes : {}) as Record<string, any>;

      return {
        id: p.id,
        title: p.title,
        slug: p.slug,
        description: p.description,
        category_id: categoryIds[0] || attrs.category_id || null,
        categoryIds,
        is_featured: Boolean(attrs.is_featured || attrs.featured),
        collectionIds,
        priceCents: p.price_cents,
        price_cents: p.price_cents,
        compareAtCents: p.compare_at_cents,
        compare_at_cents: p.compare_at_cents,
        coverUrl: mediaUrls[0] || (p.attributes as any)?.cover_url || null,
        image_url: mediaUrls[0] || (p.attributes as any)?.cover_url || null,
        mediaUrls,
        variants,
        optionGroups,
        modifierGroups,
        hasModifiers: optionGroups.length > 0 || modifierGroups.length > 0,
      };
    });

    const { loadPublicCmsCollectionsInternal } = await import("@/services/cms-collections.functions");
    const adminDb = getServerClient();
    const [cmsCollections, unitsQueryRes, overridesRes, franchiseNetworkRes] = await Promise.all([
      loadPublicCmsCollectionsInternal(adminDb, storeId),
      adminDb
        .from("store_locations")
        .select("*")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .order("is_primary", { ascending: false })
        .order("created_at", { ascending: true })
        .then((r) => r, () => ({ data: [] as any[] })),
      adminDb
        .from("location_product_overrides")
        .select("location_id, product_id, is_available, paused_until, price_override_cents, prep_time_minutes")
        .eq("store_id", storeId)
        .is("variant_id", null)
        .then((r) => r, () => ({ data: [] as any[] })),
      adminDb
        .from("franchise_networks")
        .select("id, name, slug")
        .or(`master_catalog_store_id.eq.${storeId},app_slug.eq.${storeRow.slug}`)
        .eq("is_active", true)
        .maybeSingle()
        .then((r) => r, () => ({ data: null as any })),
    ]);

    const appUnits: any[] = ((unitsQueryRes?.data || []) as any[])
      .filter((u) => u.expose_in_brand_app !== false)
      .map((u) => {
        const pauseUntilMs = u.emergency_pause_until ? new Date(u.emergency_pause_until).getTime() : 0;
        const effectiveStatus =
          u.operational_status === "inactive" || u.operational_status === "closed"
            ? u.operational_status
            : u.operational_status === "paused" || pauseUntilMs > Date.now()
              ? "paused"
              : "online";
        return {
          id: String(u.id),
          label: String(u.label || storeRow.name),
          slug: String(u.slug || u.id),
          is_primary: Boolean(u.is_primary),
          store_id: storeId,
          store_slug: storeRow.slug,
          is_franchise: false,
          city: u.city || storeRow.city || null,
          state: u.state || storeRow.state || null,
          street: u.street || null,
          number: u.number || null,
          neighborhood: u.neighborhood || null,
          logo_url: u.logo_url || resolvedLogo,
          cover_url: u.cover_url || resolvedBanner,
          description: u.description || storeRow.description || null,
          whatsapp_number: u.whatsapp_number || settings.whatsapp_phone || storeRow.phone || null,
          min_order_cents: typeof u.min_order_cents === "number" ? u.min_order_cents : 0,
          operational_status: effectiveStatus,
          accepts_delivery: u.accepts_delivery !== false,
          accepts_pickup: u.accepts_pickup !== false,
          inventory_location_id: u.inventory_location_id || null,
          working_hours: u.working_hours || null,
        };
      });

    // Se a loja for a rede Franqueadora, inclui franqueados expostos no App da Rede
    if (franchiseNetworkRes?.data?.id) {
      const { data: fUnits } = await adminDb
        .from("franchise_units")
        .select("id, unit_code, brand_label, territory_city, territory_state, status, store_id, stores(id, name, slug, logo_url, banner_url, phone, city, state, settings)")
        .eq("network_id", franchiseNetworkRes.data.id)
        .eq("status", "active")
        .eq("expose_in_network_app", true)
        .then((r) => r, () => ({ data: [] as any[] }));

      for (const fu of (fUnits || []) as any[]) {
        const fs = Array.isArray(fu.stores) ? fu.stores[0] : fu.stores;
        if (!fs || fs.id === storeId) continue;
        const pauseUntil = fs.settings?.emergency_pause_until;
        const isPaused = Boolean(pauseUntil && new Date(pauseUntil).getTime() > Date.now());
        appUnits.push({
          id: `franchise:${fu.id}`,
          label: String(fu.brand_label || fs.name || fu.unit_code),
          slug: String(fs.slug || fu.unit_code),
          is_primary: false,
          store_id: fs.id,
          store_slug: fs.slug,
          is_franchise: true,
          city: fu.territory_city || fs.city || null,
          state: fu.territory_state || fs.state || null,
          logo_url: fs.logo_url || resolvedLogo,
          cover_url: fs.banner_url || resolvedBanner,
          whatsapp_number: fs.phone || null,
          min_order_cents: 0,
          operational_status: isPaused ? "paused" : "online",
          accepts_delivery: true,
          accepts_pickup: true,
          inventory_location_id: null,
        });
      }
    }

    // Mapa de overrides de produto por location_id
    const unitOverrides: Record<string, Record<string, any>> = {};
    for (const ov of (overridesRes?.data || []) as any[]) {
      if (!unitOverrides[ov.location_id]) unitOverrides[ov.location_id] = {};
      unitOverrides[ov.location_id][ov.product_id] = {
        is_available: ov.is_available !== false,
        paused_until: ov.paused_until || null,
        price_override_cents: typeof ov.price_override_cents === "number" ? ov.price_override_cents : null,
        prep_time_minutes: typeof ov.prep_time_minutes === "number" ? ov.prep_time_minutes : null,
      };
    }

    // Mapa de saldo de estoque por inventory_location_id -> product_id
    const invLocIds = Array.from(
      new Set(appUnits.map((u) => u.inventory_location_id).filter(Boolean)),
    ) as string[];
    const unitInventories: Record<string, Record<string, number>> = {};
    if (invLocIds.length > 0) {
      const { data: invRows } = await adminDb
        .from("product_location_inventories")
        .select("location_id, product_id, stock_qty")
        .eq("store_id", storeId)
        .in("location_id", invLocIds)
        .then((r) => r, () => ({ data: [] as any[] }));
      for (const row of (invRows || []) as any[]) {
        if (!unitInventories[row.location_id]) unitInventories[row.location_id] = {};
        unitInventories[row.location_id][row.product_id] =
          (unitInventories[row.location_id][row.product_id] || 0) + Number(row.stock_qty || 0);
      }
    }

    return {
      store: {
        id: storeRow.id,
        name: storeRow.name,
        slug: storeRow.slug,
        description: storeRow.description || settings.bio || null,
        phone: storeRow.phone || settings.phone || null,
        whatsapp: settings.whatsapp_phone || settings.contact_whatsapp || storeRow.phone || null,
        email: storeRow.email || null,
        address: storeRow.address || settings.address || null,
        city: storeRow.city || settings.city || null,
        state: storeRow.state || settings.state || null,
        latitude: typeof settings.latitude === "number" ? settings.latitude : null,
        longitude: typeof settings.longitude === "number" ? settings.longitude : null,
        logo_url: resolvedLogo,
        banner_url: resolvedBanner,
        category: settings.category || inferredNiche,
        primary_niche_id: storeRow.primary_niche_id || inferredNiche,
        is_verified: Boolean(storeRow.verified_badge_url || settings.is_verified === true),
        verified_badge_url: storeRow.verified_badge_url || null,
        waesy_marketplace_enabled: storeRow.waesy_marketplace_enabled !== false,
        publish_to_marketplace: storeRow.publish_to_marketplace !== false,
        custom_domain: storeRow.custom_domain || null,
        cnpj: storeRow.cnpj || null,
        website: settings.website || null,
        instagram: settings.instagram || null,
        ai_knowledge_base: null,
        ai_sales_agent_enabled: storeRow.ai_sales_agent_enabled !== false,
        payment_instructions: storeRow.payment_instructions || null,
        has_pix_key: Boolean(storeRow.pix_key),
        seo_title: storeRow.seo_title || null,
        seo_description: storeRow.seo_description || null,
        seo_keywords: storeRow.seo_keywords || null,
        settings: {
          ...sanitizePublicStoreSettings(settings),
          ...(settings.require_login_for_prices ? { require_login_for_prices: true } : {}),
          ...(settings.b2b_wholesale_only ? { b2b_wholesale_only: true } : {}),
          ...(settings.b2b_partner_syndication_enabled ? { b2b_partner_syndication_enabled: true } : {}),
        },
      },
      brandKit,
      appConfig,
      sections: resolvedSections,
      categories: (categoriesRes.data || []).map((c: any) => ({
        id: String(c.id),
        name: c.name,
        slug: c.slug,
        image_url: c.cover_url || null,
      })),
      collections,
      products,
      services: servicesRes.data || [],
      bookingResources: resourcesRes.data || [],
      classifieds: classifiedsRes.data || [],
      tourismItems: tourismRes.data || [],
      events,
      banners: (bannersRes.data || []).filter((b: any) => {
        const nowMs = Date.now();
        if (b.starts_at && new Date(b.starts_at).getTime() > nowMs) return false;
        if (b.ends_at && new Date(b.ends_at).getTime() < nowMs) return false;
        if (b.auto_archive_at && new Date(b.auto_archive_at).getTime() < nowMs) return false;
        return true;
      }),
      flyers: flyersRes.data || [],
      jobs: jobsRes.data || [],
      reviews: reviewsRes.data || [],
      posts: postsRes.data || [],
      newsArticles: newsArticlesRes?.data || [],
      magazineIssues: (magazineIssuesRes?.data || []).map((row: any) => ({
        ...row,
        articles_count: Array.isArray(row.magazine_issue_articles)
          ? row.magazine_issue_articles.length
          : 0,
      })),
      nextMagazineIssue: nextMagazineIssueRes?.data || null,
      subscriptionPlans: subscriptionPlansRes?.data || [],
      sponsors: sponsorsRes?.data || [],
      cmsCollections,
      leadForms: (formsRes.data || []).map((f: any) => ({
        ...f,
        fields: Array.isArray(f.fields)
          ? [...f.fields].sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0))
          : [],
      })),
      stories: mergeHotOffersIntoAppStories(
        storiesRes.data || [],
        hotOffersRes.data || [],
        storeRow.slug,
      ),
      hotOffers: hotOffersRes.data || [],
      coupons: (couponsRes?.data || []).map((c: any) => ({
        id: String(c.id),
        code: String(c.code || "").toUpperCase(),
        discount_type: String(c.discount_type || "percentage"),
        discount_value: Number(c.discount_value || 0),
        min_order_cents: c.min_order_cents != null ? Number(c.min_order_cents) : null,
        expires_at: c.expires_at || null,
      })),
      giftCardProducts: (giftCardProductsRes?.data || []).map((g: any) => ({
        id: String(g.id),
        store_id: g.store_id ? String(g.store_id) : storeId,
        name: String(g.name || "Vale-Presente"),
        slug: String(g.slug || g.id),
        headline: g.headline || null,
        description: g.description || null,
        min_amount_wz: Number(g.min_amount_wz || 50000),
        max_amount_wz: Number(g.max_amount_wz || 5000000),
        fixed_denominations_wz: Array.isArray(g.fixed_denominations_wz)
          ? g.fixed_denominations_wz.map(Number)
          : [100000, 250000, 500000],
        allow_custom_amount: Boolean(g.allow_custom_amount),
      })),
      units: appUnits,
      unitOverrides,
      unitInventories,
    };
  });

function mergeHotOffersIntoAppStories(
  stories: any[],
  hotOffers: any[],
  storeSlug: string,
): any[] {
  const baseStories = Array.isArray(stories) ? [...stories] : [];
  const existingOfferIds = new Set(
    baseStories.map((s) => s?.hot_offer_id).filter(Boolean).map(String),
  );
  const synthesized: any[] = [];
  for (const offer of Array.isArray(hotOffers) ? hotOffers : []) {
    if (!offer || offer.is_published_in_app === false) continue;
    const offerId = String(offer.id || "");
    if (!offerId || existingOfferIds.has(offerId)) continue;
    const mediaUrl =
      offer.story_media_url ||
      offer.group_media_url ||
      (Array.isArray(offer.media_urls) ? offer.media_urls[0] : null) ||
      null;
    if (!mediaUrl) continue;
    const badgeLabel =
      offer.badge_kind === "hot_black"
        ? "HOT BLACK"
        : offer.badge_kind === "flash"
          ? "RELÂMPAGO"
          : "HOT OFERTA";
    synthesized.push({
      id: `hot-offer-story-${offerId}`,
      store_id: offer.store_id,
      author_profile_id: null,
      creator_id: null,
      media_url: mediaUrl,
      link_url: `/app/${encodeURIComponent(storeSlug)}?offer=${encodeURIComponent(offerId)}`,
      link_cta: "Ver Descrição da Oferta",
      story_kind: offer.badge_kind === "hot_black" ? "hot_black" : "hot_offer",
      hot_offer_id: offerId,
      source_proposal_id: offer.source_proposal_id || null,
      offer_badge_label: badgeLabel,
      offer_price_cents: offer.price_cents != null ? Number(offer.price_cents) : null,
      flame_style: offer.flame_style || "pixel_fire",
      duration_seconds: 12,
      is_long_format: false,
      expires_at: offer.expires_at || null,
      created_at: offer.created_at || new Date().toISOString(),
    });
  }
  return [...synthesized, ...baseStories];
}

function sanitizePostgrestSearchTerm(raw?: string | null): string {
  return String(raw || "")
    .replace(/[,()*\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export const getBrandedAppInfiniteCatalogFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      offset: z.number().int().min(0).default(0),
      limit: z.number().int().min(1).max(40).default(12),
      categoryId: z.string().optional().nullable(),
      collectionId: z.string().optional().nullable(),
      search: z.string().optional().nullable(),
      itemKind: z
        .enum(["products", "tourism", "events", "services", "classifieds"])
        .default("products"),
    }),
  )
  .handler(async ({ data }) => {
    const db = getAnonServerClient();
    const { storeId, offset, limit, categoryId, collectionId, search, itemKind } = data;
    const cleanSearch = escapePostgrestLikePattern(sanitizePostgrestSearchTerm(search));

    if (itemKind === "services") {
      let query = db
        .from("booking_services")
        .select("*", { count: "exact" })
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("title", { ascending: true })
        .range(offset, offset + limit - 1);

      if (categoryId && categoryId !== "todas" && categoryId !== "todos") {
        query = query.eq("category", categoryId);
      }
      if (cleanSearch) {
        const q = `%${cleanSearch}%`;
        query = query.or(`title.ilike.${q},description.ilike.${q}`);
      }
      const { data: rows, count } = await query;
      const items = rows || [];
      return {
        items,
        total: count || items.length,
        hasMore: offset + items.length < (count || 0),
        nextOffset: offset + items.length,
      };
    }

    if (itemKind === "classifieds") {
      let query = db
        .from("classifieds")
        .select(
          "id, category, deal_type, title, content, price_cents, images, contact_whatsapp, location_name, city, state, condition, negotiable, attributes, status, created_at",
          { count: "exact" },
        )
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (cleanSearch) {
        const q = `%${cleanSearch}%`;
        query = query.or(`title.ilike.${q},content.ilike.${q}`);
      }
      const { data: rows, count } = await query;
      const items = rows || [];
      return {
        items,
        total: count || items.length,
        hasMore: offset + items.length < (count || 0),
        nextOffset: offset + items.length,
      };
    }

    if (itemKind === "tourism") {
      let query = db
        .from("tourism_experiences")
        .select("*", { count: "exact" })
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (categoryId && categoryId !== "todas" && categoryId !== "todos") {
        query = query.eq("category", categoryId);
      }
      if (cleanSearch) {
        const q = `%${cleanSearch}%`;
        query = query.or(`title.ilike.${q},destination.ilike.${q},location.ilike.${q}`);
      }
      const { data: rows, count } = await query;
      const items = rows || [];
      return {
        items,
        total: count || items.length,
        hasMore: offset + items.length < (count || 0),
        nextOffset: offset + items.length,
      };
    }

    if (itemKind === "events") {
      let query = db
        .from("events")
        .select(
          "id, store_id, title, description, event_date, end_date, location, venue, city, state, cover_image, status, category, is_free, price_min_cents, price_max_cents",
          { count: "exact" },
        )
        .eq("store_id", storeId)
        .eq("status", "published")
        .is("deleted_at", null)
        .order("event_date", { ascending: true })
        .range(offset, offset + limit - 1);

      if (categoryId && categoryId !== "todas" && categoryId !== "todos") {
        query = query.eq("category", categoryId);
      }
      if (cleanSearch) {
        const q = `%${cleanSearch}%`;
        query = query.or(`title.ilike.${q},description.ilike.${q},location.ilike.${q}`);
      }
      const { data: rows, count } = await query;
      const evRows = rows || [];
      const evIds = evRows.map((ev: any) => ev.id).filter(Boolean);
      const lotsByEventId = new Map<string, any[]>();
      if (evIds.length > 0) {
        const { data: lotRows } = await db
          .from("ticket_lots")
          .select("id, event_id, name, price_cents, capacity, sold_count, status")
          .in("event_id", evIds);
        for (const lot of lotRows || []) {
          const key = String(lot.event_id);
          const list = lotsByEventId.get(key) || [];
          list.push(lot);
          lotsByEventId.set(key, list);
        }
      }
      const items = evRows.map((ev: any) => ({
        ...ev,
        ticket_lots: lotsByEventId.get(String(ev.id)) || [],
      }));
      return {
        items,
        total: count || items.length,
        hasMore: offset + items.length < (count || 0),
        nextOffset: offset + items.length,
      };
    }

    let collectionProductIds: string[] | null = null;
    if (collectionId) {
      const { data: links } = await db
        .from("product_collections")
        .select("product_id")
        .eq("collection_id", collectionId);
      collectionProductIds = (links || []).map((l: any) => String(l.product_id)).filter(Boolean);
      if (collectionProductIds.length === 0) {
        return { items: [], total: 0, hasMore: false, nextOffset: offset };
      }
    }

    let query = db
      .from("products")
      .select(
        `
        id, title, slug, description, price_cents, compare_at_cents, status, attributes,
        product_media(url, alt, sort_order),
        product_variants(id, sku, price_override_cents, stock_on_hand, attributes),
        product_option_groups(sort_order, option_groups(id, display_name, selection_type, is_required, option_values(id, label, price_modifier_cents, is_active))),
        product_modifier_groups(id, title, min_selections, max_selections, is_required, product_modifiers(id, title, price_delta_cents, is_available))
        `,
        { count: "exact" },
      )
      .eq("store_id", storeId)
      .in("status", ["published", "active"])
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (categoryId && categoryId !== "todas" && categoryId !== "todos") {
      query = query.eq("category_id", categoryId);
    }
    if (collectionProductIds) {
      query = query.in("id", collectionProductIds);
    }
    if (cleanSearch) {
      const q = `%${cleanSearch}%`;
      query = query.or(`title.ilike.${q},description.ilike.${q}`);
    }

    const { data: rows, count } = await query;
    const items = (rows || []).map((p: any) => {
      const media = Array.isArray(p.product_media)
        ? [...p.product_media].sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0))
        : [];
      const mediaUrls = media.map((m: any) => m.url).filter(Boolean);
      const variants = Array.isArray(p.product_variants) ? p.product_variants : [];
      const optionGroups = (p.product_option_groups || []).map((pog: any) => pog.option_groups).filter(Boolean);
      const modifierGroups = (p.product_modifier_groups || []).filter(Boolean);
      return {
        id: p.id,
        title: p.title,
        slug: p.slug,
        description: p.description,
        category_id: p.category_id || null,
        priceCents: p.price_cents,
        price_cents: p.price_cents,
        compareAtCents: p.compare_at_cents,
        compare_at_cents: p.compare_at_cents,
        coverUrl: mediaUrls[0] || (p.attributes as any)?.cover_url || null,
        image_url: mediaUrls[0] || (p.attributes as any)?.cover_url || null,
        mediaUrls,
        variants,
        optionGroups,
        modifierGroups,
        hasModifiers: optionGroups.length > 0 || modifierGroups.length > 0,
      };
    });

    return {
      items,
      total: count || items.length,
      hasMore: offset + items.length < (count || 0),
      nextOffset: offset + items.length,
    };
  });

export const getClientStorePortalSummaryFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      accessToken: z.string().trim().max(240).optional().nullable(),
    }),
  )
  .handler(async ({ data }): Promise<ClientStorePortalSummaryDTO> => {
      const emptyResponse = (
        authenticated: boolean,
        extra?: Partial<ClientStorePortalSummaryDTO>,
      ): ClientStorePortalSummaryDTO => ({
        authenticated,
        storeId: data.storeId,
        support_tickets_count: 0,
        orders: [],
        appointments: [],
        trips: [],
        proposals: [],
        tickets: [],
        contracts: [],
        receivables: [],
        ...extra,
      });

    try {
      const db = getServerClient();
      const storeId = data.storeId;
      const rawAccessToken = String(data.accessToken || "").trim();

      let authMode: "account" | "magic_link" = "account";
      let resolvedUserId: string | null = null;
      let resolvedCrmCustomerId: string | null = null;
      let resolvedLeadId: string | null = null;
      let resolvedUserEmail: string | null = null;
      let resolvedUserName: string | null = null;
      let resolvedPhoneDigits: string | null = null;
      let resolvedClientCode: string | null = null;

      if (rawAccessToken) {
        const tokenRow = await resolveScopedClientPortalToken(db, storeId, rawAccessToken);
        if (!tokenRow) {
          return emptyResponse(false, { tokenInvalid: true });
        }
        authMode = "magic_link";
        resolvedUserId = tokenRow.customer_id || null;
        resolvedCrmCustomerId = tokenRow.crm_customer_id || null;
        resolvedLeadId = tokenRow.lead_id || null;
        resolvedUserEmail = sanitizeRealCustomerEmail(tokenRow.customer_email);
        resolvedUserName = tokenRow.customer_name || null;
        resolvedPhoneDigits = sanitizeRealPhoneDigits(
          tokenRow.customer_phone_digits || tokenRow.customer_phone,
        );
        resolvedClientCode = tokenRow.client_code || null;

        // Se token não tiver profile_id vinculado, tenta associar perfil civil pelo telefone/email verificado
        if (!resolvedUserId && (resolvedPhoneDigits || resolvedUserEmail)) {
          const profileOr: string[] = [];
          for (const v of buildBrazilPhoneVariants(resolvedPhoneDigits)) {
            profileOr.push(`phone.eq.${v}`);
          }
          if (profileOr.length > 0) {
            const { data: profRows } = await db
              .from("profiles")
              .select("id, full_name")
              .or(profileOr.join(","))
              .limit(1);
            const profByPhone = Array.isArray(profRows) ? profRows[0] : profRows;
            if (profByPhone?.id) {
              resolvedUserId = profByPhone.id;
              if (!resolvedUserName && profByPhone.full_name) {
                resolvedUserName = profByPhone.full_name;
              }
            }
          }
        }
      }

      if (authMode !== "magic_link") {
        const ssr = await getSSRClient();
        const {
          data: { user },
        } = await ssr.auth.getUser();

        if (!user) {
          return emptyResponse(false);
        }

        resolvedUserId = user.id;
        resolvedUserEmail = sanitizeRealCustomerEmail(user.email);
      }

      const candidateCustomerIds = Array.from(
        new Set(
          [resolvedUserId, resolvedCrmCustomerId]
            .map(safePostgrestScalar)
            .filter((v): v is string => Boolean(v)),
        ),
      );
      const safeUserId = safePostgrestScalar(resolvedUserId);
      const safeLeadId = safePostgrestScalar(resolvedLeadId);
      const safeUserEmail = safePostgrestScalar(resolvedUserEmail);
      const resolvedPhoneVariants = new Set(
        buildBrazilPhoneVariants(resolvedPhoneDigits)
          .map((v) => sanitizePhoneDigits(v))
          .filter(Boolean),
      );

      const tripOrParts: string[] = [];
      for (const cid of candidateCustomerIds) {
        tripOrParts.push(`customer_id.eq.${cid}`);
      }
      if (safeUserEmail) {
        tripOrParts.push(`client_email.eq.${safeUserEmail}`);
      }
      for (const v of buildBrazilPhoneVariants(resolvedPhoneDigits)) {
        tripOrParts.push(`client_whatsapp.eq.${v}`);
      }
      const scopedTripsQuery =
        tripOrParts.length > 0
          ? db
              .from("tourism_trips")
              .select(
                "id, trip_number, title, client_name, destination_city, travel_start_date, travel_end_date, total_cents, status, operator_name, cover_image_url, flights, hotels, transfers, tours, itinerary, tariff_rules, financial_details, portal_content, tourism_vouchers(id, public_token, voucher_code, voucher_type, destination), travel_trip_official_documents(id, doc_category, title, original_pdf_url, is_visible_to_client, created_at), travel_trip_installment_boletos(*)",
              )
              .eq("store_id", storeId)
              .or(tripOrParts.join(","))
              .order("created_at", { ascending: false })
              .limit(30)
          : null;

      const ticketOrParts: string[] = [];
      if (safeUserId) ticketOrParts.push(`owner_profile_id.eq.${safeUserId}`);
      if (safeUserEmail) ticketOrParts.push(`recipient_email.eq.${safeUserEmail}`);
      const scopedTicketsQuery =
        ticketOrParts.length > 0
          ? db
              .from("tickets")
              .select(
                "id, event_id, status, qr_hash, human_code, event:events!tickets_event_id_fkey!inner(id, store_id, title, event_date, location), lot:ticket_lots!tickets_lot_id_fkey(name)",
              )
              .eq("event.store_id", storeId)
              .or(ticketOrParts.join(","))
              .order("created_at", { ascending: false })
              .limit(30)
          : null;

      const contractOrParts: string[] = [];
      for (const cid of candidateCustomerIds) {
        contractOrParts.push(`customer_id.eq.${cid}`);
      }
      if (safeLeadId) {
        contractOrParts.push(`lead_id.eq.${safeLeadId}`);
      }

      const appointmentOrParts: string[] = [];
      for (const cid of candidateCustomerIds) {
        appointmentOrParts.push(`customer_id.eq.${cid}`);
      }
      for (const v of buildBrazilPhoneVariants(resolvedPhoneDigits)) {
        appointmentOrParts.push(`guest_phone.eq.${v}`);
      }

      const envelopeOrParts: string[] = [];
      if (safeUserId) envelopeOrParts.push(`signer_profile_id.eq.${safeUserId}`);
      if (safeUserEmail) envelopeOrParts.push(`signer_email.eq.${safeUserEmail}`);
      for (const v of buildBrazilPhoneVariants(resolvedPhoneDigits)) {
        envelopeOrParts.push(`signer_phone.eq.${v}`);
      }

      const proposalOrParts: string[] = [];
      for (const cid of candidateCustomerIds) {
        proposalOrParts.push(`customer_id.eq.${cid}`);
      }
      if (safeLeadId) proposalOrParts.push(`lead_id.eq.${safeLeadId}`);
      if (safeUserEmail) proposalOrParts.push(`client_email.eq.${safeUserEmail}`);
      for (const v of buildBrazilPhoneVariants(resolvedPhoneDigits)) {
        proposalOrParts.push(`client_whatsapp.eq.${v}`);
      }

      const [
        profileRes,
        ordersRes,
        fallbackOrdersRes,
        appointmentsRes,
        tripsRes,
        inquiriesRes,
        ticketsRes,
        envelopesRes,
        storeContractsRes,
        receivablesRes,
        proposalsRes,
        byCustomerSupportTicketsRes,
        scopedMetaSupportTicketsRes,
      ] = await Promise.all([
        resolvedUserId
          ? db.from("profiles").select("full_name").eq("id", resolvedUserId).maybeSingle()
          : Promise.resolve({ data: null }),
        candidateCustomerIds.length > 0
          ? db
              .from("orders")
              .select(
                "id, order_number, public_token, status, total_cents, shipping_method, created_at, order_items(id, product_title, item_type)",
              )
              .eq("store_id", storeId)
              .in("customer_id", candidateCustomerIds)
              .order("created_at", { ascending: false })
              .limit(30)
          : Promise.resolve({ data: [] }),
        authMode === "magic_link" && (resolvedPhoneVariants.size > 0 || resolvedUserEmail)
          ? db
              .from("orders")
              .select(
                "id, order_number, public_token, status, total_cents, shipping_method, customer_snapshot, created_at, order_items(id, product_title, item_type)",
              )
              .eq("store_id", storeId)
              .order("created_at", { ascending: false })
              .limit(40)
          : Promise.resolve({ data: [] }),
        appointmentOrParts.length > 0
          ? db
              .from("booking_appointments")
              .select(
                "id, scheduled_at, status, notes, booking_services(title, price_cents)",
              )
              .eq("store_id", storeId)
              .or(appointmentOrParts.join(","))
              .order("scheduled_at", { ascending: false })
              .limit(30)
          : Promise.resolve({ data: [] }),
        scopedTripsQuery || Promise.resolve({ data: [] }),
        resolvedUserId
          ? db
              .from("tourism_inquiries")
              .select(
                "id, voucher_code, desired_date, total_price_cents, status, tourism_experiences!inner(id, store_id, title, location)",
              )
              .eq("profile_id", resolvedUserId)
              .eq("tourism_experiences.store_id", storeId)
              .order("created_at", { ascending: false })
              .limit(20)
          : Promise.resolve({ data: [] }),
        scopedTicketsQuery || Promise.resolve({ data: [] }),
        envelopeOrParts.length > 0
          ? db
              .from("signature_envelopes")
              .select(
                "id, status, signing_token, signed_at, created_at, contract_version:contract_version_id!inner(contract:contract_id!inner(id, store_id, title, verification_code))",
              )
              .eq("contract_version.contract.store_id", storeId)
              .or(envelopeOrParts.join(","))
              .order("created_at", { ascending: false })
              .limit(30)
          : Promise.resolve({ data: [] }),
        contractOrParts.length > 0
          ? db
              .from("contracts")
              .select("id, title, status, verification_code, updated_at, created_at")
              .eq("store_id", storeId)
              .or(contractOrParts.join(","))
              .order("created_at", { ascending: false })
              .limit(20)
          : Promise.resolve({ data: [] }),
        candidateCustomerIds.length > 0
          ? db
              .from("receivables")
              .select(
                "id, title, total_cents, status, created_at, installments:receivable_installments(id, installment_number, due_date, original_amount_cents, amount_cents, final_amount_cents, status, pix_copy_paste)",
              )
              .eq("store_id", storeId)
              .in("debtor_id", candidateCustomerIds)
              .order("created_at", { ascending: false })
              .limit(30)
          : Promise.resolve({ data: [] }),
        proposalOrParts.length > 0
          ? db
              .from("travel_proposals")
              .select("id, title, destination_city, public_token, pricing, status, created_at")
              .eq("store_id", storeId)
              .eq("is_hidden", false)
              .or(proposalOrParts.join(","))
              .order("updated_at", { ascending: false })
              .limit(20)
          : Promise.resolve({ data: [] }),
        resolvedUserId
          ? db
              .from("store_support_tickets")
              .select("id, customer_id, customer_phone, resolution_notes")
              .eq("store_id", storeId)
              .eq("customer_id", resolvedUserId)
              .order("created_at", { ascending: false })
              .limit(50)
          : Promise.resolve({ data: [] }),
        resolvedClientCode || resolvedPhoneVariants.size > 0
          ? db
              .from("store_support_tickets")
              .select("id, customer_id, customer_phone, resolution_notes")
              .eq("store_id", storeId)
              .order("created_at", { ascending: false })
              .limit(100)
          : Promise.resolve({ data: [] }),
      ]);

      const supportTicketMap = new Map<string, any>();
      for (const tRow of [
        ...(byCustomerSupportTicketsRes?.data || []),
        ...(scopedMetaSupportTicketsRes?.data || []),
      ]) {
        if (tRow?.id && !supportTicketMap.has(String(tRow.id))) {
          supportTicketMap.set(String(tRow.id), tRow);
        }
      }
      let supportTicketsCount = 0;
      for (const tRow of supportTicketMap.values()) {
        if (resolvedUserId && tRow.customer_id === resolvedUserId) {
          supportTicketsCount += 1;
          continue;
        }
        const meta =
          typeof tRow.resolution_notes === "string" && tRow.resolution_notes.startsWith("{")
            ? parseSafeJson<Record<string, any>>(tRow.resolution_notes, {})
            : {};
        if (
          resolvedClientCode &&
          typeof meta.client_code === "string" &&
          meta.client_code.trim().toUpperCase() === resolvedClientCode.trim().toUpperCase()
        ) {
          supportTicketsCount += 1;
          continue;
        }
        const metaPhoneDigits = sanitizePhoneDigits(meta.customer_phone || tRow.customer_phone);
        if (metaPhoneDigits && resolvedPhoneVariants.has(metaPhoneDigits)) {
          supportTicketsCount += 1;
        }
      }

      const orderMap = new Map<string, any>();
      for (const o of ordersRes.data || []) {
        if (o?.id) orderMap.set(String(o.id), o);
      }
      for (const o of fallbackOrdersRes.data || []) {
        if (!o?.id || orderMap.has(String(o.id))) continue;
        const snap = (o.customer_snapshot && typeof o.customer_snapshot === "object" ? o.customer_snapshot : {}) as Record<string, any>;
        const snapDigits = sanitizePhoneDigits(snap.phone || snap.whatsapp || snap.telefone);
        const snapEmail = sanitizeRealCustomerEmail(snap.email);
        const phoneMatches = Boolean(snapDigits && resolvedPhoneVariants.has(snapDigits));
        const emailMatches = Boolean(resolvedUserEmail && snapEmail && snapEmail === resolvedUserEmail);
        if (phoneMatches || emailMatches) {
          orderMap.set(String(o.id), o);
        }
      }

      const orders = Array.from(orderMap.values()).map((o: any) => {
        const items = Array.isArray(o.order_items) ? o.order_items : [];
        return {
          id: String(o.id),
          order_number: o.order_number || null,
          public_token: o.public_token || null,
          status: o.status || "pending",
          total_cents: Number(o.total_cents || 0),
          created_at: o.created_at,
          shipping_method: o.shipping_method || null,
          items_count: items.length,
          first_item_title: items[0]?.product_title || null,
          is_rental: items.some((it: any) => it.item_type === "rental"),
          items: items.map((it: any) => ({
            id: String(it.id || Math.random()),
            product_title: String(it.product_title || "Item"),
            item_type: it.item_type || null,
          })),
        };
      });

      const appointments = (appointmentsRes.data || []).map((a: any) => ({
        id: String(a.id),
        service_title: a.booking_services?.title || "Agendamento",
        scheduled_at: a.scheduled_at,
        status: a.status || "pending",
        price_cents: a.booking_services?.price_cents ?? null,
        notes: a.notes || null,
      }));

      const rawTripsList = tripsRes.data || [];
      let storeVisasList: any[] = [];
      let storeDeparturesList: any[] = [];
      let storeChecklistList: any[] = [];
      if (rawTripsList.length > 0) {
        const [vRes, dRes] = await Promise.all([
          db.from("travel_visas").select("*").eq("store_id", storeId).order("created_at", { ascending: false }).limit(50),
          db.from("travel_departures_kanban").select("*").eq("store_id", storeId).order("created_at", { ascending: false }).limit(50),
        ]);
        storeVisasList = vRes.data || [];
        storeDeparturesList = dRes.data || [];
        const depIds = storeDeparturesList.map((d: any) => d.id).filter(Boolean);
        if (depIds.length > 0) {
          const { data: chkData } = await db
            .from("boarding_checklist_items")
            .select("*")
            .eq("store_id", storeId)
            .in("departure_id", depIds)
            .order("sort_order", { ascending: true });
          storeChecklistList = chkData || [];
        }
      }

      const trips = [
        ...rawTripsList.map((t: any) => {
          const tClient = String(t.client_name || "").trim().toLowerCase();
          const tDepDate = t.travel_start_date ? String(t.travel_start_date).slice(0, 10) : "";
          const matchedVisas = storeVisasList.filter((v: any) => {
            const vNotes = String(v.notes || "");
            const vName = String(v.client_name || "").trim().toLowerCase();
            return (t.trip_number && vNotes.includes(t.trip_number)) || (t.id && vNotes.includes(t.id)) || (tClient && vName === tClient);
          });
          const matchedDep =
            storeDeparturesList.find(
              (d: any) =>
                d.trip_id === t.id ||
                (tClient && String(d.client_name || "").trim().toLowerCase() === tClient && (!tDepDate || String(d.departure_date || "").slice(0, 10) === tDepDate)),
            ) || null;
          const matchedChk = matchedDep ? storeChecklistList.filter((c: any) => c.departure_id === matchedDep.id) : [];
          const publicToken = t.portal_content?.public_token || null;
          const releasedIdSet = new Set<string>(
            Array.isArray(t.portal_content?.released_voucher_ids)
              ? t.portal_content.released_voucher_ids.map((vid: any) => String(vid))
              : [],
          );
          const allVouchers = [
            ...(Array.isArray(t.tourism_vouchers) ? t.tourism_vouchers : []),
            ...(Array.isArray(t.travel_vouchers)
              ? t.travel_vouchers.map((sv: any) => ({
                  id: sv.id,
                  public_token: sv.qr_code_hash || sv.voucher_number || sv.id,
                  voucher_code: sv.voucher_number,
                  title: sv.title,
                  status: sv.status,
                  is_released_to_client: sv.is_released_to_client === true,
                }))
              : []),
          ].filter(
            (v: any) =>
              v?.is_released_to_client === true || releasedIdSet.has(String(v?.id || "")),
          );
          return {
            id: String(t.id),
            title: t.title || t.destination_city || "Viagem",
            destination: t.destination_city || null,
            locator_code: t.trip_number || null,
            departure_date: t.travel_start_date || null,
            return_date: t.travel_end_date || null,
            status: t.status || "active",
            voucher_url: allVouchers[0]?.public_token
              ? `/voucher/${allVouchers[0].public_token}`
              : null,
            portal_url: publicToken ? `/viajante/viagem/${t.id}?token=${publicToken}` : `/viajante/viagem/${t.id}`,
            portal_token: publicToken,
            vouchers: allVouchers,
            boletos: Array.isArray(t.travel_trip_installment_boletos) ? t.travel_trip_installment_boletos : [],
            visas: matchedVisas,
            boarding_card: matchedDep,
            boarding_checklist: matchedChk,
            total_cents: t.total_cents ?? null,
            operator_name: t.operator_name || null,
            cover_image_url: t.cover_image_url || null,
            flights: Array.isArray(t.flights) ? t.flights : [],
            hotels: Array.isArray(t.hotels) ? t.hotels : [],
            transfers: Array.isArray(t.transfers) ? t.transfers : [],
            tours: Array.isArray(t.tours) ? t.tours : [],
            itinerary: Array.isArray(t.itinerary) ? t.itinerary : [],
            tariff_rules: t.tariff_rules || null,
            financial_details: t.financial_details || null,
            portal_content: t.portal_content || null,
            official_documents: Array.isArray(t.travel_trip_official_documents)
              ? t.travel_trip_official_documents.filter((d: any) => d.is_visible_to_client !== false)
              : [],
            flight_changes: Array.isArray(t.travel_flight_change_cases) ? t.travel_flight_change_cases : [],
          };
        }),
        ...(inquiriesRes.data || []).map((inq: any) => ({
          id: String(inq.id),
          title: inq.tourism_experiences?.title || "Reserva Turística",
          destination: inq.tourism_experiences?.location || null,
          locator_code: inq.voucher_code || null,
          departure_date: inq.desired_date || null,
          return_date: null,
          status: inq.status || "pending",
          voucher_url: inq.voucher_code ? `/voucher/${inq.voucher_code}` : null,
          total_cents: inq.total_price_cents ?? null,
          cover_image_url: null,
        })),
      ];

      const tickets = (ticketsRes.data || []).map((tk: any) => ({
        id: String(tk.id),
        event_id: String(tk.event_id),
        event_title: tk.event?.title || "Evento",
        event_date: tk.event?.event_date || null,
        location: tk.event?.location || null,
        lot_name: tk.lot?.name || null,
        qr_code_token: tk.human_code || tk.qr_hash || null,
        status: tk.status || "valid",
      }));

      const contractMap = new Map<string, any>();
      for (const env of envelopesRes.data || []) {
        const cv = Array.isArray((env as any).contract_version)
          ? (env as any).contract_version[0]
          : (env as any).contract_version;
        const ct = Array.isArray(cv?.contract) ? cv.contract[0] : cv?.contract;
        if (ct?.store_id !== storeId) continue;
        const key = String(ct?.id || env.id);
        contractMap.set(key, {
          id: String(env.id),
          title: ct?.title || "Contrato",
          status: env.status || "pending",
          public_token: env.signing_token || null,
          signed_at: env.signed_at || null,
          created_at: env.created_at,
          verification_code: ct?.verification_code || null,
        });
      }
      for (const ct of storeContractsRes.data || []) {
        const key = String(ct.id);
        if (!contractMap.has(key)) {
          contractMap.set(key, {
            id: key,
            title: ct.title || "Contrato",
            status: ct.status || "pending",
            public_token: null,
            signed_at: ct.status === "signed" ? ct.updated_at || null : null,
            created_at: ct.created_at,
            verification_code: ct.verification_code || null,
          });
        }
      }
      const contracts = Array.from(contractMap.values());

      const receivables = (receivablesRes.data || []).map((r: any) => {
        const insts = Array.isArray(r.installments) ? r.installments : [];
        const remainingCents = insts
          .filter((inst: any) => inst.status !== "paid")
          .reduce(
            (sum: number, inst: any) =>
              sum + Number(inst.final_amount_cents || inst.original_amount_cents || inst.amount_cents || 0),
            0,
          );
        return {
          id: String(r.id),
          title: r.title || "Parcelamento",
          total_amount_cents: Number(r.total_amount_cents || 0),
          remaining_cents: remainingCents,
          status: r.status || "active",
          created_at: r.created_at,
          installments: insts.map((inst: any) => ({
            id: String(inst.id),
            installment_number: Number(inst.installment_number || 1),
            due_date: inst.due_date,
            amount_cents: Number(inst.final_amount_cents || inst.original_amount_cents || inst.amount_cents || 0),
            status: inst.status || "pending",
            pix_copy_paste: inst.pix_copy_paste || null,
          })),
        };
      });

      const proposals = (proposalsRes.data || []).map((p: any) => {
        const pr = (p.pricing && typeof p.pricing === "object" ? p.pricing : {}) as Record<string, any>;
        const totalCents = Number(pr.total_price_cents ?? pr.total_cents ?? 0) || 0;
        return {
          id: String(p.id),
          title: p.title || p.destination_city || "Proposta",
          destination: p.destination_city || null,
          total_cents: totalCents,
          status: p.status || "draft",
          public_token: typeof p.public_token === "string" && p.public_token.trim() ? p.public_token.trim() : null,
          created_at: p.created_at,
        };
      });

      let staffRole: string | null = null;
      let assignedPriceTable: { id: string; name: string; base_discount_percentage: number } | null = null;
      let corporateAgencyApproved = false;
      let corporateAccount: ClientStorePortalSummaryDTO["corporateAccount"] = null;
      let clientProfile: ClientStorePortalSummaryDTO["profile"] = null;

      try {
        const { data: capRow } = await db
          .from("agency_corporate_travel_capability")
          .select("status")
          .eq("store_id", storeId)
          .maybeSingle();
        corporateAgencyApproved = capRow?.status === "approved";
      } catch (err) {
        logSystemError({
          route: "branded-app/getClientStorePortalSummaryFn",
          operation: "check_corporate_capability",
          error: err,
          payload: { storeId },
          severity: "warn",
        });
        corporateAgencyApproved = false;
      }

      if (resolvedUserId) {
        const [memberRes, assignmentRes, fullProfRes, crmRowRes] = await Promise.all([
          authMode === "account"
            ? db
                .from("workspace_members")
                .select("role")
                .eq("store_id", storeId)
                .eq("profile_id", resolvedUserId)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          db
            .from("customer_price_table_assignments")
            .select("price_table_id, price_tables(id, name, base_discount_percentage, active, valid_until)")
            .eq("customer_id", resolvedUserId)
            .eq("store_id", storeId)
            .maybeSingle(),
          db
            .from("profiles")
            .select("id, full_name, phone, cpf, birth_date, city, state, avatar_url")
            .eq("id", resolvedUserId)
            .maybeSingle(),
          resolvedCrmCustomerId
            ? db.from("customers_crm").select("id, custom_fields").eq("id", resolvedCrmCustomerId).eq("store_id", storeId).maybeSingle()
            : db.from("customers_crm").select("id, custom_fields").eq("store_id", storeId).eq("profile_id", resolvedUserId).maybeSingle(),
        ]);

        if (authMode === "account" && memberRes.data?.role) {
          staffRole = memberRes.data.role;
        }

        const table = assignmentRes.data?.price_tables as any;
        if (table && table.active && (!table.valid_until || new Date(table.valid_until) >= new Date())) {
          assignedPriceTable = {
            id: table.id,
            name: table.name,
            base_discount_percentage: Number(table.base_discount_percentage || 0),
          };
        }

        const fp = fullProfRes.data as any;
        const crmMeta = ((crmRowRes.data as any)?.custom_fields && typeof (crmRowRes.data as any).custom_fields === "object"
          ? (crmRowRes.data as any).custom_fields
          : {}) as Record<string, any>;
        const rawDocs = Array.isArray(crmMeta.app_documents) ? crmMeta.app_documents : [];

        const travelerSheet =
          crmMeta.traveler_sheet && typeof crmMeta.traveler_sheet === "object"
            ? (crmMeta.traveler_sheet as Record<string, any>)
            : {};
        clientProfile = {
          id: fp?.id || resolvedUserId,
          full_name: fp?.full_name || resolvedUserName || null,
          email: resolvedUserEmail || null,
          phone: fp?.phone || resolvedPhoneDigits || null,
          cpf: fp?.cpf || travelerSheet.cpf || null,
          birth_date: fp?.birth_date || travelerSheet.birth_date || null,
          city: fp?.city || travelerSheet.city || null,
          state: fp?.state || travelerSheet.state || null,
          avatar_url: fp?.avatar_url || null,
          passport_number: travelerSheet.passport_number || null,
          passport_expiry: travelerSheet.passport_expiry || null,
          address_zip: travelerSheet.address_zip || null,
          address_street: travelerSheet.address_street || null,
          address_number: travelerSheet.address_number || null,
          address_neighborhood: travelerSheet.address_neighborhood || null,
          documents: rawDocs.map((d: any) => ({
            id: String(d.id || ""),
            title: String(d.title || "Documento"),
            doc_type: String(d.doc_type || "other"),
            file_url: String(d.file_url || ""),
            status: String(d.status || "submitted"),
            created_at: String(d.created_at || new Date().toISOString()),
          })),
        };

        if (corporateAgencyApproved && authMode === "account") {
          try {
            const { data: corpMembership } = await db
              .from("corporate_travel_members")
              .select(
                "role, account:corporate_travel_accounts(id, company_id, status, agency_id, company:stores!corporate_travel_accounts_company_id_fkey(id, name, cnpj))",
              )
              .eq("profile_id", resolvedUserId)
              .limit(10);
            const matched = (corpMembership || []).find((m: any) => {
              const acct = Array.isArray(m?.account) ? m.account[0] : m?.account;
              return acct?.agency_id === storeId && acct?.status === "active";
            });
            const matchedAcct = Array.isArray(matched?.account) ? matched.account[0] : matched?.account;
            if (matchedAcct) {
              const companyStore = Array.isArray(matchedAcct.company)
                ? matchedAcct.company[0]
                : matchedAcct.company;
              corporateAccount = {
                id: String(matchedAcct.id),
                company_id: matchedAcct.company_id || companyStore?.id || null,
                company_name: String(
                  companyStore?.name || (matchedAcct as any).company_name || "Empresa Corporativa",
                ),
                cnpj: companyStore?.cnpj || (matchedAcct as any).cnpj || null,
                status: String(matchedAcct.status || "active"),
                role: matched?.role || "TRAVELER",
              };
            }
          } catch (err) {
            logSystemError({
              route: "branded-app/getClientStorePortalSummaryFn",
              operation: "resolve_corporate_account",
              error: err,
              payload: { storeId, userId: resolvedUserId },
              severity: "warn",
            });
          }
        }
      } else if (resolvedCrmCustomerId) {
        const { data: crmRow } = await db
          .from("customers_crm")
          .select("id, full_name, email, phone, custom_fields")
          .eq("id", resolvedCrmCustomerId)
          .eq("store_id", storeId)
          .maybeSingle();
        const crmMeta = ((crmRow as any)?.custom_fields && typeof (crmRow as any).custom_fields === "object"
          ? (crmRow as any).custom_fields
          : {}) as Record<string, any>;
        const rawDocs = Array.isArray(crmMeta.app_documents) ? crmMeta.app_documents : [];
        const travelerSheet =
          crmMeta.traveler_sheet && typeof crmMeta.traveler_sheet === "object"
            ? (crmMeta.traveler_sheet as Record<string, any>)
            : {};
        clientProfile = {
          id: null,
          full_name: crmRow?.full_name || resolvedUserName || null,
          email: crmRow?.email || resolvedUserEmail || null,
          phone: crmRow?.phone || resolvedPhoneDigits || null,
          cpf: travelerSheet.cpf || null,
          birth_date: travelerSheet.birth_date || null,
          city: travelerSheet.city || null,
          state: travelerSheet.state || null,
          avatar_url: null,
          passport_number: travelerSheet.passport_number || null,
          passport_expiry: travelerSheet.passport_expiry || null,
          address_zip: travelerSheet.address_zip || null,
          address_street: travelerSheet.address_street || null,
          address_number: travelerSheet.address_number || null,
          address_neighborhood: travelerSheet.address_neighborhood || null,
          documents: rawDocs.map((d: any) => ({
            id: String(d.id || ""),
            title: String(d.title || "Documento"),
            doc_type: String(d.doc_type || "other"),
            file_url: String(d.file_url || ""),
            status: String(d.status || "submitted"),
            created_at: String(d.created_at || new Date().toISOString()),
          })),
        };
      }

      return {
        authenticated: true,
        authMode,
        clientCode: resolvedClientCode,
        userId: resolvedUserId,
        userEmail: resolvedUserEmail,
        userName: resolvedUserName || profileRes.data?.full_name || null,
        staffRole,
        support_tickets_count: supportTicketsCount,
        assignedPriceTable,
        storeId,
        orders,
        appointments,
        trips,
        proposals,
        tickets,
        contracts,
        receivables,
        profile: clientProfile,
        corporateAgencyApproved,
        corporateAccount,
      };
    } catch (err) {
      console.error("[branded-app.functions] getClientStorePortalSummaryFn error:", err);
      return emptyResponse(false);
    }
  });

export interface IssueCustomerAppTokenInput {
  storeId: string;
  customerId?: string | null;
  crmCustomerId?: string | null;
  leadId?: string | null;
  threadId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerDocument?: string | null;
  customerEmail?: string | null;
  clientCode?: string | null;
  originHint?: string | null;
  regenerate?: boolean;
  createdBy?: string | null;
}

export async function issueOrReuseCustomerAppTokenInternal(
  db: any,
  input: IssueCustomerAppTokenInput,
): Promise<(CustomerAppMagicAccessDTO & { success: boolean }) | null> {
  const { data: storeRow, error: storeErr } = await db
    .from("stores")
    .select("id, slug, custom_domain, settings")
    .eq("id", input.storeId)
    .maybeSingle();

  if (storeErr || !storeRow?.slug) {
    return null;
  }

  const cleanPhoneDigits = sanitizeRealPhoneDigits(input.customerPhone);
  const cleanEmail = sanitizeRealCustomerEmail(input.customerEmail);
  const cleanDocumentDigits = sanitizePhoneDigits(input.customerDocument) || null;
  const crmCustomerId = input.crmCustomerId || null;
  const customerId =
    input.customerId && input.customerId !== crmCustomerId ? input.customerId : null;
  const leadId = input.leadId || null;
  const threadId = input.threadId || null;
  const customerName = input.customerName?.trim() || null;

  const insertPayload = {
    store_id: input.storeId,
    customer_id: customerId,
    crm_customer_id: crmCustomerId,
    lead_id: leadId,
    thread_id: threadId,
    customer_name: customerName,
    customer_phone: cleanPhoneDigits ? `+${cleanPhoneDigits}` : null,
    customer_phone_digits: cleanPhoneDigits,
    customer_document: cleanDocumentDigits,
    customer_email: cleanEmail,
    client_code: "",
    magic_token: "",
    is_active: true,
    expires_at: "",
    created_by: input.createdBy || null,
  };

  const safeCustomerId = safePostgrestScalar(customerId);
  const safeCrmCustomerId = safePostgrestScalar(crmCustomerId);
  const safeLeadId = safePostgrestScalar(leadId);
  const safeThreadId = safePostgrestScalar(threadId);
  const matchOrParts: string[] = [];
  if (safeCustomerId) matchOrParts.push(`customer_id.eq.${safeCustomerId}`);
  if (safeCrmCustomerId) matchOrParts.push(`crm_customer_id.eq.${safeCrmCustomerId}`);
  if (safeLeadId) matchOrParts.push(`lead_id.eq.${safeLeadId}`);
  if (cleanPhoneDigits) {
    matchOrParts.push(`customer_phone_digits.eq.${cleanPhoneDigits}`);
  }
  if (safeThreadId && matchOrParts.length === 0) {
    matchOrParts.push(`thread_id.eq.${safeThreadId}`);
  }

  const nowIso = new Date().toISOString();
  const storeSettings = (storeRow.settings || {}) as Record<string, any>;
  const hostInput = {
    slug: storeRow.slug,
    customDomain: storeRow.custom_domain || null,
    customDomainStatus: storeSettings.custom_domain_status || null,
    fallbackOrigin: input.originHint || "https://waesy.com.br",
  };

  if (!input.regenerate && matchOrParts.length > 0) {
    const { data: existingToken } = await db
      .from("store_app_client_tokens")
      .select(
        "id, client_code, magic_token, expires_at, last_accessed_at, access_count, customer_name, customer_phone_digits, customer_email",
      )
      .eq("store_id", input.storeId)
      .eq("is_active", true)
      .is("revoked_at", null)
      .gt("expires_at", nowIso)
      .or(matchOrParts.join(","))
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingToken?.magic_token) {
      return {
        success: true,
        app_url: buildBrandedAppBaseUrl(hostInput),
        portal_url: buildBrandedClientPortalUrl({
          ...hostInput,
          magicToken: existingToken.magic_token,
          clientCode: existingToken.client_code,
        }),
        client_code: existingToken.client_code,
        magic_token: existingToken.magic_token,
        expires_at: existingToken.expires_at,
        last_accessed_at: existingToken.last_accessed_at || null,
        access_count: Number(existingToken.access_count || 0),
        has_active_token: true,
      };
    }
  }

  if (input.regenerate && matchOrParts.length > 0) {
    await db
      .from("store_app_client_tokens")
      .update({
        is_active: false,
        revoked_at: nowIso,
        updated_at: nowIso,
      })
      .eq("store_id", input.storeId)
      .eq("is_active", true)
      .is("revoked_at", null)
      .or(matchOrParts.join(","));
  }

  let candidateCode = deriveBaseClientCode({
    clientCode: input.clientCode,
    customerId,
    crmCustomerId,
    phoneDigits: cleanPhoneDigits,
    leadId,
    threadId,
  });

  const { data: conflictingCode } = await db
    .from("store_app_client_tokens")
    .select("id, customer_id, crm_customer_id, lead_id, customer_phone_digits")
    .eq("store_id", input.storeId)
    .eq("client_code", candidateCode)
    .eq("is_active", true)
    .is("revoked_at", null)
    .limit(1)
    .maybeSingle();

  const isDifferentCustomer =
    conflictingCode &&
    !(
      (customerId && conflictingCode.customer_id === customerId) ||
      (crmCustomerId && conflictingCode.crm_customer_id === crmCustomerId) ||
      (leadId && conflictingCode.lead_id === leadId) ||
      (cleanPhoneDigits && conflictingCode.customer_phone_digits === cleanPhoneDigits)
    );

  if (isDifferentCustomer) {
    const randSuffix = createCryptoMagicToken().slice(-4).toUpperCase();
    candidateCode = `${candidateCode}-${randSuffix}`;
  }

  const magicToken = createCryptoMagicToken();
  const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

  const finalInsertPayload = {
    ...insertPayload,
    client_code: candidateCode,
    magic_token: magicToken,
    expires_at: expiresAt,
  };

  let { data: created, error: insErr } = await db
    .from("store_app_client_tokens")
    .insert(finalInsertPayload)
    .select("client_code, magic_token, expires_at")
    .single();

  // Recuperação resiliente caso UUID de perfil/crm/lead/thread não exista na tabela referenciada (23503)
  if (insErr && String(insErr.code || "") === "23503") {
    const retryRes = await db
      .from("store_app_client_tokens")
      .insert({
        ...finalInsertPayload,
        customer_id: null,
        crm_customer_id: null,
        lead_id: null,
        thread_id: null,
        created_by: null,
      })
      .select("client_code, magic_token, expires_at")
      .single();
    created = retryRes.data;
    insErr = retryRes.error;
  }

  if (insErr || !created) {
    return null;
  }

  return {
    success: true,
    app_url: buildBrandedAppBaseUrl(hostInput),
    portal_url: buildBrandedClientPortalUrl({
      ...hostInput,
      magicToken: created.magic_token,
      clientCode: created.client_code,
    }),
    client_code: created.client_code,
    magic_token: created.magic_token,
    expires_at: created.expires_at,
    last_accessed_at: null,
    access_count: 0,
    has_active_token: true,
  };
}

export const generateCustomerAppMagicAccessFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional().nullable(),
      customerId: z.string().uuid().optional().nullable(),
      crmCustomerId: z.string().uuid().optional().nullable(),
      leadId: z.string().uuid().optional().nullable(),
      threadId: z.string().uuid().optional().nullable(),
      customerName: z.string().max(180).optional().nullable(),
      customerPhone: z.string().max(40).optional().nullable(),
      customerDocument: z.string().max(40).optional().nullable(),
      customerEmail: z.string().max(180).optional().nullable(),
      clientCode: z.string().max(40).optional().nullable(),
      originHint: z.string().max(200).optional().nullable(),
      regenerate: z.boolean().optional().default(false),
    }),
  )
  .handler(async ({ data }): Promise<CustomerAppMagicAccessDTO & { success: boolean }> => {
    const identity = await getServerIdentity();
    const resolvedStoreId = data.storeId || identity?.store_id;
    assertStoreAccess(identity, STAFF_PORTAL_ROLES, resolvedStoreId || undefined);
    if (!resolvedStoreId) {
      throw new Error("Loja não identificada para gerar o acesso do cliente.");
    }

    const db = getServerClient();
    const { resolveC360Entitlements } = await import("@/lib/atendimento/c360-entitlements");
    const { data: storeGov } = await db
      .from("stores")
      .select("id, is_platform_root, plan_tier, subscription_tier, subscription_status, trial_ends_at, billing_cycle, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, quota_overrides, settings")
      .eq("id", resolvedStoreId)
      .maybeSingle();
    if (!resolveC360Entitlements(storeGov).modules.brandedApp) {
      throw new Error("O App do Cliente não está incluído no plano atual. Ative o módulo para gerar links de acesso.");
    }
    const issued = await issueOrReuseCustomerAppTokenInternal(db, {
      storeId: resolvedStoreId,
      customerId: data.customerId || null,
      crmCustomerId: data.crmCustomerId || null,
      leadId: data.leadId || null,
      threadId: data.threadId || null,
      customerName: data.customerName || null,
      customerPhone: data.customerPhone || null,
      customerDocument: data.customerDocument || null,
      customerEmail: data.customerEmail || null,
      clientCode: data.clientCode || null,
      originHint: data.originHint || null,
      regenerate: Boolean(data.regenerate),
      createdBy: identity?.id || null,
    });

    if (!issued) {
      throw new Error("Não foi possível gerar o código e link mágico de acesso ao App Oficial.");
    }
    return issued;
  });

export const revokeCustomerAppMagicAccessFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional().nullable(),
      customerId: z.string().uuid().optional().nullable(),
      crmCustomerId: z.string().uuid().optional().nullable(),
      leadId: z.string().uuid().optional().nullable(),
      threadId: z.string().uuid().optional().nullable(),
      customerPhone: z.string().max(40).optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const resolvedStoreId = data.storeId || identity?.store_id;
    assertStoreAccess(identity, STAFF_PORTAL_ROLES, resolvedStoreId || undefined);
    if (!resolvedStoreId) {
      throw new Error("Loja não identificada para revogar acesso.");
    }

    const cleanPhoneDigits = sanitizeRealPhoneDigits(data.customerPhone);
    const safeCid = safePostgrestScalar(data.customerId);
    const safeCrmId = safePostgrestScalar(data.crmCustomerId);
    const safeLid = safePostgrestScalar(data.leadId);
    const safeTid = safePostgrestScalar(data.threadId);
    const matchOrParts: string[] = [];
    if (safeCid) matchOrParts.push(`customer_id.eq.${safeCid}`);
    if (safeCrmId) matchOrParts.push(`crm_customer_id.eq.${safeCrmId}`);
    if (safeLid) matchOrParts.push(`lead_id.eq.${safeLid}`);
    if (cleanPhoneDigits) matchOrParts.push(`customer_phone_digits.eq.${cleanPhoneDigits}`);
    if (safeTid && matchOrParts.length === 0) matchOrParts.push(`thread_id.eq.${safeTid}`);

    if (matchOrParts.length === 0) {
      throw new Error("Identificador do cliente obrigatório para revogar acesso.");
    }

    const db = getServerClient();
    const nowIso = new Date().toISOString();
    await db
      .from("store_app_client_tokens")
      .update({
        is_active: false,
        revoked_at: nowIso,
        updated_at: nowIso,
      })
      .eq("store_id", resolvedStoreId)
      .eq("is_active", true)
      .is("revoked_at", null)
      .or(matchOrParts.join(","));

    return { success: true };
  });

export const unlockClientStorePortalByCodeFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      clientCodeOrToken: z.string().trim().min(4).max(240),
      verificationFactor: z.string().trim().max(120).optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const rawCode = data.clientCodeOrToken.trim();
    const verificationRaw = String(data.verificationFactor || "").trim();
    const nowIso = new Date().toISOString();

    // 1. Token mágico completo (wca_...) -> autentica direto no tenant
    if (rawCode.startsWith("wca_") || rawCode.length >= 28) {
      const tokenRow = await resolveScopedClientPortalToken(db, data.storeId, rawCode);
      if (!tokenRow) {
        throw new Error("Link mágico inválido ou expirado para esta empresa.");
      }

      await db
        .from("store_app_client_tokens")
        .update({
          last_accessed_at: nowIso,
          access_count: Number(tokenRow.access_count || 0) + 1,
          updated_at: nowIso,
        })
        .eq("id", tokenRow.id);

      return {
        success: true,
        magicToken: tokenRow.magic_token,
        clientCode: tokenRow.client_code,
        customerName: tokenRow.customer_name || null,
      };
    }

    // 2. Código curto (#CLI-XXXX) -> exige segundo fator (WhatsApp, CPF ou E-mail) anti-enumeração
    const normalizedCode = normalizeClientAccessCode(rawCode);
    const verificationDigits = sanitizePhoneDigits(verificationRaw);
    const verificationEmail = sanitizeRealCustomerEmail(verificationRaw);

    if (
      !normalizedCode ||
      (verificationDigits.length < 4 && !verificationEmail)
    ) {
      throw new Error(
        "Informe o Código do Cliente e os 4 últimos dígitos do seu WhatsApp, CPF ou e-mail cadastrado.",
      );
    }

    const { data: candidates } = await db
      .from("store_app_client_tokens")
      .select(
        "id, store_id, customer_id, crm_customer_id, customer_name, customer_phone_digits, customer_document, customer_email, client_code, magic_token, access_count",
      )
      .eq("store_id", data.storeId)
      .eq("client_code", normalizedCode)
      .eq("is_active", true)
      .is("revoked_at", null)
      .gt("expires_at", nowIso)
      .limit(10);

    let matchedRow: any = null;
    for (const row of candidates || []) {
      const phoneDigits = sanitizePhoneDigits(row.customer_phone_digits);
      const docDigits = sanitizePhoneDigits(row.customer_document);
      const rowEmail = sanitizeRealCustomerEmail(row.customer_email);

      const phoneMatch =
        verificationDigits.length >= 4 &&
        phoneDigits.length >= 4 &&
        (phoneDigits.endsWith(verificationDigits) ||
          verificationDigits.endsWith(phoneDigits.slice(-8)));
      const docMatch =
        verificationDigits.length >= 4 &&
        docDigits.length >= 4 &&
        (docDigits.endsWith(verificationDigits) || docDigits === verificationDigits);
      const emailMatch = Boolean(verificationEmail && rowEmail && rowEmail === verificationEmail);

      if (phoneMatch || docMatch || emailMatch) {
        matchedRow = row;
        break;
      }

      // Enriquecimento defensivo se CRM / profile tiver telefone/CPF/email não copiado no token
      if (!matchedRow && (row.customer_id || row.crm_customer_id)) {
        const lookupId = row.customer_id || row.crm_customer_id;
        const { data: crmRow } = await db
          .from("customers_crm")
          .select("phone, document, email")
          .eq("store_id", data.storeId)
          .eq("id", lookupId)
          .maybeSingle();
        if (crmRow) {
          const crmPhone = sanitizePhoneDigits(crmRow.phone);
          const crmDoc = sanitizePhoneDigits(crmRow.document);
          const crmEmail = sanitizeRealCustomerEmail(crmRow.email);
          if (
            (verificationDigits.length >= 4 &&
              crmPhone.length >= 4 &&
              crmPhone.endsWith(verificationDigits)) ||
            (verificationDigits.length >= 4 &&
              crmDoc.length >= 4 &&
              crmDoc.endsWith(verificationDigits)) ||
            (verificationEmail && crmEmail === verificationEmail)
          ) {
            matchedRow = row;
            break;
          }
        }
      }
    }

    if (!matchedRow) {
      throw new Error("Código do cliente ou dado de confirmação inválido/expirado para esta empresa.");
    }

    await db
      .from("store_app_client_tokens")
      .update({
        last_accessed_at: nowIso,
        access_count: Number(matchedRow.access_count || 0) + 1,
        updated_at: nowIso,
      })
      .eq("id", matchedRow.id);

    return {
      success: true,
      magicToken: matchedRow.magic_token,
      clientCode: matchedRow.client_code,
      customerName: matchedRow.customer_name || null,
    };
  });

export const getWorkspaceBrandedAppSetupFn = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const resolvedStoreId = data?.storeId || identity.store_id;
    assertStoreAccess(identity, MANAGER_ROLES, resolvedStoreId);
    if (!resolvedStoreId) {
      throw new Error("Loja não identificada para configuração do App.");
    }
    const storeId: string = resolvedStoreId;

    const db = getServerClient();
    const nowIso = new Date().toISOString();
    const [
      storeRes,
      pwaRes,
      sectionsRes,
      categoriesRes,
      collectionsRes,
      formsRes,
      brandDnaRes,
      brandKitRes,
      productsPreviewRes,
      servicesPreviewRes,
      bookingResourcesPreviewRes,
      tourismPreviewRes,
      eventsPreviewRes,
      classifiedsPreviewRes,
      bannersPreviewRes,
      flyersPreviewRes,
      jobsPreviewRes,
      reviewsPreviewRes,
      postsPreviewRes,
      storiesPreviewRes,
      hotOffersPreviewRes,
      couponsPreviewRes,
      giftCardProductsPreviewRes,
      newsArticlesPreviewRes,
      magazineIssuesPreviewRes,
      nextMagazineIssuePreviewRes,
      subscriptionPlansPreviewRes,
      sponsorsPreviewRes,
    ] = await Promise.all([
      db
        .from("stores")
        .select(
          "id, name, slug, description, phone, email, address, city, state, cnpj, logo_url, banner_url, primary_niche_id, waesy_marketplace_enabled, publish_to_marketplace, custom_domain, ai_knowledge_base, ai_sales_agent_enabled, payment_instructions, pix_key, seo_title, seo_description, seo_keywords, settings",
        )
        .eq("id", storeId)
        .single(),
      db.from("store_pwa_configs").select("*").eq("store_id", storeId).maybeSingle(),
      db
        .from("store_page_sections")
        .select("*")
        .eq("store_id", storeId)
        .order("section_order", { ascending: true }),
      db.from("categories").select("id, name, slug, cover_url").eq("store_id", storeId).eq("status", "active").order("name", { ascending: true }),
      db
        .from("collections")
        .select("id, name, slug, description, cover_url, product_collections(product_id)")
        .eq("store_id", storeId)
        .order("name", { ascending: true }),
      db
        .from("lead_forms")
        .select(
          "id, store_id, title, slug, description, niche_id, headline, subheadline, submit_button_text, after_submit_action, whatsapp_target_phone, whatsapp_message_template, success_message, redirect_url, trigger_mode, quick_signup_enabled, status, views_count, submissions_count, created_at, updated_at, fields:lead_form_fields(*)",
        )
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("created_at", { ascending: false }),
      db.from("brand_dna_profiles").select("*").eq("store_id", storeId).maybeSingle(),
      db.from("brand_kits").select("*").eq("store_id", storeId).maybeSingle(),
      db
        .from("products")
        .select("id, title, slug, description, price_cents, compare_at_cents, attributes, product_media(url, sort_order), product_categories(category_id), product_collections(collection_id)", { count: "exact" })
        .eq("store_id", storeId)
        .in("status", ["published", "active"])
        .order("created_at", { ascending: false })
        .limit(8),
      db
        .from("booking_services")
        .select("id, title, description, duration_minutes, price_cents, image_url, category", { count: "exact" })
        .eq("store_id", storeId)
        .eq("status", "active")
        .limit(8),
      db
        .from("booking_resources")
        .select("id, name, resource_type, capacity, status")
        .eq("store_id", storeId)
        .eq("status", "active")
        .order("name", { ascending: true })
        .limit(12),
      db
        .from("tourism_experiences")
        .select("id, title, category, destination, location, price_cents, cover_url:cover_image_url, image_url", { count: "exact" })
        .eq("store_id", storeId)
        .eq("status", "active")
        .limit(8),
      db
        .from("events")
        .select("id, title, event_date, location, cover_image, is_free, price_min_cents", { count: "exact" })
        .eq("store_id", storeId)
        .eq("status", "published")
        .is("deleted_at", null)
        .limit(8),
      db
        .from("classifieds")
        .select("id, title, category, deal_type, price_cents, images, city", { count: "exact" })
        .eq("store_id", storeId)
        .eq("status", "active")
        .limit(8),
      db
        .from("banners")
        .select("*")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .limit(6),
      Promise.resolve(
        db
          .from("store_promotional_flyers")
          .select("*")
          .eq("store_id", storeId)
          .eq("status", "active")
          .order("created_at", { ascending: false })
          .limit(8),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("jobs")
          .select("id, title, description, contract_type, workplace_type, category, location, salary_display, salary_min_cents, status, created_at")
          .eq("store_id", storeId)
          .eq("status", "active")
          .order("created_at", { ascending: false })
          .limit(10),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("reviews")
          .select("id, rating, comment, reviewer_name, verified_purchase, source_channel, created_at, products(title)")
          .eq("store_id", storeId)
          .eq("status", "approved")
          .order("created_at", { ascending: false })
          .limit(12),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("posts")
          .select("*")
          .eq("author_store_id", storeId)
          .order("created_at", { ascending: false })
          .limit(10),
      ).catch(() => ({ data: [] })),
      db
        .from("stories")
        .select(
          "id, store_id, author_profile_id, creator_id, media_url, link_url, link_cta, story_kind, hot_offer_id, source_proposal_id, offer_badge_label, offer_price_cents, flame_style, duration_seconds, is_long_format, expires_at, created_at",
        )
        .eq("store_id", storeId)
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        .order("created_at", { ascending: false })
        .limit(10),
      db
        .from("hot_offers")
        .select("*")
        .eq("store_id", storeId)
        .eq("status", "active")
        .eq("is_published_in_app", true)
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        .order("created_at", { ascending: false })
        .limit(10),
      Promise.resolve(
        db
          .from("coupons")
          .select("id, code, discount_type, discount_value, min_order_cents, expires_at")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
          .order("created_at", { ascending: false })
          .limit(12),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("gift_card_products")
          .select("id, store_id, name, slug, headline, description, min_amount_wz, max_amount_wz, fixed_denominations_wz, allow_custom_amount")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .limit(12),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("news_articles")
          .select(
            "id, store_id, author_profile_id, author_name, title, slug, kicker, subtitle, content_sections, cover_media_url, cover_media_type, category, tags, city, state, reading_time_minutes, views_count, status, editorial_stage, is_members_only, published_at, created_at",
          )
          .eq("store_id", storeId)
          .eq("status", "published")
          .order("published_at", { ascending: false })
          .limit(20),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("magazine_issues")
          .select("*, magazine_issue_articles(id)")
          .eq("store_id", storeId)
          .eq("status", "published")
          .order("year", { ascending: false })
          .order("month", { ascending: false })
          .order("edition_number", { ascending: false })
          .limit(12),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("magazine_issues")
          .select("id, store_id, edition_number, month, year, title, subtitle, slug, cover_image_url, teaser_headline, teaser_description, scheduled_publish_at, is_subscribers_only, status")
          .eq("store_id", storeId)
          .eq("is_next_issue_promo", true)
          .eq("status", "published")
          .order("scheduled_publish_at", { ascending: true })
          .limit(1)
          .maybeSingle(),
      ).catch(() => ({ data: null })),
      Promise.resolve(
        db
          .from("news_subscription_plans")
          .select("*")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .order("price_cents", { ascending: true }),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("sponsors")
          .select("id, store_id, name, logo_url, banner_url, link_url, cta_label, placement_zone, priority_weight, active, starts_at, ends_at, category, tagline")
          .eq("store_id", storeId)
          .eq("active", true)
          .order("priority_weight", { ascending: false })
          .limit(20),
      ).catch(() => ({ data: [] })),
    ]);

    const brandKit = buildBrandKitSummary(brandDnaRes.data, brandKitRes.data);

    const store = storeRes.data as any;
    const settings = (store?.settings || {}) as Record<string, any>;
    const inferredNiche =
      store?.primary_niche_id || settings.primary_niche_id || settings.niche || settings.category || "standard_catalog";
    const defaultTemplate = resolveBrandedAppTemplateForNiche(inferredNiche);
    const pwa = pwaRes.data as any;

    const templateId: BrandedAppTemplateId = (pwa?.template_id as BrandedAppTemplateId) || defaultTemplate;
    const nicheFeatures: BrandedAppNicheFeatures = {
      enableApiQuoter: templateId === "tourism_cvc",
      enableCorporateTravel: templateId === "tourism_cvc",
      enableClientPortal: true,
      enableInstallPrompt: true,
      ...((pwa?.niche_features || {}) as BrandedAppNicheFeatures),
    };

    const appConfig: BrandedAppConfigDTO = {
      id: pwa?.id,
      store_id: storeId,
      app_name: pwa?.app_name || store?.name || "Meu App Oficial",
      short_name: pwa?.short_name || (store?.name || "App").slice(0, 16),
      description: pwa?.description || store?.description || null,
      template_id: templateId,
      is_app_enabled: pwa?.is_app_enabled !== false,
      is_published: pwa?.is_published !== false,
      theme_color:
        pwa?.theme_color || brandKit?.primaryColor || settings.primaryColor || TOKEN_HEX.neutral900,
      background_color:
        pwa?.background_color || brandKit?.backgroundColor || TOKEN_HEX.white,
      logo_square_url:
        pwa?.logo_square_url || brandKit?.iconUrl || brandKit?.mainLogoUrl || store?.logo_url || null,
      icon_192_url:
        pwa?.icon_192_url || brandKit?.iconUrl || brandKit?.mainLogoUrl || store?.logo_url || null,
      icon_512_url:
        pwa?.icon_512_url || brandKit?.iconUrl || brandKit?.mainLogoUrl || store?.logo_url || null,
      maskable_icon_512_url:
        pwa?.maskable_icon_512_url ||
        pwa?.icon_512_url ||
        brandKit?.iconUrl ||
        store?.logo_url ||
        null,
      cover_url: pwa?.cover_url || brandKit?.coverUrl || store?.banner_url || null,
      splash_image_url:
        pwa?.splash_image_url || brandKit?.iconUrl || brandKit?.mainLogoUrl || store?.logo_url || null,
      entry_animation: (pwa?.entry_animation || "pulse") as AppEntryAnimation,
      display_mode: pwa?.display_mode || "standalone",
      orientation: pwa?.orientation || "portrait",
      start_url: `/app/${store?.slug || storeId}?source=pwa`,
      custom_domain: pwa?.custom_domain || store?.custom_domain || null,
      custom_domain_status: pwa?.custom_domain_status || settings.custom_domain_status || null,
      omni_page_id: pwa?.omni_page_id || null,
      allow_customer_self_signup: pwa?.allow_customer_self_signup !== false,
      city_targeting_enabled: Boolean(pwa?.city_targeting_enabled),
      cache_version: Number(pwa?.cache_version || 1),
      navigation_tabs:
        Array.isArray(pwa?.navigation_tabs) && pwa.navigation_tabs.length > 0
          ? pwa.navigation_tabs
          : buildDefaultTabsForTemplate(templateId, nicheFeatures),
      niche_features: nicheFeatures,
      settings: (pwa?.settings || {}) as Record<string, any>,
      updated_at: pwa?.updated_at || null,
    };

    const sections: BrandedAppSectionDTO[] =
      Array.isArray(sectionsRes.data) && sectionsRes.data.length > 0
        ? sectionsRes.data.map(normalizeSectionRow)
        : buildDefaultSectionsForTemplate(storeId, templateId, nicheFeatures);

    const { loadPublicCmsCollectionsInternal: loadCmsPreview } = await import("@/services/cms-collections.functions");
    const cmsCollectionsPreview = await loadCmsPreview(db, storeId);

    const previewProducts = (productsPreviewRes.data || []).map((p: any) => {
      const media = Array.isArray(p.product_media)
        ? [...p.product_media].sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0))
        : [];
      const categoryIds = (p.product_categories || []).map((pc: any) => pc.category_id).filter(Boolean);
      const collectionIds = (p.product_collections || []).map((pc: any) => pc.collection_id).filter(Boolean);
      const attrs = (p.attributes && typeof p.attributes === "object" ? p.attributes : {}) as Record<string, any>;
      return {
        id: p.id,
        title: p.title,
        slug: p.slug,
        description: p.description,
        category_id: categoryIds[0] || attrs.category_id || null,
        categoryIds,
        collectionIds,
        is_featured: Boolean(attrs.is_featured || attrs.featured),
        priceCents: p.price_cents,
        price_cents: p.price_cents,
        compareAtCents: p.compare_at_cents,
        compare_at_cents: p.compare_at_cents,
        coverUrl: media[0]?.url || attrs.cover_url || null,
        image_url: media[0]?.url || attrs.cover_url || null,
      };
    });

    const mappedCollections: BrandedAppCollectionDTO[] = (collectionsRes.data || []).map((c: any) => ({
      id: String(c.id),
      name: String(c.name || ""),
      slug: String(c.slug || ""),
      description: c.description || null,
      cover_url: c.cover_url || null,
      product_ids: Array.isArray(c.product_collections)
        ? c.product_collections.map((pc: any) => String(pc.product_id)).filter(Boolean)
        : [],
    }));

    const mappedForms = (formsRes.data || []).map((f: any) => ({
      ...f,
      fields: Array.isArray(f.fields)
        ? [...f.fields].sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0))
        : [],
    }));

    return {
      store,
      brandKit,
      knowledgeBaseChars: String(store?.ai_knowledge_base || "").trim().length,
      appConfig,
      sections,
      categories: (categoriesRes.data || []).map((c: any) => ({
        id: String(c.id),
        name: c.name,
        slug: c.slug,
        image_url: c.cover_url || null,
      })),
      collections: mappedCollections,
      forms: mappedForms,
      counts: {
        products: productsPreviewRes.count ?? previewProducts.length,
        services: servicesPreviewRes.count ?? (servicesPreviewRes.data || []).length,
        tourism: tourismPreviewRes.count ?? (tourismPreviewRes.data || []).length,
        events: eventsPreviewRes.count ?? (eventsPreviewRes.data || []).length,
        classifieds: classifiedsPreviewRes.count ?? (classifiedsPreviewRes.data || []).length,
        categories: (categoriesRes.data || []).length,
        collections: mappedCollections.length,
        forms: mappedForms.length,
      },
      previewData: {
        products: previewProducts,
        services: servicesPreviewRes.data || [],
        bookingResources: bookingResourcesPreviewRes.data || [],
        tourismItems: tourismPreviewRes.data || [],
        events: eventsPreviewRes.data || [],
        classifieds: classifiedsPreviewRes.data || [],
        banners: bannersPreviewRes.data || [],
        flyers: flyersPreviewRes?.data || [],
        jobs: jobsPreviewRes?.data || [],
        reviews: reviewsPreviewRes?.data || [],
        posts: postsPreviewRes?.data || [],
        newsArticles: newsArticlesPreviewRes?.data || [],
        magazineIssues: (magazineIssuesPreviewRes?.data || []).map((row: any) => ({
          ...row,
          articles_count: Array.isArray(row.magazine_issue_articles)
            ? row.magazine_issue_articles.length
            : 0,
        })),
        nextMagazineIssue: nextMagazineIssuePreviewRes?.data || null,
        subscriptionPlans: subscriptionPlansPreviewRes?.data || [],
        sponsors: sponsorsPreviewRes?.data || [],
        cmsCollections: cmsCollectionsPreview,
        stories: mergeHotOffersIntoAppStories(
          storiesPreviewRes.data || [],
          hotOffersPreviewRes.data || [],
          store?.slug || "",
        ),
        hotOffers: hotOffersPreviewRes.data || [],
        coupons: (couponsPreviewRes?.data || []).map((c: any) => ({
          id: String(c.id),
          code: String(c.code || "").toUpperCase(),
          discount_type: String(c.discount_type || "percentage"),
          discount_value: Number(c.discount_value || 0),
          min_order_cents: c.min_order_cents != null ? Number(c.min_order_cents) : null,
          expires_at: c.expires_at || null,
        })),
        giftCardProducts: (giftCardProductsPreviewRes?.data || []).map((g: any) => ({
          id: String(g.id),
          store_id: g.store_id ? String(g.store_id) : storeId,
          name: String(g.name || "Vale-Presente"),
          slug: String(g.slug || g.id),
          headline: g.headline || null,
          description: g.description || null,
          min_amount_wz: Number(g.min_amount_wz || 50000),
          max_amount_wz: Number(g.max_amount_wz || 5000000),
          fixed_denominations_wz: Array.isArray(g.fixed_denominations_wz)
            ? g.fixed_denominations_wz.map(Number)
            : [100000, 250000, 500000],
          allow_custom_amount: Boolean(g.allow_custom_amount),
        })),
      },
    };
  });

const SaveAppSectionSchema = z.object({
  id: z.string().optional(),
  section_order: z.number().int().min(0).optional(),
  section_type: z.enum(BRANDED_APP_SECTION_TYPE_LIST),
  title: z.string().nullable().optional(),
  is_active: z.boolean().default(true),
  layout_mode: z.enum(BRANDED_APP_LAYOUT_MODE_LIST).default("carousel"),
  source_type: z.enum(BRANDED_APP_SOURCE_TYPE_LIST).default("all"),
  source_id: z.string().nullable().optional(),
  tab_id: z.string().default("home"),
  city_filter: z.string().nullable().optional(),
  items_limit: z.number().int().min(1).max(60).default(12),
  config: z.record(z.any()).default({}),
}).strict();

const BRANDED_APP_CONFIG_MEDIA_KEYS = new Set([
  "imageUrl",
  "videoUrl",
  "coverUrl",
]);

const BRANDED_APP_CONFIG_LINK_KEYS = new Set([
  "ctaUrl",
  "ctaHref",
  "linkUrl",
  "url",
  "href",
  "target_url",
  "buttonLink",
  "button_link",
  "primaryBtnLink",
  "secondaryBtnLink",
  "secondary_button_link",
  "linkHref",
  "backHref",
  "actionHref",
  "viewAllHref",
  "articlePageHref",
  "redirectUrl",
]);

function assertValidBrandedAppSectionConfigUrls(
  node: unknown,
  storeSlug: string | null,
  seen = new Set<object>(),
): void {
  if (!node || typeof node !== "object") return;
  if (seen.has(node)) return;
  seen.add(node);

  if (Array.isArray(node)) {
    for (const item of node) {
      assertValidBrandedAppSectionConfigUrls(item, storeSlug, seen);
    }
    return;
  }

  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed) continue;
      if (BRANDED_APP_CONFIG_MEDIA_KEYS.has(key)) {
        if (!isSafeHttpUrl(trimmed)) {
          throw new Error(`URL de mídia inválida ou bloqueada no campo "${key}".`);
        }
      } else if (BRANDED_APP_CONFIG_LINK_KEYS.has(key)) {
        if (!sanitizeBrandedAppHref(trimmed, { storeSlug, allowHttp: true })) {
          throw new Error(`URL inválida ou bloqueada no campo "${key}".`);
        }
      }
    } else if (value && typeof value === "object") {
      assertValidBrandedAppSectionConfigUrls(value, storeSlug, seen);
    }
  }
}

export const saveBrandedAppConfigAndSectionsFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      appName: z.string().min(2).max(100),
      shortName: z.string().min(1).max(30),
      description: z.string().nullable().optional(),
      templateId: z.enum([
        "standard_catalog",
        "tourism_cvc",
        "delivery_ifood",
        "events_sympla",
        "services_agenda",
        "ecommerce_retail",
        "news_portal",
        "digital_magazine",
      ]),
      isAppEnabled: z.boolean().default(true),
      isPublished: z.boolean().default(true),
      publishToMarketplace: z.boolean().optional(),
      themeColor: z.string().default(TOKEN_HEX.neutral900),
      backgroundColor: z.string().default(TOKEN_HEX.white),
      logoSquareUrl: z.string().nullable().optional(),
      icon192Url: z.string().nullable().optional(),
      icon512Url: z.string().nullable().optional(),
      maskableIcon512Url: z.string().nullable().optional(),
      coverUrl: z.string().nullable().optional(),
      splashImageUrl: z.string().nullable().optional(),
      entryAnimation: z.enum(["none", "pulse", "bounce", "fade", "slide_up"]).default("pulse"),
      displayMode: z.enum(["standalone", "fullscreen", "minimal-ui", "browser"]).default("standalone"),
      orientation: z.enum(["portrait", "landscape", "any"]).default("portrait"),
      customDomain: z.string().nullable().optional(),
      customDomainStatus: z.string().nullable().optional(),
      omniPageId: z.string().uuid().nullable().optional(),
      allowCustomerSelfSignup: z.boolean().optional(),
      cityTargetingEnabled: z.boolean().optional(),
      navigationTabs: z.array(z.any()).default([]),
      nicheFeatures: z.record(z.any()).default({}),
      settings: z.record(z.any()).default({}),
      syncBrandKit: z.boolean().optional(),
      expectedCacheVersion: z.number().int().nonnegative().optional(),
      sections: z.array(SaveAppSectionSchema).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) {
      throw new Error("Loja não identificada para salvar configurações do App.");
    }
    assertStoreAccess(identity, MANAGER_ROLES, storeId);

    const db = getServerClient();

    const [{ data: storeRow }, { data: existingPwa }] = await Promise.all([
      db.from("stores").select("id, slug, settings").eq("id", storeId).single(),
      db.from("store_pwa_configs").select("cache_version").eq("store_id", storeId).maybeSingle(),
    ]);

    // V08 (O17): Guarda de concorrência otimista quando expectedCacheVersion é informado.
    const currentCacheVersion = Number(existingPwa?.cache_version ?? 0);
    if (
      typeof data.expectedCacheVersion === "number" &&
      currentCacheVersion !== data.expectedCacheVersion
    ) {
      throw new Error(
        `Conflito de revisão: o aplicativo foi atualizado por outra sessão (versão atual ${currentCacheVersion}, esperada ${data.expectedCacheVersion}). Recarregue antes de salvar.`,
      );
    }

    const resolvedStoreSlug = storeRow?.slug ? String(storeRow.slug) : null;
    const assetUrlsToValidate = [
      { key: "logoSquareUrl", val: data.logoSquareUrl },
      { key: "icon192Url", val: data.icon192Url },
      { key: "icon512Url", val: data.icon512Url },
      { key: "maskableIcon512Url", val: data.maskableIcon512Url },
      { key: "coverUrl", val: data.coverUrl },
      { key: "splashImageUrl", val: data.splashImageUrl },
    ];
    for (const asset of assetUrlsToValidate) {
      const trimmed = typeof asset.val === "string" ? asset.val.trim() : "";
      if (trimmed && !isSafeHttpUrl(trimmed)) {
        throw new Error(`URL de mídia inválida ou bloqueada no campo "${asset.key}".`);
      }
    }

    for (const tab of data.navigationTabs || []) {
      const targetUrl =
        tab && typeof tab === "object" && typeof (tab as any).target_url === "string"
          ? (tab as any).target_url.trim()
          : "";
      if (targetUrl && !sanitizeBrandedAppHref(targetUrl, { storeSlug: resolvedStoreSlug, allowHttp: true })) {
        throw new Error('URL inválida ou bloqueada na aba de navegação ("target_url").');
      }
    }

    const corpUrl =
      typeof (data.nicheFeatures as any)?.corporateAppUrl === "string"
        ? (data.nicheFeatures as any).corporateAppUrl.trim()
        : "";
    if (corpUrl && !sanitizeBrandedAppHref(corpUrl, { storeSlug: resolvedStoreSlug, allowHttp: true })) {
      throw new Error('URL inválida ou bloqueada no campo "corporateAppUrl".');
    }

    if (Array.isArray(data.sections)) {
      for (const sec of data.sections) {
        assertValidBrandedAppSectionConfigUrls(sec.config, resolvedStoreSlug);
      }
    }

    const nextCacheVersion = Number(existingPwa?.cache_version || 0) + 1;
    const startUrl = `/app/${storeRow?.slug || storeId}?source=pwa`;

    const pwaPayload = {
      store_id: storeId,
      app_name: data.appName,
      short_name: data.shortName,
      description: data.description ?? null,
      template_id: data.templateId,
      is_app_enabled: data.isAppEnabled,
      is_published: data.isPublished,
      theme_color: data.themeColor,
      background_color: data.backgroundColor,
      logo_square_url: data.logoSquareUrl ?? null,
      icon_192_url: data.icon192Url ?? null,
      icon_512_url: data.icon512Url ?? null,
      maskable_icon_512_url: data.maskableIcon512Url ?? null,
      cover_url: data.coverUrl ?? null,
      splash_image_url: data.splashImageUrl ?? null,
      entry_animation: data.entryAnimation,
      display_mode: data.displayMode,
      orientation: data.orientation,
      start_url: startUrl,
      custom_domain: data.customDomain ?? null,
      custom_domain_status: data.customDomainStatus ?? null,
      omni_page_id: data.omniPageId ?? null,
      allow_customer_self_signup: data.allowCustomerSelfSignup ?? true,
      city_targeting_enabled: data.cityTargetingEnabled ?? false,
      navigation_tabs: data.navigationTabs as any,
      niche_features: data.nicheFeatures as any,
      settings: data.settings as any,
      cache_version: nextCacheVersion,
      published_at: data.isPublished ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };

    // Sincroniza logo, capa, domínio e opt-in do Marketplace Waesy na tabela stores
    const storeUpdates: Record<string, any> = { updated_at: new Date().toISOString() };
    if (data.logoSquareUrl) {
      storeUpdates.logo_url = data.logoSquareUrl;
    }
    if (data.coverUrl !== undefined) {
      storeUpdates.banner_url = data.coverUrl;
    }
    if (data.customDomain !== undefined) {
      storeUpdates.custom_domain = data.customDomain || null;
    }
    if (data.customDomainStatus !== undefined) {
      const existingSettings = parseSafeJson<Record<string, any>>(storeRow?.settings, {});
      storeUpdates.settings = {
        ...existingSettings,
        custom_domain_status: data.customDomainStatus,
      };
    }
    if (typeof data.publishToMarketplace === "boolean") {
      storeUpdates.waesy_marketplace_enabled = data.publishToMarketplace;
      storeUpdates.publish_to_marketplace = data.publishToMarketplace;
    }

    // V08 (O17): Caminho canônico transacional via RPC SQL atômica com Compare-And-Swap (CAS)
    let savedPwa: any = null;
    let savedSections: BrandedAppSectionDTO[] = [];
    let resolvedCacheVersion = nextCacheVersion;
    let usedAtomicRpc = false;

    if (typeof (db as any).rpc === "function") {
      const rpcRes = await (db as any).rpc("branded_app_publish_atomic", {
        p_store_id: storeId,
        p_expected_cache_version:
          typeof data.expectedCacheVersion === "number" ? data.expectedCacheVersion : null,
        p_pwa_payload: pwaPayload,
        p_store_updates: storeUpdates,
        p_sections: Array.isArray(data.sections)
          ? data.sections.map((sec, idx) => ({
              id: sec.id || null,
              section_type: sec.section_type,
              section_order: sec.section_order ?? idx,
              title: sec.title ?? null,
              is_active: sec.is_active,
              layout_mode: sec.layout_mode,
              source_type: sec.source_type,
              source_id: sec.source_id ?? null,
              tab_id: sec.tab_id || "home",
              city_filter: sec.city_filter ?? null,
              items_limit: sec.items_limit || 12,
              config: sec.config || {},
            }))
          : null,
      });

      if (!rpcRes?.error && rpcRes?.data) {
        const rpcData = rpcRes.data as Record<string, any>;
        if (rpcData.ok === false && rpcData.error_code === "REVISION_CONFLICT") {
          throw new Error(
            `Conflito de revisão: o aplicativo foi atualizado por outra sessão (versão atual ${rpcData.current_version}, esperada ${data.expectedCacheVersion}). Recarregue antes de salvar.`,
          );
        }
        usedAtomicRpc = true;
        savedPwa = rpcData.app_config;
        resolvedCacheVersion = Number(rpcData.cache_version ?? nextCacheVersion);
        savedSections = Array.isArray(rpcData.sections)
          ? rpcData.sections.map(normalizeSectionRow)
          : [];
      } else if (rpcRes?.error) {
        const errCode = String(rpcRes.error.code || "");
        const errMsg = String(rpcRes.error.message || "");
        if (errMsg.includes("REVISION_CONFLICT")) {
          throw new Error(
            `Conflito de revisão: o aplicativo foi atualizado por outra sessão. Recarregue antes de salvar.`,
          );
        }
        // Só recua para caminho legado se a RPC ainda não existir no ambiente (PGRST202 / 42883)
        const isMissingFunction =
          errCode === "PGRST202" || errCode === "42883" || /branded_app_publish_atomic/i.test(errMsg);
        if (!isMissingFunction) {
          throw new Error("Erro ao publicar configurações do App atomicamente: " + errMsg);
        }
      }
    }

    if (!usedAtomicRpc) {
      const { data: pwaRow, error: pwaErr } = await db
        .from("store_pwa_configs")
        .upsert(pwaPayload, { onConflict: "store_id" })
        .select()
        .single();

      if (pwaErr) {
        throw new Error("Erro ao salvar configurações do App: " + pwaErr.message);
      }
      savedPwa = pwaRow;

      const { error: storeUpdateErr } = await db.from("stores").update(storeUpdates).eq("id", storeId);
      if (storeUpdateErr) {
        throw new Error("Erro ao sincronizar dados da loja no App: " + storeUpdateErr.message);
      }
    }

    // Sincronia bidirecional opcional com Brand Kit / Brand DNA
    if (data.syncBrandKit) {
      try {
        const [{ data: bkRow }, { data: dnaRow }] = await Promise.all([
          db.from("brand_kits").select("id, colors, logos").eq("store_id", storeId).maybeSingle(),
          db.from("brand_dna_profiles").select("id, color_palette, logos").eq("store_id", storeId).maybeSingle(),
        ]);

        if (bkRow) {
          const nextColors = {
            ...parseSafeJson<Record<string, any>>(bkRow.colors, {}),
            primary: data.themeColor,
            background: data.backgroundColor,
          };
          const nextLogos = {
            ...parseSafeJson<Record<string, any>>(bkRow.logos, {}),
            ...(data.logoSquareUrl ? { main_url: data.logoSquareUrl, icon_url: data.logoSquareUrl } : {}),
            ...(data.coverUrl !== undefined ? { cover_url: data.coverUrl } : {}),
          };
          await db
            .from("brand_kits")
            .update({ colors: nextColors, logos: nextLogos, updated_at: new Date().toISOString() })
            .eq("id", bkRow.id);
        }

        if (dnaRow) {
          const nextDnaColors = {
            ...parseSafeJson<Record<string, any>>(dnaRow.color_palette, {}),
            primary: data.themeColor,
            background: data.backgroundColor,
          };
          const nextDnaLogos = {
            ...parseSafeJson<Record<string, any>>(dnaRow.logos, {}),
            ...(data.logoSquareUrl ? { main_url: data.logoSquareUrl, icon_url: data.logoSquareUrl } : {}),
            ...(data.coverUrl !== undefined ? { cover_url: data.coverUrl } : {}),
          };
          await db
            .from("brand_dna_profiles")
            .update({
              color_palette: nextDnaColors,
              logos: nextDnaLogos,
              edited_by_human: true,
              updated_at: new Date().toISOString(),
            })
            .eq("id", dnaRow.id);
        }
      } catch (bkErr) {
        console.warn("[branded-app.functions] syncBrandKit aviso:", bkErr);
      }
    }

    // Sincroniza seções no caminho legado apenas quando a RPC atômica não foi executada
    if (!usedAtomicRpc && Array.isArray(data.sections)) {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      const keepIds = data.sections
        .map((s) => s.id)
        .filter((id): id is string => Boolean(id && uuidRegex.test(id)));

      if (keepIds.length > 0) {
        const { error: delErr } = await db
          .from("store_page_sections")
          .delete()
          .eq("store_id", storeId)
          .not("id", "in", `(${keepIds.join(",")})`);
        if (delErr) {
          throw new Error("Erro ao remover seções antigas do App: " + delErr.message);
        }
      } else {
        const { error: delAllErr } = await db
          .from("store_page_sections")
          .delete()
          .eq("store_id", storeId);
        if (delAllErr) {
          throw new Error("Erro ao limpar seções do App: " + delAllErr.message);
        }
      }

      for (let i = 0; i < data.sections.length; i++) {
        const sec = data.sections[i];
        const rowPayload = {
          store_id: storeId,
          section_type: sec.section_type,
          section_order: sec.section_order ?? i,
          title: sec.title ?? null,
          is_active: sec.is_active,
          layout_mode: sec.layout_mode,
          source_type: sec.source_type,
          source_id: sec.source_id ?? null,
          tab_id: sec.tab_id || "home",
          city_filter: sec.city_filter ?? null,
          items_limit: sec.items_limit || 12,
          config: sec.config as any,
          updated_at: new Date().toISOString(),
        };

        if (sec.id && uuidRegex.test(sec.id)) {
          const { data: up, error: upErr } = await db
            .from("store_page_sections")
            .update(rowPayload)
            .eq("id", sec.id)
            .eq("store_id", storeId)
            .select()
            .single();
          if (upErr) {
            throw new Error(
              `Erro ao atualizar seção "${sec.title || sec.section_type}": ${upErr.message}`,
            );
          }
          if (up) savedSections.push(normalizeSectionRow(up));
        } else {
          const { data: ins, error: insErr } = await db
            .from("store_page_sections")
            .insert(rowPayload)
            .select()
            .single();
          if (insErr) {
            throw new Error(
              `Erro ao salvar seção "${sec.title || sec.section_type}": ${insErr.message}`,
            );
          }
          if (ins) savedSections.push(normalizeSectionRow(ins));
        }
      }
    }

    return {
      status: "ok" as const,
      appConfig: savedPwa,
      sections: savedSections,
      cacheVersion: resolvedCacheVersion,
    };
  });

/**
 * Lista templates reutilizáveis do App Próprio combinando:
 * 1. Templates nativos por vertical (BRANDED_APP_NATIVE_TEMPLATES)
 * 2. Vitrines CMS publicadas (`marketplace_surfaces` + `marketplace_sections`)
 */
export const listReusableVitrineTemplatesFn = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        storeId: z.string().uuid().optional(),
      })
      .optional(),
  )
  .handler(async ({ data }): Promise<{
    nativeTemplates: BrandedAppReusableVitrineTemplateDTO[];
    vitrineTemplates: BrandedAppReusableVitrineTemplateDTO[];
  }> => {
    const storeId = data?.storeId;
    const identity = await getServerIdentity();
    if (!identity) {
      return {
        nativeTemplates: BRANDED_APP_NATIVE_TEMPLATES,
        vitrineTemplates: [],
      };
    }

    if (storeId) {
      await assertStoreAccess(identity, undefined, storeId);
    }

    const db = getServerClient();
    const vitrineTemplates: BrandedAppReusableVitrineTemplateDTO[] = [];

    try {
      let surfacesQuery = db
        .from("marketplace_surfaces")
        .select("id, slug, title, description, is_global, store_id")
        .order("updated_at", { ascending: false })
        .limit(24);

      if (storeId) {
        surfacesQuery = surfacesQuery.or(`is_global.eq.true,store_id.eq.${storeId}`);
      } else {
        surfacesQuery = surfacesQuery.eq("is_global", true);
      }

      const { data: surfaces } = await surfacesQuery;
      const surfaceRows = Array.isArray(surfaces) ? surfaces : [];

      if (surfaceRows.length > 0) {
        const surfaceIds = surfaceRows.map((s: any) => s.id).filter(Boolean);
        const { data: sectionsData } = await db
          .from("marketplace_sections")
          .select(
            "id, surface_id, type, title, subtitle, data_source, layout_variant, item_limit, sort_order, is_active, config",
          )
          .in("surface_id", surfaceIds)
          .eq("is_active", true)
          .order("sort_order", { ascending: true });

        const sectionsBySurface = new Map<string, any[]>();
        for (const sec of Array.isArray(sectionsData) ? sectionsData : []) {
          const sid = String(sec.surface_id || "");
          if (!sid) continue;
          const arr = sectionsBySurface.get(sid) || [];
          arr.push(sec);
          sectionsBySurface.set(sid, arr);
        }

        for (const surf of surfaceRows) {
          const surfaceSections = sectionsBySurface.get(String(surf.id)) || [];
          if (surfaceSections.length === 0) continue;
          vitrineTemplates.push(
            convertMarketplaceSurfaceToVitrineTemplate({
              id: String(surf.id),
              slug: String(surf.slug || surf.id),
              title: String(surf.title || "Vitrine"),
              description: surf.description || null,
              sections: surfaceSections,
            }),
          );
        }
      }
    } catch (err) {
      logSystemError({
        route: "branded-app/listReusableVitrineTemplatesFn",
        operation: "listReusableVitrineTemplatesFn",
        error: err,
        payload: { storeId: storeId || null },
        severity: "warn",
      });
    }

    return {
      nativeTemplates: BRANDED_APP_NATIVE_TEMPLATES,
      vitrineTemplates,
    };
  });
