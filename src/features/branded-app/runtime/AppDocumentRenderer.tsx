/**
 * AppDocumentRenderer.tsx — Runtime Canônico Unificado do App Oficial (Preview + Público).
 * Consome exclusivamente o AppDocument v2: AppThemeScope -> AppChromeHeader -> Top Tabs (opcional)
 * -> Screen Root Nodes -> Dispatcher determinístico por tipo (zero catch-all genérico).
 * REGRA INVIOLÁVEL: runtime NUNCA importa código de editor/.
 */

import React from "react";
import { cn } from "@/lib/utils";
import type {
  AppAction,
  AppDocument,
  ScreenDefinition,
  VisualNode,
} from "../model/app-document.schema";
import { AppThemeScope } from "../theme/AppThemeScope";
import { AppChromeHeader } from "./chrome/AppChromeHeader";
import {
  AppServiceDock,
  ButtonElementView,
  ServiceTileView,
  resolveAssetUrlFromMap,
} from "./primitives/AppPrimitives";

export interface AppDocumentRendererProps {
  document: AppDocument;
  activeScreenId?: string;
  storeName: string;
  storeCity?: string | null;
  fallbackLogoUrl?: string | null;
  fallbackCoverUrl?: string | null;
  customerFirstName?: string | null;
  isAuthenticatedClient?: boolean;
  builderMode?: boolean;
  selectedNodeId?: string | null;
  selectedChromePart?: "header" | "bottom_nav" | null;
  onSelectScreen?: (screenId: string) => void;
  onAction?: (action: AppAction) => void;
  onShare?: () => void;
  onOpenCart?: () => void;
  onOpenSearch?: () => void;
  onGoBack?: () => void;
  /** Delegação para módulos de negócio com datasets reais (produtos, pacotes, cotador OTA, portal) */
  renderBusinessSection?: (node: Extract<VisualNode, { type: "section" }>, screen: ScreenDefinition) => React.ReactNode;
}

function renderVisualNode(
  nodeId: string,
  doc: AppDocument,
  ctx: {
    screen: ScreenDefinition;
    builderMode: boolean;
    selectedNodeId: string | null;
    onAction?: (action: AppAction) => void;
    renderBusinessSection?: AppDocumentRendererProps["renderBusinessSection"];
  },
  depth = 0,
): React.ReactNode {
  if (depth > 8) return null;
  const node = doc.nodes[nodeId];
  if (!node) {
    return ctx.builderMode ? (
      <div
        key={nodeId}
        data-node-error="missing"
        className="p-3 rounded-xl border border-destructive/40 bg-destructive/10 text-xs text-destructive"
      >
        Nó não encontrado: {nodeId}
      </div>
    ) : null;
  }

  if (node.visibility?.visible === false && !ctx.builderMode) {
    return null;
  }

  const isSelected = ctx.selectedNodeId === node.id;

  switch (node.type) {
    case "service_tile":
      return (
        <ServiceTileView
          key={node.id}
          nodeId={node.id}
          props={node.props}
          style={node.style}
          assets={doc.assets}
          isSelected={isSelected}
          builderMode={ctx.builderMode}
          onAction={ctx.onAction}
        />
      );

    case "button":
      return (
        <ButtonElementView
          key={node.id}
          nodeId={node.id}
          props={node.props}
          style={node.style}
          theme={doc.theme}
          assets={doc.assets}
          isSelected={isSelected}
          builderMode={ctx.builderMode}
          onAction={ctx.onAction}
        />
      );

    case "heading": {
      const Tag = node.props.level;
      return (
        <Tag
          key={node.id}
          data-node-id={node.id}
          data-node-type="heading"
          className={cn(
            "text-foreground tracking-tight break-words",
            node.props.level === "h1"
              ? "text-2xl font-black"
              : node.props.level === "h2"
                ? "text-lg font-extrabold"
                : "text-base font-bold",
            isSelected && "ring-2 ring-primary rounded-lg",
          )}
        >
          {node.props.text}
        </Tag>
      );
    }

    case "paragraph":
      return (
        <p
          key={node.id}
          data-node-id={node.id}
          data-node-type="paragraph"
          className={cn(
            "text-sm leading-relaxed whitespace-pre-line break-words",
            node.props.muted ? "text-muted-foreground" : "text-foreground",
            isSelected && "ring-2 ring-primary rounded-lg",
          )}
        >
          {node.props.text}
        </p>
      );

    case "image": {
      const media = resolveAssetUrlFromMap(node.props.assetId, node.props.url, doc.assets);
      if (!media.url) return null;
      const focal = node.props.focalPoint || media.focalPoint;
      return (
        <div
          key={node.id}
          data-node-id={node.id}
          data-node-type="image"
          className={cn(
            "w-full overflow-hidden rounded-2xl bg-muted",
            node.props.aspectRatio === "1/1"
              ? "aspect-square"
              : node.props.aspectRatio === "4/3"
                ? "aspect-4/3"
                : node.props.aspectRatio === "3/4"
                  ? "aspect-3/4"
                  : "aspect-video",
            isSelected && "ring-2 ring-primary",
          )}
        >
          <img
            src={media.url}
            alt={node.props.alt || media.alt}
            loading="lazy"
            style={{ objectPosition: focal ? `${focal.x}% ${focal.y}%` : "50% 50%" }}
            className={cn("size-full", node.props.fit === "contain" ? "object-contain" : "object-cover")}
          />
        </div>
      );
    }

    case "badge":
      return (
        <span
          key={node.id}
          data-node-id={node.id}
          data-node-type="badge"
          className="inline-flex items-center px-3 py-1 rounded-full bg-accent text-accent-foreground text-xs font-bold"
        >
          {node.props.label}
        </span>
      );

    case "divider":
      return (
        <hr
          key={node.id}
          data-node-id={node.id}
          data-node-type="divider"
          className={cn("border-t", node.props.subtle ? "border-border/50" : "border-border")}
        />
      );

    case "spacer":
      return (
        <div
          key={node.id}
          data-node-id={node.id}
          data-node-type="spacer"
          aria-hidden="true"
          className={
            node.props.size === "sm"
              ? "h-2"
              : node.props.size === "lg"
                ? "h-8"
                : node.props.size === "xl"
                  ? "h-12"
                  : "h-4"
          }
        />
      );

    case "stack":
      return (
        <div
          key={node.id}
          data-node-id={node.id}
          data-node-type="stack"
          className={cn(
            "flex gap-3",
            node.props.direction === "horizontal" ? "flex-row" : "flex-col",
            node.props.wrap && "flex-wrap",
            isSelected && "ring-2 ring-primary rounded-xl p-1",
          )}
        >
          {(node.childIds || []).map((cid) => renderVisualNode(cid, doc, ctx, depth + 1))}
        </div>
      );

    case "grid":
      return (
        <AppServiceDock
          key={node.id}
          layout="grid"
          columnsMobile={node.props.columnsMobile}
          columnsDesktop={node.props.columnsDesktop}
        >
          {(node.childIds || []).map((cid) => renderVisualNode(cid, doc, ctx, depth + 1))}
        </AppServiceDock>
      );

    case "rail":
      return (
        <AppServiceDock key={node.id} layout="rail">
          {(node.childIds || []).map((cid) => renderVisualNode(cid, doc, ctx, depth + 1))}
        </AppServiceDock>
      );

    case "section": {
      const hasChildren = Boolean(node.childIds && node.childIds.length > 0);
      if (hasChildren) {
        const dockMode =
          node.props.layoutMode === "dock" || (node.props.config as any)?.dockLayout === "rail"
            ? "rail"
            : "grid";
        return (
          <section
            key={node.id}
            data-section-id={node.id}
            data-node-id={node.id}
            data-section-type={node.props.sectionType}
            className={cn(
              "space-y-3",
              node.visibility?.visible === false && "opacity-50",
              isSelected && "ring-2 ring-primary rounded-2xl p-2",
            )}
          >
            {(node.props.title || node.props.subtitle) && (
              <div className="space-y-1">
                {node.props.title && (
                  <h2 className="text-lg font-extrabold tracking-tight text-foreground break-words">
                    {node.props.title}
                  </h2>
                )}
                {node.props.subtitle && (
                  <p className="text-xs text-muted-foreground leading-snug break-words">
                    {node.props.subtitle}
                  </p>
                )}
              </div>
            )}
            <AppServiceDock
              layout={dockMode}
              columnsMobile={node.props.columnsMobile}
              columnsDesktop={node.props.columnsDesktop}
            >
              {(node.childIds || []).map((cid) => renderVisualNode(cid, doc, ctx, depth + 1))}
            </AppServiceDock>
          </section>
        );
      }

      if (ctx.renderBusinessSection) {
        return (
          <div
            key={node.id}
            data-section-id={node.id}
            data-node-id={node.id}
            data-section-type={node.props.sectionType}
          >
            {ctx.renderBusinessSection(node, ctx.screen)}
          </div>
        );
      }

      return (
        <section
          key={node.id}
          data-section-id={node.id}
          data-node-id={node.id}
          data-section-type={node.props.sectionType}
          data-app-surface="card"
          className={cn(
            "p-4 rounded-2xl border border-border bg-card space-y-1",
            isSelected && "ring-2 ring-primary",
          )}
        >
          {node.props.title && (
            <h2 className="text-base font-extrabold text-foreground">{node.props.title}</h2>
          )}
          {node.props.subtitle && (
            <p className="text-xs text-muted-foreground">{node.props.subtitle}</p>
          )}
        </section>
      );
    }

    default: {
      // Exaustividade estrita: tipo desconhecido NUNCA renderiza card genérico disfarçado!
      return ctx.builderMode ? (
        <div
          key={(node as any).id || nodeId}
          data-node-error="unknown_type"
          className="p-3 rounded-xl border border-destructive bg-destructive/10 text-xs font-semibold text-destructive"
        >
          Tipo de bloco desconhecido: {String((node as any).type)}
        </div>
      ) : null;
    }
  }
}

export function AppDocumentRenderer({
  document: doc,
  activeScreenId,
  storeName,
  storeCity,
  fallbackLogoUrl,
  fallbackCoverUrl,
  customerFirstName,
  isAuthenticatedClient = false,
  builderMode = false,
  selectedNodeId = null,
  selectedChromePart = null,
  onSelectScreen,
  onAction,
  onShare,
  onOpenCart,
  onOpenSearch,
  onGoBack,
  renderBusinessSection,
}: AppDocumentRendererProps) {
  const screen =
    doc.screens.find((s) => s.id === activeScreenId) ||
    doc.screens[0];

  const effectiveChrome = screen?.chromeOverride
    ? { ...doc.chrome, ...screen.chromeOverride }
    : doc.chrome;

  const topTabs =
    doc.navigation.mode === "top" || doc.navigation.mode === "both"
      ? doc.navigation.items
          .filter((i) => i.enabled && i.showInTopTabs)
          .sort((a, b) => a.order - b.order)
      : [];

  const bottomTabs =
    doc.navigation.mode === "bottom" || doc.navigation.mode === "both"
      ? doc.navigation.items
          .filter((i) => i.enabled && i.showInBottomNav)
          .sort((a, b) => a.order - b.order)
      : [];

  const handleResolvedAction = (action: AppAction) => {
    if (action.type === "navigate_screen") {
      onSelectScreen?.(action.screenId);
    }
    onAction?.(action);
  };

  return (
    <AppThemeScope
      theme={doc.theme}
      className="min-h-dvh bg-background text-foreground flex flex-col"
    >
      <AppChromeHeader
        chrome={effectiveChrome}
        storeName={storeName}
        storeCity={storeCity}
        fallbackLogoUrl={fallbackLogoUrl}
        fallbackCoverUrl={fallbackCoverUrl}
        customerFirstName={isAuthenticatedClient ? customerFirstName : null}
        assets={doc.assets}
        isSelected={selectedChromePart === "header"}
        builderMode={builderMode}
        onAction={handleResolvedAction}
        onShare={onShare}
        onOpenCart={onOpenCart}
        onOpenSearch={onOpenSearch}
        onGoBack={onGoBack}
      />

      {/* Navegação Superior (Padrão Wix Profile / Community) */}
      {topTabs.length > 0 && (
        <nav
          aria-label="Abas superiores"
          data-app-chrome="bottom_nav"
          className={cn(
            "px-4 border-b border-border bg-background overflow-x-auto scroll-area-rail",
            selectedChromePart === "bottom_nav" && "ring-2 ring-primary ring-inset",
          )}
        >
          <div className="flex items-center gap-4 w-max">
            {topTabs.map((item) => {
              const active = screen?.id === item.screenId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => !builderMode && onSelectScreen?.(item.screenId)}
                  className={cn(
                    "h-11 min-h-11 px-1 text-sm font-semibold border-b-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Conteúdo da Tela Ativa */}
      <main
        data-screen-id={screen?.id}
        data-screen-kind={screen?.kind}
        className="flex-1 px-4 py-4 pb-28 space-y-6"
      >
        {screen?.kind === "authenticated" && !isAuthenticatedClient && !builderMode ? (
          <div
            data-testid="private-screen-auth-gate"
            className="p-6 rounded-2xl border border-border bg-card text-center space-y-3"
          >
            <h2 className="text-base font-bold text-foreground">Área exclusiva para clientes</h2>
            <p className="text-xs text-muted-foreground">
              Entre com seu código de acesso ou Magic Link para visualizar seus dados.
            </p>
            <button
              type="button"
              onClick={() => handleResolvedAction({ type: "open_sheet", sheetId: "auth" })}
              className="h-11 min-h-11 px-5 rounded-full bg-primary text-primary-foreground text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Entrar na minha conta
            </button>
          </div>
        ) : screen ? (
          screen.rootNodeIds.map((rootId) =>
            renderVisualNode(rootId, doc, {
              screen,
              builderMode,
              selectedNodeId,
              onAction: handleResolvedAction,
              renderBusinessSection,
            }),
          )
        ) : null}
      </main>

      {/* Navegação Inferior (Padrão CVC / Uber / PassHub) */}
      {bottomTabs.length > 0 && (
        <nav
          aria-label="Navegação principal"
          data-app-chrome="bottom_nav"
          data-bottom-nav-style={doc.navigation.bottomStyle}
          className={cn(
            "fixed bottom-0 inset-x-0 z-30 pb-safe px-3 py-2",
            doc.navigation.bottomStyle === "solid" && "bg-background/95 border-t border-border",
            doc.navigation.bottomStyle === "minimal" && "bg-background border-t border-border/40",
            selectedChromePart === "bottom_nav" && "ring-2 ring-primary ring-inset",
          )}
        >
          <div
            className={cn(
              "max-w-lg mx-auto flex items-center justify-around gap-1",
              doc.navigation.bottomStyle === "floating_pill" &&
                "rounded-full bg-card border border-border px-2 py-1",
            )}
          >
            {bottomTabs.map((item) => {
              const active = screen?.id === item.screenId;
              const customIcon = resolveAssetUrlFromMap(item.iconAssetId, null, doc.assets);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={item.accessibleName || item.label}
                  aria-current={active ? "page" : undefined}
                  onClick={() => !builderMode && onSelectScreen?.(item.screenId)}
                  className={cn(
                    "flex-1 min-h-11 h-11 px-2 rounded-full flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {customIcon.url && (
                    <img src={customIcon.url} alt="" className="size-5 object-contain" />
                  )}
                  {item.showLabel && <span className="truncate max-w-full">{item.label}</span>}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </AppThemeScope>
  );
}
