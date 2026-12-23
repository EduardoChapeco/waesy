import {
  createFileRoute,
  Outlet,
  isRedirect,
  redirect,
  Link,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getUserSession, syncSessionToCookies } from "@/services/auth.functions";
import {
  ensureWorkspaceSession,
  ensureWorkspaceOnboarding,
  ensureWorkspaceEcosystem,
  ensureWorkspaceStoreSettings,
  WORKSPACE_SESSION_QUERY_KEY,
} from "@/lib/workspace-route-cache";
import { WorkspaceStoreProvider } from "@/components/workspace/workspace-store-context";
import { logSystemError } from "@/services/telemetry.functions";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { WorkspaceAccessDenied } from "@/components/workspace/workspace-access-denied";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Store, AlertTriangle, ArrowLeft, RefreshCw, LogIn, ShieldAlert } from "lucide-react";
import { WelcomeOnboardingModal } from "@/components/workspace/welcome-onboarding-modal";
import { setClientContextCookies, getClientActiveTenant } from "@/lib/context-auth";
import { isPlatformAdminSession } from "@/lib/identity-core";
import { checkStoreVerticalAccess } from "@/lib/architecture/vertical-entitlement";
import {
  evaluateStoreSubscriptionAccess,
  isSubscriptionAllowedPath,
} from "@/lib/billing/subscription-lifecycle";
import { SubscriptionLockScreen } from "@/components/workspace/billing/SubscriptionLockScreen";

function isPlatformAdminUser(session: any): boolean {
  return isPlatformAdminSession(session);
}

function buildFallbackClientSession(browserUser: any) {
  const userMeta = browserUser?.user_metadata || {};
  const appMeta = browserUser?.app_metadata || {};
  const storeId = userMeta.store_id || null;
  const fallbackIsAdmin = isPlatformAdminSession({ user: browserUser });
  const resolvedRole = fallbackIsAdmin ? "platform_admin" : (userMeta.role as any) || "owner";
  return {
    id: browserUser.id,
    user: {
      ...browserUser,
      role: resolvedRole,
      app_metadata: appMeta,
    },
    email: browserUser.email,
    role: resolvedRole,
    isPlatformAdmin: fallbackIsAdmin,
    isMaster: fallbackIsAdmin,
    store_id: storeId,
    memberships: storeId
      ? [{ store_id: storeId, role: "owner", name: userMeta.store_name || "Unidade Corporativa" }]
      : [],
  };
}

export const Route = createFileRoute("/workspace")({
  staleTime: 120_000,
  shouldReload: false,
  beforeLoad: async ({ location, context }) => {
    const queryClient = (context as any)?.queryClient;
    const requestedPath =
      location?.pathname && location.pathname.startsWith("/workspace")
        ? `${location.pathname}${location.searchStr || ""}`
        : "/workspace";
    let session: any = null;
    try {
      session = await ensureWorkspaceSession(queryClient);
    } catch (e) {
      console.warn("[workspace layout] Erro ao carregar sessão:", e);
      session = null;
    }

    // Fallback defensivo no cliente (DEC-443/DEC-446): reconciliação síncrona com localStorage e cookies
    if (!session?.user && typeof window !== "undefined") {
      try {
        const { getBrowserClient } = await import("@/lib/supabase");
        const client = getBrowserClient();
        let { data: { session: browserSession } } = await client.auth.getSession();
        if (!browserSession?.user) {
          const refreshRes = await client.auth.refreshSession().catch(() => null);
          if (refreshRes?.data?.session) {
            browserSession = refreshRes.data.session;
          }
        }
        if (browserSession?.user) {
          if (browserSession.access_token && browserSession.refresh_token) {
            await syncSessionToCookies({
              data: {
                access_token: browserSession.access_token,
                refresh_token: browserSession.refresh_token,
              },
            }).catch(() => null);
          }
          const retrySession = await getUserSession().catch(() => null);
          if (retrySession?.user) {
            session = retrySession;
          } else {
            session = buildFallbackClientSession(browserSession.user);
          }
          if (queryClient && session?.user) {
            queryClient.setQueryData(WORKSPACE_SESSION_QUERY_KEY, session);
          }
        }
      } catch (browserAuthErr) {
        console.warn("[workspace layout] Falha no fallback de sessão client:", browserAuthErr);
      }
    }

    if (!session?.user) {
      if (typeof window !== "undefined") {
        let hasClientAuth = false;
        try {
          hasClientAuth =
            document.cookie.includes("waesy-auth-token") ||
            document.cookie.includes("-auth-token");
        } catch {}

        if (hasClientAuth) {
          return { session: null, needsClientHydration: true };
        }

        throw redirect({ to: "/entrar", search: { returnUrl: requestedPath } });
      }

      let hasAnyAuthCookie = false;
      try {
        const { getRequestHeader } = await import("@tanstack/start-server-core");
        const raw = getRequestHeader("cookie") || "";
        hasAnyAuthCookie = raw.includes("waesy-auth-token") || raw.includes("-auth-token");
      } catch {}

      if (!hasAnyAuthCookie) {
        throw redirect({ to: "/entrar", search: { returnUrl: requestedPath } });
      }

      return { session: null, needsClientHydration: true };
    }

    const isPlatformAdmin = isPlatformAdminUser(session);
    const hasStore =
      (session?.memberships && session.memberships.length > 0) ||
      Boolean(session?.store_id) ||
      session?.role === "store_owner" ||
      session?.role === "owner" ||
      session?.role === "admin" ||
      session?.role === "manager" ||
      session?.role === "seller" ||
      session?.role === "cashier" ||
      session?.role === "finance" ||
      session?.role === "content" ||
      session?.role === "stock" ||
      session?.role === "support" ||
      session?.role === "collaborator" ||
      isPlatformAdmin;

    if (session?.membershipResolutionStatus === "degraded_error") {
      return {
        session,
        identityError: session.membershipResolutionError || "membership_lookup_failed",
      };
    }

    // REGRA INVIOLÁVEL: O Workspace exige um negócio cadastrado.
    // Quem não possui loja/empresa não pode ver o workspace nem ferramentas operacionais.
    // É redirecionado imediatamente para o cadastro do seu negócio.
    if (!hasStore && session?.user) {
      throw redirect({ to: "/onboarding/empresa" });
    }

    return { session };
  },
  loader: async ({ context, location }) => {
    const requestedPath =
      location?.pathname && location.pathname.startsWith("/workspace")
        ? `${location.pathname}${location.searchStr || ""}`
        : "/workspace";
    try {
      const queryClient = (context as any)?.queryClient;
      let session: any = (context as any)?.session;
      if (!session) {
        try {
          session = await ensureWorkspaceSession(queryClient);
        } catch (e) {
          console.warn("[workspace layout] Erro ao carregar sessão:", e);
          session = null;
        }
      }

      if (!session?.user && typeof window !== "undefined") {
        try {
          const { getBrowserClient } = await import("@/lib/supabase");
          const client = getBrowserClient();
          let { data: { session: browserSession } } = await client.auth.getSession();
          if (!browserSession?.user) {
            const refreshRes = await client.auth.refreshSession().catch(() => null);
            if (refreshRes?.data?.session) {
              browserSession = refreshRes.data.session;
            }
          }
          if (browserSession?.user) {
            if (browserSession.access_token && browserSession.refresh_token) {
              await syncSessionToCookies({
                data: {
                  access_token: browserSession.access_token,
                  refresh_token: browserSession.refresh_token,
                },
              }).catch(() => null);
            }
            const retrySession = await getUserSession().catch(() => null);
            if (retrySession?.user) {
              session = retrySession;
            } else {
              session = buildFallbackClientSession(browserSession.user);
            }
          }
        } catch (browserAuthErr) {
          console.warn("[workspace layout] Falha no fallback de sessão client:", browserAuthErr);
        }
      }

      if (!session?.user) {
        if (typeof window !== "undefined") {
          let hasClientAuth = false;
          try {
            hasClientAuth =
              document.cookie.includes("waesy-auth-token") ||
              document.cookie.includes("-auth-token");
          } catch {}

          if (!hasClientAuth) {
            throw redirect({ to: "/entrar", search: { returnUrl: requestedPath } });
          }
        } else {
          let hasAnyAuthCookie = false;
          try {
            const { getRequestHeader } = await import("@tanstack/start-server-core");
            const raw = getRequestHeader("cookie") || "";
            hasAnyAuthCookie = raw.includes("waesy-auth-token") || raw.includes("-auth-token");
          } catch {}

          if (!hasAnyAuthCookie) {
            throw redirect({ to: "/entrar", search: { returnUrl: requestedPath } });
          }
        }
      }

      const isPlatformAdmin = isPlatformAdminUser(session);
      const hasStore =
        (session?.memberships && session.memberships.length > 0) ||
        Boolean(session?.store_id) ||
        session?.role === "store_owner" ||
        session?.role === "owner" ||
        session?.role === "admin" ||
        session?.role === "manager" ||
        session?.role === "seller" ||
        session?.role === "cashier" ||
        session?.role === "finance" ||
        session?.role === "content" ||
        session?.role === "stock" ||
        session?.role === "support" ||
        session?.role === "collaborator" ||
        isPlatformAdmin ||
        (context as any)?.needsClientHydration;

      if (session?.membershipResolutionStatus === "degraded_error") {
        return {
          session,
          onboardingData: null,
          ecosystemConfig: null,
          workspaceStore: null,
          identityError: session.membershipResolutionError || "membership_lookup_failed",
        };
      }

      if (!hasStore && session?.user) {
        throw redirect({ to: "/onboarding/empresa" });
      }

      const activeStoreIdFromSession =
        session?.store_id || session?.memberships?.[0]?.store_id || undefined;
      const [onboardingData, ecosystemConfig, workspaceStore] = await Promise.all([
        ensureWorkspaceOnboarding((context as any)?.queryClient),
        ensureWorkspaceEcosystem((context as any)?.queryClient),
        ensureWorkspaceStoreSettings((context as any)?.queryClient, activeStoreIdFromSession),
      ]);

      // Sincroniza auto-ocultação do supermódulo Ativação quando todas as etapas já atingiram 100%
      const stepsArr = Array.isArray((onboardingData as any)?.steps) ? (onboardingData as any).steps : [];
      const allStepsDone =
        stepsArr.length > 0 && stepsArr.every((s: any) => Boolean(s?.completed || s?.done));
      if (allStepsDone && session?.memberships && Array.isArray(session.memberships)) {
        const targetId = session.store_id || session.memberships[0]?.store_id;
        session = {
          ...session,
          memberships: session.memberships.map((m: any) =>
            m?.store_id === targetId
              ? {
                  ...m,
                  settings: {
                    ...(m.settings || {}),
                    onboarding_progress: 100,
                    onboarding_completed: true,
                  },
                }
              : m,
          ),
        };
      }

      return { session, onboardingData, ecosystemConfig, store: workspaceStore };
    } catch (err) {
      if (isRedirect(err)) throw err;
      console.error("[loader:workspace] Unhandled loader error:", err);
      return { session: null, onboardingData: { show: false, steps: [] }, ecosystemConfig: null, store: null };
    }
  },
  component: WorkspaceLayout,
  errorComponent: WorkspaceErrorComponent,
});

function WorkspaceErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  if (isRedirect(error)) {
    throw error;
  }

  const normalizedError = error instanceof Error ? error : new Error(String(error));

  useEffect(() => {
    if (!isRedirect(error)) {
      logSystemError({
        data: {
          severity: "ERROR",
          subsystem: "workspace_layout",
          route: typeof window !== "undefined" ? window.location.pathname : "/workspace",
          message: normalizedError.message || "Unknown workspace error",
          error_payload: { stack: normalizedError.stack },
        },
      }).catch(() => {});
    }
  }, [error, normalizedError.message, normalizedError.stack]);

  return (
    <div className="min-h-dvh flex items-center justify-center bg-background p-4 text-center">
      <div className="max-w-md w-full bg-card p-6 sm:p-8 rounded-lg border border-border/80 space-y-4">
        <div className="size-14 rounded-lg bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
          <AlertTriangle className="size-7" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-foreground">Erro no Workspace</h2>
          <p className="text-xs text-muted-foreground">
            Ocorreu uma instabilidade momentânea ao carregar os dados deste espaço de trabalho.
          </p>
        </div>

        {normalizedError.message && (
          <div className="p-3 bg-destructive/5 rounded-lg border border-destructive/20 text-left text-xs font-mono text-destructive space-y-1 max-h-40 overflow-y-auto no-scrollbar">
            <span className="font-bold block">Diagnóstico Técnico:</span>
            <span className="break-all">{normalizedError.message}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
          <Button
            onClick={() => {
              if (typeof window !== "undefined") window.location.reload();
              reset();
            }}
            className="w-full sm:w-auto min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <RefreshCw className="size-3.5" />
            <span>Recarregar Painel</span>
          </Button>
          <Button
            asChild
            variant="outline"
            className="w-full sm:w-auto min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <Link to="/workspace">
              <ArrowLeft className="size-3.5" />
              <span>Painel Geral</span>
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

function WorkspaceLayout() {
  const loaderData = Route.useLoaderData() as any;
  const search = (Route.useSearch?.() as { storeId?: string }) || {};
  const [activeSession, setActiveSession] = useState<any>(loaderData?.session || null);
  const [isHydratingAuth, setIsHydratingAuth] = useState(!loaderData?.session?.user);

  useEffect(() => {
    if (loaderData?.session?.user) {
      setActiveSession(loaderData.session);
      setIsHydratingAuth(false);
    }
  }, [loaderData?.session]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleBrandingUpdate = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (!detail) return;
      setActiveSession((prev: any) => {
        if (!prev || !Array.isArray(prev.memberships) || prev.memberships.length === 0) return prev;
        const targetStoreId = detail.storeId || prev.store_id;
        const updatedMemberships = prev.memberships.map((m: any) => {
          if (targetStoreId && m.store_id !== targetStoreId) return m;
          const nextSettings = {
            ...(m.settings || {}),
            ...(detail.logo_url !== undefined ? { logoUrl: detail.logo_url, logo_url: detail.logo_url } : {}),
            ...(detail.banner_url !== undefined ? { bannerUrl: detail.banner_url, banner_url: detail.banner_url } : {}),
            ...(detail.faviconUrl !== undefined ? { faviconUrl: detail.faviconUrl, favicon_url: detail.faviconUrl } : {}),
          };
          return {
            ...m,
            ...(detail.name !== undefined ? { name: detail.name } : {}),
            ...(detail.logo_url !== undefined ? { logo_url: detail.logo_url } : {}),
            ...(detail.city !== undefined ? { city: detail.city } : {}),
            ...(detail.state !== undefined ? { state: detail.state } : {}),
            settings: nextSettings,
          };
        });
        return { ...prev, memberships: updatedMemberships };
      });
    };
    const handleOnboardingUpdate = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (!detail) return;
      setActiveSession((prev: any) => {
        if (!prev || !Array.isArray(prev.memberships) || prev.memberships.length === 0) return prev;
        const targetStoreId = detail.storeId || prev.store_id;
        const updatedMemberships = prev.memberships.map((m: any) => {
          if (targetStoreId && m.store_id !== targetStoreId) return m;
          const nextSettings = {
            ...(m.settings || {}),
            ...(detail.onboardingCompleted !== undefined
              ? { onboarding_completed: Boolean(detail.onboardingCompleted) }
              : {}),
            ...(detail.onboardingDismissed !== undefined
              ? { onboarding_dismissed: Boolean(detail.onboardingDismissed) }
              : {}),
            ...(detail.onboardingProgress !== undefined
              ? { onboarding_progress: Number(detail.onboardingProgress) }
              : {}),
          };
          return {
            ...m,
            settings: nextSettings,
            ...(m.store
              ? {
                  store: {
                    ...m.store,
                    settings: {
                      ...(m.store.settings || {}),
                      ...nextSettings,
                    },
                  },
                }
              : {}),
          };
        });
        return { ...prev, memberships: updatedMemberships };
      });
    };
    window.addEventListener("waesy:store-branding-updated", handleBrandingUpdate);
    window.addEventListener("waesy:store-onboarding-updated", handleOnboardingUpdate);
    return () => {
      window.removeEventListener("waesy:store-branding-updated", handleBrandingUpdate);
      window.removeEventListener("waesy:store-onboarding-updated", handleOnboardingUpdate);
    };
  }, []);

  useEffect(() => {
    if (activeSession?.user) {
      setIsHydratingAuth(false);
      return;
    }

    let isMounted = true;

    async function hydrateClientSession() {
      try {
        const { getBrowserClient } = await import("@/lib/supabase");
        const client = getBrowserClient();
        let { data: { session: browserSession } } = await client.auth.getSession();

        if (!browserSession?.user) {
          const refreshRes = await client.auth.refreshSession().catch(() => null);
          if (refreshRes?.data?.session) {
            browserSession = refreshRes.data.session;
          }
        }

        if (browserSession?.user) {
          if (browserSession.access_token && browserSession.refresh_token) {
            await syncSessionToCookies({
              data: {
                access_token: browserSession.access_token,
                refresh_token: browserSession.refresh_token,
              },
            }).catch(() => null);
          }

          const retrySession = await getUserSession().catch(() => null);
          if (!isMounted) return;

          if (retrySession?.user) {
            setActiveSession(retrySession);
            setIsHydratingAuth(false);
            return;
          }

          setActiveSession(buildFallbackClientSession(browserSession.user));
          setIsHydratingAuth(false);
          return;
        }

        if (isMounted) {
          setIsHydratingAuth(false);
          window.location.href = "/entrar?returnUrl=" + encodeURIComponent(window.location.pathname + window.location.search);
        }
      } catch (err) {
        console.warn("[workspace layout] Erro ao recuperar sessão client:", err);
        if (isMounted) {
          setIsHydratingAuth(false);
          window.location.href = "/entrar?returnUrl=" + encodeURIComponent(window.location.pathname + window.location.search);
        }
      }
    }

    hydrateClientSession();

    return () => {
      isMounted = false;
    };
  }, [activeSession?.user]);

  if (loaderData?.identityError) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-background p-4 text-center">
        <div role="alert" className="max-w-md w-full bg-card p-6 sm:p-8 rounded-lg border border-border/80 space-y-4">
          <div className="size-14 rounded-lg bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
            <AlertTriangle className="size-7" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-foreground">Não foi possível verificar seu vínculo</h1>
            <p className="text-xs text-muted-foreground">
              Ocorreu uma falha ao consultar suas empresas no servidor. Sua conta não foi alterada e nenhuma nova empresa foi criada.
            </p>
            <p className="text-xs font-mono text-muted-foreground">
              Código: {String(loaderData.identityError)}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
            <Button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") window.location.reload();
              }}
              className="w-full sm:w-auto h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw className="size-4" />
              <span>Tentar novamente</span>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const session = activeSession;
  const onboardingData = loaderData?.onboardingData;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const routerSearchStr = useRouterState({ select: (s) => s.location.searchStr });
  const rawSearchStr =
    routerSearchStr ||
    (typeof window !== "undefined" ? window.location.search : "");
  const routeSearchParams = new URLSearchParams(rawSearchStr);
  const isBuilderEditorRoute =
    pathname.startsWith("/workspace/builder/") && pathname !== "/workspace/builder/";
  const isBuilderStudioDoc =
    (pathname === "/workspace/builder" || pathname === "/workspace/builder/") &&
    Boolean(routeSearchParams.get("doc"));
  const isBuilder = isBuilderEditorRoute || isBuilderStudioDoc;
  const isStudio = pathname.startsWith("/workspace/estudio") || pathname.startsWith("/workspace/marketing/studio");
  const isProposalStudio =
    pathname.startsWith("/workspace/turismo/propostas/") &&
    pathname !== "/workspace/turismo/propostas";
  const isVoucherStudio =
    pathname.startsWith("/workspace/turismo/vouchers/") &&
    pathname !== "/workspace/turismo/vouchers" &&
    pathname !== "/workspace/turismo/vouchers/";
  const viewModeParam = routeSearchParams.get("view");
  const isEmbeddedRequested = viewModeParam === "embedded" || viewModeParam === "sidebar";
  const isStandaloneRequested =
    viewModeParam === "standalone" || routeSearchParams.get("fullscreen") === "true";
  const isChatFullPage =
    pathname === "/workspace/atendimento/chat" ||
    pathname.startsWith("/workspace/atendimento/chat/");
  const isNativeFullPageChatOrCopilot =
    (isChatFullPage || pathname.startsWith("/workspace/copilot")) &&
    !isEmbeddedRequested;
  const isStandaloneVerticalApp =
    isNativeFullPageChatOrCopilot ||
    (isStandaloneRequested &&
      (pathname.startsWith("/workspace/pdv") ||
        pathname.startsWith("/workspace/pedidos/gestor")));
  const isAppStudio =
    (pathname === "/workspace/configuracoes/pwa" ||
      pathname.startsWith("/workspace/configuracoes/pwa/")) &&
    !isEmbeddedRequested;
  const isImmersiveEditor =
    isBuilder || isStudio || isProposalStudio || isVoucherStudio || isAppStudio || isStandaloneVerticalApp;

  const isPlatformAdmin = isPlatformAdminUser(session);

  const memberships = (session?.memberships as any[]) || [];
  const searchParams = new URLSearchParams(
    typeof window !== "undefined" ? window.location.search : "",
  );
  const queryStoreId = search?.storeId || searchParams.get("storeId");
  const isQueryStoreValid =
    queryStoreId && (isPlatformAdmin || memberships.some((m: any) => m.store_id === queryStoreId));
  const existingCookieTenant = typeof window !== "undefined" ? getClientActiveTenant() : null;
  const isExistingTenantValid =
    existingCookieTenant &&
    (isPlatformAdmin || memberships.some((m: any) => m.store_id === existingCookieTenant));

  const activeStoreId =
    (isQueryStoreValid ? queryStoreId : null) ||
    (isExistingTenantValid ? existingCookieTenant : null) ||
    session?.store_id ||
    memberships[0]?.store_id;

  useEffect(() => {
    if (typeof window !== "undefined" && activeStoreId) {
      setClientContextCookies({ context: "store", storeId: activeStoreId });
    }
  }, [activeStoreId]);

  const activeMembership =
    memberships.find((m: any) => m.store_id === activeStoreId) || memberships[0];
  const effectiveRole = (
    isPlatformAdmin ? "owner" : activeMembership?.role || session?.role || "collaborator"
  ).toLowerCase();

  // Aguarda hidratação client antes de avaliar papéis ou montar editores imersivos
  if (isHydratingAuth || !session?.user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="size-8 rounded-full border-2 border-primary border-t-transparent animate-spin motion-reduce:animate-none" />
          <p className="text-xs text-muted-foreground font-medium">Validando credenciais do Workspace...</p>
        </div>
      </div>
    );
  }

  const hasStore =
    (session?.memberships && session.memberships.length > 0) ||
    Boolean(session?.store_id) ||
    session?.role === "store_owner" ||
    session?.role === "owner" ||
    session?.role === "admin" ||
    session?.role === "manager" ||
    session?.role === "seller" ||
    session?.role === "cashier" ||
    session?.role === "finance" ||
    session?.role === "content" ||
    session?.role === "stock" ||
    session?.role === "support" ||
    session?.role === "collaborator" ||
    isPlatformAdmin;

  if (!hasStore) {
    return null;
  }

  const profileApproval = String(session?.profile?.approval_status || "approved");
  const membershipApproval = String(activeMembership?.approval_status || "approved");
  const isBlockedByMasterGovernance =
    !isPlatformAdmin &&
    (profileApproval !== "approved" ||
      (Boolean(activeMembership) &&
        !activeMembership?.is_platform_root &&
        (activeMembership?.is_active === false || membershipApproval !== "approved")));

  if (isBlockedByMasterGovernance) {
    return (
      <div className="min-h-dvh bg-background flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-border bg-card p-6 space-y-4">
          <div className="flex items-center gap-3">
            <AlertTriangle className="size-6 text-warning shrink-0" />
            <h1 className="text-base font-bold text-foreground">
              Acesso em Análise Master
            </h1>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {profileApproval !== "approved"
              ? `Sua conta está com status "${profileApproval}" e aguarda liberação do Admin Master Global.`
              : `A empresa "${activeMembership?.name || "selecionada"}" está com aprovação "${membershipApproval}" ou inativa pelo Admin Master.`}
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button
              asChild
              variant="outline"
              className="h-11 min-h-11 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Link to="/workspace/configuracoes/sessoes">Minhas Sessões</Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="h-11 min-h-11 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Link to="/auth/portal-selector">Voltar ao Portal</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const resolvedWorkspaceStore =
    (loaderData?.store && (!activeStoreId || loaderData.store.id === activeStoreId)
      ? loaderData.store
      : null) ||
    activeMembership?.store ||
    activeMembership ||
    loaderData?.store ||
    null;

  const subscriptionAccess = evaluateStoreSubscriptionAccess(resolvedWorkspaceStore);
  const isSubscriptionLockedHere =
    !isPlatformAdmin &&
    subscriptionAccess.isBlocked &&
    !isSubscriptionAllowedPath(pathname);

  if (isSubscriptionLockedHere) {
    return (
      <WorkspaceStoreProvider store={resolvedWorkspaceStore}>
        <SubscriptionLockScreen
          storeName={resolvedWorkspaceStore?.name || activeMembership?.name}
          evaluation={subscriptionAccess}
        />
      </WorkspaceStoreProvider>
    );
  }

  // Fullscreen Immersion Mode para o Construtor Visual (Wix/Framer), Estúdio, App Studio e Studio de Propostas
  if (isImmersiveEditor) {
    const IMMERSION_ALLOWED_ROLES = [
      "owner",
      "admin",
      "proprietario",
      "manager",
      "gerente",
      "content",
      "specialist",
      "profissional",
    ];
    if (!isStandaloneVerticalApp && !isPlatformAdmin && !IMMERSION_ALLOWED_ROLES.includes(effectiveRole)) {
      return (
        <div className="min-h-dvh bg-background flex items-center justify-center p-4">
          <WorkspaceAccessDenied
            role={effectiveRole}
            path={pathname}
            storeName={activeMembership?.name}
          />
        </div>
      );
    }

    const rawStoreEntity = activeMembership?.store || activeMembership;
    const verticalAccess = checkStoreVerticalAccess(rawStoreEntity, {
      host: typeof window !== "undefined" ? window.location.host : undefined,
      pathname,
      isPlatformAdmin,
    });
    if (!verticalAccess.allowed) {
      return (
        <div className="min-h-dvh flex items-center justify-center bg-background p-4">
          <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 sm:p-8 text-center space-y-4">
            <div className="size-12 rounded-xl bg-warning/15 text-warning-strong flex items-center justify-center mx-auto">
              <ShieldAlert className="size-6" />
            </div>
            <div className="space-y-2">
              <Badge variant="outline" className="text-2xs font-mono">
                {verticalAccess.storePlanLabel}
              </Badge>
              <h1 className="text-lg font-bold text-foreground">
                Plano não ativo em {verticalAccess.targetLabel}
              </h1>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {verticalAccess.reason}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
              <Button
                asChild
                variant="default"
                className="w-full sm:w-auto h-11 min-h-11 px-5 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <Link to="/workspace/configuracoes/planos">Ativar Waesy Pro</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="w-full sm:w-auto h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <Link to="/workspace">Ir para meu Painel</Link>
              </Button>
            </div>
          </div>
        </div>
      );
    }

    const disabledModuleKeys: string[] = Array.isArray(
      loaderData?.ecosystemConfig?.disabledModuleKeys,
    )
      ? loaderData.ecosystemConfig.disabledModuleKeys
      : [];
    const userDisabledModules: string[] = Array.isArray(session?.profile?.disabled_modules)
      ? session.profile.disabled_modules.map((k: unknown) => String(k).toLowerCase())
      : [];
    const globalDisabledSet = new Set([
      ...disabledModuleKeys.map((k) => String(k).toLowerCase()),
      ...userDisabledModules,
    ]);
    const immersiveModuleCandidates: string[] = [];
    if (verticalAccess.targetVertical && verticalAccess.targetVertical !== "all") {
      immersiveModuleCandidates.push(String(verticalAccess.targetVertical).toLowerCase());
    }
    if (isProposalStudio) {
      immersiveModuleCandidates.push("crm_turismo", "tourism-commercial");
    } else if (isVoucherStudio) {
      immersiveModuleCandidates.push("crm_turismo", "tourism-trips");
    } else if (isChatFullPage) {
      immersiveModuleCandidates.push("master-inbox");
    } else if (pathname.startsWith("/workspace/copilot")) {
      immersiveModuleCandidates.push("intelligence-squads", "squad_content");
    } else if (isStudio) {
      immersiveModuleCandidates.push("marketing-studio", "marketing_studio");
    } else if (isBuilder) {
      immersiveModuleCandidates.push("builder", "omnibuilder");
    } else if (isAppStudio) {
      immersiveModuleCandidates.push("pwa");
    } else if (isStandaloneVerticalApp && pathname.startsWith("/workspace/pdv")) {
      if (verticalAccess.targetVertical === "gastronomy") {
        immersiveModuleCandidates.push("kds_gastronomy", "gastro-orders");
      } else {
        immersiveModuleCandidates.push("pdv", "pdv_pos", "retail-sales");
      }
    } else if (isStandaloneVerticalApp && pathname.startsWith("/workspace/pedidos/gestor")) {
      immersiveModuleCandidates.push(
        verticalAccess.targetVertical === "gastronomy" ? "gastro-orders" : "retail-sales",
      );
    }

    if (
      !isPlatformAdmin &&
      immersiveModuleCandidates.some((key) => globalDisabledSet.has(key))
    ) {
      return (
        <div className="min-h-dvh bg-background flex items-center justify-center p-4">
          <WorkspaceAccessDenied
            role={effectiveRole}
            path={pathname}
            storeName={activeMembership?.name}
          />
        </div>
      );
    }

    if (isStandaloneVerticalApp) {
      return (
        <WorkspaceStoreProvider store={resolvedWorkspaceStore}>
          <div className="h-dvh w-full overflow-hidden flex flex-col bg-background text-foreground">
            <Outlet />
          </div>
        </WorkspaceStoreProvider>
      );
    }
    return (
      <WorkspaceStoreProvider store={resolvedWorkspaceStore}>
        <Outlet />
      </WorkspaceStoreProvider>
    );
  }

  return (
    <WorkspaceStoreProvider store={resolvedWorkspaceStore}>
      <WorkspaceShell
        session={session}
        disabledModuleKeys={loaderData?.ecosystemConfig?.disabledModuleKeys || []}
      >
        {isPlatformAdmin && subscriptionAccess.isBlocked && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 text-foreground min-w-0">
              <ShieldAlert className="size-4 text-destructive shrink-0" />
              <span>
                <strong>Visão Admin Master:</strong> este tenant está bloqueado para clientes ({subscriptionAccess.label}).{" "}
                {subscriptionAccess.reason || ""}
              </span>
            </div>
            <Link
              to="/workspace/configuracoes/planos"
              className="font-semibold text-destructive underline shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              Ver Plano
            </Link>
          </div>
        )}
        <Outlet />
      </WorkspaceShell>

      {onboardingData?.show && onboardingData.steps && onboardingData.steps.length > 0 && (
        <WelcomeOnboardingModal initialSteps={onboardingData.steps} />
      )}
    </WorkspaceStoreProvider>
  );
}
