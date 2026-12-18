/**
 * BlocksLayoutWrapper.tsx — Wrapper único de seção do App Próprio.
 * Gerencia seleção no Modo Construtor, barra flutuante compacta (nunca estoura 390px),
 * gatilho "+" contextual entre seções e empty state limpo (sem containeritis).
 */

import React from "react";
import { ArrowDown, ArrowUp, Copy, EyeSlash, Plus, Trash } from "@phosphor-icons/react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { BrandedAppSectionMeta } from "@/lib/branded-app-sections-registry";
import type { BrandedAppSectionDTO } from "@/types/branded-app";

export type BuilderQuickAction =
  | "move_up"
  | "move_down"
  | "duplicate"
  | "toggle_active"
  | "delete"
  | "insert_after"
  | "apply_recommended_template"
  | "open_section_picker";

export interface BlocksLayoutWrapperProps {
  section: BrandedAppSectionDTO;
  sectionMeta: BrandedAppSectionMeta;
  isPreview: boolean;
  builderMode: boolean;
  isSelectedInPreview: boolean;
  onBuilderAction?: (action: BuilderQuickAction, sectionId: string) => void;
  children: React.ReactNode | null;
}

export function BlocksLayoutWrapper({
  section,
  sectionMeta,
  isPreview,
  builderMode,
  isSelectedInPreview,
  onBuilderAction,
  children,
}: BlocksLayoutWrapperProps) {
  const resolvedContent =
    children ||
    (isPreview && builderMode ? (
      <section
        data-preview-empty-section="true"
        data-section-type={section.section_type}
        aria-label={section.title || sectionMeta.label}
        className="rounded-2xl border border-border bg-card p-4 flex items-center justify-between gap-3"
      >
        <div className="min-w-0 space-y-1">
          <h2 className="text-sm font-bold text-foreground break-words">
            {section.title || sectionMeta.label}
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {sectionMeta.emptyCtaLabel ||
              "Sem itens publicados nesta fonte — configure no inspetor lateral."}
          </p>
        </div>
        <Badge variant="secondary" className="text-xs shrink-0">
          {sectionMeta.label}
        </Badge>
      </section>
    ) : null);

  if (!resolvedContent) return null;

  return (
    <div
      data-section-id={section.id}
      data-preview-selected={isSelectedInPreview ? "true" : undefined}
      className={cn(
        isPreview && builderMode && "relative cursor-pointer transition-colors",
        isSelectedInPreview
          ? "outline-2 outline-offset-4 outline-primary rounded-2xl"
          : isPreview && builderMode
            ? "hover:outline-1 hover:outline-offset-2 hover:outline-primary/40 rounded-2xl"
            : undefined,
      )}
    >
      {isSelectedInPreview && (
        <div
          className="absolute -top-6 inset-x-1 z-20 flex items-center justify-between gap-1 rounded-full border border-primary/40 bg-card px-2 py-1 max-w-full"
          role="toolbar"
          aria-label="Ações rápidas da seção"
        >
          <span className="px-2 text-2xs font-bold text-primary truncate min-w-0">
            {section.title || sectionMeta.label}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-builder-action="move_up"
              data-builder-section-id={section.id}
              onClick={() => onBuilderAction?.("move_up", section.id)}
              aria-label="Mover seção para cima"
              title="Mover para cima"
              className="size-11 min-h-11 min-w-11 rounded-full hover:bg-muted flex items-center justify-center text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowUp className="size-4" weight="bold" />
            </button>
            <button
              type="button"
              data-builder-action="move_down"
              data-builder-section-id={section.id}
              onClick={() => onBuilderAction?.("move_down", section.id)}
              aria-label="Mover seção para baixo"
              title="Mover para baixo"
              className="size-11 min-h-11 min-w-11 rounded-full hover:bg-muted flex items-center justify-center text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowDown className="size-4" weight="bold" />
            </button>
            <button
              type="button"
              data-builder-action="duplicate"
              data-builder-section-id={section.id}
              onClick={() => onBuilderAction?.("duplicate", section.id)}
              aria-label="Duplicar seção"
              title="Duplicar"
              className="size-11 min-h-11 min-w-11 rounded-full hover:bg-muted flex items-center justify-center text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Copy className="size-4" weight="bold" />
            </button>
            <button
              type="button"
              data-builder-action="toggle_active"
              data-builder-section-id={section.id}
              onClick={() => onBuilderAction?.("toggle_active", section.id)}
              aria-label="Ocultar seção"
              title="Ocultar"
              className="size-11 min-h-11 min-w-11 rounded-full hover:bg-muted flex items-center justify-center text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <EyeSlash className="size-4" weight="bold" />
            </button>
            <button
              type="button"
              data-builder-action="delete"
              data-builder-section-id={section.id}
              onClick={() => onBuilderAction?.("delete", section.id)}
              aria-label="Excluir seção"
              title="Excluir"
              className="size-11 min-h-11 min-w-11 rounded-full hover:bg-destructive/10 flex items-center justify-center text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Trash className="size-4" weight="bold" />
            </button>
          </div>
        </div>
      )}
      {resolvedContent}
      {isSelectedInPreview && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            data-builder-action="insert_after"
            data-builder-section-id={section.id}
            onClick={() => onBuilderAction?.("insert_after", section.id)}
            aria-label="Inserir nova seção abaixo"
            className="h-11 min-h-11 px-4 rounded-full border border-primary/40 bg-card text-primary hover:bg-primary hover:text-primary-foreground text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" weight="bold" />
            <span>Inserir seção aqui</span>
          </button>
        </div>
      )}
    </div>
  );
}
