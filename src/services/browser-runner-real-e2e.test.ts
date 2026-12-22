import { describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createBrowserRunnerServer } from "../../infra/browser-runner/server.mjs";

const CHROME_CANDIDATES = [
  path.join(
    process.env.LOCALAPPDATA || "",
    "ms-playwright",
    "chromium_headless_shell-1228",
    "chrome-headless-shell-win64",
    "chrome-headless-shell.exe",
  ),
  path.join(
    process.env.LOCALAPPDATA || "",
    "ms-playwright",
    "chromium-1228",
    "chrome-win64",
    "chrome.exe",
  ),
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

const CHROME_BIN = CHROME_CANDIDATES.find((p) => p && fs.existsSync(p));

async function cdpCall(ws: WebSocket, id: number, method: string, params: Record<string, any> = {}) {
  return new Promise<any>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 10000);
    const onMsg = (ev: MessageEvent) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id === id) {
        clearTimeout(timer);
        ws.removeEventListener("message", onMsg);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    };
    ws.addEventListener("message", onMsg);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

describe("REAL LOCAL E2E — already-installed headless Chromium via CDP + runner SSRF", () => {
  it.skipIf(!CHROME_BIN)(
    "launches real local Chromium, clicks DOM button, extracts text, and captures real PNG screenshot",
    async () => {
      const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "waesy-cdp-e2e-"));
      const proc = spawn(
        CHROME_BIN!,
        [
          "--headless=new",
          "--no-sandbox",
          "--disable-gpu",
          "--disable-dev-shm-usage",
          "--remote-debugging-port=0",
          `--user-data-dir=${userDataDir}`,
          "about:blank",
        ],
        { stdio: ["ignore", "pipe", "pipe"] },
      );

      let wsUrl = "";
      try {
        wsUrl = await new Promise<string>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("Chromium DevTools WS not emitted")), 15000);
          const scan = (chunk: Buffer) => {
            const m = chunk.toString("utf8").match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
            if (m) {
              clearTimeout(timer);
              resolve(m[1]);
            }
          };
          proc.stderr.on("data", scan);
          proc.stdout.on("data", scan);
          proc.on("exit", (code) => {
            clearTimeout(timer);
            reject(new Error(`Chromium exited early with code ${code}`));
          });
        });

        const port = new URL(wsUrl).port;
        const targetsRes = await fetch(`http://127.0.0.1:${port}/json/list`);
        const targets = (await targetsRes.json()) as Array<{ type: string; webSocketDebuggerUrl?: string }>;
        const pageTarget = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
        expect(pageTarget?.webSocketDebuggerUrl).toBeTruthy();

        const ws = new WebSocket(pageTarget!.webSocketDebuggerUrl!);
        await new Promise<void>((resolve, reject) => {
          ws.addEventListener("open", () => resolve());
          ws.addEventListener("error", () => reject(new Error("CDP WS open error")));
        });

        try {
          let seq = 1;
          await cdpCall(ws, seq++, "Page.enable");
          await cdpCall(ws, seq++, "Runtime.enable");
          const html = encodeURIComponent(
            "<!doctype html><html><body><h1 id='t'>Antes</h1><button id='b' onclick=\"document.getElementById('t').textContent='Depois do Clique Real'\">Clicar</button></body></html>",
          );
          await cdpCall(ws, seq++, "Page.navigate", { url: `data:text/html;charset=utf-8,${html}` });
          await new Promise((r) => setTimeout(r, 300));

          // Click real DOM button and verify state change
          await cdpCall(ws, seq++, "Runtime.evaluate", {
            expression: "document.getElementById('b').click(); document.getElementById('t').textContent;",
            returnByValue: true,
          }).then((res) => {
            expect(res?.result?.value).toBe("Depois do Clique Real");
          });

          // Capture real PNG screenshot
          const shot = await cdpCall(ws, seq++, "Page.captureScreenshot", { format: "png" });
          const pngBytes = Buffer.from(String(shot?.data || ""), "base64");
          expect(pngBytes.byteLength).toBeGreaterThan(500);
          // PNG magic header: 89 50 4E 47
          expect(pngBytes.subarray(0, 4).toString("hex")).toBe("89504e47");
        } finally {
          ws.close();
        }
      } finally {
        proc.kill();
        await new Promise((r) => setTimeout(r, 300));
        try {
          fs.rmSync(userDataDir, { recursive: true, force: true });
        } catch {
          /* ignore temp lock on Windows */
        }
      }
    },
    30000,
  );

  it("blocks real loopback target inside infra/browser-runner HTTP server", async () => {
    const server = createBrowserRunnerServer({
      token: "e2e-local-token",
      browserFactory: async () => {
        throw new Error("Should never launch browser for blocked loopback URL");
      },
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const port = (server.address() as { port: number }).port;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer e2e-local-token" },
        body: JSON.stringify({
          url: "http://127.0.0.1:8080/instance/fetchInstances",
          storeId: "store-a",
          userId: "user-1",
        }),
      });
      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.steps?.[0]?.outcome).toBe("blocked");
    } finally {
      await server.closeRunner();
    }
  });
});
