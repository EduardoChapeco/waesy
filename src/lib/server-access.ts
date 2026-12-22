/**
 * Ponte cliente-segura para helpers de servidor Commerce
 *
 * O TanStack Start bloqueia qualquer aresta ESTÁTICA para módulos `*.server.ts`
 * (ou para `@tanstack/react-start/server`) a partir de módulos alcançáveis pelo
 * grafo do cliente — e os arquivos `*.functions.ts` são alcançáveis porque as
 * rotas os importam.
 *
 * Este módulo resolve esses helpers com `await import(...)`, o que mantém a
 * aresta fora do grafo do cliente. Todos os services devem importar daqui.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Role } from "@/types/domain";
import {
  assertStoreAccess,
  MANAGER_ROLES,
  type ServerIdentity,
} from "@/lib/identity-core";

export type { ServerIdentity };
export {
  assertStoreAccess,
  assertOwnerAccess,
  assertManagerAccess,
  assertLocationAccess,
  getAllowedLocationIds,
  STAFF_ROLES,
  OWNER_ROLES,
  MANAGER_ROLES,
} from "@/lib/identity-core";

/** Cliente Supabase SSR (anon key + cookies do usuário). Servidor apenas. */
export async function getSSRClient(preCapturedHeaders?: Headers | null): Promise<SupabaseClient> {
 const mod = await import("@/lib/supabase-ssr.server");
 return mod.getSSRClient(preCapturedHeaders);
}

/** Identidade completa do usuário autenticado. Servidor apenas. */
export async function getServerIdentity(): Promise<ServerIdentity> {
 const mod = await import("@/lib/identity.server");
 return mod.getServerIdentity();
}

/** Exige acesso gerencial (ou papéis extras autorizados) na loja ativa. */
export async function requireStoreManagerIdentity(
  extraRoles: readonly string[] = [],
): Promise<ServerIdentity & { id: string; store_id: string }> {
  const identity = await getServerIdentity();
  assertStoreAccess(
    identity,
    extraRoles.length > 0 ? [...MANAGER_ROLES, ...extraRoles] : MANAGER_ROLES,
  );
  return identity;
}

/**
 * Aplica a matriz granular `workspace_role_permissions` do banco para uma ação
 * específica de módulo (ex.: `pedidos_operacoes.cancel_order`).
 * Owners e platform_admins têm acesso irrestrito; quando não houver regra
 * explícita gravada como `false`, mantém o comportamento padrão do papel.
 */
export async function assertWorkspaceModulePermission(
  identity: ServerIdentity,
  moduleKey: string,
  actionKey: string,
): Promise<void> {
  if (!identity?.id || !identity.store_id) {
    throw new Error("Permissão negada: contexto de loja autenticado obrigatório.");
  }
  const { isPlatformAdminIdentity } = await import("@/lib/identity-core");
  if (isPlatformAdminIdentity(identity)) return;
  const role = String(identity.role || "").toLowerCase();
  if (["owner", "store_owner", "proprietario", "platform_admin", "master"].includes(role)) {
    return;
  }
  const { getServerClient } = await import("@/lib/supabase");
  const db = getServerClient();
  const { data: row, error: permError } = await db
    .from("workspace_role_permissions")
    .select("module_permissions")
    .eq("store_id", identity.store_id)
    .eq("role_key", role)
    .maybeSingle();

  if (permError) {
    throw new Error(`Permissão negada: falha ao validar permissões do perfil "${role}".`);
  }

  const perms = (row as any)?.module_permissions as Record<string, Record<string, boolean>> | undefined;
  if (perms && perms[moduleKey] && perms[moduleKey][actionKey] === false) {
    throw new Error(
      `Permissão negada: o perfil "${role}" não possui autorização para ${moduleKey}.${actionKey}.`,
    );
  }
}

/** Resolve o tenant ativo sem criar aresta estática para tenant.server. */
export async function resolveTenantStoreId(): Promise<string | null> {
 const mod = await import("@/lib/tenant.server");
 return mod.resolveTenantStoreId();
}

/** Helpers de sessão resolvidos apenas dentro do handler server-side. */
export async function getGuestSession(): Promise<string | null> {
 const mod = await import("@/lib/session");
 return mod.getGuestSession();
}

export async function getOrCreateGuestSession(): Promise<string> {
 const mod = await import("@/lib/session");
 return mod.getOrCreateGuestSession();
}

export async function getSellerRefCookie(): Promise<string | null> {
 const mod = await import("@/lib/session");
 return mod.getSellerRefCookie();
}

export async function setSellerRefCookie(sellerId: string): Promise<void> {
 const mod = await import("@/lib/session");
 return mod.setSellerRefCookie(sellerId);
}

/** Exige um dos papéis informados. Lança se não autorizado. Servidor apenas. */
export async function requireRole(
  allowedRoles: Role[],
): Promise<ServerIdentity & { id: string; role: Role; store_id: string }> {
 const mod = await import("@/lib/auth-guards.server");
 return mod.requireRole(allowedRoles);
}

/** Exige acesso estrito de proprietário / administrador societário. Servidor apenas. */
export async function requireOwner(): Promise<ServerIdentity & { id: string; role: Role; store_id: string }> {
  const mod = await import("@/lib/auth-guards.server");
  return mod.requireOwner();
}

/** Exige acesso gerencial ou superior. Servidor apenas. */
export async function requireManager(): Promise<ServerIdentity & { id: string; role: Role; store_id: string }> {
  const mod = await import("@/lib/auth-guards.server");
  return mod.requireManager();
}

/** Exige acesso administrativo/gerencial. Servidor apenas. */
export async function requireAdmin(): Promise<ServerIdentity & { id: string; role: Role; store_id: string }> {
  const mod = await import("@/lib/auth-guards.server");
  return mod.requireAdmin();
}

/** Exige acesso financeiro ou superior. Servidor apenas. */
export async function requireFinance(): Promise<ServerIdentity & { id: string; role: Role; store_id: string }> {
  const mod = await import("@/lib/auth-guards.server");
  return mod.requireFinance();
}

/** Exige que o usuário seja membro ativo de staff da loja. Servidor apenas. */
export async function requireStaff(): Promise<ServerIdentity & { id: string; role: Role; store_id: string }> {
  const mod = await import("@/lib/auth-guards.server");
  return mod.requireStaff();
}

/** Exige acesso administrativo global (master). Servidor apenas. */
export async function requirePlatformAdmin(): Promise<
  ServerIdentity & { id: string; role: Role; store_id: string | null }
> {
  const mod = await import("@/lib/auth-guards.server");
  return mod.requirePlatformAdmin();
}

/** Exige que a loja ativa possua plano ativo na vertical solicitada (ou Waesy Pro All-in-One). Servidor apenas. */
export async function requireStoreVerticalAccess(
  targetVertical: string,
  requestedStoreId?: string | null,
) {
  const mod = await import("@/lib/auth-guards.server");
  return mod.requireStoreVerticalAccess(targetVertical, requestedStoreId);
}

/** Invalida o cache em memória de identidades (chamado em logout, troca de tenant ou atualização de marca). */
export async function clearIdentityCache(userId?: string): Promise<void> {
  const mod = await import("@/lib/identity.server");
  mod.clearIdentityCache(userId);
}


/** Autoriza contexto multi-tenant estrito para Builder Omni e CMS sem vazamento entre lojas. Servidor apenas. */
export async function authorizeBuilderStoreContext(options?: {
  requestedStoreId?: string | null;
  documentId?: string | null;
  allowPlatformRootForGlobalAdmin?: boolean;
}) {
  const mod = await import("@/lib/builder/builder-auth.server");
  return mod.authorizeBuilderStoreContext(options);
}

/** Busca somente-leitura do ID da loja raiz da plataforma. Servidor apenas. */
export async function findPlatformRootStoreIdReadOnly(supabase?: SupabaseClient): Promise<string | null> {
  const mod = await import("@/lib/builder/builder-auth.server");
  return mod.findPlatformRootStoreIdReadOnly(supabase);
}

/** Resolve ou inicializa idempotentemente a loja raiz institucional da plataforma. Servidor apenas. */
export async function ensureCanonicalPlatformRootStoreId(supabase?: SupabaseClient): Promise<string> {
  const mod = await import("@/lib/builder/builder-auth.server");
  return mod.ensureCanonicalPlatformRootStoreId(supabase);
}
