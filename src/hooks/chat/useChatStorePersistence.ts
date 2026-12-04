import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCachedThreadList,
  getCachedThreadMessages,
  mergeMessagesIncremental,
  setCachedThreadList,
  setCachedThreadMessages,
} from "@/lib/chat-client-cache";
import {
  loadChatMetaFromIndexedDb,
  loadThreadListFromIndexedDb,
  loadThreadMessagesFromIndexedDb,
  saveChatMetaToIndexedDb,
  saveThreadListToIndexedDb,
  saveThreadMessagesToIndexedDb,
} from "@/lib/chat-indexeddb-store";
import { deduplicateInboxThreads } from "@/lib/whatsapp-thread-dedupe";

export interface UseChatStorePersistenceOptions {
  storeId: string | null | undefined;
  initialThreads?: any[];
  initialActiveThreadId?: string | null;
}

/**
 * Hook de persistência cliente Zero-Reset:
 * - Nunca usa chave fallback `"default"` quando `storeId` é nulo/indefinido.
 * - Preserva `activeThreadId` entre trocas de filtro/aba/revalidações até ação explícita do usuário.
 * - Mantém mensagens visíveis durante revalidação (`keepPreviousData` por `threadId`).
 */
export function useChatStorePersistence(options: UseChatStorePersistenceOptions) {
  const cleanStoreId = typeof options.storeId === "string" ? options.storeId.trim() : "";
  const [threads, setThreadsState] = useState<any[]>(() => {
    if (options.initialThreads && options.initialThreads.length > 0) {
      return deduplicateInboxThreads(options.initialThreads).threads;
    }
    if (!cleanStoreId) return [];
    return deduplicateInboxThreads(getCachedThreadList(cleanStoreId) || []).threads;
  });

  const [activeThreadId, setActiveThreadIdState] = useState<string | null>(
    options.initialActiveThreadId || null,
  );
  const [messagesByThread, setMessagesByThread] = useState<Record<string, any[]>>({});
  const hydratedStoreRef = useRef<string | null>(null);

  useEffect(() => {
    if (!cleanStoreId) return;
    let active = true;
    const isStoreChange = hydratedStoreRef.current !== null && hydratedStoreRef.current !== cleanStoreId;
    hydratedStoreRef.current = cleanStoreId;

    if (isStoreChange) {
      setActiveThreadIdState(options.initialActiveThreadId || null);
    }

    void loadThreadListFromIndexedDb(cleanStoreId).then((idbThreads) => {
      if (!active || !idbThreads || idbThreads.length === 0) return;
      setThreadsState((prev) => (prev.length > 0 ? prev : deduplicateInboxThreads(idbThreads).threads));
    });

    if (!options.initialActiveThreadId) {
      void loadChatMetaFromIndexedDb<string>(cleanStoreId, "activeThreadId").then((savedId) => {
        if (!active || !savedId) return;
        setActiveThreadIdState((prev) => prev || savedId);
      });
    }

    return () => {
      active = false;
    };
  }, [cleanStoreId, options.initialActiveThreadId]);

  const setActiveThreadId = useCallback(
    (nextId: string | null) => {
      setActiveThreadIdState(nextId);
      if (cleanStoreId && nextId) {
        void saveChatMetaToIndexedDb(cleanStoreId, "activeThreadId", nextId);
      }
    },
    [cleanStoreId],
  );

  const setThreads = useCallback(
    (updater: any[] | ((prev: any[]) => any[])) => {
      setThreadsState((prev) => {
        const nextRaw = typeof updater === "function" ? updater(prev) : updater;
        const next = deduplicateInboxThreads(nextRaw || []).threads;
        if (cleanStoreId && next.length > 0) {
          setCachedThreadList(cleanStoreId, next);
          void saveThreadListToIndexedDb(cleanStoreId, next);
        }
        return next;
      });
    },
    [cleanStoreId],
  );

  const getThreadMessagesSnapshot = useCallback(
    (threadId: string | null | undefined): any[] => {
      if (!threadId) return [];
      const inState = messagesByThread[threadId];
      if (inState && inState.length > 0) return inState;
      if (!cleanStoreId) return [];
      return getCachedThreadMessages(cleanStoreId, threadId) || [];
    },
    [cleanStoreId, messagesByThread],
  );

  const hydrateThreadFromIndexedDb = useCallback(
    async (threadId: string) => {
      if (!cleanStoreId || !threadId) return null;
      const idbMsgs = await loadThreadMessagesFromIndexedDb(cleanStoreId, threadId);
      if (!idbMsgs || idbMsgs.length === 0) return null;
      setMessagesByThread((prev) => {
        const existing = prev[threadId] || [];
        const merged = mergeMessagesIncremental(existing, idbMsgs);
        setCachedThreadMessages(cleanStoreId, threadId, merged);
        return { ...prev, [threadId]: merged };
      });
      return idbMsgs;
    },
    [cleanStoreId],
  );

  const upsertThreadMessages = useCallback(
    (threadId: string, incoming: any[]) => {
      if (!threadId || !Array.isArray(incoming)) return;
      setMessagesByThread((prev) => {
        const existing = prev[threadId] || (cleanStoreId ? getCachedThreadMessages(cleanStoreId, threadId) || [] : []);
        const merged = mergeMessagesIncremental(existing, incoming);
        if (cleanStoreId && merged.length > 0) {
          setCachedThreadMessages(cleanStoreId, threadId, merged);
          void saveThreadMessagesToIndexedDb(cleanStoreId, threadId, merged);
        }
        return { ...prev, [threadId]: merged };
      });
    },
    [cleanStoreId],
  );

  return {
    storeId: cleanStoreId || null,
    threads,
    setThreads,
    activeThreadId,
    setActiveThreadId,
    messages: activeThreadId ? getThreadMessagesSnapshot(activeThreadId) : [],
    getThreadMessagesSnapshot,
    hydrateThreadFromIndexedDb,
    upsertThreadMessages,
  };
}
