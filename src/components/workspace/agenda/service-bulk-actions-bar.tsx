import { Archive, CheckCircle2, Copy, Download, SlidersHorizontal, Trash2, Users, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface ServiceBulkActionsBarProps {
  selectedCount: number;
  totalFilteredCount: number;
  isAllFilteredSelected: boolean;
  isProcessing: boolean;
  onSelectAllFiltered: () => void;
  onClearSelection: () => void;
  onActivate: () => void;
  onArchive: () => void;
  onDuplicate: () => void;
  onOpenBulkEdit: (initialTab: "fields" | "resources") => void;
  onExportCsv: () => void;
  onDelete: () => void;
}

export function ServiceBulkActionsBar({
  selectedCount,
  totalFilteredCount,
  isAllFilteredSelected,
  isProcessing,
  onSelectAllFiltered,
  onClearSelection,
  onActivate,
  onArchive,
  onDuplicate,
  onOpenBulkEdit,
  onExportCsv,
  onDelete,
}: ServiceBulkActionsBarProps) {
  if (selectedCount <= 0) return null;

  return (
    <div
      role="region"
      aria-label="Ações em lote para serviços selecionados"
      className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/10 p-3 dark:bg-primary/20 animate-in fade-in duration-150"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
          <Badge variant="default" className="font-mono tabular-nums font-bold">
            {selectedCount}
          </Badge>
          <span>
            {selectedCount === 1 ? "serviço selecionado" : "serviços selecionados"}
          </span>
          {!isAllFilteredSelected && totalFilteredCount > selectedCount && (
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={onSelectAllFiltered}
              disabled={isProcessing}
              className="h-auto p-0 text-xs font-bold text-primary focus-visible:ring-2 focus-visible:ring-ring"
            >
              Selecionar todos ({totalFilteredCount})
            </Button>
          )}
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClearSelection}
          disabled={isProcessing}
          className="h-11 min-h-11 sm:h-8 sm:min-h-0 gap-2 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" />
          Limpar seleção
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isProcessing}
          onClick={onActivate}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 flex-1 sm:flex-none justify-center gap-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CheckCircle2 className="size-3.5 text-success shrink-0" />
          Ativar
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isProcessing}
          onClick={onArchive}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 flex-1 sm:flex-none justify-center gap-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Archive className="size-3.5 text-muted-foreground shrink-0" />
          Arquivar
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isProcessing}
          onClick={onDuplicate}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 flex-1 sm:flex-none justify-center gap-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Copy className="size-3.5 shrink-0" />
          Duplicar
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isProcessing}
          onClick={() => onOpenBulkEdit("fields")}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 flex-1 sm:flex-none justify-center gap-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
        >
          <SlidersHorizontal className="size-3.5 shrink-0" />
          Editar em lote
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isProcessing}
          onClick={() => onOpenBulkEdit("resources")}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 flex-1 sm:flex-none justify-center gap-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Users className="size-3.5 shrink-0" />
          Vincular equipe
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isProcessing}
          onClick={onExportCsv}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 flex-1 sm:flex-none justify-center gap-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Download className="size-3.5 shrink-0" />
          Exportar CSV
        </Button>

        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={isProcessing}
          onClick={onDelete}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 flex-1 sm:flex-none justify-center gap-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Trash2 className="size-3.5 shrink-0" />
          Excluir
        </Button>
      </div>
    </div>
  );
}
