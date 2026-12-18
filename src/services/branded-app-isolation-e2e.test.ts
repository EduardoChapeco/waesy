import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, search, children, ...rest }: any) => {
    let href = typeof to === "string" ? to : "/";
    if (params && typeof params === "object") {
      for (const [k, v] of Object.entries(params)) {
        href = href.replace(`$${k}`, encodeURIComponent(String(v)));
      }
    }
    if (search && typeof search === "object") {
      const qs = new URLSearchParams(
        Object.entries(search).map(([k, v]) => [k, String(v)]),
      ).toString();
      if (qs) href = `${href}${href.includes("?") ? "&" : "?"}${qs}`;
    }
    return React.createElement("a", { href, ...rest }, children);
  },
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: "/", search: "" }),
  useRouter: () => ({ navigate: () => {}, invalidate: async () => {} }),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: () => ({
      handler: (fn: any) => async (args: any) => fn(args || {}),
    }),
    handler: (fn: any) => async (args: any) => fn(args || {}),
  }),
}));

import {
  buildCustomDomainLookupVariants,
  isTenantCustomDomainCandidate,
  normalizeIncomingHost,
  resolveCustomDomainRewritePath,
} from "@/lib/custom-domain-routing";
import {
  isBrandedAppSafeOmniBlock,
  sanitizeBrandedAppHref,
} from "@/lib/branded-app-links";
import { BrandedAppScopeProvider } from "@/lib/branded-app-scope-context";
import { doesSectionMatchCity } from "@/components/branded-app/app-sections-renderer";
import { BannerHeroCarousel } from "@/components/commerce/banner-hero-carousel";
import { OmniPageRenderer } from "@/components/builder/OmniPageRenderer";
import { summarizeRoomOccupancies } from "@/components/tourism/tourism-multi-room-picker";
import { resolveBrandedAppPortalIdentity } from "@/services/branded-app-portal-actions.functions";

describe("WAVE 1 Verification — Custom Domain Edge/SSR & Zero Marketplace Escapes", () => {
  it("W1-01: src/server.ts resolve domínio próprio de lojista antes do roteamento Waesy Marketplace", () => {
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), "src/server.ts"), "utf8");
    expect(serverSrc).toContain("resolveCustomDomainAppRequest");
  });

  it("W1-02: manifest.json adapta start_url para '/' em custom domain sem vazar '/app/:slug'", () => {
    const manifestSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/api.pwa.manifest[.]json.ts"),
      "utf8",
    );
    expect(manifestSrc).toContain("isCustomDomainHost");
    expect(manifestSrc).toMatch(/isCustomDomainHost[\s\S]*["'`]\/\?source=pwa["'`]/);
  });

  it("W1-03: todas as superfícies públicas de BrandedApp, rotas /app/* e serviços branded-app* nunca renderizam links/navegações para rotas globais da Waesy (/checkout, /workspace, /conta, /_store)", () => {
    const brandedAppDir = path.resolve(process.cwd(), "src/components/branded-app");
    const collectPublicTsxFiles = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const results: string[] = [];
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "studio") continue; // Studio panels live inside /workspace/configuracoes/pwa
          results.push(...collectPublicTsxFiles(fullPath));
        } else if (entry.name.endsWith(".tsx") && entry.name !== "branded-app-workspace-editor.tsx") {
          results.push(fullPath);
        }
      }
      return results;
    };

    const publicFiles = [
      ...collectPublicTsxFiles(brandedAppDir),
      path.resolve(process.cwd(), "src/routes/app.$slug.tsx"),
      path.resolve(process.cwd(), "src/routes/app.preview.$slug.tsx"),
      path.resolve(process.cwd(), "src/services/branded-app.functions.ts"),
      path.resolve(process.cwd(), "src/services/branded-app-portal-actions.functions.ts"),
      path.resolve(process.cwd(), "src/lib/branded-app-niche-taxonomy.ts"),
      path.resolve(process.cwd(), "src/lib/branded-app-links.ts"),
    ];

    expect(publicFiles.length).toBeGreaterThanOrEqual(18);

    const leakPatterns = [
      /(?:to|href)\s*=\s*["'`]\/(?:checkout|workspace|conta|_store|mercado|entrar|loja|produto|turismo|evento|classificados)(?:\/|["'`?])/,
      /navigate\s*\(\s*\{\s*to:\s*["'`]\/(?:checkout|workspace|conta|_store|mercado|entrar|loja|produto|turismo|evento|classificados)/,
      /window\.location(?:\.href)?\s*=\s*["'`]\/(?:checkout|workspace|conta|_store|mercado|entrar|loja|produto|turismo|evento|classificados)/,
    ];

    for (const filePath of publicFiles) {
      const content = fs.readFileSync(filePath, "utf8");
      for (const pattern of leakPatterns) {
        expect(content, `Leak detected in ${path.relative(process.cwd(), filePath)}`).not.toMatch(pattern);
      }
    }
  });

  it("W1-04 (Positivo + Negativo): normalização de domínio próprio aceita tenant domains e bloqueia Waesy/SaaS/localhost", () => {
    expect(normalizeIncomingHost("HTTPS://App.ExcelenciaTour.com.br:443/")).toBe(
      "app.excelenciatour.com.br",
    );
    expect(isTenantCustomDomainCandidate("app.excelenciatour.com.br")).toBe(true);
    expect(isTenantCustomDomainCandidate("excelenciatour.com.br")).toBe(true);
    expect(buildCustomDomainLookupVariants("www.excelenciatour.com.br")).toEqual([
      "www.excelenciatour.com.br",
      "excelenciatour.com.br",
    ]);

    // Negativos: nunca capturar Waesy core, subdomínios SaaS nem localhost
    expect(isTenantCustomDomainCandidate("waesy.com.br")).toBe(false);
    expect(isTenantCustomDomainCandidate("loja.waesy.com.br")).toBe(false);
    expect(isTenantCustomDomainCandidate("studio.waesy.com.br")).toBe(false);
    expect(isTenantCustomDomainCandidate("turis.com.br")).toBe(false);
    expect(isTenantCustomDomainCandidate("localhost:3000")).toBe(false);
    expect(isTenantCustomDomainCandidate("127.0.0.1")).toBe(false);
    expect(isTenantCustomDomainCandidate("demo.pages.dev")).toBe(false);

    // Rewrites internos no domínio próprio
    expect(resolveCustomDomainRewritePath("/", "excelencia-tour")).toEqual({
      pathname: "/app/excelencia-tour",
    });
    expect(resolveCustomDomainRewritePath("/minha-area", "excelencia-tour")).toEqual({
      pathname: "/app/excelencia-tour",
      tabQuery: "minha_area",
    });
    expect(resolveCustomDomainRewritePath("/manifest.json", "excelencia-tour")).toEqual({
      pathname: "/api/pwa/manifest.json",
    });
    // Rotas reservadas / protegidas nunca são reescritas para o app público
    expect(resolveCustomDomainRewritePath("/workspace/vendas", "excelencia-tour")).toBeNull();
    expect(resolveCustomDomainRewritePath("/admin-master", "excelencia-tour")).toBeNull();
  });
});

describe("WAVE 2 Verification — Studio Unificado, Preview Iframe, Omni-Builder Híbrido & Segmentação por Cidade", () => {
  it("W2-01: workspace.configuracoes.pwa.tsx unifica em BrandedAppWorkspaceEditor sem formulário legado concorrente ou CSS var em input color", () => {
    const pwaRoute = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.configuracoes.pwa.tsx"),
      "utf8",
    );
    const studioEditor = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/branded-app-workspace-editor.tsx"),
      "utf8",
    );

    expect(pwaRoute).toContain("BrandedAppWorkspaceEditor");
    expect(pwaRoute).not.toContain("var(--color-slate-900)");
    expect(pwaRoute).not.toContain("saveStorePwaConfig");
    expect(pwaRoute).not.toContain('setAppName("Meu Negócio")');

    expect(studioEditor).toContain("BrandedAppDeviceStage");
    expect(studioEditor).toContain("BrandedAppIdentityDomainPanel");
    expect(studioEditor).toContain("BrandedAppTelemetryPanel");
    expect(studioEditor).not.toContain("Sparkles");
  });

  it("W2-02: Palco de preview iframe e rota /app/preview/$slug validam origem e sincronizam via postMessage", () => {
    const previewRoute = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/app.preview.$slug.tsx"),
      "utf8",
    );
    const stageComp = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/branded-app-device-stage.tsx"),
      "utf8",
    );

    expect(previewRoute).toContain('createFileRoute("/app/preview/$slug")');
    expect(previewRoute).toContain("event.origin !== window.location.origin");
    expect(previewRoute).toContain("WAESY_APP_PREVIEW_READY");
    expect(previewRoute).toContain("WAESY_APP_PREVIEW_STATE");

    const editorComp = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/branded-app-workspace-editor.tsx"),
      "utf8",
    );

    expect(stageComp).toContain("<iframe");
    expect(stageComp).toContain("WAESY_APP_PREVIEW_READY");
    expect(stageComp).toContain("WAESY_APP_PREVIEW_STATE");
    expect(stageComp + editorComp).toContain("generateQrCodeDataUri");
  });

  it("W2-03: Tipos/BFF/Renderer integram Omni-Builder híbrido, mural de vagas, avaliações verificadas e CTA de domínio", () => {
    const bffSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/branded-app.functions.ts"),
      "utf8",
    );
    const rendererSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/app-sections-renderer.tsx"),
      "utf8",
    );

    expect(bffSrc).toContain("BRANDED_APP_SECTION_TYPE_LIST");
    expect(bffSrc).toContain("listReusableVitrineTemplatesFn");
    expect(bffSrc).toContain("allow_customer_self_signup");
    expect(bffSrc).toContain("city_targeting_enabled");

    expect(rendererSrc).toContain("renderNativeAppSectionView");
    expect(rendererSrc).toContain("jobs_board");
    expect(rendererSrc).toContain("reviews_showcase");
    expect(rendererSrc).not.toContain("OmniPageRenderer");
  });

  it("W2-04 (Positivo + Negativo): segmentação por cidade (city_filter) filtra seções corretamente", () => {
    expect(doesSectionMatchCity("Chapecó, Xanxerê", "Chapecó")).toBe(true);
    expect(doesSectionMatchCity("Chapecó, Xanxerê", "  xanxerê ")).toBe(true);
    expect(doesSectionMatchCity(null, "Florianópolis")).toBe(true);
    expect(doesSectionMatchCity("Chapecó", null)).toBe(true);
    // Negativo: visitante de outra cidade não vê seção segmentada
    expect(doesSectionMatchCity("Chapecó, Xanxerê", "Florianópolis")).toBe(false);
  });
});

describe("WAVE 3 Verification — Cotador CVC/Decolar Multi-Modal (InfoTravel + Wooba)", () => {
  it("W3-01: publicTourismAutoServiceSearchFn suporta múltiplos quartos/idades, cabine e canais Wooba/InfoTravel sem tarifas falsas", () => {
    const infotravelSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/infotravel.ts"),
      "utf8",
    );
    expect(infotravelSrc).toContain("searchWoobaFlights");
    expect(infotravelSrc).toContain("searchWoobaBusRoutes");
    expect(infotravelSrc).toContain("searchWoobaCars");
    expect(infotravelSrc).toContain("occupancies: normalizedRooms");
    expect(infotravelSrc).toContain("cabinClass");
    expect(infotravelSrc).toContain("woobaLiveActive");
    expect(infotravelSrc).toContain('"cruises"');
    expect(infotravelSrc).toContain('"insurance"');
    expect(infotravelSrc).toContain('"bus"');
  });

  it("W3-02: TourismDynamicSearchPanel integra AirportCombobox, swap, somente ida/ida-volta, cabine e multi-quartos sem Sparkle ou text-3xs", () => {
    const panelSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/tourism/tourism-dynamic-search-panel.tsx"),
      "utf8",
    );
    const quoteModalSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/tourism/travel-quote-modal.tsx"),
      "utf8",
    );

    expect(panelSrc).toContain("AirportCombobox");
    expect(panelSrc).toContain("TourismMultiRoomPicker");
    expect(panelSrc).toContain("cabinClass");
    expect(panelSrc).toContain("tripMode");
    expect(panelSrc).toContain("buildPrefillPayload");
    expect(panelSrc).not.toContain("Sparkle");
    expect(panelSrc).not.toContain("text-3xs");
    expect(quoteModalSrc).toContain("prefill");
    expect(quoteModalSrc).not.toContain("text-2xs");
  });

  it("W3-03: summarizeRoomOccupancies resume corretamente adultos, crianças e múltiplos quartos", () => {
    expect(summarizeRoomOccupancies([{ adults: 2, childrenAges: [] }])).toBe(
      "2 adultos · 1 quarto",
    );
    expect(
      summarizeRoomOccupancies([
        { adults: 2, childrenAges: [4, 9] },
        { adults: 1, childrenAges: [] },
      ]),
    ).toBe("3 adultos, 2 crianças · 2 quartos");
  });
});

describe("WAVE 4 Verification — Portal Contextual 9 Dimensões, Chat Isolado, Chamados, Reviews Verificadas & Vagas no App", () => {
  it("W4-01 (Positivo + Negativo Cross-Tenant): resolveBrandedAppPortalIdentity valida Magic Token por loja e falha fechado em outra empresa", async () => {
    const storeA = "11111111-1111-4111-8111-111111111111";
    const storeB = "22222222-2222-4222-8222-222222222222";
    const secretToken = "wca_abcdef1234567890abcdef1234567890";

    const createMockDb = () => ({
      from: (table: string) => {
        const filters: Record<string, any> = {};
        const chain: any = {
          select: () => chain,
          eq: (col: string, val: any) => {
            filters[col] = val;
            return chain;
          },
          is: () => chain,
          maybeSingle: async () => {
            if (
              table === "store_app_client_tokens" &&
              filters.store_id === storeA &&
              filters.magic_token === secretToken
            ) {
              return {
                data: {
                  id: "tok-a",
                  store_id: storeA,
                  customer_id: "33333333-3333-4333-8333-333333333333",
                  crm_customer_id: null,
                  lead_id: null,
                  thread_id: "44444444-4444-4444-8444-444444444444",
                  customer_name: "Ana Viajante",
                  customer_phone: "+5549991112233",
                  customer_phone_digits: "5549991112233",
                  customer_email: "ana@cliente.com",
                  client_code: "CLI-3333",
                  magic_token: secretToken,
                  is_active: true,
                  expires_at: new Date(Date.now() + 86400000).toISOString(),
                  revoked_at: null,
                },
                error: null,
              };
            }
            return { data: null, error: null };
          },
        };
        return chain;
      },
    });

    const db = createMockDb();
    const okIdentity = await resolveBrandedAppPortalIdentity(db, storeA, secretToken);
    expect(okIdentity.authenticated).toBe(true);
    expect(okIdentity.customerName).toBe("Ana Viajante");
    expect(okIdentity.threadId).toBe("44444444-4444-4444-8444-444444444444");

    // Negativo: o mesmo token usado em storeB DEVE falhar fechado (tokenInvalid = true)
    const crossTenantIdentity = await resolveBrandedAppPortalIdentity(db, storeB, secretToken);
    expect(crossTenantIdentity.authenticated).toBe(false);
    expect(crossTenantIdentity.tokenInvalid).toBe(true);
    expect(crossTenantIdentity.userId).toBeNull();
  });

  it("W4-02: BFF de Portal implementa Chat Escopado, Chamados, Verificação Transacional de Avaliação e Escopo de Vagas por store_id", () => {
    const portalActionsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/branded-app-portal-actions.functions.ts"),
      "utf8",
    );
    const portalTabSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/app-client-portal-tab.tsx"),
      "utf8",
    );
    const directChatDrawerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/app-direct-chat-drawer.tsx"),
      "utf8",
    );
    const companyTabSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/app-company-info-tab.tsx"),
      "utf8",
    );

    expect(portalActionsSrc).toContain("getScopedAppChatMessagesFn");
    expect(portalActionsSrc).toContain("sendScopedAppChatMessageFn");
    expect(portalActionsSrc).toContain("listClientAppTicketsFn");
    expect(portalActionsSrc).toContain("createClientAppTicketFn");
    expect(portalActionsSrc).toContain("submitBrandedAppStoreReviewFn");
    expect(portalActionsSrc).toContain("hasVerifiedTransaction");
    expect(portalActionsSrc).toContain("verified_purchase: true");
    expect(portalActionsSrc).toContain("applyToBrandedAppJobFn");
    expect(portalActionsSrc).toContain('.eq("store_id", data.storeId)');

    expect(directChatDrawerSrc).toContain("AppClientPortalChatView");
    expect(portalTabSrc).toContain("onOpenDirectChat");
    expect(portalTabSrc).toContain("AppClientPortalTicketsView");
    expect(portalTabSrc).toContain('"support_tickets"');

    expect(companyTabSrc).toContain("submitBrandedAppStoreReviewFn");
    expect(companyTabSrc).toContain("applyToBrandedAppJobFn");
  });
});

describe("WAVE 5 Verification — Service Worker Incremental Sem Perda de Dados & Kit QR de Instalação", () => {
  it("W5-01: public/sw.js particiona cache de runtime por tenant (waesy-app-runtime-<slug>) e preserva IndexedDB/localStorage/auth", () => {
    const swSrc = fs.readFileSync(path.resolve(process.cwd(), "public/sw.js"), "utf8");

    expect(swSrc).toMatch(/CACHE_NAME = "waesy-v[6789]-app-realtime"/);
    expect(swSrc).toContain('TENANT_RUNTIME_CACHE_PREFIX = "waesy-app-runtime-"');
    expect(swSrc).toContain("extractTenantNamespace");
    expect(swSrc).toContain("getTenantRuntimeCacheName");
    expect(swSrc).toContain("PURGE_APP_CACHE");
    expect(swSrc).toContain("WAESY_SW_CACHE_SYNCED");
    expect(swSrc).toContain("self.skipWaiting()");
    expect(swSrc).toContain("self.clients.claim()");
    // Garantia negativa: SW jamais limpa localStorage, sessionStorage ou indexedDB
    expect(swSrc).not.toContain("indexedDB.deleteDatabase");
    expect(swSrc).not.toContain("localStorage.clear");
  });

  it("W5-02: AppInstallDrawer inclui QR Code real e cópia de link sem contadores falsos", () => {
    const drawerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/app-install-drawer.tsx"),
      "utf8",
    );
    expect(drawerSrc).toContain("generateQrCodeDataUri");
    expect(drawerSrc).toContain("recordPwaInstallation");
  });
});

describe("WAVE 6 Verification — Atribuição Multi-Pixel, Meta CAPI, UTM/CLID, IP Real, GeoIP & GPS Consensual", () => {
  it("W6-01: BrandedAppShell monta StoreAnalyticsInjector com ViewContent dinâmico e sem injetar em preview", () => {
    const shellSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/branded-app-shell.tsx"),
      "utf8",
    );
    const injectorSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/analytics/StoreAnalyticsInjector.tsx"),
      "utf8",
    );

    expect(shellSrc).toContain("<StoreAnalyticsInjector");
    expect(shellSrc).toContain("!isPreview");
    expect(shellSrc).toContain('inspectedProduct || inspectedEntity ? "product" : "home"');
    expect(injectorSrc).toContain("recordStorefrontAttributionVisit");
    expect(injectorSrc).toContain("gpsLatitude");
    expect(injectorSrc).toContain("gpsLongitude");
  });

  it("W6-02: pixels.functions.ts, omnichannel-attribution.server.ts e tourism.functions.ts persistem IP real, GeoIP e GPS em ad_attribution_touchpoints", () => {
    const pixelsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/pixels.functions.ts"),
      "utf8",
    );
    const attrSrvSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/omnichannel-attribution.server.ts"),
      "utf8",
    );
    const tourismFnSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/tourism.functions.ts"),
      "utf8",
    );
    const migrationSrc = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "supabase/migrations/20270606000000_branded_app_omni_chat_reviews_and_domains.sql",
      ),
      "utf8",
    );

    expect(pixelsSrc).toContain("captureRequestTelemetry");
    expect(pixelsSrc).toContain("ipAddress");
    expect(pixelsSrc).toContain("geoCity");
    expect(pixelsSrc).toContain("gpsLatitude");

    expect(attrSrvSrc).toContain("ip_address: input.ipAddress");
    expect(attrSrvSrc).toContain("geo_city: input.geoCity");
    expect(attrSrvSrc).toContain("gps_latitude: input.gpsLatitude");

    expect(tourismFnSrc).toContain("dispatchServerSidePixelConversion");
    expect(tourismFnSrc).toContain("recordAttributionTouchpoint");

    expect(migrationSrc).toContain("ADD COLUMN IF NOT EXISTS ip_address TEXT");
    expect(migrationSrc).toContain("ADD COLUMN IF NOT EXISTS gps_latitude DOUBLE PRECISION");
  });

  describe("WAVE 7 Verification — PWA Radical Tenant Isolation & Zero Marketplace Bleed", () => {
    it("W7-01: CartSheet isola contagens/subtotal/rodapé em visibleCarts quando storeId está ativo e aciona onCheckout in-app sem navegar para /checkout ou /mercado", () => {
      const cartSheetSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/commerce/cart-sheet.tsx"),
        "utf8",
      );

      expect(cartSheetSrc).toContain("export interface CartSheetProps");
      expect(cartSheetSrc).toContain("storeId?: string");
      expect(cartSheetSrc).toContain("appSlug?: string");
      expect(cartSheetSrc).toContain("onCheckout?: () => void");
      expect(cartSheetSrc).toContain("visibleTotalItemCount");
      expect(cartSheetSrc).toContain("visibleSelectedTotalCents");
      expect(cartSheetSrc).toContain("visibleSelectedItemCount");
      expect(cartSheetSrc).toContain('isScopedAppMode ? "Minha Sacola" : "Carrinho Multiloja"');
      expect(cartSheetSrc).toContain("if (onCheckout)");
      expect(cartSheetSrc).toContain("if (!appSlug && !storeId)");
      expect(cartSheetSrc).toContain("!storeId && globalCarts.length > 1");
      expect(cartSheetSrc).toContain('isScopedAppMode ? "Ver Catálogo" : "Explorar Mercado"');
      expect(cartSheetSrc).not.toContain("search: { store: storeId, app: appSlug }");
    });

    it("W7-02: AppShell ativa isStandalonePage para /checkout e /pedido quando parâmetros app ou store estão presentes", () => {
      const appShellSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/shell/app-shell.tsx"),
        "utf8",
      );

      expect(appShellSrc).toContain("isAppScopedOrderFlow");
      expect(appShellSrc).toContain('location.pathname.startsWith("/checkout") || location.pathname.startsWith("/pedido/")');
      expect(appShellSrc).toContain("isAppScopedOrderFlow;");
    });

    it("W7-03: _store.checkout.tsx suprime seletor multi-loja quando appSlug está definido e isola empty-state", () => {
      const checkoutSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/routes/_store.checkout.tsx"),
        "utf8",
      );

      expect(checkoutSrc).toContain("globalCarts && globalCarts.length > 1 && !appSlug && (");
      expect(checkoutSrc).toContain('to={appSlug ? "/app/$slug" : "/"}');
      expect(checkoutSrc).toContain('appSlug ? "Voltar ao Aplicativo" : "Explorar Produtos"');
      expect(checkoutSrc).toContain("search: appSlug ? { app: appSlug } : undefined");
    });

    it("W7-04: getMyStoresList em store.functions.ts e identity.server.ts bloqueiam vazamento de lojas de terceiros", () => {
      const storeFnSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/services/store.functions.ts"),
        "utf8",
      );
      const identityServerSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/lib/identity.server.ts"),
        "utf8",
      );

      expect(storeFnSrc).not.toContain('query = query.order("created_at", { ascending: false }).limit(50);');
      expect(storeFnSrc).toContain('query = query.eq("is_platform_root", true).limit(1);');
      expect(identityServerSrc).toContain('eq("is_platform_root", true)');
      expect(identityServerSrc).not.toContain('.order("created_at", { ascending: false })\n            .limit(1)');
    });

    it("W7-05: BrandedAppShell passa storeId, appSlug e onCheckout para CartSheet e monta AppCheckoutSheet in-app", () => {
      const shellSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/branded-app-shell.tsx"),
        "utf8",
      );
      const checkoutSheetSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/app-checkout-sheet.tsx"),
        "utf8",
      );

      expect(shellSrc).toContain("<CartSheet");
      expect(shellSrc).toContain("storeId={store.id}");
      expect(shellSrc).toContain("appSlug={(appConfig as any)?.slug || store.slug}");
      expect(shellSrc).toContain("onCheckout={() => setInAppCheckoutOpen(true)}");
      expect(shellSrc).toContain("<AppCheckoutSheet");
      expect(shellSrc).toContain('onNavigateToOrders={() => navigateToPortalModule("orders")}');

      expect(checkoutSheetSrc).toContain("processCheckout");
      expect(checkoutSheetSrc).toContain("initiatePaymentTransaction");
      expect(checkoutSheetSrc).not.toContain('to="/checkout"');
      expect(checkoutSheetSrc).not.toContain('to="/pedido/');
    });

    it("W7-08: Componentes filhos embutidos no BrandedApp suportam modo escopado sem escapes para /workspace, /conta, /produto ou /turismo", () => {
      const conciergeSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/tourism/corporate-voll-concierge-view.tsx"),
        "utf8",
      );
      const carCardSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/tourism/CarRentalOfferCard.tsx"),
        "utf8",
      );
      const ticketModalSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/eventos/ticket-purchase-modal.tsx"),
        "utf8",
      );
      const sdrChatSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/commerce/product-ai-sdr-chat.tsx"),
        "utf8",
      );
      const bookingDrawerSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/booking/booking-drawer-sheet.tsx"),
        "utf8",
      );
      const serviceBookingSheetSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/app-service-booking-sheet.tsx"),
        "utf8",
      );
      const storyViewerSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/stories/advanced-story-viewer.tsx"),
        "utf8",
      );

      expect(conciergeSrc).toContain("isBrandedApp");
      expect(conciergeSrc).toContain("!isBrandedApp &&");
      expect(carCardSrc).toContain("isBrandedApp");
      expect(ticketModalSrc).toContain("onViewTickets");
      expect(sdrChatSrc).toContain("onEscalateToStoreChat");
      expect(bookingDrawerSrc).toContain("onViewAppointments");
      expect(serviceBookingSheetSrc).toContain("onViewAppointments");
      expect(storyViewerSrc).toContain("onSelectProduct");
      expect(storyViewerSrc).toContain("isBlockedGlobalWaesyUrl");
    });

    it("W7-09: REQ-02/REQ-04/REQ-05/REQ-06 — Sync de token no chat direto, perfil/docs, abas news/jobs/profile e bloqueio corporativo no cotador", () => {
      const shellSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/branded-app-shell.tsx"),
        "utf8",
      );
      const rendererSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/app-sections-renderer.tsx"),
        "utf8",
      );
      const editorSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/branded-app-workspace-editor.tsx"),
        "utf8",
      );
      const inspectorSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/studio/branded-app-section-inspector.tsx"),
        "utf8",
      );
      const profileDocsSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/app-profile-documents-view.tsx"),
        "utf8",
      );

      expect(shellSrc).toContain("setPortalAccessToken");
      expect(shellSrc).toContain("initialAccessToken={portalAccessToken}");
      expect(shellSrc).toContain("onAccessTokenChange={setPortalAccessToken}");
      expect(shellSrc).toContain("activeTabId={activeTab.id}");
      expect(shellSrc).toContain("isLoadingPortal && !portalClient");
      expect(shellSrc).toContain("isVideoMediaUrl");
      expect(shellSrc).toContain("applyToJobFromShell");
      expect(shellSrc).toContain("taxonomy.catalogTabLabel");
      expect(shellSrc).toContain("taxonomy.portalTabLabel");

      expect(rendererSrc).toContain("canAccessCorporatePortal");
      expect(rendererSrc).toContain("resolveBrandedAppNicheTaxonomy");
      expect(rendererSrc).toContain('taxonomy.templateId === "tourism_cvc"');
      expect(rendererSrc).toContain("isBlockedGlobalWaesyUrl");
      expect(rendererSrc).toContain("isVideoMediaUrl");

      expect(profileDocsSrc).toContain("onRemove={() => setDocFileUrl(\"\")}");
      expect(profileDocsSrc).toContain("application/pdf");

      expect(editorSrc).toContain("BrandedAppSectionInspector");
      expect(inspectorSrc).toContain('<SelectItem value="news">Notícias / Blog</SelectItem>');
      expect(editorSrc).toContain('val === "news"');
      expect(editorSrc).toContain('val === "jobs"');
      expect(editorSrc).toContain('val === "profile"');
    });

    it("W7-06: Confirmação de pedido (/pedido/$publicToken/confirmacao) redireciona para o app próprio sem vazar para /mercado", () => {
      const confirmSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/routes/_store.pedido.$publicToken.confirmacao.tsx"),
        "utf8",
      );

      expect(confirmSrc).toContain("app: typeof search?.app === \"string\" ? search.app : undefined");
      expect(confirmSrc).toContain("targetAppSlug ? (");
      expect(confirmSrc).toContain('to="/app/$slug" params={{ slug: targetAppSlug }}');
      expect(confirmSrc).toContain("Voltar ao Aplicativo");
    });

    it("W7-07: Seletor de portais pós-login direciona exclusivamente para lojas autorizadas ou matriz institucional", () => {
      const portalSelectorSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/routes/auth.portal-selector.tsx"),
        "utf8",
      );

      expect(portalSelectorSrc).toContain("getMyStoresList");
      expect(portalSelectorSrc).toContain("handleSelectStore");
      expect(portalSelectorSrc).toContain("handleSelectCivil");
      expect(portalSelectorSrc).toContain('/onboarding/empresa');
    });
  });

  describe("WAVE 8 Verification — Iteration 2 URL/Omni Containment, Honest Checkout & Portal Parity", () => {
    it("W8-01 (Positivo + Negativo): sanitizeBrandedAppHref bloqueia rotas globais, protocolos perigosos e cross-tenant /app/other", () => {
      const blocked = [
        "/mercado",
        "/checkout",
        "/produto/x",
        "/conta/pedidos",
        "/workspace",
        "/_store",
        "/loja/x",
        "/turismo",
        "/evento/1",
        "/gastronomia",
        "/diretorio",
        "/gift-cards",
        "/",
        "/./checkout",
        "//evil.com",
        "javascript:alert(1)",
        "data:text/html,x",
        "http://example.com",
        "https://waesy.com.br/mercado",
        "https://waesy.com.br/app/other",
      ];
      for (const candidate of blocked) {
        expect(
          sanitizeBrandedAppHref(candidate, { storeSlug: "minha-loja" }),
          `Expected blocked URL: ${candidate}`,
        ).toBeNull();
      }

      const allowed = [
        "#produtos",
        "tel:+554999999999",
        "mailto:oi@loja.com",
        "https://wa.me/554999999999",
        "/app/minha-loja?tab=catalogo",
        "https://waesy.com.br/app/minha-loja",
      ];
      for (const candidate of allowed) {
        expect(
          sanitizeBrandedAppHref(candidate, { storeSlug: "minha-loja" }),
          `Expected allowed URL: ${candidate}`,
        ).not.toBeNull();
      }
    });

    it("W8-02 (Positivo + Negativo): BannerHeroCarousel bloqueia /mercado, javascript:, //evil.com e /produto/ em isBrandedApp, mantendo /_store intacto", () => {
      const riskyTargets = ["/mercado", "javascript:alert(1)", "//evil.com", "/produto/abc"];
      for (const targetUrl of riskyTargets) {
        const html = renderToStaticMarkup(
          React.createElement(BannerHeroCarousel, {
            banners: [
              {
                id: "b1",
                title: "Oferta Especial",
                media_url: "https://cdn.example.com/banner.jpg",
                media_type: "image",
                target_url: targetUrl,
                show_overlay: true,
                show_cta: true,
                cta_label: "Ver Oferta",
              } as any,
            ],
            fallbackHref: null,
            isBrandedApp: true,
            storeSlug: "minha-loja",
          }),
        );
        expect(html).not.toContain('href="/mercado"');
        expect(html).not.toContain('href="javascript:');
        expect(html).not.toContain('href="//evil.com"');
        expect(html).not.toContain('href="/produto/');
      }

      // Positivo: link externo seguro HTTPS é renderizado no BrandedApp
      const safeExternalHtml = renderToStaticMarkup(
        React.createElement(BannerHeroCarousel, {
          banners: [
            {
              id: "b-ext",
              title: "Atendimento VIP",
              media_url: "https://cdn.example.com/banner.jpg",
              media_type: "image",
              target_url: "https://wa.me/554999999999",
              show_overlay: true,
              show_cta: true,
              cta_label: "Chamar",
            } as any,
          ],
          fallbackHref: null,
          isBrandedApp: true,
          storeSlug: "minha-loja",
        }),
      );
      expect(safeExternalHtml).toContain('href="https://wa.me/554999999999"');

      // Negativo (regressão /_store): modo padrão sem isBrandedApp continua renderizando /mercado
      const storeModeHtml = renderToStaticMarkup(
        React.createElement(BannerHeroCarousel, {
          banners: [
            {
              id: "b-store",
              title: "Mercado Global",
              media_url: "https://cdn.example.com/banner.jpg",
              media_type: "image",
              target_url: "/mercado",
              show_overlay: true,
              show_cta: true,
              cta_label: "Explorar",
            } as any,
          ],
        }),
      );
      expect(storeModeHtml).toContain('href="/mercado"');
    });

    it("W8-03 (Positivo + Negativo): OmniPageRenderer + BrandedAppScopeProvider contém blocos de risco e preserva /_store quando isBrandedApp=false", () => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const riskyDoc: any = {
        id: "doc-1",
        slug: "home",
        title: "Home Teste",
        store_id: "store-1",
        blocks: [
          { id: "blk-hdr", type: "vitrine_ifood_header", config: {} },
          { id: "blk-drw", type: "vitrine_lateral_drawer", config: {} },
          { id: "blk-rec", type: "vitrine_recent_stores_rail", config: {} },
          { id: "blk-feed", type: "vitrine_stores_feed_list", config: {} },
          { id: "blk-spot", type: "vitrine_visual_spotlight_rail", config: {} },
          { id: "blk-mini", type: "vitrine_feature_mini_banners", config: {} },
          { id: "blk-shdr", type: "site_header", config: {} },
          { id: "blk-sftr", type: "site_footer", config: {} },
          {
            id: "blk-eco-stores",
            type: "vitrine_ecosystem_rail",
            config: { moduleType: "stores", viewAllHref: "/diretorio" },
          },
          {
            id: "blk-shelf",
            type: "vitrine_product_shelf",
            config: {
              sectionTitle: "Ofertas",
              viewAllLabel: "Ver tudo",
              viewAllHref: "/mercado",
              dataSource: "store_products",
            },
          },
          {
            id: "blk-ads",
            type: "vitrine_classifieds_rail",
            config: {
              sectionTitle: "Classificados",
              viewAllLabel: "Ver todos",
              viewAllHref: "/classificados",
              dataSource: "store_classifieds",
            },
          },
          {
            id: "blk-soc",
            type: "vitrine_social_stream",
            config: {
              sectionTitle: "Mural",
              viewAllLabel: "Ver feed",
              viewAllHref: "/feed",
              dataSource: "store_posts",
            },
          },
          {
            id: "blk-eco-ev",
            type: "vitrine_ecosystem_rail",
            config: {
              moduleType: "events",
              viewAllLabel: "Ver eventos",
              viewAllHref: "/eventos",
              dataSource: "live",
            },
          },
          {
            id: "blk-pgrid",
            type: "product_grid",
            config: { title: "Produtos" },
          },
          {
            id: "blk-erail",
            type: "event_rail",
            config: { title: "Agenda" },
          },
          {
            id: "blk-apt",
            type: "portal_appointments",
            config: {
              appointments: [
                {
                  id: "a1",
                  service_name: "Consulta",
                  scheduled_at: "2026-12-01T10:00:00Z",
                  status: "confirmed",
                },
              ],
            },
          },
          {
            id: "blk-ord",
            type: "portal_orders_rentals",
            config: {
              items: [
                {
                  id: "o1",
                  order_number: "#101",
                  type: "purchase",
                  title: "Pedido",
                  total_cents: 5000,
                  status: "delivered",
                  created_at: "2026-12-01T10:00:00Z",
                },
              ],
            },
          },
          {
            id: "blk-news-hdr",
            type: "news_promethee_header",
            config: { actionLabel: "Enviar", actionHref: "/paginas/enviar-pauta" },
          },
          {
            id: "blk-news-ftr",
            type: "news_promethee_footer",
            config: {},
          },
          {
            id: "blk-news-ad",
            type: "news_promethee_ad_slot",
            config: { ctaHref: "/paginas/anuncie" },
          },
          {
            id: "blk-rich",
            type: "rich_text",
            config: {
              title: "Sobre",
              content: "Visite [nosso catálogo](/mercado) ou [WhatsApp](https://wa.me/554999999999).",
              button_text: "Explorar",
              button_link: "/explorar",
            },
          },
          {
            id: "blk-split",
            type: "split_banner",
            config: {
              title: "Promo",
              button_text: "Ver",
              button_link: "/explorar",
              secondary_button_text: "Mais",
              secondary_button_link: "/produtos",
            },
          },
          {
            id: "blk-bio",
            type: "biolink_action_buttons",
            config: {},
          },
        ],
      };

      const sharedDataProps = {
        document: riskyDoc,
        storeData: { id: "store-1", slug: "minha-loja", name: "Minha Loja" },
        products: [
          {
            id: "p1",
            slug: "camiseta-azul",
            title: "Camiseta Azul",
            priceCents: 7900,
          },
        ],
        classifieds: [{ id: "c1", title: "Civic 2022", price_cents: 9500000 }],
        posts: [{ id: "post1", content: "Novidade na loja!" }],
        events: [
          {
            id: "ev1",
            title: "Show Acústico",
            event_date: "2026-12-15T20:00:00Z",
            price_cents: 4000,
          },
        ],
        stores: [{ id: "st-other", slug: "outra-loja", name: "Outra Loja" }],
      };

      const brandedHtml = renderToStaticMarkup(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(
            BrandedAppScopeProvider,
            {
              value: {
                isBrandedApp: true,
                storeId: "store-1",
                storeSlug: "minha-loja",
                onInspectProduct: () => {},
                onInspectClassified: () => {},
                onInspectEvent: () => {},
                onOpenCatalog: () => {},
                onOpenPortalModule: () => {},
                onNavigateTab: () => {},
              },
            },
            React.createElement(OmniPageRenderer, {
              ...sharedDataProps,
              isBrandedApp: true,
            }),
          ),
        ),
      );

      const forbiddenHrefPatterns = [
        /href="\/mercado/i,
        /href="\/produto\//i,
        /href="\/evento\//i,
        /href="\/conta/i,
        /href="\/workspace/i,
        /href="\/loja\//i,
        /href="\/gastronomia/i,
        /href="\/diretorio/i,
        /href="\/gift-cards/i,
        /href="\/explorar/i,
        /href="\/agendar/i,
        /href="\/classificados/i,
        /href="\/feed/i,
        /href="\/publicacao\//i,
        /href="\/paginas\//i,
        /href="\/catalogo/i,
        /href="\/sobre/i,
        /href="\/"/i,
        /href="javascript:/i,
        /href="\/\/evil\.com/i,
      ];
      for (const rx of forbiddenHrefPatterns) {
        expect(brandedHtml, `Forbidden href pattern ${rx} matched in BrandedApp OmniPageRenderer`).not.toMatch(rx);
      }
      expect(brandedHtml).toContain('href="https://wa.me/554999999999"');
      expect(brandedHtml).not.toContain('data-testid="ifood-recent-stores-rail"');
      expect(brandedHtml).not.toContain('data-testid="omni-site-header"');

      // Negativo (preservação /_store): fora do BrandedApp, os links do marketplace permanecem intactos
      const storeHtml = renderToStaticMarkup(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(OmniPageRenderer, sharedDataProps),
        ),
      );
      expect(storeHtml).toContain('href="/mercado"');
      expect(storeHtml).toContain('href="/produto/camiseta-azul"');
      expect(storeHtml).toContain('href="/evento/ev1"');
      expect(storeHtml).toContain('href="/conta/agendamentos"');
    });

    it("W8-04: AppCheckoutSheet, CartSheet, BrandedAppShell, AppClientPortalTab e WorkspaceEditor mantêm contratos honestos e semântica isolada", () => {
      const checkoutSheetSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/app-checkout-sheet.tsx"),
        "utf8",
      );
      const cartSheetSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/commerce/cart-sheet.tsx"),
        "utf8",
      );
      const shellSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/branded-app-shell.tsx"),
        "utf8",
      );
      const portalTabSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/app-client-portal-tab.tsx"),
        "utf8",
      );
      const chatTicketsSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/app-client-portal-chat-and-tickets.tsx"),
        "utf8",
      );
      const docsViewSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/app-profile-documents-view.tsx"),
        "utf8",
      );
      const editorSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/branded-app-workspace-editor.tsx"),
        "utf8",
      );

      // AppCheckoutSheet: sem stub de credit_card, erro honesto, retry PIX, KYC, seleção parcial, acréscimo e shipping provider
      expect(checkoutSheetSrc).not.toContain('"credit_card"');
      expect(checkoutSheetSrc).toContain("payment_pending_error");
      expect(checkoutSheetSrc).toContain("Pedido registrado · Pagamento Pendente");
      expect(checkoutSheetSrc).toContain("Tentar gerar PIX novamente");
      expect(checkoutSheetSrc).toContain('channel: "branded_app"');
      expect(checkoutSheetSrc).toContain("unselectedItemIds");
      expect(checkoutSheetSrc).toContain("selectedItemIds");
      expect(checkoutSheetSrc).toContain("Acréscimo");
      expect(checkoutSheetSrc).toContain("customerName.trim().length < 3");
      expect(checkoutSheetSrc).toContain('"provider"');
      expect(checkoutSheetSrc).toContain("getMyKycStatus");
      expect(checkoutSheetSrc).not.toContain("/conta/verificacao");

      // CartSheet usa seleção compartilhada do CartContext
      expect(cartSheetSrc).toContain("toggleItemSelection");
      expect(cartSheetSrc).toContain("setItemsSelection");
      expect(cartSheetSrc).not.toContain("useState<Set<string>>");

      // BrandedAppShell: isFieldRep exige authMode === "account" e vagas usam campos reais do schema
      expect(shellSrc).toContain('portalClient?.authMode === "account"');
      expect(shellSrc).toContain("job.contract_type");
      expect(shellSrc).toContain("job.workplace_type");
      expect(shellSrc).toContain("job.location");
      expect(shellSrc).not.toContain("job.work_model");
      expect(shellSrc).not.toContain("job.city");

      // AppClientPortalTab: suporte a contador real de chamados
      expect(portalTabSrc).toContain("Number(data.support_tickets_count || 0)");

      // Defesa em profundidade em links de anexos e documentos
      expect(chatTicketsSrc).toContain("isSafeHttpUrl");
      expect(docsViewSrc).toContain("isSafeHttpUrl");

      // Studio usa lista filtrada de blocos seguros (no inspetor lateral dedicado montado pelo editor)
      const inspectorSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/branded-app/studio/branded-app-section-inspector.tsx"),
        "utf8",
      );
      expect(editorSrc).toContain("BrandedAppSectionInspector");
      expect(inspectorSrc).toContain("getAllBrandedAppSections()");
      expect(inspectorSrc).not.toContain("getVisibleBuilderBlocks()");
      expect(editorSrc).not.toContain("SITE_BUILDER_BLOCKS.slice(0, 60)");
      expect(inspectorSrc).not.toContain("SITE_BUILDER_BLOCKS.slice(0, 60)");
      expect(isBrandedAppSafeOmniBlock("vitrine_ifood_header")).toBe(false);
    });
  });
});
