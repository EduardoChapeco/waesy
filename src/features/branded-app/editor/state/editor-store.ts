/**
 * editor-store.ts — Store Granular Zero-Dependência (useSyncExternalStore) para o App Studio.
 * Separa estado de documento, seleção, histórico transacional (undo/redo com coalescing),
 * estado de rede/autosave com concorrência otimista e preferências de UI da workstation.
 */

import { useSyncExternalStore } from "react";
import type { AppDocument, VisualNode } from "../../model/app-document.schema";
import {
  executeAppDocumentCommand,
  type AppDocumentCommand,
  type CommandDependencyReport,
} from "../../model/app-document.commands";
import type { BridgeTarget } from "../../bridge/protocol";

export type EditorSaveStatus =
  | "idle"
  | "dirty"
  | "saving"
  | "saved"
  | "offline"
  | "conflict"
  | "error";

export type EditorRailTool =
  | "add"
  | "screens"
  | "layers"
  | "design"
  | "media"
  | "data"
  | "ai"
  | "settings";

export interface EditorBreadcrumbItem {
  id: string;
  label: string;
  kind: "screen" | "chrome" | "node";
}

export interface EditorSelectionState {
  activeScreenId: string;
  target: BridgeTarget;
  hoveredNodeId: string | null;
}

export interface EditorSaveState {
  status: EditorSaveStatus;
  lastSavedRevision: number;
  serverRevision: number;
  lastSavedAt: string | null;
  errorMessage: string | null;
}

export interface EditorWorkspaceUiState {
  activeTool: EditorRailTool;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  leftPanelWidth: number;
  rightPanelWidth: number;
  device: "mobile" | "desktop";
  zoomMode: "fit" | "100";
  interactionMode: "builder" | "preview";
  previewCity: string;
  systemScreen: "none" | "splash" | "offline" | "auth";
}

interface HistoryEntry {
  document: AppDocument;
  coalesceKey?: string;
  timestamp: number;
}

export interface EditorStoreSnapshot {
  document: AppDocument;
  revision: number;
  selection: EditorSelectionState;
  save: EditorSaveState;
  workspaceUi: EditorWorkspaceUiState;
  canUndo: boolean;
  canRedo: boolean;
  lastCommand: { seq: number; baseRevision: number; nextRevision: number; command: AppDocumentCommand } | null;
}

export interface DispatchOptions {
  /** Agrupa edições contínuas (ex: digitação em input) em 1 entrada no undo/redo */
  coalesceKey?: string;
  coalesceWindowMs?: number;
  skipHistory?: boolean;
}

export interface EditorStore {
  getSnapshot: () => EditorStoreSnapshot;
  subscribe: (listener: () => void) => () => void;
  dispatch: (
    command: AppDocumentCommand,
    options?: DispatchOptions,
  ) => { changed: boolean; createdNodeId?: string; dependencyReport?: CommandDependencyReport };
  undo: () => boolean;
  redo: () => boolean;
  selectTarget: (target: BridgeTarget | null | undefined) => void;
  setActiveScreen: (screenId: string) => void;
  setHoveredNode: (nodeId: string | null) => void;
  updateWorkspaceUi: (patch: Partial<EditorWorkspaceUiState>) => void;
  setSaveState: (patch: Partial<EditorSaveState>) => void;
  replaceDocumentFromServer: (doc: AppDocument, serverRevision: number) => void;
  getBreadcrumb: () => EditorBreadcrumbItem[];
}

const HISTORY_LIMIT = 50;
const DEFAULT_COALESCE_MS = 600;
const WORKSPACE_PREFS_STORAGE_KEY = "waesy_app_studio_workspace_ui_v2";

function loadWorkspaceUiPrefs(): Partial<EditorWorkspaceUiState> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(WORKSPACE_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveWorkspaceUiPrefs(ui: EditorWorkspaceUiState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      WORKSPACE_PREFS_STORAGE_KEY,
      JSON.stringify({
        activeTool: ui.activeTool,
        leftPanelOpen: ui.leftPanelOpen,
        rightPanelOpen: ui.rightPanelOpen,
        leftPanelWidth: ui.leftPanelWidth,
        rightPanelWidth: ui.rightPanelWidth,
        device: ui.device,
        zoomMode: ui.zoomMode,
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function findNodeAncestorChain(
  doc: AppDocument,
  screenId: string,
  targetNodeId: string,
): VisualNode[] {
  const screen = doc.screens.find((s) => s.id === screenId);
  if (!screen) return [];

  const path: VisualNode[] = [];
  const dfs = (id: string, visited: Set<string>): boolean => {
    if (visited.has(id)) return false;
    const node = doc.nodes[id];
    if (!node) return false;
    visited.add(id);
    path.push(node);
    if (id === targetNodeId) return true;
    for (const cid of node.childIds || []) {
      if (dfs(cid, visited)) return true;
    }
    path.pop();
    return false;
  };

  for (const rootId of screen.rootNodeIds) {
    if (dfs(rootId, new Set<string>())) return path;
  }
  return [];
}

export function createEditorStore(
  initialDocument: AppDocument,
  initialServerRevision = 1,
): EditorStore {
  const persistedUi = loadWorkspaceUiPrefs();
  let past: HistoryEntry[] = [];
  let future: HistoryEntry[] = [];
  let commandSeq = 0;

  let snapshot: EditorStoreSnapshot = {
    document: initialDocument,
    revision: initialServerRevision,
    selection: {
      activeScreenId: initialDocument.screens[0]?.id || "home",
      target: { kind: "none" },
      hoveredNodeId: null,
    },
    save: {
      status: "saved",
      lastSavedRevision: initialServerRevision,
      serverRevision: initialServerRevision,
      lastSavedAt: null,
      errorMessage: null,
    },
    workspaceUi: {
      activeTool: "design",
      leftPanelOpen: true,
      rightPanelOpen: true,
      leftPanelWidth: 296,
      rightPanelWidth: 316,
      device: "mobile",
      zoomMode: "fit",
      interactionMode: "builder",
      previewCity: "",
      systemScreen: "none",
      ...persistedUi,
    },
    canUndo: false,
    canRedo: false,
    lastCommand: null,
  };

  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  return {
    getSnapshot: () => snapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    dispatch(command, options = {}) {
      const prevDoc = snapshot.document;
      const result = executeAppDocumentCommand(prevDoc, command);
      if (!result.changed) {
        return {
          changed: false,
          createdNodeId: result.createdNodeId,
          dependencyReport: result.dependencyReport,
        };
      }

      const now = Date.now();
      if (!options.skipHistory) {
        const lastEntry = past[past.length - 1];
        const coalesceWindow = options.coalesceWindowMs ?? DEFAULT_COALESCE_MS;
        const shouldCoalesce =
          Boolean(options.coalesceKey) &&
          Boolean(lastEntry) &&
          lastEntry.coalesceKey === options.coalesceKey &&
          now - lastEntry.timestamp <= coalesceWindow;

        if (shouldCoalesce) {
          // Mantém o estado anterior original da transação e apenas atualiza timestamp
          past = [
            ...past.slice(0, -1),
            { ...lastEntry, timestamp: now },
          ];
        } else {
          past = [
            ...past.slice(-(HISTORY_LIMIT - 1)),
            { document: prevDoc, coalesceKey: options.coalesceKey, timestamp: now },
          ];
        }
        future = [];
      }

      const baseRevision = snapshot.revision;
      const nextRevision = baseRevision + 1;
      commandSeq += 1;

      // Garante que activeScreenId continue válido após apply_template / remove_screen
      const nextActiveScreenId = result.document.screens.some(
        (s) => s.id === snapshot.selection.activeScreenId,
      )
        ? snapshot.selection.activeScreenId
        : result.document.screens[0]?.id || "home";

      // Garante que seleção não aponte para nó removido
      let nextTarget = snapshot.selection.target;
      if (nextTarget.kind === "node" && !result.document.nodes[nextTarget.nodeId]) {
        nextTarget = { kind: "none" };
      }

      snapshot = {
        ...snapshot,
        document: result.document,
        revision: nextRevision,
        selection: {
          ...snapshot.selection,
          activeScreenId: nextActiveScreenId,
          target: nextTarget,
        },
        save: {
          ...snapshot.save,
          status: snapshot.save.status === "conflict" ? "conflict" : "dirty",
          errorMessage: null,
        },
        canUndo: past.length > 0,
        canRedo: future.length > 0,
        lastCommand: {
          seq: commandSeq,
          baseRevision,
          nextRevision,
          command,
        },
      };

      emit();
      return {
        changed: true,
        createdNodeId: result.createdNodeId,
        dependencyReport: result.dependencyReport,
      };
    },

    undo() {
      if (past.length === 0) return false;
      const previous = past[past.length - 1];
      past = past.slice(0, -1);
      future = [
        ...future.slice(-(HISTORY_LIMIT - 1)),
        { document: snapshot.document, timestamp: Date.now() },
      ];
      const nextRevision = snapshot.revision + 1;
      const nextActiveScreenId = previous.document.screens.some(
        (s) => s.id === snapshot.selection.activeScreenId,
      )
        ? snapshot.selection.activeScreenId
        : previous.document.screens[0]?.id || "home";

      snapshot = {
        ...snapshot,
        document: previous.document,
        revision: nextRevision,
        selection: {
          ...snapshot.selection,
          activeScreenId: nextActiveScreenId,
        },
        save: {
          ...snapshot.save,
          status: nextRevision === snapshot.save.lastSavedRevision ? "saved" : "dirty",
        },
        canUndo: past.length > 0,
        canRedo: future.length > 0,
        lastCommand: null,
      };
      emit();
      return true;
    },

    redo() {
      if (future.length === 0) return false;
      const next = future[future.length - 1];
      future = future.slice(0, -1);
      past = [
        ...past.slice(-(HISTORY_LIMIT - 1)),
        { document: snapshot.document, timestamp: Date.now() },
      ];
      const nextRevision = snapshot.revision + 1;
      const nextActiveScreenId = next.document.screens.some(
        (s) => s.id === snapshot.selection.activeScreenId,
      )
        ? snapshot.selection.activeScreenId
        : next.document.screens[0]?.id || "home";

      snapshot = {
        ...snapshot,
        document: next.document,
        revision: nextRevision,
        selection: {
          ...snapshot.selection,
          activeScreenId: nextActiveScreenId,
        },
        save: {
          ...snapshot.save,
          status: "dirty",
        },
        canUndo: past.length > 0,
        canRedo: future.length > 0,
        lastCommand: null,
      };
      emit();
      return true;
    },

    selectTarget(target) {
      const normalizedTarget: BridgeTarget = target ?? { kind: "none" };
      snapshot = {
        ...snapshot,
        selection: {
          ...snapshot.selection,
          target: normalizedTarget,
        },
        workspaceUi:
          normalizedTarget.kind !== "none" && !snapshot.workspaceUi.rightPanelOpen
            ? { ...snapshot.workspaceUi, rightPanelOpen: true }
            : snapshot.workspaceUi,
      };
      emit();
    },

    setActiveScreen(screenId) {
      if (!snapshot.document.screens.some((s) => s.id === screenId)) return;
      if (snapshot.selection.activeScreenId === screenId) return;
      snapshot = {
        ...snapshot,
        selection: {
          activeScreenId: screenId,
          target: { kind: "none" },
          hoveredNodeId: null,
        },
      };
      emit();
    },

    setHoveredNode(nodeId) {
      if (snapshot.selection.hoveredNodeId === nodeId) return;
      snapshot = {
        ...snapshot,
        selection: {
          ...snapshot.selection,
          hoveredNodeId: nodeId,
        },
      };
      emit();
    },

    updateWorkspaceUi(patch) {
      const nextUi = { ...snapshot.workspaceUi, ...patch };
      saveWorkspaceUiPrefs(nextUi);
      snapshot = {
        ...snapshot,
        workspaceUi: nextUi,
      };
      emit();
    },

    setSaveState(patch) {
      snapshot = {
        ...snapshot,
        save: { ...snapshot.save, ...patch },
      };
      emit();
    },

    replaceDocumentFromServer(doc, serverRevision) {
      past = [];
      future = [];
      snapshot = {
        ...snapshot,
        document: doc,
        revision: serverRevision,
        selection: {
          activeScreenId: doc.screens[0]?.id || "home",
          target: { kind: "none" },
          hoveredNodeId: null,
        },
        save: {
          status: "saved",
          lastSavedRevision: serverRevision,
          serverRevision,
          lastSavedAt: new Date().toISOString(),
          errorMessage: null,
        },
        canUndo: false,
        canRedo: false,
        lastCommand: null,
      };
      emit();
    },

    getBreadcrumb() {
      const screen = snapshot.document.screens.find(
        (s) => s.id === snapshot.selection.activeScreenId,
      );
      const items: EditorBreadcrumbItem[] = [];
      if (screen) {
        items.push({ id: screen.id, label: screen.title, kind: "screen" });
      }
      const target = snapshot.selection.target;
      if (target.kind === "chrome_header") {
        items.push({ id: "chrome_header", label: "Cabeçalho", kind: "chrome" });
      } else if (target.kind === "chrome_nav") {
        items.push({ id: "chrome_nav", label: "Navegação", kind: "chrome" });
      } else if (target.kind === "node") {
        const chain = findNodeAncestorChain(
          snapshot.document,
          snapshot.selection.activeScreenId,
          target.nodeId,
        );
        for (const node of chain) {
          items.push({
            id: node.id,
            label: node.name || node.type,
            kind: "node",
          });
        }
      }
      return items;
    },
  };
}

/**
 * Selector granular sobre useSyncExternalStore: o componente React SÓ re-renderiza
 * se `selector(snapshot)` mudar de referência (`Object.is`).
 */
export function useEditorSelector<T>(
  store: EditorStore,
  selector: (state: EditorStoreSnapshot) => T,
): T {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getSnapshot()),
    () => selector(store.getSnapshot()),
  );
}

export function useEditorNode(store: EditorStore, nodeId: string | null): VisualNode | null {
  return useEditorSelector(store, (s) => (nodeId ? s.document.nodes[nodeId] || null : null));
}

export interface AutosavePersistPayload {
  document: AppDocument;
  baseRevision: number;
  clientRevision: number;
}

export type AutosavePersistResult =
  | { ok: true; serverRevision: number }
  | { ok: false; conflict: true; serverRevision: number; message?: string }
  | { ok: false; conflict?: false; offline?: boolean; message: string };

export interface AutosaveCoordinator {
  start: () => void;
  stop: () => void;
  flushNow: () => Promise<void>;
}

/**
 * Coordenador de Autosave Coalescido (debounce 800ms), fila serializada e concorrência otimista.
 * Nunca dispara escrita a cada tecla; nunca sobrescreve conflito silenciosamente.
 */
export function createAutosaveCoordinator(params: {
  store: EditorStore;
  debounceMs?: number;
  persist: (payload: AutosavePersistPayload) => Promise<AutosavePersistResult>;
}): AutosaveCoordinator {
  const { store, persist } = params;
  const debounceMs = params.debounceMs ?? 800;

  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  let pendingAfterFlight = false;
  let unsubscribe: (() => void) | null = null;
  let lastScheduledRevision = store.getSnapshot().revision;

  const runPersist = async () => {
    const snap = store.getSnapshot();
    if (snap.save.status === "conflict") return;
    if (snap.revision <= snap.save.lastSavedRevision) return;

    if (inFlight) {
      pendingAfterFlight = true;
      return;
    }

    inFlight = true;
    const targetRevision = snap.revision;
    const baseRevision = snap.save.serverRevision;
    store.setSaveState({ status: "saving", errorMessage: null });

    try {
      const res = await persist({
        document: snap.document,
        baseRevision,
        clientRevision: targetRevision,
      });

      if (res.ok) {
        const latestSnap = store.getSnapshot();
        const stillDirty = latestSnap.revision > targetRevision;
        store.setSaveState({
          status: stillDirty ? "dirty" : "saved",
          lastSavedRevision: targetRevision,
          serverRevision: res.serverRevision,
          lastSavedAt: new Date().toISOString(),
          errorMessage: null,
        });
      } else if (res.conflict) {
        store.setSaveState({
          status: "conflict",
          serverRevision: res.serverRevision,
          errorMessage:
            res.message ||
            "Este app foi alterado em outra aba ou sessão. Recarregue ou salve uma cópia antes de continuar.",
        });
      } else {
        store.setSaveState({
          status: res.offline ? "offline" : "error",
          errorMessage: res.message,
        });
      }
    } catch (err) {
      store.setSaveState({
        status: "error",
        errorMessage: err instanceof Error ? err.message : "Falha ao salvar rascunho.",
      });
    } finally {
      inFlight = false;
      if (pendingAfterFlight && store.getSnapshot().save.status !== "conflict") {
        pendingAfterFlight = false;
        void runPersist();
      }
    }
  };

  const schedule = () => {
    const snap = store.getSnapshot();
    if (snap.save.status === "conflict") return;
    if (snap.revision === lastScheduledRevision) return;
    lastScheduledRevision = snap.revision;

    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void runPersist();
    }, debounceMs);
  };

  return {
    start() {
      if (unsubscribe) return;
      unsubscribe = store.subscribe(() => {
        const snap = store.getSnapshot();
        if (snap.save.status === "dirty") {
          schedule();
        }
      });
    },
    stop() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    },
    async flushNow() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      await runPersist();
    },
  };
}
