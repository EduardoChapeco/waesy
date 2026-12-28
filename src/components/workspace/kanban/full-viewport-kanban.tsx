import React from "react";
import { cn } from "@/lib/utils";
import { getKanbanColumnDotClass } from "@/lib/niches/kanban-niche-taxonomy";
import {
  KanbanStageNavigatorBar,
  KanbanEdgeScrollControls,
  useKanbanHorizontalScroll,
} from "./kanban-stage-navigator";
export { UniversalKanbanCard, type UniversalKanbanCardProps } from "./universal-kanban-card";

function getColumnColorClass(color?: string): string {
  return getKanbanColumnDotClass(color);
}

export interface KanbanColumnDefinition<T = any> {
  id: string;
  title: string;
  color?: string;
  count?: number;
  headerMeta?: React.ReactNode;
  headerAction?: React.ReactNode;
  footerAction?: React.ReactNode;
  items: T[];
  renderItem: (item: T, index: number) => React.ReactNode;
  emptyState?: React.ReactNode;
}

export interface FullViewportKanbanProps<T = any> {
  columns: KanbanColumnDefinition<T>[];
  className?: string;
  columnWidthClass?: string;
  fitViewport?: boolean;
  onDropItem?: (itemId: string, targetColumnId: string) => void;
  onDropItemAtIndex?: (itemId: string, targetColumnId: string, targetIndex: number) => void;
  onDropExternalItem?: (payload: string, targetColumnId: string) => void;
}

export function FullViewportKanban<T = any>({
  columns,
  className,
  columnWidthClass = "min-w-72 sm:min-w-80 flex-1",
  fitViewport = false,
  onDropItem,
  onDropItemAtIndex,
  onDropExternalItem,
}: FullViewportKanbanProps<T>) {
  const [dragOverColId, setDragOverColId] = React.useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = React.useState<{ colId: string; index: number } | null>(null);
  const {
    scrollContainerRef,
    canScrollLeft,
    canScrollRight,
    hasOverflow,
    activeStageId,
    scrollByStep,
    scrollToColumn,
  } = useKanbanHorizontalScroll(columns.length);

  return (
    <div
      className={cn(
        "flex flex-col flex-1 min-h-0 gap-3 w-full",
        fitViewport && "sm:h-full sm:overflow-hidden",
      )}
    >
      <KanbanStageNavigatorBar
        stages={columns.map((col) => ({
          id: col.id,
          label: col.title,
          count: col.count ?? col.items.length,
          color: col.color,
        }))}
        activeStageId={activeStageId}
        canScrollLeft={canScrollLeft}
        canScrollRight={canScrollRight}
        hasHorizontalOverflow={hasOverflow}
        onSelectStage={scrollToColumn}
        onScrollLeft={() => scrollByStep("left")}
        onScrollRight={() => scrollByStep("right")}
      />

      <div className="relative flex-1 min-h-0 flex w-full">
        <KanbanEdgeScrollControls
          canScrollLeft={canScrollLeft}
          canScrollRight={canScrollRight}
          onScrollLeft={() => scrollByStep("left")}
          onScrollRight={() => scrollByStep("right")}
        />
      <div
        ref={scrollContainerRef}
        className={cn(
          "scroll-area-kanban flex w-full gap-4 items-stretch flex-1 min-h-0 overflow-x-auto select-none",
          fitViewport
            ? "h-full min-h-96 sm:min-h-0 sm:overflow-y-hidden pb-0"
            : "waesy-kanban-min-h pb-0",
          className
        )}
      >
        {columns.map((col) => {
          const isDragOver = dragOverColId === col.id;
          return (
            <div
              key={col.id}
              data-kanban-col={col.id}
            onDragOver={(e) => {
              if (!onDropItem && !onDropItemAtIndex && !onDropExternalItem) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (dragOverColId !== col.id) setDragOverColId(col.id);
            }}
            onDragLeave={(e) => {
              if (dragOverColId === col.id && !e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragOverColId(null);
                setDragOverTarget((prev) => (prev?.colId === col.id ? null : prev));
              }
            }}
            onDrop={(e) => {
              if (!onDropItem && !onDropItemAtIndex && !onDropExternalItem) return;
              e.preventDefault();
              setDragOverColId(null);
              setDragOverTarget(null);
              const externalPayload = e.dataTransfer.getData("text/waesy-inbox-item");
              if (externalPayload && onDropExternalItem) {
                onDropExternalItem(externalPayload, col.id);
                return;
              }
              const itemId = e.dataTransfer.getData("text/waesy-kanban-id") || e.dataTransfer.getData("text/plain");
              if (itemId) {
                if (onDropItemAtIndex) {
                  onDropItemAtIndex(itemId, col.id, col.items.length);
                } else if (onDropItem) {
                  onDropItem(itemId, col.id);
                }
              }
            }}
            className={cn(
              "flex flex-col h-full shrink-0 rounded-2xl border border-border/50 bg-muted/35 dark:bg-muted/25 transition-colors motion-reduce:transition-none overflow-hidden",
              fitViewport ? "min-h-96 sm:min-h-0" : "waesy-kanban-min-h",
              isDragOver && "ring-2 ring-primary/40 border-primary/40 bg-primary/5",
              columnWidthClass
            )}
          >
            {/* ── Header da Coluna (Sem truncamento prematuro) ── */}
            <div className="px-4 py-3 border-b border-border/40 bg-transparent shrink-0 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {col.color && (
                    <span
                      className={cn("size-2 rounded-full shrink-0", getColumnColorClass(col.color))}
                    />
                  )}
                  <h3 className="text-xs font-semibold text-foreground leading-tight break-words line-clamp-2" title={col.title}>
                    {col.title}
                  </h3>
                  <span className="text-2xs font-mono tabular-nums font-semibold text-muted-foreground bg-background/80 px-2 py-0 h-5 inline-flex items-center rounded-md border border-border/50 shrink-0">
                    {col.count ?? col.items.length}
                  </span>
                </div>

                {col.headerAction && (
                  <div className="shrink-0 flex items-center">{col.headerAction}</div>
                )}
              </div>
              {col.headerMeta && <div>{col.headerMeta}</div>}
            </div>

            {/* ── Área de Cards com Scroll Interno Independente ── */}
            <div className="min-w-0 flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy p-3 space-y-3">
              {col.items.map((item, idx) => {
                const isDropHere =
                  dragOverTarget?.colId === col.id && dragOverTarget?.index === idx;
                if (!onDropItemAtIndex) {
                  return (
                    <React.Fragment key={(item as any)?.id || idx}>
                      {col.renderItem(item, idx)}
                    </React.Fragment>
                  );
                }
                return (
                  <div
                    key={(item as any)?.id || idx}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverColId !== col.id) setDragOverColId(col.id);
                      if (dragOverTarget?.colId !== col.id || dragOverTarget?.index !== idx) {
                        setDragOverTarget({ colId: col.id, index: idx });
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragOverColId(null);
                      setDragOverTarget(null);
                      const externalPayload = e.dataTransfer.getData("text/waesy-inbox-item");
                      if (externalPayload && onDropExternalItem) {
                        onDropExternalItem(externalPayload, col.id);
                        return;
                      }
                      const itemId =
                        e.dataTransfer.getData("text/waesy-kanban-id") ||
                        e.dataTransfer.getData("text/plain");
                      if (itemId) {
                        onDropItemAtIndex(itemId, col.id, idx);
                      }
                    }}
                  >
                    {isDropHere && (
                      <div
                        aria-hidden="true"
                        className="h-1 w-full rounded-full bg-primary mb-2"
                      />
                    )}
                    {col.renderItem(item, idx)}
                  </div>
                );
              })}

              {col.items.length === 0 && (
                <div className="min-h-24 flex flex-col items-center justify-center px-3 py-6 text-center text-muted-foreground/70 text-xs gap-2">
                  {col.emptyState || <span>Sem registros</span>}
                </div>
              )}
            </div>

            {/* ── Footer da Coluna (Fixo no rodapé da coluna) ── */}
            {col.footerAction && (
              <div className="p-2 border-t border-border/40 bg-transparent shrink-0">
                {col.footerAction}
              </div>
            )}
          </div>
        );
      })}
        </div>
      </div>
    </div>
  );
}
