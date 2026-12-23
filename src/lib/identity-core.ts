/**
 * Identity core Commerce
 *
 * Tipos e validações puras de identidade. Este módulo NÃO importa nada de
 * servidor, portanto pode ser importado com segurança de qualquer lugar
 * (inclusive de módulos alcançáveis pelo grafo do cliente).
 */

export interface ServerIdentity {
  /** auth.users.id — null se não autenticado */
  id: string | null;
  /** role do perfil no contexto ativo — 'customer' como fallback */
  role: string;
  /** store_id do contexto ativo (loja sendo acessada) — null se puramente pessoal */
  store_id: string | null;
  /** Lista de lojas/workspaces que o usuário faz parte e seus respectivos papéis */
  memberships: {
    store_id: string;
    role: string;
    name?: string;
    slug?: string;
    logo_url?: string;
    is_active?: boolean;
    is_platform_root?: boolean;
    approval_status?: string | null;
    plan_tier?: string | null;
    subscription_tier?: string | null;
    subscription_status?: string | null;
    trial_ends_at?: string | null;
    billing_cycle?: string | null;
    vertical_sku?: string | null;
    brand_origin?: string | null;
    enabled_modules?: string[] | null;
    allowed_location_ids?: string[] | null;
    settings?: Record<string, any> | null;
    store?: Record<string, any> | null;
  }[];
  // Extended optional fields used by legacy/extended services
  empresa_id?: string | null;
  tenant_id?: string | null;
  user_id?: string | null;
  customer_id?: string | null;
  storeId?: string | null;
  name?: string | null;
  email?: string | null;
  fullName?: string | null;
  avatar_url?: string | null;
  avatarUrl?: string | null;
  username?: string | null;
  /** Flag canônica de Admin Master global (preservada mesmo dentro do contexto de uma loja). */
  isPlatformAdmin?: boolean;
  /** Alias canônico de Admin Master global. */
  isMaster?: boolean;
  isCivilContext?: boolean;
  activeContext?: string | null;
  authVia?: string;
  membershipResolutionStatus?: "resolved" | "degraded_error";
  membershipResolutionError?: string;
  mcpScopes?: string[];
  mcpAudience?: "waesy-mcp-tenant" | "waesy-mcp-admin";
  /** @deprecated use identity.id instead */
  userId?: string | null;
  user?: any;
  profile?: any;
}

export const PLATFORM_ADMIN_ROLES = [
  "platform_admin",
  "master",
  "admin_master",
  "superadmin",
] as const;

export function isPlatformAdminRole(role?: unknown): boolean {
  const normalized = String(role || "").trim().toLowerCase();
  return (PLATFORM_ADMIN_ROLES as readonly string[]).includes(normalized);
}

/**
 * Avalia se uma sessão ou identidade pertence a um Admin Master global,
 * independentemente de o usuário estar operando no contexto de uma loja (ex.: membership.role === "owner").
 * Papel "admin" de loja em workspace_members NÃO confere privilégio de plataforma.
 */
export function isPlatformAdminSession(subject: any): boolean {
  if (!subject || typeof subject !== "object") return false;
  if (subject.isPlatformAdmin === true || subject.isMaster === true) return true;
  if (isPlatformAdminRole(subject.role)) return true;
  if (isPlatformAdminRole(subject.profile?.role)) return true;
  if (isPlatformAdminRole(subject.user?.role)) return true;
  if (isPlatformAdminRole(subject.user?.app_metadata?.role)) return true;
  if (
    subject.user?.app_metadata?.is_master === true ||
    subject.user?.app_metadata?.is_platform_admin === true
  ) {
    return true;
  }
  return false;
}

export const STAFF_ROLES = [
  "owner",
  "store_owner",
  "proprietario",
  "admin",
  "manager",
  "gerente",
  "seller",
  "cashier",
  "finance",
  "accounting",
  "contador",
  "contabilidade",
  "rh",
  "dp",
  "operations",
  "operacional",
  "content",
  "support",
  "stock",
  "waiter",
  "driver",
  "collaborator",
] as const;

export const ACCOUNTING_ROLES = [
  "owner",
  "store_owner",
  "proprietario",
  "admin",
  "manager",
  "gerente",
  "accounting",
  "contador",
  "contabilidade",
] as const;

export function hasWorkspaceAccessSession(session: any): boolean {
  if (!session) return false;
  if (Array.isArray(session.memberships) && session.memberships.length > 0) return true;
  if (Boolean(session.store_id)) return true;
  if (session.isMaster || session.isPlatformAdmin) return true;
  const role = String(session.role || "").trim().toLowerCase();
  return (
    (STAFF_ROLES as readonly string[]).includes(role) ||
    role === "platform_admin" ||
    role === "master" ||
    role === "admin_master" ||
    role === "superadmin"
  );
}

export const OWNER_ROLES = [
  "owner",
  "store_owner",
  "admin",
  "proprietario",
  "platform_admin",
  "master",
] as const;

export const MANAGER_ROLES = [
  "owner",
  "store_owner",
  "admin",
  "proprietario",
  "manager",
  "gerente",
  "platform_admin",
  "master",
] as const;

/**
 * Unica fonte de verdade para verificar privilegio de Admin Master Global.
 * Papel "admin" de loja em workspace_members NAO confere privilegio de plataforma.
 */
export function isPlatformAdminIdentity(
  identity: Partial<ServerIdentity> | null | undefined,
): boolean {
  if (!identity || !identity.id) return false;
  return isPlatformAdminSession(identity);
}

/**
 * Asserts que o usuário tem acesso de staff à loja ou é platform_admin global.
 * Lança Error se não autorizado.
 */
export function assertStoreAccess(
  identity: ServerIdentity,
  allowedRoles: readonly string[] | string[] = STAFF_ROLES,
  targetStoreId?: string | null,
): asserts identity is ServerIdentity & { id: string; store_id: string } {
  if (!identity.id) {
    throw new Error("Unauthorized: User not authenticated.");
  }

  // Defesa em profundidade em runtime: se algum chamador não tipado passar targetStoreId no 2º parâmetro
  let resolvedRoles: readonly string[] = allowedRoles;
  let resolvedTargetStoreId = targetStoreId;
  if (typeof allowedRoles === "string") {
    resolvedTargetStoreId = allowedRoles;
    resolvedRoles = STAFF_ROLES;
  }

  if (isPlatformAdminIdentity(identity)) {
    if (resolvedTargetStoreId) {
      (identity as any).store_id = resolvedTargetStoreId;
    } else if (!identity.store_id && identity.memberships?.[0]?.store_id) {
      (identity as any).store_id = identity.memberships[0].store_id;
    }
    return; // Global admins have access
  }

  // If targetStoreId is provided, enforce cross-tenant isolation BEFORE mutating identity
  const effectiveStoreId = resolvedTargetStoreId || identity.store_id || identity.memberships?.[0]?.store_id;

  if (!effectiveStoreId) {
    throw new Error("Unauthorized: No active store context found.");
  }

  // Enforce that user actually has an authorized membership in the effective store
  const targetMembership = (identity.memberships || []).find(
    (m) => m.store_id === effectiveStoreId,
  );

  const effectiveRole = targetMembership?.role || identity.role;

  if (!targetMembership || !resolvedRoles.includes(effectiveRole)) {
    throw new Error(
      `Unauthorized: Insufficient permissions for store ${effectiveStoreId}. Required one of: ${resolvedRoles.join(", ")}`,
    );
  }

  (identity as any).store_id = effectiveStoreId;
  (identity as any).role = effectiveRole;
}

/**
 * Asserts que o usuário possui acesso estrito de proprietário / titular da loja.
 * Bloqueia gerentes, operadores e terceiros para ações societárias, bancárias e destrutivas.
 */
export function assertOwnerAccess(
  identity: ServerIdentity,
  targetStoreId?: string | null,
): asserts identity is ServerIdentity & { id: string; store_id: string } {
  assertStoreAccess(identity, OWNER_ROLES, targetStoreId);
}

/**
 * Asserts que o usuário possui acesso gerencial ou superior (owner/admin/manager).
 * Bloqueia operadores operacionais (vendedor, caixa, estoque) para gestão tática da loja.
 */
export function assertManagerAccess(
  identity: ServerIdentity,
  targetStoreId?: string | null,
): asserts identity is ServerIdentity & { id: string; store_id: string } {
  assertStoreAccess(identity, MANAGER_ROLES, targetStoreId);
}

/**
 * Retorna a lista de unidades (`store_locations.id`) permitidas para o operador
 * na loja ativa. `null` significa acesso irrestrito a todas as unidades.
 */
export function getAllowedLocationIds(
  identity: ServerIdentity,
  targetStoreId?: string | null,
): string[] | null {
  if (isPlatformAdminIdentity(identity)) return null;
  const effectiveStoreId = targetStoreId || identity.store_id || identity.memberships?.[0]?.store_id;
  if (!effectiveStoreId) return [];
  const membership = (identity.memberships || []).find((m) => m.store_id === effectiveStoreId);
  if (!membership) return [];
  const role = String(membership.role || identity.role || "").toLowerCase();
  if (["owner", "store_owner", "proprietario", "admin"].includes(role)) return null;
  const allowed = membership.allowed_location_ids;
  if (!Array.isArray(allowed) || allowed.length === 0) return null;
  return allowed;
}

/**
 * Impede que um operador restrito a determinadas unidades acesse ou mute
 * recursos (pedidos, caixa, estoque, agenda) de outra unidade da mesma loja.
 */
export function assertLocationAccess(
  identity: ServerIdentity,
  targetLocationId?: string | null,
  targetStoreId?: string | null,
): void {
  const allowed = getAllowedLocationIds(identity, targetStoreId);
  if (!allowed) return;
  if (!targetLocationId) return;
  if (!allowed.includes(targetLocationId)) {
    throw new Error(
      `Unauthorized: Operador não possui permissão para acessar a unidade ${targetLocationId}.`,
    );
  }
}
