/**
 * @fileoverview GOVERNANÇA ESTRITA DE ISOLAMENTO DE PLANOS POR VERTICAL (Zero-Trust)
 *
 * Regra de Ouro:
 * - Admin Master / Loja Raiz -> acesso irrestrito.
 * - Plano Waesy Pro All-in-One (`waesy_bundle_pro` ou `enterprise`, ou `pro` sem trava de vertical única)
 *   -> acesso a TODAS as verticais e portais.
 * - Plano Vertical Específico (ex: apenas Turismo, apenas Talk, apenas Copilot, apenas Wider, etc.)
 *   -> acesso restrito à sua própria vertical e módulos core universais (`/workspace`, `/workspace/tarefas`, `/workspace/configuracoes`, `/workspace/assinatura`).
 *   -> bloqueado ao tentar acessar outro portal (subdomínio) ou rota de outra vertical.
 */

import { resolveSubsystemFromHost } from "@/lib/vertical-subsystems";
import { isStorePlanExempt } from "@/lib/architecture/module-plan-governance";
import { isPlatformAdminSession } from "@/lib/identity-core";
import { tryResolveUnifiedNicheId } from "@/lib/niches/niche-ssot";

const ENTERPRISE_TIERS = new Set([
  "enterprise",
  "enterprise_pro",
  "waesy_max",
  "master",
  "unlimited",
]);

const PROFESSIONAL_TIERS = new Set([
  "pro",
  "professional",
  "vertical_standalone",
]);

const COPILOT_INCLUSIVE_SKUS = new Set([
  "waesy_bundle_pro",
  "waesy_tourism_pro",
  "waesy_health_clinic",
]);

function unwrapStoreSubject(store: Record<string, any> | null | undefined): Record<string, any> | null {
  if (!store || typeof store !== "object") return null;
  const nested = (store as any).store;
  if (nested && typeof nested === "object") {
    return {
      ...store,
      ...nested,
      settings: {
        ...(store.settings && typeof store.settings === "object" ? store.settings : {}),
        ...(nested.settings && typeof nested.settings === "object" ? nested.settings : {}),
      },
    };
  }
  return store;
}

function isMasterLicenseStore(raw: Record<string, any> | null | undefined): boolean {
  if (!raw) return false;
  if (raw.is_platform_root === true) return true;
  if (raw.master_license === true) return true;
  if (String(raw.license_type || "").trim().toLowerCase() === "master") {
    return true;
  }
  return isStorePlanExempt(raw);
}

function resolveEffectiveStoreTier(raw: Record<string, any> | null | undefined): string {
  if (!raw) return "";
  const settings = raw.settings && typeof raw.settings === "object" ? raw.settings : {};
  const candidates = [
    raw.subscription_tier,
    raw.plan_tier,
    settings.subscription_tier,
    settings.plan_tier,
    settings.subscriptionTier,
  ]
    .map((v) => String(v || "").trim().toLowerCase())
    .filter(Boolean);

  if (candidates.length === 0) return "";
  for (const c of candidates) {
    if (ENTERPRISE_TIERS.has(c)) return c;
  }
  for (const c of candidates) {
    if (PROFESSIONAL_TIERS.has(c)) return c;
  }
  for (const c of candidates) {
    if (c === "starter") return c;
  }
  return candidates[0];
}

function hasExplicitCopilotModuleAddon(raw: Record<string, any> | null | undefined): boolean {
  if (!raw) return false;
  const settings = raw.settings && typeof raw.settings === "object" ? raw.settings : {};
  const enabledList = [
    ...(Array.isArray(raw.enabled_modules) ? raw.enabled_modules : []),
    ...(Array.isArray(settings.enabled_modules) ? settings.enabled_modules : []),
    ...(Array.isArray(settings.active_modules) ? settings.active_modules : []),
  ].map((m) => String(m || "").trim().toLowerCase());

  return enabledList.includes("copilot") || enabledList.includes("module_ai_copilot_voice");
}

export type VerticalAccessScope =
  | "all"
  | "pro"
  | "admin"
  | "commerce"
  | "tourism"
  | "talk"
  | "copilot"
  | "gastronomy"
  | "events"
  | "legal"
  | "jobs"
  | "real_estate"
  | "retail"
  | "services"
  | "automotive"
  | "news"
  | "omnipage"
  | "signflow";

export interface VerticalAccessCheckResult {
  allowed: boolean;
  requiresProUpgrade: boolean;
  storeScope: VerticalAccessScope;
  targetVertical: VerticalAccessScope;
  storePlanLabel: string;
  targetLabel: string;
  reason?: string;
}

const VERTICAL_LABELS: Record<VerticalAccessScope, string> = {
  all: "Waesy Pro (All-in-One)",
  pro: "Waesy Pro (All-in-One)",
  admin: "Admin Master",
  commerce: "Catálogo, PDV & Pedidos",
  tourism: "Waesy Turis (Turismo)",
  talk: "Waesy Talk (Atendimento & CRM)",
  copilot: "Waesy Copilot (IA Autônoma)",
  gastronomy: "Waesy Wider (Gastronomia)",
  events: "Waesy Eventio (Eventos)",
  legal: "Waesy Juris (Jurídico)",
  jobs: "Waesy TalentLink (Empregos)",
  real_estate: "Waesy Imóveis",
  retail: "Waesy Varejo & Loja",
  services: "Waesy WowBook (Serviços)",
  automotive: "Waesy Oficinas & Auto",
  news: "Waesy Notícias",
  omnipage: "Waesy OmniPage",
  signflow: "Waesy SignFlow (Contratos)",
};

const BRAND_OR_SUBSYSTEM_TO_SCOPE: Record<string, VerticalAccessScope> = {
  pro: "all",
  waesy: "all",
  waesy_studio: "all",
  waesy_bundle_pro: "all",
  turis: "tourism",
  tourism: "tourism",
  waesy_tourism_pro: "tourism",
  talk: "talk",
  atendimento: "talk",
  chat: "talk",
  waesy_talk: "talk",
  copilot: "copilot",
  waesy_copilot: "copilot",
  ia: "copilot",
  wider: "gastronomy",
  tableway: "gastronomy",
  gastronomy: "gastronomy",
  gastronomia: "gastronomy",
  waesy_gastro_delivery: "gastronomy",
  eventio: "events",
  passhub: "events",
  events: "events",
  eventos: "events",
  juris: "legal",
  lexcloud: "legal",
  legal: "legal",
  juridico: "legal",
  waesy_legal_office: "legal",
  talentlink: "jobs",
  jobs: "jobs",
  empregos: "jobs",
  imoveis: "real_estate",
  imobiliaria: "real_estate",
  real_estate: "real_estate",
  waesy_real_estate: "real_estate",
  wowbook: "services",
  services: "services",
  servicos: "services",
  beauty_salon: "services",
  beauty: "services",
  beleza: "services",
  salao: "services",
  salao_de_beleza: "services",
  salao_cabelo: "services",
  studio_beleza: "services",
  beauty_studio: "services",
  hair_salon: "services",
  cabeleireiro: "services",
  manicure: "services",
  unhas: "services",
  esmalteria: "services",
  maquiagem: "services",
  sobrancelha: "services",
  cilios: "services",
  barbearia: "services",
  barber: "services",
  barbershop: "services",
  estetica: "services",
  clinica_estetica: "services",
  aesthetics_clinic: "services",
  healthcare: "services",
  clinica: "services",
  dental: "services",
  psychology: "services",
  pet: "services",
  vet_petshop: "services",
  education: "services",
  organizations: "services",
  creator: "services",
  creators: "services",
  waesy_salon_beauty: "services",
  waesy_barbershop: "services",
  waesy_health_clinic: "services",
  law_firm: "legal",
  accounting: "legal",
  oficinas: "automotive",
  autocenter: "automotive",
  automotive: "automotive",
  vehicles: "automotive",
  tech_repair: "automotive",
  waesy_automotive_workshop: "automotive",
  store: "retail",
  retail: "retail",
  varejo: "retail",
  mercado: "retail",
  supermarket: "retail",
  market_perishables: "retail",
  wholesale: "retail",
  pharmacy: "retail",
  waesy_retail_commerce: "retail",
  rental: "real_estate",
  noticias: "news",
  waesy_news: "news",
  news: "news",
  omnipage: "omnipage",
  signflow: "signflow",
};

/** Resolve o escopo vertical efetivo do plano da empresa. */
export function resolveStorePlanScope(store: Record<string, any> | null | undefined): {
  scope: VerticalAccessScope;
  hasAllAccess: boolean;
  label: string;
} {
  const raw = unwrapStoreSubject(store);
  if (!raw) {
    return { scope: "retail", hasAllAccess: false, label: "Sem Plano Ativo" };
  }
  const settings = raw.settings && typeof raw.settings === "object" ? raw.settings : {};

  if (isMasterLicenseStore(raw)) {
    return { scope: "all", hasAllAccess: true, label: "Licença Master Ativa" };
  }

  const tier = resolveEffectiveStoreTier(raw);
  const sku = String(raw.vertical_sku || settings.vertical_sku || "")
    .trim()
    .toLowerCase();
  const brand = String(raw.brand_origin || settings.brand_origin || "")
    .trim()
    .toLowerCase();
  const firstEnabledNiche = Array.isArray(raw.enabled_niches)
    ? raw.enabled_niches.find((n: any) => String(n || "").trim())
    : Array.isArray(settings.enabled_niches)
      ? settings.enabled_niches.find((n: any) => String(n || "").trim())
      : "";
  const niche = String(
    raw.niche ||
      raw.primary_niche ||
      raw.primary_niche_id ||
      raw.segment ||
      raw.type ||
      raw.category ||
      settings.primary_niche_id ||
      settings.niche_id ||
      settings.niche ||
      settings.segment ||
      settings.type ||
      firstEnabledNiche ||
      "",
  )
    .trim()
    .toLowerCase();
  const unifiedNiche = tryResolveUnifiedNicheId(raw) || "";

  // Somente plano Enterprise, SKU All-in-One (waesy_bundle_pro) ou Pro sem trava de vertical/nicho único libera tudo
  // Zero-Trust: plano gratuito nunca ganha hasAllAccess mesmo com waesy_bundle_pro residual
  const isFreeTier = tier === "free" || tier === "free_mvp";
  const isDedicatedVerticalScope = Boolean(
    (brand && brand !== "waesy" && brand !== "waesy_studio" && brand !== "pro") ||
    (sku && sku !== "waesy_bundle_pro" && sku !== "waesy_enterprise" && sku !== "waesy_max") ||
    (niche && niche !== "pro" && niche !== "generic" && niche !== "all") ||
    (unifiedNiche && unifiedNiche !== "generic"),
  );

  if (
    !isFreeTier &&
    (ENTERPRISE_TIERS.has(tier) ||
      sku === "waesy_bundle_pro" ||
      (PROFESSIONAL_TIERS.has(tier) && !isDedicatedVerticalScope))
  ) {
    return { scope: "all", hasAllAccess: true, label: VERTICAL_LABELS.pro };
  }

  // Caso contrário, resolve estritamente pela marca/SKU/nicho contratado (incluindo SSOT de nichos)
  const resolved =
    BRAND_OR_SUBSYSTEM_TO_SCOPE[sku] ||
    BRAND_OR_SUBSYSTEM_TO_SCOPE[brand] ||
    BRAND_OR_SUBSYSTEM_TO_SCOPE[niche] ||
    (unifiedNiche ? BRAND_OR_SUBSYSTEM_TO_SCOPE[unifiedNiche] : undefined) ||
    "retail";

  return {
    scope: resolved,
    hasAllAccess: resolved === "all" && !isFreeTier,
    label: isFreeTier ? "Plano Gratuito" : VERTICAL_LABELS[resolved] || "Plano Vertical",
  };
}

/** Mapeia uma rota de workspace/copilot para a vertical exigida (ou null se for rota core universal). */
export function resolveTargetVerticalFromPath(pathname: string): VerticalAccessScope | null {
  const p = String(pathname || "").toLowerCase();
  if (!p) return null;

  // Rotas core universais disponíveis em qualquer plano de empresa
  if (
    p === "/workspace" ||
    p === "/workspace/" ||
    p.startsWith("/workspace/tarefas") ||
    p.startsWith("/workspace/configuracoes") ||
    p.startsWith("/workspace/assinatura") ||
    p.startsWith("/workspace/faturamento") ||
    p.startsWith("/workspace/notificacoes") ||
    p.startsWith("/workspace/onboarding") ||
    p.startsWith("/workspace/suporte")
  ) {
    return null;
  }

  if (
    p.startsWith("/workspace/master") ||
    p.startsWith("/workspace/moderacao") ||
    p.startsWith("/workspace/design-system")
  ) {
    return "admin";
  }
  if (p.startsWith("/workspace/turismo")) return "tourism";
  if (p.startsWith("/workspace/atendimento") || p.startsWith("/workspace/whatsapp") || p === "/workspace/crm") {
    return "talk";
  }
  if (
    p === "/copilot" ||
    p.startsWith("/copilot/") ||
    p.startsWith("/workspace/copilot") ||
    p.startsWith("/workspace/squads") ||
    p.startsWith("/workspace/skills") ||
    p.startsWith("/workspace/inteligencia") ||
    p.startsWith("/workspace/viabilidade") ||
    p.startsWith("/workspace/simulacao") ||
    p.startsWith("/workspace/simlab") ||
    p.startsWith("/workspace/mining") ||
    p.startsWith("/workspace/tokens")
  ) {
    return "copilot";
  }
  if (
    p.startsWith("/workspace/gastronomia") ||
    p.startsWith("/workspace/cozinha") ||
    p.startsWith("/workspace/mesas") ||
    p.startsWith("/workspace/pdv/cozinha") ||
    p.startsWith("/workspace/pdv/comandas") ||
    p.startsWith("/workspace/pedidos/tempo-preparo") ||
    p.startsWith("/workspace/conteudo/receitas") ||
    p.startsWith("/workspace/relatorios/gastronomia")
  ) {
    return "gastronomy";
  }
  if (p.startsWith("/workspace/reservas")) return "gastronomy";
  if (p.startsWith("/workspace/noticias") || p.startsWith("/workspace/imprensa")) return "news";
  if (p.startsWith("/workspace/eventos")) return "events";
  if (p.startsWith("/workspace/advocacia") || p.startsWith("/workspace/contador")) return "legal";
  if (p.startsWith("/workspace/empregos")) return "jobs";
  if (p.startsWith("/workspace/imoveis")) return "real_estate";
  if (p.startsWith("/workspace/oficina") || p.startsWith("/workspace/veiculos") || p.startsWith("/workspace/ordens-servico")) {
    return "automotive";
  }
  if (p.startsWith("/workspace/agenda") || p.startsWith("/workspace/pacotes")) return "services";
  if (
    p.startsWith("/workspace/pedidos/frota") ||
    p.startsWith("/workspace/pedidos/entregadores") ||
    p.startsWith("/workspace/pedidos/expedicao") ||
    p.startsWith("/workspace/pedidos/trocas") ||
    p.startsWith("/workspace/logistica") ||
    p.startsWith("/workspace/estoque") ||
    p.startsWith("/workspace/b2b") ||
    p.startsWith("/workspace/integracoes/marketplaces")
  ) {
    return "retail";
  }
  if (p.startsWith("/workspace/builder")) {
    return "omnipage";
  }
  if (p.startsWith("/workspace/catalogo") || p.startsWith("/workspace/pdv") || p.startsWith("/workspace/pedidos")) {
    return "commerce";
  }

  return null;
}

/**
 * Avalia se a loja tem direito de operar no alvo informado (host/subdomínio ou rota).
 * Admin Master tem acesso total.
 */
export function checkStoreVerticalAccess(
  store: Record<string, any> | null | undefined,
  opts: {
    host?: string | null;
    pathname?: string | null;
    targetSubsystemId?: string | null;
    isPlatformAdmin?: boolean;
  },
): VerticalAccessCheckResult {
  if (opts.isPlatformAdmin) {
    return {
      allowed: true,
      requiresProUpgrade: false,
      storeScope: "all",
      targetVertical: "all",
      storePlanLabel: "Admin Master",
      targetLabel: "Acesso Master",
    };
  }

  const plan = resolveStorePlanScope(store);
  const raw = unwrapStoreSubject(store);

  const explicitSubVertical = opts.targetSubsystemId
    ? BRAND_OR_SUBSYSTEM_TO_SCOPE[opts.targetSubsystemId.toLowerCase()] || null
    : null;
  const pathVertical = opts.pathname ? resolveTargetVerticalFromPath(opts.pathname) : null;
  let hostVertical: VerticalAccessScope | null = null;
  if (opts.host) {
    const sub = resolveSubsystemFromHost(opts.host);
    if (sub && sub.id !== "waesy" && (sub.category === "vertical_workspace" || sub.category === "saas_brand")) {
      hostVertical = BRAND_OR_SUBSYSTEM_TO_SCOPE[sub.id.toLowerCase()] || null;
    }
  }

  const targetVertical: VerticalAccessScope | null =
    explicitSubVertical || pathVertical || (hostVertical && hostVertical !== "all" ? hostVertical : null) || hostVertical;

  if (!targetVertical || targetVertical === "all") {
    return {
      allowed: true,
      requiresProUpgrade: false,
      storeScope: plan.scope,
      targetVertical: targetVertical || "all",
      storePlanLabel: plan.label,
      targetLabel: VERTICAL_LABELS[targetVertical || "all"],
    };
  }

  if (!raw) {
    return {
      allowed: false,
      requiresProUpgrade: true,
      storeScope: plan.scope,
      targetVertical,
      storePlanLabel: plan.label,
      targetLabel: VERTICAL_LABELS[targetVertical] || targetVertical,
      reason:
        "Nenhuma empresa ativa encontrada com plano habilitado para " +
        (VERTICAL_LABELS[targetVertical] || targetVertical) +
        ".",
    };
  }

  const evaluateSingleVertical = (vertical: VerticalAccessScope): VerticalAccessCheckResult => {
    // Bloqueio explícito de rotas Admin Master fora do painel soberano
    if (vertical === "admin") {
      return {
        allowed: false,
        requiresProUpgrade: false,
        storeScope: plan.scope,
        targetVertical: vertical,
        storePlanLabel: plan.label,
        targetLabel: VERTICAL_LABELS.admin,
        reason: "Área restrita ao Admin Master.",
      };
    }

    // Bloqueio imediato de assinatura cancelada / suspensa ou loja inativa (exceto master)
    const subStatus = String(raw?.subscription_status || "").trim().toLowerCase();
    if (
      !isMasterLicenseStore(raw) &&
      (raw?.is_active === false || subStatus === "cancelled" || subStatus === "canceled" || subStatus === "suspended")
    ) {
      return {
        allowed: false,
        requiresProUpgrade: true,
        storeScope: plan.scope,
        targetVertical: vertical,
        storePlanLabel: plan.label,
        targetLabel: VERTICAL_LABELS[vertical] || vertical,
        reason: "Assinatura inativa ou cancelada. Reative seu plano para continuar operando este módulo.",
      };
    }

    // Waesy Pro (All-in-One) acessa qualquer vertical
    if (plan.hasAllAccess) {
      return {
        allowed: true,
        requiresProUpgrade: false,
        storeScope: plan.scope,
        targetVertical: vertical,
        storePlanLabel: plan.label,
        targetLabel: VERTICAL_LABELS[vertical],
      };
    }

    // Copilot / Inteligência (Squads, Skills, Radar) sempre liberado em planos Pro/Professional/Enterprise ou Licença Master
    if (vertical === "copilot") {
      const rawSettings = (raw?.settings && typeof raw.settings === "object" ? raw.settings : {}) as Record<string, any>;
      const effectiveTier = resolveEffectiveStoreTier(raw);
      const sku = String(raw?.vertical_sku || rawSettings.vertical_sku || "").trim().toLowerCase();
      const isFreeTier = effectiveTier === "free" || effectiveTier === "free_mvp";

      const hasStandaloneSkuWithoutCopilot =
        Boolean(sku) &&
        sku !== "waesy_bundle_pro" &&
        sku !== "waesy_enterprise" &&
        sku !== "waesy_max" &&
        !COPILOT_INCLUSIVE_SKUS.has(sku);

      if (
        isMasterLicenseStore(raw) ||
        ENTERPRISE_TIERS.has(effectiveTier) ||
        (PROFESSIONAL_TIERS.has(effectiveTier) && !hasStandaloneSkuWithoutCopilot) ||
        (!isFreeTier && COPILOT_INCLUSIVE_SKUS.has(sku)) ||
        hasExplicitCopilotModuleAddon(raw)
      ) {
        return {
          allowed: true,
          requiresProUpgrade: false,
          storeScope: plan.scope,
          targetVertical: vertical,
          storePlanLabel: plan.label,
          targetLabel: VERTICAL_LABELS[vertical],
        };
      }

      if (isFreeTier || !raw) {
        return {
          allowed: false,
          requiresProUpgrade: true,
          storeScope: plan.scope,
          targetVertical: vertical,
          storePlanLabel: plan.label,
          targetLabel: VERTICAL_LABELS[vertical],
          reason:
            "O Waesy Copilot e os módulos de Inteligência (Squads, Skills e Radar) estão disponíveis nos planos Professional, Enterprise ou Licença Master. Faça upgrade para liberar o acesso.",
        };
      }
    }

    // Atendimento / WhatsApp / CRM (Talk): liberado para qualquer vertical com módulo Omnichannel ativo ou tier >= starter
    if (vertical === "talk") {
      const rawSettings = (raw?.settings && typeof raw.settings === "object" ? raw.settings : {}) as Record<string, any>;
      const activeList = [
        ...(Array.isArray(raw?.enabled_modules) ? raw.enabled_modules : []),
        ...(Array.isArray(rawSettings.enabled_modules) ? rawSettings.enabled_modules : []),
        ...(Array.isArray(rawSettings.active_modules) ? rawSettings.active_modules : []),
      ].map((m) => String(m || "").trim().toLowerCase());
      const effectiveTier = resolveEffectiveStoreTier(raw);
      const hasTalkAccess =
        plan.scope === "talk" ||
        isMasterLicenseStore(raw) ||
        ENTERPRISE_TIERS.has(effectiveTier) ||
        PROFESSIONAL_TIERS.has(effectiveTier) ||
        effectiveTier === "starter" ||
        activeList.includes("module_omnichannel_whatsapp") ||
        activeList.includes("crm") ||
        activeList.includes("whatsapp_inbox");

      if (hasTalkAccess) {
        return {
          allowed: true,
          requiresProUpgrade: false,
          storeScope: plan.scope,
          targetVertical: vertical,
          storePlanLabel: plan.label,
          targetLabel: VERTICAL_LABELS[vertical],
        };
      }
    }

    // Catálogo, PDV e Pedidos compartilhados entre verticais operacionais
    if (vertical === "commerce" || vertical === "omnipage") {
      const CATALOG_CAPABLE_SCOPES = new Set<VerticalAccessScope>([
        "all",
        "pro",
        "commerce",
        "retail",
        "gastronomy",
        "services",
        "tourism",
        "real_estate",
        "automotive",
        "events",
        "legal",
        "jobs",
        "omnipage",
      ]);
      if (CATALOG_CAPABLE_SCOPES.has(plan.scope)) {
        return {
          allowed: true,
          requiresProUpgrade: false,
          storeScope: plan.scope,
          targetVertical: vertical,
          storePlanLabel: plan.label,
          targetLabel: VERTICAL_LABELS[vertical],
        };
      }
    }

    // Compatibilidade intra-domínio estrita:
    // - Gastronomia opera catálogo/estoque/entregas locais ("retail") além do KDS.
    // - Serviços (barbearia, salão, clínicas) NÃO herda "retail" (bloqueia frota/entregadores/expedição/logística).
    // - Jurídico, Imobiliária, Automotivo e Eventos podem acessar Agenda/Pacotes ("services") para visitas/audiências/revisões.
    const COMPATIBLE_VERTICALS: Partial<Record<VerticalAccessScope, VerticalAccessScope[]>> = {
      gastronomy: ["gastronomy", "retail"],
      legal: ["legal", "services"],
      real_estate: ["real_estate", "services"],
      automotive: ["automotive", "services"],
      events: ["events", "services"],
      services: ["services"],
    };
    const isSharedReservations =
      opts.pathname?.toLowerCase().startsWith("/workspace/reservas") &&
      ["gastronomy", "services", "tourism", "events"].includes(plan.scope);
    const allowedTargets = COMPATIBLE_VERTICALS[plan.scope] || [plan.scope];
    const allowed = Boolean(isSharedReservations || allowedTargets.includes(vertical));
    const targetLabel = VERTICAL_LABELS[vertical] || vertical;

    return {
      allowed,
      requiresProUpgrade: !allowed,
      storeScope: plan.scope,
      targetVertical: vertical,
      storePlanLabel: plan.label,
      targetLabel,
      reason: allowed
        ? undefined
        : `Sua empresa possui plano ativo apenas para ${plan.label}. Para operar no ${targetLabel}, ative esta vertical ou faça upgrade para o Waesy Pro.`,
    };
  };

  if (hostVertical && hostVertical !== "all" && pathVertical && hostVertical !== pathVertical) {
    const hostCheck = evaluateSingleVertical(hostVertical);
    if (!hostCheck.allowed) {
      return hostCheck;
    }
    const pathCheck = evaluateSingleVertical(pathVertical);
    if (!pathCheck.allowed) {
      return pathCheck;
    }
  }

  return evaluateSingleVertical(targetVertical);
}

/**
 * Avalia acesso vertical a partir de uma sessão autenticada (`getUserSession()`),
 * preservando invariavelmente o bypass de Admin Master mesmo no contexto de uma loja (`store_id`).
 */
export function checkSessionVerticalAccess(
  session: Record<string, any> | null | undefined,
  opts: {
    host?: string | null;
    pathname?: string | null;
    targetSubsystemId?: string | null;
  },
): VerticalAccessCheckResult {
  const isPlatformAdmin = isPlatformAdminSession(session);
  if (isPlatformAdmin) {
    return checkStoreVerticalAccess(null, { ...opts, isPlatformAdmin: true });
  }

  const memberships = Array.isArray(session?.memberships) ? session.memberships : [];
  const activeStoreId = session?.store_id || memberships[0]?.store_id || null;
  const activeMembership =
    (activeStoreId ? memberships.find((m: any) => m?.store_id === activeStoreId) : null) ||
    memberships[0] ||
    null;
  const activeStoreObj = session?.store || activeMembership || null;

  return checkStoreVerticalAccess(activeStoreObj, {
    ...opts,
    isPlatformAdmin: false,
  });
}
