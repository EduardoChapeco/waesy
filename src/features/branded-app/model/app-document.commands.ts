/**
 * app-document.commands.ts — Motor de Comandos Imutáveis com Structural Sharing.
 * Toda mutação do AppDocument passa por aqui: inserção, movimentação, remoção, duplicação com
 * remapeamento de IDs, edição de props/estilo/tema/chrome/navegação, verificação de dependências
 * de telas/assets e aplicação atômica de template.
 */

import type {
  AppAssetMeta,
  AppChromeConfig,
  AppDocument,
  AppNavigationConfig,
  AppThemeConfig,
  AppVertical,
  NodeStyleOverrides,
  NodeVisibility,
  ScreenDefinition,
  VisualNode,
} from "./app-document.schema";

export type AppDocumentCommand =
  | {
      type: "insert_node";
      screenId: string;
      parentNodeId?: string | null;
      index?: number;
      node: VisualNode;
      extraNodes?: Record<string, VisualNode>;
    }
  | {
      type: "move_node";
      screenId: string;
      nodeId: string;
      fromParentId?: string | null;
      toParentId?: string | null;
      toIndex: number;
    }
  | {
      type: "remove_node";
      screenId: string;
      nodeId: string;
      parentNodeId?: string | null;
    }
  | {
      type: "duplicate_node";
      screenId: string;
      nodeId: string;
      parentNodeId?: string | null;
      idPrefix?: string;
    }
  | {
      type: "set_node_props";
      nodeId: string;
      patch: Record<string, unknown>;
    }
  | {
      type: "set_node_style";
      nodeId: string;
      patch: Partial<NodeStyleOverrides>;
    }
  | {
      type: "reset_node_style";
      nodeId: string;
      property?: keyof NodeStyleOverrides;
    }
  | {
      type: "set_node_visibility";
      nodeId: string;
      patch: Partial<NodeVisibility>;
    }
  | {
      type: "set_node_meta";
      nodeId: string;
      name?: string;
      locked?: boolean;
    }
  | {
      type: "set_theme";
      patch: Partial<AppThemeConfig>;
    }
  | {
      type: "set_chrome";
      patch: Partial<AppChromeConfig>;
    }
  | {
      type: "set_navigation";
      navigation: AppNavigationConfig;
    }
  | {
      type: "add_screen";
      screen: ScreenDefinition;
    }
  | {
      type: "update_screen";
      screenId: string;
      patch: Partial<Omit<ScreenDefinition, "id">>;
    }
  | {
      type: "remove_screen";
      screenId: string;
      reallocateToScreenId?: string | null;
    }
  | {
      type: "register_asset";
      asset: AppAssetMeta;
    }
  | {
      type: "remove_asset";
      assetId: string;
      force?: boolean;
    }
  | {
      type: "apply_template";
      templateId: string;
      vertical: AppVertical;
      theme: AppThemeConfig;
      chrome: AppChromeConfig;
      navigation: AppNavigationConfig;
      screens: ScreenDefinition[];
      nodes: Record<string, VisualNode>;
      assets?: Record<string, AppAssetMeta>;
    };

export interface CommandDependencyReport {
  blocked: boolean;
  reason?: string;
  referencingNavItemIds?: string[];
  referencingNodeIds?: string[];
  referencingChromeFields?: string[];
}

export interface CommandExecutionResult {
  document: AppDocument;
  changed: boolean;
  createdNodeId?: string;
  dependencyReport?: CommandDependencyReport;
}

let monotonicSeq = 0;

export function createStableNodeId(prefix = "node"): string {
  monotonicSeq += 1;
  const rnd =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : `${Date.now().toString(36)}_${monotonicSeq.toString(36)}`;
  return `${prefix}_${rnd}`;
}

export function findScreenDependencies(
  doc: AppDocument,
  screenId: string,
): CommandDependencyReport {
  const referencingNavItemIds = doc.navigation.items
    .filter((item) => item.screenId === screenId)
    .map((item) => item.id);

  const referencingNodeIds: string[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (
      (node.type === "button" || node.type === "service_tile") &&
      node.props.action.type === "navigate_screen" &&
      node.props.action.screenId === screenId
    ) {
      referencingNodeIds.push(node.id);
    } else if (
      node.type === "image" &&
      node.props.action?.type === "navigate_screen" &&
      node.props.action.screenId === screenId
    ) {
      referencingNodeIds.push(node.id);
    }
  }

  const blocked = referencingNavItemIds.length > 0 || referencingNodeIds.length > 0;
  return {
    blocked,
    reason: blocked
      ? `Tela "${screenId}" ainda é referenciada por ${referencingNavItemIds.length} item(ns) de navegação e ${referencingNodeIds.length} nó(s).`
      : undefined,
    referencingNavItemIds,
    referencingNodeIds,
  };
}

export function findAssetDependencies(
  doc: AppDocument,
  assetId: string,
): CommandDependencyReport {
  const referencingChromeFields: string[] = [];
  if (doc.chrome.logoAssetId === assetId) referencingChromeFields.push("logoAssetId");
  if (doc.chrome.coverAssetId === assetId) referencingChromeFields.push("coverAssetId");

  const referencingNavItemIds = doc.navigation.items
    .filter((item) => item.iconAssetId === assetId)
    .map((item) => item.id);

  const referencingNodeIds: string[] = [];
  for (const node of Object.values(doc.nodes)) {
    if ((node.type === "button" || node.type === "service_tile") && node.props.imageAssetId === assetId) {
      referencingNodeIds.push(node.id);
    } else if (node.type === "image" && node.props.assetId === assetId) {
      referencingNodeIds.push(node.id);
    }
  }

  const blocked =
    referencingChromeFields.length > 0 ||
    referencingNavItemIds.length > 0 ||
    referencingNodeIds.length > 0;

  return {
    blocked,
    reason: blocked
      ? `Asset "${assetId}" está em uso em ${referencingNodeIds.length} nó(s), ${referencingNavItemIds.length} aba(s) e ${referencingChromeFields.length} campo(s) de chrome.`
      : undefined,
    referencingChromeFields,
    referencingNavItemIds,
    referencingNodeIds,
  };
}

function collectSubtreeIds(nodes: Record<string, VisualNode>, rootId: string, out = new Set<string>()): Set<string> {
  if (out.has(rootId)) return out;
  const node = nodes[rootId];
  if (!node) return out;
  out.add(rootId);
  for (const childId of node.childIds || []) {
    collectSubtreeIds(nodes, childId, out);
  }
  return out;
}

function cloneSubtreeWithFreshIds(
  nodes: Record<string, VisualNode>,
  rootId: string,
  idPrefix: string,
): { newRootId: string; clonedNodes: Record<string, VisualNode> } {
  const idMap = new Map<string, string>();
  const subtreeIds = Array.from(collectSubtreeIds(nodes, rootId));
  for (const oldId of subtreeIds) {
    idMap.set(oldId, createStableNodeId(idPrefix));
  }

  const clonedNodes: Record<string, VisualNode> = {};
  for (const oldId of subtreeIds) {
    const orig = nodes[oldId];
    if (!orig) continue;
    const newId = idMap.get(oldId)!;
    const deepProps = JSON.parse(JSON.stringify(orig.props));
    const deepStyle = orig.style ? JSON.parse(JSON.stringify(orig.style)) : undefined;
    const deepVis = orig.visibility ? JSON.parse(JSON.stringify(orig.visibility)) : undefined;
    const remappedChildren = orig.childIds
      ? orig.childIds.map((cid) => idMap.get(cid) || cid)
      : undefined;

    clonedNodes[newId] = {
      ...orig,
      id: newId,
      props: deepProps,
      ...(deepStyle ? { style: deepStyle } : {}),
      ...(deepVis ? { visibility: deepVis } : {}),
      ...(remappedChildren ? { childIds: remappedChildren } : {}),
    } as VisualNode;
  }

  return { newRootId: idMap.get(rootId)!, clonedNodes };
}

export function executeAppDocumentCommand(
  doc: AppDocument,
  command: AppDocumentCommand,
): CommandExecutionResult {
  switch (command.type) {
    case "insert_node": {
      const screenIdx = doc.screens.findIndex((s) => s.id === command.screenId);
      if (screenIdx === -1) return { document: doc, changed: false };

      const nextNodes: Record<string, VisualNode> = {
        ...doc.nodes,
        ...(command.extraNodes || {}),
        [command.node.id]: command.node,
      };

      if (command.parentNodeId) {
        const parent = nextNodes[command.parentNodeId];
        if (!parent) return { document: doc, changed: false };
        const currentChildren = [...(parent.childIds || [])];
        const insertAt =
          typeof command.index === "number"
            ? Math.max(0, Math.min(command.index, currentChildren.length))
            : currentChildren.length;
        currentChildren.splice(insertAt, 0, command.node.id);
        nextNodes[parent.id] = { ...parent, childIds: currentChildren } as VisualNode;
        return {
          document: { ...doc, nodes: nextNodes },
          changed: true,
          createdNodeId: command.node.id,
        };
      }

      const targetScreen = doc.screens[screenIdx];
      const nextRootIds = [...targetScreen.rootNodeIds];
      const insertAt =
        typeof command.index === "number"
          ? Math.max(0, Math.min(command.index, nextRootIds.length))
          : nextRootIds.length;
      nextRootIds.splice(insertAt, 0, command.node.id);

      const nextScreens = [...doc.screens];
      nextScreens[screenIdx] = { ...targetScreen, rootNodeIds: nextRootIds };
      return {
        document: { ...doc, screens: nextScreens, nodes: nextNodes },
        changed: true,
        createdNodeId: command.node.id,
      };
    }

    case "move_node": {
      const screenIdx = doc.screens.findIndex((s) => s.id === command.screenId);
      if (screenIdx === -1 || !doc.nodes[command.nodeId]) {
        return { document: doc, changed: false };
      }

      const nextNodes = { ...doc.nodes };
      const nextScreens = [...doc.screens];
      const screen = nextScreens[screenIdx];

      // Remove from source list
      if (command.fromParentId) {
        const fromParent = nextNodes[command.fromParentId];
        if (!fromParent) return { document: doc, changed: false };
        const filtered = (fromParent.childIds || []).filter((id) => id !== command.nodeId);
        nextNodes[fromParent.id] = { ...fromParent, childIds: filtered } as VisualNode;
      } else {
        nextScreens[screenIdx] = {
          ...screen,
          rootNodeIds: screen.rootNodeIds.filter((id) => id !== command.nodeId),
        };
      }

      // Insert into destination list
      if (command.toParentId) {
        const toParent = nextNodes[command.toParentId];
        if (!toParent) return { document: doc, changed: false };
        const list = [...(toParent.childIds || [])];
        const idx = Math.max(0, Math.min(command.toIndex, list.length));
        list.splice(idx, 0, command.nodeId);
        nextNodes[toParent.id] = { ...toParent, childIds: list } as VisualNode;
      } else {
        const updatedScreen = nextScreens[screenIdx];
        const list = [...updatedScreen.rootNodeIds];
        const idx = Math.max(0, Math.min(command.toIndex, list.length));
        list.splice(idx, 0, command.nodeId);
        nextScreens[screenIdx] = { ...updatedScreen, rootNodeIds: list };
      }

      return {
        document: { ...doc, screens: nextScreens, nodes: nextNodes },
        changed: true,
      };
    }

    case "remove_node": {
      const screenIdx = doc.screens.findIndex((s) => s.id === command.screenId);
      if (screenIdx === -1 || !doc.nodes[command.nodeId]) {
        return { document: doc, changed: false };
      }

      const toDelete = collectSubtreeIds(doc.nodes, command.nodeId);
      const nextNodes: Record<string, VisualNode> = {};
      for (const [k, v] of Object.entries(doc.nodes)) {
        if (!toDelete.has(k)) nextNodes[k] = v;
      }

      const nextScreens = [...doc.screens];
      if (command.parentNodeId && nextNodes[command.parentNodeId]) {
        const parent = nextNodes[command.parentNodeId];
        nextNodes[parent.id] = {
          ...parent,
          childIds: (parent.childIds || []).filter((id) => id !== command.nodeId),
        } as VisualNode;
      } else {
        const screen = nextScreens[screenIdx];
        nextScreens[screenIdx] = {
          ...screen,
          rootNodeIds: screen.rootNodeIds.filter((id) => id !== command.nodeId),
        };
      }

      return {
        document: { ...doc, screens: nextScreens, nodes: nextNodes },
        changed: true,
      };
    }

    case "duplicate_node": {
      const screenIdx = doc.screens.findIndex((s) => s.id === command.screenId);
      if (screenIdx === -1 || !doc.nodes[command.nodeId]) {
        return { document: doc, changed: false };
      }
      const { newRootId, clonedNodes } = cloneSubtreeWithFreshIds(
        doc.nodes,
        command.nodeId,
        command.idPrefix || "dup",
      );
      const nextNodes = { ...doc.nodes, ...clonedNodes };

      if (command.parentNodeId && nextNodes[command.parentNodeId]) {
        const parent = nextNodes[command.parentNodeId];
        const list = [...(parent.childIds || [])];
        const origIdx = list.indexOf(command.nodeId);
        list.splice(origIdx >= 0 ? origIdx + 1 : list.length, 0, newRootId);
        nextNodes[parent.id] = { ...parent, childIds: list } as VisualNode;
        return {
          document: { ...doc, nodes: nextNodes },
          changed: true,
          createdNodeId: newRootId,
        };
      }

      const screen = doc.screens[screenIdx];
      const list = [...screen.rootNodeIds];
      const origIdx = list.indexOf(command.nodeId);
      list.splice(origIdx >= 0 ? origIdx + 1 : list.length, 0, newRootId);
      const nextScreens = [...doc.screens];
      nextScreens[screenIdx] = { ...screen, rootNodeIds: list };

      return {
        document: { ...doc, screens: nextScreens, nodes: nextNodes },
        changed: true,
        createdNodeId: newRootId,
      };
    }

    case "set_node_props": {
      const existing = doc.nodes[command.nodeId];
      if (!existing) return { document: doc, changed: false };
      // Structural sharing: ONLY the target node changes reference; all sibling nodes stay ===
      const updatedNode = {
        ...existing,
        props: {
          ...(existing.props as Record<string, unknown>),
          ...command.patch,
        },
      } as VisualNode;
      return {
        document: {
          ...doc,
          nodes: {
            ...doc.nodes,
            [command.nodeId]: updatedNode,
          },
        },
        changed: true,
      };
    }

    case "set_node_style": {
      const existing = doc.nodes[command.nodeId];
      if (!existing) return { document: doc, changed: false };
      const updatedNode = {
        ...existing,
        style: {
          ...(existing.style || {}),
          ...command.patch,
        },
      } as VisualNode;
      return {
        document: {
          ...doc,
          nodes: {
            ...doc.nodes,
            [command.nodeId]: updatedNode,
          },
        },
        changed: true,
      };
    }

    case "reset_node_style": {
      const existing = doc.nodes[command.nodeId];
      if (!existing || !existing.style) return { document: doc, changed: false };
      let nextStyle: NodeStyleOverrides | undefined;
      if (command.property) {
        const copy = { ...existing.style };
        delete copy[command.property];
        nextStyle = Object.keys(copy).length > 0 ? copy : undefined;
      } else {
        nextStyle = undefined;
      }
      const updatedNode = { ...existing, style: nextStyle } as VisualNode;
      return {
        document: {
          ...doc,
          nodes: { ...doc.nodes, [command.nodeId]: updatedNode },
        },
        changed: true,
      };
    }

    case "set_node_visibility": {
      const existing = doc.nodes[command.nodeId];
      if (!existing) return { document: doc, changed: false };
      const updatedNode = {
        ...existing,
        visibility: {
          visible: true,
          showOnMobile: true,
          showOnDesktop: true,
          requiresAuth: false,
          ...(existing.visibility || {}),
          ...command.patch,
        },
      } as VisualNode;
      return {
        document: {
          ...doc,
          nodes: { ...doc.nodes, [command.nodeId]: updatedNode },
        },
        changed: true,
      };
    }

    case "set_node_meta": {
      const existing = doc.nodes[command.nodeId];
      if (!existing) return { document: doc, changed: false };
      const updatedNode = {
        ...existing,
        ...(command.name !== undefined ? { name: command.name } : {}),
        ...(command.locked !== undefined ? { locked: command.locked } : {}),
      } as VisualNode;
      return {
        document: {
          ...doc,
          nodes: { ...doc.nodes, [command.nodeId]: updatedNode },
        },
        changed: true,
      };
    }

    case "set_theme": {
      return {
        document: {
          ...doc,
          theme: {
            ...doc.theme,
            ...command.patch,
            buttons: command.patch.buttons
              ? {
                  primary: { ...doc.theme.buttons.primary, ...(command.patch.buttons.primary || {}) },
                  secondary: { ...doc.theme.buttons.secondary, ...(command.patch.buttons.secondary || {}) },
                }
              : doc.theme.buttons,
          },
        },
        changed: true,
      };
    }

    case "set_chrome": {
      return {
        document: {
          ...doc,
          chrome: { ...doc.chrome, ...command.patch },
        },
        changed: true,
      };
    }

    case "set_navigation": {
      return {
        document: { ...doc, navigation: command.navigation },
        changed: true,
      };
    }

    case "add_screen": {
      if (doc.screens.some((s) => s.id === command.screen.id || s.slug === command.screen.slug)) {
        return { document: doc, changed: false };
      }
      return {
        document: { ...doc, screens: [...doc.screens, command.screen] },
        changed: true,
      };
    }

    case "update_screen": {
      const idx = doc.screens.findIndex((s) => s.id === command.screenId);
      if (idx === -1) return { document: doc, changed: false };
      const nextScreens = [...doc.screens];
      nextScreens[idx] = { ...nextScreens[idx], ...command.patch };
      return {
        document: { ...doc, screens: nextScreens },
        changed: true,
      };
    }

    case "remove_screen": {
      if (doc.screens.length <= 1) {
        return {
          document: doc,
          changed: false,
          dependencyReport: {
            blocked: true,
            reason: "Não é possível remover a última tela do aplicativo.",
          },
        };
      }
      const targetScreen = doc.screens.find((s) => s.id === command.screenId);
      if (!targetScreen) return { document: doc, changed: false };

      const deps = findScreenDependencies(doc, command.screenId);
      if (deps.blocked && !command.reallocateToScreenId) {
        return {
          document: doc,
          changed: false,
          dependencyReport: deps,
        };
      }

      const reallocateId = command.reallocateToScreenId;
      if (reallocateId && !doc.screens.some((s) => s.id === reallocateId && s.id !== command.screenId)) {
        return {
          document: doc,
          changed: false,
          dependencyReport: {
            blocked: true,
            reason: `Tela de destino de realocação "${reallocateId}" é inválida.`,
          },
        };
      }

      // Remove nodes belonging exclusively to this screen
      const removedNodeIds = new Set<string>();
      for (const rootId of targetScreen.rootNodeIds) {
        collectSubtreeIds(doc.nodes, rootId, removedNodeIds);
      }

      const nextNodes: Record<string, VisualNode> = {};
      for (const [k, node] of Object.entries(doc.nodes)) {
        if (removedNodeIds.has(k)) continue;
        if (
          reallocateId &&
          (node.type === "button" || node.type === "service_tile") &&
          node.props.action.type === "navigate_screen" &&
          node.props.action.screenId === command.screenId
        ) {
          nextNodes[k] = {
            ...node,
            props: {
              ...node.props,
              action: { ...node.props.action, screenId: reallocateId },
            },
          } as VisualNode;
        } else {
          nextNodes[k] = node;
        }
      }

      const nextNavItems = reallocateId
        ? doc.navigation.items.map((item) =>
            item.screenId === command.screenId ? { ...item, screenId: reallocateId } : item,
          )
        : doc.navigation.items.filter((item) => item.screenId !== command.screenId);

      return {
        document: {
          ...doc,
          screens: doc.screens.filter((s) => s.id !== command.screenId),
          nodes: nextNodes,
          navigation: { ...doc.navigation, items: nextNavItems },
        },
        changed: true,
      };
    }

    case "register_asset": {
      return {
        document: {
          ...doc,
          assets: {
            ...doc.assets,
            [command.asset.id]: command.asset,
          },
        },
        changed: true,
      };
    }

    case "remove_asset": {
      if (!doc.assets[command.assetId]) return { document: doc, changed: false };
      const deps = findAssetDependencies(doc, command.assetId);
      if (deps.blocked && !command.force) {
        return {
          document: doc,
          changed: false,
          dependencyReport: deps,
        };
      }
      const nextAssets = { ...doc.assets };
      delete nextAssets[command.assetId];
      return {
        document: { ...doc, assets: nextAssets },
        changed: true,
      };
    }

    case "apply_template": {
      return {
        document: {
          ...doc,
          templateId: command.templateId,
          vertical: command.vertical,
          theme: command.theme,
          chrome: command.chrome,
          navigation: command.navigation,
          screens: command.screens,
          nodes: command.nodes,
          assets: {
            ...doc.assets,
            ...(command.assets || {}),
          },
        },
        changed: true,
      };
    }

    default:
      return { document: doc, changed: false };
  }
}
