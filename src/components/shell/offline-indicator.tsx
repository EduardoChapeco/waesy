import { useState, useEffect, useRef } from "react";
import { WifiOff, Wifi } from "lucide-react";
import { cn } from "@/lib/utils";
import { listPendingOutboxItems, subscribeOutboxChanges } from "@/lib/offline/outbox-db";

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [showReconnected, setShowReconnected] = useState<boolean>(false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(navigator.onLine);

    const refreshPending = () => {
      void listPendingOutboxItems().then((items) => {
        setPendingCount(items.length);
      });
    };
    refreshPending();
    const unsubOutbox = subscribeOutboxChanges(refreshPending);

    const handleOffline = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setIsOnline(false);
      setShowReconnected(false);
    };

    const handleOnline = () => {
      setIsOnline(true);
      setShowReconnected(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setShowReconnected(false);
        timerRef.current = null;
      }, 3500);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      unsubOutbox();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (isOnline && !showReconnected && pendingCount === 0) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "fixed top-3 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs font-medium border transition-colors duration-200 flex items-center gap-2",
        !isOnline
          ? "bg-warning text-warning-foreground border-warning animate-in fade-in slide-in-from-top-2"
          : pendingCount > 0
            ? "bg-muted text-foreground border-border"
            : "bg-emerald-700 text-neutral-50 border-emerald-800 animate-in fade-in"
      )}
    >
      {!isOnline ? (
        <>
          <WifiOff className="size-3.5 shrink-0 animate-pulse motion-reduce:animate-none" />
          <span>
            {pendingCount > 0
              ? `Salvo localmente (${pendingCount}) · aguardando conexão`
              : "Sem conexão à internet · Modo offline"}
          </span>
        </>
      ) : pendingCount > 0 ? (
        <>
          <Wifi className="size-3.5 shrink-0" />
          <span>Sincronizando {pendingCount} alteração(ões) local(is)...</span>
        </>
      ) : (
        <>
          <Wifi className="size-3.5 shrink-0" />
          <span>Conexão restabelecida</span>
        </>
      )}
    </div>
  );
}
