import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { getPublicBrandedAppBySlugFn } from "@/services/branded-app.functions";
import { BrandedAppShell } from "@/components/branded-app/branded-app-shell";
import { EmptyState } from "@/components/state/states";
import { BRIDGE_PROTOCOL_CHANNEL } from "@/features/branded-app/bridge/protocol";
import type {
  BrandedAppRuntimeBundleDTO,
  BrandedAppSelectedTarget,
} from "@/types/branded-app";

export const WAESY_APP_PREVIEW_READY = "WAESY_APP_PREVIEW_READY";
export const WAESY_APP_PREVIEW_PING = "WAESY_APP_PREVIEW_PING";
export const WAESY_APP_PREVIEW_STATE = "WAESY_APP_PREVIEW_STATE";
export const WAESY_APP_PREVIEW_SELECT_SECTION = "WAESY_APP_PREVIEW_SELECT_SECTION";
export const WAESY_APP_PREVIEW_SELECT_TARGET = "WAESY_APP_PREVIEW_SELECT_TARGET";
export const WAESY_APP_PREVIEW_SECTION_ACTION = "WAESY_APP_PREVIEW_SECTION_ACTION";
export const WAESY_APP_PREVIEW_TAB_CHANGE = "WAESY_APP_PREVIEW_TAB_CHANGE";

export type PreviewSectionQuickAction =
  | "move_up"
  | "move_down"
  | "duplicate"
  | "toggle_active"
  | "delete"
  | "insert_after"
  | "apply_recommended_template"
  | "open_section_picker";

export interface PreviewStatePayload {
  bundle?: BrandedAppRuntimeBundleDTO | null;
  activeTabId?: string;
  activeCity?: string | null;
  selectedSectionId?: string | null;
  selectedTarget?: BrandedAppSelectedTarget;
  interactionMode?: "builder" | "preview";
}

export const Route = createFileRoute("/app/preview/$slug")({
  loader: async ({ params }) => {
    try {
      return await getPublicBrandedAppBySlugFn({ data: { slug: params.slug } });
    } catch {
      return null;
    }
  },
  headers: () => ({
    "Cache-Control": "no-store, private",
    "X-Robots-Tag": "noindex, nofollow",
  }),
  head: ({ params }) => ({
    meta: [
      { title: `Prévia do App | ${params.slug}` },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: BrandedAppPreviewRoute,
});

function BrandedAppPreviewRoute() {
  const { slug } = Route.useParams();
  const initialData = Route.useLoaderData();
  const [liveBundle, setLiveBundle] = useState<BrandedAppRuntimeBundleDTO | null>(initialData || null);
  const [controlledTabId, setControlledTabId] = useState<string | undefined>(undefined);
  const [controlledCity, setControlledCity] = useState<string | null | undefined>(undefined);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<BrandedAppSelectedTarget>(null);
  const [interactionMode, setInteractionMode] = useState<"builder" | "preview">("builder");
  const sessionNonceRef = useRef<string | null>(null);
  const lastParentTabIdRef = useRef<string | undefined>(undefined);
  const interactionModeRef = useRef<"builder" | "preview">(interactionMode);
  interactionModeRef.current = interactionMode;

  useEffect(() => {
    if (initialData && !liveBundle) {
      setLiveBundle(initialData);
    }
  }, [initialData, liveBundle]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const notifyReady = () => {
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(
            { type: WAESY_APP_PREVIEW_READY, slug },
            window.location.origin,
          );
        }
      } catch {
        // Ambiente sem frame pai acessível
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (window.parent && window.parent !== window && event.source !== window.parent) return;
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.channel !== undefined && msg.channel !== BRIDGE_PROTOCOL_CHANNEL) return;

      if (msg.type === WAESY_APP_PREVIEW_PING) {
        if (typeof msg.nonce === "string" && msg.nonce.trim()) {
          sessionNonceRef.current = msg.nonce;
        }
        notifyReady();
        return;
      }

      if (typeof msg.nonce === "string" && msg.nonce.trim()) {
        if (sessionNonceRef.current === null || msg.forceSync === true) {
          sessionNonceRef.current = msg.nonce;
        } else if (sessionNonceRef.current !== msg.nonce) {
          return;
        }
      }
      if (msg.type === WAESY_APP_PREVIEW_STATE && msg.payload) {
        const payload = msg.payload as PreviewStatePayload;
        const nextMode =
          payload.interactionMode === "builder" || payload.interactionMode === "preview"
            ? payload.interactionMode
            : interactionModeRef.current;

        if (payload.bundle) {
          setLiveBundle(payload.bundle);
        }
        if (typeof payload.activeTabId === "string" && payload.activeTabId.trim()) {
          const parentTabChanged = payload.activeTabId !== lastParentTabIdRef.current;
          lastParentTabIdRef.current = payload.activeTabId;
          if (parentTabChanged || nextMode === "builder") {
            setControlledTabId(payload.activeTabId);
          }
        }
        if (payload.activeCity !== undefined) {
          setControlledCity(payload.activeCity);
        }
        if (payload.selectedSectionId !== undefined) {
          setSelectedSectionId(payload.selectedSectionId);
        }
        if (payload.selectedTarget !== undefined) {
          setSelectedTarget(payload.selectedTarget);
          if (payload.selectedTarget?.kind === "section") {
            setSelectedSectionId(payload.selectedTarget.id);
          } else {
            setSelectedSectionId(null);
          }
        }
        if (payload.interactionMode === "builder" || payload.interactionMode === "preview") {
          setInteractionMode(payload.interactionMode);
        }
      }
    };

    window.addEventListener("message", handleMessage);
    notifyReady();

    return () => {
      window.removeEventListener("message", handleMessage);
    };
  }, [slug]);

  useEffect(() => {
    if (interactionMode !== "builder" || !selectedSectionId || typeof document === "undefined") return;
    const escaped =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(selectedSectionId)
        : selectedSectionId.replace(/["\\]/g, "\\$&");
    const targetEl = document.querySelector<HTMLElement>(`[data-section-id="${escaped}"]`);
    targetEl?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [interactionMode, selectedSectionId]);

  if (!liveBundle) {
    return (
      <div className="min-h-dvh bg-background flex items-center justify-center p-6">
        <EmptyState
          title="Aguardando prévia do Studio"
          description="Conectando ao painel para exibir o aplicativo em tempo real."
        />
      </div>
    );
  }

  const postToParent = (payload: Record<string, unknown>) => {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(payload, window.location.origin);
      }
    } catch {
      // Frame pai inacessível
    }
  };

  const handleBuilderClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (interactionMode !== "builder") {
      return;
    }

    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Permite ações explícitas da barra flutuante do Construtor
    const actionBtn = target.closest<HTMLElement>("[data-builder-action]");
    if (actionBtn) {
      e.preventDefault();
      e.stopPropagation();
      const action = actionBtn.getAttribute("data-builder-action") as PreviewSectionQuickAction | null;
      const secId = actionBtn.getAttribute("data-builder-section-id");
      if (action && secId) {
        postToParent({
          type: WAESY_APP_PREVIEW_SECTION_ACTION,
          action,
          sectionId: secId,
          slug,
        });
      }
      return;
    }

    // Modo Construtor: bloqueia 100% da navegação/cliques nativos do app
    e.preventDefault();
    e.stopPropagation();

    const chromeEl = target.closest<HTMLElement>("[data-app-chrome]");
    const chromeKind = chromeEl?.getAttribute("data-app-chrome");
    if (chromeKind === "header" || chromeKind === "bottom_nav") {
      const nextTarget: BrandedAppSelectedTarget = { kind: chromeKind };
      setSelectedTarget(nextTarget);
      setSelectedSectionId(null);
      postToParent({
        type: WAESY_APP_PREVIEW_SELECT_TARGET,
        target: nextTarget,
        slug,
      });
      return;
    }

    const childNodeEl = target.closest<HTMLElement>("[data-node-id]");
    const childNodeId = childNodeEl?.getAttribute("data-node-id") || null;

    const sectionEl = target.closest<HTMLElement>("[data-section-id]");
    const sectionId = sectionEl?.getAttribute("data-section-id");
    if (!sectionId) return;

    const nextTarget: BrandedAppSelectedTarget = {
      kind: "section",
      id: sectionId,
      childNodeId: childNodeId && childNodeId !== sectionId ? childNodeId : null,
    };
    setSelectedSectionId(sectionId);
    setSelectedTarget(nextTarget);
    postToParent({
      type: WAESY_APP_PREVIEW_SELECT_TARGET,
      target: nextTarget,
      slug,
    });
    postToParent({
      type: WAESY_APP_PREVIEW_SELECT_SECTION,
      sectionId,
      childNodeId: nextTarget.childNodeId,
      slug,
    });
  };

  const handleBuilderInteractionBlock = (e: React.SyntheticEvent<HTMLDivElement>) => {
    if (interactionMode !== "builder") return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("[data-builder-action]")) return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      data-builder-mode={interactionMode}
      data-selected-node-id={selectedTarget?.kind === "section" ? selectedTarget.childNodeId || "" : ""}
      onClickCapture={handleBuilderClickCapture}
      onSubmitCapture={handleBuilderInteractionBlock}
      onFocusCapture={(e) => {
        if (interactionMode !== "builder") return;
        const target = e.target as HTMLElement | null;
        if (target?.closest("[data-builder-action]")) return;
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
          target.blur();
        }
      }}
    >
      <BrandedAppShell
        bundle={liveBundle}
        isPreview
        builderMode={interactionMode === "builder"}
        controlledTabId={controlledTabId}
        onTabChange={(nextTabId) => {
          setControlledTabId(nextTabId);
          lastParentTabIdRef.current = nextTabId;
          postToParent({
            type: WAESY_APP_PREVIEW_TAB_CHANGE,
            tabId: nextTabId,
            slug,
          });
        }}
        controlledCity={controlledCity}
        selectedSectionId={selectedSectionId}
        selectedTarget={selectedTarget}
      />
    </div>
  );
}
