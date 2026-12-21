/**
 * tourism-ai-copilot-sheet.tsx — Assistente de Cotação de Viagens em formato de chat.
 * O cliente descreve o que quer em linguagem natural, a IA fragmenta os campos
 * e pergunta apenas o que estiver faltando antes de enviar para o fluxo oficial de cotação.
 */

import React, { useState } from "react";
import { Robot, PaperPlaneTilt, ArrowRight, CheckCircle, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  parseTourismQuotePromptFn,
  type TourismCopilotCatalogMatch,
  type TourismQuoteCopilotDraft,
} from "@/services/tourism-quote-copilot.functions";
import type { TourismQuotePrefill } from "@/components/tourism/tourism-dynamic-search-panel";
import { cn } from "@/lib/utils";

interface ChatMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
}

export interface TourismAiCopilotSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId?: string;
  agencyName?: string;
  agencyCatalogItems?: any[];
  onConfirmQuote: (destination?: string, prefill?: TourismQuotePrefill) => void;
}

export function TourismAiCopilotSheet({
  open,
  onOpenChange,
  storeId,
  agencyName,
  agencyCatalogItems = [],
  onConfirmQuote,
}: TourismAiCopilotSheetProps) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<TourismQuoteCopilotDraft>({});
  const [serverMatches, setServerMatches] = useState<TourismCopilotCatalogMatch[]>([]);
  const [readyToSubmit, setReadyToSubmit] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: `Olá! Conte como seria sua viagem ideal${
        agencyName ? ` com a ${agencyName}` : ""
      }. Ex: "Quero ir para Maceió em julho com 2 adultos e 1 criança saindo de São Paulo".`,
    },
  ]);

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!customText) setInput("");
    setLoading(true);

    try {
      const res = await parseTourismQuotePromptFn({
        data: {
          storeId,
          message: text,
          currentDraft: draft,
          agencyName,
        },
      });
      setDraft(res.draft);
      setReadyToSubmit(res.readyToSubmit);
      if (Array.isArray(res.matchedCatalogItems)) {
        setServerMatches(res.matchedCatalogItems);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.assistantReply,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-err-${Date.now()}`,
          role: "assistant",
          text: "Não consegui entender agora. Você pode informar destino, data e número de passageiros?",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitQuote = () => {
    const prefill: TourismQuotePrefill = {
      origin: draft.origin,
      destination: draft.destination,
      departureDate: draft.departureDate,
      returnDate: draft.returnDate,
      tripType: draft.tripType,
      specialNotes: draft.notes,
      rooms: draft.adults
        ? [
            {
              adults: draft.adults,
              childrenAges: Array.from({ length: draft.children || 0 }, () => 6),
            },
          ]
        : undefined,
    };
    onOpenChange(false);
    onConfirmQuote(draft.destination, prefill);
  };

  const hasAnyChip = Boolean(
    draft.destination || draft.origin || draft.departureDate || draft.adults || draft.tripType,
  );

  const matchingCatalogItems = React.useMemo(() => {
    const seen = new Set<string>();
    const merged: any[] = [];
    for (const m of serverMatches) {
      if (m?.id && !seen.has(String(m.id))) {
        seen.add(String(m.id));
        merged.push(m);
      }
    }
    const destQuery = (draft.destination || "").trim().toLowerCase();
    if (destQuery && Array.isArray(agencyCatalogItems) && agencyCatalogItems.length > 0) {
      for (const item of agencyCatalogItems) {
        const key = String(item?.id || item?.title || "");
        if (!key || seen.has(key)) continue;
        const hay = `${item?.title || item?.name || ""} ${item?.destination || item?.location || ""} ${item?.summary || item?.description || ""}`.toLowerCase();
        if (hay.includes(destQuery)) {
          seen.add(key);
          merged.push(item);
        }
      }
    }
    return merged.slice(0, 6);
  }, [agencyCatalogItems, serverMatches, draft.destination]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md w-full h-dvh sm:h-auto sm:max-h-screen p-0 gap-0 rounded-none sm:rounded-3xl flex flex-col overflow-hidden">
        <DialogHeader className="px-4 py-3 border-b border-border flex flex-row items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="size-9 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Robot className="size-5" weight="bold" />
            </div>
            <div className="min-w-0 text-left">
              <DialogTitle className="text-sm font-bold text-foreground truncate">
                Assistente de Viagens
              </DialogTitle>
              <p className="text-2xs text-muted-foreground truncate">
                Descreva seu pedido para montar a cotação
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            aria-label="Fechar assistente"
            className="size-11 min-h-11 min-w-11 p-0 rounded-full shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </Button>
        </DialogHeader>

        {hasAnyChip && (
          <div className="px-4 py-2 border-b border-border/60 bg-muted/30 flex flex-wrap gap-2 shrink-0">
            {draft.tripType && (
              <Badge variant="secondary" className="text-2xs font-semibold capitalize">
                {draft.tripType}
              </Badge>
            )}
            {draft.origin && (
              <Badge variant="outline" className="text-2xs font-semibold">
                De: {draft.origin}
              </Badge>
            )}
            {draft.destination && (
              <Badge variant="secondary" className="text-2xs font-bold">
                Para: {draft.destination}
              </Badge>
            )}
            {draft.departureDate && (
              <Badge variant="outline" className="text-2xs font-semibold">
                Ida: {draft.departureDate}
              </Badge>
            )}
            {draft.returnDate && (
              <Badge variant="outline" className="text-2xs font-semibold">
                Volta: {draft.returnDate}
              </Badge>
            )}
            {draft.adults && (
              <Badge variant="outline" className="text-2xs font-semibold">
                {draft.adults} adulto(s)
                {draft.children ? `, ${draft.children} criança(s)` : ""}
              </Badge>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
          {messages.map((m) => (
            <div
              key={m.id}
              className={cn(
                "flex",
                m.role === "user" ? "justify-end" : "justify-start",
              )}
            >
              <div
                className={cn(
                  "max-w-xs rounded-2xl px-4 py-3 text-xs leading-relaxed",
                  m.role === "user"
                    ? "bg-primary text-primary-foreground rounded-br-sm"
                    : "bg-muted text-foreground rounded-bl-sm",
                )}
              >
                {m.text}
              </div>
            </div>
          ))}

          {matchingCatalogItems.length > 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-2xs font-bold text-muted-foreground uppercase tracking-wide">
                Opções encontradas no catálogo
              </p>
              <div className="flex gap-3 overflow-x-auto scroll-area-carousel snap-x snap-mandatory pb-1">
                {matchingCatalogItems.map((item: any, idx: number) => {
                  const title = String(item?.title || item?.name || "Pacote");
                  const imageUrl = item?.cover_url || item?.image_url || item?.images?.[0] || null;
                  const price =
                    typeof item?.price === "number" && item.price > 0
                      ? `R$ ${item.price.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
                      : null;
                  return (
                    <article
                      key={item?.id || idx}
                      className="snap-start shrink-0 w-52 rounded-2xl border border-border bg-card overflow-hidden flex flex-col"
                    >
                      {imageUrl && (
                        <div className="aspect-video bg-muted overflow-hidden">
                          <img
                            src={imageUrl}
                            alt={title}
                            loading="lazy"
                            className="size-full object-cover"
                          />
                        </div>
                      )}
                      <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-foreground line-clamp-2">{title}</p>
                          {price && <p className="text-2xs font-semibold text-primary">{price}</p>}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            onOpenChange(false);
                            onConfirmQuote(item?.destination || title, {
                              destination: item?.destination || title,
                              origin: draft.origin,
                              departureDate: draft.departureDate,
                              returnDate: draft.returnDate,
                              specialNotes: `Interesse no pacote: ${title}`,
                            });
                          }}
                          className="w-full h-11 min-h-11 rounded-xl text-2xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Cotar este pacote
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="p-3 border-t border-border bg-card space-y-3 shrink-0 pb-safe">
          {readyToSubmit && (
            <Button
              type="button"
              onClick={handleSubmitQuote}
              className="w-full h-11 min-h-11 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CheckCircle className="size-4" weight="bold" />
              <span>Enviar Cotação Agora</span>
              <ArrowRight className="size-4" />
            </Button>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="flex items-center gap-2"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ex: Maceió dia 15/07, 2 adultos"
              className="h-11 min-h-11 rounded-xl text-xs bg-background flex-1"
            />
            <Button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Enviar mensagem"
              className="size-11 min-h-11 min-w-11 p-0 rounded-xl shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PaperPlaneTilt className="size-4" weight="bold" />
            </Button>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
