/**
 * cloudflare-browser-run-adapter.ts
 *
 * Adapter OPCIONAL, DESATIVADO POR PADRÃO, para Cloudflare Browser Rendering (Browser Run)
 * no plano gratuito (Workers Free: 10 min/dia, 3 browsers simultâneos, 1 instância/20s).
 *
 * ⚠️ STATUS DE SEGURANÇA (SSRF / DNS REBINDING):
 * Em Cloudflare Workers gerenciados NÃO é possível provar blindagem completa contra
 * DNS rebinding entre a validação prévia na Worker e a conexão TCP feita pelo Chromium
 * gerenciado pela Cloudflare (não há iptables de egress por container nem pinning DNS).
 *
 * Por esse motivo, este adapter:
 * - Permanece DESATIVADO por padrão (`CLOUDFLARE_BROWSER_RUN_ENABLED !== "true"`).
 * - Exige `allowedHosts` não-vazio (fail-closed) além de `isPublicHttpUrl`.
 * - Nunca substitui o runner principal (`vps_playwright_cdp`).
 * - Nunca promete `liveViewerUrl` (retorna sempre `undefined`).
 * - Não importa `@cloudflare/puppeteer` ou `@cloudflare/playwright` diretamente
 *   (nenhum pacote adicional instalado neste repositório).
 */

import { isPublicHttpUrl } from "@/lib/mining/contact-extractor";
import { isHostAllowed } from "@/lib/web-agent/agent-core";

export const CLOUDFLARE_BROWSER_RUN_LIMITS = {
  maxDailyMinutes: 10,
  maxConcurrentBrowsers: 3,
  minSpawnIntervalSeconds: 20,
  inactivityTimeoutSeconds: 60,
  maxJobTimeoutMs: 45_000,
  minJobTimeoutMs: 3_000,
  maxScreenshotBytes: 8 * 1024 * 1024,
  maxTextChars: 6_000,
  maxLinks: 25,
} as const;

export const CLOUDFLARE_SSRF_SECURITY_BLOCKER =
  "SSRF/DNS rebinding não comprovável em Chromium gerenciado na Cloudflare sem política externa de egress/allowlist rígida. Adapter mantido desativado por padrão." as const;

export interface CloudflareBrowserPage {
  setDefaultTimeout?: (ms: number) => void;
  setRequestInterception?: (enabled: boolean) => Promise<void>;
  route?: (
    pattern: string,
    handler: (route: {
      request: () => { url: () => string };
      continue: () => Promise<void>;
      abort: (reason?: string) => Promise<void>;
    }) => Promise<void> | void,
  ) => Promise<void>;
  goto: (url: string, opts?: { waitUntil?: string; timeout?: number }) => Promise<unknown>;
  url: () => string;
  title: () => Promise<string>;
  evaluate: <T = unknown>(fn: () => T) => Promise<T>;
  screenshot: (opts?: { type?: "png"; fullPage?: boolean }) => Promise<Uint8Array | ArrayBuffer | string>;
  close?: () => Promise<void>;
}

export interface CloudflareBrowserContext {
  newPage: () => Promise<CloudflareBrowserPage>;
  close: () => Promise<void>;
}

export interface CloudflareBrowserInstance {
  newContext?: (opts?: { viewport?: { width: number; height: number } }) => Promise<CloudflareBrowserContext>;
  newPage?: () => Promise<CloudflareBrowserPage>;
  close: () => Promise<void>;
}

/**
 * Interface injetável compatível com a futura biblioteca oficial
 * (`@cloudflare/playwright` ou `@cloudflare/puppeteer`) sem instalá-la agora.
 */
export interface CloudflareBrowserLauncher {
  launch: (binding: unknown) => Promise<CloudflareBrowserInstance>;
}

export interface CloudflareBrowserRunInput {
  url: string;
  goal: string;
  storeId?: string;
  userId?: string;
  allowedHosts?: string[];
  captureScreenshot?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  browserBinding?: unknown;
  launcher?: CloudflareBrowserLauncher;
  env?: Record<string, string | undefined>;
}

export interface CloudflareBrowserRunResult {
  status: "completed" | "failed" | "disabled" | "aborted";
  driver: "cloudflare_browser_run";
  requestedUrl: string;
  finalUrl: string;
  title: string;
  textExcerpt: string;
  links: string[];
  screenshotBase64?: string;
  /** Sempre undefined: Browser Run gratuito não oferece live view interativo. */
  liveViewerUrl: undefined;
  quotaExceeded: boolean;
  ssrfBlockerNote: string;
  stepsExecuted: Array<{
    action: string;
    detail: string;
    outcome: "ok" | "blocked" | "error";
  }>;
  error?: string;
}

export function isCloudflareBrowserRunEnabled(
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
): boolean {
  return String(env.CLOUDFLARE_BROWSER_RUN_ENABLED || "").trim().toLowerCase() === "true";
}

function isQuotaExceededError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || "");
  return /\b429\b|browser time limit exceeded|quota|rate limit/i.test(raw);
}

function toBase64Png(raw: Uint8Array | ArrayBuffer | string): string | undefined {
  let buf: Uint8Array;
  if (typeof raw === "string") {
    const cleaned = raw.replace(/^data:image\/png;base64,/i, "").trim();
    if (!cleaned) return undefined;
    buf = Buffer.from(cleaned, "base64");
  } else if (raw instanceof ArrayBuffer) {
    buf = new Uint8Array(raw);
  } else {
    buf = raw;
  }
  if (buf.byteLength === 0 || buf.byteLength > CLOUDFLARE_BROWSER_RUN_LIMITS.maxScreenshotBytes) {
    return undefined;
  }
  return Buffer.from(buf).toString("base64");
}

function baseDisabledResult(url: string, reason: string): CloudflareBrowserRunResult {
  return {
    status: "disabled",
    driver: "cloudflare_browser_run",
    requestedUrl: url,
    finalUrl: url,
    title: "Cloudflare Browser Run desativado",
    textExcerpt: "",
    links: [],
    liveViewerUrl: undefined,
    quotaExceeded: false,
    ssrfBlockerNote: CLOUDFLARE_SSRF_SECURITY_BLOCKER,
    stepsExecuted: [{ action: "cf_browser_gate", detail: reason, outcome: "blocked" }],
    error: reason,
  };
}

export async function runCloudflareBrowserFallback(
  input: CloudflareBrowserRunInput,
): Promise<CloudflareBrowserRunResult> {
  const env = input.env ?? (typeof process !== "undefined" ? process.env : {});

  // 1. Disabled by default (fail-closed)
  if (!isCloudflareBrowserRunEnabled(env)) {
    return baseDisabledResult(
      input.url,
      "CLOUDFLARE_BROWSER_RUN_ENABLED não está 'true'. Adapter mantido desativado por padrão.",
    );
  }

  // 2. Abort check
  if (input.signal?.aborted) {
    return {
      status: "aborted",
      driver: "cloudflare_browser_run",
      requestedUrl: input.url,
      finalUrl: input.url,
      title: "Execução cancelada",
      textExcerpt: "",
      links: [],
      liveViewerUrl: undefined,
      quotaExceeded: false,
      ssrfBlockerNote: CLOUDFLARE_SSRF_SECURITY_BLOCKER,
      stepsExecuted: [{ action: "abort", detail: "Cancelado antes da abertura.", outcome: "blocked" }],
      error: "Execução cancelada pelo usuário.",
    };
  }

  // 3. Tenant identity required (fail-closed)
  const storeId = String(input.storeId || "").trim();
  const userId = String(input.userId || "").trim();
  if (!storeId && !userId) {
    return {
      status: "failed",
      driver: "cloudflare_browser_run",
      requestedUrl: input.url,
      finalUrl: input.url,
      title: "Identidade obrigatória",
      textExcerpt: "",
      links: [],
      liveViewerUrl: undefined,
      quotaExceeded: false,
      ssrfBlockerNote: CLOUDFLARE_SSRF_SECURITY_BLOCKER,
      stepsExecuted: [{ action: "tenant_check", detail: "storeId/userId ausentes.", outcome: "blocked" }],
      error: "Identidade de tenant (storeId ou userId) obrigatória.",
    };
  }

  // 4. SSRF guard + mandatory explicit allowlist (defensive requirement for managed CF runtime)
  if (!isPublicHttpUrl(input.url)) {
    return {
      status: "failed",
      driver: "cloudflare_browser_run",
      requestedUrl: input.url,
      finalUrl: input.url,
      title: "URL bloqueada por política SSRF",
      textExcerpt: "",
      links: [],
      liveViewerUrl: undefined,
      quotaExceeded: false,
      ssrfBlockerNote: CLOUDFLARE_SSRF_SECURITY_BLOCKER,
      stepsExecuted: [{ action: `ssrf_guard:${input.url}`, detail: "URL não pública bloqueada.", outcome: "blocked" }],
      error: "URL bloqueada pela proteção SSRF.",
    };
  }

  const allowedHosts = Array.isArray(input.allowedHosts)
    ? input.allowedHosts.map((h) => String(h || "").trim()).filter(Boolean)
    : [];
  if (allowedHosts.length === 0) {
    return baseDisabledResult(
      input.url,
      "allowedHosts explícito é obrigatório no Cloudflare Browser Run devido ao limite de comprovação anti-DNS-rebinding.",
    );
  }
  if (!isHostAllowed(input.url, input.url, allowedHosts)) {
    return {
      status: "failed",
      driver: "cloudflare_browser_run",
      requestedUrl: input.url,
      finalUrl: input.url,
      title: "Host não autorizado",
      textExcerpt: "",
      links: [],
      liveViewerUrl: undefined,
      quotaExceeded: false,
      ssrfBlockerNote: CLOUDFLARE_SSRF_SECURITY_BLOCKER,
      stepsExecuted: [{ action: `allowlist:${input.url}`, detail: "Host fora de allowedHosts.", outcome: "blocked" }],
      error: "Domínio fora da lista de hosts permitidos.",
    };
  }

  // 5. Binding & launcher must be explicitly injected (no implicit package import)
  if (!input.browserBinding || !input.launcher) {
    return baseDisabledResult(
      input.url,
      "Binding BROWSER e/ou biblioteca oficial (@cloudflare/playwright ou @cloudflare/puppeteer) ausentes.",
    );
  }

  const timeoutMs = Math.min(
    Math.max(input.timeoutMs ?? 20_000, CLOUDFLARE_BROWSER_RUN_LIMITS.minJobTimeoutMs),
    CLOUDFLARE_BROWSER_RUN_LIMITS.maxJobTimeoutMs,
  );

  let browser: CloudflareBrowserInstance | null = null;
  let context: CloudflareBrowserContext | null = null;
  let page: CloudflareBrowserPage | null = null;
  const stepsExecuted: CloudflareBrowserRunResult["stepsExecuted"] = [];

  try {
    browser = await input.launcher.launch(input.browserBinding);
    if (browser.newContext) {
      context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      page = await context.newPage();
    } else if (browser.newPage) {
      page = await browser.newPage();
    } else {
      throw new Error("Launcher incompatível: nem newContext nem newPage disponíveis.");
    }

    page.setDefaultTimeout?.(timeoutMs);

    if (typeof page.route === "function") {
      await page.route("**/*", async (route) => {
        const reqUrl = route.request().url();
        if (reqUrl.startsWith("data:") || reqUrl.startsWith("blob:") || reqUrl === "about:blank") {
          return route.continue();
        }
        if (!isPublicHttpUrl(reqUrl) || !isHostAllowed(reqUrl, input.url, allowedHosts)) {
          return route.abort("blockedbyclient");
        }
        return route.continue();
      });
    }

    await page.goto(input.url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    const finalUrl = String(page.url() || input.url);
    if (!isPublicHttpUrl(finalUrl) || !isHostAllowed(finalUrl, input.url, allowedHosts)) {
      return {
        status: "failed",
        driver: "cloudflare_browser_run",
        requestedUrl: input.url,
        finalUrl,
        title: "Redirecionamento bloqueado",
        textExcerpt: "",
        links: [],
        liveViewerUrl: undefined,
        quotaExceeded: false,
        ssrfBlockerNote: CLOUDFLARE_SSRF_SECURITY_BLOCKER,
        stepsExecuted: [
          ...stepsExecuted,
          { action: `redirect:${finalUrl}`, detail: "Host pós-redirect bloqueado.", outcome: "blocked" },
        ],
        error: "Redirecionamento fora da política SSRF/allowlist.",
      };
    }
    stepsExecuted.push({ action: `navigate:${finalUrl}`, detail: "Página carregada.", outcome: "ok" });

    const extracted = await page.evaluate<{ text?: string; links?: string[] }>(() => {
      const text = String(document.body?.innerText || "").replace(/\s+/g, " ").trim();
      const links = Array.from(document.querySelectorAll("a[href]"))
        .map((a) => (a as HTMLAnchorElement).href)
        .filter((h) => /^https?:\/\//i.test(h));
      return { text, links };
    });
    const title = String((await page.title()) || finalUrl);

    let screenshotBase64: string | undefined;
    if (input.captureScreenshot !== false) {
      const rawShot = await page.screenshot({ type: "png", fullPage: false });
      screenshotBase64 = toBase64Png(rawShot);
    }

    return {
      status: "completed",
      driver: "cloudflare_browser_run",
      requestedUrl: input.url,
      finalUrl,
      title,
      textExcerpt: String(extracted?.text || "").slice(0, CLOUDFLARE_BROWSER_RUN_LIMITS.maxTextChars),
      links: Array.isArray(extracted?.links)
        ? extracted.links.slice(0, CLOUDFLARE_BROWSER_RUN_LIMITS.maxLinks)
        : [],
      screenshotBase64,
      liveViewerUrl: undefined,
      quotaExceeded: false,
      ssrfBlockerNote: CLOUDFLARE_SSRF_SECURITY_BLOCKER,
      stepsExecuted,
    };
  } catch (err) {
    const quotaExceeded = isQuotaExceededError(err);
    const message = quotaExceeded
      ? "Cota gratuita do Cloudflare Browser Run atingida (10 min/dia ou limite 429)."
      : err instanceof Error
        ? err.message
        : String(err || "Falha no Cloudflare Browser Run.");
    return {
      status: "failed",
      driver: "cloudflare_browser_run",
      requestedUrl: input.url,
      finalUrl: input.url,
      title: quotaExceeded ? "Cota excedida" : "Falha no navegador Cloudflare",
      textExcerpt: "",
      links: [],
      liveViewerUrl: undefined,
      quotaExceeded,
      ssrfBlockerNote: CLOUDFLARE_SSRF_SECURITY_BLOCKER,
      stepsExecuted: [
        ...stepsExecuted,
        { action: "cf_browser_error", detail: message, outcome: "error" },
      ],
      error: message,
    };
  } finally {
    await page?.close?.().catch(() => {});
    await context?.close?.().catch(() => {});
    await browser?.close?.().catch(() => {});
  }
}
