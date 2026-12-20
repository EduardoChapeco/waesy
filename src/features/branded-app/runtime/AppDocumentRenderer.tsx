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

export type AppActionCategory = "none" | "navigation" | "ui_local" | "read" | "mutation" | "external";

export function classifyAppAction(action: AppAction): AppActionCategory {
  switch (action.type) {
    case "none":
      return "none";
    case "navigate_screen":
    case "navigate_detail":
    case "go_back":
    case "open_cms_item":
      return "navigation";
    case "open_sheet":
    case "toggle_privacy":
    case "copy":
    case "share":
      return "ui_local";
    case "filter_dataset":
    case "open_qr_pass":
    case "open_map_route":
      return "read";
    case "invoke_capability":
    case "open_form":
    case "add_to_cart":
      return "mutation";
    case "external_url":
    case "whatsapp":
    case "tel":
    case "mailto":
      return "external";
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

function CompositionalCapabilityPlaceholder({
  nodeId,
  nodeType,
  label,
  isSelected,
  builderMode,
}: {
  nodeId: string;
  nodeType: string;
  label: string;
  isSelected: boolean;
  builderMode: boolean;
}) {
  if (!builderMode) return null;
  return (
    <div
      key={nodeId}
      data-node-id={nodeId}
      data-node-type={nodeType}
      data-capability-state="requires_dataset"
      className={cn(
        "p-4 rounded-2xl border border-dashed border-border bg-muted/40 text-xs text-muted-foreground space-y-1",
        isSelected && "ring-2 ring-primary",
      )}
    >
      <p className="font-semibold text-foreground">{label}</p>
      <p>Conecte uma fonte de dados real para exibir este bloco no app publicado.</p>
    </div>
  );
}

function TabsVisualNode({
  node,
  doc,
  ctx,
  depth,
  isSelected,
}: {
  node: Extract<VisualNode, { type: "tabs" }>;
  doc: AppDocument;
  ctx: Parameters<typeof renderVisualNode>[2];
  depth: number;
  isSelected: boolean;
}) {
  const initialId =
    (node.props.initialTabId && node.props.tabs.some((t) => t.id === node.props.initialTabId)
      ? node.props.initialTabId
      : node.props.tabs[0]?.id) || "";
  const [activeTabId, setActiveTabId] = React.useState(initialId);
  const activeTab = node.props.tabs.find((t) => t.id === activeTabId) || node.props.tabs[0];

  return (
    <div
      data-node-id={node.id}
      data-node-type="tabs"
      className={cn("space-y-3", isSelected && "ring-2 ring-primary rounded-2xl p-2")}
    >
      <div
        role="tablist"
        aria-label={node.name || "Abas"}
        className={cn(
          "flex items-center gap-2 overflow-x-auto scroll-area-rail",
          node.props.style === "underline" && "border-b border-border",
        )}
      >
        {node.props.tabs.map((tab) => {
          const active = tab.id === activeTab?.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTabId(tab.id)}
              className={cn(
                "h-11 min-h-11 px-3 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                node.props.style === "underline"
                  ? active
                    ? "border-b-2 border-primary text-foreground"
                    : "border-b-2 border-transparent text-muted-foreground hover:text-foreground"
                  : active
                    ? "rounded-full bg-primary text-primary-foreground"
                    : "rounded-full bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" className="space-y-3">
        {(activeTab?.childNodeIds || []).map((cid) => renderVisualNode(cid, doc, ctx, depth + 1))}
      </div>
    </div>
  );
}

function AccordionVisualNode({
  node,
  doc,
  ctx,
  depth,
  isSelected,
}: {
  node: Extract<VisualNode, { type: "accordion" }>;
  doc: AppDocument;
  ctx: Parameters<typeof renderVisualNode>[2];
  depth: number;
  isSelected: boolean;
}) {
  const [openIds, setOpenIds] = React.useState<string[]>(() => node.props.defaultOpenIds || []);
  const toggle = (id: string) => {
    setOpenIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      return node.props.allowMultiple ? [...prev, id] : [id];
    });
  };

  return (
    <div
      data-node-id={node.id}
      data-node-type="accordion"
      className={cn(
        "divide-y divide-border rounded-2xl border border-border bg-card overflow-hidden",
        isSelected && "ring-2 ring-primary",
      )}
    >
      {node.props.items.map((item, idx) => {
        const isOpen = node.props.variant === "list" || openIds.includes(item.id);
        return (
          <div key={item.id} className="px-4">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => node.props.variant !== "list" && toggle(item.id)}
              className="w-full min-h-11 py-3 flex items-center justify-between gap-3 text-left text-sm font-semibold text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>
                {node.props.variant === "numbered" ? `${idx + 1}. ` : ""}
                {item.title}
              </span>
              {node.props.variant !== "list" && (
                <span aria-hidden="true" className="text-muted-foreground text-xs">
                  {isOpen ? "−" : "+"}
                </span>
              )}
            </button>
            {isOpen && (
              <div className="pb-4 space-y-2 text-sm text-muted-foreground">
                {item.body && <p className="whitespace-pre-line break-words">{item.body}</p>}
                {(item.childNodeIds || []).map((cid) => renderVisualNode(cid, doc, ctx, depth + 1))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export interface AppDocumentRuntimeData {
  datasets?: Record<string, Array<Record<string, any>>>;
  metrics?: Record<string, number | string | null | undefined>;
  coupons?: Array<{
    id?: string;
    code: string;
    discount_type?: string;
    discount_value?: number;
    expires_at?: string | null;
  }>;
  forms?: Array<{ id: string; title?: string; slug?: string }>;
}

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
  /** Datasets, métricas, cupons e formulários reais hidratados para nós composicionais */
  runtimeData?: AppDocumentRuntimeData;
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
    runtimeData?: AppDocumentRuntimeData;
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

    // ── Onda 1: 9 novos VisualNodeTypes composicionais (sem dados fictícios) ──
    case "tabs":
      return (
        <TabsVisualNode
          key={node.id}
          node={node}
          doc={doc}
          ctx={ctx}
          depth={depth}
          isSelected={isSelected}
        />
      );

    case "accordion":
      return (
        <AccordionVisualNode
          key={node.id}
          node={node}
          doc={doc}
          ctx={ctx}
          depth={depth}
          isSelected={isSelected}
        />
      );

    case "repeater":
      return (
        <CompositionalCapabilityPlaceholder
          key={node.id}
          nodeId={node.id}
          nodeType="repeater"
          label={`Lista dinâmica (${node.props.datasetRef})`}
          isSelected={isSelected}
          builderMode={ctx.builderMode}
        />
      );

    case "map_split": {
      const rows = ctx.runtimeData?.datasets?.[node.props.datasetRef] || [];
      if (rows.length === 0) {
        return (
          <CompositionalCapabilityPlaceholder
            key={node.id}
            nodeId={node.id}
            nodeType="map_split"
            label={`Mapa e lista (${node.props.datasetRef})`}
            isSelected={isSelected}
            builderMode={ctx.builderMode}
          />
        );
      }
      return (
        <div
          key={node.id}
          data-node-id={node.id}
          data-node-type="map_split"
          className={cn(
            "rounded-2xl border border-border bg-card p-4 space-y-3",
            isSelected && "ring-2 ring-primary",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-foreground">
              {node.name || "Mapa e Resultados"}
            </span>
            <span className="text-xs text-muted-foreground">{rows.length} locais</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {rows.slice(0, 6).map((item: any, idx: number) => (
              <button
                key={String(item.id || idx)}
                type="button"
                onClick={() =>
                  item.id &&
                  ctx.onAction?.({
                    type: "navigate_detail",
                    entityKind: "tourism",
                    entityId: String(item.id),
                  })
                }
                className="min-h-11 rounded-xl border border-border bg-background p-3 text-left space-y-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <p className="text-xs font-bold text-foreground truncate">
                  {String(item.title || item.name || "Local")}
                </p>
                {(item.destination || item.city || item.location) && (
                  <p className="text-xs text-muted-foreground truncate">
                    {String(item.destination || item.city || item.location)}
                  </p>
                )}
              </button>
            ))}
          </div>
        </div>
      );
    }

    case "kpi_card": {
      const rawMetric = ctx.runtimeData?.metrics?.[node.props.metricKey];
      if (rawMetric === undefined || rawMetric === null) {
        return (
          <CompositionalCapabilityPlaceholder
            key={node.id}
            nodeId={node.id}
            nodeType="kpi_card"
            label={node.props.label}
            isSelected={isSelected}
            builderMode={ctx.builderMode}
          />
        );
      }
      const formatted =
        typeof rawMetric === "number"
          ? node.props.unit === "currency"
            ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
                rawMetric / 100,
              )
            : node.props.unit === "percent"
              ? `${rawMetric.toFixed(1)}%`
              : node.props.unit === "duration"
                ? `${rawMetric} min`
                : rawMetric.toLocaleString("pt-BR")
          : String(rawMetric);
      return (
        <div
          key={node.id}
          data-node-id={node.id}
          data-node-type="kpi_card"
          className={cn(
            "rounded-2xl border border-border bg-card p-4 space-y-1",
            isSelected && "ring-2 ring-primary",
          )}
        >
          <span className="text-xs text-muted-foreground block">{node.props.label}</span>
          <p className="text-2xl font-extrabold text-foreground tabular-nums">{formatted}</p>
        </div>
      );
    }

    case "coupon_box": {
      const coupons = ctx.runtimeData?.coupons || [];
      const target =
        (node.props.couponId
          ? coupons.find((c) => c.id === node.props.couponId || c.code === node.props.couponId)
          : coupons[0]) || null;
      const isExpired = Boolean(
        target?.expires_at && node.props.hideWhenExpired && Date.parse(target.expires_at) < Date.now(),
      );
      if (!target || isExpired) {
        return (
          <CompositionalCapabilityPlaceholder
            key={node.id}
            nodeId={node.id}
            nodeType="coupon_box"
            label={node.props.title}
            isSelected={isSelected}
            builderMode={ctx.builderMode}
          />
        );
      }
      return (
        <div
          key={node.id}
          data-node-id={node.id}
          data-node-type="coupon_box"
          className={cn(
            "rounded-2xl border border-border bg-card p-4 flex items-center justify-between gap-3",
            isSelected && "ring-2 ring-primary",
          )}
        >
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-bold text-foreground truncate">{node.props.title}</p>
            <p className="text-sm font-mono font-extrabold text-primary truncate">{target.code}</p>
          </div>
          <button
            type="button"
            onClick={() =>
              ctx.onAction?.({
                type: "copy",
                value: target.code,
                feedbackLabel: `Cupom ${target.code} copiado`,
              })
            }
            className="h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {node.props.copyButtonLabel}
          </button>
        </div>
      );
    }

    case "timeline": {
      const rows = (ctx.runtimeData?.datasets?.[node.props.datasetRef] || []).slice(
        0,
        node.props.limit || 20,
      );
      if (rows.length === 0) {
        return (
          <CompositionalCapabilityPlaceholder
            key={node.id}
            nodeId={node.id}
            nodeType="timeline"
            label={`Linha do tempo (${node.props.datasetRef})`}
            isSelected={isSelected}
            builderMode={ctx.builderMode}
          />
        );
      }
      return (
        <ol
          key={node.id}
          data-node-id={node.id}
          data-node-type="timeline"
          className={cn(
            "space-y-3 border-l-2 border-border pl-4",
            isSelected && "ring-2 ring-primary rounded-xl p-3",
          )}
        >
          {rows.map((item: any, idx: number) => (
            <li key={String(item.id || idx)} className="space-y-1">
              {item[node.props.dateField] && (
                <span className="text-xs font-semibold text-primary block">
                  {String(item[node.props.dateField])}
                </span>
              )}
              <p className="text-sm font-bold text-foreground">
                {String(item[node.props.titleField] || item.title || `Etapa ${idx + 1}`)}
              </p>
              {node.props.subtitleField && item[node.props.subtitleField] && (
                <p className="text-xs text-muted-foreground">
                  {String(item[node.props.subtitleField])}
                </p>
              )}
            </li>
          ))}
        </ol>
      );
    }

    case "form_embed": {
      const form =
        (node.props.formId
          ? ctx.runtimeData?.forms?.find((f) => f.id === node.props.formId)
          : ctx.runtimeData?.forms?.[0]) || null;
      if (!form && !node.props.bindingId) {
        return (
          <CompositionalCapabilityPlaceholder
            key={node.id}
            nodeId={node.id}
            nodeType="form_embed"
            label="Formulário vinculado"
            isSelected={isSelected}
            builderMode={ctx.builderMode}
          />
        );
      }
      return (
        <div
          key={node.id}
          data-node-id={node.id}
          data-node-type="form_embed"
          className={cn(
            "rounded-2xl border border-border bg-card p-4 flex items-center justify-between gap-3",
            isSelected && "ring-2 ring-primary",
          )}
        >
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-bold text-foreground truncate">
              {form?.title || "Formulário"}
            </p>
            {node.props.isRequiredBeforeAction && (
              <p className="text-xs text-muted-foreground">Preenchimento obrigatório</p>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              ctx.onAction?.({
                type: "open_form",
                bindingId: node.props.bindingId || undefined,
                formId: form?.id || node.props.formId || undefined,
              })
            }
            className="h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {node.props.submitLabel || "Preencher"}
          </button>
        </div>
      );
    }

    case "calendar_picker": {
      const slots = ctx.runtimeData?.datasets?.[node.props.sourceRef] || [];
      if (slots.length === 0) {
        return (
          <CompositionalCapabilityPlaceholder
            key={node.id}
            nodeId={node.id}
            nodeType="calendar_picker"
            label={`Agenda (${node.props.sourceRef})`}
            isSelected={isSelected}
            builderMode={ctx.builderMode}
          />
        );
      }
      return (
        <div
          key={node.id}
          data-node-id={node.id}
          data-node-type="calendar_picker"
          className={cn(
            "rounded-2xl border border-border bg-card p-4 space-y-3",
            isSelected && "ring-2 ring-primary",
          )}
        >
          <p className="text-sm font-bold text-foreground">{node.name || "Agenda"}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {slots.slice(0, 8).map((slot: any, idx: number) => (
              <button
                key={String(slot.id || idx)}
                type="button"
                onClick={() =>
                  ctx.onAction?.({
                    type: "open_sheet",
                    sheetId: "booking",
                    prefill: slot.id ? { resourceId: String(slot.id) } : undefined,
                  })
                }
                className="min-h-11 rounded-xl border border-border bg-background px-3 py-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <p className="text-xs font-bold text-foreground truncate">
                  {String(slot.title || slot.name || "Horário")}
                </p>
                {node.props.showCapacity && typeof slot.capacity === "number" && (
                  <p className="text-xs text-muted-foreground">Vagas: {slot.capacity}</p>
                )}
              </button>
            ))}
          </div>
        </div>
      );
    }

    default: {
      const _exhaustive: never = node;
      // Exaustividade estrita: tipo desconhecido NUNCA renderiza card genérico disfarçado!
      return ctx.builderMode ? (
        <div
          key={(_exhaustive as any).id || nodeId}
          data-node-error="unknown_type"
          className="p-3 rounded-xl border border-destructive bg-destructive/10 text-xs font-semibold text-destructive"
        >
          Tipo de bloco desconhecido: {String((_exhaustive as any).type)}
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
  runtimeData,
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
              runtimeData,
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
