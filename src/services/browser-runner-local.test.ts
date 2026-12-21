import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { assertPublicUrlWithDns, isHostAllowedByList, isPrivateOrReservedIp } from "../../infra/browser-runner/ssrf.mjs";
import { createBrowserRunnerServer } from "../../infra/browser-runner/server.mjs";

const { storageUploadMock, storageSignedUrlMock, storagePublicUrlMock } = vi.hoisted(() => ({
  storageUploadMock: vi.fn(async () => ({ error: null })),
  storageSignedUrlMock: vi.fn(async (p: string) => ({ data: { signedUrl: `https://signed.local/${p}` }, error: null })),
  storagePublicUrlMock: vi.fn((p: string) => ({ data: { publicUrl: `https://public.local/${p}` } })),
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, buf: Buffer, opts: any) => storageUploadMock(bucket, path, buf, opts),
        createSignedUrl: storageSignedUrlMock,
        getPublicUrl: storagePublicUrlMock,
      }),
    },
  }),
}));

vi.mock("./secret-vault.functions", () => ({
  getActiveSecretForProvider: vi.fn(async () => null),
}));
vi.mock("./api-orchestrator.functions", () => ({
  getBatchActiveKeysForProviders: vi.fn(async () => ({})),
  markKeyError: vi.fn(async () => {}),
  recordKeyUsage: vi.fn(async () => {}),
}));
vi.mock("@/lib/mining/firecrawl-client", () => ({
  scrapeUrl: vi.fn(async () => ({ success: false, error: "fallback not expected" })),
}));

import { executeBrowserAutomationTask } from "./browser-automation-runner";

function makeFakeBrowser(opts?: { redirectTo?: string; delayMs?: number }) {
  const closedContexts: string[] = [];
  const routedUrls: string[] = [];
  return {
    closedContexts,
    routedUrls,
    newContext: async () => {
      let currentUrl = "about:blank";
      let routeHandler: any = null;
      const ctxId = Math.random().toString(36).slice(2, 8);
      return {
        close: async () => {
          closedContexts.push(ctxId);
        },
        newPage: async () => ({
          setDefaultTimeout: () => {},
          route: async (_pat: string, handler: any) => {
            routeHandler = handler;
          },
          goto: async (url: string) => {
            if (opts?.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
            if (routeHandler) {
              let blocked = false;
              await routeHandler({
                request: () => ({ url: () => url }),
                continue: async () => {},
                abort: async () => {
                  blocked = true;
                  routedUrls.push(`blocked:${url}`);
                },
              });
              if (blocked) throw new Error("blockedbyclient");
            }
            currentUrl = opts?.redirectTo || url;
          },
          url: () => currentUrl,
          title: async () => "Página Teste",
          click: async () => {},
          fill: async () => {},
          keyboard: { press: async () => {} },
          evaluate: async () => ({
            text: "Conteúdo real renderizado no Chromium ARM64.",
            links: ["https://example.org/sobre"],
            interactiveElements: [{ tag: "a", selector: "a:nth-of-type(1)", label: "Sobre" }],
          }),
          screenshot: async () => Buffer.from("png-binary-screenshot-payload-with-safe-length-123456"),
        }),
      };
    },
    close: async () => {},
  };
}

describe("infra/browser-runner — SSRF & HTTP server", () => {
  it("classifies private, metadata, loopback, and IPv4-mapped IPv6 addresses", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
  });

  it("blocks DNS rebinding to private IP and obfuscated hosts", async () => {
    await expect(assertPublicUrlWithDns("http://2130706433/")).rejects.toThrow();
    await expect(assertPublicUrlWithDns("http://metadata.google.internal/")).rejects.toThrow();
    await expect(
      assertPublicUrlWithDns("https://evil.example/", {
        dnsLookup: async () => [{ address: "10.0.0.8", family: 4 }],
      }),
    ).rejects.toThrow(/privado/i);
    await expect(
      assertPublicUrlWithDns("https://nx.example/", {
        dnsLookup: async () => {
          throw new Error("ENOTFOUND");
        },
      }),
    ).rejects.toThrow(/DNS/i);
    expect(isHostAllowedByList("https://sub.example.org/a", "https://example.org", ["example.org"])).toBe(true);
    expect(isHostAllowedByList("https://evil.net/a", "https://example.org", ["example.org"])).toBe(false);
  });

  it("enforces fail-closed auth, tenant isolation, redirect allowlist, concurrency cap, and health", async () => {
    const fakeBrowser = makeFakeBrowser();
    const server = createBrowserRunnerServer({
      token: "unit-test-token",
      maxConcurrency: 1,
      maxQueue: 0,
      browserFactory: async () => fakeBrowser,
      dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      // Health check
      const health = await fetch(`${base}/health`).then((r) => r.json());
      expect(health.status).toBe("ok");
      expect(health.authConfigured).toBe(true);
      expect(health.maxConcurrency).toBe(1);

      // Missing auth -> 401
      const noAuth = await fetch(`${base}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "https://example.org", storeId: "store-a", userId: "user-1" }),
      });
      expect(noAuth.status).toBe(401);

      // SSRF blocked -> 403
      const ssrf = await fetch(`${base}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer unit-test-token" },
        body: JSON.stringify({ url: "http://169.254.169.254/latest/meta-data/", storeId: "store-a", userId: "user-1" }),
      });
      expect(ssrf.status).toBe(403);

      // Valid request with keepSessionAlive
      const okRes = await fetch(`${base}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer unit-test-token" },
        body: JSON.stringify({
          url: "https://example.org",
          storeId: "store-a",
          userId: "user-1",
          keepSessionAlive: true,
        }),
      });
      expect(okRes.status).toBe(200);
      const okJson = await okRes.json();
      expect(okJson.status).toBe("completed");
      expect(okJson.sessionId).toBeTruthy();
      expect(okJson.textExcerpt).toContain("Chromium ARM64");

      // Cross-tenant session hijack attempt -> 403
      const hijack = await fetch(`${base}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer unit-test-token" },
        body: JSON.stringify({
          url: "https://example.org",
          storeId: "store-b",
          userId: "user-2",
          existingSessionId: okJson.sessionId,
        }),
      });
      expect(hijack.status).toBe(403);
    } finally {
      await server.closeRunner();
    }
  });

  it("blocks redirect to host outside allowedHosts and enforces queue limit 429", async () => {
    const redirectServer = createBrowserRunnerServer({
      token: "unit-test-token",
      browserFactory: async () => makeFakeBrowser({ redirectTo: "https://evil.other/steal" }),
      dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
    });
    await new Promise<void>((resolve) => redirectServer.listen(0, "127.0.0.1", () => resolve()));
    const rPort = (redirectServer.address() as { port: number }).port;
    try {
      const res = await fetch(`http://127.0.0.1:${rPort}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer unit-test-token" },
        body: JSON.stringify({
          url: "https://example.org",
          allowedHosts: ["example.org"],
          storeId: "store-a",
          userId: "user-1",
        }),
      });
      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.error).toMatch(/allowlist/i);
    } finally {
      await redirectServer.closeRunner();
    }

    const busyServer = createBrowserRunnerServer({
      token: "unit-test-token",
      maxConcurrency: 1,
      maxQueue: 0,
      browserFactory: async () => makeFakeBrowser({ delayMs: 400 }),
      dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
    });
    await new Promise<void>((resolve) => busyServer.listen(0, "127.0.0.1", () => resolve()));
    const bPort = (busyServer.address() as { port: number }).port;
    try {
      const req1 = fetch(`http://127.0.0.1:${bPort}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer unit-test-token" },
        body: JSON.stringify({ url: "https://example.org", storeId: "s1", userId: "u1" }),
      });
      await new Promise((r) => setTimeout(r, 20));
      const req2 = await fetch(`http://127.0.0.1:${bPort}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer unit-test-token" },
        body: JSON.stringify({ url: "https://example.org", storeId: "s2", userId: "u2" }),
      });
      expect(req2.status).toBe(429);
      expect((await req1).status).toBe(200);
    } finally {
      await busyServer.closeRunner();
    }
  });
});

describe("browser-automation-runner client — fail-closed & private screenshots", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.WAESY_BROWSER_RUNNER_URL;
    delete process.env.PLAYWRIGHT_CDP_HTTP_ENDPOINT;
    delete process.env.WAESY_BROWSER_RUNNER_TOKEN;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("fails closed when WAESY_BROWSER_RUNNER_TOKEN is missing", async () => {
    process.env.WAESY_BROWSER_RUNNER_URL = "https://browser.example.org/run";
    const res = await executeBrowserAutomationTask({
      url: "https://example.org",
      goal: "Test fail-closed",
      storeId: "store-a",
      userId: "user-1",
    });
    expect(res.status).toBe("failed");
    expect(res.driver).toBe("vps_playwright_cdp");
    expect(res.error).toContain("WAESY_BROWSER_RUNNER_TOKEN");
  });

  it("forwards tenant/session fields and uploads screenshots strictly to private copilot-uploads", async () => {
    process.env.WAESY_BROWSER_RUNNER_URL = "https://browser.example.org/run";
    process.env.WAESY_BROWSER_RUNNER_TOKEN = "client-test-token";

    const fakeShot = Buffer.from("png-private-screenshot-content-with-enough-length").toString("base64");
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          finalUrl: "https://example.org/final",
          title: "Final",
          textExcerpt: "Texto retornado pelo runner.",
          links: ["https://example.org/link"],
          sessionId: "sess-123",
          screenshotBase64: fakeShot,
          steps: [{ action: "navigate", detail: "ok", outcome: "ok" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const res = await executeBrowserAutomationTask({
      url: "https://example.org",
      goal: "Ler página",
      storeId: "store-a",
      userId: "user-1",
      keepSessionAlive: true,
      allowedHosts: ["example.org"],
    });

    expect(res.status).toBe("completed");
    expect(res.sessionId).toBe("sess-123");
    expect(res.textExcerpt).toContain("Texto retornado");
    expect(res.screenshotUrl).toContain("https://signed.local/");
    expect(storageUploadMock).toHaveBeenCalledWith(
      "copilot-uploads",
      expect.stringContaining("browser-shots"),
      expect.any(Buffer),
      expect.any(Object),
    );
    expect(storagePublicUrlMock).not.toHaveBeenCalled();

    const sentBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body || "{}"));
    expect(sentBody.storeId).toBe("store-a");
    expect(sentBody.userId).toBe("user-1");
    expect(sentBody.keepSessionAlive).toBe(true);
    expect(sentBody.allowedHosts).toEqual(["example.org"]);
    expect(fetchSpy.mock.calls[0]?.[1]?.headers?.Authorization).toBe("Bearer client-test-token");
  });
});
