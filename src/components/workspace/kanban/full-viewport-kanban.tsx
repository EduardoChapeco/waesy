import React from "react";
import { cn } from "@/lib/utils";
export { UniversalKanbanCard, type UniversalKanbanCardProps } from "./universal-kanban-card";

function getColumnColorClass(color?: string): string {
  if (!color) return "bg-primary";
  if (color.startsWith("bg-")) return color;
  const normalized = color.toLowerCase();
  if (normalized.includes("primary")) return "bg-primary";
  if (normalized.includes("muted")) return "bg-muted-foreground";
  if (normalized.includes("blue") || normalized.includes("info")) return "bg-blue-500";
  if (normalized.includes("amber") || normalized.includes("yellow") || normalized.includes("warning")) return "bg-warning";
  if (normalized.includes("green") || normalized.includes("emerald") || normalized.includes("success")) return "bg-emerald-500";
  if (normalized.includes("purple") || normalized.includes("indigo")) return "bg-indigo-500";
  if (normalized.includes("orange")) return "bg-orange-500";
  if (normalized.includes("rose") || normalized.includes("red") || normalized.includes("destructive")) return "bg-destructive";
  if (normalized.includes("accent")) return "bg-accent-foreground";
  if (normalized.includes("teal")) return "bg-teal-500";
  return "bg-primary";
}

export interface KanbanColumnDefinition<T = any> {
  id: string;
  title: string;
  color?: string;
  count?: number;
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
  onDropItem?: (itemId: string, targetColumnId: string) => void;
}

export function FullViewportKanban<T = any>({
  columns,
  className,
  columnWidthClass = "min-w-72 flex-1",
  onDropItem,
}: FullViewportKanbanProps<T>) {
  const [dragOverColId, setDragOverColId] = React.useState<string | null>(null);

  return (
    <div
      className={cn(
        "tab-list flex w-full gap-4 items-stretch flex-1 min-h-144 pb-4 overflow-x-auto no-scrollbar select-none",
        className
      )}
    >
      {columns.map((col) => {
        const isDragOver = dragOverColId === col.id;
        return (
          <div
            key={col.id}
            onDragOver={(e) => {
              if (!onDropItem) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (dragOverColId !== col.id) setDragOverColId(col.id);
            }}
            onDragLeave={() => {
              if (dragOverColId === col.id) setDragOverColId(null);
            }}
            onDrop={(e) => {
              if (!onDropItem) return;
              e.preventDefault();
              setDragOverColId(null);
              const itemId = e.dataTransfer.getData("text/waesy-kanban-id") || e.dataTransfer.getData("text/plain");
              if (itemId) {
                onDropItem(itemId, col.id);
              }
            }}
            className={cn(
              "flex flex-col h-full min-h-144 shrink-0 rounded-2xl bg-muted/50 dark:bg-muted/30 transition-colors overflow-hidden",
              isDragOver && "ring-2 ring-primary/40 bg-primary/5",
              columnWidthClass
            )}
          >
            {/* ── Header da Coluna (Sem truncamento prematuro) ── */}
            <div className="flex items-center justify-between px-4 py-3 bg-transparent shrink-0 gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {col.color && (
                  <span
                    className={cn("size-2 rounded-full shrink-0", getColumnColorClass(col.color))}
                  />
                )}
                <h3 className="text-xs font-bold text-foreground leading-tight break-words line-clamp-2" title={col.title}>
                  {col.title}
                </h3>
                <span className="text-2xs font-mono tabular-nums font-bold text-foreground bg-card px-2 py-0 h-5 inline-flex items-center rounded-md border border-border/60 shrink-0">
                  {col.count ?? col.items.length}
                </span>
              </div>

              {col.headerAction && (
                <div className="shrink-0 flex items-center">{col.headerAction}</div>
              )}
            </div>

            {/* ── Área de Cards com Scroll Interno Independente ── */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-3 pb-3 space-y-3">
              {col.items.map((item, idx) => (
                <React.Fragment key={(item as any)?.id || idx}>
                  {col.renderItem(item, idx)}
                </React.Fragment>
              ))}

              {col.items.length === 0 && (
                <div className="min-h-28 flex flex-col items-center justify-center p-4 text-center rounded-xl border border-dashed border-border/50 bg-transparent text-muted-foreground/70 text-xs gap-1">
                  {col.emptyState || <span>Sem registros</span>}
                </div>
              )}
            </div>

            {/* ── Footer da Coluna (Fixo no rodapé da coluna) ── */}
            {col.footerAction && (
              <div className="p-3 border-t border-border/40 bg-transparent shrink-0">
                {col.footerAction}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
