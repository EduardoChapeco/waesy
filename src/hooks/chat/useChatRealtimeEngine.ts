import { useCallback, useEffect, useRef, useState } from "react";
import { getLatestMessageSeqCursor } from "@/lib/chat-client-cache";
import { getChatMessages } from "@/services/chat.functions";

export interface UseChatRealtimeEngineOptions {
  storeId: string | null | undefined;
  activeThreadId: string | null | undefined;
  messages: any[];
  onMessagesReceived: (threadId: string, incoming: any[]) => void;
  onThreadsSyncRequested?: () => void | Promise<void>;
}

/**
 * Motor de sincronização incremental por `afterSeq` / `beforeSeq` e catch-up em `visibilitychange`.
 * Garante Zero-Reset de timeline e preservação da posição de scroll ao paginar histórico antigo.
 */
export function useChatRealtimeEngine(options: UseChatRealtimeEngineOptions) {
  const { storeId, activeThreadId, messages, onMessagesReceived, onThreadsSyncRequested } = options;
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(true);
  const inFlightCatchUpRef = useRef(false);

  const runSeqCatchUp = useCallback(async () => {
    if (!storeId || !activeThreadId || inFlightCatchUpRef.current) return;
    inFlightCatchUpRef.current = true;
    try {
      const afterSeq = getLatestMessageSeqCursor(messages);
      const res: any = await getChatMessages({
        data: typeof afterSeq === "number"
          ? { threadId: activeThreadId, afterSeq }
          : { threadId: activeThreadId },
      });
      if (Array.isArray(res?.messages) && res.messages.length > 0) {
        onMessagesReceived(activeThreadId, res.messages);
      }
      if (typeof res?.hasMoreOlder === "boolean" && typeof afterSeq !== "number") {
        setHasMoreOlder(res.hasMoreOlder);
      }
    } catch {
      // Catch-up silencioso mantém cache local intacto
    } finally {
      inFlightCatchUpRef.current = false;
    }
  }, [storeId, activeThreadId, messages, onMessagesReceived]);

  const loadOlderMessages = useCallback(async () => {
    if (!storeId || !activeThreadId || isLoadingOlder || !hasMoreOlder) return 0;
    const seqs = messages
      .map((m: any) => Number(m?.ingested_seq))
      .filter((n: number) => Number.isFinite(n) && n > 0);
    if (seqs.length === 0) return 0;
    const earliestSeq = Math.min(...seqs);

    setIsLoadingOlder(true);
    try {
      const res: any = await getChatMessages({
        data: { threadId: activeThreadId, beforeSeq: earliestSeq, limit: 100 },
      });
      const older = Array.isArray(res?.messages) ? res.messages : [];
      if (older.length > 0) {
        onMessagesReceived(activeThreadId, older);
      }
      setHasMoreOlder(Boolean(res?.hasMoreOlder));
      return older.length;
    } catch {
      return 0;
    } finally {
      setIsLoadingOlder(false);
    }
  }, [storeId, activeThreadId, isLoadingOlder, hasMoreOlder, messages, onMessagesReceived]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void runSeqCatchUp();
        void onThreadsSyncRequested?.();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [runSeqCatchUp, onThreadsSyncRequested]);

  return {
    runSeqCatchUp,
    loadOlderMessages,
    isLoadingOlder,
    hasMoreOlder,
  };
}
