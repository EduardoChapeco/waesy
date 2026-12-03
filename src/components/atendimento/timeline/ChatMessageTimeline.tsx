import React from "react";
import { AlertCircle, ChevronUp, Lock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface ChatMessageTimelineProps {
  messages: any[];
  loading?: boolean;
  loadingOlder?: boolean;
  hasMoreOlder?: boolean;
  error?: string | null;
  onLoadOlder?: () => void;
  onRetry?: () => void;
  onRetrySendMessage?: (messageId: string) => void;
}

export function ChatMessageTimeline({
  messages,
  loading = false,
  loadingOlder = false,
  hasMoreOlder = false,
  error = null,
  onLoadOlder,
  onRetry,
  onRetrySendMessage,
}: ChatMessageTimelineProps) {
  if (loading && messages.length === 0) {
    return (
      <div className="space-y-3 p-4" aria-busy="true" aria-label="Carregando mensagens">
        <div className="h-12 w-2/3 rounded-lg bg-muted/60 animate-pulse motion-reduce:animate-none" />
        <div className="h-12 w-1/2 rounded-lg bg-primary/15 ml-auto animate-pulse motion-reduce:animate-none" />
        <div className="h-16 w-3/4 rounded-lg bg-muted/60 animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  if (error && messages.length === 0) {
    return (
      <div className="p-6 text-center space-y-3" role="alert">
        <AlertCircle className="size-6 text-destructive mx-auto" />
        <p className="text-sm font-semibold text-foreground">Erro ao carregar histórico</p>
        <p className="text-xs text-muted-foreground">{error}</p>
        {onRetry && (
          <Button
            type="button"
            variant="outline"
            onClick={onRetry}
            className="h-11 min-h-11 px-4 gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="size-4" />
            <span>Recarregar</span>
          </Button>
        )}
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="p-6 text-center space-y-2">
        <p className="text-sm font-semibold text-foreground">Conversa sem mensagens</p>
        <p className="text-xs text-muted-foreground">Envie uma mensagem para iniciar o atendimento.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      {hasMoreOlder && onLoadOlder && (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            disabled={loadingOlder}
            onClick={onLoadOlder}
            className="h-11 min-h-11 px-4 gap-2 text-xs focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronUp className="size-4" />
            <span>{loadingOlder ? "Carregando anteriores..." : "Carregar mensagens anteriores"}</span>
          </Button>
        </div>
      )}

      {messages.map((msg) => {
        const isStaff = Boolean(msg.is_staff_reply);
        const isInternal = Boolean(msg.is_internal || msg.payload?.is_internal || msg.payload?.is_whisper);
        const isDecryptFailed = Boolean(msg.decryption_failed);
        const isFailed = msg.delivery_status === "failed";

        return (
          <div
            key={msg.id}
            className={`max-w-xl rounded-xl px-4 py-3 text-sm ${
              isInternal
                ? "bg-muted border border-border text-foreground mx-auto w-full"
                : isStaff
                  ? "bg-primary text-primary-foreground ml-auto"
                  : "bg-card border border-border text-foreground mr-auto"
            }`}
          >
            {isInternal && (
              <div className="flex items-center gap-2 text-xs font-semibold mb-1 text-muted-foreground">
                <Lock className="size-3.5" />
                <span>Nota Interna da Equipe</span>
              </div>
            )}
            <p className="whitespace-pre-line break-words">
              {isDecryptFailed
                ? "Conteúdo protegido indisponível no momento (chave preservada)."
                : msg.message}
            </p>
            {isFailed && onRetrySendMessage && (
              <div className="mt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => onRetrySendMessage(msg.id)}
                  className="h-11 min-h-11 px-3 text-xs focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Reenviar mensagem
                </Button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
