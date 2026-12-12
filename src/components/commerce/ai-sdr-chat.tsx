// pb-24 clearance for fixed bottom
/**
 * ai-sdr-chat.tsx — Chat do Agente Vendedor SDR
 *
 * - Usa ServerFn corretamente (não tRPC)
 * - Borda azul sutil (ring-1 ring-blue-500/25)
 * - Sem ícones CheckCircle2 (proibido) — usa Bot
 * - Modal de instruções sobre o agente
 * - Cores neutras dark mode (sem gradientes neon)
 */
import React, { useState, useRef, useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Bot, X, Send, Loader2, Info, MessageSquare, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { chatWithSDR } from "@/services/ai-sdr.functions";
import { startCustomerChatThread } from "@/services/chat.functions";
import { getNicheChatProfile } from "@/lib/ai/niche-chat-prompts";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { CopilotMessageRenderer } from "@/components/chat/copilot-message-renderer";
import { StructuredMessageView, type AIChatAction } from "@/components/chat/structured-message-view";
import { dispatchCopilotClientAction } from "@/lib/copilot-action-dispatcher";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  structuredPayload?: Record<string, any>;
}

interface AiSdrChatProps {
  classifiedId: string;
  storeId?: string;
  sellerProfileId?: string;
  storeName?: string;
  sellerName?: string;
  niche?: string;
}

export function AiSdrChat({ classifiedId, storeId, sellerProfileId, storeName, sellerName, niche }: AiSdrChatProps) {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isEscalating, setIsEscalating] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sessionIdRef = useRef<string | null>(null);

  // Sessão anônima persistida por item + sessionStorage sem fragmentação
  const getSessionId = () => {
    if (sessionIdRef.current) return sessionIdRef.current;
    if (typeof window === "undefined") return undefined;
    const key = `sdr_session_id:classified:${classifiedId}`;
    let sid = sessionStorage.getItem(key) || sessionStorage.getItem("sdr_session_id");
    if (!sid) {
      sid = crypto.randomUUID();
    }
    sessionStorage.setItem(key, sid);
    sessionIdRef.current = sid;
    return sid;
  };

  const quickChips = getNicheChatProfile(niche || "generic").sdrQuickChips;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const handleSend = async (overrideText?: string) => {
    const raw = typeof overrideText === "string" ? overrideText : input;
    if (!raw.trim() || isLoading) return;

    const userContent = raw.trim().slice(0, 1000); // Limite anti-injection no cliente
    const newMsg: ChatMessage = { role: "user", content: userContent };
    const updatedMessages = [...messages, newMsg];

    setMessages(updatedMessages);
    if (typeof overrideText !== "string") setInput("");
    setIsLoading(true);

    try {
      // [FIX] Usa ServerFn diretamente, não fetch tRPC
      const result = await chatWithSDR({
        data: {
          classifiedId,
          messages: updatedMessages,
          sessionId: getSessionId(),
        },
      });

      if (result?.reply) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: result.reply,
            structuredPayload: (result as any).structuredPayload,
          },
        ]);
      } else {
        throw new Error("Resposta vazia do assistente");
      }
    } catch (e: any) {
      console.error("[sdr-chat] Erro:", e?.message);
      toast.error("Assistente indisponível no momento. Tente novamente.");
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setIsLoading(false);
    }
  };

  const handleEscalateToHuman = async () => {
    setIsEscalating(true);
    try {
      const res = await startCustomerChatThread({
        data: {
          storeId: storeId || undefined,
          recipientProfileId: sellerProfileId || undefined,
          subject: `Interesse no Anúncio: ${displayName}`,
          initialMessage: `Olá! Estive conversando com o assistente virtual do anúncio e gostaria de tirar dúvidas diretamente com o vendedor.`,
        },
      });
      if (res?.threadId) {
        toast.success("Transferindo para o chat do vendedor...");
        navigate({ to: `/conta/conversas/${res.threadId}` });
      } else {
        throw new Error("Não foi possível iniciar o chat.");
      }
    } catch {
      toast.info("Identifique-se para conversar com o anunciante no app.");
      navigate({
        to: "/entrar",
        search: { returnUrl: `/classificados/${classifiedId}` },
      });
    } finally {
      setIsEscalating(false);
    }
  };

  const handleSdrAction = async (action: AIChatAction) => {
    return dispatchCopilotClientAction(action, {
      navigate: (opts) => {
        setIsOpen(false);
        navigate({ to: opts.to as any, search: opts.search as any });
      },
      notify: {
        success: (msg) => toast.success(msg),
        info: (msg) => toast.info(msg),
        error: (msg) => toast.error(msg),
      },
      mode: "concierge",
    });
  };

  const displayName = storeName || sellerName || "este anúncio";

  return (
    <>
      {/* Modal de Instruções sobre o Agente */}
      <Dialog open={isInfoOpen} onOpenChange={setIsInfoOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <Bot className="size-5 text-primary" />
              Assistente do Anúncio
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground space-y-3 pt-2 text-left">
              <p>
                Este anúncio conta com um assistente de vendas para responder suas dúvidas sobre o produto.
              </p>
              <p>
                O agente pode te ajudar com:
              </p>
              <ul className="list-disc list-inside space-y-1 text-muted-foreground">
                <li>Informações detalhadas sobre o produto</li>
                <li>Condições de pagamento</li>
                <li>Estado de conservação e características</li>
                <li>Disponibilidade e formas de contato</li>
              </ul>
              <p className="text-xs text-muted-foreground/70 border-t border-border pt-2 mt-2">
                O agente <strong>não realiza vendas diretas</strong> nem assume compromissos em nome do vendedor. Para fechar negócio, utilize o botão de proposta ou contato oficial do anúncio.
              </p>
            </DialogDescription>
          </DialogHeader>
          <Button
            onClick={() => { setIsInfoOpen(false); setIsOpen(true); }}
            className="w-full mt-2"
            size="sm"
          >
            Iniciar conversa
          </Button>
        </DialogContent>
      </Dialog>

      {/* Botão flutuante */}
      {!isOpen && (
        <div className="fixed bottom-24 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end gap-2">
          {/* Botão "Instruções" */}
          <button
            onClick={() => setIsInfoOpen(true)}
            className="flex items-center gap-2 text-xs text-muted-foreground bg-background border border-border/60 rounded-full px-3 py-2  hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Saiba mais sobre o assistente"
          >
            <Info className="size-3.5" />
            Instruções
          </button>

          {/* Botão principal do chat — borda sutil azul */}
          <button
            onClick={() => setIsOpen(true)}
            className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
              "size-14 rounded-full flex items-center justify-center  transition-colors duration-200",
              "bg-primary text-primary-foreground hover:opacity-90 active:scale-95",
              "ring-2 ring-blue-500/20 ring-offset-2 ring-offset-background"
            )}
            aria-label="Falar com o Vendedor IA"
          >
            <Bot className="size-6" />
          </button>
        </div>
      )}

      {/* Janela do Chat */}
      {isOpen && (
        <div className={cn(
          "fixed bottom-0 right-0 sm:bottom-6 sm:right-6 z-50 pb-safe sm:pb-0",
          "w-full sm:w-94 h-vh-80 sm:h-140",
          "bg-background border border-border sm:rounded-lg ",
          "flex flex-col overflow-hidden",
          "animate-in slide-in-from-bottom-4 fade-in duration-250",
          // Borda azul sutil no modo aberto
          "ring-1 ring-blue-500/20"
        )}>

          {/* Header limpo — sem gradiente neon */}
          <div className="h-14 bg-card border-b border-border flex items-center justify-between px-4 shrink-0">
            <div className="flex items-center gap-3">
              <div className="size-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <Bot className="size-4 text-primary" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground leading-tight">Vendedor IA</p>
                <p className="text-2xs text-muted-foreground leading-tight truncate max-w-45">
                  {displayName}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleEscalateToHuman}
                disabled={isEscalating}
                className="h-8 px-2 text-2xs font-semibold text-primary hover:bg-primary/10 gap-1 rounded-md min-h-11 sm:min-h-0"
                title="Conversar com o vendedor humano no chat do app"
              >
                <MessageSquare className="size-3.5" />
                <span className="hidden sm:inline">{isEscalating ? "Chamando..." : "Falar com Vendedor"}</span>
              </Button>
              <button
                onClick={() => setIsInfoOpen(true)}
                className="size-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors text-muted-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
                aria-label="Sobre o assistente"
              >
                <Info className="size-4" />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="size-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors text-muted-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
                aria-label="Fechar chat"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          {/* Área de mensagens */}
          <div
            className="flex-1 overflow-y-auto p-4 space-y-3"
            ref={scrollRef}
          >
            {/* Mensagem inicial */}
            <div className="flex items-start gap-2">
              <div className="size-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-1">
                <Bot className="size-3.5 text-primary" />
              </div>
              <div className="bg-muted text-foreground text-xs rounded-lg rounded-tl-sm px-4 py-3 max-w-17/20">
                Olá! Posso te ajudar com dúvidas sobre este produto. Como posso te ajudar?
              </div>
            </div>

            {messages.map((m, idx) => (
              <div
                key={idx}
                className={cn("flex items-start gap-2", m.role === "user" ? "flex-row-reverse" : "flex-row")}
              >
                {m.role === "assistant" && (
                  <div className="size-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-1">
                    <Bot className="size-3.5 text-primary" />
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-2 flex flex-col">
                  <div className={cn(
                    "text-xs rounded-lg px-4 py-3 max-w-17/20 leading-relaxed",
                    m.role === "user"
                      ? "bg-primary text-primary-foreground rounded-tr-sm self-end whitespace-pre-wrap"
                      : "bg-muted text-foreground rounded-tl-sm"
                  )}>
                    <CopilotMessageRenderer content={m.content} isUser={m.role === "user"} />
                  </div>
                  {m.role === "assistant" && m.structuredPayload && (
                    <StructuredMessageView
                      payload={m.structuredPayload as any}
                      onActionClick={handleSdrAction}
                    />
                  )}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex items-start gap-2">
                <div className="size-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-1">
                  <Bot className="size-3.5 text-primary" />
                </div>
                <div className="bg-muted text-foreground text-xs rounded-lg rounded-tl-sm px-4 py-3 flex items-center gap-1 h-9">
                  <span className="size-1.5 bg-muted-foreground/60 rounded-full animate-bounce motion-reduce:animate-none [animation-delay:-0.3s]" />
                  <span className="size-1.5 bg-muted-foreground/60 rounded-full animate-bounce motion-reduce:animate-none [animation-delay:-0.15s]" />
                  <span className="size-1.5 bg-muted-foreground/60 rounded-full animate-bounce motion-reduce:animate-none" />
                </div>
              </div>
            )}
          </div>

          {/* Sugestões rápidas por nicho */}
          {messages.length === 0 && (
            <div className="px-3 py-2 bg-background border-t border-border flex flex-wrap gap-2 shrink-0">
              {quickChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleSend(chip)}
                  disabled={isLoading}
                  className="min-h-11 px-3 py-2 rounded-md text-xs bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground border border-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <div className="p-3 bg-background border-t border-border shrink-0">
            <form
              onSubmit={(e) => { e.preventDefault(); handleSend(); }}
              className="flex items-center gap-2"
            >
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value.slice(0, 1000))}
                placeholder="Escreva sua pergunta..."
                className="rounded-full bg-muted h-10 px-4 border-transparent text-sm focus-visible:ring-1 focus-visible:ring-primary/50"
                disabled={isLoading}
              />
              <Button
                type="submit"
                size="icon"
                disabled={!input.trim() || isLoading}
                className="rounded-full size-10 bg-primary text-primary-foreground shrink-0 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
              >
                {isLoading ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Send className="size-4" />}
              </Button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
