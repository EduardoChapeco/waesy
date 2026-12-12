/**
 * branded-app-section-picker.tsx — Catálogo Visual Único de Seções Nativas do App Próprio.
 * Zero acoplamento com OmniEditor / BuilderAddPanel3Col.
 */

import { useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import {
  BRANDED_APP_SECTION_CATEGORIES,
  getAllBrandedAppSections,
  type BrandedAppSectionMeta,
} from "@/lib/branded-app-sections-registry";
import { cn } from "@/lib/utils";
import type { BrandedAppSectionCategory, BrandedAppSectionType } from "@/types/branded-app";

export interface BrandedAppSectionPickerProps {
  onSelectSectionType: (type: BrandedAppSectionType) => void;
  onClose?: () => void;
}

export function BrandedAppSectionPicker({
  onSelectSectionType,
  onClose,
}: BrandedAppSectionPickerProps) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<BrandedAppSectionCategory | "all">("all");

  const allSections = useMemo<BrandedAppSectionMeta[]>(() => getAllBrandedAppSections(), []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSections.filter((sec) => {
      if (category !== "all" && sec.category !== category) return false;
      if (!q) return true;
      const hay = `${sec.label} ${sec.description} ${sec.id} ${sec.category}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allSections, category, search]);

  return (
    <div
      data-testid="branded-app-section-picker"
      className="space-y-3 rounded-2xl border border-border bg-card p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-extrabold text-foreground">
            Catálogo de Seções do App ({allSections.length})
          </h3>
        </div>
        {onClose && (
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            aria-label="Fechar catálogo de seções"
            className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </Button>
        )}
      </div>

      <div className="relative">
        <Search className="size-4 text-muted-foreground absolute left-3 top-3.5" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar seção (hero, dock, cardápio, turismo, FAQ...)"
          aria-label="Buscar seção do aplicativo"
          className="h-11 min-h-11 pl-9 rounded-xl text-xs bg-background"
        />
      </div>

      <div className="flex items-center gap-1 flex-wrap">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className={cn(
            "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            category === "all"
              ? "border-primary bg-primary/10 text-primary"
              : "border-border bg-background text-muted-foreground hover:text-foreground",
          )}
        >
          Todas
        </button>
        {BRANDED_APP_SECTION_CATEGORIES.map((cat) => {
          const isActive = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {cat.shortLabel}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Nenhuma seção encontrada"
          description="Ajuste o filtro ou termo de busca para explorar todas as seções nativas."
        />
      ) : (
        <div className="max-h-80 overflow-y-auto divide-y divide-border/60 border border-border rounded-xl bg-background">
          {filtered.map((sec) => (
            <div key={sec.id} className="p-3 flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-foreground break-words">
                    {sec.label}
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {sec.isEditorial ? "Editorial" : "Dados Reais"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2">
                  {sec.description}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => onSelectSectionType(sec.id)}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Inserir</span>
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
