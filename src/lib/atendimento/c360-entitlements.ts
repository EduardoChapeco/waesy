/**
 * @fileoverview Entitlements puros do Painel Lateral Customer 360 (Chat / Atendimento).
 *
 * Zero-Trust:
 * - Nenhum bloco vertical ou add-on é inferido por regex de nome de loja ou existência acidental de linhas.
 * - Planos standalone (ex.: `talk.waesy.com.br` / `task.waesy.com.br`) recebem exclusivamente
 *   recursos Core Global + add-ons explicitamente contratados.
 * - Módulo puro (sem importações de servidor): seguro para BFF, UI e testes unitários.
 */

import {
  resolveStorePlanScope,
  type VerticalAccessScope,
} from "@/lib/architecture/vertical-entitlement";
import {
  isStoreModuleActive,
  isStorePlanExempt,
  type StoreGovernanceSubject,
} from "@/lib/architecture/module-plan-governance";

export interface C360Entitlements {
  planScope: VerticalAccessScope;
  planLabel: string;
  hasAllAccess: boolean;
  isExempt: boolean;
  modules: {
    omnichannelWhatsapp: boolean;
    aiCopilotVoice: boolean;
    financialErp: boolean;
    commercialQuotes: boolean;
    tourismStudio: boolean;
    foodDelivery: boolean;
    signflow: boolean;
    omnipage: boolean;
    brandedApp: boolean;
  };
  verticals: {
    tourism: boolean;
    commerceOrders: boolean;
    appointments: boolean;
    clinicalRecords: boolean;
  };
}

function collectNormalizedFeatureFlags(
  store: Record<string, any> | null | undefined,
): Set<string> {
  const flags = new Set<string>();
  if (!store || typeof store !== "object") return flags;
  const settings =
    store.settings && typeof store.settings === "object" ? store.settings : {};
  const lists = [
    store.enabled_modules,
    settings.enabled_modules,
    settings.active_modules,
  ];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const normalized = String(item || "").trim().toLowerCase();
      if (normalized) flags.add(normalized);
    }
  }
  return flags;
}

function hasHealthClinicNiche(
  store: Record<string, any> | null | undefined,
): boolean {
  if (!store || typeof store !== "object") return false;
  const settings =
    store.settings && typeof store.settings === "object" ? store.settings : {};
  const sku = String(store.vertical_sku || settings.vertical_sku || "")
    .trim()
    .toLowerCase();
  if (sku === "waesy_health_clinic") return true;

  const candidates = [
    store.primary_niche_id,
    store.primary_niche,
    store.niche,
    settings.primary_niche_id,
    settings.niche,
    ...(Array.isArray(store.enabled_niches) ? store.enabled_niches : []),
  ];
  const joined = candidates
    .map((c) => String(c || "").trim().toLowerCase())
    .filter(Boolean)
    .join(" ");

  return /\b(healthcare|dental|psychology|aesthetics_clinic|vet_petshop|clinica|saude|odonto|psico|fisio)\b/i.test(
    joined,
  );
}

/**
 * Resolve explicitamente os entitlements do Customer 360 a partir do registro da loja.
 */
export function resolveC360Entitlements(
  store: (StoreGovernanceSubject & Record<string, any>) | null | undefined,
): C360Entitlements {
  const plan = resolveStorePlanScope(store);
  const isExempt = isStorePlanExempt(store);
  const hasAllAccess = isExempt || plan.hasAllAccess || plan.scope === "all" || plan.scope === "pro";

  if (hasAllAccess) {
    return {
      planScope: plan.scope,
      planLabel: plan.label,
      hasAllAccess: true,
      isExempt,
      modules: {
        omnichannelWhatsapp: true,
        aiCopilotVoice: true,
        financialErp: true,
        commercialQuotes: true,
        tourismStudio: true,
        foodDelivery: true,
        signflow: true,
        omnipage: true,
        brandedApp: true,
      },
      verticals: {
        tourism: true,
        commerceOrders: true,
        appointments: true,
        clinicalRecords: true,
      },
    };
  }

  const flags = collectNormalizedFeatureFlags(store);
  const scope = plan.scope;

  const omnichannelWhatsapp =
    scope === "talk" ||
    isStoreModuleActive(store, "module_omnichannel_whatsapp") ||
    flags.has("module_omnichannel_whatsapp") ||
    flags.has("whatsapp_inbox");

  const aiCopilotVoice =
    isStoreModuleActive(store, "module_ai_copilot_voice") ||
    flags.has("copilot") ||
    flags.has("module_ai_copilot_voice");

  const financialErp =
    isStoreModuleActive(store, "module_financial_erp") ||
    flags.has("module_financial_erp") ||
    flags.has("financial_erp");

  const commercialQuotes =
    scope !== "talk" ||
    financialErp ||
    flags.has("quotes") ||
    flags.has("orcamentos") ||
    flags.has("commercial_quotes");

  const tourismStudio =
    scope === "tourism" ||
    isStoreModuleActive(store, "module_tourism_studio") ||
    flags.has("module_tourism_studio");

  const foodDelivery =
    scope === "gastronomy" ||
    scope === "retail" ||
    isStoreModuleActive(store, "module_food_delivery") ||
    flags.has("module_food_delivery");

  const signflow =
    scope === "signflow" ||
    scope === "legal" ||
    scope === "tourism" ||
    scope === "real_estate" ||
    flags.has("signflow") ||
    flags.has("contracts");

  const omnipage =
    scope === "omnipage" ||
    flags.has("omnipage") ||
    flags.has("builder") ||
    flags.has("pages");

  const brandedApp =
    scope !== "talk" ||
    flags.has("branded_app") ||
    flags.has("app_oficial");

  const tourism = tourismStudio;
  const commerceOrders = foodDelivery;
  const appointments =
    scope === "services" ||
    scope === "legal" ||
    scope === "real_estate" ||
    scope === "automotive" ||
    scope === "events" ||
    flags.has("agenda_services");
  const clinicalRecords =
    (scope === "services" && hasHealthClinicNiche(store)) ||
    flags.has("clinical_records") ||
    flags.has("prontuario");

  return {
    planScope: scope,
    planLabel: plan.label,
    hasAllAccess: false,
    isExempt: false,
    modules: {
      omnichannelWhatsapp,
      aiCopilotVoice,
      financialErp,
      commercialQuotes,
      tourismStudio,
      foodDelivery,
      signflow,
      omnipage,
      brandedApp,
    },
    verticals: {
      tourism,
      commerceOrders,
      appointments,
      clinicalRecords,
    },
  };
}

/**
 * Fallback seguro Zero-Trust quando `entitlements` ainda não veio no cache legado.
 * Libera apenas Core Global — nunca expõe verticais ou add-ons pagos por engano.
 */
export function getCoreOnlyC360Entitlements(): C360Entitlements {
  return {
    planScope: "talk",
    planLabel: "Waesy Talk (Atendimento & CRM)",
    hasAllAccess: false,
    isExempt: false,
    modules: {
      omnichannelWhatsapp: true,
      aiCopilotVoice: false,
      financialErp: false,
      commercialQuotes: false,
      tourismStudio: false,
      foodDelivery: false,
      signflow: false,
      omnipage: false,
      brandedApp: false,
    },
    verticals: {
      tourism: false,
      commerceOrders: false,
      appointments: false,
      clinicalRecords: false,
    },
  };
}
