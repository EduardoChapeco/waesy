import { createFileRoute, Outlet, redirect, isRedirect, useChildMatches } from "@tanstack/react-router";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { Badge } from "@/components/ui/badge";
import { setTenantContext } from "@/services/identity.functions";
import { getUserSession, syncSessionToCookies } from "@/services/auth.functions";
import { getBrowserClient } from "@/lib/supabase";
import { getPublicLogisticsPresentation } from "@/services/master.functions";
import { FastCompanyOnboarding } from "@/components/onboarding/fast-company-onboarding";
import { setClientContextCookies } from "@/lib/context-auth";

export const Route = createFileRoute("/_store/criar-negocio")({
 head: () => ({ meta: [{ title: "Cadastrar Novo Negócio | Waesy" }] }),
 validateSearch: (
   search: Record<string, unknown>,
 ): { segment?: string; vertical?: string; sku?: string; modo?: "expresso" | "avancado" } => {
 return {
 segment: (search.segment as string) || undefined,
 vertical: (search.vertical as string) || undefined,
 sku: (search.sku as string) || undefined,
 modo: (search.modo as "expresso" | "avancado") || "expresso",
 };
 },
 beforeLoad: async ({ location }) => {
 let session: any = null;
 try {
 session = await getUserSession();
 } catch {
 session = null;
 }

 if (!session?.user && typeof window !== "undefined") {
   try {
     const supabase = getBrowserClient();
     const { data } = await supabase.auth.getSession();
     if (data?.session?.access_token && data?.session?.refresh_token) {
       await syncSessionToCookies({
         data: {
           access_token: data.session.access_token,
           refresh_token: data.session.refresh_token,
         },
       }).catch(() => null);
       session = await getUserSession().catch(() => null);
     }
   } catch {
     // Fallback silencioso
   }
 }

 if (!session?.user) {
 throw redirect({
 to: "/entrar",
 search: { returnUrl: location.pathname + location.searchStr },
 });
 }
 return { session };
 },
 loader: async ({ location }) => {
   try {
 let session: any = null;
 try {
 session = await getUserSession();
 } catch {
 session = null;
 }

 if (!session?.user && typeof window !== "undefined") {
   try {
     const supabase = getBrowserClient();
     const { data } = await supabase.auth.getSession();
     if (data?.session?.access_token && data?.session?.refresh_token) {
       await syncSessionToCookies({
         data: {
           access_token: data.session.access_token,
           refresh_token: data.session.refresh_token,
         },
       }).catch(() => null);
       session = await getUserSession().catch(() => null);
     }
   } catch {
     // Fallback silencioso
   }
 }

 if (!session?.user) {
 throw redirect({
 to: "/entrar",
 search: { returnUrl: location.pathname + location.searchStr },
 });
 }

 const logisticsInfo = await getPublicLogisticsPresentation().catch(() => null);
 return { logisticsInfo, session };
    } catch (err) {
      if (isRedirect(err)) throw err;
      console.error("[loader:_store.criar-negocio] Unhandled loader error:", err);
      return { logisticsInfo: null, session: null };
    }
  },
 component: CriarNegocioRouteSwitch,
});

function CriarNegocioRouteSwitch() {
  const childMatches = useChildMatches();
  if (childMatches.length > 0) {
    return <Outlet />;
  }
  return <UnifiedCriarNegocioView />;
}

function UnifiedCriarNegocioView() {
  const { session = null } = (Route.useLoaderData() as any) || {};
  const search = Route.useSearch();
  const pendingVertical = (() => {
    if (search?.vertical || search?.segment || search?.sku) {
      return {
        vertical: search.vertical,
        segment: search.segment,
        sku: search.sku,
      };
    }
    if (typeof window !== "undefined") {
      try {
        const raw = sessionStorage.getItem("waesy_pending_vertical_onboarding");
        if (raw) return JSON.parse(raw) as { vertical?: string; segment?: string; sku?: string };
      } catch {}
    }
    return {};
  })();
  const initialSegment = search?.segment || (pendingVertical as any)?.niche || pendingVertical?.segment || "";

  return (
    <div className="min-h-dvh w-full bg-background text-foreground">
      <header className="sticky top-0 z-30 w-full border-b border-border/60 bg-background/95 backdrop-blur-sm">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <NativeBackButton
              fallbackHref={session?.memberships && session.memberships.length > 0 ? "/workspace" : "/"}
            />
            {pendingVertical?.vertical && (
              <Badge
                variant="outline"
                className="hidden sm:inline-flex text-xs font-semibold capitalize rounded-xl border-primary/30 text-primary bg-primary/5"
              >
                Vertical {pendingVertical.vertical}
              </Badge>
            )}
          </div>
          <Badge variant="secondary" className="text-2xs font-semibold shrink-0">
            Onboarding Guiado · 5 Etapas
          </Badge>
        </div>
      </header>

      <div className="w-full max-w-6xl mx-auto px-0 sm:px-6 py-4 sm:py-8 pb-32 pb-safe space-y-6 animate-in fade-in duration-200">
        <FastCompanyOnboarding
          userId={session?.user?.id}
          initialVertical={search.vertical || pendingVertical.vertical}
          initialSegment={initialSegment || undefined}
          initialSku={search.sku || pendingVertical.sku}
          initialPhone={session?.profile?.phone || undefined}
          initialEmail={session?.user?.email || undefined}
          onSuccess={async (storeId) => {
            if (typeof window !== "undefined") {
              try {
                sessionStorage.removeItem("waesy_pending_vertical_onboarding");
              } catch {}
            }
            setClientContextCookies({ context: "store", storeId });
            await setTenantContext({ data: { store_id: storeId } }).catch((err) => {
              console.warn("[criar-negocio] Falha não bloqueante ao sincronizar tenant SSR:", err);
            });
            window.location.href = `/workspace/onboarding?storeId=${storeId}`;
          }}
        />
      </div>
    </div>
  );
}

