/**
 * chat-indexeddb-store.ts — Persistência IndexedDB normalizada para o chat de atendimento.
 * Estritamente chaveada por `storeId` (proibido fallback `"default"`), sobrevivendo a F5 sem flicker.
 */

const IDB_NAME = "waesy-chat-db";
const IDB_VERSION = 1;
const STORE_THREADS = "threads";
const STORE_MESSAGES = "messages";
const STORE_META = "meta";

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openChatIdb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_THREADS)) {
          db.createObjectStore(STORE_THREADS, { keyPath: "storeId" });
        }
        if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
          db.createObjectStore(STORE_MESSAGES, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function clearChatIndexedDb(): Promise<void> {
  if (!hasIndexedDb()) return;
  await new Promise<void>((resolve) => {
    try {
      const req = window.indexedDB.deleteDatabase(IDB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveThreadMessagesToIndexedDb(
  storeId: string | null | undefined,
  threadId: string | null | undefined,
  messages: any[],
): Promise<void> {
  const cleanStoreId = typeof storeId === "string" ? storeId.trim() : "";
  const cleanThreadId = typeof threadId === "string" ? threadId.trim() : "";
  if (!cleanStoreId || !cleanThreadId || !Array.isArray(messages)) return;

  const db = await openChatIdb();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_MESSAGES, "readwrite");
    const store = tx.objectStore(STORE_MESSAGES);
    store.put({
      key: `${cleanStoreId}:${cleanThreadId}`,
      storeId: cleanStoreId,
      threadId: cleanThreadId,
      messages: messages.slice(-300),
      updatedAt: Date.now(),
    });
  } catch {
    // noop
  }
}

export async function loadThreadMessagesFromIndexedDb(
  storeId: string | null | undefined,
  threadId: string | null | undefined,
): Promise<any[] | null> {
  const cleanStoreId = typeof storeId === "string" ? storeId.trim() : "";
  const cleanThreadId = typeof threadId === "string" ? threadId.trim() : "";
  if (!cleanStoreId || !cleanThreadId) return null;

  const db = await openChatIdb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MESSAGES, "readonly");
      const req = tx.objectStore(STORE_MESSAGES).get(`${cleanStoreId}:${cleanThreadId}`);
      req.onsuccess = () => {
        const rows = req.result?.messages;
        resolve(Array.isArray(rows) && rows.length > 0 ? rows : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveThreadListToIndexedDb(
  storeId: string | null | undefined,
  threads: any[],
): Promise<void> {
  const cleanStoreId = typeof storeId === "string" ? storeId.trim() : "";
  if (!cleanStoreId || !Array.isArray(threads)) return;

  const db = await openChatIdb();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_THREADS, "readwrite");
    tx.objectStore(STORE_THREADS).put({
      storeId: cleanStoreId,
      threads: threads.slice(0, 300),
      updatedAt: Date.now(),
    });
  } catch {
    // noop
  }
}

export async function loadThreadListFromIndexedDb(
  storeId: string | null | undefined,
): Promise<any[] | null> {
  const cleanStoreId = typeof storeId === "string" ? storeId.trim() : "";
  if (!cleanStoreId) return null;

  const db = await openChatIdb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_THREADS, "readonly");
      const req = tx.objectStore(STORE_THREADS).get(cleanStoreId);
      req.onsuccess = () => {
        const rows = req.result?.threads;
        resolve(Array.isArray(rows) && rows.length > 0 ? rows : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveChatMetaToIndexedDb(
  storeId: string | null | undefined,
  metaKey: string,
  value: unknown,
): Promise<void> {
  const cleanStoreId = typeof storeId === "string" ? storeId.trim() : "";
  if (!cleanStoreId || !metaKey) return;

  const db = await openChatIdb();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_META, "readwrite");
    tx.objectStore(STORE_META).put({
      key: `${cleanStoreId}:${metaKey}`,
      storeId: cleanStoreId,
      value,
      updatedAt: Date.now(),
    });
  } catch {
    // noop
  }
}

export async function loadChatMetaFromIndexedDb<T = unknown>(
  storeId: string | null | undefined,
  metaKey: string,
): Promise<T | null> {
  const cleanStoreId = typeof storeId === "string" ? storeId.trim() : "";
  if (!cleanStoreId || !metaKey) return null;

  const db = await openChatIdb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_META, "readonly");
      const req = tx.objectStore(STORE_META).get(`${cleanStoreId}:${metaKey}`);
      req.onsuccess = () => resolve((req.result?.value as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
