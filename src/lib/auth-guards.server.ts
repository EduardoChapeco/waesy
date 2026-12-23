/**
 * Guardas de autorização — SERVIDOR APENAS.
 *
 * Consumidores devem importar de `@/lib/server-access`, que resolve este
 * módulo de forma preguiçosa e mantém o grafo do cliente limpo.
 */

import type { Role } from "@/types/domain";
import { assertStoreAccess, STAFF_ROLES, type ServerIdentity } from "./identity-core";

export type AuthorizedStaffIdentity = ServerIdentity & {
  id: string;
  role: Role;
  store_id: string;
};

export type AuthorizedPlatformAdminIdentity = ServerIdentity & {
  id: string;
  role: Role;
  store_id: string | null;
};

/**
 * Ensures the caller is authenticated and has one of the allowed roles.
 * Supports multi-store memberships automatically.
 */
export async function requireRole(allowedRoles: Role[]): Promise<AuthorizedStaffIdentity> {
  const { getServerIdentity } = await import("./identity.server");
  const identity = await getServerIdentity();

  if (!identity.id) {
    throw new Error("Unauthorized: User not authenticated.");
  }

  const isGlobalAdmin =
    identity.role === "platform_admin" ||
    identity.role === "master" ||
    identity.isPlatformAdmin === true ||
    identity.isMaster === true;

  if (isGlobalAdmin) {
    if (!identity.store_id) {
      if (identity.memberships && identity.memberships.length > 0 && identity.memberships[0]?.store_id) {
        identity.store_id = identity.memberships[0].store_id;
      }
    }
    return {
      ...identity,
      id: identity.id,
      role: identity.role as Role,
      store_id: (identity.store_id || "") as string,
      isPlatformAdmin: true,
    };
  }

  if ((allowedRoles as readonly string[]).includes(identity.role)) {
    if (!identity.store_id) {
      const eligibleMembership = (identity.memberships || []).find(
        (m) => m?.store_id && (allowedRoles as readonly string[]).includes(m.role || "owner"),
      );
      if (eligibleMembership?.store_id) {
        identity.store_id = eligibleMembership.store_id;
      } else {
        throw new Error("Forbidden: No active store context associated with this identity.");
      }
    }
    return {
      ...identity,
      id: identity.id,
      role: identity.role as Role,
      store_id: identity.store_id,
    };
  }

  // Recuperação de contexto para staff corporativo (DEC-514): se identity.role foi rebaixado para "customer"
  // por resíduo de cookie civil de vitrine, inspeciona os vínculos verificados em workspace_members.
  // Se identity.store_id já estiver definido, NUNCA faz fallback para outra loja (isolamento estrito multi-tenant).
  if (identity.memberships && identity.memberships.length > 0) {
    const targetMembership = identity.store_id
      ? identity.memberships.find((m) => m.store_id === identity.store_id)
      : identity.memberships.find((m) => (allowedRoles as readonly string[]).includes(m.role || "owner")) ||
        identity.memberships[0];

    if (targetMembership) {
      const effectiveRole = (targetMembership.role as Role) || "owner";
      if ((allowedRoles as readonly string[]).includes(effectiveRole)) {
        return {
          ...identity,
          id: identity.id,
          role: effectiveRole,
          store_id: targetMembership.store_id,
        };
      }
    }
  }

  throw new Error(`Forbidden: Insufficient privileges (${identity.role}). Required one of: ${allowedRoles.join(", ")}`);
}

/**
 * Exige acesso estrito de proprietário / administrador legal (owner / proprietario / admin / master).
 * Bloqueia gerentes, vendedores e operadores para ações societárias e financeiras críticas (dados bancários de repasse, chaves secretas).
 */
export async function requireOwner(): Promise<AuthorizedStaffIdentity> {
  return requireRole(["owner", "admin", "proprietario" as any, "platform_admin", "master"]);
}

/**
 * Exige acesso gerencial ou superior (owner, admin, manager, gerente, master).
 * Bloqueia operadores de caixa, estoque e atendentes para gestão tática da loja.
 */
export async function requireManager(): Promise<AuthorizedStaffIdentity> {
  return requireRole([
    "owner",
    "admin",
    "proprietario" as any,
    "manager",
    "gerente" as any,
    "platform_admin",
    "master",
  ]);
}

/**
 * Exige acesso financeiro ou superior (owner, admin, manager, finance, master).
 * Bloqueia operadores operacionais de vendas, atendimento e estoque.
 */
export async function requireFinance(): Promise<AuthorizedStaffIdentity> {
  return requireRole([
    "owner",
    "admin",
    "proprietario" as any,
    "manager",
    "gerente" as any,
    "finance",
    "platform_admin",
    "master",
  ]);
}

/**
 * Exige acesso administrativo ou gerencial estrito.
 * Proibido para funções operacionais isoladas (vendedor, suporte, estoque).
 */
export async function requireAdmin(): Promise<AuthorizedStaffIdentity> {
  return requireRole([
    "owner",
    "admin",
    "proprietario" as any,
    "manager",
    "gerente" as any,
    "finance",
    "platform_admin",
    "master",
  ]);
}

/**
 * Exige que o usuário seja membro ativo de staff da loja (qualquer cargo operacional autorizado).
 */
export async function requireStaff(): Promise<AuthorizedStaffIdentity> {
  return requireRole([
    "owner",
    "admin",
    "proprietario" as any,
    "manager",
    "gerente" as any,
    "finance",
    "seller",
    "cashier" as any,
    "waiter" as any,
    "driver" as any,
    "content",
    "support",
    "stock",
    "platform_admin",
    "master",
  ]);
}

/**
 * Exige acesso global de plataforma (master/platform_admin).
 * Inclui verificação fallback na tabela `profiles` e promoção idempotente de e-mail bootstrap allowlisted.
 */
export async function requirePlatformAdmin(): Promise<AuthorizedPlatformAdminIdentity> {
  const { getServerIdentity, isBootstrapPlatformAdminEmail } = await import("./identity.server");
  const identity = await getServerIdentity();

  if (!identity.id) {
    throw new Error("Não autenticado. Por favor, faça login.");
  }

  const isGlobalAdmin =
    identity.role === "platform_admin" ||
    identity.role === "master" ||
    Boolean((identity as any).isPlatformAdmin);

  if (isGlobalAdmin) {
    return {
      ...identity,
      id: identity.id,
      role: (identity.role === "master" ? "master" : "platform_admin") as Role,
      store_id: identity.store_id || null,
    };
  }

  const { getServerClient } = await import("@/lib/supabase");
  const db = getServerClient();
  const { data: profile } = await db
    .from("profiles")
    .select("role")
    .eq("id", identity.id)
    .maybeSingle();

  if (profile?.role === "platform_admin" || profile?.role === "master") {
    return {
      ...identity,
      id: identity.id,
      role: "platform_admin" as Role,
      store_id: identity.store_id || null,
    };
  }

  const { data: userData, error: userFetchError } = await db.auth.admin.getUserById(identity.id);
  if (userFetchError) {
    console.warn("[auth-guards] Falha ao consultar e-mail do usuário na auth admin:", userFetchError.message);
  }
  const email = userData?.user?.email?.toLowerCase();
  const isEmailConfirmed = Boolean(userData?.user?.email_confirmed_at);

  if (email && isEmailConfirmed && isBootstrapPlatformAdminEmail(email)) {
    const { error: promotionError } = await db
      .from("profiles")
      .update({ role: "platform_admin" })
      .eq("id", identity.id);
    if (promotionError) {
      console.error("[auth-guards] Falha ao persistir promoção para platform_admin:", promotionError);
      throw new Error("Não foi possível confirmar a autorização administrativa.");
    }
    return {
      ...identity,
      id: identity.id,
      role: "platform_admin" as Role,
      store_id: identity.store_id || null,
    };
  }

  throw new Error(`Acesso negado. Apenas administradores globais master podem realizar esta ação (${identity.role}).`);
}

/**
 * Exige que a loja ativa do usuário possua plano ou entitlement válido para a vertical solicitada.
 * Admin Master e lojas com plano Waesy Pro (All-in-One) / Enterprise passam automaticamente.
 */
export async function requireStoreVerticalAccess(
  targetVertical: string,
  requestedStoreId?: string | null,
) {
  const { getServerIdentity } = await import("./identity.server");
  const { checkStoreVerticalAccess } = await import("./architecture/vertical-entitlement");
  const identity = await getServerIdentity();

  if (!identity.id) {
    throw new Error("Não autenticado. Por favor, faça login.");
  }

  const { isPlatformAdminIdentity } = await import("./identity-core");
  const isPlatformAdmin = isPlatformAdminIdentity(identity);

  if (isPlatformAdmin) {
    return {
      identity,
      store: null,
      access: checkStoreVerticalAccess(null, { targetSubsystemId: targetVertical, isPlatformAdmin: true }),
    };
  }

  const targetStoreId = requestedStoreId || identity.store_id;
  if (!targetStoreId) {
    throw new Error("Nenhuma empresa ativa encontrada para acessar este módulo.");
  }

  assertStoreAccess(identity, STAFF_ROLES, targetStoreId);

  const { getServerClient } = await import("@/lib/supabase");
  const db = getServerClient();
  const { data: store, error } = await db
    .from("stores")
    .select("id, name, slug, is_platform_root, is_active, approval_status, brand_origin, subscription_tier, plan_tier, subscription_status, trial_ends_at, billing_cycle, vertical_sku, enabled_modules, settings")
    .eq("id", targetStoreId)
    .maybeSingle();

  if (error || !store) {
    throw new Error("Empresa ativa não encontrada ou inacessível.");
  }

  const { evaluateStoreSubscriptionAccess } = await import("./billing/subscription-lifecycle");
  const subAccess = evaluateStoreSubscriptionAccess(store as any);
  if (subAccess.isBlocked) {
    throw new Error(
      subAccess.reason ||
        `A assinatura da empresa está bloqueada (${subAccess.label}). Regularize em Meu Plano para continuar.`,
    );
  }

  const access = checkStoreVerticalAccess(store, {
    targetSubsystemId: targetVertical,
    isPlatformAdmin: false,
  });

  if (!access.allowed) {
    throw new Error(access.reason || "Plano não ativo nesta vertical. Faça upgrade para o Waesy Pro.");
  }

  return { identity, store, access };
}

const MODULE_TO_VERTICAL_MAP: Record<string, string> = {
  module_omnichannel_whatsapp: "talk",
  module_ai_copilot_voice: "copilot",
  module_tourism_studio: "tourism",
  module_food_delivery: "gastronomy",
};

const MODULE_HUMAN_LABELS: Record<string, string> = {
  module_omnichannel_whatsapp: "Atendimento & WhatsApp",
  module_ai_copilot_voice: "IA Copilot & Automação",
  module_tourism_studio: "Turismo & Studio",
  module_food_delivery: "Food & Delivery",
  module_financial_erp: "Financeiro & ERP",
  module_ads_booster: "Ads Booster",
};

/**
 * Exige que a loja possua o módulo comercial ativo (e não desativado explicitamente em `settings.disabled_modules`)
 * e assinatura regular. Admin Master ignora paywall de plano, mas respeita desativação explícita do módulo na loja.
 */
export async function requireStoreModuleAccess(
  moduleId: string,
  requestedStoreId?: string | null,
  opts?: { db?: any; identity?: any; allowInactiveSubscription?: boolean },
) {
  const { getServerIdentity } = await import("./identity.server");
  const { isPlatformAdminIdentity } = await import("./identity-core");
  const { isStoreModuleActive } = await import("./architecture/module-plan-governance");
  const { checkStoreVerticalAccess } = await import("./architecture/vertical-entitlement");

  const identity = opts?.identity ?? (await getServerIdentity());
  if (!identity?.id) {
    throw new Error("Não autenticado. Por favor, faça login.");
  }

  const targetStoreId = requestedStoreId || identity.store_id || identity.memberships?.[0]?.store_id;
  if (!targetStoreId) {
    throw new Error("Nenhuma empresa ativa encontrada para validar este módulo.");
  }

  const isPlatformAdmin = isPlatformAdminIdentity(identity);
  if (!isPlatformAdmin) {
    assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
  }

  const db = opts?.db ?? (await import("@/lib/supabase")).getServerClient();
  const { data: store, error } = await db
    .from("stores")
    .select(
      "id, name, slug, is_platform_root, is_active, approval_status, brand_origin, subscription_tier, plan_tier, subscription_status, trial_ends_at, billing_cycle, vertical_sku, enabled_modules, settings",
    )
    .eq("id", targetStoreId)
    .maybeSingle();

  if (error || !store) {
    throw new Error("Empresa ativa não encontrada ou inacessível.");
  }

  const settings = store.settings && typeof store.settings === "object" ? (store.settings as Record<string, any>) : {};
  const disabledModules = [
    ...(Array.isArray(settings.disabled_modules) ? settings.disabled_modules : []),
    ...(Array.isArray((store as any).disabled_modules) ? (store as any).disabled_modules : []),
  ].map((m: unknown) => String(m || "").trim().toLowerCase());

  const normalizedMod = String(moduleId || "").trim().toLowerCase();
  const mappedVertical = MODULE_TO_VERTICAL_MAP[normalizedMod] || null;
  const label = MODULE_HUMAN_LABELS[normalizedMod] || moduleId;

  // Mesmo para Admin Master, se a loja desligou explicitamente este módulo nas configurações, bloqueia.
  if (
    disabledModules.includes(normalizedMod) ||
    (mappedVertical && disabledModules.includes(mappedVertical)) ||
    (normalizedMod === "module_omnichannel_whatsapp" &&
      (disabledModules.includes("whatsapp") || disabledModules.includes("atendimento"))) ||
    (normalizedMod === "module_ai_copilot_voice" &&
      (disabledModules.includes("copilot") || disabledModules.includes("ia")))
  ) {
    throw new Error(
      `O módulo "${label}" está desativado para esta empresa. Ative-o em Configurações > Módulos & Planos para usar esta função.`,
    );
  }

  if (isPlatformAdmin) {
    return { identity, store, moduleActive: true };
  }

  const { evaluateStoreSubscriptionAccess } = await import("./billing/subscription-lifecycle");
  const subAccess = evaluateStoreSubscriptionAccess(store as any);
  if (!opts?.allowInactiveSubscription && subAccess.isBlocked) {
    throw new Error(
      subAccess.reason ||
        `A assinatura da empresa está ${subAccess.label.toLowerCase()}. Regularize em Meu Plano para utilizar "${label}".`,
    );
  }

  const moduleActive = isStoreModuleActive(store as any, moduleId as any);
  const verticalAllowed = mappedVertical
    ? checkStoreVerticalAccess(store, { targetSubsystemId: mappedVertical, isPlatformAdmin: false }).allowed
    : true;

  if (!moduleActive || !verticalAllowed) {
    throw new Error(
      `O módulo "${label}" não está ativo no plano atual desta empresa. Ative o módulo em Configurações > Planos para continuar.`,
    );
  }

  return { identity, store, moduleActive: true };
}


