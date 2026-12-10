import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { ImageUpload } from "@/components/ui/image-upload";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getAllBrandedAppSections,
  getBrandedAppSectionMeta,
} from "@/lib/branded-app-sections-registry";
import { cn } from "@/lib/utils";
import type {
  AppNavTabConfig,
  AppSectionLayoutMode,
  AppSectionSourceType,
  BrandedAppCustomCard,
  BrandedAppSectionDTO,
  BrandedAppSectionScheduleConfig,
  BrandedAppSectionStyleConfig,
  BrandedAppSectionType,
} from "@/types/branded-app";

export interface BrandedAppSectionInspectorProps {
  section: BrandedAppSectionDTO;
  sectionIndex: number;
  totalSections: number;
  storeSlug: string;
  cityTargetingEnabled: boolean;
  navigationTabs: AppNavTabConfig[];
  sectionTypeOptions?: Array<{ value: BrandedAppSectionType; label: string }>;
  layoutModeOptions: Array<{ value: AppSectionLayoutMode; label: string }>;
  categories: any[];
  collections: any[];
  forms: any[];
  resolveDefaultSourceForSectionType: (
    sectionType: BrandedAppSectionType,
    fallback: AppSectionSourceType,
  ) => AppSectionSourceType;
  onUpdateSection: (updater: (prev: BrandedAppSectionDTO) => BrandedAppSectionDTO) => void;
  onSelectPreviewTab: (tabId: string) => void;
  onOpenMediaLibrary?: () => void;
  onMove: (delta: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onClose: () => void;
}

type InspectorTabId = "content" | "style" | "rules";

export function BrandedAppSectionInspector({
  section,
  sectionIndex,
  totalSections,
  cityTargetingEnabled,
  navigationTabs,
  sectionTypeOptions,
  layoutModeOptions,
  categories,
  collections,
  forms,
  resolveDefaultSourceForSectionType,
  onUpdateSection,
  onSelectPreviewTab,
  onOpenMediaLibrary,
  onMove,
  onDuplicate,
  onRemove,
  onClose,
}: BrandedAppSectionInspectorProps) {
  const [inspectorTab, setInspectorTab] = useState<InspectorTabId>("content");

  const meta = getBrandedAppSectionMeta(section.section_type);
  const resolvedTypeOptions =
    sectionTypeOptions && sectionTypeOptions.length > 0
      ? sectionTypeOptions
      : getAllBrandedAppSections().map((s) => ({ value: s.id, label: s.label }));

  const updateConfig = (patch: Record<string, unknown>) => {
    onUpdateSection((prev) => ({
      ...prev,
      config: { ...(prev.config || {}), ...patch },
    }));
  };

  const styleCfg: BrandedAppSectionStyleConfig = {
    ...(meta.defaultStyle || {}),
    ...((section.config?.style as BrandedAppSectionStyleConfig | undefined) || {}),
  };

  const visibilityCfg: BrandedAppSectionScheduleConfig = {
    show_on_mobile: true,
    show_on_desktop: true,
    ...((section.config?.visibility as BrandedAppSectionScheduleConfig | undefined) || {}),
  };

  const updateStyle = (patch: Partial<BrandedAppSectionStyleConfig>) => {
    updateConfig({ style: { ...styleCfg, ...patch } });
  };

  const updateVisibility = (patch: Partial<BrandedAppSectionScheduleConfig>) => {
    updateConfig({ visibility: { ...visibilityCfg, ...patch } });
  };

  const cards: BrandedAppCustomCard[] = Array.isArray(section.config?.cards)
    ? section.config.cards
    : [];

  return (
    <div
      data-testid="branded-app-section-inspector"
      className="flex flex-col h-full min-h-0 bg-card text-foreground"
    >
      {/* Cabeçalho Fixo do Inspetor Dedicado */}
      <div className="sticky top-0 z-10 bg-card border-b border-border/70 px-4 py-3 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="size-4 text-primary shrink-0" />
            <h2 className="text-sm font-bold text-foreground truncate">
              Inspetor #{sectionIndex + 1}
            </h2>
            <Badge variant={section.is_active ? "secondary" : "outline"} className="text-2xs shrink-0">
              {section.is_active ? "Ativa" : "Oculta"}
            </Badge>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            aria-label="Fechar inspetor"
            className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* Barra de Ações Rápidas da Seção */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              aria-label={section.is_active ? "Ocultar seção" : "Exibir seção"}
              onClick={() => onUpdateSection((prev) => ({ ...prev, is_active: !prev.is_active }))}
              className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {section.is_active ? <Eye className="size-4 text-primary" /> : <EyeOff className="size-4 text-muted-foreground" />}
              <span>{section.is_active ? "Visível" : "Oculta"}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-label="Duplicar seção"
              title="Duplicar seção"
              onClick={onDuplicate}
              className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Copy className="size-4" />
            </Button>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              aria-label="Mover seção para cima"
              disabled={sectionIndex === 0}
              onClick={() => onMove(-1)}
              className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowUp className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-label="Mover seção para baixo"
              disabled={sectionIndex >= totalSections - 1}
              onClick={() => onMove(1)}
              className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowDown className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-label="Remover seção"
              onClick={onRemove}
              className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>
        {/* Abas do Inspetor Unificado: Conteúdo | Estilo & Layout | Regras & Visibilidade */}
        <div
          role="tablist"
          aria-label="Abas de configuração da seção"
          className="flex items-center gap-1 rounded-xl bg-muted/60 p-1"
        >
          {(
            [
              { id: "content", label: "Conteúdo" },
              { id: "style", label: "Estilo" },
              { id: "rules", label: "Regras" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={inspectorTab === tab.id}
              onClick={() => setInspectorTab(tab.id)}
              className={cn(
                "flex-1 h-11 min-h-11 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                inspectorTab === tab.id
                  ? "bg-background text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Corpo Rolável do Inspetor */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-12">
        {inspectorTab === "style" && (
          <div className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Formato de Layout</Label>
              <Select
                value={section.layout_mode}
                onValueChange={(val) =>
                  onUpdateSection((prev) => ({
                    ...prev,
                    layout_mode: val as AppSectionLayoutMode,
                  }))
                }
              >
                <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {layoutModeOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Proporção Mídia</Label>
                <Select
                  value={styleCfg.aspectRatio || "4:3"}
                  onValueChange={(val) =>
                    updateStyle({
                      aspectRatio: val as BrandedAppSectionStyleConfig["aspectRatio"],
                    })
                  }
                >
                  <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="16:9">16:9 (Banner)</SelectItem>
                    <SelectItem value="4:3">4:3 (Padrão)</SelectItem>
                    <SelectItem value="1:1">1:1 (Quadrado)</SelectItem>
                    <SelectItem value="4:5">4:5 (Vertical)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Espaçamento</Label>
                <Select
                  value={styleCfg.spacing || "default"}
                  onValueChange={(val) =>
                    updateStyle({
                      spacing: val as BrandedAppSectionStyleConfig["spacing"],
                    })
                  }
                >
                  <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="compact">Compacto</SelectItem>
                    <SelectItem value="default">Padrão</SelectItem>
                    <SelectItem value="spacious">Amplo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Superfície</Label>
                <Select
                  value={styleCfg.surface || "clean"}
                  onValueChange={(val) =>
                    updateStyle({
                      surface: val as BrandedAppSectionStyleConfig["surface"],
                    })
                  }
                >
                  <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="clean">Clean (Borda sutil)</SelectItem>
                    <SelectItem value="flat">Plana (Sem borda)</SelectItem>
                    <SelectItem value="elevated">Destacada</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Cantos</Label>
                <Select
                  value={styleCfg.radius || "xl"}
                  onValueChange={(val) =>
                    updateStyle({
                      radius: val as BrandedAppSectionStyleConfig["radius"],
                    })
                  }
                >
                  <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Reto</SelectItem>
                    <SelectItem value="md">Suave (8px)</SelectItem>
                    <SelectItem value="xl">Elegante (12px)</SelectItem>
                    <SelectItem value="2xl">Arredondado (16px)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Colunas (Mobile)</Label>
                <Select
                  value={String(styleCfg.columnsMobile || 2)}
                  onValueChange={(val) =>
                    updateStyle({
                      columnsMobile: (Number(val) === 1 ? 1 : 2) as 1 | 2,
                    })
                  }
                >
                  <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 coluna</SelectItem>
                    <SelectItem value="2">2 colunas</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Colunas (Desktop)</Label>
                <Select
                  value={String(styleCfg.columnsDesktop || 2)}
                  onValueChange={(val) =>
                    updateStyle({
                      columnsDesktop: (Number(val) === 1 ? 1 : 2) as 1 | 2,
                    })
                  }
                >
                  <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 coluna</SelectItem>
                    <SelectItem value="2">2 colunas</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-3">
              <span className="text-xs font-semibold text-foreground">
                Exibir cabeçalho da seção
              </span>
              <Switch
                checked={styleCfg.showHeader !== false}
                onCheckedChange={(v) => updateStyle({ showHeader: v })}
              />
            </div>
          </div>
        )}

        {inspectorTab === "rules" && (
          <div className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Aba / Página de Destino</Label>
              <Select
                value={section.tab_id || "home"}
                onValueChange={(val) => {
                  onUpdateSection((prev) => ({ ...prev, tab_id: val }));
                  onSelectPreviewTab(val);
                }}
              >
                <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {navigationTabs.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-background p-3">
              <div className="flex items-center justify-between gap-3 py-1">
                <span className="text-xs font-semibold text-foreground">Exibir no Celular</span>
                <Switch
                  checked={visibilityCfg.show_on_mobile !== false}
                  onCheckedChange={(v) => updateVisibility({ show_on_mobile: v })}
                />
              </div>
              <div className="flex items-center justify-between gap-3 py-1 border-t border-border/60">
                <span className="text-xs font-semibold text-foreground">Exibir no Desktop</span>
                <Switch
                  checked={visibilityCfg.show_on_desktop !== false}
                  onCheckedChange={(v) => updateVisibility({ show_on_desktop: v })}
                />
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-border bg-background p-3">
              <p className="text-xs font-bold text-foreground">Agendamento Temporal (Opcional)</p>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Início da Exibição</Label>
                <Input
                  type="datetime-local"
                  value={visibilityCfg.starts_at ? String(visibilityCfg.starts_at).slice(0, 16) : ""}
                  onChange={(e) =>
                    updateVisibility({
                      starts_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                    })
                  }
                  className="h-11 min-h-11 rounded-xl text-xs bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Fim da Exibição</Label>
                <Input
                  type="datetime-local"
                  value={visibilityCfg.ends_at ? String(visibilityCfg.ends_at).slice(0, 16) : ""}
                  onChange={(e) =>
                    updateVisibility({
                      ends_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                    })
                  }
                  className="h-11 min-h-11 rounded-xl text-xs bg-background"
                />
              </div>
            </div>

            {cityTargetingEnabled && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Filtro de Cidade Alvo</Label>
                <Input
                  value={section.city_filter || ""}
                  onChange={(e) =>
                    onUpdateSection((prev) => ({
                      ...prev,
                      city_filter: e.target.value || null,
                    }))
                  }
                  placeholder="Ex: Chapecó, Floripa"
                  className="h-11 min-h-11 rounded-xl text-xs bg-background"
                />
              </div>
            )}
          </div>
        )}

        {inspectorTab === "content" && (
        <>
        <div className="space-y-3 pb-4 border-b border-border/60">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Título da Seção</Label>
            <Input
              value={section.title || ""}
              onChange={(e) => onUpdateSection((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Nome exibido no app"
              className="h-11 min-h-11 rounded-xl text-xs bg-background"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Tipo Nativo</Label>
              <Select
                value={section.section_type}
                onValueChange={(val) => {
                  const nextType = val as BrandedAppSectionType;
                  onUpdateSection((prev) => ({
                    ...prev,
                    section_type: nextType,
                    source_type: resolveDefaultSourceForSectionType(nextType, prev.source_type),
                    source_id: null,
                  }));
                }}
              >
                <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {resolvedTypeOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Origem dos Dados</Label>
              <Select
                value={section.source_type}
                onValueChange={(val) =>
                  onUpdateSection((prev) => ({
                    ...prev,
                    source_type: val as AppSectionSourceType,
                    source_id: null,
                  }))
                }
              >
                <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todo o Catálogo</SelectItem>
                  <SelectItem value="featured">Destaques</SelectItem>
                  <SelectItem value="offers">Em Oferta</SelectItem>
                  <SelectItem value="category">Categoria</SelectItem>
                  <SelectItem value="collection">Coleção</SelectItem>
                  <SelectItem value="services">Serviços</SelectItem>
                  <SelectItem value="tourism">Turismo</SelectItem>
                  <SelectItem value="events">Eventos</SelectItem>
                  <SelectItem value="classifieds">Portfólio</SelectItem>
                  <SelectItem value="form">Formulário</SelectItem>
                  <SelectItem value="api_quoter">Buscador OTA</SelectItem>
                  <SelectItem value="corporate_cta">Corporativo</SelectItem>
                  <SelectItem value="jobs">Vagas</SelectItem>
                  <SelectItem value="news">Notícias / Blog</SelectItem>
                  <SelectItem value="magazine">Revista</SelectItem>
                  <SelectItem value="reviews">Avaliações</SelectItem>
                  <SelectItem value="custom">Conteúdo Editorial</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Limite de Itens</Label>
            <Select
              value={String(section.items_limit || 12)}
              onValueChange={(val) =>
                onUpdateSection((prev) => ({ ...prev, items_limit: Number(val) || 12 }))
              }
            >
              <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[4, 6, 8, 10, 12, 16, 24, 36].map((qty) => (
                  <SelectItem key={qty} value={String(qty)}>
                    {qty} itens
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {section.source_type === "category" && (
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Categoria</Label>
              <Select
                value={section.source_id || ""}
                onValueChange={(val) => onUpdateSection((prev) => ({ ...prev, source_id: val }))}
              >
                <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                  <SelectValue placeholder="Escolha a categoria" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {section.source_type === "collection" && (
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Coleção</Label>
              <Select
                value={section.source_id || ""}
                onValueChange={(val) => onUpdateSection((prev) => ({ ...prev, source_id: val }))}
              >
                <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                  <SelectValue placeholder="Escolha a coleção" />
                </SelectTrigger>
                <SelectContent>
                  {collections.map((col: any) => (
                    <SelectItem key={col.id} value={col.id}>
                      {col.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {(section.source_type === "form" ||
            section.section_type === "lead_form" ||
            section.section_type === "survey_form") && (
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Formulário</Label>
              <Select
                value={section.source_id || ""}
                onValueChange={(val) => onUpdateSection((prev) => ({ ...prev, source_id: val }))}
              >
                <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                  <SelectValue placeholder="Escolha um formulário" />
                </SelectTrigger>
                <SelectContent>
                  {forms.map((f: any) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

        </div>

        {/* Mídia / Capa da Seção via Bucket store-assets */}
        {meta.supportsMedia && (
          <div className="space-y-2 pb-4 border-b border-border/60">
            <ImageUpload
              value={String(section.config?.coverUrl || section.config?.imageUrl || "")}
              onChange={(url) =>
                updateConfig({ coverUrl: url || undefined, imageUrl: url || undefined })
              }
              bucket="store-assets"
              aspectPreset="banner"
              label="Imagem ou Capa da Seção"
            />
            {onOpenMediaLibrary && (
              <Button
                type="button"
                variant="outline"
                onClick={onOpenMediaLibrary}
                className="w-full h-11 min-h-11 rounded-xl text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Escolher da Biblioteca de Mídias
              </Button>
            )}
          </div>
        )}

        {/* Editor Editorial / Cards / CTA para qualquer seção suportada */}
        {(meta.supportsCards || meta.supportsCta || meta.isEditorial) && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Selo / Badge (Opcional)</Label>
                <Input
                  value={String(section.config?.badge || "")}
                  onChange={(e) => updateConfig({ badge: e.target.value || undefined })}
                  placeholder="Ex: Destaque, Novo"
                  className="h-11 min-h-11 rounded-xl text-xs bg-background"
                />
              </div>
              {meta.supportsCta && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Texto do Botão (CTA)</Label>
                  <Input
                    value={String(section.config?.ctaLabel || "")}
                    onChange={(e) => updateConfig({ ctaLabel: e.target.value || undefined })}
                    placeholder="Ex: Saiba Mais"
                    className="h-11 min-h-11 rounded-xl text-xs bg-background"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Subtítulo / Texto</Label>
              <Textarea
                value={String(section.config?.subtitle || "")}
                onChange={(e) => updateConfig({ subtitle: e.target.value || undefined })}
                placeholder="Mensagem editorial ou resumo do bloco"
                rows={2}
                className="rounded-xl text-xs bg-background"
              />
            </div>

            {meta.supportsCta && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Link do Botão (Opcional)</Label>
                <Input
                  value={String(section.config?.ctaUrl || "")}
                  onChange={(e) => updateConfig({ ctaUrl: e.target.value || undefined })}
                  placeholder="https://... ou /app/..."
                  className="h-11 min-h-11 rounded-xl text-xs bg-background"
                />
              </div>
            )}

            {meta.supportsCards && (
              <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                Cards ({cards.length})
              </span>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  updateConfig({
                    cards: [
                      ...cards,
                      {
                        id: `card-${Date.now()}`,
                        title: `Destaque ${cards.length + 1}`,
                        subtitle: null,
                        tag: null,
                        imageUrl: null,
                        linkUrl: null,
                      },
                    ],
                  })
                }
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Novo Card</span>
              </Button>
            </div>

            {cards.map((card, cardIdx) => (
              <div
                key={card.id || cardIdx}
                className="space-y-2 pt-3 border-t border-border/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Card #{cardIdx + 1}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`Remover card ${cardIdx + 1}`}
                    onClick={() =>
                      updateConfig({
                        cards: cards.filter((_, i) => i !== cardIdx),
                      })
                    }
                    className="size-11 min-h-11 min-w-11 p-0 text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    value={card.title || ""}
                    onChange={(e) =>
                      updateConfig({
                        cards: cards.map((c, i) =>
                          i === cardIdx ? { ...c, title: e.target.value } : c,
                        ),
                      })
                    }
                    placeholder="Título do card"
                    className="h-11 min-h-11 rounded-xl text-xs font-semibold bg-background"
                  />
                  <Input
                    value={card.tag || ""}
                    onChange={(e) =>
                      updateConfig({
                        cards: cards.map((c, i) =>
                          i === cardIdx ? { ...c, tag: e.target.value || null } : c,
                        ),
                      })
                    }
                    placeholder="Selo (opcional)"
                    className="h-11 min-h-11 rounded-xl text-xs bg-background"
                  />
                </div>
                <Input
                  value={card.subtitle || ""}
                  onChange={(e) =>
                    updateConfig({
                      cards: cards.map((c, i) =>
                        i === cardIdx ? { ...c, subtitle: e.target.value || null } : c,
                      ),
                    })
                  }
                  placeholder="Descrição curta"
                  className="h-11 min-h-11 rounded-xl text-xs bg-background"
                />
                <Input
                  value={card.linkUrl || ""}
                  onChange={(e) =>
                    updateConfig({
                      cards: cards.map((c, i) =>
                        i === cardIdx ? { ...c, linkUrl: e.target.value || null } : c,
                      ),
                    })
                  }
                  placeholder="Link do card (https://...)"
                  className="h-11 min-h-11 rounded-xl text-xs bg-background"
                />
                <ImageUpload
                  value={card.imageUrl || ""}
                  onChange={(url) =>
                    updateConfig({
                      cards: cards.map((c, i) =>
                        i === cardIdx ? { ...c, imageUrl: url || null } : c,
                      ),
                    })
                  }
                  bucket="store-assets"
                  aspectPreset="banner"
                  label="Imagem do Card"
                />
              </div>
            ))}
              </>
            )}
          </div>
        )}

        {/* Editor de Zona do Ad Server Editorial */}
        {section.section_type === "editorial_ad_banner" && (
          <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-4">
            <Label className="text-xs font-semibold">Zona de Anúncio (Ad Server)</Label>
            <select
              aria-label="Zona de Anúncio"
              value={String(section.config?.adZone || "portal_top_billboard")}
              onChange={(e) => updateConfig({ adZone: e.target.value })}
              className="h-11 min-h-11 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground"
            >
              <option value="portal_top_billboard">Superbanner Topo</option>
              <option value="breaking_rail_card">Destaque Giro Rápido</option>
              <option value="feed_in_stream">Patrocinado no Feed</option>
              <option value="sidebar_sticky">Mídia Lateral</option>
              <option value="article_inline_mid">Publicidade no Texto</option>
              <option value="article_footer_cta">Rodapé Comercial</option>
              <option value="builder_custom_slot">Espaço Promocional Livre</option>
            </select>
          </div>
        )}

        {/* Editor de Seções da Revista Digital & Assinaturas */}
        {(section.section_type === "magazine_issues_rail" ||
          section.section_type === "magazine_subscription_cta" ||
          section.section_type === "magazine_next_issue_promo") && (
          <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Subtítulo / Chamada Editorial</Label>
              <Input
                value={String(section.config?.subtitle || "")}
                onChange={(e) => updateConfig({ subtitle: e.target.value || undefined })}
                placeholder={
                  section.section_type === "magazine_next_issue_promo"
                    ? "Confira os destaques que chegam na próxima edição mensal"
                    : section.section_type === "magazine_subscription_cta"
                      ? "Assine e desbloqueie a revista digital e reportagens especiais"
                      : "Leia as edições mensais em formato de revista digital"
                }
                className="h-11 min-h-11 rounded-xl text-xs bg-background"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Texto do Botão (CTA)</Label>
              <Input
                value={String(section.config?.ctaLabel || "")}
                onChange={(e) => updateConfig({ ctaLabel: e.target.value || undefined })}
                placeholder={
                  section.section_type === "magazine_next_issue_promo"
                    ? "Clique aqui e conheça"
                    : section.section_type === "magazine_subscription_cta"
                      ? "Assinar Agora"
                      : "Ler Edição"
                }
                className="h-11 min-h-11 rounded-xl text-xs bg-background"
              />
            </div>
            {section.section_type === "magazine_next_issue_promo" && (
              <>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Data Prevista (Opcional — sobrescreve a edição)</Label>
                  <Input
                    value={String(section.config?.releaseDateLabel || "")}
                    onChange={(e) => updateConfig({ releaseDateLabel: e.target.value || undefined })}
                    placeholder="Ex: Lançamento dia 01 do próximo mês"
                    className="h-11 min-h-11 rounded-xl text-xs bg-background"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Link do Botão (Opcional)</Label>
                  <Input
                    value={String(section.config?.ctaUrl || "")}
                    onChange={(e) => updateConfig({ ctaUrl: e.target.value || undefined })}
                    placeholder="Deixe vazio para abrir a aba da Revista"
                    className="h-11 min-h-11 rounded-xl text-xs bg-background"
                  />
                </div>
                <ImageUpload
                  value={String(section.config?.coverUrl || "")}
                  onChange={(url) => updateConfig({ coverUrl: url || undefined })}
                  bucket="store-assets"
                  aspectPreset="banner"
                  label="Capa / Banner de Pré-lançamento (Opcional)"
                />
              </>
            )}
          </div>
        )}

        {/* Editor de CTA Oficial / Corporativo */}
        {(section.section_type === "custom_domain_cta" ||
          section.section_type === "corporate_travel_cta") && (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Descrição do Chamado</Label>
              <Input
                value={String(section.config?.subtitle || "")}
                onChange={(e) => updateConfig({ subtitle: e.target.value || undefined })}
                placeholder="Subtítulo exibido ao cliente"
                className="h-11 min-h-11 rounded-xl text-xs bg-background"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Rótulo do Botão</Label>
              <Input
                value={String(section.config?.ctaLabel || "")}
                onChange={(e) => updateConfig({ ctaLabel: e.target.value || undefined })}
                placeholder={
                  section.section_type === "custom_domain_cta"
                    ? "Acessar Minha Área"
                    : "Acessar Viagens Corporativas"
                }
                className="h-11 min-h-11 rounded-xl text-xs bg-background"
              />
            </div>
            {section.section_type === "corporate_travel_cta" && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Link Externo Corporativo</Label>
                <Input
                  value={String(section.config?.ctaUrl || "")}
                  onChange={(e) => updateConfig({ ctaUrl: e.target.value || undefined })}
                  placeholder="https://portal.suaempresa.com.br"
                  className="h-11 min-h-11 rounded-xl text-xs bg-background"
                />
              </div>
            )}
          </div>
        )}
        </>
        )}
      </div>
    </div>
  );
}
