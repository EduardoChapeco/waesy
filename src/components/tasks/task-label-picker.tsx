import React, { useState } from "react";
import { Check, Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  CARD_COLOR_PRESETS,
  SELECTABLE_CARD_COLORS,
  type CardColorToken,
  type WorkspaceTaskLabel,
} from "@/lib/tasks/card-appearance";
import {
  deleteWorkspaceTaskLabel,
  upsertWorkspaceTaskLabel,
} from "@/services/task-projects-and-inbox.functions";

interface TaskLabelPickerProps {
  storeId: string;
  availableLabels: WorkspaceTaskLabel[];
  selectedLabelIds: string[];
  onToggleLabel: (labelId: string) => void;
  onCatalogUpdated: (nextCatalog: WorkspaceTaskLabel[]) => void;
  disabled?: boolean;
}

export function TaskLabelPicker({
  storeId,
  availableLabels,
  selectedLabelIds,
  onToggleLabel,
  onCatalogUpdated,
  disabled = false,
}: TaskLabelPickerProps) {
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<CardColorToken>("primary");
  const [newPattern, setNewPattern] = useState<"none" | "stripe" | "dots" | "check">("none");
  const [saving, setSaving] = useState(false);

  const filtered = availableLabels.filter((l) =>
    l.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const openEditor = (label?: WorkspaceTaskLabel) => {
    if (label) {
      setEditingId(label.id);
      setNewName(label.name);
      setNewColor(label.color_token);
      setNewPattern(label.pattern || "none");
    } else {
      setEditingId(null);
      setNewName("");
      setNewColor("primary");
      setNewPattern("none");
    }
    setCreating(true);
  };

  const handleSaveLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean || saving) return;
    setSaving(true);
    try {
      const saved = await upsertWorkspaceTaskLabel({
        data: {
          store_id: storeId,
          ...(editingId ? { label_id: editingId } : {}),
          name: clean,
          color_token: newColor,
          pattern: newPattern,
        },
      });
      const exists = availableLabels.some((l) => l.id === saved.id);
      const nextCatalog = exists
        ? availableLabels.map((l) => (l.id === saved.id ? saved : l))
        : [...availableLabels, saved];
      onCatalogUpdated(nextCatalog);
      if (!editingId && !selectedLabelIds.includes(saved.id)) {
        onToggleLabel(saved.id);
      }
      setEditingId(null);
      setNewName("");
      setCreating(false);
      toast.success(`Etiqueta "${saved.name}" salva`);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar etiqueta");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLabel = async (label: WorkspaceTaskLabel) => {
    try {
      await deleteWorkspaceTaskLabel({
        data: { store_id: storeId, label_id: label.id },
      });
      onCatalogUpdated(availableLabels.filter((l) => l.id !== label.id));
      toast.success(`Etiqueta "${label.name}" removida`);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao remover etiqueta");
    }
  };

  return (
    <div className="space-y-3">
      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Buscar etiqueta..."
        aria-label="Buscar etiqueta"
        className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs"
      />

      <div className="space-y-1 max-h-52 overflow-y-auto scrollbar-waesy pr-1">
        {filtered.map((label) => {
          const preset = CARD_COLOR_PRESETS[label.color_token] || CARD_COLOR_PRESETS.primary;
          const active = selectedLabelIds.includes(label.id);
          return (
            <div key={label.id} className="flex items-center gap-1">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleLabel(label.id)}
                aria-pressed={active}
                className={cn(
                  "flex-1 flex items-center justify-between gap-2 px-3 min-h-11 sm:min-h-8 rounded-lg border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  preset.labelPillClass,
                  active && "ring-2 ring-ring",
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className={cn("size-2.5 rounded-full shrink-0", preset.dotClass)} />
                  <span className="truncate">{label.name}</span>
                </span>
                {active && <Check className="size-3.5 shrink-0" />}
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => openEditor(label)}
                aria-label={`Editar etiqueta ${label.name}`}
                className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
              >
                <Pencil className="size-3.5" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => void handleDeleteLabel(label)}
                aria-label={`Excluir etiqueta ${label.name}`}
                className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-3">Nenhuma etiqueta encontrada.</p>
        )}
      </div>

      {creating ? (
        <form onSubmit={handleSaveLabel} className="space-y-3 pt-2 border-t border-border/60">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nome da etiqueta (ex: Externo, Design)"
            autoFocus
            className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs"
          />
          <div className="flex flex-wrap gap-1">
            {SELECTABLE_CARD_COLORS.map((token) => {
              const preset = CARD_COLOR_PRESETS[token];
              const isSelected = newColor === token;
              return (
                <button
                  key={token}
                  type="button"
                  onClick={() => setNewColor(token)}
                  title={preset.label}
                  aria-label={`Cor ${preset.label}`}
                  className={cn(
                    "size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 rounded-md border flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    preset.swatchClass,
                    isSelected && "ring-2 ring-offset-1 ring-ring",
                  )}
                >
                  {isSelected && <Check className="size-3 text-primary-foreground" />}
                </button>
              );
            })}
          </div>
          <div className="space-y-1">
            <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
              Padrão Acessível
            </span>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: "none", label: "Sólido" },
                  { id: "stripe", label: "Listrado" },
                  { id: "dots", label: "Pontos" },
                  { id: "check", label: "Destaque" },
                ] as const
              ).map((pat) => (
                <button
                  key={pat.id}
                  type="button"
                  onClick={() => setNewPattern(pat.id)}
                  className={cn(
                    "h-11 min-h-11 sm:h-7 sm:min-h-0 px-2 rounded-md border text-2xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    newPattern === pat.id
                      ? "border-primary bg-primary/10 text-primary font-semibold"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {pat.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setCreating(false);
                setEditingId(null);
              }}
              className="flex-1 h-11 min-h-11 sm:h-8 sm:min-h-0 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={!newName.trim() || saving}
              className="flex-1 h-11 min-h-11 sm:h-8 sm:min-h-0 text-xs font-semibold gap-1"
            >
              <Tag className="size-3" />
              <span>{editingId ? "Atualizar" : "Salvar"}</span>
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => openEditor()}
          className="w-full h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs font-medium gap-1 cursor-pointer"
        >
          <Plus className="size-3.5" />
          <span>Criar nova etiqueta</span>
        </Button>
      )}
    </div>
  );
}
