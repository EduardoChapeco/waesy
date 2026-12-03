import { useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import {
  BLOCK_TO_WIX_CATEGORY,
  WIX_CATEGORY_CONFIG,
  getVisibleBuilderBlocks,
  type WixBlockCategory,
} from "@/components/builder/registry";
import type { SiteBuilderBlockDefinition } from "@/components/builder/types";
import { isBrandedAppSafeOmniBlock } from "@/lib/branded-app-links";
import { cn } from "@/lib/utils";

export interface BrandedAppOmniBlockPickerProps {
  onSelectBlock: (block: SiteBuilderBlockDefinition) => void;
  onClose?: () => void;
}

export function BrandedAppOmniBlockPicker({
  onSelectBlock,
  onClose,
}: BrandedAppOmniBlockPickerProps) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<WixBlockCategory>("all");

  const safeBlocks = useMemo(
    () => getVisibleBuilderBlocks().filter((blk) => isBrandedAppSafeOmniBlock(blk.id)),
    [],
  );

  const availableCategories = useMemo(() => {
    const present = new Set<WixBlockCategory>(["all"]);
    for (const blk of safeBlocks) {
      const mapped = BLOCK_TO_WIX_CATEGORY[blk.id];
      if (mapped) present.add(mapped);
    }
    return WIX_CATEGORY_CONFIG.filter((c) => present.has(c.id));
  }, [safeBlocks]);

  const filteredBlocks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return safeBlocks.filter((blk) => {
      const blkCategory = BLOCK_TO_WIX_CATEGORY[blk.id] || "hero";
      if (category !== "all" && blkCategory !== category) return false;
      if (!q) return true;
      const hay = `${blk.name} ${blk.id} ${blk.description} ${blk.category}`.toLowerCase();
      return hay.includes(q);
    });
  }, [safeBlocks, search, category]);

  return (
    <div
      data-testid="branded-app-omni-block-picker"
      className="space-y-3 pt-3 border-t border-border/70"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-bold text-foreground">
            Catálogo Omni ({safeBlocks.length})
          </h3>
        </div>
        {onClose && (
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            aria-label="Fechar catálogo de blocos"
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
          placeholder="Buscar bloco (hero, agenda, FAQ, galeria...)"
          aria-label="Buscar bloco do Omni Builder"
          className="h-11 min-h-11 pl-9 rounded-xl text-xs bg-background"
        />
      </div>

      <div className="flex items-center gap-1 flex-wrap">
        {availableCategories.map((cat) => {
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
              {cat.label}
            </button>
          );
        })}
      </div>

      {filteredBlocks.length === 0 ? (
        <EmptyState
          title="Nenhum bloco encontrado"
          description="Ajuste o filtro ou termo de busca para ver os blocos compatíveis."
        />
      ) : (
        <div className="max-h-72 overflow-y-auto divide-y divide-border/60 border border-border rounded-xl bg-background">
          {filteredBlocks.map((blk) => (
            <div
              key={blk.id}
              className="p-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-foreground break-words">
                    {blk.name}
                  </span>
                  <Badge variant="outline" className="text-2xs">
                    {blk.category}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2">
                  {blk.description}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => onSelectBlock(blk)}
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
