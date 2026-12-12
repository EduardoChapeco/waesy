/**
 * outbox-db.ts — Fila de mutações offline-first segura, particionada por userId:storeId.
 * Garante idempotência (X-Idempotency-Key), backoff exponencial e detecção explícita de conflitos (409/412).
 */

export type OutboxItemStatus = "pending" | "syncing" | "conflict" | "failed";

export interface OfflineOutboxItem {
  id: string;
  idempotencyKey: string;
  namespace: string;
  userId: string;
  storeId: string;
  action: string;
  endpoint: string;
  method?: "POST" | "PUT" | "PATCH" | "DELETE";
  payload: Record<string, any>;
  createdAt: number;
  attempts: number;
  nextRetryAt: number;
  status: OutboxItemStatus;
  errorMessage?: string | null;
}

const OUTBOX_DB_NAME = "waesy-offline-outbox-db";
const OUTBOX_DB_VERSION = 1;
const OUTBOX_STORE = "outbox_items";

type OutboxListener = () => void;
const listeners = new Set<OutboxListener>();

function notifyListeners() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // noop
    }
  }
}

export function subscribeOutboxChanges(listener: OutboxListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function buildOutboxNamespace(userId: string, storeId: string): string {
  const u = String(userId || "").trim();
  const s = String(storeId || "").trim();
  if (!u || !s) {
    throw new Error("Namespace offline exige userId e storeId válidos.");
  }
  return `${u}:${s}`;
}

export function computeOutboxBackoffMs(attempts: number): number {
  const base = Math.min(60_000, 1000 * Math.pow(2, Math.max(0, attempts)));
  const jitter = Math.floor(Math.random() * 400);
  return base + jitter;
}

function generateUuid(): string {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `outbox-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// Fallback em memória para ambientes sem IndexedDB (SSR ou testes Node)
const memoryFallbackStore = new Map<string, OfflineOutboxItem>();

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openOutboxDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(OUTBOX_DB_NAME, OUTBOX_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
          const store = db.createObjectStore(OUTBOX_STORE, { keyPath: "id" });
          store.createIndex("by_namespace", "namespace", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function enqueueOfflineMutation(input: {
  userId: string;
  storeId: string;
  action: string;
  endpoint: string;
  method?: "POST" | "PUT" | "PATCH" | "DELETE";
  payload: Record<string, any>;
}): Promise<OfflineOutboxItem> {
  const namespace = buildOutboxNamespace(input.userId, input.storeId);
  const item: OfflineOutboxItem = {
    id: generateUuid(),
    idempotencyKey: generateUuid(),
    namespace,
    userId: input.userId.trim(),
    storeId: input.storeId.trim(),
    action: input.action,
    endpoint: input.endpoint,
    method: input.method || "POST",
    payload: input.payload,
    createdAt: Date.now(),
    attempts: 0,
    nextRetryAt: Date.now(),
    status: "pending",
    errorMessage: null,
  };

  const db = await openOutboxDb();
  if (!db) {
    memoryFallbackStore.set(item.id, item);
    notifyListeners();
    return item;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(OUTBOX_STORE, "readwrite");
      tx.objectStore(OUTBOX_STORE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  notifyListeners();
  return item;
}

export async function listPendingOutboxItems(namespace?: string): Promise<OfflineOutboxItem[]> {
  const db = await openOutboxDb();
  if (!db) {
    const all = Array.from(memoryFallbackStore.values());
    return namespace ? all.filter((i) => i.namespace === namespace) : all;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OUTBOX_STORE, "readonly");
      const store = tx.objectStore(OUTBOX_STORE);
      const req = namespace
        ? store.index("by_namespace").getAll(IDBKeyRange.only(namespace))
        : store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function updateOutboxItem(item: OfflineOutboxItem): Promise<void> {
  const db = await openOutboxDb();
  if (!db) {
    memoryFallbackStore.set(item.id, item);
    notifyListeners();
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(OUTBOX_STORE, "readwrite");
      tx.objectStore(OUTBOX_STORE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  notifyListeners();
}

export async function removeOutboxItem(id: string): Promise<void> {
  const db = await openOutboxDb();
  if (!db) {
    memoryFallbackStore.delete(id);
    notifyListeners();
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(OUTBOX_STORE, "readwrite");
      tx.objectStore(OUTBOX_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  notifyListeners();
}

export async function clearOfflineOutbox(namespace?: string): Promise<void> {
  if (!namespace) {
    memoryFallbackStore.clear();
  } else {
    for (const [key, item] of memoryFallbackStore.entries()) {
      if (item.namespace === namespace) memoryFallbackStore.delete(key);
    }
  }

  const db = await openOutboxDb();
  if (!db) {
    notifyListeners();
    return;
  }

  if (!namespace) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(OUTBOX_STORE, "readwrite");
        tx.objectStore(OUTBOX_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    notifyListeners();
    return;
  }

  const scoped = await listPendingOutboxItems(namespace);
  for (const item of scoped) {
    await removeOutboxItem(item.id);
  }
  notifyListeners();
}

export async function drainOfflineOutbox(options: {
  userId: string;
  storeId: string;
  executor?: (item: OfflineOutboxItem) => Promise<{ ok: boolean; status: number; message?: string }>;
}): Promise<{ synced: number; conflicts: number; failed: number }> {
  const namespace = buildOutboxNamespace(options.userId, options.storeId);
  const items = await listPendingOutboxItems(namespace);
  const now = Date.now();
  let synced = 0;
  let conflicts = 0;
  let failed = 0;

  const defaultExecutor = async (item: OfflineOutboxItem) => {
    const res = await fetch(item.endpoint, {
      method: item.method || "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Idempotency-Key": item.idempotencyKey,
      },
      credentials: "include",
      body: JSON.stringify(item.payload),
    });
    return { ok: res.ok, status: res.status, message: res.statusText };
  };

  const run = options.executor || defaultExecutor;

  for (const item of items) {
    if (item.status === "conflict") {
      conflicts++;
      continue;
    }
    if (item.nextRetryAt > now) continue;

    try {
      const result = await run(item);
      if (result.ok) {
        await removeOutboxItem(item.id);
        synced++;
        continue;
      }
      if (result.status === 409 || result.status === 412) {
        await updateOutboxItem({
          ...item,
          status: "conflict",
          errorMessage: result.message || "Conflito de versão detectado no servidor (409/412).",
        });
        conflicts++;
        continue;
      }
      const nextAttempts = item.attempts + 1;
      await updateOutboxItem({
        ...item,
        attempts: nextAttempts,
        status: nextAttempts >= 5 ? "failed" : "pending",
        nextRetryAt: Date.now() + computeOutboxBackoffMs(nextAttempts),
        errorMessage: result.message || `Erro HTTP ${result.status}`,
      });
      failed++;
    } catch (err: any) {
      const nextAttempts = item.attempts + 1;
      await updateOutboxItem({
        ...item,
        attempts: nextAttempts,
        status: nextAttempts >= 5 ? "failed" : "pending",
        nextRetryAt: Date.now() + computeOutboxBackoffMs(nextAttempts),
        errorMessage: err?.message || "Falha de rede",
      });
      failed++;
    }
  }

  return { synced, conflicts, failed };
}
