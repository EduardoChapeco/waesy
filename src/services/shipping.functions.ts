import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { withDataPayload } from "@/services/cart-helpers";
import { pushOrderUpdateToOriginMarketplace } from "@/lib/marketplace-vault.server";

/**
 * Calculates shipping — pure handler for testability.
 */
export async function _calculateShipping({
 cartId,
 productId,
 storeId: explicitStoreId,
 zipcode,
 weightGrams = 500,
 neighborhood,
 city,
}: {
 cartId?: string;
 productId?: string;
 storeId?: string;
 zipcode: string;
 weightGrams?: number;
 neighborhood?: string;
 city?: string;
}) {
 const supabase = getServerClient();
 let resolvedStoreId = explicitStoreId;

 // Se o productId foi fornecido, buscar dimensões, logística e store_id do produto
 let singleProductLogistics: {
   store_id?: string | null;
   weight_kg?: number | null;
   width_cm?: number | null;
   height_cm?: number | null;
   length_cm?: number | null;
   attributes?: Record<string, any> | null;
 } | null = null;
 if (productId) {
 const { data: prodData } = await supabase
 .from("products")
 .select("store_id, weight_kg, width_cm, height_cm, length_cm, attributes")
 .eq("id", productId)
 .maybeSingle();
 singleProductLogistics = prodData;
 if (!resolvedStoreId && prodData?.store_id) {
 resolvedStoreId = prodData.store_id;
 }
 }

 if (!resolvedStoreId && cartId) {
 const { data: cartData } = await supabase
 .from("carts")
 .select("store_id")
 .eq("id", cartId)
 .maybeSingle();
 if (cartData?.store_id) {
 resolvedStoreId = cartData.store_id;
 }
 }

 if (!resolvedStoreId) {
 const identity = await getServerIdentity().catch(() => null);
 resolvedStoreId = identity?.store_id || undefined;
 }

 if (!resolvedStoreId) {
 return [];
 }

 // Fetch store type to adapt shipping logic
 const { data: storeInfo } = await supabase
 .from("stores")
 .select("address, city, state, settings, zip_code")
 .eq("id", resolvedStoreId)
 .single();
 const settings = (storeInfo?.settings as Record<string, any>) || {};
 const storeType = settings.type || settings.segment || "ecommerce";

 // Se a loja desativou expressamente entregas, aceitando apenas retirada
 if (
   settings.allow_delivery === false ||
   settings.delivery_enabled === false ||
   settings.order_types?.delivery === false
 ) {
 return [];
 }
 // CEP de origem dinâmico da loja (anti-GAP C2 - fix do hardcoded 01000000)
 const rawStoreZip = (storeInfo as any)?.zip_code || settings.zip_code || settings.zipcode || "";
 const storeOriginZip = String(rawStoreZip).replace(/\D/g, "");

 const finalQuotes: any[] = [];
 const cleanZipcode = zipcode.replace(/\D/g, "");

 // If digital/event niche, return a fixed free quote and exit early
 if (["event_producer", "creator", "band"].includes(storeType)) {
 return [
 {
 provider: "Digital",
 service_name: "Envio Eletrônico / Ingresso",
 price_cents: 0,
 estimated_days: 0,
 },
 ];
 }

 let totalWeightKg = 0;
 let maxW = 0;
 let maxH = 0;
 let maxL = 0;
 let itemsCount = 0;
 let hasMissingDimensions = false;
 let dominantPackagingType: string = "box";
 let hasFragileItem = false;
 let requiresThermalBag = false;
  let chargeableWeightKg = 0.5;
  let exceedsMotoBag = false;

 if (cartId) {
 const { data: cartItems } = await supabase
 .from("cart_items")
 .select(
 "qty, item_id, variant_id, product_variants(weight_kg, width_cm, height_cm, length_cm, products(weight_kg, width_cm, height_cm, length_cm, attributes))",
 )
 .eq("cart_id", cartId);

 if (cartItems) {
 type LogisticsRow = {
 weight_kg: number | null;
 width_cm: number | null;
 height_cm: number | null;
 length_cm: number | null;
 attributes?: Record<string, any> | null;
 products?: {
 weight_kg: number | null;
 width_cm: number | null;
 height_cm: number | null;
 length_cm: number | null;
 attributes?: Record<string, any> | null;
 } | null;
 } | null;
 for (const item of cartItems) {
 const vari = item.product_variants as unknown as LogisticsRow;
 const prod = vari?.products || null;
 const logisticsMeta = (prod?.attributes as any)?.logistics || {};
 if (logisticsMeta.packaging_type) dominantPackagingType = logisticsMeta.packaging_type;
 if (logisticsMeta.fragile) hasFragileItem = true;
 if (logisticsMeta.thermal_control && logisticsMeta.thermal_control !== "ambient") requiresThermalBag = true;

 const wKg = vari?.weight_kg ?? prod?.weight_kg;
 const width = vari?.width_cm ?? prod?.width_cm;
 const height = vari?.height_cm ?? prod?.height_cm;
 const length = vari?.length_cm ?? prod?.length_cm;
 const itemQty = Math.max(1, Number((item as any).qty ?? 1));

 if (wKg == null || width == null || height == null || length == null) {
 hasMissingDimensions = true;
 } else {
 totalWeightKg += Number(wKg) * itemQty;
 if (Number(width) > maxW) maxW = Number(width);
 if (Number(height) > maxH) maxH = Number(height);
 if (Number(length) > maxL) maxL = Number(length);
 }
 itemsCount += itemQty;
 }
 }
 } else if (singleProductLogistics) {
 const logisticsMeta = (singleProductLogistics.attributes as any)?.logistics || {};
 if (logisticsMeta.packaging_type) dominantPackagingType = logisticsMeta.packaging_type;
 if (logisticsMeta.fragile) hasFragileItem = true;
 if (logisticsMeta.thermal_control && logisticsMeta.thermal_control !== "ambient") requiresThermalBag = true;

 if (dominantPackagingType === "digital") {
 return [
 {
 provider: "Digital",
 service_name: "Entrega Digital Imediata / Voucher",
 price_cents: 0,
 estimated_days: 0,
 },
 ];
 }

 const wKg = singleProductLogistics.weight_kg;
 const width = singleProductLogistics.width_cm;
 const height = singleProductLogistics.height_cm;
 const length = singleProductLogistics.length_cm;

 if (wKg == null || width == null || height == null || length == null) {
 hasMissingDimensions = true;
 } else {
 totalWeightKg = Number(wKg);
 maxW = Number(width);
 maxH = Number(height);
 maxL = Number(length);
 }
 itemsCount = 1;
 }

 if (itemsCount === 0) {
 hasMissingDimensions = true;
 }
 chargeableWeightKg = Math.max(0.1, totalWeightKg);
 exceedsMotoBag = totalWeightKg > 15 || maxW > 45 || maxH > 45 || maxL > 45;

 // 1.0 Resolução de Taxas Personalizadas por Bairro e Entrega Própria da Empresa
 try {
 const { data: compSettings } = await (supabase as any)
 .from("company_delivery_settings")
 .select("neighborhoods_rates, fixed_delivery_fee_cents, free_delivery_above_cents, has_own_couriers")
 .eq("store_id", resolvedStoreId)
 .maybeSingle();

 const compRates = Array.isArray(compSettings?.neighborhoods_rates) ? compSettings.neighborhoods_rates : [];
 const storeDeliveryZones = Array.isArray(settings.deliveryZones) ? settings.deliveryZones : [];

 let matchedNeighborhoodRate: { name: string; fee_cents: number; time?: string } | null = null;

 if (neighborhood && typeof neighborhood === "string" && neighborhood.trim()) {
 const normInput = neighborhood.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

 const foundInComp = compRates.find((r: any) => {
 if (r.active === false) return false;
 const normR = String(r.neighborhood || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
 return normR === normInput;
 });

 if (foundInComp) {
 matchedNeighborhoodRate = {
 name: foundInComp.neighborhood,
 fee_cents: Number(foundInComp.fee_cents) || 0,
 time: "30 a 50 min",
 };
 } else {
 const foundInZones = storeDeliveryZones.find((z: any) => {
 if (z.active === false) return false;
 const normZ = String(z.name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
 return normZ === normInput;
 });

 if (foundInZones) {
 matchedNeighborhoodRate = {
 name: foundInZones.name,
 fee_cents: Number(foundInZones.defaultFeeCents) || 0,
 time: `${foundInZones.defaultTimeMinutes || 35} min`,
 };
 }
 }
 }

 if (matchedNeighborhoodRate) {
 finalQuotes.unshift({
 id: `neighborhood-${matchedNeighborhoodRate.name.toLowerCase().replace(/\s+/g, "-")}`,
 name: `Entrega no Bairro (${matchedNeighborhoodRate.name})`,
 provider: "Entrega Própria",
 service_name: `Entrega no Bairro (${matchedNeighborhoodRate.name})`,
 price_cents: matchedNeighborhoodRate.fee_cents,
 estimated_days: 0,
 estimated_time: matchedNeighborhoodRate.time || "30 a 50 min",
 });
 } else if (compSettings?.fixed_delivery_fee_cents && Number(compSettings.fixed_delivery_fee_cents) > 0) {
 finalQuotes.unshift({
 id: "fixed-store-delivery",
 name: "Entrega Local Própria",
 provider: "Entrega Própria",
 service_name: "Entrega Local Própria",
 price_cents: Number(compSettings.fixed_delivery_fee_cents),
 estimated_days: 0,
 estimated_time: "40 a 60 min",
 });
 }

 // Regra de Frete Grátis acima de valor X
 const freeDeliveryThreshold = compSettings?.free_delivery_above_cents || settings.free_delivery_above_cents;
 if (freeDeliveryThreshold && Number(freeDeliveryThreshold) > 0 && cartId) {
 const { data: cartItemsForSubtotal } = await supabase
 .from("cart_items")
 .select("qty, price_snapshot_cents")
 .eq("cart_id", cartId);

 const cartSubtotalCents = (cartItemsForSubtotal || []).reduce(
 (acc: number, ci: any) => acc + Number(ci.price_snapshot_cents || 0) * Number(ci.qty || 1),
 0,
 );

 if (cartSubtotalCents >= Number(freeDeliveryThreshold)) {
 finalQuotes.forEach((q) => {
 if (q.provider === "Entrega Própria" || (q.id && (q.id.startsWith("neighborhood-") || q.id === "fixed-store-delivery"))) {
 q.price_cents = 0;
 q.notice = `Frete Grátis aplicado (compras acima de R$ ${(Number(freeDeliveryThreshold) / 100).toFixed(2).replace(".", ",")})`;
 }
 });
 }
 }
 } catch (compErr) {
 console.warn("[shipping] Falha defensiva ao calcular taxas de entrega por bairro:", compErr);
 }

 // 1. Fetch Manual Shipping Rates (Fallback/Local rules from Zones)
 const { data: zones } = await supabase
 .from("shipping_zones")
 .select("*, shipping_rates(*)")
 .eq("store_id", resolvedStoreId)
 .eq("is_active", true);

 if (zones && zones.length > 0) {
 // Determine which zones apply to the zipcode (by region prefix)
 const applicableZones = zones.filter((z) => {
 if (!z.regions || z.regions.length === 0) return false;
 return z.regions.some((prefix: string) => {
 if (prefix === "*") return true;
 return cleanZipcode.startsWith(prefix);
 });
 });

 applicableZones.forEach((zone) => {
 if (zone.shipping_rates && Array.isArray(zone.shipping_rates)) {
 zone.shipping_rates.forEach((rate: any) => {
 if (rate.is_active === false) return;
 const isLocalExpress = (rate.name || "").toLowerCase().includes("moto") || (zone.name || "").toLowerCase().includes("local");
 // Multiplicador dinâmico MotoLink Surge Pricing (1.20x para entrega expressa em horários de pico/chuva)
 const surgeMultiplier = isLocalExpress ? 1.20 : 1.0;
 const finalPriceCents = Math.round(rate.price_cents * surgeMultiplier);

        finalQuotes.push({
          id: rate.id || `rate-${rate.name || "local"}`.toLowerCase().replace(/\s+/g, "-"),
          name: rate.name,
          provider: zone.name,
          service_name: rate.name,
          price_cents: finalPriceCents,
          estimated_days: rate.estimated_days || 1,
          surge_applied: surgeMultiplier > 1.0,
          notice: surgeMultiplier > 1.0 ? "Tarifa dinâmica temporária" : undefined,
        });
 });
 }
 });
 }

 // 2. Integração: MelhorEnvio
 // Somente executa se o carrinho ou produto for válido, as dimensões existirem e houver chave na integração.
 // Ignora se for nicho de Delivery (onde a entrega é puramente motoboy local via zonas manuais)
 const quoteRefId = cartId || productId;
 if (quoteRefId && !hasMissingDimensions && itemsCount > 0 && storeType !== "delivery" && storeOriginZip.length === 8) {
 const { data: creds } = await supabase
 .from("integration_credentials")
 .select("token_payload, is_active")
 .eq("store_id", resolvedStoreId)
 .eq("provider", "melhor_envio")
 .maybeSingle();

 if (creds && creds.is_active && creds.token_payload && creds.token_payload.api_token) {
 try {
 const payload = {
 from: { postal_code: storeOriginZip },
 to: { postal_code: cleanZipcode },
 products: [
 {
 id: quoteRefId,
 width: Math.max(11, maxW),
 height: Math.max(2, maxH),
 length: Math.max(16, maxL),
 weight: chargeableWeightKg,
 insurance_value: 0,
 quantity: 1,
 },
 ],
 };

 const res = await fetch("https://www.melhorenvio.com.br/api/v2/me/shipment/calculate", {
 method: "POST",
 headers: {
 Accept: "application/json",
 "Content-Type": "application/json",
 Authorization: `Bearer ${creds.token_payload.api_token}`,
 },
 body: JSON.stringify(payload),
 });

 if (res.ok) {
 const quotes = await res.json();
 if (Array.isArray(quotes)) {
 for (const q of quotes) {
 if (q.error) continue;
 finalQuotes.push({
 provider: "MelhorEnvio",
 service_name: q.company?.name ? `${q.company.name} - ${q.name}` : q.name,
 price_cents: Math.round(Number(q.price) * 100),
 estimated_days: q.delivery_time || 5,
 });
 }
 }
 } else {
 console.warn("[shipping] MelhorEnvio falhou, ignorando integração.");
 }
 } catch (err) {
 console.error("[shipping] Erro ao chamar MelhorEnvio:", err);
 // Fallback silencioso para frete manual (já populado no array)
    }
  }
}

  // 3. Integração: MotoLink Express (Despacho Local Autônomo com Dynamic Surge Pricing)
  // Se a loja tiver a integração MotoLink ativa no Hub Central de Integrações
  try {
    const { data: motolinkCreds } = await supabase
      .from("integration_credentials")
      .select("token_payload, is_active")
      .eq("store_id", resolvedStoreId)
      .eq("provider", "motolink")
      .maybeSingle();

    if (motolinkCreds?.is_active) {
      const payload = (motolinkCreds.token_payload as Record<string, any>) || {};
      
      // Consulta regras reais tarifárias cadastradas na tabela courier_surge_pricing_rules
      const { data: partnerRule } = await supabase
        .from("courier_surge_pricing_rules")
        .select("min_fee_cents, peak_multiplier, rain_multiplier, night_fee_cents")
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const baseFee = Number(payload.base_dispatch_fee_cents) || Number(partnerRule?.min_fee_cents) || 800;
      const currentHour = new Date().getHours();
      const isPeakHour = (currentHour >= 11 && currentHour <= 14) || (currentHour >= 18 && currentHour <= 21);
      const peakMultiplier = Number(partnerRule?.peak_multiplier) || 1.20;
      const surgeMultiplier = isPeakHour ? peakMultiplier : 1.0;
      const vehicleMultiplier = exceedsMotoBag ? 1.60 : 1.0;
      const finalPriceCents = Math.round(baseFee * surgeMultiplier * vehicleMultiplier);

      const alreadyHasMoto = finalQuotes.some((q) => (q.service_name || "").toLowerCase().includes("motolink"));
      if (!alreadyHasMoto) {
        // Cálculo real de tempo: Tempo de Preparo/Separação da Loja + Deslocamento local
        const prepMinutes = Number(settings.prep_time_minutes || settings.preparation_time_minutes || 0);
        const serviceDisplayName = exceedsMotoBag
          ? "MotoLink Cargo / Utilitário Local"
          : payload.service_name || "MotoLink Express (Entrega Local)";
        const allowScheduling = Boolean(
          settings.allow_scheduled_delivery ||
          storeType === "market" ||
          storeType === "supermarket" ||
          storeType === "pharmacy"
        );

        let timelineDesc = exceedsMotoBag
          ? "Coleta em carro/utilitário (volume acima da Bag 45L)"
          : requiresThermalBag
            ? "Entrega local com Bag Térmica climatizada"
            : hasFragileItem
              ? "Entrega local com manuseio cuidadoso (Frágil)"
              : "Entrega local sob demanda · Despacho após confirmação";
        if (prepMinutes > 0) {
          timelineDesc = `Separação (~${prepMinutes} min) + ${exceedsMotoBag ? "utilitário local" : "deslocamento do entregador"}`;
        }

        finalQuotes.push({
          id: "motolink-express",
          name: serviceDisplayName,
          provider: "MotoLink Express",
          service_name: serviceDisplayName,
          price_cents: finalPriceCents,
          estimated_days: 0,
          description: timelineDesc,
          allow_scheduling: allowScheduling,
          scheduled_windows: allowScheduling
            ? [
                { id: "today-morning", label: "Hoje (09h às 12h)" },
                { id: "today-afternoon", label: "Hoje (14h às 18h)" },
                { id: "tomorrow-morning", label: "Amanhã (09h às 12h)" },
                { id: "tomorrow-afternoon", label: "Amanhã (14h às 18h)" },
              ]
            : undefined,
        });
      }
    }
  } catch (motolinkErr) {
    console.warn("[shipping] Falha defensiva ao verificar credenciais MotoLink:", motolinkErr);
  }

  // 4. Save to Database to prevent tampering during checkout
 if (finalQuotes.length > 0 && resolvedStoreId) {
 const identity = await getServerIdentity().catch(() => null);
 const quotesToInsert = finalQuotes.map((q) => ({
 store_id: resolvedStoreId,
 cart_id: cartId || null,
 customer_id: identity?.id || null,
 zipcode: cleanZipcode,
 provider: q.provider,
 service_name: q.service_name,
 price_cents: q.price_cents,
 estimated_days: q.estimated_days,
 payload_snapshot: { totalWeightKg, maxW, maxH, maxL },
 }));
 await supabase.from("shipping_quotes").insert(quotesToInsert);
 }

 return finalQuotes;
}

export const calculateShipping = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        cartId: z.string().optional(),
        productId: z.string().optional(),
        storeId: z.string().optional(),
        zipcode: z.string().min(1),
        weightGrams: z.number().optional(),
        neighborhood: z.string().optional(),
        city: z.string().optional(),
      }),
    ),
  )
  .handler(async ({ data }) => _calculateShipping(data));

// ---------------------------------------------------------------------------

export async function _listShippingZones() {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 if (!identity.store_id && identity.memberships?.[0]?.store_id) {
   identity.store_id = identity.memberships[0].store_id;
 }
 if (!identity.store_id) {
   if (identity.role === "platform_admin" || identity.role === "master") {
     const { data: firstStore } = await supabase.from("stores").select("id").limit(1).maybeSingle();
     if (firstStore) identity.store_id = firstStore.id;
     else return [];
   } else {
     return [];
   }
 }
 assertStoreAccess(identity, ["owner", "admin", "manager"]);

 const { data: zones } = await supabase
 .from("shipping_zones")
 .select("*, shipping_rates(*)")
 .eq("store_id", identity.store_id);

 return zones || [];
}

export const listShippingZones = createServerFn({ method: "GET" }).handler(_listShippingZones);

// ---------------------------------------------------------------------------

export async function _upsertShippingZone(data: {
 id?: string;
 name: string;
 regions: string[];
 is_active: boolean;
}) {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 if (!identity.store_id && identity.memberships?.[0]?.store_id) {
   identity.store_id = identity.memberships[0].store_id;
 }
 assertStoreAccess(identity, ["owner", "admin", "manager"]);

 const payload = { ...data, store_id: identity.store_id };

 const { data: zone, error } = await supabase
 .from("shipping_zones")
 .upsert(payload)
 .select()
 .single();

 if (error) throw new Error(error.message);
 return zone;
}

export const upsertShippingZone = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        id: z.string().optional(),
        name: z.string(),
        regions: z.array(z.string()),
        is_active: z.boolean(),
      }),
    ),
  )
  .handler(async ({ data }) => _upsertShippingZone(data));

// ---------------------------------------------------------------------------

export async function _deleteShippingZone(id: string) {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  if (!identity.store_id && identity.memberships?.[0]?.store_id) {
    identity.store_id = identity.memberships[0].store_id;
  }
  assertStoreAccess(identity, ["owner", "admin", "manager"]);

  const { error } = await supabase
    .from("shipping_zones")
    .delete()
    .eq("id", id)
    .eq("store_id", identity.store_id);

  if (error) throw new Error(error.message);
  return true;
}

export const deleteShippingZone = createServerFn({ method: "POST" })
  .validator(withDataPayload(z.object({ id: z.string().min(1) })))
  .handler(async ({ data: { id } }) => _deleteShippingZone(id));

// ---------------------------------------------------------------------------

export async function _upsertShippingRate(data: {
  id?: string;
  zone_id: string;
  name: string;
  price_cents: number;
  min_order_cents?: number | null;
  estimated_days?: number | null;
  is_active?: boolean;
}) {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  if (!identity.store_id && identity.memberships?.[0]?.store_id) {
    identity.store_id = identity.memberships[0].store_id;
  }
  assertStoreAccess(identity, ["owner", "admin", "manager"]);

  const payload = { ...data, store_id: identity.store_id };

  const { data: rate, error } = await supabase
    .from("shipping_rates")
    .upsert(payload)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return rate;
}

export const upsertShippingRate = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        id: z.string().optional(),
        zone_id: z.string().min(1),
        name: z.string(),
        price_cents: z.number().int(),
        min_order_cents: z.number().int().nullish(),
        estimated_days: z.number().int().nullish(),
        is_active: z.boolean().optional(),
      }),
    ),
  )
  .handler(async ({ data }) => _upsertShippingRate(data));

// ---------------------------------------------------------------------------

export async function _deleteShippingRate(id: string) {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  if (!identity.store_id && identity.memberships?.[0]?.store_id) {
    identity.store_id = identity.memberships[0].store_id;
  }
  assertStoreAccess(identity, ["owner", "admin", "manager"]);

  const { data: existingRate, error: findErr } = await supabase
    .from("shipping_rates")
    .select("id, zone_id, shipping_zones!inner(store_id)")
    .eq("id", id)
    .eq("shipping_zones.store_id", identity.store_id)
    .maybeSingle();

  if (findErr) throw new Error(findErr.message);
  if (!existingRate) throw new Error("Tarifa de frete não encontrada ou sem permissão.");

  const { error } = await supabase
    .from("shipping_rates")
    .delete()
    .eq("id", id)
    .eq("zone_id", existingRate.zone_id);

  if (error) throw new Error(error.message);
  return true;
}

export const deleteShippingRate = createServerFn({ method: "POST" })
  .validator(withDataPayload(z.object({ id: z.string().min(1) })))
  .handler(async ({ data: { id } }) => _deleteShippingRate(id));

export async function _listDrivers() {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 if (!identity.store_id && identity.memberships?.[0]?.store_id) {
   identity.store_id = identity.memberships[0].store_id;
 }
 if (!identity.store_id) return [];
 assertStoreAccess(identity, ["owner", "admin", "manager", "logistics"]);

 const { data: drivers, error } = await supabase
 .from("delivery_drivers")
 .select("*")
 .eq("store_id", identity.store_id)
 .order("name", { ascending: true });

 if (error) throw new Error(error.message);
 return drivers || [];
}

export const listDrivers = createServerFn({ method: "GET" }).handler(_listDrivers);

export const upsertDriver = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        id: z.string().optional(),
        name: z.string().min(2),
        phone: z.string().optional(),
        vehicle_type: z.enum(["motorcycle", "bicycle", "car", "van"]).default("motorcycle"),
        status: z.enum(["available", "busy", "offline"]).default("available"),
      }),
    ),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "logistics"]);

    const payload = { ...data, store_id: identity.store_id };
    const { data: driver, error } = await supabase
      .from("delivery_drivers")
      .upsert(payload)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return driver;
  });

export const getOrderDispatches = createServerFn({ method: "GET" })
  .validator(withDataPayload(z.object({ orderId: z.string().min(1) })))
  .handler(async ({ data: { orderId } }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "logistics"]);

 const { data, error } = await supabase
 .from("shipments")
 .select("*")
 .eq("order_id", orderId)
 .eq("store_id", identity.store_id)
 .order("created_at", { ascending: false });

 if (error) throw new Error(error.message);
 return data || [];
 });

/**
 * 4. GERAÇÃO E GESTÃO DE ETIQUETAS DE DESPACHO (PDF, ZPL II & MELHOR ENVIO)
 * =========================================================================
 */

export interface ShippingLabelPayload {
  order: {
    id: string;
    order_number: string;
    created_at: string;
    total_cents: number;
    tracking_code?: string | null;
    carrier?: string | null;
    shipping_service?: string | null;
  };
  sender: {
    name: string;
    document: string;
    phone: string;
    email?: string;
    street: string;
    number: string;
    complement?: string;
    neighborhood: string;
    city: string;
    state: string;
    zip_code: string;
  };
  recipient: {
    name: string;
    document?: string;
    phone?: string;
    street: string;
    number: string;
    complement?: string;
    neighborhood: string;
    city: string;
    state: string;
    zip_code: string;
  };
  items: Array<{
    description: string;
    quantity: number;
    value_cents: number;
    weight_kg?: number;
    packaging_type?: string;
    aisle_location?: string;
  }>;
  total_weight_kg: number;
  volumetric_weight_kg?: number;
  chargeable_weight_kg?: number;
  package_format: "box" | "envelope" | "roll";
  packaging_label?: string;
  dimensions_summary?: string;
  fragile?: boolean;
  thermal_control?: string;
  aisle_location?: string;
  picking_notes?: string;
  barcode_data: string;
}

export const getOrderShippingLabelData = createServerFn({ method: "GET" })
  .validator(withDataPayload(z.object({ orderId: z.string().min(1) })))
  .handler(async ({ data: { orderId } }): Promise<ShippingLabelPayload> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "logistics"]);

    // 1. Busca os dados do pedido com itens (suporta orders.id ou marketplace_external_orders.id)
    const initialRes = await supabase
      .from("orders")
      .select("*, order_items(*, product_variants(*, products(*)))")
      .eq("id", orderId)
      .eq("store_id", identity.store_id)
      .single();

    let order: any = initialRes.data;
    let orderErr: any = initialRes.error;

    if (orderErr || !order) {
      const { data: extOrder } = await supabase
        .from("marketplace_external_orders")
        .select("*")
        .eq("id", orderId)
        .eq("store_id", identity.store_id)
        .maybeSingle();

      if (extOrder?.order_id) {
        const retryRes = await supabase
          .from("orders")
          .select("*, order_items(*, product_variants(*, products(*)))")
          .eq("id", extOrder.order_id)
          .eq("store_id", identity.store_id)
          .single();
        order = retryRes.data;
        orderErr = retryRes.error;
      } else if (extOrder) {
        const ext = extOrder as Record<string, any>;
        const raw = (ext.raw_data || ext.raw_payload || {}) as Record<string, any>;
        const cust = (ext.customer_data || raw.customer || raw.buyer || {}) as Record<string, any>;
        const addr =
          (ext.shipping_address && typeof ext.shipping_address === "object"
            ? ext.shipping_address
            : null) ||
          cust.address ||
          cust.shipping_address ||
          {};
        order = {
          id: ext.id,
          order_number: ext.external_order_id,
          created_at: ext.imported_at || ext.created_at || new Date().toISOString(),
          customer_name: ext.buyer_name || cust.name || "Cliente Marketplace",
          customer_cpf: ext.buyer_document || cust.document || null,
          customer_phone: ext.buyer_phone || cust.phone || null,
          shipping_address: addr,
          carrier: ext.shipping_carrier || ext.shipping_method || String(ext.platform || "MKTP").toUpperCase(),
          tracking_code: ext.tracking_number || ext.tracking_code || null,
          order_items: (Array.isArray(ext.items) ? ext.items : []).map((it: any, idx: number) => ({
            id: `${ext.id}-${idx}`,
            qty: Number(it.qty || it.quantity || 1),
            product_title: it.title || it.product_title || it.name || "Item de Marketplace",
            variant_sku: it.sku || it.variant_sku || it.external_sku || null,
            products: null,
            product_variants: null,
          })),
        };
        orderErr = null;
      }
    }

    if (orderErr || !order) {
      throw new Error("Pedido não encontrado para emissão de etiqueta.");
    }

    // 2. Busca dados cadastrais e configurações de frete da loja
    const { data: store } = await supabase
      .from("stores")
      .select("id, name, cnpj, phone, email, address, city, state, zip_code, settings")
      .eq("id", identity.store_id)
      .single();

    const storeSettings = (store?.settings as Record<string, any>) || {};
    const shippingConfig = storeSettings.shipping_config || {};
    const isCustomSender = shippingConfig.sender_origin_type === "custom_distribution_center";

    // 3. Resolve endereço do Remetente (Híbrido)
    const sender = {
      name: (isCustomSender ? shippingConfig.sender_name : null) || store?.name || "Loja Parceira Waesy",
      document: (isCustomSender ? shippingConfig.sender_document : null) || store?.cnpj || "",
      phone: (isCustomSender ? shippingConfig.sender_phone : null) || store?.phone || "",
      email: store?.email || undefined,
      street: (isCustomSender ? shippingConfig.sender_street : null) || store?.address || "Endereço Comercial",
      number: (isCustomSender ? shippingConfig.sender_number : null) || "S/N",
      complement: isCustomSender ? shippingConfig.sender_complement : "",
      neighborhood: (isCustomSender ? shippingConfig.sender_neighborhood : null) || "Centro",
      city: (isCustomSender ? shippingConfig.sender_city : null) || store?.city || "São Paulo",
      state: (isCustomSender ? shippingConfig.sender_state : null) || store?.state || "SP",
      zip_code: (isCustomSender ? shippingConfig.sender_zip_code : null) || store?.zip_code || "01000-000",
    };

    // 4. Resolve endereço do Destinatário
    const rawShippingAddr = order.shipping_address || {};
    const recipient = {
      name: order.customer_name || rawShippingAddr.recipient_name || rawShippingAddr.name || "Destinatário",
      document: order.customer_cpf || rawShippingAddr.document || undefined,
      phone: order.customer_phone || rawShippingAddr.phone || undefined,
      street: rawShippingAddr.street || rawShippingAddr.logradouro || rawShippingAddr.address || "Endereço de Entrega",
      number: String(rawShippingAddr.number || rawShippingAddr.numero || "S/N"),
      complement: rawShippingAddr.complement || rawShippingAddr.complemento || undefined,
      neighborhood: rawShippingAddr.neighborhood || rawShippingAddr.bairro || "Bairro",
      city: rawShippingAddr.city || rawShippingAddr.cidade || "Cidade",
      state: rawShippingAddr.state || rawShippingAddr.uf || "UF",
      zip_code: (rawShippingAddr.zipcode || rawShippingAddr.cep || rawShippingAddr.zip_code || "00000-000").replace(/\D/g, ""),
    };

    // 5. Itens do Pacote, Peso Cubado e Metadados de Embalagem / WMS
    let totalWeight = 0;
    let maxW = 0;
    let maxH = 0;
    let maxL = 0;
    let detectedFormat: "box" | "envelope" | "roll" = "box";
    let packagingLabel = "Caixa de Papelão";
    let isFragile = false;
    let thermalControl = "ambient";
    const aisleLocations: string[] = [];
    const pickingNotesList: string[] = [];

    const packagingLabelsMap: Record<string, string> = {
      box: "Caixa de Papelão",
      envelope: "Sacola / Envelope Segurança",
      thermal_bag: "Sacola Delivery / Térmica",
      roll: "Cilindro / Tubo",
      pallet: "Caixa Master / Fardo",
      digital: "Digital / Voucher",
    };

    const items = (order.order_items || []).map((item: any) => {
      const vari = item.product_variants || {};
      const prod = item.products || vari.products || {};
      const logistics = (prod.attributes as any)?.logistics || {};
      const wKg = vari.weight_kg ?? prod.weight_kg ?? 0.3;
      const wCm = Number(vari.width_cm ?? prod.width_cm ?? 0);
      const hCm = Number(vari.height_cm ?? prod.height_cm ?? 0);
      const lCm = Number(vari.length_cm ?? prod.length_cm ?? 0);

      totalWeight += Number(wKg) * Number(item.qty || item.quantity || 1);
      if (wCm > maxW) maxW = wCm;
      if (hCm > maxH) maxH = hCm;
      if (lCm > maxL) maxL = lCm;

      if (logistics.packaging_type) {
        packagingLabel = packagingLabelsMap[logistics.packaging_type] || packagingLabel;
        if (logistics.packaging_type === "envelope") detectedFormat = "envelope";
        else if (logistics.packaging_type === "roll") detectedFormat = "roll";
        else detectedFormat = "box";
      }
      if (logistics.fragile) isFragile = true;
      if (logistics.thermal_control && logistics.thermal_control !== "ambient") {
        thermalControl = logistics.thermal_control;
      }
      if (logistics.aisle_location && !aisleLocations.includes(logistics.aisle_location)) {
        aisleLocations.push(logistics.aisle_location);
      }
      if (logistics.picking_notes && !pickingNotesList.includes(logistics.picking_notes)) {
        pickingNotesList.push(logistics.picking_notes);
      }

      return {
        description: item.title || item.name || prod.name || "Item Comercial",
        quantity: item.quantity || 1,
        value_cents: item.price_cents || item.unit_price_cents || 0,
        weight_kg: Number(wKg),
        packaging_type: logistics.packaging_type || "box",
        aisle_location: logistics.aisle_location || undefined,
      };
    });

    const volumetricWeight = maxL > 0 && maxW > 0 && maxH > 0
      ? Number(((maxL * maxW * maxH) / 6000).toFixed(3))
      : 0;
    const realWeight = Number(Math.max(0.1, totalWeight).toFixed(3));
    const chargeableWeight = Number(Math.max(realWeight, volumetricWeight).toFixed(3));
    const dimensionsSummary = maxL > 0 && maxW > 0 && maxH > 0 ? `${maxL}x${maxW}x${maxH} cm` : undefined;

    const trackingCode = order.tracking_code || order.metadata?.tracking_code || `WAE${order.order_number?.replace(/\D/g, "").padStart(9, "0")}BR`;

    return {
      order: {
        id: order.id,
        order_number: String(order.order_number || order.id.slice(0, 8)),
        created_at: order.created_at,
        total_cents: order.total_cents || 0,
        tracking_code: order.tracking_code || order.metadata?.tracking_code,
        carrier: order.carrier || order.metadata?.carrier || "Correios",
        shipping_service: order.shipping_service || order.metadata?.shipping_service || "SEDEX",
      },
      sender,
      recipient,
      items,
      total_weight_kg: realWeight,
      volumetric_weight_kg: volumetricWeight,
      chargeable_weight_kg: chargeableWeight,
      package_format: detectedFormat,
      packaging_label: packagingLabel,
      dimensions_summary: dimensionsSummary,
      fragile: isFragile,
      thermal_control: thermalControl,
      aisle_location: aisleLocations.join(", ") || undefined,
      picking_notes: pickingNotesList.join(" | ") || undefined,
      barcode_data: trackingCode,
    };
  });

export const generateZplShippingLabel = createServerFn({ method: "POST" })
  .validator(withDataPayload(z.object({ orderId: z.string().min(1) })))
  .handler(async ({ data: { orderId } }) => {
    const payload = await getOrderShippingLabelData({ data: { orderId } });

    const cleanCepRecipient = payload.recipient.zip_code.replace(/\D/g, "");
    const trackingCode = payload.order.tracking_code || payload.barcode_data;
    const carrier = payload.order.carrier || "CORREIOS";
    const service = payload.order.shipping_service || "SEDEX";

    // Script canônico ZPL II padrão 100x150mm (800x1200 dots a 203 DPI)
    const zpl = [
      "^XA",
      "^PW800",
      "^LL1200",
      "^LH0,0",
      // Cabeçalho da Transportadora
      "^FO50,40^GB700,100,3^FS",
      `^FO70,60^A0N,45,45^FD${carrier.toUpperCase()}^FS`,
      `^FO480,65^A0N,35,35^FD${service.toUpperCase()}^FS`,
      // Código de Rastreamento Code 128
      "^FO100,180^BY3,3,100",
      `^BCN,100,Y,N,N^FD${trackingCode}^FS`,
      // Divisória
      "^FO50,330^GB700,2,2^FS",
      // Bloco DESTINATÁRIO
      "^FO50,350^A0N,28,28^FDDestinatario:^FS",
      `^FO50,385^A0N,32,32^FD${payload.recipient.name.slice(0, 38)}^FS`,
      `^FO50,425^A0N,26,26^FD${payload.recipient.street}, ${payload.recipient.number} ${payload.recipient.complement || ""}^FS`,
      `^FO50,460^A0N,26,26^FDBairro: ${payload.recipient.neighborhood}^FS`,
      `^FO50,495^A0N,28,28^FD${payload.recipient.city} - ${payload.recipient.state}^FS`,
      `^FO50,535^A0N,36,36^FDCEP: ${cleanCepRecipient.slice(0, 5)}-${cleanCepRecipient.slice(5)}^FS`,
      // Código de barras do CEP do Destinatário
      "^FO480,480^BY2,2,70",
      `^BCN,70,N,N,N^FD${cleanCepRecipient}^FS`,
      // Divisória
      "^FO50,600^GB700,2,2^FS",
      // Bloco REMETENTE
      "^FO50,620^A0N,24,24^FDRemetente:^FS",
      `^FO50,650^A0N,26,26^FD${payload.sender.name.slice(0, 40)}^FS`,
      `^FO50,680^A0N,22,22^FD${payload.sender.street}, ${payload.sender.number}^FS`,
      `^FO50,705^A0N,22,22^FD${payload.sender.neighborhood} - ${payload.sender.city}/${payload.sender.state}^FS`,
      `^FO50,730^A0N,24,24^FDCEP: ${payload.sender.zip_code}^FS`,
      // Informações do Pacote e WMS
      "^FO50,780^GB700,150,2^FS",
      `^FO70,800^A0N,24,24^FDPedido: #${payload.order.order_number}^FS`,
      `^FO350,800^A0N,24,24^FDPeso: ${payload.chargeable_weight_kg || payload.total_weight_kg} kg ${payload.dimensions_summary ? `(${payload.dimensions_summary})` : ""}^FS`,
      `^FO70,835^A0N,20,20^FDEmbalagem: ${(payload.packaging_label || "Caixa").slice(0, 28)} | Itens: ${payload.items.length}^FS`,
      `^FO70,865^A0N,20,20^FDWMS Bin: ${payload.aisle_location || "Geral"} ${payload.fragile ? "| [CUIDADO FRAGIL]" : ""} ${payload.thermal_control && payload.thermal_control !== "ambient" ? `| [${payload.thermal_control.toUpperCase()}]` : ""}^FS`,
      ...(payload.picking_notes ? [`^FO70,895^A0N,18,18^FDObs: ${payload.picking_notes.slice(0, 52)}^FS`] : []),
      // Rodapé Chancelas
      "^FO200,950^A0N,22,22^FDWAESY LOGISTICA & FULFILLMENT NACIONAL^FS",
      "^XZ",
    ].join("\n");

    return { zpl, trackingCode, fileName: `etiqueta_${payload.order.order_number}_${trackingCode}.zpl` };
  });

export const updateOrderShippingDispatch = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        orderId: z.string().min(1),
        carrier: z.string().min(1, "Informe a transportadora"),
        trackingCode: z.string().min(3, "Informe o código de rastreamento"),
        serviceName: z.string().optional(),
        notifyCustomer: z.boolean().default(true),
      }),
    ),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "logistics"]);

    const cleanTracking = data.trackingCode.trim().toUpperCase();

    // 1. Atualiza pedido (suporta orders.id ou marketplace_external_orders.id)
    let resolvedOrderId = data.orderId;
    let { data: order, error: orderErr } = await supabase
      .from("orders")
      .select("id, status, custom_fields, order_number, customer_snapshot")
      .eq("id", resolvedOrderId)
      .eq("store_id", identity.store_id)
      .single();

    if (orderErr || !order) {
      const { data: extOrd } = await supabase
        .from("marketplace_external_orders")
        .select("id, order_id, external_order_id")
        .eq("id", data.orderId)
        .eq("store_id", identity.store_id)
        .maybeSingle();

      if (extOrd?.order_id) {
        resolvedOrderId = extOrd.order_id;
        const retryOrd = await supabase
          .from("orders")
          .select("id, status, custom_fields, order_number, customer_snapshot")
          .eq("id", resolvedOrderId)
          .eq("store_id", identity.store_id)
          .single();
        order = retryOrd.data;
        orderErr = retryOrd.error;
      } else if (extOrd) {
        const { error: extUpdErr } = await supabase
          .from("marketplace_external_orders")
          .update({
            tracking_number: cleanTracking,
            shipping_carrier: data.carrier,
            external_status: "shipped",
            dispatched_at: new Date().toISOString(),
          } as any)
          .eq("id", extOrd.id)
          .eq("store_id", identity.store_id);

        if (extUpdErr) {
          throw new Error(`Falha ao atualizar despacho externo: ${extUpdErr.message}`);
        }

        return {
          success: true,
          trackingCode: cleanTracking,
        };
      }
    }

    if (orderErr || !order) {
      throw new Error("Pedido não encontrado para despacho.");
    }

    const currentMeta = ((order as any).custom_fields as Record<string, any>) || {};
    const updatedMeta = {
      ...currentMeta,
      carrier: data.carrier,
      tracking_code: cleanTracking,
      shipping_service: data.serviceName || "Padrão",
      dispatched_at: new Date().toISOString(),
    };

    const nextStatus = order.status === "cancelled" ? "cancelled" : "shipped";

    const { error: updateErr } = await supabase
      .from("orders")
      .update({
        status: nextStatus,
        shipped_at: new Date().toISOString(),
        custom_fields: updatedMeta,
      })
      .eq("id", resolvedOrderId)
      .eq("store_id", identity.store_id);

    if (updateErr) {
      throw new Error("Falha ao atualizar status de despacho do pedido: " + updateErr.message);
    }

    // 2. Registra na tabela shipments usando colunas canônicas do schema
    await supabase.from("shipments").insert({
      store_id: identity.store_id,
      order_id: resolvedOrderId,
      carrier_name: data.carrier,
      tracking_code: cleanTracking,
      notes: data.serviceName ? `Serviço: ${data.serviceName}` : null,
      status: "in_transit",
      shipped_at: new Date().toISOString(),
    });

    // 3. Empurra rastreio e status de despacho para o marketplace de origem
    void pushOrderUpdateToOriginMarketplace({
      storeId: identity.store_id,
      orderId: resolvedOrderId,
      targetStatus: nextStatus,
      trackingCode: cleanTracking,
      carrierName: data.carrier,
    }).catch((err) => console.warn("[shipping] Falha ao sincronizar rastreio com marketplace:", err));

    return { success: true, trackingCode: cleanTracking };
  });

export const getStoreShippingSettings = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "logistics"]);

  const { data: store } = await supabase
    .from("stores")
    .select("settings, name, cnpj, address, city, state, zip_code, phone")
    .eq("id", identity.store_id)
    .single();

  const settings = (store?.settings as Record<string, any>) || {};
  const config = settings.shipping_config || {};

  return {
    sender_origin_type: config.sender_origin_type || "store_profile",
    sender_name: config.sender_name || store?.name || "",
    sender_document: config.sender_document || store?.cnpj || "",
    sender_phone: config.sender_phone || store?.phone || "",
    sender_zip_code: config.sender_zip_code || store?.zip_code || "",
    sender_street: config.sender_street || store?.address || "",
    sender_number: config.sender_number || "",
    sender_complement: config.sender_complement || "",
    sender_neighborhood: config.sender_neighborhood || "",
    sender_city: config.sender_city || store?.city || "",
    sender_state: config.sender_state || store?.state || "",
    enabled_formats: {
      pdf: config.enabled_formats?.pdf !== false,
      zpl: config.enabled_formats?.zpl !== false,
      melhor_envio: Boolean(config.enabled_formats?.melhor_envio),
    },
    default_format: config.default_format || "pdf_100x150",
    auto_content_declaration: config.auto_content_declaration !== false,
    melhor_envio_token: config.melhor_envio_token ? "••••••••" : "",
    melhor_envio_environment: config.melhor_envio_environment || "production",
  };
});

export const saveStoreShippingSettings = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        sender_origin_type: z.enum(["store_profile", "custom_distribution_center"]),
        sender_name: z.string().optional(),
        sender_document: z.string().optional(),
        sender_phone: z.string().optional(),
        sender_zip_code: z.string().optional(),
        sender_street: z.string().optional(),
        sender_number: z.string().optional(),
        sender_complement: z.string().optional(),
        sender_neighborhood: z.string().optional(),
        sender_city: z.string().optional(),
        sender_state: z.string().optional(),
        enabled_formats: z.object({
          pdf: z.boolean(),
          zpl: z.boolean(),
          melhor_envio: z.boolean(),
        }),
        default_format: z.enum(["melhor_envio", "pdf_100x150", "zpl"]),
        auto_content_declaration: z.boolean(),
        melhor_envio_token: z.string().optional(),
        melhor_envio_environment: z.enum(["sandbox", "production"]).optional(),
      }),
    ),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);

    const { data: store } = await supabase
      .from("stores")
      .select("settings")
      .eq("id", identity.store_id)
      .single();

    const currentSettings = (store?.settings as Record<string, any>) || {};
    const existingShipping = currentSettings.shipping_config || {};

    const updatedConfig = {
      ...data,
      melhor_envio_token:
        data.melhor_envio_token && !data.melhor_envio_token.includes("••••")
          ? data.melhor_envio_token
          : existingShipping.melhor_envio_token,
    };

    const { error } = await supabase
      .from("stores")
      .update({
        settings: {
          ...currentSettings,
          shipping_config: updatedConfig,
        },
      })
      .eq("id", identity.store_id);

    if (error) throw new Error("Erro ao salvar configurações de frete: " + error.message);
    return { success: true };
  });

// ---------------------------------------------------------------------------
// 9. ANALYTICS DE COTAÇÕES DE FRETE E DEMANDA GEOGRÁFICA (GAP-244)
// ---------------------------------------------------------------------------
export const getShippingQuotesAnalytics = createServerFn({ method: "GET" })
  .handler(async () => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);

    const { data: quotes, error } = await supabase
      .from("shipping_quotes")
      .select("id, zipcode, provider, service_name, price_cents, created_at")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error || quotes === null || quotes === undefined) return [];

    const cepMap = new Map<string, { zipcodePrefix: string; totalQuotes: number; avgPriceCents: number; sumPriceCents: number; providers: Set<string> }>();

    quotes.forEach((q) => {
      const clean = (q.zipcode || "").replace(/\D/g, "");
      const prefix = clean.length >= 5 ? clean.substring(0, 5) : clean || "Outros";
      if (!cepMap.has(prefix)) {
        cepMap.set(prefix, {
          zipcodePrefix: prefix,
          totalQuotes: 0,
          avgPriceCents: 0,
          sumPriceCents: 0,
          providers: new Set<string>(),
        });
      }
      const entry = cepMap.get(prefix)!;
      entry.totalQuotes++;
      entry.sumPriceCents += q.price_cents || 0;
      if (q.provider) entry.providers.add(q.provider);
    });

    return Array.from(cepMap.values()).map((e) => ({
      zipcodePrefix: e.zipcodePrefix,
      totalQuotes: e.totalQuotes,
      avgPriceCents: Math.round(e.sumPriceCents / e.totalQuotes),
      providers: Array.from(e.providers),
    })).sort((a, b) => b.totalQuotes - a.totalQuotes);
  });
