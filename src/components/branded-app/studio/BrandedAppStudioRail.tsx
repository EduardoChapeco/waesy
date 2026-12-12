/**
 * BrandedAppStudioRail.tsx — Trilho lateral esquerdo nativo do App Studio.
 * Zero acoplamento com Omni Builder.
 */

import { Link } from "@tanstack/react-router";
import {
  Bot,
  Globe,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search as SearchIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type StudioRailToolId =
  | "design"
  | "sections"
  | "tabs"
  | "media"
  | "seo"
  | "ai"
  | "domain";

export interface BrandedAppStudioRailProps {
  activeTool: StudioRailToolId;
  drawerCollapsed: boolean;
  showSectionPicker: boolean;
  onOpenSectionPicker: () => void;
  onSelectTool: (tool: StudioRailToolId) => void;
  onToggleCollapse: () => void;
}

const STUDIO_TOOLS = [
  { id: "design", label: "Design & Modelos", shortLabel: "Design", icon: Palette },
  { id: "sections", label: "Seções", shortLabel: "Seções", icon: Layers },
  { id: "tabs", label: "Abas", shortLabel: "Abas", icon: LayoutGrid },
  { id: "media", label: "Banco de Mídias", shortLabel: "Mídias", icon: ImageIcon },
  { id: "seo", label: "SEO & Buscas", shortLabel: "SEO", icon: SearchIcon },
  { id: "ai", label: "Compositor", shortLabel: "Atalhos", icon: Bot },
  { id: "domain", label: "Domínio & Config", shortLabel: "Domínio", icon: Globe },
] as const;

export function BrandedAppStudioRail({
  activeTool,
  drawerCollapsed,
  showSectionPicker,
  onOpenSectionPicker,
  onSelectTool,
  onToggleCollapse,
}: BrandedAppStudioRailProps) {
  return (
    <nav
      aria-label="Ferramentas do Studio do App"
      className="waesy-app-studio-rail bg-rail border-b lg:border-b-0 lg:border-r border-sidebar-border px-2 py-2 lg:px-1 lg:py-3 items-center lg:justify-between shrink-0 select-none z-20"
    >
      <div className="flex flex-row lg:flex-col items-center gap-1 lg:w-full">
        <Button
          type="button"
          variant={showSectionPicker && activeTool === "sections" ? "secondary" : "ghost"}
          aria-label="Adicionar Seções do App"
          title="Catálogo Nativo de Seções do App"
          onClick={onOpenSectionPicker}
          className={cn(
            "h-auto min-h-12 px-3 py-2 lg:w-full lg:px-1 rounded-xl flex flex-row lg:flex-col items-center justify-center gap-2 lg:gap-1 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            showSectionPicker && activeTool === "sections"
              ? "bg-primary/10 text-primary border border-primary/40 hover:bg-primary/15"
              : "text-primary hover:bg-rail-hover",
          )}
        >
          <Plus className="size-5 shrink-0" />
          <span className="text-xs font-bold leading-tight text-center">
            <span className="lg:hidden">Adicionar</span>
            <span className="hidden lg:inline">Seções</span>
          </span>
        </Button>

        {STUDIO_TOOLS.map((tool) => {
          const Icon = tool.icon;
          const isSelected = activeTool === tool.id && !drawerCollapsed;
          return (
            <Button
              key={tool.id}
              type="button"
              variant={isSelected ? "secondary" : "ghost"}
              aria-label={tool.label}
              aria-pressed={isSelected}
              onClick={() => onSelectTool(tool.id)}
              className={cn(
                "h-auto min-h-12 px-3 py-2 lg:w-full lg:px-1 rounded-xl flex flex-row lg:flex-col items-center justify-center gap-2 lg:gap-1 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isSelected
                  ? "bg-rail-active text-foreground border border-border/80 hover:bg-rail-active"
                  : "text-muted-foreground hover:text-foreground hover:bg-rail-hover",
              )}
            >
              <Icon className="size-5 shrink-0" />
              <span className="text-xs font-semibold leading-tight text-center">
                <span className="lg:hidden">{tool.label}</span>
                <span className="hidden lg:inline">{tool.shortLabel}</span>
              </span>
            </Button>
          );
        })}
      </div>

      <div className="hidden lg:flex flex-col items-center gap-1 pt-2 border-t border-sidebar-border w-full shrink-0">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={drawerCollapsed ? "Expandir painel lateral" : "Recolher painel lateral"}
          title={drawerCollapsed ? "Expandir painel lateral" : "Recolher painel lateral"}
          className="size-11 min-h-11 min-w-11 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-rail-hover transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {drawerCollapsed ? (
            <PanelLeftOpen className="size-5" />
          ) : (
            <PanelLeftClose className="size-5" />
          )}
        </button>
        <Link
          to="/workspace"
          aria-label="Painel Workspace"
          title="Painel Workspace"
          className="size-11 min-h-11 min-w-11 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-rail-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Home className="size-5" />
        </Link>
      </div>
    </nav>
  );
}
