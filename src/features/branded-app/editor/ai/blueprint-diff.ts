/**
 * blueprint-diff.ts — Validador Determinístico e Motor de Diff para o Arquiteto IA Real (Onda 8).
 * - Valida 100% do blueprint retornado por executeUnifiedAiCall contra AppDocumentSchema +
 *   validateAppDocumentIntegrity + ownership do tenant (rejeita cross-tenant e URLs proibidas).
 * - Gera diff estruturado (telas adicionadas/alteradas, seções, tema, chrome) para preview
 *   em sessão temporária e aplicação parcial ou total undoable, NUNCA autopublicando.
 */

import {
  AppDocumentSchema,
  validateAppDocumentIntegrity,
  type AppDocument,
  type AppDocumentValidationIssue,
} from "../../model/app-document.schema";
import type { AppDocumentCommand } from "../../model/app-document.commands";

export interface AiBlueprintDiffItem {
  scope: "theme" | "chrome" | "navigation" | "screen" | "node";
  action: "added" | "updated" | "removed";
  targetId: string;
  label: string;
  detail: string;
}

export interface AiBlueprintValidationResult {
  accepted: boolean;
  document?: AppDocument;
  issues: AppDocumentValidationIssue[];
  crossTenantRejected?: boolean;
  diff: AiBlueprintDiffItem[];
}

export function validateAndDiffAiBlueprint(params: {
  expectedAppId: string;
  currentDocument: AppDocument;
  candidateRaw: unknown;
}): AiBlueprintValidationResult {
  const { expectedAppId, currentDocument, candidateRaw } = params;

  const parsed = AppDocumentSchema.safeParse(candidateRaw);
  if (!parsed.success) {
    return {
      accepted: false,
      issues: parsed.error.issues.map((i) => ({
        code: "SCHEMA_ERROR",
        path: i.path.join(".") || "$",
        message: i.message,
      })),
      diff: [],
    };
  }

  const candidate = parsed.data;

  // Bloqueio Zero-Trust contra injeção cross-tenant
  if (candidate.appId !== expectedAppId) {
    return {
      accepted: false,
      crossTenantRejected: true,
      issues: [
        {
          code: "SCHEMA_ERROR",
          path: "appId",
          message: `Blueprint cross-tenant rejeitado: esperado "${expectedAppId}", recebido "${candidate.appId}".`,
        },
      ],
      diff: [],
    };
  }

  const integrity = validateAppDocumentIntegrity(candidate);
  if (!integrity.valid) {
    return {
      accepted: false,
      issues: integrity.issues,
      diff: [],
    };
  }

  const diff: AiBlueprintDiffItem[] = [];

  // Diff de Tema
  if (JSON.stringify(currentDocument.theme) !== JSON.stringify(candidate.theme)) {
    diff.push({
      scope: "theme",
      action: "updated",
      targetId: "theme",
      label: "Tema & Paleta",
      detail: `${currentDocument.theme.primaryColor}/${currentDocument.theme.surfaceStyle} → ${candidate.theme.primaryColor}/${candidate.theme.surfaceStyle}`,
    });
  }

  // Diff de Chrome
  if (JSON.stringify(currentDocument.chrome) !== JSON.stringify(candidate.chrome)) {
    diff.push({
      scope: "chrome",
      action: "updated",
      targetId: "chrome",
      label: "Cabeçalho (Chrome)",
      detail: `${currentDocument.chrome.variant} → ${candidate.chrome.variant}`,
    });
  }

  // Diff de Navegação
  if (JSON.stringify(currentDocument.navigation) !== JSON.stringify(candidate.navigation)) {
    diff.push({
      scope: "navigation",
      action: "updated",
      targetId: "navigation",
      label: "Navegação",
      detail: `${currentDocument.navigation.items.length} → ${candidate.navigation.items.length} item(ns) (${candidate.navigation.mode})`,
    });
  }

  // Diff de Telas
  const prevScreenMap = new Map(currentDocument.screens.map((s) => [s.id, s]));
  const nextScreenMap = new Map(candidate.screens.map((s) => [s.id, s]));

  for (const s of candidate.screens) {
    const prev = prevScreenMap.get(s.id);
    if (!prev) {
      diff.push({
        scope: "screen",
        action: "added",
        targetId: s.id,
        label: `Tela "${s.title}"`,
        detail: `${s.rootNodeIds.length} bloco(s) raiz`,
      });
    } else if (JSON.stringify(prev) !== JSON.stringify(s)) {
      diff.push({
        scope: "screen",
        action: "updated",
        targetId: s.id,
        label: `Tela "${s.title}"`,
        detail: `${prev.rootNodeIds.length} → ${s.rootNodeIds.length} bloco(s)`,
      });
    }
  }

  for (const s of currentDocument.screens) {
    if (!nextScreenMap.has(s.id)) {
      diff.push({
        scope: "screen",
        action: "removed",
        targetId: s.id,
        label: `Tela "${s.title}"`,
        detail: "Removida na proposta",
      });
    }
  }

  // Diff de Nós
  for (const [id, node] of Object.entries(candidate.nodes)) {
    const prev = currentDocument.nodes[id];
    if (!prev) {
      diff.push({
        scope: "node",
        action: "added",
        targetId: id,
        label: node.name || node.type,
        detail: `Novo bloco (${node.type})`,
      });
    } else if (JSON.stringify(prev) !== JSON.stringify(node)) {
      diff.push({
        scope: "node",
        action: "updated",
        targetId: id,
        label: node.name || node.type,
        detail: `Propriedades atualizadas`,
      });
    }
  }

  return {
    accepted: true,
    document: candidate,
    issues: [],
    diff,
  };
}

/**
 * Converte um blueprint validado em comando único undoable (aplicação total ou parcial por escopo).
 */
export function buildUndoableAiApplyCommand(params: {
  currentDocument: AppDocument;
  approvedBlueprint: AppDocument;
  applyScopes?: {
    theme?: boolean;
    chrome?: boolean;
    navigation?: boolean;
    screensAndNodes?: boolean;
  };
}): AppDocumentCommand {
  const scopes = {
    theme: true,
    chrome: true,
    navigation: true,
    screensAndNodes: true,
    ...(params.applyScopes || {}),
  };

  return {
    type: "apply_template",
    templateId: params.approvedBlueprint.templateId || params.currentDocument.templateId || "ai_blueprint",
    vertical: params.approvedBlueprint.vertical,
    theme: scopes.theme ? params.approvedBlueprint.theme : params.currentDocument.theme,
    chrome: scopes.chrome ? params.approvedBlueprint.chrome : params.currentDocument.chrome,
    navigation: scopes.navigation
      ? params.approvedBlueprint.navigation
      : params.currentDocument.navigation,
    screens: scopes.screensAndNodes
      ? params.approvedBlueprint.screens
      : params.currentDocument.screens,
    nodes: scopes.screensAndNodes
      ? params.approvedBlueprint.nodes
      : params.currentDocument.nodes,
    assets: scopes.screensAndNodes ? params.approvedBlueprint.assets : undefined,
  };
}
