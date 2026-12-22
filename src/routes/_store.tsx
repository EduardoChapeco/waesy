import { createFileRoute, Outlet, isRedirect } from "@tanstack/react-router";
import { getNavigationMenus, getPublicStoreSettings } from "@/services/cms.functions";
import { getPublicBrandSettings } from "@/services/master.functions";
import { getHostVerticalSubsystemLandingFn } from "@/services/vertical-landings.functions";
import { getCart, getGlobalCarts } from "@/services/cart.functions";
import { getActiveGlobalPopups } from "@/services/builder.functions";
import { getUserSession, syncSessionToCookies } from "@/services/auth.functions";
import { getBrowserClient } from "@/lib/supabase";
import { useEffect, useState } from "react";

import { AppShell } from "@/components/shell/app-shell";
import { GlobalPopupRenderer } from "@/components/commerce/global-popup-renderer";
import { CartProvider, useCartContext } from "@/lib/cart-context";
import { getClientActiveContext, setClientContextCookies } from "@/lib/context-auth";
import { ErrorState, UnconfiguredState } from "@/components/state/states";
import { StoreAnalyticsInjector } from "@/components/analytics/StoreAnalyticsInjector";
import { logSystemError } from "@/services/telemetry.functions";

function traceLayoutQuery<T>(
  contractName: string,
  promise: Promise<T>,
  fallback: T,
  errors: Array<{ contract: string; message: string }>,
): Promise<T> {
  return promise.catch((err: any) => {
    const message = err instanceof Error ? err.message : String(err || "Unknown layout error");
    errors.push({ contract: contractName, message });
    console.error(`[loader:_store] Falha em ${contractName}:`, message);
    return fallback;
  });
}

export const Route = createFileRoute("/_store")({
  staleTime: 15_000,
 loader: async () => {
 const loaderErrors: Array<{ contract: string; message: string }> = [];
 try {
 const [menusRes, storeRes, brandRes, carts, globalCarts, popupsRes, sessionRes, hostVerticalRes] = await Promise.all([
 traceLayoutQuery("cms.getNavigationMenus", getNavigationMenus(), [], loaderErrors),
 traceLayoutQuery("cms.getPublicStoreSettings", getPublicStoreSettings(), null, loaderErrors),
 traceLayoutQuery("master.getPublicBrandSettings", getPublicBrandSettings(), null, loaderErrors),
 traceLayoutQuery("cart.getCart", getCart(), null, loaderErrors),
 traceLayoutQuery("cart.getGlobalCarts", getGlobalCarts(), [], loaderErrors),
 traceLayoutQuery("builder.getActiveGlobalPopups", getActiveGlobalPopups(), [], loaderErrors),
 traceLayoutQuery("auth.getUserSession", getUserSession(), null, loaderErrors),
 traceLayoutQuery("vertical.getHostVerticalSubsystemLandingFn", getHostVerticalSubsystemLandingFn(), null, loaderErrors),
 ]);
 if (loaderErrors.length > 0) {
 logSystemError({
 data: {
 severity: "WARN",
 subsystem: "store_layout_loader",
 route: "/_store",
 message: `${loaderErrors.length} contrato(s) degradado(s) no layout raiz`,
 error_payload: {
 page_url: "/_store",
 contract_name: loaderErrors.reduce<string[]>((acc, e) => {
 acc.push(e.contract);
 return acc;
 }, []).join(","),
 failures: loaderErrors,
 },
 },
 }).catch(() => {});
 }
  // Zero-Trust Civil Root para SSR da Vitrine Pública:
  // A vitrine pública opera sob identidade civil pessoal, impedindo vazamento de store_id residual
  const sanitizedSession = sessionRes
    ? { ...sessionRes, store_id: null }
    : null;
 return {
 menus: menusRes || [],
 store: storeRes || null,
 brand: brandRes || null,
 carts,
 globalCarts: globalCarts || [],
 popups: popupsRes || [],
 session: sanitizedSession,
 hostVertical: hostVerticalRes || null,
 loaderErrors,
 };
 } catch (err: any) {
 const message = err instanceof Error ? err.message : String(err || "Unknown layout failure");
 console.error("[loader:_store] Unhandled layout loader error:", err);
 logSystemError({
 data: {
 severity: "ERROR",
 subsystem: "store_layout_loader",
 route: "/_store",
 message,
 error_payload: { page_url: "/_store", contract_name: "_store.loader" },
 },
 }).catch(() => {});
 return {
 menus: [],
 store: null,
 brand: null,
 carts: null,
 globalCarts: [],
 popups: [],
 session: null,
 hostVertical: null,
 loaderErrors: [{ contract: "_store.loader", message }],
 };
 }
 },
 component: StoreLayout,
 errorComponent: StoreRouteError,
});

function StoreRouteError({ error }: { error: unknown }) {
 if (isRedirect(error)) {
 throw error;
 }

 const normalizedError = error instanceof Error ? error : new Error(String(error));
 const message = normalizedError.message;
 const isUnconfigured = message.includes("Supabase not configured");

 if (isUnconfigured) {
 return (
 <div className="mx-auto max-w-xl px-4 py-20">
 <UnconfiguredState title="Loja em configuração" />
 </div>
 );
 }

 return (
 <div className="mx-auto max-w-md px-4 py-20 text-center space-y-5">
 <div className="size-14 rounded-lg bg-destructive/10 border border-destructive/20 flex items-center justify-center text-destructive mx-auto">
 <span className="text-xl font-bold">!</span>
 </div>
 <div className="space-y-2">
 <h2 className="text-lg font-bold text-foreground">Não foi possível carregar a página</h2>
 <p className="text-xs text-muted-foreground">
 Ocorreu uma instabilidade temporária ao carregar as informações desta seção.
 </p>
 </div>

 {/* Caixa de Diagnóstico Transparente BigTech */}
 {normalizedError.message && (
 <div className="p-3 rounded-lg bg-destructive/5 border border-destructive/20 text-left text-xs font-mono text-destructive break-all max-h-32 overflow-y-auto">
 <span className="font-bold block mb-1">Diagnóstico Técnico:</span>
 {normalizedError.message}
 </div>
 )}

 <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
 <button
 onClick={() => {
 if (typeof window !== "undefined") window.location.reload();
 }}
 className="w-full sm:w-auto h-10 px-5 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0"
 >
 Tentar novamente
 </button>
 <a
 href="/"
 className="w-full sm:w-auto h-10 px-5 rounded-lg text-xs font-semibold border border-border hover:bg-muted flex items-center justify-center text-foreground transition-colors min-h-11 sm:min-h-0"
 >
 Voltar ao início
 </a>
 <a
 href="/workspace"
 className="w-full sm:w-auto h-10 px-5 rounded-lg text-xs font-semibold bg-muted hover:bg-muted/80 flex items-center justify-center text-foreground transition-colors min-h-11 sm:min-h-0"
 >
 Entrar no Workspace
 </a>
 </div>
 </div>
 );
}

function StoreLayout() {
 const { store, brand, carts, globalCarts, popups, session, hostVertical } = ((Route.useLoaderData?.() as any) || {});
 const { initCart } = useCartContext();
 const [activeSession, setActiveSession] = useState<any>(session || null);

 useEffect(() => {
   setActiveSession(session || null);
 }, [session]);

 useEffect(() => {
   if (typeof window === "undefined") return;
   let mounted = true;
   const supabase = getBrowserClient();

   const hydrateClientSession = async () => {
     try {
       const { data } = await supabase.auth.getSession();
       if (!mounted) return;
       if (data?.session?.access_token && data?.session?.refresh_token) {
         if (!session?.id && !session?.user?.id) {
           await syncSessionToCookies({
             data: {
               access_token: data.session.access_token,
               refresh_token: data.session.refresh_token,
             },
           }).catch(() => null);
           const refreshed = await getUserSession().catch(() => null);
           if (mounted && refreshed) {
             setActiveSession({ ...refreshed, store_id: null });
           }
         }
       } else if (session?.id || session?.user?.id) {
         // Se o browser client não possui sessão ativa nem cookie válido, revalida
         const refreshed = await getUserSession().catch(() => null);
         if (mounted) {
           setActiveSession(refreshed ? { ...refreshed, store_id: null } : null);
         }
       }
     } catch {
       // Ignorado em falha transitória
     }
   };

   hydrateClientSession();

   const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, authSession) => {
     if (!mounted) return;
     if (event === "SIGNED_OUT") {
       setActiveSession(null);
     } else if (
       (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") &&
       authSession?.access_token
     ) {
       const refreshed = await getUserSession().catch(() => null);
       if (mounted && refreshed) {
         setActiveSession({ ...refreshed, store_id: null });
       }
     }
   });

   return () => {
     mounted = false;
     subscription.unsubscribe();
   };
 }, [session]);

 useEffect(() => {
 initCart(carts, globalCarts);
 }, [carts, globalCarts, initCart]);

  // Zero-Trust Civil Root na Vitrine Pública (DEC-206):
  // A vitrine pública opera sob identidade civil pessoal na camada SSR.
  // Se o app foi iniciado como PWA exclusivo do Workspace ou conta de staff corporativo, redireciona direto para /workspace.
  useEffect(() => {
    if (typeof window !== "undefined") {
      const path = window.location.pathname || "/";
      const search = window.location.search || "";
      const isWorkspacePwa =
        search.includes("pwa=workspace") ||
        window.document.cookie.includes("waesy_pwa_mode=workspace") ||
        Boolean(activeSession?.user?.user_metadata?.is_staff_account);

      const isAllowedInWorkspacePwa =
        path.startsWith("/entrar") ||
        path.startsWith("/painel") ||
        path.startsWith("/workspace") ||
        path.startsWith("/termos") ||
        path.startsWith("/privacidade") ||
        path.startsWith("/ajuda") ||
        path.startsWith("/app/") ||
        path.startsWith("/perfil-da-loja") ||
        path.startsWith("/sistemas");

      const isPublicVerticalLanding = Boolean(hostVertical?.landing && path === "/");

      if (isWorkspacePwa && !isAllowedInWorkspacePwa && !isPublicVerticalLanding) {
        window.location.replace("/workspace");
        return;
      }

      if (path.startsWith("/entrar") || path.startsWith("/painel") || path.startsWith("/workspace")) {
        return;
      }

      const activeCtx = getClientActiveContext();
      if (!activeCtx && (!activeSession?.memberships || activeSession.memberships.length === 0)) {
        window.document.cookie =
          "waesy_active_context=civil; path=/; max-age=31536000; SameSite=Lax";
      }
    }
  }, [activeSession]);

 const storeData = store?.data || store;
 const isExplicitPublicStore = Boolean(storeData?.resolved_by_host && !storeData?.is_platform_root);
 const scopedStoreData = isExplicitPublicStore ? storeData : null;
 const verticalLanding = hostVertical?.landing || null;
 const storeName = verticalLanding?.display_name || brand?.platform_name || scopedStoreData?.name || "Waesy Local Marketplace";
 const logoUrl =
 brand?.logo_url ||
 scopedStoreData?.logoUrl ||
 scopedStoreData?.settings?.logoUrl ||
 scopedStoreData?.settings?.logo_url;
 const baseUrl = typeof window !== "undefined" ? window.location.origin : "https://waesy.com.br";

 // JSON-LD Structured Data (Organization + WebSite with SearchAction — Ora Checks #5, #16, #18)
 const contactPhone = brand?.support_whatsapp || storeData?.contactPhone || storeData?.phone || "+55-49-3621-0000";
 const contactEmail = brand?.support_email || storeData?.email || "contato@waesy.com.br";
 const orgDescription =
   brand?.seo_description ||
   storeData?.seo_description ||
   storeData?.description ||
   "Waesy Local Marketplace — Ecossistema operacional integrado de comércio local, serviços, classificados, portal de notícias, diretório empresarial com CNPJ verificado e agentes WebMCP.";
 const jsonLd = {
 "@context": "https://schema.org",
 "@graph": [
 {
 "@type": "Organization",
 "@id": `${baseUrl}/#organization`,
 name: storeName,
 alternateName: ["Waesy", "Waesy Local Marketplace"],
 description: orgDescription,
 url: baseUrl,
 logo: logoUrl || `${baseUrl}/pwa-512x512.png`,
 email: contactEmail,
 telephone: contactPhone,
 address: {
 "@type": "PostalAddress",
 streetAddress: storeData?.address || "Centro Comercial Regional",
 addressLocality: storeData?.city || "São Miguel do Oeste",
 addressRegion: storeData?.state || "SC",
 postalCode: storeData?.postal_code || "89900-000",
 addressCountry: "BR",
 },
 contactPoint: [
 {
 "@type": "ContactPoint",
 telephone: contactPhone,
 email: contactEmail,
 contactType: "customer service",
 areaServed: "BR",
 availableLanguage: ["Portuguese", "English"],
 },
 ],
 sameAs: [
 `${baseUrl}/about`,
 `${baseUrl}/developers`,
 `${baseUrl}/docs`,
 `${baseUrl}/llms.txt`,
 ],
 },
 {
 "@type": "WebSite",
 "@id": `${baseUrl}/#website`,
 url: baseUrl,
 name: storeName,
 description: orgDescription,
 inLanguage: "pt-BR",
 publisher: { "@id": `${baseUrl}/#organization` },
 potentialAction: {
 "@type": "SearchAction",
 target: {
 "@type": "EntryPoint",
 urlTemplate: `${baseUrl}/buscar?q={search_term_string}`,
 },
 "query-input": "required name=search_term_string",
 },
 },
 ],
 };

 const brandSettings = {
 logo_url: verticalLanding?.logo_url || brand?.logo_url || scopedStoreData?.logoUrl || scopedStoreData?.settings?.logoUrl || null,
 favicon_url: brand?.favicon_url || scopedStoreData?.faviconUrl || scopedStoreData?.settings?.faviconUrl || null,
 show_logo: brand?.show_logo !== false && (scopedStoreData ? scopedStoreData?.settings?.show_logo !== false : true),
 show_name: brand?.show_name !== false && (scopedStoreData ? scopedStoreData?.settings?.show_name !== false : true),
 platform_name: verticalLanding?.display_name || brand?.platform_name || scopedStoreData?.name || "Waesy",
 root_experience_mode: verticalLanding ? "landing_vendas" : (brand?.root_experience_mode || "landing_vendas"),
 };

  // FASE 1 (V99): isMarketingLanding removido — a LP de captação
  // está em /cadastroantecipado com wrapper full-screen próprio.
  // A rota / agora é sempre a Vitrine canônica dentro do AppShell.

  return (
    <AppShell session={activeSession} brandSettings={brandSettings}>
      <StoreAnalyticsInjector storeId={scopedStoreData?.id || null} storeSettings={scopedStoreData?.settings} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026") }}
      />
      <Outlet />
      <GlobalPopupRenderer popups={popups} />
    </AppShell>
  );
}
