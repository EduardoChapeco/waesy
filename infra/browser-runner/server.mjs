import crypto from "node:crypto";
import http from "node:http";
import { assertPublicUrlWithDns, isHostAllowedByList } from "./ssrf.mjs";

const MAX_BODY_BYTES = 256 * 1024;
const MAX_LINKS = 25;
const MAX_TEXT_CHARS = 6000;
const MAX_INTERACTIVE_ELEMENTS = 40;
const MAX_STEPS = 8;

function sha256Equal(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(payload);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const err = new Error("Payload excede o limite de 256 KB.");
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error("JSON inválido.");
    err.statusCode = 400;
    throw err;
  }
}

function normalizeTenantScope(storeId, userId) {
  const clean = (v) => String(v || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  const store = clean(storeId);
  const user = clean(userId);
  if (!store && !user) return null;
  return `${store || "no-store"}:${user || "no-user"}`;
}

function normalizeInteractiveSteps(body) {
  if (Array.isArray(body.interactiveSteps) && body.interactiveSteps.length > 0) {
    return body.interactiveSteps.slice(0, MAX_STEPS);
  }
  const steps = [];
  if (Array.isArray(body.actions)) {
    for (const a of body.actions.slice(0, MAX_STEPS)) {
      if (!a || typeof a !== "object") continue;
      if (a.type === "open" && a.url) steps.push({ type: "navigate", url: String(a.url) });
      else if (a.type === "click" && a.selector) steps.push({ type: "click", selector: String(a.selector) });
      else if (a.type === "type" && a.selector) {
        steps.push({
          type: "type",
          selector: String(a.selector),
          text: String(a.text || ""),
          submit: Boolean(a.submit),
        });
      } else if (a.type === "scroll") {
        steps.push({ type: "scroll", direction: a.direction || "down" });
      } else if (a.type === "wait") {
        steps.push({ type: "wait", ms: Number(a.ms) || 800 });
      } else if (a.type === "screenshot") {
        steps.push({ type: "screenshot" });
      } else if (a.type === "extract") {
        steps.push({ type: "extract" });
      }
    }
  }
  return steps;
}

async function defaultBrowserFactory() {
  const pw = await import("playwright");
  return pw.chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--no-zygote",
    ],
  });
}

export function createBrowserRunnerServer(options = {}) {
  const runnerToken = String(options.token ?? process.env.WAESY_BROWSER_RUNNER_TOKEN ?? "").trim();
  const maxConcurrency = Math.max(1, Math.min(Number(options.maxConcurrency ?? process.env.MAX_CONCURRENCY ?? 2), 6));
  const maxQueue = Math.max(0, Math.min(Number(options.maxQueue ?? process.env.MAX_QUEUE ?? 6), 32));
  const maxSessions = Math.max(1, Math.min(Number(options.maxSessions ?? process.env.MAX_SESSIONS ?? 4), 12));
  const sessionTtlMs = Math.max(10_000, Math.min(Number(options.sessionTtlMs ?? 5 * 60_000), 15 * 60_000));
  const browserFactory = options.browserFactory || defaultBrowserFactory;
  const dnsLookup = options.dnsLookup;

  let browserPromise = null;
  let activeJobs = 0;
  let queuedJobs = 0;
  const waitQueue = [];
  const sessions = new Map(); // sessionId -> { tenantScope, context, page, timer }

  const cleanupSession = async (sessionId) => {
    const entry = sessions.get(sessionId);
    if (!entry) return;
    sessions.delete(sessionId);
    if (entry.timer) clearTimeout(entry.timer);
    await entry.context?.close?.().catch(() => {});
  };

  const getBrowser = async () => {
    if (!browserPromise) {
      browserPromise = Promise.resolve()
        .then(() => browserFactory())
        .then((browser) => {
          browser?.on?.("disconnected", () => {
            browserPromise = null;
          });
          return browser;
        })
        .catch((err) => {
          browserPromise = null;
          throw err;
        });
    }
    return browserPromise;
  };

  const acquireSlot = async (timeoutMs) => {
    if (activeJobs < maxConcurrency) {
      activeJobs += 1;
      return;
    }
    if (queuedJobs >= maxQueue) {
      const err = new Error("Fila do navegador cheia. Tente novamente em instantes.");
      err.statusCode = 429;
      throw err;
    }
    queuedJobs += 1;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waitQueue.indexOf(item);
        if (idx >= 0) waitQueue.splice(idx, 1);
        queuedJobs = Math.max(0, queuedJobs - 1);
        const err = new Error("Tempo limite aguardando slot no navegador.");
        err.statusCode = 429;
        reject(err);
      }, Math.min(timeoutMs, 15_000));
      const item = {
        resolve: () => {
          clearTimeout(timer);
          queuedJobs = Math.max(0, queuedJobs - 1);
          activeJobs += 1;
          resolve();
        },
        reject: (err) => {
          clearTimeout(timer);
          queuedJobs = Math.max(0, queuedJobs - 1);
          reject(err);
        },
      };
      waitQueue.push(item);
    });
  };

  const releaseSlot = () => {
    activeJobs = Math.max(0, activeJobs - 1);
    const next = waitQueue.shift();
    if (next) next.resolve();
  };

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || "/", "http://127.0.0.1");

    if (req.method === "GET" && urlObj.pathname === "/health") {
      const mem = process.memoryUsage();
      return sendJson(res, 200, {
        status: runnerToken ? "ok" : "misconfigured",
        authConfigured: Boolean(runnerToken),
        arch: process.arch,
        platform: process.platform,
        memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
        activeJobs,
        queuedJobs,
        activeSessions: sessions.size,
        maxSessions,
        maxConcurrency,
        maxQueue,
      });
    }

    if (req.method !== "POST" || urlObj.pathname !== "/run") {
      return sendJson(res, 404, { error: "Endpoint não encontrado." });
    }

    // Fail-closed Bearer authentication
    if (!runnerToken) {
      return sendJson(res, 503, { error: "WAESY_BROWSER_RUNNER_TOKEN não configurado no runner." });
    }
    const authHeader = String(req.headers.authorization || "");
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!bearer || !sha256Equal(bearer, runnerToken)) {
      return sendJson(res, 401, { error: "Não autorizado." });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, err.statusCode || 400, { error: err.message });
    }

    const rawUrl = String(body.url || "").trim();
    if (!rawUrl) {
      return sendJson(res, 400, { error: "Campo url é obrigatório." });
    }

    const allowedHosts = Array.isArray(body.allowedHosts)
      ? body.allowedHosts.map((h) => String(h || "").trim()).filter(Boolean).slice(0, 30)
      : [];

    let safeUrlObj;
    try {
      safeUrlObj = await assertPublicUrlWithDns(rawUrl, { dnsLookup });
    } catch (err) {
      return sendJson(res, 403, {
        status: "failed",
        error: err.message,
        steps: [{ action: `ssrf_guard:${rawUrl}`, detail: err.message, outcome: "blocked" }],
      });
    }

    const safeUrl = safeUrlObj.toString();
    if (allowedHosts.length > 0 && !isHostAllowedByList(safeUrl, safeUrl, allowedHosts)) {
      return sendJson(res, 403, {
        status: "failed",
        error: "Domínio fora da lista de hosts permitidos.",
        steps: [{ action: `allowlist:${safeUrl}`, detail: "Host fora da allowlist", outcome: "blocked" }],
      });
    }

    const tenantScope = normalizeTenantScope(body.storeId, body.userId);
    if (!tenantScope) {
      return sendJson(res, 400, { error: "Identidade de tenant (storeId ou userId) obrigatória." });
    }

    const existingSessionId = body.existingSessionId
      ? String(body.existingSessionId).trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128)
      : "";
    const keepSessionAlive = Boolean(body.keepSessionAlive);
    if (existingSessionId) {
      const existing = sessions.get(existingSessionId);
      if (existing && existing.tenantScope !== tenantScope) {
        return sendJson(res, 403, {
          status: "failed",
          error: "Acesso negado: sessão pertence a outro tenant.",
          steps: [{ action: "session_isolation", detail: "Tenant divergente", outcome: "blocked" }],
        });
      }
    }
    if (keepSessionAlive && !existingSessionId && sessions.size >= maxSessions) {
      return sendJson(res, 429, {
        status: "failed",
        error: "Limite de sessões persistentes atingido.",
        steps: [{ action: "session_limit", detail: `maxSessions=${maxSessions}`, outcome: "blocked" }],
      });
    }

    const timeoutMs = Math.min(Math.max(Number(body.timeoutMs || 22_000), 3_000), 45_000);
    const viewport = {
      width: Math.min(Math.max(Number(body.viewport?.width || 1280), 360), 1920),
      height: Math.min(Math.max(Number(body.viewport?.height || 800), 480), 1200),
    };
    const stepsInput = normalizeInteractiveSteps(body);
    const stepsExecuted = [];

    try {
      await acquireSlot(timeoutMs);
    } catch (err) {
      return sendJson(res, err.statusCode || 429, { status: "failed", error: err.message });
    }

    let sessionId = existingSessionId && sessions.has(existingSessionId) ? existingSessionId : crypto.randomUUID();
    let context = null;
    let page = null;
    let reused = false;

    try {
      if (existingSessionId && sessions.has(existingSessionId)) {
        const entry = sessions.get(existingSessionId);
        if (entry.timer) clearTimeout(entry.timer);
        context = entry.context;
        page = entry.page;
        reused = true;
      } else {
        const browser = await getBrowser();
        context = await browser.newContext({
          viewport,
          ignoreHTTPSErrors: false,
          acceptDownloads: false,
        });
        page = await context.newPage();
        page.setDefaultTimeout(Math.min(timeoutMs, 15_000));
        // SSRF route guard on every request/subresource/redirect
        if (typeof page.route === "function") {
          await page.route("**/*", async (route) => {
            const reqUrl = route.request().url();
            if (reqUrl.startsWith("data:") || reqUrl.startsWith("blob:") || reqUrl === "about:blank") {
              return route.continue();
            }
            try {
              await assertPublicUrlWithDns(reqUrl, { dnsLookup });
              return route.continue();
            } catch {
              return route.abort("blockedbyclient");
            }
          });
        }
      }

      const deadline = Date.now() + timeoutMs;
      const checkDeadline = () => {
        if (Date.now() > deadline) {
          throw new Error("Timeout excedido durante navegação.");
        }
      };

      await page.goto(safeUrl, {
        waitUntil: "domcontentloaded",
        timeout: Math.max(3_000, deadline - Date.now()),
      });
      stepsExecuted.push({ action: `navigate:${safeUrl}`, detail: "Página carregada", outcome: "ok" });

      // Validate post-redirect final URL against SSRF & allowlist
      const afterNavUrl = String(page.url?.() || safeUrl);
      await assertPublicUrlWithDns(afterNavUrl, { dnsLookup });
      if (allowedHosts.length > 0 && !isHostAllowedByList(afterNavUrl, safeUrl, allowedHosts)) {
        await cleanupSession(sessionId);
        if (!reused && context) await context.close?.().catch(() => {});
        return sendJson(res, 403, {
          status: "failed",
          finalUrl: afterNavUrl,
          error: "Redirecionamento para host fora da allowlist bloqueado.",
          steps: [
            ...stepsExecuted,
            { action: `redirect:${afterNavUrl}`, detail: "Host fora da allowlist", outcome: "blocked" },
          ],
        });
      }

      for (const step of stepsInput) {
        checkDeadline();
        try {
          if (step.type === "navigate" && step.url) {
            const nextSafe = await assertPublicUrlWithDns(step.url, { dnsLookup });
            if (allowedHosts.length > 0 && !isHostAllowedByList(nextSafe.toString(), safeUrl, allowedHosts)) {
              stepsExecuted.push({ action: `navigate:${step.url}`, detail: "Host fora da allowlist", outcome: "blocked" });
              break;
            }
            await page.goto(nextSafe.toString(), {
              waitUntil: "domcontentloaded",
              timeout: Math.max(2_000, deadline - Date.now()),
            });
            stepsExecuted.push({ action: `navigate:${nextSafe}`, detail: "Navegação concluída", outcome: "ok" });
          } else if (step.type === "click" && step.selector) {
            await page.click(step.selector, { timeout: 6_000 });
            stepsExecuted.push({ action: `click:${step.selector}`, detail: "Clique executado", outcome: "ok" });
          } else if (step.type === "type" && step.selector) {
            await page.fill(step.selector, String(step.text || ""), { timeout: 6_000 });
            if (step.submit) await page.keyboard?.press?.("Enter");
            stepsExecuted.push({ action: `type:${step.selector}`, detail: "Texto preenchido", outcome: "ok" });
          } else if (step.type === "scroll") {
            await page.evaluate?.((dir) => {
              if (dir === "top") window.scrollTo(0, 0);
              else if (dir === "bottom") window.scrollTo(0, document.body.scrollHeight);
              else if (dir === "up") window.scrollBy(0, -500);
              else window.scrollBy(0, 500);
            }, step.direction || "down");
            stepsExecuted.push({ action: `scroll:${step.direction || "down"}`, detail: "Rolagem executada", outcome: "ok" });
          } else if (step.type === "wait") {
            const ms = Math.min(Math.max(Number(step.ms || 800), 100), 5_000);
            await new Promise((r) => setTimeout(r, ms));
            stepsExecuted.push({ action: `wait:${ms}ms`, detail: "Aguardou estabilização", outcome: "ok" });
          } else if (step.type === "screenshot") {
            if (typeof page.screenshot === "function") {
              await page.screenshot({ type: "png", fullPage: false });
            }
            stepsExecuted.push({ action: "screenshot", detail: "Captura intermediária executada", outcome: "ok" });
          } else if (step.type === "extract") {
            const extractedLen = await page.evaluate?.((sel) => {
              const target = sel ? document.querySelector(sel) : document.body;
              return String(target?.innerText || "").trim().length;
            }, step.selector || null);
            stepsExecuted.push({
              action: `extract:${step.selector || "body"}`,
              detail: `Texto verificado (${Number(extractedLen || 0)} chars)`,
              outcome: "ok",
            });
          }
        } catch (stepErr) {
          stepsExecuted.push({
            action: `${step.type}:${step.selector || step.url || ""}`,
            detail: stepErr.message || "Falha na etapa",
            outcome: "error",
          });
        }
      }

      const finalUrl = String(page.url?.() || safeUrl);
      await assertPublicUrlWithDns(finalUrl, { dnsLookup });
      if (allowedHosts.length > 0 && !isHostAllowedByList(finalUrl, safeUrl, allowedHosts)) {
        await cleanupSession(sessionId);
        if (!reused && context) await context.close?.().catch(() => {});
        return sendJson(res, 403, {
          status: "failed",
          finalUrl,
          error: "URL final fora da allowlist bloqueada.",
          steps: stepsExecuted,
        });
      }

      const extracted = (await page.evaluate?.(() => {
        const text = String(document.body?.innerText || "").replace(/\s+/g, " ").trim();
        const links = Array.from(document.querySelectorAll("a[href]"))
          .map((a) => a.href)
          .filter((h) => /^https?:\/\//i.test(h));
        const interactiveElements = Array.from(
          document.querySelectorAll("button, a[href], input, select, textarea"),
        )
          .slice(0, 40)
          .map((el, idx) => ({
            tag: el.tagName.toLowerCase(),
            selector: el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}:nth-of-type(${idx + 1})`,
            label: String(el.innerText || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").trim().slice(0, 80),
          }));
        return { text, links, interactiveElements };
      })) || { text: "", links: [], interactiveElements: [] };

      const title = String((await page.title?.()) || finalUrl);
      let screenshotBase64 = undefined;
      if (body.captureScreenshot !== false && typeof page.screenshot === "function") {
        const buf = await page.screenshot({ type: "png", fullPage: false });
        if (buf && buf.byteLength > 0 && buf.byteLength <= 8 * 1024 * 1024) {
          screenshotBase64 = Buffer.from(buf).toString("base64");
        }
      }

      if (keepSessionAlive) {
        const timer = setTimeout(() => {
          void cleanupSession(sessionId);
        }, sessionTtlMs);
        timer.unref?.();
        sessions.set(sessionId, { tenantScope, context, page, timer });
      } else {
        await cleanupSession(sessionId);
        if (!reused && context) await context.close?.().catch(() => {});
      }

      const textExcerpt = String(extracted.text || "").slice(0, MAX_TEXT_CHARS);
      return sendJson(res, 200, {
        status: "completed",
        sessionId: keepSessionAlive ? sessionId : undefined,
        finalUrl,
        title,
        text: textExcerpt,
        textExcerpt,
        links: Array.isArray(extracted.links) ? extracted.links.slice(0, MAX_LINKS) : [],
        interactiveElements: Array.isArray(extracted.interactiveElements)
          ? extracted.interactiveElements.slice(0, MAX_INTERACTIVE_ELEMENTS)
          : [],
        screenshotBase64,
        steps: stepsExecuted,
      });
    } catch (err) {
      await cleanupSession(sessionId);
      if (!reused && context) await context.close?.().catch(() => {});
      return sendJson(res, 500, {
        status: "failed",
        error: err.message || "Falha interna no runner Playwright.",
        steps: [
          ...stepsExecuted,
          { action: "runner_error", detail: err.message || "erro", outcome: "error" },
        ],
      });
    } finally {
      releaseSlot();
    }
  });

  server.closeRunner = async () => {
    for (const id of Array.from(sessions.keys())) {
      await cleanupSession(id);
    }
    if (browserPromise) {
      const b = await browserPromise.catch(() => null);
      await b?.close?.().catch(() => {});
      browserPromise = null;
    }
    await new Promise((resolve) => server.close(() => resolve()));
  };

  return server;
}

const isDirectRun =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop());

if (isDirectRun) {
  const port = Number(process.env.PORT || 3002);
  const host = process.env.HOST || "127.0.0.1";
  const server = createBrowserRunnerServer();
  server.listen(port, host, () => {
    console.info(
      JSON.stringify({
        event: "waesy_browser_runner_started",
        host,
        port,
        arch: process.arch,
        authConfigured: Boolean(process.env.WAESY_BROWSER_RUNNER_TOKEN),
      }),
    );
  });
}
