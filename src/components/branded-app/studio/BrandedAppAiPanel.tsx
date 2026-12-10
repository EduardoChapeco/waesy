/**
 * BrandedAppAiPanel.tsx — Painel Nativo de Composição Rápida do App Studio.
 * Zero acoplamento com OmniEditor / BuilderWixStudioPanels.
 */

import { EmptyState } from "@/components/state/states";

export interface BrandedAppAiPanelProps {
  onOpenSectionPicker: () => void;
  onOpenTemplates: () => void;
}

export function BrandedAppAiPanel({
  onOpenSectionPicker,
  onOpenTemplates,
}: BrandedAppAiPanelProps) {
  return (
    <div className="space-y-4">
      <EmptyState
        title="Compositor Rápido do App"
        description="Aplique templates completos e Vitrines CMS em 1 clique ou insira seções nativas prontas para cada vertical."
        actionLabel="Abrir Catálogo de Seções"
        onAction={onOpenSectionPicker}
      />
      <div className="pt-2">
        <button
          type="button"
          onClick={onOpenTemplates}
          className="w-full h-11 min-h-11 px-4 rounded-xl border border-border bg-background text-xs font-semibold text-foreground hover:bg-muted/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Explorar Templates &amp; Vitrines CMS
        </button>
      </div>
    </div>
  );
}
