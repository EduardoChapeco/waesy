import { resolveUniqueStoreSlug } from "@/lib/slug-utils";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import {
  getServerIdentity,
  assertStoreAccess,
  assertOwnerAccess,
  requireAdmin,
  clearIdentityCache,
} from "@/lib/server-access";
import { isPlatformAdminIdentity } from "@/lib/identity-core";
import { logSystemError } from "@/lib/logger";
import { logAuditAction } from "@/services/audit.functions";
import {
  CANONICAL_HARD_REFRESH_CONFIRM_PHRASE,
  isValidHardRefreshConfirmText,
  normalizeHardRefreshConfirmText,
  type HardRefreshPreview,
  type HardRefreshResult,
} from "@/lib/hard-refresh-utils";
import type { Weekday, TimeInterval, DaySchedule, WeeklySchedule as WorkingHours } from "@/lib/business-hours";
export type { Weekday, TimeInterval, DaySchedule, WorkingHours };

// --- DADOS DA LOJA ---

export async function _getStoreSettings(input?: { store_id?: string | null }) {
  const identity = await getServerIdentity();
  let targetStoreId =
    input?.store_id ||
    identity?.store_id ||
    identity?.memberships?.[0]?.store_id ||
    null;

  if (!targetStoreId && identity?.id) {
    try {
      const db = getServerClient();
      const { data: memberRecord } = await db
        .from("workspace_members")
        .select("store_id")
        .eq("profile_id", identity.id)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      if (memberRecord?.store_id) {
        targetStoreId = memberRecord.store_id;
      }
    } catch (err) {
      console.warn("[store.functions] non-blocking operation failed:", err);
    }
  }

  if (
    !targetStoreId &&
    (identity?.isPlatformAdmin ||
      identity?.role === "platform_admin" ||
      identity?.role === "master")
  ) {
    const db = getServerClient();
    const { data: latestStore } = await db
      .from("stores")
      .select("id")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    targetStoreId = latestStore?.id || null;
  }

  if (!targetStoreId) {
    return null;
  }

  const db = getServerClient();
  let { data: store, error } = await db
    .from("stores")
    .select(
      "id, name, slug, email, phone, cnpj, address, city, state, zip_code, description, logo_url, banner_url, pix_key, payment_instructions, settings, ai_knowledge_base, brand_origin, subscription_tier, enabled_modules, publish_to_marketplace, waesy_marketplace_enabled, custom_domain, primary_niche_id, enabled_niches, vertical_sku",
    )
    .eq("id", targetStoreId)
    .maybeSingle();

  if (
    error &&
    (error.code === "42703" || /column .* does not exist/i.test(String(error.message || "")))
  ) {
    const fallbackRes = await db
      .from("stores")
      .select(
        "id, name, slug, email, phone, cnpj, address, city, state, zip_code, description, logo_url, banner_url, pix_key, payment_instructions, settings, ai_knowledge_base, brand_origin, subscription_tier, enabled_modules, publish_to_marketplace, waesy_marketplace_enabled, custom_domain",
      )
      .eq("id", targetStoreId)
      .maybeSingle();
    store = fallbackRes.data as any;
    error = fallbackRes.error;
  }

  if (error) throw new Error(`Falha ao carregar configurações da loja: ${error.message}`);
  if (!store) return null;

  const settings = (store.settings as Record<string, any>) || {};
  const enabledNiches = Array.isArray((store as any).enabled_niches)
    ? (store as any).enabled_niches
    : Array.isArray(settings.enabled_niches)
      ? settings.enabled_niches
      : [];
  const primaryNicheId =
    (store as any).primary_niche_id ||
    settings.primary_niche_id ||
    settings.niche_id ||
    null;
  const resolvedSegment =
    settings.segment ||
    primaryNicheId ||
    settings.type ||
    settings.niche ||
    (typeof enabledNiches[0] === "string" ? enabledNiches[0] : null) ||
    null;
  return {
    ...store,
    primary_niche_id: primaryNicheId,
    enabled_niches: enabledNiches,
    vertical_sku: (store as any).vertical_sku || settings.vertical_sku || null,
    latitude: settings.latitude ?? null,
    longitude: settings.longitude ?? null,
    pix_key: store.pix_key || null,
    payment_instructions: store.payment_instructions || null,
    payment_processing_mode: settings.payment_processing_mode || "platform_gateway",
    logo_url: store.logo_url || settings.logoUrl || settings.logo_url || null,
    banner_url: store.banner_url || settings.bannerUrl || settings.banner_url || null,
    segment: resolvedSegment,
    type: settings.type || resolvedSegment,
    niche: settings.niche || primaryNicheId || resolvedSegment,
    order_types: settings.order_types || { delivery: true, takeout: true, dine_in: true },
    home_service: settings.home_service || null,
    tourism_layout_mode: settings.tourism_layout_mode || "air_cover",
    checkout_layout_mode: settings.checkout_layout_mode || "auto",
    digital_delivery_type: settings.digital_delivery_type || "secure_link",
    digital_external_url: settings.digital_external_url || null,
    digital_instructions: settings.digital_instructions || null,
    weighable_pricing_mode: settings.weighable_pricing_mode || "bands",
    service_payment_policy: settings.service_payment_policy || "online_full",
    service_deposit_percentage: settings.service_deposit_percentage ?? 30,
    service_full_payment_before_departure: settings.service_full_payment_before_departure ?? true,
    service_balance_deadline_days: settings.service_balance_deadline_days ?? 0,
    wholesale_enabled: !!(
      settings.wholesale_enabled ||
      settings.wholesale_mode ||
      settings.b2b_enabled ||
      (Array.isArray(settings.enabled_modules) && settings.enabled_modules.includes("wholesale"))
    ),
  };
}

export const getStoreSettings = createServerFn({ method: "GET" })
  .validator((input?: { store_id?: string | null }) => input)
  .handler(async (ctx) => _getStoreSettings(ctx?.data));

export const saveStoreSettingsSchema = z.object({
 name: z.string().min(2).max(100),
 email: z.string().email().optional().or(z.literal("")),
 phone: z.string().max(20).optional(),
 cnpj: z.string().max(18).optional(),
 address: z.string().max(200).optional(),
 city: z.string().max(100).optional(),
 state: z.string().max(2).optional(),
 zip_code: z.string().max(9).optional(),
 zipCode: z.string().max(9).optional(),
 corporate_name: z.string().optional(),
 trade_name: z.string().optional(),
 cnae: z.any().optional(),
 registration_status: z.string().optional(),
 legal_nature: z.string().optional(),
 neighborhood: z.string().optional(),
 latitude: z.number().optional().nullable(),
 longitude: z.number().optional().nullable(),
 description: z.string().max(500).optional(),
 pix_key: z.string().max(120).optional().or(z.literal("")),
 payment_instructions: z.string().max(1000).optional().or(z.literal("")),
 payment_processing_mode: z.enum(["platform_gateway", "direct_store"]).optional(),
 segment: z.string().optional(),
 type: z.string().optional(),
 niche: z.string().optional(),
 enabled_modules: z.array(z.string()).optional(),
 logoUrl: z.string().optional(),
 bannerUrl: z.string().optional(),
 faviconUrl: z.string().optional(),
 hideNameWithLogo: z.boolean().optional(),
 custom_checkout_fields: z.array(z.any()).optional(),
 customCheckoutFields: z.array(z.any()).optional(),
 opening_date: z.string().optional(),
 capital_social: z.number().optional(),
 socios: z.array(z.any()).optional(),
 delivery_zones: z.array(z.any()).optional(),
 deliveryZones: z.array(z.any()).optional(),
 delivery_matrix: z.record(z.any()).optional(),
 deliveryMatrix: z.record(z.any()).optional(),
 allow_delivery: z.boolean().optional(),
 allow_pickup: z.boolean().optional(),
 holiday_exceptions: z.array(z.any()).optional(),
 holidayExceptions: z.array(z.any()).optional(),
 emergency_pause_until: z.string().nullable().optional(),
 emergencyPauseUntil: z.string().nullable().optional(),
 order_types: z
 .object({
 delivery: z.boolean().default(true),
 takeout: z.boolean().default(true),
 dine_in: z.boolean().default(true),
 in_person: z.boolean().optional(),
 at_home: z.boolean().optional(),
 in_loco: z.boolean().optional(),
 remote_online: z.boolean().optional(),
 auto_checkout: z.boolean().optional(),
 corporate_b2b: z.boolean().optional(),
 })
 .optional(),
 orderTypes: z
 .object({
 delivery: z.boolean().default(true),
 takeout: z.boolean().default(true),
 dine_in: z.boolean().default(true),
 in_person: z.boolean().optional(),
 at_home: z.boolean().optional(),
 in_loco: z.boolean().optional(),
 remote_online: z.boolean().optional(),
 auto_checkout: z.boolean().optional(),
 corporate_b2b: z.boolean().optional(),
 })
 .optional(),
 home_service: z
 .object({
 enabled: z.boolean().default(false),
 pricingModel: z.enum(["fixed", "free_radius_plus_per_km", "distance_zones", "quote"]).default("free_radius_plus_per_km"),
 baseFeeCents: z.number().int().min(0).default(0),
 freeRadiusKm: z.number().min(0).default(0),
 perKmCents: z.number().int().min(0).default(0),
 maxRadiusKm: z.number().min(0).nullable().optional(),
 minOrderFreeCents: z.number().int().min(0).nullable().optional(),
 zones: z.array(z.object({
 id: z.string(),
 label: z.string(),
 maxKm: z.number().positive(),
 feeCents: z.number().int().min(0),
 })).default([]),
 defaultHours: z.array(z.object({
 dayOfWeek: z.number().int().min(0).max(6),
 enabled: z.boolean(),
 startTime: z.string(),
 endTime: z.string(),
 breakStart: z.string().nullable().optional(),
 breakEnd: z.string().nullable().optional(),
 })).default([]),
 })
 .optional(),
 checkout_config: z.record(z.any()).optional(),
 checkoutConfig: z.record(z.any()).optional(),
 ai_knowledge_base: z.string().optional().or(z.literal("")),
 wholesale_enabled: z.boolean().optional(),
  checkout_layout_mode: z.string().optional(),
  digital_delivery_type: z.string().optional(),
  digital_external_url: z.string().optional().or(z.literal("")),
  digital_instructions: z.string().optional().or(z.literal("")),
  weighable_pricing_mode: z.string().optional(),
  service_payment_policy: z.string().optional(),
  service_deposit_percentage: z.number().optional(),
  service_full_payment_before_departure: z.boolean().optional(),
  service_balance_deadline_days: z.number().int().min(0).max(180).optional(),
  whatsapp_phone: z.string().optional().nullable(),
});

export async function _saveStoreSettings(data: z.infer<typeof saveStoreSettingsSchema>) {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin"]);

 const {
 segment,
 type,
 niche,
 enabled_modules,
 wholesale_enabled,
 logoUrl,
 bannerUrl,
 faviconUrl,
 hideNameWithLogo,
 custom_checkout_fields,
 customCheckoutFields,
 opening_date,
 capital_social,
 socios,
 checkout_config,
 checkoutConfig,
 delivery_zones,
 deliveryZones,
 delivery_matrix,
 deliveryMatrix,
 allow_delivery: explicitAllowDelivery,
 allow_pickup: explicitAllowPickup,
 holiday_exceptions,
 holidayExceptions,
 emergency_pause_until,
 emergencyPauseUntil,
 order_types,
 orderTypes,
 home_service,
 payment_processing_mode,
  checkout_layout_mode,
  digital_delivery_type,
  digital_external_url,
  digital_instructions,
  weighable_pricing_mode,
  service_payment_policy,
  service_deposit_percentage,
  service_full_payment_before_departure,
  service_balance_deadline_days,
  whatsapp_phone,
  latitude,
  longitude,
  zipCode,
  corporate_name,
  trade_name,
  cnae,
  registration_status,
  legal_nature,
  neighborhood,
  ...columns
 } = data;
 const db = getServerClient();

 // Normaliza colunas estruturais
 if (zipCode && !columns.zip_code) {
   columns.zip_code = zipCode;
 }

 // Get current settings to merge
 const { data: currentStore, error: currentStoreErr } = await db
 .from("stores")
 .select("settings")
 .eq("id", identity.store_id)
 .single();

 if (currentStoreErr || !currentStore) {
   throw new Error(
     "Erro ao ler configurações atuais da loja: " +
       (currentStoreErr?.message || "loja não encontrada"),
   );
 }

 const resolvedDeliveryZones = delivery_zones !== undefined ? delivery_zones : deliveryZones;
 const resolvedDeliveryMatrix = delivery_matrix !== undefined ? delivery_matrix : deliveryMatrix;
 const resolvedOrderTypes = order_types !== undefined ? order_types : orderTypes;
 const resolvedCheckoutConfig = checkout_config !== undefined ? checkout_config : checkoutConfig;
 const resolvedCustomFields = custom_checkout_fields !== undefined ? custom_checkout_fields : customCheckoutFields;
 const resolvedHolidayExceptions = holiday_exceptions !== undefined ? holiday_exceptions : holidayExceptions;
 const resolvedEmergencyPause = emergency_pause_until !== undefined ? emergency_pause_until : emergencyPauseUntil;

 const effectiveOrderTypes =
 resolvedOrderTypes !== undefined
 ? { ...(currentStore?.settings?.order_types || {}), ...resolvedOrderTypes }
 : currentStore?.settings?.order_types || { delivery: true, takeout: true, dine_in: true };
 const effectiveHomeService =
 home_service !== undefined
 ? home_service
 : currentStore?.settings?.home_service;

 if (effectiveHomeService && Array.isArray(effectiveHomeService.defaultHours)) {
   for (const h of effectiveHomeService.defaultHours) {
     if (h.enabled && String(h.startTime).slice(0, 5) >= String(h.endTime).slice(0, 5)) {
       throw new Error("Horário inválido na política de domicílio: o início deve ser anterior ao término.");
     }
   }
 }

 const allowDeliveryComputed =
   explicitAllowDelivery !== undefined
     ? explicitAllowDelivery
     : effectiveOrderTypes?.delivery !== undefined
     ? effectiveOrderTypes.delivery
     : currentStore?.settings?.allow_delivery ?? true;

 const allowPickupComputed =
   explicitAllowPickup !== undefined
     ? explicitAllowPickup
     : effectiveOrderTypes?.takeout !== undefined
     ? effectiveOrderTypes.takeout
     : currentStore?.settings?.allow_pickup ?? true;

 const isPlatformAdminCaller = Boolean(
   identity?.isPlatformAdmin ||
   identity?.role === "platform_admin" ||
   identity?.role === "master"
 );
 const hasExistingSegment = Boolean(
   currentStore?.settings?.segment ||
   currentStore?.settings?.type ||
   currentStore?.settings?.niche
 );
 const canMutateNicheAndModules = isPlatformAdminCaller || !hasExistingSegment;

 const settings = {
 ...(currentStore?.settings || {}),
 ...(latitude !== undefined ? { latitude } : {}),
 ...(longitude !== undefined ? { longitude } : {}),
 ...(corporate_name !== undefined ? { corporate_name } : {}),
 ...(trade_name !== undefined ? { trade_name } : {}),
 ...(cnae !== undefined ? { cnae } : {}),
 ...(registration_status !== undefined ? { registration_status } : {}),
 ...(legal_nature !== undefined ? { legal_nature } : {}),
  ...(neighborhood !== undefined ? { neighborhood } : {}),
  ...(opening_date !== undefined ? { opening_date } : {}),
  ...(capital_social !== undefined ? { capital_social } : {}),
  ...(socios !== undefined ? { socios } : {}),
  ...(delivery_matrix !== undefined ? { delivery_matrix } : {}),
  ...((delivery_zones ?? deliveryZones) !== undefined ? { delivery_zones: delivery_zones ?? deliveryZones } : {}),
  ...((custom_checkout_fields ?? customCheckoutFields) !== undefined ? { custom_checkout_fields: custom_checkout_fields ?? customCheckoutFields } : {}),
  ...((holiday_exceptions ?? holidayExceptions) !== undefined ? { holiday_exceptions: holiday_exceptions ?? holidayExceptions } : {}),
  ...((emergency_pause_until ?? emergencyPauseUntil) !== undefined ? { emergency_pause_until: emergency_pause_until ?? emergencyPauseUntil } : {}),
 ...(canMutateNicheAndModules && segment ? { segment, type: segment, niche: segment } : {}),
 ...(canMutateNicheAndModules && type && !segment ? { type, segment: type, niche: type } : {}),
 ...(canMutateNicheAndModules && niche && !segment && !type ? { niche, segment: niche, type: niche } : {}),
 ...(isPlatformAdminCaller && enabled_modules !== undefined ? { enabled_modules } : {}),
 ...(wholesale_enabled !== undefined ? { wholesale_enabled } : {}),
 ...(payment_processing_mode !== undefined ? { payment_processing_mode } : {}),
 logoUrl,
 ...(logoUrl !== undefined ? { logo_url: logoUrl || null } : {}),
 bannerUrl,
 ...(bannerUrl !== undefined ? { banner_url: bannerUrl || null } : {}),
 faviconUrl,
 ...(faviconUrl !== undefined ? { favicon_url: faviconUrl || null } : {}),
 hideNameWithLogo,
 allow_delivery: allowDeliveryComputed,
 delivery_enabled: allowDeliveryComputed,
 allow_pickup: allowPickupComputed,
 pickup_enabled: allowPickupComputed,
 allow_takeaway: allowPickupComputed,
 ...(resolvedDeliveryMatrix !== undefined ? { delivery_matrix: resolvedDeliveryMatrix } : {}),
 custom_checkout_fields:
 resolvedCustomFields !== undefined
 ? resolvedCustomFields
 : currentStore?.settings?.custom_checkout_fields,
 checkout_config:
 resolvedCheckoutConfig !== undefined
 ? resolvedCheckoutConfig
 : currentStore?.settings?.checkout_config,
 delivery_zones:
 resolvedDeliveryZones !== undefined
 ? resolvedDeliveryZones
 : currentStore?.settings?.delivery_zones,
 holiday_exceptions:
 resolvedHolidayExceptions !== undefined
 ? resolvedHolidayExceptions
 : currentStore?.settings?.holiday_exceptions,
 emergency_pause_until:
 resolvedEmergencyPause !== undefined
 ? resolvedEmergencyPause
 : currentStore?.settings?.emergency_pause_until,
 order_types: effectiveOrderTypes,
 ...(effectiveHomeService !== undefined ? { home_service: effectiveHomeService } : {}),
  checkout_layout_mode: checkout_layout_mode !== undefined ? checkout_layout_mode : currentStore?.settings?.checkout_layout_mode,
  digital_delivery_type: digital_delivery_type !== undefined ? digital_delivery_type : currentStore?.settings?.digital_delivery_type,
  digital_external_url: digital_external_url !== undefined ? digital_external_url : currentStore?.settings?.digital_external_url,
  digital_instructions: digital_instructions !== undefined ? digital_instructions : currentStore?.settings?.digital_instructions,
  weighable_pricing_mode: weighable_pricing_mode !== undefined ? weighable_pricing_mode : currentStore?.settings?.weighable_pricing_mode,
  service_payment_policy: service_payment_policy !== undefined ? service_payment_policy : currentStore?.settings?.service_payment_policy,
  service_deposit_percentage: service_deposit_percentage !== undefined ? service_deposit_percentage : currentStore?.settings?.service_deposit_percentage,
  service_full_payment_before_departure: service_full_payment_before_departure !== undefined ? service_full_payment_before_departure : currentStore?.settings?.service_full_payment_before_departure,
  service_balance_deadline_days: service_balance_deadline_days !== undefined ? service_balance_deadline_days : currentStore?.settings?.service_balance_deadline_days,
  whatsapp_phone: whatsapp_phone !== undefined ? (whatsapp_phone || null) : currentStore?.settings?.whatsapp_phone,
 };

 const { error } = await db
 .from("stores")
 .update({
   ...columns,
   ...(logoUrl !== undefined ? { logo_url: logoUrl || null } : {}),
   ...(bannerUrl !== undefined ? { banner_url: bannerUrl || null } : {}),
   ...(isPlatformAdminCaller && enabled_modules !== undefined ? { enabled_modules } : {}),
   settings,
 })
 .eq("id", identity.store_id);

 if (error) {
  throw new Error("Erro ao salvar configurações da loja: " + error.message);
 }

 // Sincronização Bilateral SSOT: propaga dados fiscais e cadastrais para compliance e NFe
 try {
   const rawCnpj = columns.cnpj ? String(columns.cnpj).replace(/\D/g, "") : null;
   const legalName = corporate_name || columns.name;
   if (legalName || rawCnpj) {
     if (rawCnpj && rawCnpj.length === 14) {
       const formattedCnpj = rawCnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
       await db
         .from("marketplace_compliance")
         .update({
           legal_name: legalName,
           trade_name: trade_name || columns.name,
           cnpj: formattedCnpj,
           ...(columns.phone ? { sac_phone: columns.phone } : {}),
           ...(columns.email ? { sac_email: columns.email } : {}),
         })
         .eq("store_id", identity.store_id);

       await db
         .from("store_nfe_configs")
         .update({
           razao_social: legalName,
           nome_fantasia: trade_name || columns.name,
           cnpj: rawCnpj,
           ...(columns.email ? { accountant_email: columns.email } : {}),
         })
         .eq("store_id", identity.store_id);
     }
   }
 } catch (syncErr) {
   console.warn("[store.functions] Aviso de sincronização bilateral SSOT:", syncErr);
 }

 await syncStoreBrandVisualAssets(db, identity.store_id, {
   logoUrl,
   bannerUrl,
   faviconUrl,
   identityUserId: identity.id,
 });

 return { status: "success" };
}

export async function syncStoreBrandVisualAssets(
  db: any,
  storeId: string | null | undefined,
  assets: {
    logoUrl?: string | null;
    bannerUrl?: string | null;
    faviconUrl?: string | null;
    identityUserId?: string | null;
  },
) {
  try {
    await clearIdentityCache(assets.identityUserId || undefined);
  } catch (err) {
      console.warn("[store.functions] non-blocking operation failed:", err);
    }

  if (!storeId) return;
  const { logoUrl, bannerUrl, faviconUrl } = assets;
  const hasVisualChange =
    logoUrl !== undefined || bannerUrl !== undefined || faviconUrl !== undefined;
  if (!hasVisualChange) return;

  const nowIso = new Date().toISOString();

  // 1. brand_kits (logos.main_url, logos.icon_url, logos.cover_url + logo_url / icon_url)
  try {
    const { data: existingKit } = await Promise.resolve(
      db.from("brand_kits").select("id, logos").eq("store_id", storeId).maybeSingle?.(),
    ).catch(() => ({ data: null }));
    const currentLogos = ((existingKit?.logos as Record<string, any>) || {});
    const nextLogos: Record<string, any> = {
      ...currentLogos,
      ...(logoUrl !== undefined
        ? {
            main_url: logoUrl || null,
            icon_url: faviconUrl || logoUrl || currentLogos.icon_url || null,
          }
        : {}),
      ...(faviconUrl !== undefined ? { icon_url: faviconUrl || logoUrl || null } : {}),
      ...(bannerUrl !== undefined ? { cover_url: bannerUrl || null } : {}),
    };
    const kitUpdate: Record<string, any> = {
      logos: nextLogos,
      updated_at: nowIso,
      ...(logoUrl !== undefined ? { logo_url: logoUrl || null } : {}),
      ...(faviconUrl !== undefined ? { icon_url: faviconUrl || logoUrl || null } : {}),
    };
    await db.from("brand_kits").update(kitUpdate).eq("store_id", storeId);
  } catch (err) {
    console.warn("[syncStoreBrandVisualAssets] Aviso ao sincronizar brand_kits:", err);
  }

  // 2. brand_dna_profiles (logos.main_url, logos.icon_url, logos.cover_url)
  try {
    const { data: existingDna } = await Promise.resolve(
      db.from("brand_dna_profiles").select("id, logos").eq("store_id", storeId).maybeSingle?.(),
    ).catch(() => ({ data: null }));
    const currentDnaLogos = ((existingDna?.logos as Record<string, any>) || {});
    const nextDnaLogos: Record<string, any> = {
      ...currentDnaLogos,
      ...(logoUrl !== undefined
        ? {
            main_url: logoUrl || null,
            icon_url: faviconUrl || logoUrl || currentDnaLogos.icon_url || null,
          }
        : {}),
      ...(faviconUrl !== undefined ? { icon_url: faviconUrl || logoUrl || null } : {}),
      ...(bannerUrl !== undefined ? { cover_url: bannerUrl || null } : {}),
    };
    await db
      .from("brand_dna_profiles")
      .update({ logos: nextDnaLogos, updated_at: nowIso })
      .eq("store_id", storeId);
  } catch (err) {
    console.warn("[syncStoreBrandVisualAssets] Aviso ao sincronizar brand_dna_profiles:", err);
  }

  // 3. store_pwa_configs (logo_square_url, favicon_url, banner_url, cover_url, icon_192_url, icon_512_url)
  try {
    const pwaUpdate: Record<string, any> = { updated_at: nowIso };
    if (logoUrl !== undefined) {
      pwaUpdate.logo_square_url = logoUrl || null;
      pwaUpdate.icon_192_url = faviconUrl || logoUrl || null;
      pwaUpdate.icon_512_url = logoUrl || null;
      pwaUpdate.favicon_url = faviconUrl || logoUrl || null;
    }
    if (faviconUrl !== undefined) {
      pwaUpdate.favicon_url = faviconUrl || logoUrl || null;
      if (faviconUrl) pwaUpdate.icon_192_url = faviconUrl;
    }
    if (bannerUrl !== undefined) {
      pwaUpdate.cover_url = bannerUrl || null;
      pwaUpdate.banner_url = bannerUrl || null;
    }
    await db.from("store_pwa_configs").update(pwaUpdate).eq("store_id", storeId);
  } catch (err) {
    console.warn("[syncStoreBrandVisualAssets] Aviso ao sincronizar store_pwa_configs:", err);
  }

  // 4. theme_settings (logo_url, favicon_url, hero_background_url)
  try {
    const themeUpdate: Record<string, any> = { updated_at: nowIso };
    if (logoUrl !== undefined) themeUpdate.logo_url = logoUrl || null;
    if (faviconUrl !== undefined) themeUpdate.favicon_url = faviconUrl || logoUrl || null;
    if (bannerUrl !== undefined) themeUpdate.hero_background_url = bannerUrl || null;
    await db.from("theme_settings").update(themeUpdate).eq("store_id", storeId);
  } catch (err) {
    console.warn("[syncStoreBrandVisualAssets] Aviso ao sincronizar theme_settings:", err);
  }

  // 5. directory_listings (logo_url, avatar_url, banner_url)
  try {
    const dirUpdate: Record<string, any> = { updated_at: nowIso };
    if (logoUrl !== undefined) {
      dirUpdate.logo_url = logoUrl || null;
      dirUpdate.avatar_url = logoUrl || null;
    }
    if (bannerUrl !== undefined) {
      dirUpdate.banner_url = bannerUrl || null;
    }
    await db.from("directory_listings").update(dirUpdate).eq("store_id", storeId);
  } catch (err) {
    console.warn("[syncStoreBrandVisualAssets] Aviso ao sincronizar directory_listings:", err);
  }
}

export const saveStoreSettings = createServerFn({ method: "POST" })
 .validator(saveStoreSettingsSchema)
 .handler(async ({ data }) => _saveStoreSettings(data));

// --- CONTROLE DE ABERTURA / PAUSA OPERACIONAL IMEDIATA ---

export const toggleStoreOpenStatusSchema = z.object({
 isOpen: z.boolean(),
 pauseMinutes: z.number().optional(),
});

export async function _toggleStoreOpenStatus(data: z.infer<typeof toggleStoreOpenStatusSchema>) {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager"]);

 const db = getServerClient();
 const storeId = identity.store_id;

 const { data: currentStore, error: fetchErr } = await db
 .from("stores")
 .select("settings")
 .eq("id", storeId)
 .single();

 if (fetchErr || !currentStore) {
 throw new Error("Loja não encontrada para alteração de status.");
 }

 let emergency_pause_until: string | null = null;
 if (!data.isOpen) {
 if (data.pauseMinutes && data.pauseMinutes > 0) {
 const pauseDate = new Date(Date.now() + data.pauseMinutes * 60 * 1000);
 emergency_pause_until = pauseDate.toISOString();
 } else {
 const endOfDay = new Date();
 endOfDay.setHours(23, 59, 59, 999);
 emergency_pause_until = endOfDay.toISOString();
 }
 }

 const updatedSettings = {
 ...(currentStore.settings || {}),
 emergency_pause_until,
 manual_open_override: data.isOpen ? true : false,
 };

 const { error: updateErr } = await db
 .from("stores")
 .update({
 settings: updatedSettings,
 updated_at: new Date().toISOString(),
 })
 .eq("id", storeId);

 if (updateErr) {
 throw new Error(`Erro ao atualizar status da loja: ${updateErr.message}`);
 }

 return {
 success: true,
 isOpen: data.isOpen,
 emergency_pause_until,
 };
}

export const toggleStoreOpenStatus = createServerFn({ method: "POST" })
  .validator(toggleStoreOpenStatusSchema)
  .handler(async ({ data }) => _toggleStoreOpenStatus(data));

// --- POLÍTICAS DA LOJA ---

export async function _getPolicies() {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

 const db = getServerClient();
 const { data: store, error } = await db
 .from("stores")
 .select("id, settings")
 .eq("id", identity.store_id)
 .single();

 if (error || !store) {
 throw new Error("Loja não encontrada ou erro ao carregar políticas");
 }

 const settings = (store.settings || {}) as Record<string, any>;
 return {
 id: store.id,
 policies: (settings.policies || {}) as Record<string, any>,
 };
}

export const getPolicies = createServerFn({ method: "GET" }).handler(_getPolicies);

export const savePoliciesSchema = z.object({
  privacy_policy: z.string().optional().default(""),
  return_policy: z.string().optional().default(""),
  terms: z.string().optional().default(""),
  quotation_policy: z.string().optional().default(""),
  sensitive_data_policy: z.string().optional().default(""),
  cancellation_policy: z.string().optional().default(""),
  boarding_rules: z.string().optional().default(""),
  agency_policies: z.string().optional().default(""),
  general_policies: z.string().optional().default(""),
  baggage_rules: z.string().optional().default(""),
  hotel_policies: z.string().optional().default(""),
  air_policies: z.string().optional().default(""),
  transfer_tour_policies: z.string().optional().default(""),
  agency_penalty_pct: z.number().min(0).max(100).optional().nullable(),
  custom_policies: z.record(z.string()).optional().default({}),
});

export async function _savePolicies(data: z.infer<typeof savePoliciesSchema>) {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin"]);

 const db = getServerClient();
 const { data: currentStore, error: readErr } = await db
 .from("stores")
 .select("settings")
 .eq("id", identity.store_id)
 .single();

 if (readErr) {
 throw new Error("Erro ao carregar configurações da loja: " + readErr.message);
 }

 const prevSettings = (currentStore?.settings as Record<string, any>) || {};
 const prevPolicies = (prevSettings.policies || {}) as Record<string, any>;
 const nextPolicies = {
   ...prevPolicies,
   privacy_policy: data.privacy_policy ?? prevPolicies.privacy_policy ?? "",
   return_policy: data.return_policy ?? prevPolicies.return_policy ?? "",
   terms: data.terms ?? prevPolicies.terms ?? "",
   quotation_policy: data.quotation_policy ?? prevPolicies.quotation_policy ?? "",
   sensitive_data_policy: data.sensitive_data_policy ?? prevPolicies.sensitive_data_policy ?? "",
   cancellation_policy: data.cancellation_policy ?? prevPolicies.cancellation_policy ?? "",
   boarding_rules: data.boarding_rules ?? prevPolicies.boarding_rules ?? "",
   agency_policies: data.agency_policies ?? prevPolicies.agency_policies ?? "",
   general_policies: data.general_policies ?? prevPolicies.general_policies ?? "",
   baggage_rules: data.baggage_rules ?? prevPolicies.baggage_rules ?? "",
   hotel_policies: data.hotel_policies ?? prevPolicies.hotel_policies ?? "",
   air_policies: data.air_policies ?? prevPolicies.air_policies ?? "",
   transfer_tour_policies: data.transfer_tour_policies ?? prevPolicies.transfer_tour_policies ?? "",
   agency_penalty_pct:
     data.agency_penalty_pct === null
       ? null
       : typeof data.agency_penalty_pct === "number"
         ? Math.min(100, Math.max(0, data.agency_penalty_pct))
         : prevPolicies.agency_penalty_pct ?? 30,
   custom_policies: {
     ...(prevPolicies.custom_policies || {}),
     ...(data.custom_policies || {}),
   },
 };

 const nextSettings = {
   ...prevSettings,
   policies: nextPolicies,
 };

 const { error } = await db.from("stores").update({ settings: nextSettings }).eq("id", identity.store_id);

 if (error) {
 throw new Error("Erro ao salvar políticas: " + error.message);
 }

 return { status: "success" };
}

export const savePolicies = createServerFn({ method: "POST" })
 .validator(savePoliciesSchema)
 .handler(async ({ data }) => _savePolicies(data));

// --- SEO DA LOJA ---

export async function _getStoreSeo() {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

 const db = getServerClient();
 const { data: store, error } = await db
 .from("stores")
 .select("id, seo_title, seo_description, seo_keywords")
 .eq("id", identity.store_id)
 .single();

 if (error || !store) {
 throw new Error("Loja não encontrada ou erro ao carregar SEO");
 }

 return store;
}

export const getStoreSeo = createServerFn({ method: "GET" }).handler(_getStoreSeo);

export const saveStoreSeoSchema = z.object({
 seo_title: z.string().max(60),
 seo_description: z.string().max(160),
 seo_keywords: z.string(),
});

export async function _saveStoreSeo(data: z.infer<typeof saveStoreSeoSchema>) {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin"]);

 const db = getServerClient();
 const { error } = await db.from("stores").update(data).eq("id", identity.store_id);

 if (error) {
 throw new Error("Erro ao salvar SEO: " + error.message);
 }

 return { status: "success" };
}

export const saveStoreSeo = createServerFn({ method: "POST" })
 .validator(saveStoreSeoSchema)
 .handler(async ({ data }) => _saveStoreSeo(data));

// --- PERFIL PÚBLICO DA LOJA ---

export async function _getPublicProfile() {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "support", "finance", "seller"]);

 const db = getServerClient();
 const { data: store, error } = await db
 .from("stores")
 .select(
 "id, name, description, address, phone, settings",
 )
 .eq("id", identity.store_id)
 .single();

 if (error || !store) {
 throw new Error("Loja não encontrada ou erro ao carregar perfil público");
 }

 const settings = (store.settings as Record<string, any>) || {};
 return {
 id: store.id,
 name: store.name,
 description: store.description || "",
 address: store.address || "",
 phone: store.phone || "",
 logo_url: settings.logoUrl || settings.logo_url || null,
 business_hours: settings.working_hours || settings.businessHours || null,
 social_links: settings.social_links || settings.socialLinks || null,
 settings,
 };
}

export const getPublicProfile = createServerFn({ method: "GET" }).handler(_getPublicProfile);

export const savePublicProfileSchema = z.object({
 description: z.string().max(500),
 phone: z.string().max(20).optional(),
 address: z.string().max(200).optional(),
 business_hours: z.string().max(200).optional(),
 logo_url: z.string().url().optional().or(z.literal("")),
 settings: z.record(z.any()).optional(),
});

export async function _savePublicProfile(data: z.infer<typeof savePublicProfileSchema>) {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin"]);

 const db = getServerClient();
 const { data: currentStore } = await db
 .from("stores")
 .select("settings")
 .eq("id", identity.store_id)
 .single();

 const currentSettings = (currentStore?.settings || {}) as Record<string, any>;
 const { description, phone, address, business_hours, logo_url, settings: extraSettings } = data;
 const sanitizedExtraSettings = { ...(extraSettings || {}) };
 const RESERVED_GOVERNANCE_KEYS = [
   "plan_tier",
   "subscription_tier",
   "vertical_sku",
   "subscription_status",
   "active_modules",
   "enabled_modules",
   "disabled_modules",
   "blocked_due_to_debt",
   "is_verified",
   "approval_status",
   "quota_overrides",
   "is_platform_root",
   "waesy_marketplace_enabled",
   "publish_to_marketplace",
 ];
 for (const k of RESERVED_GOVERNANCE_KEYS) {
   delete sanitizedExtraSettings[k];
 }

 const mergedSettings = {
 ...currentSettings,
 ...sanitizedExtraSettings,
 ...(logo_url !== undefined ? { logoUrl: logo_url, logo_url } : {}),
 ...(business_hours !== undefined ? { working_hours: business_hours, businessHours: business_hours } : {}),
 };

 const { error } = await db
 .from("stores")
 .update({
 description,
 phone,
 address,
 settings: mergedSettings,
 })
 .eq("id", identity.store_id);

 if (error) {
 throw new Error("Erro ao salvar perfil público: " + error.message);
 }

 return { status: "success" };
}

export const savePublicProfile = createServerFn({ method: "POST" })
 .validator(savePublicProfileSchema)
 .handler(async ({ data }) => _savePublicProfile(data));

// --- CONFIGURAÇÕES DE PAGAMENTO ---

export async function _getPaymentSettings() {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

 const db = getServerClient();
 const { data: store, error } = await db
 .from("stores")
 .select("id, pix_key, payment_instructions, settings")
 .eq("id", identity.store_id)
 .single();

 if (error || !store) {
 throw new Error("Loja não encontrada");
 }

 const settingsObj = (store.settings || {}) as Record<string, any>;
 const paySettings = settingsObj.payment_settings || {};

 return {
 status: "ok" as const,
 data: {
 pix_key: store.pix_key,
 payment_instructions: store.payment_instructions,
 pix_discount_percentage: Number(paySettings.pix_discount_percentage ?? 0),
 max_installments: Number(paySettings.max_installments ?? 1),
 interest_free_installments: Number(paySettings.interest_free_installments ?? 0),
 installment_interest_rate: Number(paySettings.installment_interest_rate ?? 0),
 },
 };
}

export const getPaymentSettings = createServerFn({ method: "GET" }).handler(
 _getPaymentSettings as any,
);

export const savePaymentSettingsSchema = z.object({
 payment_processing_mode: z.enum(["platform_gateway", "direct_store"]).optional(),
 pix_key: z.string().max(255).optional().or(z.literal("")),
 payment_instructions: z.string().max(1000).optional().or(z.literal("")),
 pix_discount_percentage: z.number().min(0).max(100).optional().default(0),
 max_installments: z.number().int().min(1).max(12).optional().default(12),
 interest_free_installments: z.number().int().min(1).max(12).optional().default(3),
 installment_interest_rate: z.number().min(0).max(100).optional().default(2.99),
});

export const savePaymentSettings = createServerFn({ method: "POST" })
 .validator(savePaymentSettingsSchema)
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin"]);

 const db = getServerClient();

 // Fetch existing settings
 const { data: store } = await db
 .from("stores")
 .select("settings")
 .eq("id", identity.store_id)
 .single();

 const currentSettings = (store?.settings || {}) as Record<string, any>;
 const { pix_key, payment_instructions, ...extra } = data;

 const updatedSettings = {
 ...currentSettings,
 payment_settings: {
 ...(currentSettings.payment_settings || {}),
 ...extra,
 },
 };

 const { error } = await db
 .from("stores")
 .update({
 pix_key,
 payment_instructions,
 settings: updatedSettings,
 })
 .eq("id", identity.store_id);

 if (error) throw new Error("Erro ao salvar configurações de pagamento: " + error.message);

 return { status: "success" as const };
 });

export const getGlobalPaymentPolicy = createServerFn({ method: "GET" })
  .handler(async () => {
    const { resolveStorePaymentPolicy } = await import("@/lib/pricing/payment-policy");
    const identity = await getServerIdentity();
    if (!identity?.store_id) {
      return resolveStorePaymentPolicy(null);
    }
    const db = getServerClient();
    const { data: store } = await db
      .from("stores")
      .select("id, pix_key, payment_instructions, settings")
      .eq("id", identity.store_id)
      .maybeSingle();

    return resolveStorePaymentPolicy(store);
  });

export const saveGlobalPaymentPolicy = createServerFn({ method: "POST" })
  .validator(async (raw: unknown) => {
    const { GlobalPaymentPolicySchema } = await import("@/lib/pricing/payment-policy");
    return GlobalPaymentPolicySchema.parse(raw);
  })
  .handler(async ({ data: policy }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "finance"]);

    const db = getServerClient();
    const { data: store } = await db
      .from("stores")
      .select("id, settings")
      .eq("id", identity.store_id)
      .single();

    const currentSettings = (store?.settings || {}) as Record<string, any>;
    const onlineCard = policy.channels.online_store.methods.credit_card;
    const onlinePix = policy.channels.online_store.methods.pix;

    // Espelha campos legados para retrocompatibilidade 100% sem quebrar consumidores antigos
    const updatedSettings = {
      ...currentSettings,
      payment_policy_v2: policy,
      payment_processing_mode: policy.processing_mode,
      service_payment_policy: policy.channels.online_store.methods.deposit_and_balance.enabled
        ? "deposit_and_balance"
        : "online_full",
      service_deposit_percentage: Math.round(policy.deposit_policy.default_deposit_bps / 100),
      service_full_payment_before_departure: policy.deposit_policy.require_full_payment_before_departure,
      service_balance_deadline_days: policy.deposit_policy.default_balance_deadline_days,
      payment_settings: {
        ...(currentSettings.payment_settings || {}),
        pix_discount_percentage: Number((onlinePix.max_discount_bps / 100).toFixed(2)),
        max_installments: onlineCard.max_installments,
        interest_free_installments: onlineCard.interest_free_installments,
        installment_interest_rate: Number((onlineCard.monthly_interest_rate_bps / 100).toFixed(2)),
      },
      custom_checkout_fields: policy.onboarding_requirements.custom_fields,
      checkout_config: {
        ...(currentSettings.checkout_config || {}),
        cpf_on_receipt: {
          ...(currentSettings.checkout_config?.cpf_on_receipt || {}),
          required: policy.onboarding_requirements.require_cpf_on_checkout,
        },
      },
    };

    const { error } = await db
      .from("stores")
      .update({
        pix_key: policy.pix_key || null,
        payment_instructions: policy.payment_instructions || null,
        settings: updatedSettings,
      })
      .eq("id", identity.store_id);

    if (error) {
      throw new Error(`Falha ao salvar política global de pagamento: ${error.message}`);
    }

    return { status: "success" as const, policy };
  });

/**
 * Public-facing: Returns PIX key and payment instructions for a specific order.
 * Uses service role so it's safe to call from customer-facing server functions.
 * The order's store_id is used to look up the store, ensuring tenant isolation.
 */
export async function getStorePaymentInfoByOrderId(orderId: string) {
 const db = getServerClient();

 // Get the store_id from the order (service role bypasses RLS safely)
 const { data: order } = await db.from("orders").select("store_id").eq("id", orderId).single();

 if (!order?.store_id) return null;

 const { data: store } = await db
 .from("stores")
 .select("pix_key, payment_instructions")
 .eq("id", order.store_id)
 .single();

 return store || null;
}

const HardRefreshInputSchema = z.object({
 confirmText: z.string(),
 storeId: z.string().uuid().optional().nullable(),
 includeCatalog: z.boolean().optional().default(false),
 includeWhatsappMetadata: z.boolean().optional().default(true),
});

const OFFLOAD_OPERATIONAL_RESET_TABLES = [
 "lead_conversion_telemetry",
 "abandoned_carts_log",
 "user_form_submissions_log",
 "ad_telemetry_events",
 "pixel_dispatch_log",
 "pwa_telemetry",
 "whatsapp_channel_audit_events",
 "chat_access_audit_events",
] as const;

const HardRefreshPreviewInputSchema = z
 .object({
  storeId: z.string().uuid().optional().nullable(),
 })
 .optional();

async function safeCountByColumn(
 db: any,
 table: string,
 column: string,
 value: string,
): Promise<number> {
 try {
  const { count, error } = await db
   .from(table)
   .select("id", { count: "exact", head: true })
   .eq(column, value);
  if (error) return 0;
  return Number(count || 0);
 } catch {
  return 0;
 }
}

export async function _getHardRefreshPreview(
 input?: z.infer<typeof HardRefreshPreviewInputSchema>,
): Promise<HardRefreshPreview> {
 const identity = await getServerIdentity();
 const targetStoreId =
  input?.storeId ||
  identity.store_id ||
  identity.memberships?.[0]?.store_id ||
  null;

 assertStoreAccess(identity, undefined, targetStoreId);

 if (!identity.store_id) {
  throw new Error("Nenhuma empresa ativa encontrada para inspecionar os dados.");
 }

 const storeId = identity.store_id;
 let canExecute = false;
 try {
  assertOwnerAccess(identity, storeId);
  canExecute = true;
 } catch {
  canExecute = false;
 }

 const db = getServerClient();
 const [
  leadsCrm,
  crmLeads,
  launchLeads,
  customers,
  chatThreads,
  whContacts,
  whWebhooks,
  whGroups,
  quotes,
  travelQuotes,
  quoteSessions,
  proposals,
  trips,
  tasks,
  contracts,
  travelContracts,
  financialTx,
  receivables,
  commercialInvoices,
  orders,
  products,
  categories,
  hotOffers,
 ] = await Promise.all([
  safeCountByColumn(db, "leads_crm", "store_id", storeId),
  safeCountByColumn(db, "crm_leads", "store_id", storeId),
  safeCountByColumn(db, "launch_leads", "store_id", storeId),
  safeCountByColumn(db, "customers_crm", "store_id", storeId),
  safeCountByColumn(db, "chat_threads", "store_id", storeId),
  safeCountByColumn(db, "whatsapp_contact_identities", "store_id", storeId),
  safeCountByColumn(db, "whatsapp_provider_webhook_events", "store_id", storeId),
  safeCountByColumn(db, "whatsapp_groups_directory", "store_id", storeId),
  safeCountByColumn(db, "quotes", "store_id", storeId),
  safeCountByColumn(db, "travel_quotes", "store_id", storeId),
  safeCountByColumn(db, "travel_quote_sessions", "agency_id", storeId),
  safeCountByColumn(db, "travel_proposals", "store_id", storeId),
  safeCountByColumn(db, "tourism_trips", "store_id", storeId),
  safeCountByColumn(db, "workspace_tasks", "store_id", storeId),
  safeCountByColumn(db, "contracts", "store_id", storeId),
  safeCountByColumn(db, "travel_contracts", "store_id", storeId),
  safeCountByColumn(db, "financial_transactions", "store_id", storeId),
  safeCountByColumn(db, "receivables", "store_id", storeId),
  safeCountByColumn(db, "commercial_invoices", "store_id", storeId),
  safeCountByColumn(db, "orders", "store_id", storeId),
  safeCountByColumn(db, "products", "store_id", storeId),
  safeCountByColumn(db, "categories", "store_id", storeId),
  safeCountByColumn(db, "hot_offers", "store_id", storeId),
 ]);

 const counts = {
  leads: leadsCrm + crmLeads + launchLeads,
  customers,
  chat_threads: chatThreads,
  whatsapp_records: whContacts + whWebhooks + whGroups,
  quotes: quotes + travelQuotes + quoteSessions,
  proposals,
  trips,
  tasks,
  contracts: contracts + travelContracts,
  financial: financialTx + receivables + commercialInvoices,
  orders,
  catalog: products + categories + hotOffers,
 };

 const total_operational =
  counts.leads +
  counts.customers +
  counts.chat_threads +
  counts.whatsapp_records +
  counts.quotes +
  counts.proposals +
  counts.trips +
  counts.tasks +
  counts.contracts +
  counts.financial +
  counts.orders;

 return {
  store_id: storeId,
  can_execute: canExecute,
  actor_role: String(identity.role || "staff"),
  counts,
  total_operational,
  total_catalog: counts.catalog,
 };
}

export const getHardRefreshPreview = createServerFn({ method: "GET" })
 .validator(HardRefreshPreviewInputSchema)
 .handler(async ({ data }) => _getHardRefreshPreview(data));

export async function _executeHardRefresh(
 input: z.infer<typeof HardRefreshInputSchema>,
): Promise<HardRefreshResult> {
 const identity = await getServerIdentity();
 const targetStoreId =
  input.storeId ||
  identity.store_id ||
  identity.memberships?.[0]?.store_id ||
  null;

 assertOwnerAccess(identity, targetStoreId);

 if (!identity.store_id) {
  throw new Error("Nenhuma empresa ativa encontrada para executar o Hard Refresh.");
 }

 const normalizedConfirm = normalizeHardRefreshConfirmText(input.confirmText);
 if (!isValidHardRefreshConfirmText(normalizedConfirm)) {
  throw new Error(
   `Frase de segurança incorreta. Digite exatamente: ${CANONICAL_HARD_REFRESH_CONFIRM_PHRASE}`,
  );
 }

 const includeCatalog = Boolean(input.includeCatalog);
 const includeWhatsappMetadata = input.includeWhatsappMetadata !== false;

 const db = getServerClient();
 const { data, error } = await db.rpc("execute_hard_refresh", {
  p_confirm_text: normalizedConfirm,
  p_store_id: identity.store_id,
  p_actor_id: identity.id,
  p_include_catalog: includeCatalog,
  p_include_whatsapp_metadata: includeWhatsappMetadata,
 });

 if (error) {
  const errCode = (error as any)?.code || "RPC_ERROR";
  logSystemError({
   route: "store.executeHardRefresh",
   contractName: "executeHardRefresh",
   tableName: "execute_hard_refresh",
   error,
   userId: identity.id,
   payload: {
    store_id: identity.store_id,
    includeCatalog,
    includeWhatsappMetadata,
    code: errCode,
    details: (error as any)?.details || null,
    hint: (error as any)?.hint || null,
   },
   severity: "critical",
  });

  if (errCode === "PGRST202") {
   throw new Error(
    "A função de Hard Refresh no banco de dados está desatualizada (migration 20270721000000 pendente). Aplique a migration antes de zerar a conta.",
   );
  }
  throw new Error(`Falha ao zerar dados da conta (${errCode}): ${error.message}`);
 }

 const rpcPayload = (data && typeof data === "object" ? data : {}) as Record<string, any>;
 const rpcStats = (rpcPayload.stats && typeof rpcPayload.stats === "object"
  ? rpcPayload.stats
  : {}) as Record<string, any>;
 const deletedCounts: Record<string, number> = {
  ...((rpcPayload.deleted_counts && typeof rpcPayload.deleted_counts === "object"
   ? rpcPayload.deleted_counts
   : {}) as Record<string, number>),
 };

 // Limpeza transparente de telemetria operacional do tenant roteada no Offload DB
 let offloadRowsDeleted = 0;
 const offloadWarnings: string[] = [];
 const offloadTargets = includeWhatsappMetadata
  ? OFFLOAD_OPERATIONAL_RESET_TABLES
  : OFFLOAD_OPERATIONAL_RESET_TABLES.filter(
     (t) => t !== "whatsapp_channel_audit_events",
    );

 for (const tbl of offloadTargets) {
  try {
   const res = await (db as any)
    .from(tbl)
    .delete({ count: "exact" })
    .eq("store_id", identity.store_id);
   if (res?.error) {
    offloadWarnings.push(`${tbl}: ${res.error.message}`);
   } else if (typeof res?.count === "number" && res.count > 0) {
    offloadRowsDeleted += res.count;
    deletedCounts[tbl] = (deletedCounts[tbl] || 0) + res.count;
   }
  } catch (offloadErr: any) {
   offloadWarnings.push(`${tbl}: ${offloadErr?.message || "erro de conexão"}`);
  }
 }

 const primaryTotal = Number(
  rpcPayload.total_rows_deleted ?? rpcStats.total_rows_deleted ?? 0,
 );
 const totalRowsDeleted = primaryTotal + offloadRowsDeleted;

 try {
  await logAuditAction(
   identity,
   "ACCOUNT_HARD_REFRESH",
   "store",
   identity.store_id,
   {
    include_catalog: includeCatalog,
    include_whatsapp_metadata: includeWhatsappMetadata,
    total_rows_deleted: totalRowsDeleted,
    offload_rows_deleted: offloadRowsDeleted,
    offload_warnings: offloadWarnings,
    deleted_counts: deletedCounts,
   },
   {
    route: "/workspace/configuracoes?tab=sistema",
    description: `Hard Refresh concluído (${totalRowsDeleted} registros removidos)`,
   },
  );
 } catch (auditErr) {
  logSystemError({
   route: "store.executeHardRefresh.audit",
   contractName: "executeHardRefresh",
   tableName: "audit_logs",
   error: auditErr,
   userId: identity.id,
   severity: "warn",
  });
 }

 clearIdentityCache(identity.id);

 return {
  success: true,
  status: "success",
  store_id: String(rpcPayload.store_id || identity.store_id),
  message:
   typeof rpcPayload.message === "string" && rpcPayload.message.trim()
    ? rpcPayload.message
    : `Hard Refresh concluído com sucesso (${totalRowsDeleted} registros removidos).`,
  total_rows_deleted: totalRowsDeleted,
  deleted_counts: deletedCounts,
  ...(offloadWarnings.length > 0 ? { offload_warnings: offloadWarnings } : {}),
  stats: {
   orders: Number(rpcStats.orders ?? 0),
   leads: Number(rpcStats.leads ?? 0),
   customers: Number(rpcStats.customers ?? 0),
   trips: Number(rpcStats.trips ?? 0),
   proposals: Number(rpcStats.proposals ?? 0),
   quotes: Number(rpcStats.quotes ?? 0),
   tasks: Number(rpcStats.tasks ?? 0),
   chat_threads: Number(rpcStats.chat_threads ?? 0),
   whatsapp_records: Number(rpcStats.whatsapp_records ?? 0),
   contracts: Number(rpcStats.contracts ?? 0),
   financial: Number(rpcStats.financial ?? 0),
   products: Number(rpcStats.products ?? 0),
   total_rows_deleted: totalRowsDeleted,
   offload_rows_deleted: offloadRowsDeleted,
  },
 };
}

export const executeHardRefresh = createServerFn({ method: "POST" })
 .validator(HardRefreshInputSchema)
 .handler(async ({ data }) => _executeHardRefresh(data));

// ---------------------------------------------------------------------------
// Horários de Funcionamento — Microfase G
// Persistido em stores.settings.working_hours como JSONB.
// Schema canônico: { [day]: { open: boolean, intervals: [{from, to}] } }
// ---------------------------------------------------------------------------

/** Dias da semana canônicos */
export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export const WEEKDAY_LABELS: Record<Weekday, string> = {
 mon: "Segunda",
 tue: "Terça",
 wed: "Quarta",
 thu: "Quinta",
 fri: "Sexta",
 sat: "Sábado",
 sun: "Domingo",
};

/** Horário padrão caso não exista configuração */
export const DEFAULT_WORKING_HOURS: WorkingHours = {
 mon: { open: true, intervals: [{ from: "09:00", to: "18:00" }] },
 tue: { open: true, intervals: [{ from: "09:00", to: "18:00" }] },
 wed: { open: true, intervals: [{ from: "09:00", to: "18:00" }] },
 thu: { open: true, intervals: [{ from: "09:00", to: "18:00" }] },
 fri: { open: true, intervals: [{ from: "09:00", to: "18:00" }] },
 sat: { open: false, intervals: [] },
 sun: { open: false, intervals: [] },
};

const timeIntervalSchema = z.object({
 from: z.string().regex(/^\d{2}:\d{2}$/, "Formato HH:MM"),
 to: z.string().regex(/^\d{2}:\d{2}$/, "Formato HH:MM"),
});

const dayScheduleSchema = z.object({
 open: z.boolean(),
 intervals: z.array(timeIntervalSchema),
});

export const workingHoursSchema = z.object({
 mon: dayScheduleSchema,
 tue: dayScheduleSchema,
 wed: dayScheduleSchema,
 thu: dayScheduleSchema,
 fri: dayScheduleSchema,
 sat: dayScheduleSchema,
 sun: dayScheduleSchema,
});

/** Retorna os horários de funcionamento da loja */
export const getWorkingHours = createServerFn({ method: "GET" }).handler(async () => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager"]);

 const db = getServerClient();
 const { data: store, error } = await db
 .from("stores")
 .select("settings")
 .eq("id", identity.store_id)
 .single();

 if (error) {
   throw new Error("Erro ao carregar horários: " + error.message);
 }

 const raw = (store?.settings as any)?.working_hours;
 if (!raw) return DEFAULT_WORKING_HOURS;

 // Valida e normaliza o schema — coluna legada pode ter formato diferente
 const parsed = workingHoursSchema.safeParse(raw);
 return parsed.success ? parsed.data : DEFAULT_WORKING_HOURS;
});

/** Salva os horários de funcionamento */
export const saveWorkingHours = createServerFn({ method: "POST" })
 .validator(workingHoursSchema)
 .handler(async ({ data: workingHours }) => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin"]);

 const db = getServerClient();

 // Lê settings atuais para fazer merge (não sobrescrever outros campos)
 const { data: store } = await db
 .from("stores")
 .select("settings")
 .eq("id", identity.store_id)
 .single();

 const currentSettings = (store?.settings as Record<string, any>) || {};

 const { error } = await db
 .from("stores")
 .update({
 settings: {
 ...currentSettings,
 working_hours: workingHours,
 },
 })
 .eq("id", identity.store_id);

 if (error) throw new Error("Erro ao salvar horários: " + error.message);
 return { success: true };
 });

/**
 * Retorna os intervalos disponíveis de uma data para o booking engine.
 * Usado por getAvailableSlots para substituir o hardcode 09:00-18:00.
 */
export async function getWorkingIntervalsForDate(
 storeId: string,
 date: string, // "YYYY-MM-DD"
): Promise<TimeInterval[]> {
 const db = getServerClient();
 const { data: store } = await db.from("stores").select("settings").eq("id", storeId).single();

 const raw = (store?.settings as any)?.working_hours as WorkingHours | undefined;
 if (!raw) return [{ from: "09:00", to: "18:00" }]; // fallback seguro

 // Mapear dia da semana
 const dayIndex = new Date(date + "T12:00:00Z").getUTCDay(); // 0=Sun, 1=Mon...
 const dayMap: Record<number, Weekday> = {
 0: "sun",
 1: "mon",
 2: "tue",
 3: "wed",
 4: "thu",
 5: "fri",
 6: "sat",
 };
 const dayKey = dayMap[dayIndex];
 const schedule = raw[dayKey];

 if (!schedule?.open || !schedule.intervals?.length) return [];
 return schedule.intervals;
}

// --- GESTÃO DE MÚLTIPLAS LOJAS DO LOJISTA ---

export const getMyStoresList = createServerFn({ method: "GET" }).handler(async () => {
 try {
 const db = getServerClient();

 // 1. Resolver usuário autenticado e perfil
 const identity = await getServerIdentity();
 const userId = identity.id;
 const userRole = identity.role;
 const isPlatformAdmin =
 userRole === "platform_admin" ||
 userRole === "master" ||
 userRole === "superadmin";

 if (!userId) {
 return [];
 }

  // 2. Coletar IDs de lojas na tabela canônica workspace_members e por context_profile_id
  const storeIdsSet = new Set<string>();
  const roleByStoreId: Record<string, string> = {};

  try {
    const { data: wmRows, error: wmErr } = await db
      .from("workspace_members")
      .select("store_id, role")
      .or(`profile_id.eq.${userId},user_id.eq.${userId}`);

    if (wmErr) {
      console.warn("[stores] Erro ao buscar workspace_members em getMyStoresList:", wmErr.message);
    }

    (wmRows || []).forEach((m: any) => {
      if (m.store_id) {
        storeIdsSet.add(m.store_id);
        roleByStoreId[m.store_id] = m.role || "owner";
      }
    });
  } catch (memErr) {
    console.warn("[stores] Erro ao buscar memberships em getMyStoresList:", memErr);
  }

  // Também inclui lojas criadas pelo perfil via owner_id
  try {
    const { data: directStores } = await db
      .from("stores")
      .select("id")
      .eq("owner_id", userId);

    (directStores || []).forEach((st: any) => {
      if (st.id) {
        storeIdsSet.add(st.id);
        if (!roleByStoreId[st.id]) {
          roleByStoreId[st.id] = "owner";
        }
      }
    });
  } catch (directErr) {
    console.warn("[stores] Erro ao buscar context_profile_id em getMyStoresList:", directErr);
  }

  // Também inclui qualquer store_id presente nos memberships resolvidos pela identity
  (identity.memberships || []).forEach((m: any) => {
    if (m.store_id) {
      storeIdsSet.add(m.store_id);
      if (!roleByStoreId[m.store_id]) {
        roleByStoreId[m.store_id] = m.role || "owner";
      }
    }
  });
 // 3. Montar query de lojas
 let query = db
 .from("stores")
 .select("id, name, slug, phone, email, cnpj, address, city, state, description, settings, logo_url, created_at, is_active");

 if (storeIdsSet.size > 0) {
 query = query.in("id", Array.from(storeIdsSet)).order("created_at", { ascending: false });
 } else if (isPlatformAdmin) {
 // Para administradores da plataforma sem lojas associadas, retorna exclusivamente a matriz institucional
 query = query.eq("is_platform_root", true).limit(1);
 } else {
 return [];
 }

 const { data: stores, error } = await query;
 if (error) {
 console.error("[stores] Erro ao listar lojas:", error);
 return [];
 }

 const activeStoreId = identity.store_id;

 // 4. Enriquecer lojas com metadados e contagem de produtos em lote (S20: Elimina N+1)
 const storeList = stores || [];
 const storeIds = storeList.map((st: any) => st.id).filter(Boolean);
 const productCountMap = new Map<string, number>();

 if (storeIds.length > 0) {
 try {
 const { data: prods } = await db
 .from("products")
 .select("store_id")
 .in("store_id", storeIds);

 if (prods) {
 for (const p of prods) {
 if (p.store_id) {
 productCountMap.set(p.store_id, (productCountMap.get(p.store_id) || 0) + 1);
 }
 }
 }
 } catch {
 // Fallback silencioso para contagem
 }
 }

 const enriched = storeList.map((st: any) => {
 const productCount = productCountMap.get(st.id) || 0;

 const settings = (st.settings as Record<string, any>) || {};
 const bannerUrl = settings.bannerUrl || settings.banner_url || null;
 const logoUrl = st.logo_url || settings.logoUrl || settings.logo_url || null;
 const type = settings.type || settings.segment || settings.niche || "ecommerce";
 const status = st.is_active === false ? "inactive" : (settings.status || "active");

 return {
 id: st.id,
 name: st.name,
 slug: st.slug,
 type,
 logo_url: logoUrl,
 banner_url: bannerUrl,
 phone: st.phone || "",
 email: st.email || "",
 cnpj: st.cnpj || "",
 address: st.address || "",
 city: st.city || "",
 state: st.state || "",
 description: st.description || "",
 status,
 settings,
 created_at: st.created_at,
 role: roleByStoreId[st.id] || (isPlatformAdmin ? "owner" : "member"),
 is_active_context: st.id === activeStoreId,
 product_count: productCount,
 };
 });

 return enriched;
 } catch (err) {
 console.error("[stores] Falha geral em getMyStoresList:", err);
 return [];
 }
});

export const updateStoreDetailsSchema = z.object({
 store_id: z.string().uuid(),
 name: z.string().min(2, "Nome deve ter pelo menos 2 caracteres").max(100),
 slug: z.string().min(2).max(100).optional(),
 type: z.string().optional(),
 description: z.string().max(500).optional().nullable(),
 logo_url: z.string().optional().nullable(),
 banner_url: z.string().optional().nullable(),
 phone: z.string().max(30).optional().nullable(),
 email: z.string().email().optional().or(z.literal("")).nullable(),
 city: z.string().max(100).optional().nullable(),
 state: z.string().max(2).optional().nullable(),
 address: z.string().max(250).optional().nullable(),
 cnpj: z.string().max(20).optional().nullable(),
 hide_address_completely: z.boolean().optional(),
 is_address_public: z.boolean().optional(),
 status: z.enum(["active", "draft", "maintenance"]).optional(),
});

export async function _updateStoreDetails(data: z.infer<typeof updateStoreDetailsSchema>) {
 const identity = await getServerIdentity();
 const db = getServerClient();

 // Permissão estrita de proprietário com isolamento multi-tenant
 assertOwnerAccess(identity, data.store_id);

 const { data: currentStore, error: readErr } = await db
 .from("stores")
 .select("settings")
 .eq("id", data.store_id)
 .single();

 if (readErr) {
 throw new Error("Erro ao ler configurações atuais da loja: " + readErr.message);
 }

 const currentSettings = (currentStore?.settings as Record<string, any>) || {};
 const updatedSettings = {
 ...currentSettings,
 ...(data.logo_url !== undefined ? { logoUrl: data.logo_url } : {}),
 ...(data.banner_url !== undefined ? { bannerUrl: data.banner_url } : {}),
 ...(data.type !== undefined ? { type: data.type } : {}),
 ...(data.status !== undefined ? { status: data.status } : {}),
 hide_address_completely: data.hide_address_completely !== undefined ? data.hide_address_completely : (currentSettings.hide_address_completely ?? false),
 is_address_public: data.is_address_public !== undefined ? data.is_address_public : (data.hide_address_completely ? false : (currentSettings.is_address_public ?? true)),
 };

 const updatePayload: Record<string, any> = {
 name: data.name,
 description: data.description || null,
 phone: data.phone || null,
 email: data.email || null,
 city: data.city || null,
 state: data.state || null,
 address: data.address || null,
 cnpj: data.cnpj || null,
 settings: updatedSettings,
 };

 if (data.slug) {
 updatePayload.slug = data.slug.toLowerCase().trim().replace(/[^a-z0-9-]/g, "-");
 }
 if (data.logo_url !== undefined) {
 updatePayload.logo_url = data.logo_url;
 }
 if (data.banner_url !== undefined) {
 updatePayload.banner_url = data.banner_url;
 }

 const { error: storeError } = await db
 .from("stores")
 .update(updatePayload)
 .eq("id", data.store_id);

 if (storeError) {
 console.error("[updateStoreDetails] Erro ao atualizar store:", storeError);
 throw new Error("Erro ao atualizar loja: " + storeError.message);
 }

 // Sincroniza logo, banner e cache de identidade em todas as superfícies
 await syncStoreBrandVisualAssets(db, data.store_id, {
   logoUrl: data.logo_url,
   bannerUrl: data.banner_url,
   identityUserId: identity.id,
 });

  return { success: true, store_id: data.store_id, name: data.name };
}

export const updateStoreDetails = createServerFn({ method: "POST" })
 .validator(updateStoreDetailsSchema)
 .handler(async ({ data }) => _updateStoreDetails(data));

// --- SEÇÕES CUSTOMIZÁVEIS DA PÁGINA PÚBLICA (ESTILO WIX/APP EDITOR) ---

export const storePageSectionSchema = z.object({
  id: z.string().uuid().optional(),
  store_id: z.string().uuid().optional(),
  section_type: z.enum([
    "banner_carousel",
    "highlight_cards",
    "featured_services",
    "custom_text_block",
    "infinite_feed",
    "contact_hours",
    "coupons_grid",
  ]),
  section_order: z.number().int().default(0),
  title: z.string().nullable().optional(),
  config: z.record(z.any()).default({}),
  is_active: z.boolean().default(true),
});

export const getStorePublicProfileWithSections = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string().optional(), store_id: z.string().uuid().optional() }))
  .handler(async ({ data }) => {
    const db = getServerClient();
    let query = db.from("stores").select(`
      id, name, slug, description, phone, email, address, city, state, cnpj,
      logo_url, banner_url, settings, plan_tier, enabled_modules, created_at
    `);

    if (data.slug) {
      query = query.eq("slug", data.slug);
    } else if (data.store_id) {
      query = query.eq("id", data.store_id);
    } else {
      return null;
    }

    const { data: store, error } = await query.maybeSingle();
    if (!store || error) return null;

    const { data: sections } = await db
      .from("store_page_sections")
      .select("*")
      .eq("store_id", store.id)
      .eq("is_active", true)
      .order("section_order", { ascending: true });

    const [productsCount, reviewsRes, followersCount] = await Promise.all([
      db.from("products").select("id", { count: "exact", head: true }).eq("store_id", store.id).in("status", ["published", "active"]),
      db.from("deal_reviews").select("rating").eq("store_id", store.id),
      db.from("store_followers").select("customer_id", { count: "exact", head: true }).eq("store_id", store.id),
    ]);

    const reviews = reviewsRes.data || [];
    const avgRating =
      reviews.length > 0
        ? Number((reviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0) / reviews.length).toFixed(1))
        : 0;

    return {
      store,
      sections: sections || [],
      stats: {
        total_products: productsCount.count || 0,
        total_reviews: reviews.length,
        average_rating: avgRating,
        followers_count: followersCount.count || 0,
      },
    };
  });

export const getStorePageSections = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid().optional() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const targetStoreId = data.store_id || identity.store_id;
    if (!targetStoreId) throw new Error("Store ID não fornecido");
    assertStoreAccess(identity, ["owner", "admin", "manager"], targetStoreId);

    const db = getServerClient();
    const { data: sections, error } = await db
      .from("store_page_sections")
      .select("*")
      .eq("store_id", targetStoreId)
      .order("section_order", { ascending: true });

    if (error) throw new Error(error.message);
    return sections || [];
  });

export const saveStorePageSectionsOrder = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid().optional(),
      ordered_section_ids: z.array(z.string().uuid()),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const targetStoreId = data.store_id || identity.store_id;
    if (!targetStoreId) throw new Error("Store ID não fornecido");
    assertStoreAccess(identity, ["owner", "admin", "manager"], targetStoreId);

    const db = getServerClient();
    const updates = data.ordered_section_ids.map((id, index) =>
      db
        .from("store_page_sections")
        .update({ section_order: index })
        .eq("id", id)
        .eq("store_id", targetStoreId),
    );

    await Promise.all(updates);
    return { success: true };
  });

export const upsertStorePageSection = createServerFn({ method: "POST" })
  .validator(storePageSectionSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const targetStoreId = data.store_id || identity.store_id;
    if (!targetStoreId) throw new Error("Store ID não fornecido");
    assertStoreAccess(identity, ["owner", "admin", "manager"], targetStoreId);

    const db = getServerClient();
    const payload = {
      store_id: targetStoreId,
      section_type: data.section_type,
      section_order: data.section_order,
      title: data.title || null,
      config: data.config,
      is_active: data.is_active,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await db
        .from("store_page_sections")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", targetStoreId)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return updated;
    } else {
      const { data: created, error } = await db
        .from("store_page_sections")
        .insert(payload)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return created;
    }
  });

export const deleteStorePageSection = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid(), store_id: z.string().uuid().optional() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const targetStoreId = data.store_id || identity.store_id;
    if (!targetStoreId) throw new Error("Store ID não fornecido");
    assertStoreAccess(identity, ["owner", "admin", "manager"], targetStoreId);

    const db = getServerClient();
    const { error } = await db
      .from("store_page_sections")
      .delete()
      .eq("id", data.id)
      .eq("store_id", targetStoreId);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const getStoreDashboardSummary = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid().optional() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const targetStoreId = data.store_id || identity.store_id;
    if (!targetStoreId) throw new Error("Store ID não fornecido");
    assertStoreAccess(identity, ["owner", "admin", "manager", "staff"], targetStoreId);

    const db = getServerClient();
    const today = new Date().toISOString().split("T")[0];

    const [storeRes, productsRes, ordersRes, pendingOrdersRes] = await Promise.all([
      db
        .from("stores")
        .select("id, name, slug, logo_url, plan_tier, enabled_modules")
        .eq("id", targetStoreId)
        .single(),
      db
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("store_id", targetStoreId)
        .eq("status", "active"),
      db
        .from("orders")
        .select("total_cents")
        .eq("store_id", targetStoreId)
        .gte("created_at", today),
      db
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("store_id", targetStoreId)
        .eq("status", "pending"),
    ]);

    const store = storeRes.data;
    const activeProducts = productsRes.count || 0;
    const todayOrders = ordersRes.data || [];
    const todayRevenueCents = todayOrders.reduce((sum, o) => sum + (o.total_cents || 0), 0);
    const pendingOrdersCount = pendingOrdersRes.count || 0;

    return {
      store,
      metrics: {
        activeProducts,
        todayOrdersCount: todayOrders.length,
        todayRevenueCents,
        pendingOrdersCount,
      },
    };
  });

// ---------------------------------------------------------------------------
// UPDATE STORE PROFILE (CANONICAL IN-PAGE & DIRECTORY SYNC)
// ---------------------------------------------------------------------------
export const UpdateStoreProfileSchema = z.object({
  storeId: z.string().uuid(),
  name: z.string().min(2, "Nome da empresa é obrigatório").max(120).optional(),
  slug: z.string().min(2).max(100).optional(),
  description: z.string().max(1000).optional().nullable(),
  category: z.string().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  whatsapp: z.string().max(30).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  address: z.string().max(250).optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  state: z.string().max(2).optional().nullable(),
  logo_url: z.string().optional().nullable(),
  banner_url: z.string().optional().nullable(),
  cover_url: z.string().optional().nullable(),
  website: z.string().optional().nullable(),
  instagram: z.string().optional().nullable(),
  working_hours: z.string().optional().nullable(),
  biolinks: z.array(z.object({
    id: z.string().optional(),
    title: z.string(),
    url: z.string(),
    icon: z.string().optional(),
    highlight: z.boolean().optional(),
  })).optional(),
});

export const updateStoreProfileFn = createServerFn({ method: "POST" })
  .validator(UpdateStoreProfileSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const db = getServerClient();

    // Autorização Zero-Trust: usuário deve pertencer explicitamente à loja alvo (ou ser Admin Master)
    const isMaster = isPlatformAdminIdentity(identity);
    const hasScopedStoreAccess =
      identity.store_id === data.storeId ||
      (Array.isArray(identity.memberships) &&
        identity.memberships.some(
          (m) => m.store_id === data.storeId && ["owner", "admin", "manager", "proprietario"].includes((m.role || "").toLowerCase()),
        ));

    if (!isMaster && !hasScopedStoreAccess) {
      const { data: membership } = await db
        .from("workspace_members")
        .select("role")
        .eq("store_id", data.storeId)
        .eq("profile_id", identity.id)
        .maybeSingle();

      if (!membership || !["owner", "admin", "manager"].includes(membership.role)) {
        throw new Error("Acesso não autorizado para editar esta empresa.");
      }
    }

    const { data: currentStore, error: fetchErr } = await db
      .from("stores")
      .select("id, name, slug, settings, organization_id")
      .eq("id", data.storeId)
      .single();

    if (fetchErr || !currentStore) {
      throw new Error("Empresa não encontrada no banco de dados.");
    }

    const currentSettings = (currentStore.settings as Record<string, any>) || {};

    let finalSlug = currentStore.slug;
    if (data.slug && data.slug !== currentStore.slug) {
      finalSlug = await resolveUniqueStoreSlug(db, data.name || currentStore.name, data.slug, data.storeId);
      if (currentStore.organization_id) {
        await db.from("organizations").update({ slug: finalSlug }).eq("id", currentStore.organization_id);
      }
    }

    const updatedSettings = {
      ...currentSettings,
      ...(data.category !== undefined ? { category: data.category, segment: data.category, niche: data.category } : {}),
      ...(data.website !== undefined ? { website: data.website, websiteUrl: data.website } : {}),
      ...(data.instagram !== undefined ? { instagram: data.instagram, instagramHandle: data.instagram } : {}),
      ...(data.whatsapp !== undefined ? { whatsapp: data.whatsapp, contactWhatsapp: data.whatsapp } : {}),
      ...(data.working_hours !== undefined ? { working_hours: data.working_hours, businessHours: data.working_hours } : {}),
      ...(data.biolinks !== undefined ? { biolinks: data.biolinks } : {}),
      ...(data.logo_url !== undefined ? { logoUrl: data.logo_url, logo_url: data.logo_url } : {}),
      ...(data.banner_url !== undefined ? { bannerUrl: data.banner_url, banner_url: data.banner_url } : {}),
      ...(data.cover_url !== undefined ? { cover_url: data.cover_url } : {}),
    };

    const storeUpdates: Record<string, any> = {
      settings: updatedSettings,
      updated_at: new Date().toISOString(),
    };

    if (data.name !== undefined) storeUpdates.name = data.name;
    if (finalSlug !== undefined) storeUpdates.slug = finalSlug;
    if (data.description !== undefined) storeUpdates.description = data.description;
    if (data.phone !== undefined) storeUpdates.phone = data.phone;
    if (data.email !== undefined) storeUpdates.email = data.email;
    if (data.address !== undefined) storeUpdates.address = data.address;
    if (data.city !== undefined) storeUpdates.city = data.city;
    if (data.state !== undefined) storeUpdates.state = data.state;
    if (data.logo_url !== undefined) storeUpdates.logo_url = data.logo_url;
    if (data.banner_url !== undefined) storeUpdates.banner_url = data.banner_url;

    const { error: storeUpdateErr } = await db
      .from("stores")
      .update(storeUpdates)
      .eq("id", data.storeId);

    if (storeUpdateErr) {
      throw new Error("Erro ao atualizar empresa: " + storeUpdateErr.message);
    }

    try {
      const listingUpdates: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (data.name !== undefined) listingUpdates.business_name = data.name;
      if (data.category !== undefined) listingUpdates.category = data.category;
      if (data.description !== undefined) listingUpdates.description = data.description;
      if (data.address !== undefined) listingUpdates.address = data.address;
      if (data.city !== undefined) listingUpdates.city = data.city;
      if (data.state !== undefined) listingUpdates.state = data.state;
      if (data.phone !== undefined) listingUpdates.contact_phone = data.phone;
      if (data.whatsapp !== undefined) listingUpdates.contact_whatsapp = data.whatsapp;
      if (data.email !== undefined) listingUpdates.contact_email = data.email;
      if (data.website !== undefined) listingUpdates.website_url = data.website;
      if (data.working_hours !== undefined) listingUpdates.working_hours = data.working_hours;
      if (data.banner_url !== undefined) listingUpdates.banner_url = data.banner_url;

      await db
        .from("directory_listings")
        .update(listingUpdates)
        .eq("store_id", data.storeId);
    } catch (e: any) {
      console.warn("[updateStoreProfileFn] Erro ao sincronizar directory_listings:", e?.message);
    }

    await syncStoreBrandVisualAssets(db, data.storeId, {
      logoUrl: data.logo_url,
      bannerUrl: data.banner_url ?? data.cover_url,
    });

    return {
      success: true,
      slug: finalSlug,
      message: "Perfil da empresa atualizado com sucesso!",
    };
  });
