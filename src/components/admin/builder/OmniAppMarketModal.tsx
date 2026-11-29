/**
 * OmniAppMarketModal.tsx — Catálogo e Instalador de Omni Apps (Wix App Market Parity)
 * 
 * Permite ao gestor da loja ou Admin Master ativar e provisionar declarativamente
 * pacotes comerciais completos (Supermercado, Delivery, Eventos, Agendamentos, etc.),
 * gerando automaticamente a árvore de rotas dinâmicas em `experience_documents`.
 */

import * as React from "react";
import { useState } from "react";
import {
  Plus,
  Check,
  ShoppingBag,
  UtensilsCrossed,
  Calendar,
  Clock,
  Store,
  Link2,
  FileText,
  Layers,
  ExternalLink,
  Loader2,
  Plane,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  OMNI_APP_BLUEPRINTS,
  installOmniApp,
  listOmniAppBlueprints,
} from "@/services/omni-apps-blueprint.functions";
import {
  isOmniAppInstalled,
  isOmniAppRecommendedForStore,
  sortOmniAppBlueprintsForNiche,
  type ProvisionedAppPagePayload,
} from "@/lib/builder/omni-apps-niche-helper";
import { OmniAppBlueprint, OmniAppId } from "@/types/omni-apps";
import { toast } from "sonner";

export interface OmniAppMarketModalProps {
  isOpen: boolean;
  onClose: () => void;
  storeId?: string;
  storeNiche?: string;
  installedAppKeys?: string[];
  existingPageSlugs?: string[];
  onAppInstalled?: (
    appId: OmniAppId,
    pages: ProvisionedAppPagePayload[],
    meta?: { alreadyInstalled?: boolean },
  ) => void;
}

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  ShoppingCart: ShoppingBag,
  UtensilsCrossed,
  Plane,
  Calendar,
  Clock,
  Store,
  Link2,
  FileText,
};

export function OmniAppMarketModal({
  isOpen,
  onClose,
  storeId,
  storeNiche,
  installedAppKeys = [],
  existingPageSlugs = [],
  onAppInstalled,
}: OmniAppMarketModalProps) {
  const [installingAppId, setInstallingAppId] = useState<OmniAppId | null>(null);
  const [serverInstalledAppIds, setServerInstalledAppIds] = useState<string[]>([]);
  const [serverInstalledSlugs, setServerInstalledSlugs] = useState<string[]>([]);

  const appsList = React.useMemo(
    () => sortOmniAppBlueprintsForNiche(Object.values(OMNI_APP_BLUEPRINTS), storeNiche),
    [storeNiche],
  );

  const [selectedApp, setSelectedApp] = useState<OmniAppBlueprint>(
    () => appsList[0] || OMNI_APP_BLUEPRINTS.supermarket,
  );

  React.useEffect(() => {
    if (isOpen && appsList.length > 0) {
      setSelectedApp(appsList[0]);
    }
  }, [isOpen, appsList]);

  React.useEffect(() => {
    if (!isOpen) return;
    let active = true;
    listOmniAppBlueprints({ data: storeId ? { storeId } : {} })
      .then((res) => {
        if (!active || !res) return;
        const ids = (res.installed || []).map((i) => String(i.appId));
        const slugs = (res.installed || []).flatMap((i) => i.provisionedPageSlugs || []);
        setServerInstalledAppIds(ids);
        setServerInstalledSlugs(slugs);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isOpen, storeId]);

  const combinedInstalledKeys = React.useMemo(
    () => Array.from(new Set([...installedAppKeys, ...serverInstalledAppIds])),
    [installedAppKeys, serverInstalledAppIds],
  );
  const combinedExistingSlugs = React.useMemo(
    () => Array.from(new Set([...existingPageSlugs, ...serverInstalledSlugs])),
    [existingPageSlugs, serverInstalledSlugs],
  );

  const handleInstallOrOpen = async (app: OmniAppBlueprint) => {
    const alreadyKnownInstalled = isOmniAppInstalled(
      app,
      combinedInstalledKeys,
      combinedExistingSlugs,
    );
    try {
      setInstallingAppId(app.id);
      const res = await installOmniApp({
        data: {
          appId: app.id,
          storeId,
        },
      });

      const primaryTitle = res.pages?.[0]?.title || app.name;
      const wasAlreadyInstalled = Boolean(res.alreadyInstalled || alreadyKnownInstalled);
      setServerInstalledAppIds((prev) => (prev.includes(app.id) ? prev : [...prev, app.id]));
      setServerInstalledSlugs((prev) =>
        Array.from(new Set([...prev, ...(res.pages || []).map((p) => p.slug)])),
      );

      if (wasAlreadyInstalled) {
        toast.info(`"${app.name}" já está instalado. Abrindo "${primaryTitle}".`);
      } else {
        toast.success(`"${app.name}" instalado. Abrindo "${primaryTitle}" no editor.`);
      }
      onAppInstalled?.(app.id, res.pages, { alreadyInstalled: wasAlreadyInstalled });
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível ativar o módulo.");
    } finally {
      setInstallingAppId(null);
    }
  };

  const SelectedIcon = ICON_MAP[selectedApp.iconName] || Layers;
  const isSelectedInstalled = isOmniAppInstalled(
    selectedApp,
    combinedInstalledKeys,
    combinedExistingSlugs,
  );
  const isSelectedRecommended = isOmniAppRecommendedForStore(selectedApp.id, storeNiche);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size="full"
        className="sm:max-w-4xl h-full max-h-modal p-0 flex flex-col gap-0 overflow-hidden bg-background border border-border/80 shadow-overlay"
      >
        {/* Header Superior */}
        <DialogHeader className="h-auto min-h-14 py-3 px-6 pr-14 border-b border-border/80 flex flex-row flex-wrap items-center justify-between gap-3 flex-none bg-card select-none">
          <DialogTitle className="text-sm font-bold text-foreground">
            Módulos de Negócio
          </DialogTitle>
        </DialogHeader>

        {/* Corpo do Mercado: Lista à Esquerda + Detalhes à Direita */}
        <div className="flex-1 flex flex-col sm:flex-row overflow-hidden">
          {/* Coluna 1: Lista de Apps */}
          <aside className="w-full sm:w-72 border-b sm:border-b-0 sm:border-r border-border/80 bg-muted/20 flex flex-col flex-none select-none overflow-y-auto p-3 gap-2 max-h-56 sm:max-h-none">
            <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground px-2">
              Disponíveis ({appsList.length})
            </span>

            {appsList.map((app) => {
              const Icon = ICON_MAP[app.iconName] || Layers;
              const isSelected = selectedApp.id === app.id;
              const isInstalled = isOmniAppInstalled(
                app,
                combinedInstalledKeys,
                combinedExistingSlugs,
              );
              const isRecommended = isOmniAppRecommendedForStore(app.id, storeNiche);

              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => setSelectedApp(app)}
                  className={cn(
                    "w-full text-left p-3 min-h-11 rounded-xl border flex items-center gap-3 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "bg-primary/10 border-primary/30 text-foreground"
                      : "bg-background border-border/60 hover:bg-muted/60 text-muted-foreground hover:text-foreground",
                  )}
                >
                  <div
                    className={cn(
                      "size-9 rounded-lg flex items-center justify-center shrink-0",
                      isSelected
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    <Icon className="size-4" />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-bold break-words leading-snug text-foreground">
                        {app.name}
                      </span>
                      {isInstalled && <Check className="size-3.5 text-emerald-600 shrink-0" />}
                    </div>
                    <div className="text-2xs text-muted-foreground">
                      {isInstalled
                        ? "Já instalado"
                        : isRecommended
                          ? "Recomendado para seu segmento"
                          : `${app.pages.length} página(s)`}
                    </div>
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Coluna 2: Detalhes do App Selecionado (Zero Containeritis DL-31) */}
          <main className="flex-1 bg-background flex flex-col overflow-y-auto p-6 gap-6">
            {/* Cabeçalho do App */}
            <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-border/60">
              <div className="flex items-start gap-4 min-w-0 flex-1">
                <div className="size-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <SelectedIcon className="size-6" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-base font-bold text-foreground break-words leading-snug">
                    {selectedApp.name}
                  </h3>
                  <p className="text-xs text-muted-foreground">{selectedApp.tagline}</p>
                  {isSelectedRecommended && (
                    <Badge variant="secondary" className="text-2xs mt-1">
                      Recomendado para seu segmento
                    </Badge>
                  )}
                </div>
              </div>

              <Button
                type="button"
                variant={isSelectedInstalled ? "outline" : "default"}
                onClick={() => handleInstallOrOpen(selectedApp)}
                disabled={installingAppId === selectedApp.id}
                className="h-11 min-h-11 px-5 rounded-lg font-semibold text-xs gap-2 cursor-pointer shrink-0"
              >
                {installingAppId === selectedApp.id ? (
                  <>
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    <span>{isSelectedInstalled ? "Abrindo..." : "Instalando..."}</span>
                  </>
                ) : isSelectedInstalled ? (
                  <>
                    <ExternalLink className="size-4" />
                    <span>Já Instalado · Abrir</span>
                  </>
                ) : (
                  <>
                    <Plus className="size-4" />
                    <span>Instalar App</span>
                  </>
                )}
              </Button>
            </div>

            {/* Descrição */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Visão geral
              </h4>
              <p className="text-xs leading-relaxed text-foreground">{selectedApp.description}</p>
            </div>

            {/* Lista Plana de Páginas Provisionadas (Zero Containeritis DL-31) */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Páginas incluídas ({selectedApp.pages.length})
              </h4>
              <div className="divide-y divide-border/60 border-y border-border/60">
                {selectedApp.pages.map((p) => (
                  <div key={p.slug} className="py-3 flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-foreground break-words">
                          {p.title}
                        </span>
                        {p.isHome && (
                          <Badge variant="secondary" className="text-2xs">
                            Principal
                          </Badge>
                        )}
                      </div>
                      <p className="text-2xs text-muted-foreground leading-relaxed">
                        {p.seo.description}
                      </p>
                    </div>
                    <span className="text-2xs font-mono text-muted-foreground shrink-0">
                      /{p.slug}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </main>
        </div>
      </DialogContent>
    </Dialog>
  );
}
