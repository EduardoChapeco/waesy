import * as React from "react";
import { useMemo, useState, useEffect, useRef, useCallback } from "react";
import { Zap, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { interpolateTemplateVariables } from "@/services/chat-operations.functions";

export interface QuickReplyItem {
  id: string;
  shortcut: string;
  title: string;
  content: string;
  category?: string;
  media_url?: string | null;
}

export interface QuickRepliesMenuProps {
  searchTerm: string; // The text typed after '/'
  quickReplies: QuickReplyItem[];
  visible?: boolean;
  customerName?: string;
  customerPhone?: string;
  storeName?: string;
  orderNumber?: string;
  paymentLink?: string;
  onSelectReply: (expandedText: string) => void;
  onClose: () => void;
  className?: string;
}

export function QuickRepliesMenu({
  searchTerm,
  quickReplies,
  visible = true,
  customerName = "Cliente",
  customerPhone,
  storeName = "Nossa Loja",
  orderNumber,
  paymentLink,
  onSelectReply,
  onClose,
  className,
}: QuickRepliesMenuProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const cleanFilter = (searchTerm.startsWith("/") ? searchTerm.slice(1) : searchTerm)
    .toLowerCase()
    .trim();

  const filtered = useMemo(() => {
    if (!cleanFilter) return quickReplies;
    return quickReplies.filter(
      (qr) =>
        qr.shortcut.toLowerCase().includes(cleanFilter) ||
        qr.title.toLowerCase().includes(cleanFilter) ||
        qr.content.toLowerCase().includes(cleanFilter)
    );
  }, [quickReplies, cleanFilter]);

  const handleSelect = useCallback(
    (qr: QuickReplyItem) => {
      const expanded = interpolateTemplateVariables(qr.content, {
        customerName,
        customerPhone,
        storeName,
        orderNumber,
        paymentLink,
      });
      onSelectReply(expanded);
    },
    [customerName, customerPhone, storeName, orderNumber, paymentLink, onSelectReply],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [cleanFilter, filtered.length]);

  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (filtered.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) => {
          const next = (prev + 1) % filtered.length;
          itemRefs.current[next]?.scrollIntoView?.({ block: "nearest" });
          return next;
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) => {
          const next = (prev - 1 + filtered.length) % filtered.length;
          itemRefs.current[next]?.scrollIntoView?.({ block: "nearest" });
          return next;
        });
      } else if (e.key === "Enter" && !e.shiftKey) {
        const target = filtered[activeIndex] ?? filtered[0];
        if (target) {
          e.preventDefault();
          e.stopPropagation();
          handleSelect(target);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [visible, filtered, activeIndex, handleSelect, onClose]);

  if (!visible) return null;

  if (filtered.length === 0) {
    return (
      <div
        className={cn(
          "absolute bottom-full mb-2 left-0 right-0 max-h-48 rounded-lg border border-border/80 bg-card p-3 z-30 text-xs text-muted-foreground text-center",
          className
        )}
      >
        <span>Nenhuma resposta rápida correspondente a "/{cleanFilter}".</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "absolute bottom-full mb-2 left-0 right-0 max-h-64 rounded-lg border border-border/80 bg-card z-30 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none",
        className
      )}
    >
      <div className="p-2 border-b border-border/40 bg-muted/30 flex items-center justify-between text-xs text-muted-foreground font-mono">
        <span className="flex items-center gap-2 font-bold text-foreground">
          <Zap className="size-3.5 text-primary" />
          <span>Respostas Rápidas ("/")</span>
        </span>
        <span>{filtered.length} disponíveis</span>
      </div>

      <div role="listbox" className="overflow-y-auto no-scrollbar divide-y divide-border/30 max-h-56">
        {filtered.map((qr, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={qr.id}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              role="option"
              aria-selected={isActive}
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => handleSelect(qr)}
              className={cn(
                "w-full min-h-11 p-3 flex items-start justify-between gap-3 text-left transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive ? "bg-primary/10" : "hover:bg-muted/50",
              )}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-xs text-primary">
                    /{qr.shortcut}
                  </span>
                  <span className="text-xs font-semibold text-foreground truncate">
                    {qr.title}
                  </span>
                  {qr.category && (
                    <Badge variant="outline" className="text-xs px-2 py-0 font-normal">
                      {qr.category}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground line-clamp-1">
                  {qr.content}
                </p>
              </div>
              <ArrowRight className="size-4 text-muted-foreground/50 shrink-0 self-center" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
