import type { QueryClient } from "@tanstack/react-query";
import type { AnyRouter } from "@tanstack/react-router";
import { purgeClientSessionResidue } from "@/lib/context-auth";
import { clearChatIndexedDb } from "@/lib/chat-indexeddb-store";
import { clearOfflineOutbox } from "@/lib/offline/outbox-db";

/**
 * Expurgo atômico e multi-camada de caches do cliente (memória, Router, IndexedDB, localStorage e SW).
 * Impede vazamento de PII ou dados de tenant anterior em logout, troca de conta ou troca de loja.
 */
export async function purgeAllClientCaches(options: {
  router?: AnyRouter | null;
  queryClient?: QueryClient | null;
  fullSignOut?: boolean;
}): Promise<void> {
  const { router, queryClient, fullSignOut = false } = options;
  try {
    queryClient?.clear();
    router?.clearCache();
    purgeClientSessionResidue({ fullSignOut });

    if (typeof window !== "undefined") {
      window.localStorage.removeItem("cart-storage");
      const magKeys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith("waesy_mag_offline_")) {
          magKeys.push(key);
        }
      }
      for (const k of magKeys) {
        window.localStorage.removeItem(k);
      }

      if (navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: "PURGE_ALL_PRIVATE_CACHES" });
      }
    }

    await Promise.allSettled([clearChatIndexedDb(), clearOfflineOutbox()]);
  } catch (error) {
    console.error("[cache] Failed to purge all client caches:", error);
  }
}

export function clearAppCache(router: AnyRouter, queryClient: QueryClient) {
  void purgeAllClientCaches({ router, queryClient, fullSignOut: true });
}
