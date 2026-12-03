import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Tag, X } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  assignTagToThread,
  createChatThreadTag,
  listChatThreadTags,
  removeTagFromThread,
} from "@/services/chat-operations.functions";
import { cn } from "@/lib/utils";

interface ChatThreadTagRow {
  id: string;
  name: string;
  color_hex?: string | null;
}

export interface ChatThreadTagsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  threadId: string;
  assignedTagNames?: string[];
  onTagsChanged?: () => void;
}

const TAG_TONE_OPTIONS = [
  { id: "primary", label: "Principal", badgeClass: "bg-primary/15 text-primary border-primary/30" },
  { id: "success", label: "Verde", badgeClass: "bg-success/15 text-success border-success/30" },
  { id: "warning", label: "Alerta", badgeClass: "bg-warning/15 text-warning-strong border-warning/40" },
  { id: "info", label: "Azul", badgeClass: "bg-info/15 text-info border-info/30" },
  { id: "destructive", label: "Urgente", badgeClass: "bg-destructive/15 text-destructive border-destructive/30" },
] as const;

export function ChatThreadTagsDialog({
  open,
  onOpenChange,
  storeId,
  threadId,
  assignedTagNames = [],
  onTagsChanged,
}: ChatThreadTagsDialogProps) {
  const queryClient = useQueryClient();
  const [newTagName, setNewTagName] = useState("");
  const [selectedTone, setSelectedTone] = useState<string>("primary");
  const [busyTagId, setBusyTagId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const normalizedAssigned = new Set(assignedTagNames.map((t) => t.trim().toLowerCase()));

  const { data: tags = [], isLoading, isError, refetch } = useQuery<ChatThreadTagRow[]>({
    queryKey: ["chat-thread-tags", storeId],
    queryFn: async () => {
      const res = await listChatThreadTags({ data: { storeId } });
      return (res || []) as ChatThreadTagRow[];
    },
    enabled: open && Boolean(storeId),
  });

  const handleToggleTag = async (tag: ChatThreadTagRow) => {
    if (!threadId || !storeId) return;
    setBusyTagId(tag.id);
    const isAssigned = normalizedAssigned.has(tag.name.trim().toLowerCase());
    try {
      if (isAssigned) {
        await removeTagFromThread({ data: { threadId, tagId: tag.id, storeId } });
        toast.success(`Etiqueta "${tag.name}" removida da conversa.`);
      } else {
        await assignTagToThread({ data: { threadId, tagId: tag.id, storeId } });
        toast.success(`Etiqueta "${tag.name}" vinculada à conversa.`);
      }
      await queryClient.invalidateQueries({ queryKey: ["chat-thread-tags", storeId] });
      onTagsChanged?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar etiqueta da conversa.");
    } finally {
      setBusyTagId(null);
    }
  };

  const handleCreateTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTagName.trim();
    if (!clean || !storeId) return;
    setCreating(true);
    try {
      const created = await createChatThreadTag({
        data: {
          storeId,
          name: clean,
          color_hex: selectedTone,
          is_kanban_column: false,
          kanban_order: tags.length,
        },
      });
      if (created?.id && threadId) {
        await assignTagToThread({ data: { threadId, tagId: created.id, storeId } });
      }
      setNewTagName("");
      toast.success(`Etiqueta "${clean}" criada e aplicada.`);
      await refetch();
      onTagsChanged?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar etiqueta.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-xl p-6 bg-card border border-border">
        <DialogHeader className="space-y-1">
          <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <Tag className="size-4 text-primary" />
            <span>Etiquetas da Conversa</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Sincronizadas automaticamente com a conversa, o lead e o cliente no CRM.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreateTag} className="space-y-3 pt-2 border-b border-border/60 pb-4">
          <div className="flex items-center gap-2">
            <Input
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              placeholder="Nova etiqueta (ex: VIP, Pós-Venda)..."
              maxLength={50}
              className="h-11 min-h-11 text-xs rounded-lg"
            />
            <Button
              type="submit"
              disabled={creating || !newTagName.trim()}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-1 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {creating ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
              <span>Criar</span>
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {TAG_TONE_OPTIONS.map((tone) => (
              <button
                key={tone.id}
                type="button"
                onClick={() => setSelectedTone(tone.id)}
                className={cn(
                  "h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg border text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  tone.badgeClass,
                  selectedTone === tone.id ? "ring-2 ring-ring" : "opacity-75 hover:opacity-100",
                )}
              >
                {tone.label}
              </button>
            ))}
          </div>
        </form>

        <div className="space-y-2 max-h-64 overflow-y-auto pt-2">
          {isLoading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              <span>Carregando etiquetas...</span>
            </div>
          ) : isError ? (
            <ErrorState title="Erro ao carregar etiquetas" description="Não foi possível buscar as etiquetas da loja." onRetry={() => void refetch()} />
          ) : tags.length === 0 ? (
            <EmptyState
              title="Nenhuma etiqueta cadastrada"
              description="Crie sua primeira etiqueta acima para organizar conversas e sincronizar com o CRM."
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => {
                const active = normalizedAssigned.has(tag.name.trim().toLowerCase());
                const tone = TAG_TONE_OPTIONS.find((t) => t.id === tag.color_hex)?.badgeClass || TAG_TONE_OPTIONS[0].badgeClass;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    disabled={busyTagId === tag.id}
                    onClick={() => void handleToggleTag(tag)}
                    className={cn(
                      "h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active ? tone : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{tag.name}</span>
                    {busyTagId === tag.id ? (
                      <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
                    ) : active ? (
                      <X className="size-3" />
                    ) : (
                      <Plus className="size-3" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {assignedTagNames.length > 0 && (
          <div className="pt-2 border-t border-border/50 flex flex-wrap items-center gap-1">
            <span className="text-xs text-muted-foreground mr-1">Aplicadas:</span>
            {assignedTagNames.map((name) => (
              <Badge key={name} variant="secondary" className="text-xs">
                {name}
              </Badge>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
