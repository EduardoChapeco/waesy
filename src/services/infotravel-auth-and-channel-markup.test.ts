import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  authenticateInfotravelV1Token,
  invalidateInfotravelV1TokenCache,
  normalizeInfoTravelOperatorSlug,
  resolveChannelMarkupPercent,
} from "@/services/infotravel";
import { assertSafeOperatorBaseUrl, normalizeOperatorBaseUrl } from "@/lib/security/operator-url-guard";
import { buildTravelGdsDiagnosticHint, extractGdsEgressIp } from "@/lib/travel/gds-diagnostics";
import { calculateNormalizedPricing, resolveSupplierChannelMarkup } from "@/lib/travel-pricing";
import { loadSupplierMarkupPolicyForStore } from "@/services/travel-suppliers.functions";
import {
  authenticateOperator,
  buildOfficialProviderRequest,
  ConnectorError,
  extractInfotravelErrorDetails,
  invalidateCachedToken,
  normalizeInfotravelBaseUrl,
  parseCredentialPayload,
} from "../../supabase/functions/_shared/infotravel";

describe("Onda 1 — InfoTravel /api/v1/authenticate, Operadoras Customizadas, Markup por Canal e Zero organizations.cnpj", () => {
  beforeEach(() => {
    invalidateInfotravelV1TokenCache();
  });

  it("autentica via POST /api/v1/authenticate, armazena accessToken em cache e permite forceRefresh", async () => {
    let calls = 0;
    const mockFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      expect(String(url)).toBe("https://api.orinter.com.br/api/v1/authenticate");
      expect(init?.method).toBe("POST");
      const body = JSON.parse(String(init?.body || "{}"));
      expect(body).toEqual({
        username: "agencia_demo",
        password: "secret_password",
        client: "ORINTER_BR",
        agency: "42",
      });
      return new Response(
        JSON.stringify({
          accessToken: `jwt_token_${calls}`,
          expire_seconds: 3600,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const first = await authenticateInfotravelV1Token({
      baseUrl: "https://api.orinter.com.br",
      username: "agencia_demo",
      password: "secret_password",
      client: "ORINTER_BR",
      agency: "42",
      fetchImpl: mockFetch,
    });
    expect(first.accessToken).toBe("jwt_token_1");
    expect(first.cached).toBe(false);

    const second = await authenticateInfotravelV1Token({
      baseUrl: "https://api.orinter.com.br",
      username: "agencia_demo",
      password: "secret_password",
      client: "ORINTER_BR",
      agency: "42",
      fetchImpl: mockFetch,
    });
    expect(second.accessToken).toBe("jwt_token_1");
    expect(second.cached).toBe(true);
    expect(calls).toBe(1);

    const refreshed = await authenticateInfotravelV1Token({
      baseUrl: "https://api.orinter.com.br",
      username: "agencia_demo",
      password: "secret_password",
      client: "ORINTER_BR",
      agency: "42",
      forceRefresh: true,
      fetchImpl: mockFetch,
    });
    expect(refreshed.accessToken).toBe("jwt_token_2");
    expect(refreshed.cached).toBe(false);
    expect(calls).toBe(2);
  });

  it("falha explicitamente em HTTP 401 no /api/v1/authenticate", async () => {
    const mockFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: "Invalid credentials" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
    ) as unknown as typeof fetch;

    await expect(
      authenticateInfotravelV1Token({
        baseUrl: "https://api.orinter.com.br",
        username: "wrong",
        password: "wrong",
        fetchImpl: mockFetch,
      }),
    ).rejects.toThrow(/\/api\/v1\/authenticate.*HTTP 401/);
  });

  it("preserva slugs de operadoras customizadas (+ Nova Integração) sem colapsar para infotravel_default", () => {
    expect(normalizeInfoTravelOperatorSlug("schultz")).toBe("schultz");
    expect(normalizeInfoTravelOperatorSlug("infotravel_abreu")).toBe("abreu");
    expect(normalizeInfoTravelOperatorSlug("Diversa-Tur")).toBe("diversa-tur");
    expect(normalizeInfoTravelOperatorSlug("infotravel")).toBe("infotravel_default");
    expect(normalizeInfoTravelOperatorSlug("")).toBe("infotravel_default");
  });

  it("resolve Markup por Canal com fallback seguro para o markup padrão", () => {
    const markups = { app: 14, marketplace: 18, whatsapp: 11, corporativo: 8 };
    expect(resolveChannelMarkupPercent(10, markups, "app")).toBe(14);
    expect(resolveChannelMarkupPercent(10, markups, "marketplace")).toBe(18);
    expect(resolveChannelMarkupPercent(10, markups, "whatsapp")).toBe(11);
    expect(resolveChannelMarkupPercent(10, markups, "corporativo")).toBe(8);
    expect(resolveChannelMarkupPercent(10, markups, "balcao")).toBe(10);
    expect(resolveChannelMarkupPercent(12, undefined, "app")).toBe(12);
  });

  it("garante zero inserts de cnpj em organizations e zero redirect: error no conector shared InfoTravel", () => {
    const servicesDir = path.resolve(process.cwd(), "src/services");
    for (const file of fs.readdirSync(servicesDir)) {
      if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
      const src = fs.readFileSync(path.join(servicesDir, file), "utf8");
      const matches = src.match(/from\(["']organizations["']\)\s*\.\s*(?:insert|upsert)\([\s\S]{0,160}cnpj/g);
      expect(matches, `${file} não deve gravar cnpj em organizations`).toBeNull();
    }

    const edgeShared = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/functions/_shared/infotravel.ts"),
      "utf8",
    );
    expect(edgeShared).not.toContain('redirect: "error"');
    expect(edgeShared).toContain('redirect: "manual"');
  });

  it("normaliza baseUrl removendo barras e /api/v1 repetidos sem nunca duplicar /api/v1/api/v1", async () => {
    expect(normalizeOperatorBaseUrl("https://api.orinter.com.br/")).toBe("https://api.orinter.com.br");
    expect(normalizeOperatorBaseUrl("https://api.orinter.com.br/api/v1")).toBe("https://api.orinter.com.br");
    expect(normalizeOperatorBaseUrl("https://api.orinter.com.br/api/v1/")).toBe("https://api.orinter.com.br");
    expect(normalizeOperatorBaseUrl("https://api.orinter.com.br/api/v1/api/v1/")).toBe("https://api.orinter.com.br");
    expect(normalizeInfotravelBaseUrl("https://api.incomum.com.br/api/v1/")).toBe("https://api.incomum.com.br");
    expect(() => assertSafeOperatorBaseUrl("http://api.orinter.com.br")).toThrow(/HTTPS/);
    expect(() => assertSafeOperatorBaseUrl("https://169.254.169.254/api/v1")).toThrow(/IP literal|bloqueada/i);

    const mockFetch = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe("https://api.incomum.com.br/api/v1/authenticate");
      expect(String(url)).not.toContain("/api/v1/api/v1");
      return new Response(JSON.stringify({ accessToken: "tok_norm_1", expire_seconds: 3600 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const auth = await authenticateInfotravelV1Token({
      baseUrl: "https://api.incomum.com.br/api/v1/",
      username: "user_incomum",
      password: "pwd",
      client: "CLIENT",
      agency: "2",
      fetchImpl: mockFetch,
    });
    expect(auth.accessToken).toBe("tok_norm_1");

    const cred = parseCredentialPayload({
      base_url: "https://api.incomum.com.br/api/v1/",
      token: "fixed_bearer_xyz",
      auth: "bearer",
    });
    expect(cred.base_url).toBe("https://api.incomum.com.br");
    const built = await buildOfficialProviderRequest(cred, "search_hotels", { city: "MCO" });
    expect(built.url).toBe("https://api.incomum.com.br/api/v1/avail/hotel?city=MCO");
    expect((built.init.headers as Headers).get("Authorization")).toBe("Bearer fixed_bearer_xyz");
    expect(built.init.redirect).toBe("manual");
  });

  it("rejeita Basic Auth e expõe exceptionCode real (ex: 2109) quando /api/v1/authenticate falha", async () => {
    const legacyBasicCred = parseCredentialPayload({
      base_url: "https://api.frt.com.br/api/v1",
      username: "agencia_frt",
      password: "wrong_password",
      client_code: "CLIENT",
      agency_code: "2",
      auth: "basic",
    });
    expect(legacyBasicCred.auth).toBe("infotravel_v1");
    expect(legacyBasicCred.client).toBe("CLIENT");
    expect(legacyBasicCred.agency).toBe("2");
    invalidateCachedToken(legacyBasicCred);

    const mockAuthFail = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe("https://api.frt.com.br/api/v1/authenticate");
      expect(init?.redirect).toBe("manual");
      const headers = new Headers(init?.headers);
      expect(headers.get("Authorization")).toBeNull();
      return new Response(
        JSON.stringify({ exceptionCode: 2109, message: "Usuário/senha inválidos" }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    let caughtEdgeErr: unknown;
    try {
      await authenticateOperator(legacyBasicCred, { fetchImpl: mockAuthFail, forceRefresh: true });
    } catch (err) {
      caughtEdgeErr = err;
    }
    expect(caughtEdgeErr).toBeInstanceOf(ConnectorError);
    expect((caughtEdgeErr as ConnectorError).exceptionCode).toBe("2109");
    expect((caughtEdgeErr as ConnectorError).message).toContain("2109");
    expect((caughtEdgeErr as ConnectorError).message).toContain("Usuário/senha inválidos");

    let caughtBffErr: (Error & { exceptionCode?: string }) | null = null;
    try {
      await authenticateInfotravelV1Token({
        baseUrl: "https://api.frt.com.br/api/v1",
        username: "agencia_frt",
        password: "wrong_password",
        client: "CLIENT",
        agency: "2",
        forceRefresh: true,
        fetchImpl: mockAuthFail,
      });
    } catch (err) {
      caughtBffErr = err as Error & { exceptionCode?: string };
    }
    expect(caughtBffErr).not.toBeNull();
    expect(caughtBffErr?.exceptionCode).toBe("2109");
    expect(caughtBffErr?.message).toContain("2109");
    expect(caughtBffErr?.message).toContain("Usuário/senha inválidos");

    // Garante que nenhuma camada envia Basic Auth para InfoTravel
    const infotravelSrc = fs.readFileSync(path.resolve(process.cwd(), "src/services/infotravel.ts"), "utf8");
    expect(infotravelSrc).not.toContain("Basic ${");
  });

  it("permite cadastro dinâmico de qualquer operadora sem cards vazios hardcoded nem Markup na tela técnica", () => {
    expect(normalizeInfoTravelOperatorSlug("azul_viagens")).toBe("azul_viagens");
    expect(normalizeInfoTravelOperatorSlug("visual_turismo")).toBe("visual_turismo");
    expect(normalizeInfoTravelOperatorSlug("infotravel_sakura")).toBe("sakura");

    const panelSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/admin/infotravel-integration-panel.tsx"),
      "utf8",
    );
    const connectorsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/settings/travel-gds-connectors-panel.tsx"),
      "utf8",
    );
    expect(panelSrc).not.toContain("DEFAULT_OPERATORS");
    expect(panelSrc).toContain("<TravelGdsConnectorsPanel");
    expect(connectorsSrc).not.toContain("Markup Padrão (%)");
    expect(connectorsSrc).toContain("Nova Integração");
    expect(connectorsSrc).toContain("Wooba Travellink");
    expect(connectorsSrc).toContain("InfoTravel v1");
  });

  it("calcula distintamente Markup App (12%) vs Markup Agência (14%) vs Corporativo (8%) e respeita Net vs Gross", async () => {
    const supplierNet = {
      app_markup_percent: 12,
      agency_markup_percent: 14,
      corporate_markup_percent: 8,
      fare_pricing_mode: "net" as const,
    };

    const appPolicy = resolveSupplierChannelMarkup({ channel: "app", supplier: supplierNet });
    const agencyPolicy = resolveSupplierChannelMarkup({ channel: "agency", supplier: supplierNet });
    const corpPolicy = resolveSupplierChannelMarkup({ channel: "corporate", supplier: supplierNet });

    expect(appPolicy).toEqual({ effectiveMarkupPercent: 12, farePricingMode: "net" });
    expect(agencyPolicy).toEqual({ effectiveMarkupPercent: 14, farePricingMode: "net" });
    expect(corpPolicy).toEqual({ effectiveMarkupPercent: 8, farePricingMode: "net" });

    // Tarifa net R$ 1.000,00 (100000 centavos) + taxas R$ 100,00 (10000 centavos)
    const appPrice = calculateNormalizedPricing({
      netAmountCents: 100_000,
      taxAmountCents: 10_000,
      agencyMarkupPercent: appPolicy.effectiveMarkupPercent,
      farePricingMode: appPolicy.farePricingMode,
    });
    const agencyPrice = calculateNormalizedPricing({
      netAmountCents: 100_000,
      taxAmountCents: 10_000,
      agencyMarkupPercent: agencyPolicy.effectiveMarkupPercent,
      farePricingMode: agencyPolicy.farePricingMode,
    });
    const corpPrice = calculateNormalizedPricing({
      netAmountCents: 100_000,
      taxAmountCents: 10_000,
      agencyMarkupPercent: corpPolicy.effectiveMarkupPercent,
      farePricingMode: corpPolicy.farePricingMode,
    });

    expect(appPrice.agency_markup_cents).toBe(12_000);
    expect(appPrice.selling_total_cents).toBe(122_000);
    expect(agencyPrice.agency_markup_cents).toBe(14_000);
    expect(agencyPrice.selling_total_cents).toBe(124_000);
    expect(corpPrice.agency_markup_cents).toBe(8_000);
    expect(corpPrice.selling_total_cents).toBe(118_000);

    // Regime Gross (comissão inclusa na tarifa): não soma markup extra sobre o cliente
    const grossPolicy = resolveSupplierChannelMarkup({
      channel: "agency",
      supplier: { ...supplierNet, fare_pricing_mode: "gross" },
    });
    expect(grossPolicy).toEqual({ effectiveMarkupPercent: 0, farePricingMode: "gross" });
    const grossPrice = calculateNormalizedPricing({
      netAmountCents: 100_000,
      taxAmountCents: 10_000,
      agencyMarkupPercent: 14,
      farePricingMode: grossPolicy.farePricingMode,
    });
    expect(grossPrice.agency_markup_cents).toBe(0);
    expect(grossPrice.selling_total_cents).toBe(110_000);

    // Fallback para política padrão da agência em stores.settings.travel_channel_markups
    const fakeDb = {
      from: (table: string) => {
        if (table === "travel_suppliers") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  limit: async () => ({
                    data: [
                      {
                        name: "Orinter Tour",
                        kind: "operator",
                        commission_rate: 10,
                        app_markup_percent: 12,
                        agency_markup_percent: null,
                        corporate_markup_percent: null,
                        fare_pricing_mode: "net",
                      },
                    ],
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  settings: {
                    travel_channel_markups: {
                      app_markup_percent: 11,
                      agency_markup_percent: 15,
                      corporate_markup_percent: 9,
                      fare_pricing_mode: "net",
                    },
                  },
                },
              }),
            }),
          }),
        };
      },
    };
    const mergedPolicy = await loadSupplierMarkupPolicyForStore(fakeDb, "store-1", "orinter");
    // Override do fornecedor vence no App (12%), herda padrão da agência na Agência (15%) e Corporativo (9%)
    expect(mergedPolicy?.app_markup_percent).toBe(12);
    expect(mergedPolicy?.agency_markup_percent).toBe(15);
    expect(mergedPolicy?.corporate_markup_percent).toBe(9);
    expect(mergedPolicy?.fare_pricing_mode).toBe("net");
  });

  it("preserva httpStatus 400 + exceptionCode 2109 na falha de /api/v1/authenticate e gera diagnóstico com IP de saída", async () => {
    const mock400 = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          exceptionCode: 2109,
          message: "Requisition must be revised! Usuário/senha inválidos! IP: 2a06:98c0:3600::103",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    let caughtErr: (Error & { exceptionCode?: string; httpStatus?: number }) | null = null;
    try {
      await authenticateInfotravelV1Token({
        baseUrl: "https://api.infotravel.com.br",
        username: "usuario_teste",
        password: "senha_errada",
        client: "CLIENT",
        agency: "2",
        forceRefresh: true,
        fetchImpl: mock400,
      });
    } catch (err) {
      caughtErr = err as Error & { exceptionCode?: string; httpStatus?: number };
    }

    expect(caughtErr).not.toBeNull();
    expect(caughtErr?.httpStatus).toBe(400);
    expect(caughtErr?.exceptionCode).toBe("2109");
    expect(extractGdsEgressIp(caughtErr?.message)).toBe("2a06:98c0:3600::103");

    const hint = buildTravelGdsDiagnosticHint({
      exceptionCode: caughtErr?.exceptionCode,
      httpStatus: caughtErr?.httpStatus,
      message: caughtErr?.message,
    });
    expect(hint?.egressIp).toBe("2a06:98c0:3600::103");
    expect(hint?.steps.some((s) => s.includes("2a06:98c0:3600::103"))).toBe(true);
    expect(hint?.steps.some((s) => s.includes("CLIENT"))).toBe(true);
  });

  it("envia User-Agent e converte HTML 403 Forbidden (WAF) em diagnóstico acionável sem HTML cru", async () => {
    const mock403Html = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get("User-Agent")).toBe("Waesy-Travel-Connector/1.0");
      return new Response(
        '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>403 Forbidden</title>',
        { status: 403, headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }) as unknown as typeof fetch;

    let caughtErr: (Error & { httpStatus?: number }) | null = null;
    try {
      await authenticateInfotravelV1Token({
        baseUrl: "https://reservas.incomumviagens.com.br",
        username: "agencia_demo",
        password: "secret",
        client: "CLIENT",
        agency: "2",
        forceRefresh: true,
        fetchImpl: mock403Html,
      });
    } catch (err) {
      caughtErr = err as Error & { httpStatus?: number };
    }

    expect(caughtErr).not.toBeNull();
    expect(caughtErr?.httpStatus).toBe(403);
    expect(caughtErr?.message).toContain("Bloqueio de WAF/Firewall antes da API");
    expect(caughtErr?.message).toContain("403 Forbidden");
    expect(caughtErr?.message).not.toContain("<!doctype html");

    const hint = buildTravelGdsDiagnosticHint({
      httpStatus: caughtErr?.httpStatus,
      message: caughtErr?.message,
    });
    expect(hint?.title).toContain("WAF/Firewall");
    expect(hint?.steps.some((s) => s.includes("Extensão Chrome"))).toBe(true);

    // Garante detecção mesmo sem httpStatus explícito (como no painel UI)
    const uiHint = buildTravelGdsDiagnosticHint({
      message: caughtErr?.message,
    });
    expect(uiHint?.title).toContain("WAF/Firewall");
  });

  it("extractInfotravelErrorDetails e authenticateOperator (_shared) tratam HTML 403 WAF e enviam User-Agent", async () => {
    const html403 =
      '<!doctype html><meta charset="utf-8"><title>403 Forbidden</title><body>Access denied</body>';
    expect(extractInfotravelErrorDetails(html403).detail).toContain("Bloqueio de WAF/Firewall");
    expect(extractInfotravelErrorDetails(html403).detail).not.toContain("<!doctype html");

    const mockShared403 = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get("User-Agent")).toBe("Waesy-Travel-Connector/1.0");
      return new Response(html403, {
        status: 403,
        headers: { "Content-Type": "text/html" },
      });
    }) as unknown as typeof fetch;

    await expect(
      authenticateOperator(
        {
          base_url: "https://reservas.incomumviagens.com.br",
          username: "agencia_demo",
          password: "secret",
          client: "CLIENT",
          agency: "2",
        },
        { fetchImpl: mockShared403, forceRefresh: true },
      ),
    ).rejects.toThrow(/Bloqueio de WAF\/Firewall/);
  });
});
