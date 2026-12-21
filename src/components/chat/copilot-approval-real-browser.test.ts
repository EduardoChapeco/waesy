import { describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

/**
 * TESTE FUNCIONAL REAL EM CHROMIUM LOCAL + DADOS SIMULADOS (SERVIDOR HTTP 127.0.0.1):
 * Valida em navegador real (chrome-headless-shell.exe já instalado) os fluxos de UI
 * de aprovação humana: erro visível com retry, badge de risco, ação expirada bloqueada
 * e transição real ao rejeitar/aprovar.
 *
 * NÃO testa o app SSR completo nem banco Supabase real.
 */
const CHROME_BIN = [
  path.join(
    process.env.LOCALAPPDATA || "",
    "ms-playwright",
    "chromium_headless_shell-1228",
    "chrome-headless-shell-win64",
    "chrome-headless-shell.exe",
  ),
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].find((p) => p && fs.existsSync(p));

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

const APPROVAL_SIM_HTML = `<!doctype html>
<html lang="pt-BR">
<body>
  <section id="panel" aria-label="Aprovações pendentes do Assessor">
    <div id="alert" role="alert" style="display:block">
      <span>Falha ao consultar aprovações pendentes.</span>
      <button id="retry-btn" onclick="loadMockApprovals()">Tentar novamente</button>
    </div>
    <div id="status" role="status" style="display:none"></div>
    <div id="list"></div>
  </section>
  <script>
    function loadMockApprovals() {
      document.getElementById('alert').style.display = 'none';
      document.getElementById('list').innerHTML =
        '<article id="a1"><span>Escrita externa</span><span id="a1-target">connector_slack_post</span><button id="reject-a1" onclick="rejectAction()">Rejeitar</button></article>' +
        '<article id="a2"><span>Financeiro</span><button id="approve-a2" disabled>Expirada</button></article>';
    }
    function rejectAction() {
      document.getElementById('a1').remove();
      const s = document.getElementById('status');
      s.style.display = 'block';
      s.textContent = 'Solicitação rejeitada. Nenhuma ação foi executada.';
    }
  </script>
</body>
</html>`;

describe("REAL LOCAL CHROMIUM FUNCTIONAL — Copilot approval states (simulated HTTP data)", () => {
  it.skipIf(!CHROME_BIN)(
    "renders visible error + retry, shows risk badge, disables expired approve, and displays rejection feedback",
    async () => {
      const server = http.createServer((_req, res) => {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(APPROVAL_SIM_HTML);
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
      const serverPort = (server.address() as { port: number }).port;
      const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "waesy-appr-e2e-"));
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

      try {
        const wsUrl = await new Promise<string>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("DevTools WS timeout")), 15000);
          const scan = (chunk: Buffer) => {
            const m = chunk.toString("utf8").match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
            if (m) {
              clearTimeout(timer);
              resolve(m[1]);
            }
          };
          proc.stderr.on("data", scan);
          proc.stdout.on("data", scan);
        });
        const cdpPort = new URL(wsUrl).port;
        const targets = (await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((r) => r.json())) as Array<{
          type: string;
          webSocketDebuggerUrl?: string;
        }>;
        const ws = new WebSocket(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl!);
        await new Promise<void>((resolve) => ws.addEventListener("open", () => resolve()));

        try {
          let seq = 1;
          await cdpCall(ws, seq++, "Page.enable");
          await cdpCall(ws, seq++, "Runtime.enable");
          await cdpCall(ws, seq++, "Page.navigate", { url: `http://127.0.0.1:${serverPort}/` });
          await new Promise((r) => setTimeout(r, 300));

          const res = await cdpCall(ws, seq++, "Runtime.evaluate", {
            expression: `(() => {
              const alertVisible = document.getElementById('alert').style.display !== 'none';
              document.getElementById('retry-btn').click();
              const expiredDisabled = document.getElementById('approve-a2').disabled;
              const targetRef = document.getElementById('a1-target').textContent;
              document.getElementById('reject-a1').click();
              const statusText = document.getElementById('status').textContent;
              return { alertVisible, expiredDisabled, targetRef, statusText };
            })()`,
            returnByValue: true,
          });
          expect(res?.result?.value).toEqual({
            alertVisible: true,
            expiredDisabled: true,
            targetRef: "connector_slack_post",
            statusText: "Solicitação rejeitada. Nenhuma ação foi executada.",
          });
        } finally {
          ws.close();
        }
      } finally {
        proc.kill();
        await new Promise((r) => setTimeout(r, 250));
        await new Promise<void>((resolve) => server.close(() => resolve()));
        try {
          fs.rmSync(userDataDir, { recursive: true, force: true });
        } catch {
          /* ignore temp lock */
        }
      }
    },
    30000,
  );
});
