/**
 * Identidade canônica do usuário autenticado Commerce
 *
 * Fonte única de verdade para resolver identity + role + store_id em server functions.
 * Nunca duplicar esta lógica nos arquivos de service.
 *
 * SERVIDOR APENAS.
 */

import { getSSRClient } from "@/lib/supabase-ssr.server";
import { getServerClient } from "@/lib/supabase";
import { type ServerIdentity, STAFF_ROLES, isPlatformAdminRole } from "@/lib/identity-core";
import { getEnvVar } from "@/lib/env";
import { getEvent } from "vinxi/http";
import { getRequestHeader } from "@tanstack/start-server-core";
import {
  inspectCanonicalSessionFromCookies,
  parseRawCookieStringPreservingDuplicates,
} from "@/lib/auth-cookie-sanitizer";
import {
  clearNodeFallbackInflightMap,
  getRequestScopedInflightMap,
} from "@/lib/request-inflight";

export type { ServerIdentity };
export { assertStoreAccess, STAFF_ROLES } from "@/lib/identity-core";

interface CacheEntry {
  identity: ServerIdentity;
  expiresAt: number;
}
const MAX_IDENTITY_MEMO_ENTRIES = 500;
const IDENTITY_MEMO_CACHE = new Map<string, CacheEntry>();

/** Invalida o cache em memória de identidades (chamado em logout, troca de tenant ou atualização de marca). */
export function clearIdentityCache(_userId?: string): void {
  IDENTITY_MEMO_CACHE.clear();
  clearNodeFallbackInflightMap("identity");
  getRequestScopedInflightMap<ServerIdentity>("identity")?.clear();
  try {
    const evt = getEvent();
    if (evt?.context && "__server_identity__" in evt.context) {
      delete (evt.context as Record<string, unknown>).__server_identity__;
    }
  } catch {}
}

function resolveMemoKey(rawCookie: string, host: string, isWorkspace = false): string {
  try {
    if (!rawCookie && host === "unknown-host") return "unscoped";
    const sbPattern = new RegExp(["sb-", "[^;]+", "-auth-token", "[^;]*"].join(""), "g");
    const sb = [
      ...(rawCookie.match(/waesy-auth-token[^;]*/g) || []),
      ...(rawCookie.match(sbPattern) || []),
    ].join("&") || "guest";
    const ctx = [
      ...(rawCookie.match(/waesy_[^;]+/g) || []),
      ...(isWorkspace ? ["ws:1"] : []),
    ].join("&");
    return `${host}|${sb}|${ctx}`;
  } catch {
    return "unscoped";
  }
}

export function isBootstrapPlatformAdminEmail(email?: string | null): boolean {
  const normalizedEmail = (email || "").trim().toLowerCase();
  if (!normalizedEmail) return false;
  const allowlist = new Set(
    [
      getEnvVar("WAESY_MASTER_EMAILS") ?? process.env.WAESY_MASTER_EMAILS,
      getEnvVar("BOOTSTRAP_MASTER_EMAILS") ?? process.env.BOOTSTRAP_MASTER_EMAILS,
    ]
      .filter(Boolean)
      .join(",")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
  return allowlist.has(normalizedEmail);
}

/**
 * Resolve a identidade completa do usuário autenticado no contexto do servidor.
 * Retorna id: null se não autenticado. NUNCA simula usuário mock em produção.
 */
export async function getServerIdentity(): Promise<ServerIdentity> {
  // 0. Captura síncrona de evento e headers ANTES de qualquer await (proteção contra queda de unctx)
  let evt: any = null;
  let capturedCookie = "";
  let capturedHost = "unknown-host";
  let capturedReferer = "";
  let capturedUrl = "";
  try {
    evt = getEvent();
    if (evt?.context?.__server_identity__) {
      return evt.context.__server_identity__;
    }
  } catch {}

  try {
    capturedCookie = getRequestHeader("cookie") || "";
  } catch {}
  try {
    const host = getRequestHeader("host") || "unknown-host";
    capturedHost = host;
  } catch {}
  try {
    capturedReferer = getRequestHeader("referer") || "";
  } catch {}
  try {
    capturedUrl = evt?.node?.req?.url || getRequestHeader("x-forwarded-uri") || "";
  } catch {}

  const hasTenantCookie = Boolean(
    capturedCookie &&
      /(?:waesy_active_tenant|jah_active_tenant|waesy_store_id)=[a-f0-9-]+/i.test(capturedCookie),
  );
  const hasStoreContextCookie = Boolean(
    capturedCookie && /waesy_active_context=store/i.test(capturedCookie),
  );
  let hasStoreHeader = false;
  try {
    hasStoreHeader = getRequestHeader("x-waesy-context") === "store";
  } catch {}
  const isWorkspaceRequest =
    capturedReferer.includes("/workspace") ||
    capturedUrl.includes("/workspace") ||
    hasStoreHeader ||
    (hasTenantCookie && hasStoreContextCookie);

  // 1. Micro-cache em memória de 10 segundos (apenas objetos resolvidos, nunca Promises cross-request)
  const memoKey = resolveMemoKey(capturedCookie, capturedHost, isWorkspaceRequest);
  const now = Date.now();
  const inflightMap = memoKey !== "unscoped"
    ? getRequestScopedInflightMap<ServerIdentity>("identity", evt)
    : null;
  if (memoKey !== "unscoped") {
    const cached = IDENTITY_MEMO_CACHE.get(memoKey);
    if (cached) {
      if (cached.expiresAt > now && cached.identity?.id) {
        const cloned = structuredClone(cached.identity);
        if (evt?.context) evt.context.__server_identity__ = cloned;
        return cloned;
      }
      IDENTITY_MEMO_CACHE.delete(memoKey);
    }

    // Deduplicação intra-requisição estrita (nunca compartilha Promises entre requisições HTTP no Worker)
    const inflight = inflightMap?.get(memoKey);
    if (inflight) {
      const resolved = await inflight;
      if (evt?.context) evt.context.__server_identity__ = resolved;
      return resolved;
    }
  }

  const ssrClient = getSSRClient();
  const cookieSessionMeta = capturedCookie
    ? inspectCanonicalSessionFromCookies(parseRawCookieStringPreservingDuplicates(capturedCookie))
    : null;
  const hasAnyAuthCookie =
    Boolean(cookieSessionMeta?.refreshToken) ||
    capturedCookie.includes("waesy-auth-token") ||
    capturedCookie.includes("-auth-token");

  const withAuthTimeout = <T>(p: Promise<T>, ms = 4500): Promise<T | null> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([
      p.catch(() => null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]).finally(() => {
      if (timer !== undefined) clearTimeout(timer);
    });
  };

  const resolutionPromise = (async (): Promise<ServerIdentity> => {
    let user: any = null;
    try {
      const authRes = await withAuthTimeout(ssrClient.auth.getUser(), 4500);
      user = authRes?.data?.user || null;

      // Se getUser retornou null (ex: token de acesso de 1h expirou ou storage foi limpo por _removeSession),
      // tenta refresh automático passando explicitamente o refresh_token extraído do cookie canônico.
      if (!user && hasAnyAuthCookie) {
        try {
          const refreshRes = await withAuthTimeout(
            cookieSessionMeta?.refreshToken
              ? ssrClient.auth.refreshSession({
                  refresh_token: cookieSessionMeta.refreshToken,
                })
              : ssrClient.auth.refreshSession(),
            4500,
          );
          if (refreshRes?.data?.user) {
            user = refreshRes.data.user;
          } else if (typeof ssrClient.auth.getSession === "function") {
            const sessionRes = await withAuthTimeout(ssrClient.auth.getSession(), 2500);
            if (sessionRes?.data?.session?.user) {
              user = sessionRes.data.session.user;
            }
          }
        } catch {
          // Ignora falha de refresh silenciosamente
        }
      }
    } catch {
      user = null;
    }

    const serverClient = getServerClient();
    let memberships: any[] = [];

    if (!user) {
      let activeStoreId: string | null = null;
      try {
        const { resolveTenantStoreId } = await import("@/lib/tenant.server");
        activeStoreId =
          (await resolveTenantStoreId({ rawCookie: capturedCookie, host: capturedHost })) ?? null;
      } catch {
        activeStoreId = null;
      }

      const guestIdentity: ServerIdentity = {
        id: null,
        role: "customer",
        store_id: activeStoreId,
        memberships: [],
      };
      if (evt?.context) evt.context.__server_identity__ = guestIdentity;
      return guestIdentity;
    }

    // ── Passo 1: Busca em paralelo de Perfil completo e Vínculos canônicos (1 roundtrip)
    let userProfile: any = null;
    let userProfileRole = "customer";
    let memberRows: any[] = [];
    let membershipResolutionStatus: "resolved" | "degraded_error" = "resolved";
    let membershipResolutionError: string | undefined;

    const markMembershipError = (code: string, err?: any) => {
      membershipResolutionStatus = "degraded_error";
      if (!membershipResolutionError) membershipResolutionError = code;
      console.error(`[identity.server] ${code}:`, err?.code || err?.message || "unknown_error");
    };

    const isMissingColumnError = (err: any) =>
      err?.code === "42703" || /does not exist|schema cache/i.test(String(err?.message || ""));

    try {
      const profilePromise = serverClient
        .from("profiles")
        .select("id, full_name, username, avatar_url, role, phone, cpf, birth_date, approval_status, user_plan_tier, enabled_modules, disabled_modules")
        .eq("id", user.id)
        .maybeSingle()
        .then(async (res: any) => {
          if (res?.error && isMissingColumnError(res.error)) {
            return serverClient
              .from("profiles")
              .select("id, full_name, username, avatar_url, role, phone")
              .eq("id", user.id)
              .maybeSingle();
          }
          return res;
        });

      const wmProfilePromise = serverClient
        .from("workspace_members")
        .select("store_id, role, allowed_location_ids")
        .eq("profile_id", user.id)
        .then(async (res: any) => {
          if (res?.error && isMissingColumnError(res.error) && /allowed_location_ids/i.test(res.error.message || "")) {
            return serverClient
              .from("workspace_members")
              .select("store_id, role")
              .eq("profile_id", user.id);
          }
          return res;
        });

      const wmUserPromise = Promise.resolve(
        serverClient
          .from("workspace_members")
          .select("store_id, role, allowed_location_ids")
          .eq("user_id", user.id)
          .then(async (res: any) => {
            if (res?.error && isMissingColumnError(res.error) && /allowed_location_ids/i.test(res.error.message || "")) {
              return serverClient
                .from("workspace_members")
                .select("store_id, role")
                .eq("user_id", user.id);
            }
            return res;
          }),
      ).catch((err: any) => ({ data: [], error: err }));

      const directStoresPromise = Promise.resolve(
        serverClient
          .from("stores")
          .select("id")
          .eq("context_profile_id", user.id),
      ).catch((err: any) => ({ data: [], error: err }));

      const [profileRes, wmRes, wmUserRes, directStoresRes] = await Promise.all([
        profilePromise,
        wmProfilePromise,
        wmUserPromise,
        directStoresPromise,
      ]);

      if (profileRes?.error) {
        markMembershipError("profile_lookup_failed", profileRes.error);
      }
      if (wmRes?.error) {
        markMembershipError("workspace_members_profile_id_failed", wmRes.error);
      }
      if (wmUserRes?.error && !isMissingColumnError(wmUserRes.error)) {
        markMembershipError("workspace_members_user_id_failed", wmUserRes.error);
      }
      if (directStoresRes?.error && !isMissingColumnError(directStoresRes.error)) {
        markMembershipError("stores_context_profile_failed", directStoresRes.error);
      }

      userProfile = profileRes?.data || null;
      userProfileRole = userProfile?.role || "customer";
      const rawRows = [...(wmRes?.data || []), ...(wmUserRes?.data || [])];
      const seenStoreRoles = new Set<string>();
      memberRows = [];
      rawRows.forEach((r: any) => {
        if (r && r.store_id) {
          const key = `${r.store_id}:${r.role || "owner"}`;
          if (!seenStoreRoles.has(key)) {
            seenStoreRoles.add(key);
            memberRows.push(r);
          }
        }
      });

      const directStoreRows = directStoresRes?.data || [];
      if (directStoreRows.length > 0) {
        const existingStoreIds = new Set(memberRows.map((m: any) => m.store_id));
        directStoreRows.forEach((ds: any) => {
          if (ds.id && !existingStoreIds.has(ds.id)) {
            memberRows.push({ store_id: ds.id, role: "owner" });
            existingStoreIds.add(ds.id);
          }
        });
      }

      // Canonical membership comes from workspace_members + stores.context_profile_id
      // (profiles.store_id was dropped in migration 20260730234419_refactor_identity_and_tenancy.sql).
    } catch (err) {
      markMembershipError("identity_membership_lookup_exception", err);
    }

    if (memberRows && memberRows.length > 0) {
      const storeIds = Array.from(new Set(memberRows.map((m: any) => m.store_id).filter(Boolean)));
      if (storeIds.length > 0) {
        try {
          const { data: storesList, error: storesErr } = await serverClient
            .from("stores")
            .select(
              "id, name, slug, email, phone, cnpj, address, city, state, zip_code, settings, logo_url, is_active, is_platform_root, approval_status, plan_tier, subscription_tier, subscription_status, trial_ends_at, billing_cycle, vertical_sku, brand_origin, enabled_modules",
            )
            .in("id", storeIds);

          if (storesErr) {
            markMembershipError("stores_lookup_failed", storesErr);
          }

          const storeMap = new Map((storesList || []).map((s: any) => [s.id, s]));
          const uniqueMembershipMap = new Map<string, any>();

          memberRows.forEach((m: any) => {
            if (storeMap.has(m.store_id) && !uniqueMembershipMap.has(m.store_id)) {
              const s = storeMap.get(m.store_id)!;
              const settings = (s.settings as Record<string, any>) || {};
              const resolvedPlanTier =
                s.plan_tier || settings.plan_tier || s.subscription_tier || settings.subscription_tier || "free";
              const resolvedSubscriptionTier =
                s.subscription_tier || settings.subscription_tier || s.plan_tier || settings.plan_tier || "free";
              uniqueMembershipMap.set(m.store_id, {
                store_id: s.id,
                role: m.role || "owner",
                name: s.name || "Minha Empresa",
                slug: s.slug || "loja",
                logo_url: s.logo_url || settings.logoUrl || settings.logo_url || null,
                segment: settings.segment || settings.type || settings.niche || null,
                type: settings.type || settings.segment || null,
                category: settings.category || settings.segment || null,
                city: s.city || null,
                state: s.state || null,
                is_active: s.is_active !== false,
                is_platform_root: Boolean(s.is_platform_root),
                approval_status: s.approval_status || (s.is_active === false ? "suspended" : "approved"),
                plan_tier: resolvedPlanTier,
                subscription_tier: resolvedSubscriptionTier,
                subscription_status: s.subscription_status || "active",
                trial_ends_at: s.trial_ends_at || null,
                billing_cycle: s.billing_cycle || "monthly",
                vertical_sku: s.vertical_sku || null,
                brand_origin: s.brand_origin || settings.brand_origin || null,
                enabled_modules: s.enabled_modules || [],
                allowed_location_ids: Array.isArray(m.allowed_location_ids)
                  ? m.allowed_location_ids
                  : null,
                settings: settings,
              });
            }
          });

          memberships = Array.from(uniqueMembershipMap.values());
        } catch (e) {
          markMembershipError("memberships_build_exception", e);
        }
      }
    }

    const isPlatformAdmin =
      isPlatformAdminRole(userProfileRole) ||
      isPlatformAdminRole(user?.app_metadata?.role) ||
      Boolean(user?.app_metadata?.is_master) ||
      Boolean(user?.app_metadata?.is_platform_admin) ||
      (Boolean(user?.email_confirmed_at) && isBootstrapPlatformAdminEmail(user?.email));

    // ── Passo 4: Resolver contexto ativo (Civil vs Creator vs Store) a partir do cookie capturado
    let explicitContextCookie: string | null = null;
    let activeContext = "civil";
    let activeStoreId: string | null = null;

    try {
      if (capturedCookie) {
        const matches = [...capturedCookie.matchAll(/waesy_active_context=([^;]+)/g)];
        if (matches.length > 0) {
          explicitContextCookie = decodeURIComponent(matches[matches.length - 1][1].trim());
          activeContext = explicitContextCookie;
        }
      }
    } catch {}

    // ── Resolução de store_id via cookie capturado / subdomínio
    try {
      const { resolveTenantStoreId } = await import("@/lib/tenant.server");
      activeStoreId =
        (await resolveTenantStoreId({ rawCookie: capturedCookie, host: capturedHost })) ?? null;
    } catch {
      activeStoreId = null;
    }

    // Se o usuário for platform admin e tiver activeStoreId (ex: via waesy_active_tenant) ou memberships vazio,
    // carrega a loja explicitamente para assegurar contexto de gestão no Workspace sem falso-positivo.
    if (isPlatformAdmin) {
      if (activeStoreId && !memberships.some((m) => m.store_id === activeStoreId)) {
        try {
          const { data: adminTargetStore } = await serverClient
            .from("stores")
            .select("id, name, slug, email, phone, cnpj, address, city, state, zip_code, settings, logo_url, is_active, approval_status, subscription_tier, plan_tier, subscription_status, trial_ends_at, billing_cycle, vertical_sku, is_platform_root, brand_origin, enabled_modules")
            .eq("id", activeStoreId)
            .maybeSingle();
          if (adminTargetStore) {
            const settings = (adminTargetStore.settings as Record<string, any>) || {};
            const resolvedPlanTier =
              (adminTargetStore as any).plan_tier ||
              settings.plan_tier ||
              (adminTargetStore as any).subscription_tier ||
              settings.subscription_tier ||
              null;
            const resolvedSubscriptionTier =
              (adminTargetStore as any).subscription_tier ||
              settings.subscription_tier ||
              (adminTargetStore as any).plan_tier ||
              settings.plan_tier ||
              null;
            memberships.unshift({
              store_id: adminTargetStore.id,
              role: "owner",
              name: adminTargetStore.name || "Minha Empresa",
              slug: adminTargetStore.slug || "loja",
              logo_url: adminTargetStore.logo_url || settings.logoUrl || settings.logo_url || null,
              segment: settings.segment || settings.type || settings.niche || null,
              type: settings.type || settings.segment || null,
              category: settings.category || settings.segment || null,
              city: adminTargetStore.city || null,
              state: adminTargetStore.state || null,
              is_active: (adminTargetStore as any).is_active !== false,
              approval_status: (adminTargetStore as any).approval_status || "approved",
              subscription_tier: resolvedSubscriptionTier,
              plan_tier: resolvedPlanTier,
              subscription_status: (adminTargetStore as any).subscription_status || "active",
              trial_ends_at: (adminTargetStore as any).trial_ends_at || null,
              billing_cycle: (adminTargetStore as any).billing_cycle || "monthly",
              vertical_sku: (adminTargetStore as any).vertical_sku || null,
              is_platform_root: Boolean((adminTargetStore as any).is_platform_root),
              brand_origin: (adminTargetStore as any).brand_origin || settings.brand_origin || null,
              enabled_modules: (adminTargetStore as any).enabled_modules || [],
              settings: settings,
            });
          }
        } catch {}
      } else if (memberships.length === 0) {
        try {
          const { data: rootStore } = await serverClient
            .from("stores")
            .select("id, name, slug, email, phone, cnpj, address, city, state, zip_code, settings, logo_url, is_active, approval_status, subscription_tier, plan_tier, subscription_status, trial_ends_at, billing_cycle, vertical_sku, is_platform_root, brand_origin, enabled_modules")
            .eq("is_platform_root", true)
            .maybeSingle();
          if (rootStore) {
            const settings = (rootStore.settings as Record<string, any>) || {};
            memberships.push({
              store_id: rootStore.id,
              role: "owner",
              name: rootStore.name || "Waesy Matriz",
              slug: rootStore.slug || "waesy",
              logo_url: rootStore.logo_url || settings.logoUrl || settings.logo_url || null,
              segment: settings.segment || settings.type || settings.niche || "marketplace",
              type: settings.type || settings.segment || "marketplace",
              category: settings.category || settings.segment || "marketplace",
              city: rootStore.city || null,
              state: rootStore.state || null,
              is_active: (rootStore as any).is_active !== false,
              approval_status: (rootStore as any).approval_status || "approved",
              plan_tier: (rootStore as any).plan_tier || settings.plan_tier || "enterprise",
              subscription_tier: (rootStore as any).subscription_tier || settings.subscription_tier || "enterprise",
              subscription_status: (rootStore as any).subscription_status || "exempt",
              trial_ends_at: null,
              billing_cycle: (rootStore as any).billing_cycle || "monthly",
              vertical_sku: (rootStore as any).vertical_sku || "waesy_bundle_pro",
              is_platform_root: true,
              brand_origin: (rootStore as any).brand_origin || settings.brand_origin || "waesy",
              enabled_modules: (rootStore as any).enabled_modules || [],
              settings: settings,
            });
            if (!activeStoreId && explicitContextCookie !== "civil") {
              activeStoreId = rootStore.id;
            }
          }
        } catch {}
      }
    }

    const matchedMembership = activeStoreId
      ? memberships.find((m) => m.store_id === activeStoreId)
      : null;

    const isExplicitWorkspace = isWorkspaceRequest || (hasTenantCookie && memberships.length > 0);

    if (isExplicitWorkspace) {
      // Isolamento Estrito de Workspace: dentro do módulo /workspace ou com tenant corporativo ativo,
      // o contexto é 'store' SOMENTE se o usuário possuir membership verificada ou for platform_admin.
      // Usuários puramente civis (memberships.length === 0 && !isPlatformAdmin) NUNCA herdam store_id alheio.
      if (matchedMembership) {
        activeContext = "store";
        activeStoreId = matchedMembership.store_id;
      } else if (isPlatformAdmin && activeStoreId) {
        activeContext = "store";
      } else if (memberships.length > 0) {
        activeContext = "store";
        activeStoreId = memberships[0].store_id;
      } else {
        activeStoreId = null;
        activeContext = "civil";
      }
    } else if (explicitContextCookie === "civil") {
      // Zero-Trust Civil Root (DEC-206): fora do workspace, quando o cookie waesy_active_context=civil está explicitamente presente,
      // opera estritamente no escopo civil pessoal sem vazar privilégios operacionais na vitrine.
      activeStoreId = null;
      activeContext = "civil";
    } else if (explicitContextCookie === "creator") {
      activeStoreId = null;
      activeContext = "creator";
    } else if (explicitContextCookie === "store") {
      if (matchedMembership) {
        activeStoreId = matchedMembership.store_id;
      } else if (isPlatformAdmin && activeStoreId) {
        // Admin master com permissão de acesso à loja ativa
      } else {
        activeStoreId = memberships[0]?.store_id || null;
      }
      activeContext = "store";
    } else {
      // Sem cookie waesy_active_context explícito: se o usuário é membro de equipe/loja, entra direto no contexto store
      activeStoreId = matchedMembership
        ? matchedMembership.store_id
        : memberships[0]?.store_id || null;
      activeContext = activeStoreId ? "store" : "civil";
    }

    const currentMembership = activeStoreId
      ? memberships.find((m) => m.store_id === activeStoreId)
      : null;
    const storeRole = (currentMembership?.role as any) || "customer";
    const finalRole = isPlatformAdmin ? "platform_admin" : storeRole;

    const identityData = user.identities?.[0]?.identity_data as Record<string, any> | undefined;
    const resolvedAvatarUrl =
      userProfile?.avatar_url ||
      user.user_metadata?.avatar_url ||
      user.user_metadata?.picture ||
      identityData?.avatar_url ||
      identityData?.picture ||
      null;
    const resolvedUsername = userProfile?.username || user.user_metadata?.username || null;

    const resolvedDisplayName =
      userProfile?.full_name ||
      user.user_metadata?.full_name ||
      user.email?.split("@")[0] ||
      "Membro Waesy";
    const resolvedIdentity: ServerIdentity = {
      id: user.id,
      userId: user.id,
      role: finalRole,
      store_id: activeStoreId,
      storeId: activeStoreId,
      isPlatformAdmin,
      isMaster: isPlatformAdmin,
      isCivilContext: activeStoreId === null || activeContext === "civil",
      activeContext: activeContext || (activeStoreId ? "store" : "civil"),
      memberships,
      membershipResolutionStatus,
      ...(membershipResolutionError ? { membershipResolutionError } : {}),
      email: user.email,
      name: resolvedDisplayName,
      fullName: resolvedDisplayName,
      avatar_url: resolvedAvatarUrl,
      avatarUrl: resolvedAvatarUrl,
      username: resolvedUsername,
      user: user,
      profile: userProfile,
    };

    if (evt?.context) {
      evt.context.__server_identity__ = resolvedIdentity;
    }
    if (memoKey !== "unscoped" && resolvedIdentity?.id) {
      if (IDENTITY_MEMO_CACHE.size >= MAX_IDENTITY_MEMO_ENTRIES) {
        const oldestKey = IDENTITY_MEMO_CACHE.keys().next().value;
        if (oldestKey) IDENTITY_MEMO_CACHE.delete(oldestKey);
      }
      IDENTITY_MEMO_CACHE.set(memoKey, {
        identity: structuredClone(resolvedIdentity),
        expiresAt: Date.now() + 10_000,
      });
    }

    return resolvedIdentity;
  })();

  if (memoKey !== "unscoped" && inflightMap) {
    inflightMap.set(memoKey, resolutionPromise);
  }

  try {
    return await resolutionPromise;
  } finally {
    if (memoKey !== "unscoped" && inflightMap) {
      inflightMap.delete(memoKey);
    }
  }
}
