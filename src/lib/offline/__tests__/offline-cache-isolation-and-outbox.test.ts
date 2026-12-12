import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildOutboxNamespace,
  clearOfflineOutbox,
  computeOutboxBackoffMs,
  drainOfflineOutbox,
  enqueueOfflineMutation,
  listPendingOutboxItems,
} from "../outbox-db";

describe("Offline-First Seguro, Cache Anti-Stale & Isolamento Multi-Tenant", () => {
  beforeEach(async () => {
    await clearOfflineOutbox();
  });

  it("particiona mutações offline por userId:storeId e gera idempotencyKey único", async () => {
    const itemA = await enqueueOfflineMutation({
      userId: "user-1",
      storeId: "store-a",
      action: "update_proposal",
      endpoint: "/_server/updateTravelProposal",
      payload: { id: "prop-1" },
    });
    const itemB = await enqueueOfflineMutation({
      userId: "user-2",
      storeId: "store-b",
      action: "update_proposal",
      endpoint: "/_server/updateTravelProposal",
      payload: { id: "prop-2" },
    });

    expect(itemA.namespace).toBe("user-1:store-a");
    expect(itemB.namespace).toBe("user-2:store-b");
    expect(itemA.idempotencyKey).not.toBe(itemB.idempotencyKey);

    const listA = await listPendingOutboxItems(buildOutboxNamespace("user-1", "store-a"));
    expect(listA).toHaveLength(1);
    expect(listA[0].payload.id).toBe("prop-1");

    // Purge do tenant A não vaza nem apaga fila do tenant B
    await clearOfflineOutbox(buildOutboxNamespace("user-1", "store-a"));
    expect(await listPendingOutboxItems(buildOutboxNamespace("user-1", "store-a"))).toHaveLength(0);
    expect(await listPendingOutboxItems(buildOutboxNamespace("user-2", "store-b"))).toHaveLength(1);
  });

  it("trata conflito HTTP 409 sem sobrescrever servidor e aplica backoff exponencial em falhas", async () => {
    await enqueueOfflineMutation({
      userId: "user-1",
      storeId: "store-a",
      action: "save_note",
      endpoint: "/_server/saveNote",
      payload: { text: "offline edit" },
    });

    const conflictRes = await drainOfflineOutbox({
      userId: "user-1",
      storeId: "store-a",
      executor: async () => ({ ok: false, status: 409, message: "Versão mais nova no servidor" }),
    });
    expect(conflictRes.conflicts).toBe(1);
    expect(conflictRes.synced).toBe(0);

    const items = await listPendingOutboxItems("user-1:store-a");
    expect(items[0].status).toBe("conflict");
    expect(computeOutboxBackoffMs(0)).toBeGreaterThanOrEqual(1000);
    expect(computeOutboxBackoffMs(3)).toBeGreaterThanOrEqual(8000);
  });

  it("Service Worker não chama skipWaiting() no install, protege rotas privadas e expõe PURGE_ALL_PRIVATE_CACHES", () => {
    const swPath = path.resolve(process.cwd(), "public/sw.js");
    const swSource = fs.readFileSync(swPath, "utf8");

    const installBlock = swSource.match(/addEventListener\("install"[\s\S]*?\}\);/)?.[0] || "";
    expect(installBlock).not.toContain("skipWaiting()");
    expect(swSource).toContain('event.data.type === "SKIP_WAITING"');
    expect(swSource).toContain('event.data.type === "PURGE_ALL_PRIVATE_CACHES"');
    expect(swSource).toContain('"/conta"');
    expect(swSource).toContain('"/painel"');
    expect(swSource).toContain('"/afiliados"');
  });

  it("templates PDF e formulários de turismo não contêm fallbacks fake auditados", () => {
    const filesToCheck = [
      "src/components/tourism/proposals/templates/TemplateEditorialFlat.tsx",
      "src/components/tourism/proposals/templates/TemplateDarkPremium.tsx",
      "src/components/tourism/proposals/templates/TemplateExecutivo.tsx",
      "src/components/tourism/proposals/templates/TemplateLandscape.tsx",
      "src/components/tourism/proposals/templates/TemplateVerticalPremium.tsx",
      "src/components/tourism/proposals/templates/TemplateBentoGrid.tsx",
    ];
    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(content).not.toContain("Voo Confirmado");
    }

    const gdsSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/tourism/quotes/InfotravelGdsConnectorSheet.tsx"),
      "utf8",
    );
    expect(gdsSource).not.toContain("30 * 86_400_000");

    const orcSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.orcamentos.novo.tsx"),
      "utf8",
    );
    expect(orcSource).not.toContain('useState("XAP")');
  });
});
