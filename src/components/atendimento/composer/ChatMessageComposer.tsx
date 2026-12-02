import React, { useState } from "react";
import { Bot, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export interface ChatMessageComposerProps {
  sending?: boolean;
  metaWindowExpired?: boolean;
  aiPausedByHuman?: boolean;
  onSend: (text: string) => Promise<void> | void;
  onSelectHsmTemplate?: () => void;
  onResumeAi?: () => void;
}

export function ChatMessageComposer({
  sending = false,
  metaWindowExpired = false,
  aiPausedByHuman = false,
  onSend,
  onSelectHsmTemplate,
  onResumeAi,
}: ChatMessageComposerProps) {
  const [text, setText] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || sending || metaWindowExpired) return;
    setText("");
    await onSend(clean);
  };

  return (
    <form onSubmit={handleSubmit} className="border-t border-border bg-card p-3 space-y-2">
      {metaWindowExpired && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2">
          <p className="text-xs text-muted-foreground">
            Janela de 24h da Meta expirada. Envie um template HSM aprovado.
          </p>
          {onSelectHsmTemplate && (
            <Button
              type="button"
              variant="outline"
              onClick={onSelectHsmTemplate}
              className="h-11 min-h-11 px-3 text-xs shrink-0 gap-1.5 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Sparkles className="size-4" />
              <span>Selecionar HSM</span>
            </Button>
          )}
        </div>
      )}

      {aiPausedByHuman && onResumeAi && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
          <p className="text-xs text-muted-foreground">IA pausada após resposta humana.</p>
          <Button
            type="button"
            variant="ghost"
            onClick={onResumeAi}
            className="h-11 min-h-11 px-3 text-xs shrink-0 gap-1.5 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Bot className="size-4" />
            <span>Devolver para IA</span>
          </Button>
        </div>
      )}

      <div className="flex items-end gap-2">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={metaWindowExpired ? "Use um template HSM aprovado..." : "Digite sua mensagem..."}
          disabled={metaWindowExpired || sending}
          rows={2}
          aria-label="Mensagem de resposta"
          className="min-h-11 resize-none"
        />
        <Button
          type="submit"
          disabled={metaWindowExpired || sending || !text.trim()}
          aria-label="Enviar mensagem"
          className="h-11 min-h-11 min-w-11 px-4 gap-2 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Send className="size-4" />
          <span className="sr-only sm:not-sr-only">Enviar</span>
        </Button>
      </div>
    </form>
  );
}
