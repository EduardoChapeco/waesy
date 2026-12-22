import { describe, expect, it, vi } from "vitest";
import {
  CLOUDFLARE_SSRF_SECURITY_BLOCKER,
  isCloudflareBrowserRunEnabled,
  runCloudflareBrowserFallback,
  type CloudflareBrowserLauncher,
} from "@/lib/ai/cloudflare-browser-run-adapter";

/**
 * TESTES 100% SIMULADOS (MOCK):
 * Nenhum binding real da Cloudflare, pacote @cloudflare/playwright/@cloudflare/puppeteer,
 * navegador remoto ou rede externa é utilizado.
 */
function makeMockLauncher(opts?: {
  throwError?: Error;
  redirectTo?: string;
  screenshotBytes?: Uint8Array;
}) {
  const closePage = vi.fn(async () => {});
  const closeContext = vi.fn(async () => {});
  const closeBrowser = vi.fn(async () => {});
  const launch = vi.fn(async () => ({
    newContext: async () => ({
      newPage: async () => ({
        setDefaultTimeout: () => {},
        route: async () => {},
        goto: async () => {
          if (opts?.throwError) throw opts.throwError;
        },
        url: () => opts?.redirectTo || "https://example.org/ok",
        title: async () => "Exemplo Cloudflare Mock",
        evaluate: async () => ({
          text: "Texto simulado do adapter.",
          links: ["https://example.org/sobre"],
        }),
        screenshot: async () =>
          opts?.screenshotBytes ||
          new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]),
        close: closePage,
      }),
      close: closeContext,
    }),
    close: closeBrowser,
  }));
  return {
    launcher: { launch } as CloudflareBrowserLauncher,
    spies: { launch, closePage, closeContext, closeBrowser },
  };
}

describe("cloudflare-browser-run-adapter (100% MOCK — disabled by default)", () => {
  it("stays disabled by default when CLOUDFLARE_BROWSER_RUN_ENABLED is unset", async () => {
    expect(isCloudflareBrowserRunEnabled({})).toBe(false);
    const { launcher, spies } = makeMockLauncher();
    const res = await runCloudflareBrowserFallback({
      url: "https://example.org",
      goal: "Ler página",
      storeId: "store-a",
      allowedHosts: ["example.org"],
      browserBinding: {},
      launcher,
      env: {},
    });
    expect(res.status).toBe("disabled");
    expect(res.liveViewerUrl).toBeUndefined();
    expect(res.ssrfBlockerNote).toBe(CLOUDFLARE_SSRF_SECURITY_BLOCKER);
    expect(spies.launch).not.toHaveBeenCalled();
  });

  it("blocks execution without explicit allowedHosts or tenant identity (fail-closed)", async () => {
    const { launcher, spies } = makeMockLauncher();
    const noTenant = await runCloudflareBrowserFallback({
      url: "https://example.org",
      goal: "Sem tenant",
      allowedHosts: ["example.org"],
      browserBinding: {},
      launcher,
      env: { CLOUDFLARE_BROWSER_RUN_ENABLED: "true" },
    });
    expect(noTenant.status).toBe("failed");
    expect(spies.launch).not.toHaveBeenCalled();

    const noAllowlist = await runCloudflareBrowserFallback({
      url: "https://example.org",
      goal: "Sem allowlist",
      storeId: "store-a",
      browserBinding: {},
      launcher,
      env: { CLOUDFLARE_BROWSER_RUN_ENABLED: "true" },
    });
    expect(noAllowlist.status).toBe("disabled");
    expect(spies.launch).not.toHaveBeenCalled();
  });

  it("blocks SSRF targets and post-redirect escape outside allowlist", async () => {
    const { launcher, spies } = makeMockLauncher({ redirectTo: "https://evil.other/secret" });
    const privateRes = await runCloudflareBrowserFallback({
      url: "http://169.254.169.254/latest/meta-data/",
      goal: "SSRF test",
      storeId: "store-a",
      allowedHosts: ["example.org"],
      browserBinding: {},
      launcher,
      env: { CLOUDFLARE_BROWSER_RUN_ENABLED: "true" },
    });
    expect(privateRes.status).toBe("failed");
    expect(privateRes.stepsExecuted[0]?.outcome).toBe("blocked");

    const redirectRes = await runCloudflareBrowserFallback({
      url: "https://example.org",
      goal: "Redirect test",
      storeId: "store-a",
      allowedHosts: ["example.org"],
      browserBinding: {},
      launcher,
      env: { CLOUDFLARE_BROWSER_RUN_ENABLED: "true" },
    });
    expect(redirectRes.status).toBe("failed");
    expect(redirectRes.stepsExecuted.some((s) => s.outcome === "blocked")).toBe(true);
    expect(spies.closePage).toHaveBeenCalled();
    expect(spies.closeContext).toHaveBeenCalled();
    expect(spies.closeBrowser).toHaveBeenCalled();
  });

  it("handles 429 quota exhaustion cleanly and closes resources", async () => {
    const { launcher, spies } = makeMockLauncher({
      throwError: new Error("429: Browser time limit exceeded"),
    });
    const res = await runCloudflareBrowserFallback({
      url: "https://example.org",
      goal: "Quota test",
      storeId: "store-a",
      allowedHosts: ["example.org"],
      browserBinding: {},
      launcher,
      env: { CLOUDFLARE_BROWSER_RUN_ENABLED: "true" },
    });
    expect(res.status).toBe("failed");
    expect(res.quotaExceeded).toBe(true);
    expect(res.liveViewerUrl).toBeUndefined();
    expect(spies.closeBrowser).toHaveBeenCalled();
  });

  it("completes mocked happy path with screenshotBase64 and no liveViewerUrl", async () => {
    const { launcher, spies } = makeMockLauncher();
    const res = await runCloudflareBrowserFallback({
      url: "https://example.org",
      goal: "Happy path",
      storeId: "store-a",
      userId: "user-1",
      allowedHosts: ["example.org"],
      browserBinding: {},
      launcher,
      env: { CLOUDFLARE_BROWSER_RUN_ENABLED: "true" },
    });
    expect(res.status).toBe("completed");
    expect(res.driver).toBe("cloudflare_browser_run");
    expect(res.screenshotBase64).toBeTruthy();
    expect(res.liveViewerUrl).toBeUndefined();
    expect(spies.closePage).toHaveBeenCalled();
    expect(spies.closeContext).toHaveBeenCalled();
    expect(spies.closeBrowser).toHaveBeenCalled();
  });
});
