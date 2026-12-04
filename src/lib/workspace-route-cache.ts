import type { QueryClient } from "@tanstack/react-query";
import { getUserSession } from "@/services/auth.functions";
import { getStoreSettings } from "@/services/store.functions";
import { getSystemOnboardingSteps } from "@/services/system-onboarding.functions";
import { getPublicEcosystemSubsystemsFn } from "@/services/vertical-subsystems.functions";

export const WORKSPACE_SESSION_QUERY_KEY = ["workspace", "session"] as const;
export const WORKSPACE_STORE_SETTINGS_QUERY_KEY = ["workspace", "store-settings"] as const;
export const WORKSPACE_ONBOARDING_QUERY_KEY = ["workspace", "onboarding-steps"] as const;
export const WORKSPACE_ECOSYSTEM_QUERY_KEY = ["workspace", "ecosystem-subsystems"] as const;

/**
 * Resolves the workspace session using TanStack Query cache on the client
 * so tab switches inside /workspace/* do not block on repeated server RPCs.
 * On SSR (window === undefined), always fetches fresh per-request.
 */
export async function ensureWorkspaceSession(queryClient?: QueryClient): Promise<any> {
  if (typeof window === "undefined" || !queryClient) {
    return getUserSession().catch(() => null);
  }

  return queryClient.ensureQueryData({
    queryKey: WORKSPACE_SESSION_QUERY_KEY,
    queryFn: () => getUserSession().catch(() => null),
    staleTime: 60_000,
    gcTime: 10 * 60_000,
  });
}

/**
 * Resolves store settings using TanStack Query cache on the client
 * so child route loaders (/workspace/*) switch instantly.
 */
export async function ensureWorkspaceStoreSettings(
  queryClient?: QueryClient,
  storeId?: string | null,
): Promise<any> {
  const fetcher = () =>
    (storeId ? getStoreSettings({ data: { store_id: storeId } }) : getStoreSettings()).catch(
      () => null,
    );

  if (typeof window === "undefined" || !queryClient) {
    return fetcher();
  }

  return queryClient.ensureQueryData({
    queryKey: storeId
      ? [...WORKSPACE_STORE_SETTINGS_QUERY_KEY, storeId]
      : WORKSPACE_STORE_SETTINGS_QUERY_KEY,
    queryFn: fetcher,
    staleTime: 120_000,
    gcTime: 10 * 60_000,
  });
}

/**
 * Resolves onboarding steps with client-side caching.
 */
export async function ensureWorkspaceOnboarding(queryClient?: QueryClient) {
  const fallback = { show: false, steps: [] as any[] };
  if (typeof window === "undefined" || !queryClient) {
    return getSystemOnboardingSteps().catch(() => fallback);
  }

  return queryClient.ensureQueryData({
    queryKey: WORKSPACE_ONBOARDING_QUERY_KEY,
    queryFn: () => getSystemOnboardingSteps().catch(() => fallback),
    staleTime: 120_000,
    gcTime: 10 * 60_000,
  });
}

/**
 * Resolves ecosystem subsystems config with client-side caching.
 */
export async function ensureWorkspaceEcosystem(queryClient?: QueryClient) {
  if (typeof window === "undefined" || !queryClient) {
    return getPublicEcosystemSubsystemsFn().catch(() => null);
  }

  return queryClient.ensureQueryData({
    queryKey: WORKSPACE_ECOSYSTEM_QUERY_KEY,
    queryFn: () => getPublicEcosystemSubsystemsFn().catch(() => null),
    staleTime: 300_000,
    gcTime: 15 * 60_000,
  });
}

/**
 * Invalidates cached workspace session/store queries when switching tenant or logging out.
 */
export function invalidateWorkspaceRouteCache(queryClient?: QueryClient) {
  if (!queryClient) return;
  queryClient.removeQueries({ queryKey: ["workspace"] });
}
