import { useState } from "react";
import {
  CheckCircle2,
  Clock,
  Pencil,
  Trash2,
  MessageSquareWarning,
  Link2,
  ClipboardList,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  EDITORIAL_DESTINATION_MAP,
  EDITORIAL_KANBAN_COLUMNS,
  EDITORIAL_STATUS_META,
  type EditorialStage,
  type ScheduledPost,
} from "@/lib/editorial/editorial-domain";
import { formatDate } from "@/lib/datetime";
import { cn } from "@/lib/utils";

interface EditorialKanbanBoardProps {
  posts: ScheduledPost[];
  canApprove: boolean;
  onEdit: (post: ScheduledPost) => void;
  onDelete: (postId: string) => void;
  onCreateInStage: (stage: EditorialStage) => void;
  onMoveStage: (postId: string, stage: EditorialStage) => Promise<void>;
  onReviewPost: (
    postId: string,
    action: "approve" | "request_changes",
    comment?: string,
  ) => Promise<void>;
}

export function EditorialKanbanBoard({
  posts,
  canApprove,
  onEdit,
  onDelete,
  onCreateInStage,
  onMoveStage,
  onReviewPost,
}: EditorialKanbanBoardProps) {
  const [draggedPostId, setDraggedPostId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<EditorialStage | null>(null);
  const [adjustingPostId, setAdjustingPostId] = useState<string | null>(null);
  const [adjustComment, setAdjustComment] = useState("");
  const [busyPostId, setBusyPostId] = useState<string | null>(null);

  const handleDropOnStage = async (targetStage: EditorialStage) => {
    const postId = draggedPostId;
    setDraggedPostId(null);
    setDragOverStage(null);
    if (!postId) return;
    const current = posts.find((p) => p.id === postId);
    if (!current || current.editorial_stage === targetStage) return;
    setBusyPostId(postId);
    try {
      await onMoveStage(postId, targetStage);
    } finally {
      setBusyPostId(null);
    }
  };

  const handleQuickApprove = async (postId: string) => {
    setBusyPostId(postId);
    try {
      await onReviewPost(postId, "approve");
    } finally {
      setBusyPostId(null);
    }
  };

  const handleConfirmChanges = async (postId: string) => {
    if (!adjustComment.trim()) return;
    setBusyPostId(postId);
    try {
      await onReviewPost(postId, "request_changes", adjustComment.trim());
      setAdjustingPostId(null);
      setAdjustComment("");
    } finally {
      setBusyPostId(null);
    }
  };

  return (
    <div className="flex gap-4 overflow-x-auto sm:overflow-y-hidden scroll-area-kanban waesy-kanban-strip pb-2 items-stretch">
      {EDITORIAL_KANBAN_COLUMNS.map((col, colIdx) => {
        const knownEditorialStages = new Set(EDITORIAL_KANBAN_COLUMNS.map((c) => c.id));
        const colPosts = posts.filter((p) => {
          const st = p.editorial_stage || "scheduled";
          return st === col.id || (colIdx === 0 && !knownEditorialStages.has(st));
        });
        const isOver = dragOverStage === col.id;

        return (
          <div
            key={col.id}
            onDragOver={(e) => {
              e.preventDefault();
              if (dragOverStage !== col.id) setDragOverStage(col.id);
            }}
            onDragLeave={(e) => {
              if (dragOverStage === col.id && !e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragOverStage(null);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              void handleDropOnStage(col.id);
            }}
            className={cn(
              "flex-none w-full sm:w-80 rounded-2xl border border-border/50 bg-muted/35 dark:bg-muted/25 flex flex-col min-h-72 overflow-hidden transition-colors duration-200 motion-reduce:transition-none",
              isOver && "ring-2 ring-primary/40 border-primary/40 bg-primary/5",
            )}
          >
            {/* Cabeçalho da coluna */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border/40 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={cn(
                    "px-2 py-1 rounded-md text-xs font-semibold truncate",
                    col.toneClass,
                  )}
                >
                  {col.label}
                </span>
                <span className="text-2xs font-mono font-semibold text-muted-foreground bg-background/80 border border-border/50 px-2 py-0 h-5 inline-flex items-center rounded-md tabular-nums shrink-0">
                  {colPosts.length}
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onCreateInStage(col.id)}
                className="size-11 min-h-11 sm:size-8 sm:min-h-8 p-0 rounded-lg text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
                aria-label={`Nova publicação em ${col.label}`}
              >
                <Plus className="size-4" />
              </Button>
            </div>

            {/* Cards da coluna */}
            <div className="p-3 flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy">
            {colPosts.length === 0 ? (
              <div className="min-h-24 flex items-center justify-center py-6 px-3 text-center select-none">
                <span className="text-xs text-muted-foreground/70">Sem publicações</span>
              </div>
            ) : (
              <div className="space-y-3">
                {colPosts.map((post) => {
                  const statusMeta = EDITORIAL_STATUS_META[post.status] || EDITORIAL_STATUS_META.scheduled;
                  const postDate = new Date(post.scheduled_for);
                  const isBusy = busyPostId === post.id;
                  const cover = post.media_items?.[0]?.url || post.image_url;

                  return (
                    <div
                      key={post.id}
                      draggable
                      onDragStart={(e) => {
                        setDraggedPostId(post.id);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", post.id);
                      }}
                      onDragEnd={() => {
                        setDraggedPostId(null);
                        setDragOverStage(null);
                      }}
                      className={cn(
                        "rounded-xl border border-border/70 bg-card p-3 space-y-3 cursor-grab active:cursor-grabbing transition-opacity duration-200 motion-reduce:transition-none overflow-hidden min-w-0",
                        isBusy && "opacity-60 pointer-events-none",
                      )}
                    >
                      {cover && (
                        <div className="aspect-video w-full overflow-hidden rounded-lg bg-muted/40">
                          <img
                            src={cover}
                            alt={post.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-xs font-bold text-foreground leading-snug break-words">
                            {post.title}
                          </h3>
                          {post.status === "failed" && (
                            <Badge variant="destructive" className="text-xs shrink-0">
                              {statusMeta.label}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground flex items-center gap-2 tabular-nums">
                          <Clock className="size-3 shrink-0" />
                          <span>
                            {formatDate(post.scheduled_for)} ·{" "}
                            {Number.isNaN(postDate.getTime())
                              ? "--:--"
                              : postDate.toLocaleTimeString("pt-BR", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                          </span>
                        </p>
                      </div>

                      {/* Canais */}
                      <div className="flex flex-wrap gap-1">
                        {(post.channels || []).slice(0, 3).map((ch) => {
                          const meta = EDITORIAL_DESTINATION_MAP[ch];
                          if (!meta) return null;
                          return (
                            <span
                              key={ch}
                              className={cn(
                                "px-2 py-1 rounded text-xs font-medium",
                                meta.badgeClass,
                              )}
                            >
                              {meta.shortLabel}
                            </span>
                          );
                        })}
                        {(post.channels || []).length > 3 && (
                          <span className="px-2 py-1 rounded text-xs font-medium bg-muted text-muted-foreground">
                            +{(post.channels || []).length - 3}
                          </span>
                        )}
                      </div>

                      {/* Metadados de campanha / tarefa / comentário */}
                      {(post.campaign_name || post.linked_task_id || post.approval_comment) && (
                        <div className="space-y-1 pt-1 border-t border-border/50">
                          {post.campaign_name && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground truncate">
                              <Link2 className="size-3 shrink-0 text-primary" />
                              <span className="truncate">{post.campaign_name}</span>
                            </div>
                          )}
                          {post.linked_task_id && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                              <ClipboardList className="size-3 shrink-0 text-info" />
                              <span>Tarefa no Pipe vinculada</span>
                            </div>
                          )}
                          {post.approval_comment && (
                            <div className="rounded-md bg-warning px-2 py-1 text-xs text-warning-strong break-words">
                              {post.approval_comment}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Fluxo de Aprovação Inline para Gestores */}
                      {col.id === "pending_approval" && canApprove && (
                        <div className="space-y-2 pt-1 border-t border-border/50">
                          {adjustingPostId === post.id ? (
                            <div className="space-y-2">
                              <Input
                                value={adjustComment}
                                onChange={(e) => setAdjustComment(e.target.value)}
                                placeholder="Descreva o ajuste necessário"
                                className="h-11 text-xs rounded-lg"
                              />
                              <div className="flex items-center gap-2">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => void handleConfirmChanges(post.id)}
                                  disabled={!adjustComment.trim()}
                                  className="h-11 sm:h-9 flex-1 rounded-lg text-xs font-semibold"
                                >
                                  Enviar Ajuste
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setAdjustingPostId(null);
                                    setAdjustComment("");
                                  }}
                                  className="h-11 sm:h-9 px-3 rounded-lg text-xs"
                                >
                                  Cancelar
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => void handleQuickApprove(post.id)}
                                className="h-11 sm:h-9 flex-1 rounded-lg text-xs font-semibold gap-1 bg-success/10 text-success hover:bg-success/20"
                              >
                                <CheckCircle2 className="size-3.5" />
                                <span>Aprovar</span>
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setAdjustingPostId(post.id);
                                  setAdjustComment("");
                                }}
                                className="h-11 sm:h-9 flex-1 rounded-lg text-xs font-semibold gap-1"
                              >
                                <MessageSquareWarning className="size-3.5" />
                                <span>Ajustar</span>
                              </Button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Rodapé do Card: seletor acessível de coluna + editar/excluir */}
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/50 min-w-0">
                        <select
                          value={post.editorial_stage || "scheduled"}
                          onChange={(e) =>
                            void onMoveStage(post.id, e.target.value as EditorialStage)
                          }
                          aria-label={`Mover etapa de ${post.title}`}
                          className="h-11 sm:h-9 flex-1 min-w-0 rounded-lg border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {EDITORIAL_KANBAN_COLUMNS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onEdit(post)}
                            className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-8 sm:min-w-8 p-0 rounded-lg"
                            aria-label={`Editar ${post.title}`}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onDelete(post.id)}
                            className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-8 sm:min-w-8 p-0 rounded-lg text-muted-foreground hover:text-destructive"
                            aria-label={`Remover ${post.title}`}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>

            <div className="p-2 border-t border-border/40 bg-transparent shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onCreateInStage(col.id)}
                className="w-full justify-start h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-background/80 gap-2 cursor-pointer"
              >
                <Plus className="size-3.5 shrink-0" />
                <span>Nova publicação</span>
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
