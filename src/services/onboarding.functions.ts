import { createServerFn } from "@tanstack/react-start";
import { setCookie } from "@tanstack/start-server-core";
import { z } from "zod";
import { getServerClient, SupabaseUnconfiguredError } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, clearIdentityCache } from "@/lib/server-access";
import {
  getUnifiedNicheSpec,
  getNicheOnboardingStepBlueprints,
  resolveCommercialOperatingModel,
  type OnboardingStepCategory,
  type OnboardingCompletionCheckKey,
} from "@/lib/niches/niche-ssot";
import { VERTICAL_PLAN_CATALOG } from "@/lib/architecture/module-plan-governance";

export type OnboardingStepStatus =
 "unconfigured" | "partially_configured" | "completed" | "locked" | "technical_error";

export interface OnboardingStep {
 id: string;
 category: OnboardingStepCategory;
 label: string;
 description: string;
 status: OnboardingStepStatus;
 targetRoute: string;
 details?: string;
 iconKey?: string;
}

export interface OnboardingOverview {
 steps: OnboardingStep[];
 totalSteps: number;
 completedSteps: number;
 partiallyConfiguredSteps: number;
 progressPercentage: number;
 isStoreReadyToSell: boolean;
 storeCategory?: string;
 storeName?: string;
 storeId?: string;
 onboardingCompleted?: boolean;
 onboardingDismissed?: boolean;
}

export async function _getOnboardingStatus(): Promise<OnboardingOverview> {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, [
 "owner",
 "admin",
 "manager",
 "seller",
 "finance",
 "stock",
 "content",
 "support",
 ]);

 const db = getServerClient();
 const storeId = identity.store_id;

 // Safe individual queries to catch technical errors per query without failing everything
 const fetchStore = async () => {
 try {
 const { data, error } = await db
 .from("stores")
 .select(
 "id, name, email, phone, cnpj, address, city, state, zip_code, logo_url, seo_title, seo_description, pix_key, settings",
 )
 .eq("id", storeId)
 .single();

 const { data: theme } = await db
 .from("theme_settings")
 .select("logo_url, favicon_url")
 .eq("store_id", storeId)
 .maybeSingle();

 if (error)
 return {
 status: "error" as const,
 error: error instanceof Error ? error.message : String(error),
 };
 return { status: "ok" as const, data: { ...data, theme_settings: theme } };
 } catch (e: unknown) {
 return {
 status: "error" as const,
 error: (e instanceof Error ? e.message : String(e)) || "Erro de banco",
 };
 }
 };

 const fetchCount = async (table: string, filterColumn?: string, filterValue?: unknown) => {
 try {
 let query = db
 .from(table)
 .select("id", { count: "exact", head: true })
 .eq("store_id", storeId);
 if (filterColumn && filterValue !== undefined) {
 query = query.eq(filterColumn, filterValue);
 }
 const { count, error } = await query;
 if (error)
 return {
 status: "error" as const,
 error: error instanceof Error ? error.message : String(error),
 };
 return { status: "ok" as const, count: count ?? 0 };
 } catch (e: unknown) {
 const err = e as Error;
 return { status: "error" as const, error: err?.message || "Erro inesperado" };
 }
 };

 const fetchStockVariants = async () => {
 try {
 const { count, error } = await db
 .from("product_variants")
 .select("id, products!inner(store_id)", { count: "exact", head: true })
 .eq("products.store_id", storeId)
 .gt("stock_on_hand", 0);
 if (error)
 return {
 status: "error" as const,
 error: error instanceof Error ? error.message : String(error),
 };
 return { status: "ok" as const, count: count ?? 0 };
 } catch (e: unknown) {
 const err = e as Error;
 return { status: "error" as const, error: err?.message || "Erro inesperado" };
 }
 };

 const fetchShippingRatesCount = async () => {
 try {
 const { count, error } = await db
 .from("shipping_rates")
 .select("id, shipping_zones!inner(store_id)", { count: "exact", head: true })
 .eq("shipping_zones.store_id", storeId);
 if (error)
 return {
 status: "error" as const,
 error: error instanceof Error ? error.message : String(error),
 };
 return { status: "ok" as const, count: count ?? 0 };
 } catch (e: unknown) {
 const err = e as Error;
 return { status: "error" as const, error: err?.message || "Erro inesperado" };
 }
 };

 const fetchBrandedAppConfig = async () => {
 try {
 const { data, error } = await db
 .from("store_pwa_configs")
 .select("id, is_app_enabled, template_id")
 .eq("store_id", storeId)
 .maybeSingle();
 if (error) {
 return {
 status: "error" as const,
 error: error instanceof Error ? error.message : String(error),
 };
 }
 return { status: "ok" as const, data };
 } catch (e: unknown) {
 const err = e as Error;
 return { status: "error" as const, error: err?.message || "Erro inesperado" };
 }
 };

 const storeRes = await fetchStore();
 const storeData = storeRes.status === "ok" ? storeRes.data : null;
 const storeSettings = ((storeData?.settings as Record<string, any>) || {});
 const rawCategory =
   storeSettings.primary_niche_id ||
   storeSettings.segment ||
   storeSettings.niche ||
   storeSettings.category ||
   storeSettings.type ||
   (storeData?.name && /tour|turis|viag/i.test(storeData.name) ? "tourism" : "retail");
 const nicheSpec = getUnifiedNicheSpec(storeData || rawCategory);
 const blueprints = getNicheOnboardingStepBlueprints(nicheSpec.id);
 const requiredChecks = new Set<OnboardingCompletionCheckKey>(
   blueprints.map((b) => b.checkKey),
 );

 const okCountZero = { status: "ok" as const, count: 0 };

 const [
   shippingRes,
   categoriesRes,
   productsRes,
   stockRes,
   ordersRes,
   couponsRes,
   brandedAppRes,
   tourismSuppliersRes,
   tourismExperiencesRes,
   travelProposalsRes,
   servicesRes,
   appointmentsRes,
   eventsRes,
   quotesRes,
   serviceOrdersRes,
   classifiedsRes,
   contractsRes,
   manualPaymentMethodsRes,
   paymentSettingsRes,
 ] = await Promise.all([
   requiredChecks.has("shipping_rates") ? fetchShippingRatesCount() : Promise.resolve(okCountZero),
   requiredChecks.has("categories_count") ? fetchCount("categories") : Promise.resolve(okCountZero),
   requiredChecks.has("products_count") ||
   requiredChecks.has("tourism_offerings") ||
   requiredChecks.has("services_catalog") ||
   requiredChecks.has("classifieds_or_products") ||
   requiredChecks.has("stock_variants")
     ? fetchCount("products")
     : Promise.resolve(okCountZero),
   requiredChecks.has("stock_variants") ? fetchStockVariants() : Promise.resolve(okCountZero),
   requiredChecks.has("orders_count") ||
   requiredChecks.has("tourism_proposals") ||
   requiredChecks.has("appointments_or_orders") ||
   requiredChecks.has("service_orders_or_orders") ||
   requiredChecks.has("contracts_or_proposals")
     ? fetchCount("orders")
     : Promise.resolve(okCountZero),
   requiredChecks.has("coupons_count") ? fetchCount("coupons") : Promise.resolve(okCountZero),
   requiredChecks.has("branded_app")
     ? fetchBrandedAppConfig()
     : Promise.resolve({ status: "ok" as const, data: null }),
   requiredChecks.has("tourism_suppliers")
     ? fetchCount("travel_suppliers").then((r) => (r.status === "ok" ? r : okCountZero))
     : Promise.resolve(okCountZero),
   requiredChecks.has("tourism_offerings")
     ? fetchCount("tourism_experiences").then((r) => (r.status === "ok" ? r : okCountZero))
     : Promise.resolve(okCountZero),
   requiredChecks.has("tourism_proposals") || requiredChecks.has("contracts_or_proposals")
     ? fetchCount("travel_proposals").then((r) => (r.status === "ok" ? r : okCountZero))
     : Promise.resolve(okCountZero),
   requiredChecks.has("services_catalog")
     ? fetchCount("booking_services").then((r) => (r.status === "ok" ? r : okCountZero))
     : Promise.resolve(okCountZero),
   requiredChecks.has("appointments_or_orders")
     ? fetchCount("booking_appointments").then((r) => (r.status === "ok" ? r : okCountZero))
     : Promise.resolve(okCountZero),
   requiredChecks.has("events_count")
     ? fetchCount("events").then((r) => (r.status === "ok" ? r : okCountZero))
     : Promise.resolve(okCountZero),
   requiredChecks.has("service_orders_or_orders") || requiredChecks.has("contracts_or_proposals")
     ? fetchCount("quotes").then((r) => (r.status === "ok" ? r : okCountZero))
     : Promise.resolve(okCountZero),
   requiredChecks.has("service_orders_or_orders")
     ? fetchCount("service_orders").then((r) => (r.status === "ok" ? r : okCountZero))
     : Promise.resolve(okCountZero),
   requiredChecks.has("classifieds_or_products")
     ? fetchCount("classifieds").then((r) => (r.status === "ok" ? r : okCountZero))
     : Promise.resolve(okCountZero),
   requiredChecks.has("contracts_or_proposals")
     ? fetchCount("contracts").then((r) => (r.status === "ok" ? r : okCountZero))
     : Promise.resolve(okCountZero),
   requiredChecks.has("store_payment")
     ? fetchCount("manual_payment_methods", "is_active", true).then((r) =>
         r.status === "ok" ? r : okCountZero,
       )
     : Promise.resolve(okCountZero),
   requiredChecks.has("store_payment")
     ? fetchCount("store_payment_settings").then((r) => (r.status === "ok" ? r : okCountZero))
     : Promise.resolve(okCountZero),
 ]);

 const evaluateStepCheck = (
   checkKey: OnboardingCompletionCheckKey,
   completedLabel: string,
   pendingLabel: string,
 ): { status: OnboardingStepStatus; details: string } => {
   switch (checkKey) {
     case "store_profile": {
       if (storeRes.status === "error") return { status: "technical_error", details: storeRes.error };
       const s = storeRes.data;
       const hasName = Boolean(s?.name && s.name !== "Nova Loja");
       const hasContact = Boolean(s?.phone || s?.email || s?.address || s?.cnpj);
       if (hasName && hasContact) return { status: "completed", details: completedLabel };
       if (hasName || hasContact) return { status: "partially_configured", details: pendingLabel };
       return { status: "unconfigured", details: pendingLabel };
     }
     case "store_logo": {
       if (storeRes.status === "error") return { status: "technical_error", details: storeRes.error };
       const s = storeRes.data;
       const hasLogo = Boolean(
         s?.logo_url ||
           s?.settings?.logoUrl ||
           s?.settings?.logo_url ||
           s?.settings?.faviconUrl ||
           s?.theme_settings?.logo_url ||
           s?.theme_settings?.favicon_url,
       );
       return {
         status: hasLogo ? "completed" : "unconfigured",
         details: hasLogo ? completedLabel : pendingLabel,
       };
     }
     case "store_address": {
       if (storeRes.status === "error") return { status: "technical_error", details: storeRes.error };
       const s = storeRes.data;
       const hasStreet = Boolean(s?.address);
       const hasCityState = Boolean(s?.city && s?.state);
       if (hasStreet && hasCityState) return { status: "completed", details: completedLabel };
       if (hasStreet || hasCityState) return { status: "partially_configured", details: pendingLabel };
       return { status: "unconfigured", details: pendingLabel };
     }
     case "store_payment": {
       if (storeRes.status === "error") return { status: "technical_error", details: storeRes.error };
       const hasPix = Boolean(
         String(storeRes.data?.pix_key || storeSettings.pix_key || "").trim(),
       );
       const isPlatformGateway = storeSettings.payment_processing_mode === "platform_gateway";
       const hasManualMethod =
         manualPaymentMethodsRes.status === "ok" && manualPaymentMethodsRes.count > 0;
       const hasPaymentSettings =
         paymentSettingsRes.status === "ok" && paymentSettingsRes.count > 0;
       const hasPay = hasPix || isPlatformGateway || hasManualMethod || hasPaymentSettings;
       return {
         status: hasPay ? "completed" : "unconfigured",
         details: hasPay ? completedLabel : pendingLabel,
       };
     }
     case "store_hours": {
       if (storeRes.status === "error") return { status: "technical_error", details: storeRes.error };
       const hasHours = Boolean(
         storeSettings.working_hours && Object.keys(storeSettings.working_hours).length > 0,
       );
       return {
         status: hasHours ? "completed" : "unconfigured",
         details: hasHours ? completedLabel : pendingLabel,
       };
     }
     case "store_policies": {
       if (storeRes.status === "error") return { status: "technical_error", details: storeRes.error };
       const p = (storeSettings.policies || {}) as Record<string, any>;
       const hasTourismClauses =
         Array.isArray(storeSettings.tourism_contract_clauses) &&
         storeSettings.tourism_contract_clauses.length > 0;
       const hasPolicies = Boolean(
         p?.returns ||
           p?.return_policy ||
           p?.privacy_policy ||
           p?.terms ||
           p?.cancellation_policy ||
           p?.quotation_policy ||
           p?.boarding_rules ||
           p?.sensitive_data_policy ||
           hasTourismClauses,
       );
       return {
         status: hasPolicies ? "completed" : "unconfigured",
         details: hasPolicies ? completedLabel : pendingLabel,
       };
     }
     case "store_seo": {
       if (storeRes.status === "error") return { status: "technical_error", details: storeRes.error };
       const s = storeRes.data;
       const hasTitle = Boolean(s?.seo_title);
       const hasDesc = Boolean(s?.seo_description);
       if (hasTitle && hasDesc) return { status: "completed", details: completedLabel };
       if (hasTitle || hasDesc) return { status: "partially_configured", details: pendingLabel };
       return { status: "unconfigured", details: pendingLabel };
     }
     case "shipping_rates": {
       if (shippingRes.status === "error") {
         return { status: "technical_error", details: shippingRes.error };
       }
       return {
         status: shippingRes.count > 0 ? "completed" : "unconfigured",
         details: shippingRes.count > 0 ? `${shippingRes.count} tabela(s) ativa(s)` : pendingLabel,
       };
     }
     case "delivery_config": {
       if (storeRes.status === "error") return { status: "technical_error", details: storeRes.error };
       const hasZones =
         (Array.isArray(storeSettings.delivery_zones) && storeSettings.delivery_zones.length > 0) ||
         Boolean(storeSettings.delivery_matrix);
       return {
         status: hasZones ? "completed" : "unconfigured",
         details: hasZones ? completedLabel : pendingLabel,
       };
     }
     case "categories_count": {
       if (categoriesRes.status === "error") {
         return { status: "technical_error", details: categoriesRes.error };
       }
       return {
         status: categoriesRes.count > 0 ? "completed" : "unconfigured",
         details:
           categoriesRes.count > 0
             ? `${categoriesRes.count} categoria(s) cadastrada(s)`
             : pendingLabel,
       };
     }
     case "products_count": {
       if (productsRes.status === "error") {
         return { status: "technical_error", details: productsRes.error };
       }
       return {
         status: productsRes.count > 0 ? "completed" : "unconfigured",
         details: productsRes.count > 0 ? `${productsRes.count} item(ns) no catálogo` : pendingLabel,
       };
     }
     case "stock_variants": {
       if (stockRes.status === "error") {
         return { status: "technical_error", details: stockRes.error };
       }
       const hasProducts = productsRes.status === "ok" && productsRes.count > 0;
       if (stockRes.count > 0) {
         return { status: "completed", details: `${stockRes.count} variação(ões) com saldo` };
       }
       if (!hasProducts) {
         return { status: "locked", details: "Cadastre um produto antes" };
       }
       return { status: "unconfigured", details: pendingLabel };
     }
     case "orders_count": {
       if (ordersRes.status === "error") {
         return { status: "technical_error", details: ordersRes.error };
       }
       if (ordersRes.count > 0) {
         return { status: "completed", details: `${ordersRes.count} registro(s) confirmado(s)` };
       }
       return { status: "unconfigured", details: pendingLabel };
     }
     case "coupons_count": {
       if (couponsRes.status === "error") {
         return { status: "technical_error", details: couponsRes.error };
       }
       return {
         status: couponsRes.count > 0 ? "completed" : "unconfigured",
         details: couponsRes.count > 0 ? `${couponsRes.count} cupom(ns) ativo(s)` : pendingLabel,
       };
     }
     case "branded_app": {
       if (brandedAppRes.status === "error") {
         return { status: "technical_error", details: brandedAppRes.error };
       }
       const appEnabled = Boolean(brandedAppRes.data?.is_app_enabled);
       return {
         status: appEnabled ? "completed" : "unconfigured",
         details: appEnabled ? completedLabel : pendingLabel,
       };
     }
     case "tourism_suppliers": {
       if (storeRes.status === "error") return { status: "technical_error", details: storeRes.error };
       const count = tourismSuppliersRes.status === "ok" ? tourismSuppliersRes.count : 0;
       const hasGdsFlag = Boolean(
         storeSettings.infotravel_enabled ||
           storeSettings.wooba_enabled ||
           storeSettings.suppliers_configured,
       );
       const done = count > 0 || hasGdsFlag;
       return {
         status: done ? "completed" : "unconfigured",
         details: done ? completedLabel : pendingLabel,
       };
     }
     case "tourism_offerings": {
       if (productsRes.status === "error") {
         return { status: "technical_error", details: productsRes.error };
       }
       const total =
         productsRes.count +
         (tourismExperiencesRes.status === "ok" ? tourismExperiencesRes.count : 0);
       return {
         status: total > 0 ? "completed" : "unconfigured",
         details: total > 0 ? `${total} pacote(s) ou roteiro(s) ativo(s)` : pendingLabel,
       };
     }
     case "tourism_proposals": {
       if (ordersRes.status === "error") {
         return { status: "technical_error", details: ordersRes.error };
       }
       const total =
         (travelProposalsRes.status === "ok" ? travelProposalsRes.count : 0) + ordersRes.count;
       return {
         status: total > 0 ? "completed" : "unconfigured",
         details: total > 0 ? `${total} proposta(s) ou reserva(s)` : pendingLabel,
       };
     }
     case "services_catalog": {
       if (productsRes.status === "error") {
         return { status: "technical_error", details: productsRes.error };
       }
       const total =
         (servicesRes.status === "ok" ? servicesRes.count : 0) + productsRes.count;
       return {
         status: total > 0 ? "completed" : "unconfigured",
         details: total > 0 ? `${total} serviço(s) cadastrado(s)` : pendingLabel,
       };
     }
     case "appointments_or_orders": {
       if (ordersRes.status === "error") {
         return { status: "technical_error", details: ordersRes.error };
       }
       const total =
         (appointmentsRes.status === "ok" ? appointmentsRes.count : 0) + ordersRes.count;
       return {
         status: total > 0 ? "completed" : "unconfigured",
         details: total > 0 ? `${total} agendamento(s) registrado(s)` : pendingLabel,
       };
     }
     case "events_count": {
       return {
         status: eventsRes.count > 0 ? "completed" : "unconfigured",
         details: eventsRes.count > 0 ? `${eventsRes.count} evento(s) publicado(s)` : pendingLabel,
       };
     }
     case "service_orders_or_orders": {
       if (ordersRes.status === "error") {
         return { status: "technical_error", details: ordersRes.error };
       }
       const total =
         (serviceOrdersRes.status === "ok" ? serviceOrdersRes.count : 0) +
         (quotesRes.status === "ok" ? quotesRes.count : 0) +
         ordersRes.count;
       return {
         status: total > 0 ? "completed" : "unconfigured",
         details: total > 0 ? `${total} orçamento(s) ou OS` : pendingLabel,
       };
     }
     case "classifieds_or_products": {
       if (productsRes.status === "error") {
         return { status: "technical_error", details: productsRes.error };
       }
       const total =
         (classifiedsRes.status === "ok" ? classifiedsRes.count : 0) + productsRes.count;
       return {
         status: total > 0 ? "completed" : "unconfigured",
         details: total > 0 ? `${total} imóvel(is) cadastrado(s)` : pendingLabel,
       };
     }
     case "contracts_or_proposals": {
       if (ordersRes.status === "error") {
         return { status: "technical_error", details: ordersRes.error };
       }
       const total =
         (contractsRes.status === "ok" ? contractsRes.count : 0) +
         (quotesRes.status === "ok" ? quotesRes.count : 0) +
         (travelProposalsRes.status === "ok" ? travelProposalsRes.count : 0) +
         ordersRes.count;
       return {
         status: total > 0 ? "completed" : "unconfigured",
         details: total > 0 ? `${total} contrato(s) ou proposta(s)` : pendingLabel,
       };
     }
   }
 };

 const steps: OnboardingStep[] = blueprints.map((bp) => {
   const evaluated = evaluateStepCheck(bp.checkKey, bp.completedLabel, bp.pendingLabel);
   return {
     id: bp.id,
     category: bp.category,
     label: bp.label,
     description: bp.description,
     status: evaluated.status,
     targetRoute: bp.targetRoute,
     details: evaluated.details,
     iconKey: bp.iconKey,
   };
 });

 // Etapas adicionais de Distribuidora B2B com rota externa quando aplicável
 const commercialModel = resolveCommercialOperatingModel(storeData?.settings as any);
 if (commercialModel === "distribuidora_b2b_rota") {
   const [b2bPriceTablesRes, b2bSalesRoutesRes] = await Promise.all([
     fetchCount("customer_price_table_assignments").then((r) => (r.status === "ok" ? r : okCountZero)),
     fetchCount("sales_routes").then((r) => (r.status === "ok" ? r : okCountZero)),
   ]);
   const hasPriceTables = b2bPriceTablesRes.count > 0;
   const hasSalesRoutes = b2bSalesRoutesRes.count > 0;
   steps.push(
     {
       id: "b2b_price_tables",
       category: "vendas",
       label: "Tabelas de Preço & Regras B2B",
       description: "Tabelas de preços restritas por CNPJ/cliente e regras atacadistas.",
       status: hasPriceTables ? "completed" : "unconfigured",
       targetRoute: "/workspace/catalogo/tabelas",
       details: hasPriceTables
         ? `${b2bPriceTablesRes.count} tabela(s) B2B vinculada(s)`
         : "Configure tabelas de atacado e descontos por cliente",
       iconKey: "Layers",
     },
     {
       id: "b2b_routes",
       category: "vendas",
       label: "Carteira & Rotas por Vendedor",
       description: "Distribuição semanal de clientes e roteirização com check-in GPS.",
       status: hasSalesRoutes ? "completed" : "unconfigured",
       targetRoute: "/workspace/crm",
       details: hasSalesRoutes
         ? `${b2bSalesRoutesRes.count} rota(s) comercial(is) ativa(s)`
         : "Defina a frequência de visitas e atribuições de representantes",
       iconKey: "MapPin",
     },
   );
 }

 const totalSteps = steps.length;
 const completedSteps = steps.filter((s) => s.status === "completed").length;
 const partiallyConfiguredSteps = steps.filter((s) => s.status === "partially_configured").length;
 const progressPercentage =
   totalSteps > 0
     ? Math.round(((completedSteps + partiallyConfiguredSteps * 0.5) / totalSteps) * 100)
     : 0;

 const hasOffering = steps.some(
   (s) => (s.id === "first_product" || s.id === "first_offering") && s.status === "completed",
 );
 const hasPayment = steps.some((s) => s.id === "payment" && s.status === "completed");
 const isStoreReadyToSell = Boolean(hasOffering && hasPayment);

 const storeCategory = nicheSpec.id || rawCategory || "retail";
 const storeName = storeData?.name || "Sua Empresa";

 // Sincroniza onboarding_progress em stores.settings e marca onboarding_completed ao atingir 100%
 if (
   storeData?.id &&
   (Number(storeSettings.onboarding_progress ?? -1) !== progressPercentage ||
     (progressPercentage >= 100 && storeSettings.onboarding_completed !== true))
 ) {
   try {
     await db
       .from("stores")
       .update({
         settings: {
           ...storeSettings,
           onboarding_progress: progressPercentage,
           ...(progressPercentage >= 100 ? { onboarding_completed: true } : {}),
         },
       })
       .eq("id", storeId);
     await clearIdentityCache().catch(() => {});
     const { syncB2bOnboardingFunnelEvent } = await import("./marketing-credentials.server");
     await syncB2bOnboardingFunnelEvent({
       db,
       stage: progressPercentage >= 100 ? "onboarding_completed" : "onboarding_in_progress",
       storeId,
       companyName: storeName,
       whatsapp: storeData.phone || null,
       email: storeData.email || null,
       cnpj: storeData.cnpj || null,
       city: storeData.city ? `${storeData.city}${storeData.state ? ` - ${storeData.state}` : ""}` : null,
       niche: storeCategory,
       planTier: String(storeSettings.subscription_tier || storeSettings.plan_tier || "free"),
       onboardingProgress: progressPercentage,
     });
   } catch {
     // Não bloqueia resposta de leitura caso store update não esteja disponível em mock/read-only
   }
 }

 return {
   steps,
   totalSteps,
   completedSteps,
   partiallyConfiguredSteps,
   progressPercentage,
   isStoreReadyToSell,
   storeCategory,
   storeName,
   storeId,
   onboardingCompleted: Boolean(storeSettings.onboarding_completed === true || progressPercentage >= 100),
   onboardingDismissed: Boolean(storeSettings.onboarding_dismissed === true),
 };
}

export const getOnboardingStatus = createServerFn({ method: "GET" }).handler(async () => {
 const data = await _getOnboardingStatus();
 return data;
});

export const setOnboardingDismissed = createServerFn({ method: "POST" })
 .validator(z.object({ dismissed: z.boolean() }))
 .handler(async ({ data }) => {
   const identity = await getServerIdentity();
   assertStoreAccess(identity, ["owner", "admin", "manager"]);
   const db = getServerClient();
   const storeId = identity.store_id;
   if (!storeId) {
     throw new Error("Empresa ativa não encontrada.");
   }
   const { data: storeRow } = await db
     .from("stores")
     .select("id, settings")
     .eq("id", storeId)
     .maybeSingle();
   if (!storeRow?.id) {
     throw new Error("Empresa não encontrada.");
   }
   const prevSettings =
     storeRow.settings && typeof storeRow.settings === "object"
       ? (storeRow.settings as Record<string, any>)
       : {};
   const nextSettings = {
     ...prevSettings,
     onboarding_dismissed: data.dismissed,
     ...(data.dismissed ? { onboarding_dismissed_at: new Date().toISOString() } : {}),
   };
   const { error } = await db
     .from("stores")
     .update({ settings: nextSettings })
     .eq("id", storeId);
   if (error) {
     throw new Error(`Falha ao atualizar status de ativação: ${error.message}`);
   }
   await clearIdentityCache().catch(() => {});
   return {
     success: true,
     storeId,
     onboardingDismissed: data.dismissed,
   };
 });

import { getSSRClient } from "@/lib/server-access";
import { resolveUniqueStoreSlug } from "@/lib/slug-utils";

function generateSlug(text: string) {
 return text
 .toString()
 .toLowerCase()
 .normalize("NFD")
 .replace(/[\u0300-\u036f]/g, "")
 .replace(/[^a-z0-9 -]/g, "")
 .replace(/\s+/g, "-")
 .replace(/-+/g, "-")
 .replace(/^-+/, "")
 .replace(/-+$/, "");
}

const ProvisionBusinessSchema = z.object({
 name: z.string().min(2, "Nome muito curto"),
 type: z.string().optional(),
 verticalSku: z.string().optional(),
 brandOrigin: z.string().optional(),
 waesyMarketplaceEnabled: z.boolean().optional(),
 document: z.string().optional(),
 city: z.string().optional(),
 state: z.string().optional(),
 address: z.string().optional(),
 street: z.string().optional(),
 number: z.string().optional(),
 complement: z.string().optional(),
 neighborhood: z.string().optional(),
 zipCode: z.string().optional(),
 latitude: z.number().optional().nullable(),
 longitude: z.number().optional().nullable(),
 businessModel: z
 .enum(["physical_and_delivery", "delivery_only", "home_office", "service_at_client", "digital_only"])
 .optional(),
 isAddressPublic: z.boolean().optional(),
 serviceRadiusKm: z.number().optional(),
 coverageCities: z.array(z.string()).optional(),
 phone: z.string().optional(),
 email: z.string().optional(),
 logoUrl: z.string().optional(),
 bannerUrl: z.string().optional(),
 workingHours: z.record(z.any()).optional(),
 deliveryZones: z.array(z.any()).optional(),
 complianceDocuments: z.array(z.any()).optional(),
 teamMembers: z
 .array(
 z.object({
 email: z.string().email("E-mail inválido"),
 fullName: z.string().optional(),
 role: z
 .enum(["admin", "manager", "seller", "finance", "content", "support", "stock"])
 .default("seller"),
 })
 )
 .optional(),
});

export const provisionBusiness = createServerFn({ method: "POST" })
 .validator(ProvisionBusinessSchema)
 .handler(async ({ data }) => {
 const db = getServerClient(); // Bypass RLS para provisionamento

 // 0. Resolver identidade segura da sessão
 let userId: string | null = null;
 try {
 const identity = await getServerIdentity();
 userId = identity?.id || null;
 } catch {
 userId = null;
 }

 if (!userId) {
 try {
 const ssrClient = await getSSRClient();
 const { data: authData } = await ssrClient.auth.getUser();
 userId = authData?.user?.id || null;
 } catch {
 userId = null;
 }
 }

 if (!userId) {
 throw new Error("Sessão não autenticada. Faça login para cadastrar sua empresa.");
 }

 // 0.1 Garantir existência de profile no banco preservando role global/admin existente
 const { data: existingProfile } = await db
 .from("profiles")
 .select("id, full_name, role")
 .eq("id", userId)
 .maybeSingle();

 if (!existingProfile) {
 await db.from("profiles").insert({
 id: userId,
 role: "owner",
 });
 } else if (!existingProfile.role || existingProfile.role === "customer") {
 await db.from("profiles").update({ role: "owner" }).eq("id", userId);
 }

 // 1. Criar Organização
 const orgSlug = await resolveUniqueStoreSlug(db, data.name);
 const { data: org, error: orgError } = await db
 .from("organizations")
 .insert({ name: data.name, slug: orgSlug })
 .select("id")
 .single();
 if (orgError) throw new Error("Erro ao criar organização: " + orgError.message);

 // 2. Montar objeto settings estruturado e persistido com SSOT de nicho e sistema vertical
 const nicheSpec = getUnifiedNicheSpec(data.type || "gastronomy");
 const requestedSku = data.verticalSku;
 const resolvedBrandOrigin = String(data.brandOrigin || "waesy").trim().toLowerCase() || "waesy";
 const resolvedMarketplaceOptIn =
   typeof data.waesyMarketplaceEnabled === "boolean"
     ? data.waesyMarketplaceEnabled
     : resolvedBrandOrigin === "waesy" || resolvedBrandOrigin === "waesy_studio";
 const resolvedSku =
   requestedSku && requestedSku in VERTICAL_PLAN_CATALOG
     ? (requestedSku as keyof typeof VERTICAL_PLAN_CATALOG)
     : nicheSpec.defaultVerticalSku;
 const verticalPlan = VERTICAL_PLAN_CATALOG[resolvedSku];
 const { loadPlatformBillingPolicy } = await import("./billing-lifecycle.server");
 const { policy: billingPolicy } = await loadPlatformBillingPolicy(db).catch(() => ({
   policy: { onboardingTrialDays: 0 },
 }));
 const hasAdminTrial = billingPolicy.onboardingTrialDays > 0;
 const trialEndsAt = hasAdminTrial
   ? new Date(Date.now() + billingPolicy.onboardingTrialDays * 24 * 60 * 60 * 1000).toISOString()
   : null;
 const resolvedInitialSubStatus = hasAdminTrial ? "trialing" : "active";
 const resolvedInitialPlanTier = hasAdminTrial ? verticalPlan.baseTier : "free";
 const resolvedInitialModules = hasAdminTrial ? verticalPlan.includedModules : [];
 const resolvedInitialVerticalSku = hasAdminTrial ? verticalPlan.sku : null;

 const settings: Record<string, any> = {
 type: nicheSpec.id,
 segment: nicheSpec.id,
 niche: nicheSpec.id,
 primary_niche_id: nicheSpec.id,
 macro_vertical: nicheSpec.macroVertical,
 vertical_sku: resolvedInitialVerticalSku,
 plan_tier: resolvedInitialPlanTier,
 subscription_status: resolvedInitialSubStatus,
 trial_ends_at: trialEndsAt,
 logoUrl: data.logoUrl || null,
 bannerUrl: data.bannerUrl || null,
 business_model: data.businessModel || "physical_and_delivery",
 is_address_public: data.isAddressPublic ?? true,
 service_radius_km: data.serviceRadiusKm ?? 15,
 coverage_cities: data.coverageCities || (data.city ? [data.city] : []),
 street: data.street || null,
 number: data.number || null,
 complement: data.complement || null,
 neighborhood: data.neighborhood || null,
 zip_code: data.zipCode || null,
 latitude: data.latitude || null,
 longitude: data.longitude || null,
 working_hours: data.workingHours || null,
 delivery_zones: data.deliveryZones || [],
 compliance_documents: data.complianceDocuments || [],
 token_wallet: {
 balance: 50_000,
 lifetime_purchased: 50_000,
 lifetime_consumed: 0,
 estimated_time_saved_hours: 24.0,
 created_at: new Date().toISOString(),
 updated_at: new Date().toISOString(),
 },
 };

  // 3. Criar Loja com colunas canônicas seguras
  const storePayload: Record<string, any> = {
    organization_id: org.id,
    name: data.name,
    slug: orgSlug,
    cnpj: data.document || null,
    city: data.city || null,
    state: data.state || null,
    address: data.address || (data.street ? `${data.street}, ${data.number || "S/N"}` : null),
    phone: data.phone || null,
    email: data.email || null,
    logo_url: data.logoUrl || null,
    banner_url: data.bannerUrl || null,
    primary_niche_id: nicheSpec.id,
    enabled_niches: [nicheSpec.id],
    brand_origin: resolvedBrandOrigin,
    waesy_marketplace_enabled: resolvedMarketplaceOptIn,
    publish_to_marketplace: resolvedMarketplaceOptIn,
    vertical_sku: resolvedInitialVerticalSku,
    plan_tier: resolvedInitialPlanTier,
    subscription_tier: resolvedInitialPlanTier,
    subscription_status: resolvedInitialSubStatus,
    trial_ends_at: trialEndsAt,
    billing_cycle: "monthly",
    enabled_modules: resolvedInitialModules,
    settings,
    context_profile_id: userId,
    is_active: true,
  };

  const { data: store, error: storeError } = await db
    .from("stores")
    .insert(storePayload)
    .select("id")
    .single();
  if (storeError) {
    await db.from("organizations").delete().eq("id", org.id);
    throw new Error("Erro ao criar loja: " + storeError.message);
  }

  // 4. Vincular Usuário como Owner no workspace_members (com Rollback Atômico)
  const { error: memberError } = await db.from("workspace_members").upsert(
    {
      profile_id: userId,
      user_id: userId,
      store_id: store.id,
      role: "owner",
      is_active: true,
    },
    { onConflict: "profile_id,store_id" }
  );
  if (memberError) {
    await db.from("stores").delete().eq("id", store.id);
    await db.from("organizations").delete().eq("id", org.id);
    throw new Error("A loja não foi ativada porque o vínculo seguro do proprietário falhou: " + memberError.message);
  }

 // 4.1 Atualizar o role do profile para owner
 try {
 await db
 .from("profiles")
 .update({
 role: "owner",
 })
 .eq("id", userId);
 } catch {
 // Silencioso
 }

 // 4.2 Setar cookie do tenant ativo no servidor
 try {
 setCookie("waesy_active_context", "store", {
 path: "/",
 maxAge: 60 * 60 * 24 * 365,
 httpOnly: false,
 secure: process.env.NODE_ENV === "production",
 sameSite: "lax",
 });
 setCookie("waesy_active_tenant", store.id, {
 path: "/",
 maxAge: 60 * 60 * 24 * 365,
 httpOnly: false,
 secure: process.env.NODE_ENV === "production",
 sameSite: "lax",
 });
 setCookie("waesy_active_creator", "", {
 path: "/",
 maxAge: 0,
 httpOnly: false,
 secure: process.env.NODE_ENV === "production",
 sameSite: "lax",
 });
 } catch {
 // Silencioso
 }

 // 4.0.1 SILENT BACKGROUND TRIGGER: Gravar log inicial no ledger de tokens
 try {
 await db.from("audit_logs").insert({
 store_id: store.id,
 user_id: userId,
 action: "token_bonus_welcome",
 entity_type: "token_transaction",
 entity_id: store.id,
 payload_snapshot: {
 tokens_credited: 50_000,
 reason: "Bônus de Boas-Vindas Waesy (Novo Negócio)",
 balance_after: 50_000,
 },
 });
 } catch {
 // Ignora erro não impeditivo de log
 }

 // 4.0 SILENT BACKGROUND TRIGGER: Provisionar categorias e setores iniciais pelo SSOT do nicho
 try {
 const defaultCategories =
   nicheSpec.onboardingBlueprint.defaultCategories.length > 0
     ? nicheSpec.onboardingBlueprint.defaultCategories
     : ["Destaques", "Mais Vendidos", "Novidades"];

 const categoriesPayload = defaultCategories.map((catName, idx) => ({
 store_id: store.id,
 name: catName.slice(0, 100),
 slug: `${generateSlug(catName) || "categoria"}-${idx + 1}`,
 sort_order: idx,
 status: "active",
 }));

 await db.from("categories").insert(categoriesPayload);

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
 } catch (catErr) {
 console.warn("[onboarding] Falha silenciosa ao criar blueprint inicial do nicho:", catErr);
 }

 // 4.1 Definir o cookie do novo tenant ativo imediatamente
 try {
 setCookie("waesy_active_tenant", store.id, {
 path: "/",
 maxAge: 60 * 60 * 24 * 365,
 httpOnly: false,
 secure: process.env.NODE_ENV === "production",
 sameSite: "lax",
 });
 } catch {
 // Ignora se cabeçalhos já enviados
 }

 // 5. Vincular theme_settings se logo presente (colunas reais: store_id, logo_url, favicon_url, etc.)
 if (data.logoUrl) {
 try {
 const { data: existingTheme } = await db
   .from("theme_settings")
   .select("id")
   .eq("store_id", store.id)
   .maybeSingle();
 if (existingTheme?.id) {
   await db.from("theme_settings").update({ logo_url: data.logoUrl }).eq("id", existingTheme.id);
 } else {
   await db.from("theme_settings").insert({
     store_id: store.id,
     logo_url: data.logoUrl,
   });
 }
 } catch {
 // Ignora caso theme_settings não exista estruturalmente
 }
 }

 // 5.1 Provisionar App Oficial Padronizado (/app/:slug)
 try {
   const { provisionDefaultBrandedAppForStore } = await import("./branded-app.functions");
   await provisionDefaultBrandedAppForStore({
     storeId: store.id,
     storeName: data.name,
     storeSlug: orgSlug,
     nicheOrCategory: nicheSpec.id,
     logoUrl: data.logoUrl || null,
     bannerUrl: data.bannerUrl || null,
     isAppEnabled: true,
   });
 } catch (appErr: any) {
   console.warn("[onboarding] Aviso ao provisionar App Oficial:", appErr?.message);
 }

 // 6. Convidar e Vincular Membros Iniciais da Equipe (se informados)
 if (data.teamMembers && data.teamMembers.length > 0) {
 for (const member of data.teamMembers) {
 const cleanEmail = member.email.trim().toLowerCase();
 if (!cleanEmail) continue;

 try {
 // A. Verifica se o usuário já possui conta Auth no Supabase
 const { data: existingUsers } = await db
 .schema("auth")
 .from("users")
 .select("id, email")
 .eq("email", cleanEmail)
 .limit(1);

 let targetUserId = existingUsers?.[0]?.id;

 // B. Se não existir, provisiona o usuário inicial no Auth
 if (!targetUserId) {
 const { data: newAuth, error: createError } = await db.auth.admin.createUser({
 email: cleanEmail,
 password: `Waesy#${crypto.randomUUID().slice(0, 12)}!`,
 email_confirm: true,
 user_metadata: {
 full_name: member.fullName || cleanEmail.split("@")[0],
 invited_by: userId,
 store_id: store.id,
 },
 });

 if (!createError && newAuth?.user) {
 targetUserId = newAuth.user.id;
 await db.from("profiles").upsert({
 id: targetUserId,
 full_name: member.fullName || cleanEmail.split("@")[0],
 role: "staff",
 });
 }
 }

 // C. Vincula à loja em workspace_members
 if (targetUserId) {
 await db.from("workspace_members").upsert(
   {
     profile_id: targetUserId,
     user_id: targetUserId,
     store_id: store.id,
     role: member.role || "seller",
     is_active: true,
   },
   { onConflict: "profile_id,store_id" }
 );
 }
 } catch (memberErr) {
 console.warn("[onboarding] Falha ao vincular membro:", cleanEmail, memberErr);
 }
 }
 }

 try {
 await clearIdentityCache();
 } catch (cacheErr: any) {
 console.warn("[onboarding] Aviso clearIdentityCache:", cacheErr?.message);
 }

 return {
 status: "success" as const,
 storeId: store.id,
 storeName: data.name,
 storeSlug: orgSlug,
 };
 });
