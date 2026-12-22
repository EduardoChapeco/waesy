import React, { useState } from "react";
import {
  ArrowRight,
  ClipboardList,
  Inbox,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { createWorkspaceTask } from "@/services/tasks.functions";
import type { TaskInboxItem } from "./task-types";

interface TaskInboxDockProps {
  storeId: string;
  items: TaskInboxItem[];
  loading?: boolean;
  activeProjectId?: string | null;
  onRefresh: () => void;
  onConvertItem: (item: TaskInboxItem) => Promise<void>;
  onDismissItem?: (item: TaskInboxItem) => Promise<void>;
  onQuickCaptureCreated: () => void;
  onClose?: () => void;
}

const KIND_META: Record<
  TaskInboxItem["kind"],
  { label: string; icon: React.ComponentType<{ className?: string }>; badgeClass: string }
> = {
  email: {
    label: "E-mail IA",
    icon: Mail,
    badgeClass: "bg-info/15 text-info border-info/30",
  },
  form: {
    label: "Formulário",
    icon: ClipboardList,
    badgeClass: "bg-primary/15 text-primary border-primary/30",
  },
  draft: {
    label: "Captura",
    icon: Sparkles,
    badgeClass: "bg-muted text-muted-foreground border-border",
  },
};

export function TaskInboxDock({
  storeId,
  items,
  loading = false,
  activeProjectId = null,
  onRefresh,
  onConvertItem,
  onDismissItem,
  onQuickCaptureCreated,
  onClose,
}: TaskInboxDockProps) {
  const [filterKind, setFilterKind] = useState<"all" | "email" | "form" | "draft">("all");
  const [quickDraft, setQuickDraft] = useState("");
  const [submittingDraft, setSubmittingDraft] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [dismissingId, setDismissingId] = useState<string | null>(null);

  const visibleItems =
    filterKind === "all" ? items : items.filter((i) => i.kind === filterKind);

  const handleQuickCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickDraft.trim();
    if (!clean || !storeId || submittingDraft) return;
    setSubmittingDraft(true);
    try {
      await createWorkspaceTask({
        data: {
          store_id: storeId,
          title: clean,
          priority: "medium",
          status: "todo",
          kanban_column_id: "todo",
          project_id: activeProjectId || null,
          inbox_status: "inbox",
          source_channel: "inbox_capture",
          tags: ["inbox"],
        },
      });
      setQuickDraft("");
      toast.success("Adicionado ao Inbox");
      onQuickCaptureCreated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao capturar demanda no Inbox");
    } finally {
      setSubmittingDraft(false);
    }
  };

  const handleConvertClick = async (item: TaskInboxItem) => {
    if (convertingId) return;
    setConvertingId(item.id);
    try {
      await onConvertItem(item);
    } finally {
      setConvertingId(null);
    }
  };

  return (
    <aside className="w-full lg:w-72 shrink-0 rounded-2xl border border-border/60 bg-muted/25 flex flex-col overflow-hidden min-h-0">
      {/* Cabeçalho do Inbox */}
      <div className="px-4 py-3 border-b border-border/50 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Inbox className="size-4 text-primary shrink-0" />
          <h2 className="text-xs font-bold text-foreground truncate">Inbox de Demandas</h2>
          <span className="px-2 py-0 h-5 inline-flex items-center rounded-md bg-background border border-border/60 text-2xs font-mono font-semibold text-muted-foreground tabular-nums">
            {items.length}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="iconSm"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Atualizar Inbox"
            className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 text-muted-foreground hover:text-foreground"
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin motion-reduce:animate-none")} />
          </Button>
          {onClose && (
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              onClick={onClose}
              aria-label="Fechar Inbox"
              className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Captura Rápida no Inbox */}
      <form onSubmit={handleQuickCapture} className="p-3 border-b border-border/50 space-y-2 shrink-0 bg-background/60">
        <div className="flex gap-2">
          <Input
            value={quickDraft}
            onChange={(e) => setQuickDraft(e.target.value)}
            placeholder="Capturar demanda rápida..."
            aria-label="Capturar demanda rápida no Inbox"
            className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs"
          />
          <Button
            type="submit"
            size="iconSm"
            disabled={!quickDraft.trim() || submittingDraft}
            aria-label="Adicionar ao Inbox"
            className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg shrink-0"
          >
            {submittingDraft ? (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
            ) : (
              <Send className="size-3.5" />
            )}
          </Button>
        </div>

        {/* Filtros de Origem */}
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: "all", label: "Tudo" },
              { id: "email", label: "E-mail" },
              { id: "form", label: "Forms" },
              { id: "draft", label: "Capturas" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterKind(f.id)}
              className={cn(
                "px-3 h-11 min-h-11 sm:h-7 sm:min-h-0 rounded-md text-2xs font-medium transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                filterKind === f.id
                  ? "bg-primary/15 text-primary font-semibold"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </form>

      {/* Lista de Cards Arrastáveis para o Kanban ou Calendário */}
      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-waesy p-3 space-y-2">
        {visibleItems.length === 0 ? (
          <div className="py-8 px-3 text-center space-y-1">
            <p className="text-xs font-medium text-foreground">Inbox em dia</p>
            <p className="text-2xs text-muted-foreground">
              E-mails triados pela IA, respostas de formulários e capturas rápidas aparecem aqui para arrastar ao quadro ou agenda.
            </p>
          </div>
        ) : (
          visibleItems.map((item) => {
            const meta = KIND_META[item.kind];
            const Icon = meta.icon;
            const isConverting = convertingId === item.id;

            return (
              <div
                key={item.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData(
                    "text/waesy-inbox-item",
                    JSON.stringify({
                      kind: item.kind,
                      sourceId: item.sourceId,
                      title: item.title,
                    }),
                  );
                }}
                className="rounded-xl border border-border/70 bg-card p-3 space-y-2 cursor-grab active:cursor-grabbing hover:border-primary/40 transition-colors select-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className={cn("text-3xs px-2 py-0 gap-1", meta.badgeClass)}>
                    <Icon className="size-3" />
                    <span>{meta.label}</span>
                  </Badge>
                  {(item.urgency === "critical" || item.urgency === "high") && (
                    <Badge
                      variant="outline"
                      className="text-3xs px-2 py-0 bg-destructive/15 text-destructive border-destructive/30"
                    >
                      {item.urgency === "critical" ? "Urgente" : "Alta"}
                    </Badge>
                  )}
                </div>

                <div className="space-y-1">
                  <p className="text-xs font-semibold text-foreground leading-snug break-words line-clamp-2">
                    {item.title}
                  </p>
                  {item.subtitle && (
                    <p className="text-2xs text-muted-foreground truncate">{item.subtitle}</p>
                  )}
                  {item.snippet && (
                    <p className="text-2xs text-muted-foreground/90 line-clamp-2 leading-relaxed">
                      {item.snippet}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                  <span className="text-3xs font-mono text-muted-foreground tabular-nums">
                    {new Date(item.createdAt).toLocaleDateString("pt-BR", {
                      day: "2-digit",
                      month: "short",
                    })}
                  </span>
                  <div className="flex items-center gap-1">
                    {onDismissItem && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="iconSm"
                        disabled={dismissingId === item.id || isConverting}
                        onClick={async () => {
                          setDismissingId(item.id);
                          try {
                            await onDismissItem(item);
                          } finally {
                            setDismissingId(null);
                          }
                        }}
                        title="Dispensar do Inbox (sem apagar origem)"
                        aria-label={`Dispensar ${item.title} do Inbox`}
                        className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer"
                      >
                        <X className="size-3.5" />
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isConverting}
                      onClick={() => void handleConvertClick(item)}
                      className="h-11 min-h-11 sm:h-7 sm:min-h-0 px-3 rounded-lg text-2xs font-semibold gap-1 cursor-pointer"
                    >
                      {isConverting ? (
                        <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <>
                          <Plus className="size-3" />
                          <span>Enviar ao Pipe</span>
                          <ArrowRight className="size-3" />
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
