/**
 * branded-app-chrome-inspector.tsx — Inspetor Dedicado de Cabeçalho e Barra Inferior do App.
 * Abre à direita quando o usuário clica diretamente no Header ou na Bottom Bar no Modo Construtor.
 */

import React from "react";
import { Check, LayoutTemplate, PanelBottom, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ImageUpload, type AppIconBundleUrls } from "@/components/ui/image-upload";
import {
  APP_BOTTOM_NAV_STYLE_OPTIONS,
  APP_HEADER_STYLE_OPTIONS,
} from "@/lib/branded-app-studio-themes";
import { cn } from "@/lib/utils";
import type {
  AppBottomNavStyle,
  AppHeaderStyle,
  AppNavTabConfig,
  BrandedAppChromeOverrides,
} from "@/types/branded-app";

export interface BrandedAppChromeInspectorProps {
  target: "header" | "bottom_nav";
  appName: string;
  shortName: string;
  logoSquareUrl: string | null;
  coverUrl: string | null;
  headerStyle: AppHeaderStyle;
  bottomNavStyle: AppBottomNavStyle;
  chromeOverrides?: BrandedAppChromeOverrides;
  navigationTabs: AppNavTabConfig[];
  onAppNameChange: (val: string) => void;
  onShortNameChange: (val: string) => void;
  onLogoChange: (url: string | null) => void;
  onIconBundleUploaded: (urls: AppIconBundleUrls) => void;
  onCoverChange: (url: string | null) => void;
  onHeaderStyleChange: (val: AppHeaderStyle) => void;
  onBottomNavStyleChange: (val: AppBottomNavStyle) => void;
  onChromeOverridesChange?: (patch: Partial<BrandedAppChromeOverrides>) => void;
  onToggleTabInBottomNav: (tabId: string, show: boolean) => void;
  onOpenFullTabsPanel: () => void;
  onOpenIdentityPanel: () => void;
  onClose: () => void;
}

export function BrandedAppChromeInspector({
  target,
  appName,
  shortName,
  logoSquareUrl,
  coverUrl,
  headerStyle,
  bottomNavStyle,
  chromeOverrides,
  navigationTabs,
  onAppNameChange,
  onShortNameChange,
  onLogoChange,
  onIconBundleUploaded,
  onCoverChange,
  onHeaderStyleChange,
  onBottomNavStyleChange,
  onChromeOverridesChange,
  onToggleTabInBottomNav,
  onOpenFullTabsPanel,
  onOpenIdentityPanel,
  onClose,
}: BrandedAppChromeInspectorProps) {
  return (
    <div
      data-testid="branded-app-chrome-inspector"
      className="flex flex-col h-full min-h-0 bg-card text-foreground"
    >
      <div className="sticky top-0 z-10 bg-card border-b border-border/70 px-4 py-3 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {target === "header" ? (
            <LayoutTemplate className="size-4 text-primary shrink-0" />
          ) : (
            <PanelBottom className="size-4 text-primary shrink-0" />
          )}
          <h2 className="text-sm font-bold text-foreground truncate">
            {target === "header" ? "Cabeçalho do App" : "Barra Inferior"}
          </h2>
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

      <div className="flex-1 overflow-y-auto p-4 space-y-5 pb-12">
        {target === "header" ? (
          <>
            <section className="space-y-2">
              <Label className="text-xs font-semibold">Estilo do Cabeçalho</Label>
              <div className="grid grid-cols-1 gap-2">
                {APP_HEADER_STYLE_OPTIONS.map((opt) => {
                  const selected = headerStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onHeaderStyleChange(opt.id)}
                      className={cn(
                        "p-3 rounded-xl border text-left flex items-start justify-between gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected
                          ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                          : "border-border bg-background hover:bg-muted/40",
                      )}
                    >
                      <div className="space-y-1 min-w-0">
                        <span className="text-xs font-bold text-foreground block">{opt.label}</span>
                        <span className="text-xs text-muted-foreground block leading-relaxed">
                          {opt.description}
                        </span>
                      </div>
                      {selected && <Check className="size-4 text-primary shrink-0 mt-1" />}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3 pt-3 border-t border-border/60">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Nome Exibido no App</Label>
                <Input
                  value={appName}
                  onChange={(e) => onAppNameChange(e.target.value)}
                  className="h-11 min-h-11 rounded-xl text-xs bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Nome no Ícone (Tela Inicial)</Label>
                <Input
                  value={shortName}
                  maxLength={16}
                  onChange={(e) => onShortNameChange(e.target.value)}
                  className="h-11 min-h-11 rounded-xl text-xs bg-background"
                />
              </div>
              {onChromeOverridesChange && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Saudação / Chamada de Topo</Label>
                    <Input
                      value={chromeOverrides?.greetingText || ""}
                      onChange={(e) =>
                        onChromeOverridesChange({ greetingText: e.target.value || null })
                      }
                      placeholder="Ex: Olá! Para onde vamos hoje?"
                      className="h-11 min-h-11 rounded-xl text-xs bg-background"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Título Editorial / Busca</Label>
                    <Input
                      value={chromeOverrides?.titleText || ""}
                      onChange={(e) =>
                        onChromeOverridesChange({ titleText: e.target.value || null })
                      }
                      placeholder="Ex: Pesquise ou nome da marca"
                      className="h-11 min-h-11 rounded-xl text-xs bg-background"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Subtítulo / Bio Curta</Label>
                    <Input
                      value={chromeOverrides?.taglineText || ""}
                      onChange={(e) =>
                        onChromeOverridesChange({ taglineText: e.target.value || null })
                      }
                      placeholder="Ex: Pacotes, roteiros e atendimento consultivo"
                      className="h-11 min-h-11 rounded-xl text-xs bg-background"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Texto do Botão Principal (CTA)</Label>
                    <Input
                      value={chromeOverrides?.primaryCtaLabel || ""}
                      onChange={(e) =>
                        onChromeOverridesChange({ primaryCtaLabel: e.target.value || null })
                      }
                      placeholder="Ex: Cotar Agora, Agendar, Explorar"
                      className="h-11 min-h-11 rounded-xl text-xs bg-background"
                    />
                  </div>
                  <div className="divide-y divide-border/60 rounded-xl border border-border bg-background px-3">
                    <div className="py-3 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Botão de Busca no Cabeçalho
                      </span>
                      <Switch
                        checked={chromeOverrides?.showSearchTrigger === true}
                        onCheckedChange={(v) =>
                          onChromeOverridesChange({ showSearchTrigger: v })
                        }
                      />
                    </div>
                    <div className="py-3 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Botão Compartilhar
                      </span>
                      <Switch
                        checked={chromeOverrides?.showShareAction !== false}
                        onCheckedChange={(v) =>
                          onChromeOverridesChange({ showShareAction: v })
                        }
                      />
                    </div>
                  </div>
                </>
              )}
            </section>

            <section className="space-y-3 pt-3 border-t border-border/60">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Logo do App (1:1)</Label>
                <ImageUpload
                  value={logoSquareUrl || undefined}
                  onChange={(url) => onLogoChange(url || null)}
                  bucket="store-assets"
                  aspectPreset="square"
                  appLogoMode
                  onAppIconBundleUploaded={onIconBundleUploaded}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Capa Principal (16:9)</Label>
                <ImageUpload
                  value={coverUrl || undefined}
                  onChange={(url) => onCoverChange(url || null)}
                  bucket="store-assets"
                  aspectPreset="widescreen"
                />
              </div>
            </section>

            <Button
              type="button"
              variant="outline"
              onClick={onOpenIdentityPanel}
              className="w-full h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <SlidersHorizontal className="size-4" />
              <span>Abrir Domínio &amp; Identidade PWA</span>
            </Button>
          </>
        ) : (
          <>
            <section className="space-y-2">
              <Label className="text-xs font-semibold">Estilo da Barra Inferior</Label>
              <div className="grid grid-cols-1 gap-2">
                {APP_BOTTOM_NAV_STYLE_OPTIONS.map((opt) => {
                  const selected = bottomNavStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onBottomNavStyleChange(opt.id)}
                      className={cn(
                        "p-3 rounded-xl border text-left flex items-start justify-between gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected
                          ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                          : "border-border bg-background hover:bg-muted/40",
                      )}
                    >
                      <div className="space-y-1 min-w-0">
                        <span className="text-xs font-bold text-foreground block">{opt.label}</span>
                        <span className="text-xs text-muted-foreground block leading-relaxed">
                          {opt.description}
                        </span>
                      </div>
                      {selected && <Check className="size-4 text-primary shrink-0 mt-1" />}
                    </button>
                  );
                })}
              </div>
            </section>

            {onChromeOverridesChange && (
              <section className="space-y-3 pt-3 border-t border-border/60">
                <div className="rounded-xl border border-border bg-background px-3 py-3 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    Exibir rótulos de texto nas abas
                  </span>
                  <Switch
                    checked={chromeOverrides?.showBottomNavLabels !== false}
                    onCheckedChange={(v) =>
                      onChromeOverridesChange({ showBottomNavLabels: v })
                    }
                  />
                </div>
                {(bottomNavStyle === "center_fab" || bottomNavStyle === "split_island") && (
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Ação do Botão em Destaque</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: "tab", label: "Aba Padrão" },
                          { id: "ai_assistant", label: "Assistente" },
                          { id: "search", label: "Buscar" },
                          { id: "whatsapp", label: "WhatsApp" },
                          { id: "cart", label: "Carrinho" },
                          { id: "account", label: "Minha Conta" },
                        ] as const
                      ).map((opt) => {
                        const selected = (chromeOverrides?.bottomNavCenterAction || "tab") === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              onChromeOverridesChange({ bottomNavCenterAction: opt.id })
                            }
                            className={cn(
                              "h-11 min-h-11 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              selected
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border bg-background text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            )}

            <section className="space-y-2 pt-3 border-t border-border/60">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold">Abas Fixadas na Barra (até 5)</Label>
                <span className="text-xs font-mono text-muted-foreground">
                  {
                    navigationTabs.filter(
                      (t) => t.enabled !== false && t.show_in_bottom_nav !== false,
                    ).length
                  }
                  /5
                </span>
              </div>
              <div className="divide-y divide-border/60 rounded-xl border border-border bg-background px-3">
                {navigationTabs
                  .filter((t) => t.enabled !== false)
                  .map((tab) => (
                    <div key={tab.id} className="py-3 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground truncate">
                        {tab.label}
                      </span>
                      <Switch
                        aria-label={`Fixar aba ${tab.label} na barra inferior`}
                        checked={tab.show_in_bottom_nav !== false}
                        onCheckedChange={(v) => onToggleTabInBottomNav(tab.id, v)}
                      />
                    </div>
                  ))}
              </div>
            </section>

            <Button
              type="button"
              variant="outline"
              onClick={onOpenFullTabsPanel}
              className="w-full h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <SlidersHorizontal className="size-4" />
              <span>Gerenciar Todas as Abas</span>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
