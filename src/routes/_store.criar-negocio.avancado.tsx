import { createFileRoute, redirect, isRedirect } from "@tanstack/react-router";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { Badge } from "@/components/ui/badge";
import { setTenantContext } from "@/services/identity.functions";
import { getUserSession } from "@/services/auth.functions";
import { getPublicLogisticsPresentation } from "@/services/master.functions";
import { FastCompanyOnboarding } from "@/components/onboarding/fast-company-onboarding";
import { setClientContextCookies } from "@/lib/context-auth";

export const Route = createFileRoute("/_store/criar-negocio/avancado")({
 head: () => ({ meta: [{ title: "Cadastrar Novo Negócio | Waesy" }] }),
 validateSearch: (search: Record<string, unknown>): { segment?: string } => {
 return {
 segment: (search.segment as string) || undefined,
 };
 },
 beforeLoad: async ({ location }) => {
 let session: any = null;
 try {
 session = await getUserSession();
 } catch {
 session = null;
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
      console.error("[loader:_store.criar-negocio.avancado] Unhandled loader error:", err);
      return { logisticsInfo: null, session: null };
    }
  },
 component: UnifiedCriarNegocioAvancadoView,
});

function UnifiedCriarNegocioAvancadoView() {
  const { session = null } = (Route.useLoaderData() as any) || {};
  const search = Route.useSearch();

  return (
    <div className="min-h-dvh w-full bg-background text-foreground">
      <header className="sticky top-0 z-30 w-full border-b border-border/60 bg-background/95 backdrop-blur-sm">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <NativeBackButton
            fallbackHref={session?.memberships && session.memberships.length > 0 ? "/workspace" : "/"}
          />
          <Badge variant="secondary" className="text-2xs font-semibold shrink-0">
            Onboarding Guiado · 5 Etapas
          </Badge>
        </div>
      </header>
      <div className="w-full max-w-6xl mx-auto px-0 sm:px-6 py-4 sm:py-8 pb-32 pb-safe space-y-6 animate-in fade-in duration-200">
        <FastCompanyOnboarding
          userId={session?.user?.id}
          initialSegment={search?.segment || undefined}
          initialPhone={session?.profile?.phone || undefined}
          initialEmail={session?.user?.email || undefined}
          onSuccess={async (storeId) => {
            setClientContextCookies({ context: "store", storeId });
            await setTenantContext({ data: { store_id: storeId } }).catch(() => null);
            window.location.href = `/workspace/onboarding?storeId=${storeId}`;
          }}
        />
      </div>
    </div>
  );
}

