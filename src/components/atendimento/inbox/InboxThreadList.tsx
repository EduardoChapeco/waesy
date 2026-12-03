import React from "react";
import { AlertCircle, MessageSquarePlus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export interface InboxThreadListProps {
  threads: any[];
  activeThreadId: string | null;
  loading?: boolean;
  error?: string | null;
  hasMore?: boolean;
  onSelectThread: (threadId: string) => void;
  onRetry?: () => void;
  onNewConversation?: () => void;
  onLoadMore?: () => void;
  outboxHealth?: {
    workerStatus: string;
    pendingCount: number;
    deadLetterCount: number;
    isHealthy: boolean;
  } | null;
}

export function InboxThreadList({
  threads,
  activeThreadId,
  loading = false,
  error = null,
  hasMore = false,
  onSelectThread,
  onRetry,
  onNewConversation,
  onLoadMore,
  outboxHealth,
}: InboxThreadListProps) {
  if (loading && threads.length === 0) {
    return (
      <div className="space-y-2 p-2" aria-busy="true" aria-label="Carregando conversas">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="h-16 rounded-lg bg-muted/60 animate-pulse motion-reduce:animate-none" />
        ))}
      </div>
    );
  }

  if (error && threads.length === 0) {
    return (
      <div className="p-4 text-center space-y-3" role="alert">
        <AlertCircle className="size-6 text-destructive mx-auto" />
        <p className="text-sm font-medium text-foreground">Falha ao carregar conversas</p>
        <p className="text-xs text-muted-foreground">{error}</p>
        {onRetry && (
          <Button
            type="button"
            variant="outline"
            onClick={onRetry}
            className="h-11 min-h-11 px-4 gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="size-4" />
            <span>Tentar novamente</span>
          </Button>
        )}
      </div>
    );
  }

  if (threads.length === 0) {
    return (
      <div className="p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-foreground">Nenhuma conversa ativa</p>
        <p className="text-xs text-muted-foreground">
          Inicie um atendimento ou aguarde novas mensagens.
        </p>
        {onNewConversation && (
          <Button
            type="button"
            onClick={onNewConversation}
            className="h-11 min-h-11 px-4 gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MessageSquarePlus className="size-4" />
            <span>Nova Conversa</span>
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col divide-y divide-border" role="list" aria-label="Lista de conversas">
      {outboxHealth && (
        <div className="px-3 py-2 flex items-center justify-between text-xs bg-muted/30">
          <span className="text-muted-foreground">Fila de envio</span>
          <Badge variant={outboxHealth.isHealthy ? "outline" : "destructive"} className="text-xs">
            {outboxHealth.isHealthy
              ? `Ativa (${outboxHealth.pendingCount} pend.)`
              : `Atenção (${outboxHealth.deadLetterCount} DLQ)`}
          </Badge>
        </div>
      )}
      {threads.map((thread) => {
        const isActive = thread.id === activeThreadId;
        const displayName =
          thread.group_subject ||
          thread.customer?.full_name ||
          thread.guest_name ||
          thread.primary_phone_e164 ||
          "Contato";
        const snippet = thread.last_message || thread.last_message_text || "Sem mensagens";

        return (
          <button
            key={thread.id}
            type="button"
            role="listitem"
            onClick={() => onSelectThread(thread.id)}
            className={`w-full min-h-11 px-3 py-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              isActive ? "bg-primary/10" : "hover:bg-muted/50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-foreground truncate">{displayName}</span>
              {Number(thread.unread_count || 0) > 0 && (
                <Badge variant="default" className="text-xs shrink-0">
                  {thread.unread_count}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground truncate mt-1">{snippet}</p>
          </button>
        );
      })}
      {hasMore && onLoadMore && (
        <div className="p-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onLoadMore}
            className="w-full h-11 min-h-11 text-xs focus-visible:ring-2 focus-visible:ring-ring"
          >
            Carregar mais conversas
          </Button>
        </div>
      )}
    </div>
  );
}
