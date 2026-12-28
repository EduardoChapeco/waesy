import { createFileRoute, redirect, isRedirect } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { getUserSession } from "@/services/auth.functions";
import { getPublicBrandSettings } from "@/services/master.functions";
import { normalizeInternalReturnPath } from "@/lib/return-path";
import { StepByStepAuthPage } from "@/components/auth/step-by-step-auth-page";

export const Route = createFileRoute("/_store/entrar")({
  head: () => ({
    meta: [{ title: "Acessar Conta — Waesy" }],
  }),
  validateSearch: (search: Record<string, unknown>): { returnUrl?: string; error?: string; staffToken?: string; storeId?: string } => ({
    returnUrl: typeof search.returnUrl === "string" ? search.returnUrl : undefined,
    error: typeof search.error === "string" ? search.error : undefined,
    staffToken: typeof search.staffToken === "string" ? search.staffToken : undefined,
    storeId: typeof search.storeId === "string" ? search.storeId : undefined,
  }),
  loader: async ({ search }: any) => {
    try {
      const session = await getUserSession();
      if (session?.id) {
        if (search?.staffToken) {
          try {
            const { redeemStaffMagicLinkForAuthenticatedUser } = await import("@/services/staff-magic-link.functions");
            await redeemStaffMagicLinkForAuthenticatedUser({
              data: { token: search.staffToken, expectedStoreId: search.storeId },
            });
            throw redirect({ to: "/workspace" });
          } catch (staffErr: any) {
            if (isRedirect(staffErr)) throw staffErr;
          }
        }
        const returnUrl = normalizeInternalReturnPath(search?.returnUrl, "");
        const role = String(session?.role || session?.user?.app_metadata?.role || "").toLowerCase();
        const isMaster = Boolean(
          session?.isMaster ||
          session?.isPlatformAdmin ||
          session?.user?.app_metadata?.is_master ||
          role === "platform_admin" ||
          role === "master" ||
          role === "admin_master" ||
          role === "superadmin"
        );

        if (returnUrl && returnUrl !== "/entrar") {
          if (returnUrl.startsWith("/admin-master")) {
            if (isMaster) {
              throw redirect({ to: "/admin-master" });
            }
          } else {
            throw redirect({ to: returnUrl as any });
          }
        }
        const { getRequestHostFn } = await import("@/services/identity.functions");
        const effectiveHost =
          typeof window !== "undefined"
            ? window.location.host
            : await getRequestHostFn().catch(() => "");
        const hostSubId = effectiveHost
          ? (await import("@/lib/vertical-subsystems")).resolveSubsystemFromHost(effectiveHost)?.id
          : undefined;
        if (hostSubId === "admin" && isMaster) {
          throw redirect({ to: "/admin-master" });
        }
        const isDedicatedPortal = Boolean(
          hostSubId && hostSubId !== "waesy" && hostSubId !== "explorer" && hostSubId !== "admin",
        );
        const onboardingTarget = isDedicatedPortal ? `/onboarding/empresa?vertical=${hostSubId}` : "/";
        const membershipsCount = Array.isArray((session as any)?.memberships)
          ? (session as any).memberships.length
          : session?.store_id
            ? 1
            : 0;

        if (membershipsCount > 1) {
          throw redirect({ to: "/auth/portal-selector" });
        }
        if (membershipsCount === 1) {
          throw redirect({ to: "/workspace" });
        }
        if (isMaster) {
          throw redirect({ to: isDedicatedPortal ? "/workspace" : "/admin-master" });
        }
        throw redirect({ to: onboardingTarget as any });
      }
    } catch (e: any) {
      if (isRedirect(e)) {
        throw e;
      }
    }
    try {
      const brand = await getPublicBrandSettings();
      return { brand };
    } catch {
      return { brand: null };
    }
  },
  component: EntrarRouteWrapper,
});

function EntrarRouteWrapper() {
  const { brand } = (Route.useLoaderData?.() as any) || {};
  const search = Route.useSearch();
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [showPwaBanner, setShowPwaBanner] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      Boolean((window.navigator as any)?.standalone);
    if (isStandalone) return;

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
      setShowPwaBanner(true);
    };

    const handleAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setShowPwaBanner(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  return (
    <StepByStepAuthPage
      brand={brand}
      search={search}
      deferredInstallPrompt={deferredInstallPrompt}
      showPwaBanner={showPwaBanner}
      onDismissPwaBanner={() => {
        setDeferredInstallPrompt(null);
        setShowPwaBanner(false);
      }}
    />
  );
}

