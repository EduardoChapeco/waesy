/**
 * protocol.ts — Protocolo Versionado de Bridge (WAESY_APP_BRIDGE_V2) entre Studio e Preview Iframe.
 * Garante validação Zod, verificação estrita de event.origin + event.source + sessionNonce,
 * patches incrementais ordenados com ACK/RESYNC e zero vazamento de segredos ou PII.
 */

import { z } from "zod";
import { AppDocumentSchema, type AppDocument } from "../model/app-document.schema";
import type { AppDocumentCommand } from "../model/app-document.commands";

export const BRIDGE_PROTOCOL_CHANNEL = "WAESY_APP_BRIDGE" as const;
export const BRIDGE_PROTOCOL_VERSION = 2 as const;

export const BridgeTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("chrome_header") }),
  z.object({ kind: z.literal("chrome_nav") }),
  z.object({
    kind: z.literal("node"),
    nodeId: z.string().min(1).max(100),
    parentNodeId: z.string().min(1).max(100).nullable().optional(),
  }),
]);
export type BridgeTarget = z.infer<typeof BridgeTargetSchema>;

export const BridgeRectSchema = z.object({
  top: z.number().finite(),
  left: z.number().finite(),
  width: z.number().finite().nonnegative(),
  height: z.number().finite().nonnegative(),
});
export type BridgeRect = z.infer<typeof BridgeRectSchema>;

export const BridgeQuickActionSchema = z.enum([
  "move_up",
  "move_down",
  "duplicate",
  "toggle_visible",
  "delete",
  "insert_after",
  "open_picker",
  "apply_starter",
]);
export type BridgeQuickAction = z.infer<typeof BridgeQuickActionSchema>;

// Mensagens Host (Editor) -> Preview (Iframe)
export const HostToPreviewMessageSchema = z.discriminatedUnion("type", [
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("INIT"),
    revision: z.number().int().nonnegative(),
    document: AppDocumentSchema,
    activeScreenId: z.string().min(1).max(80),
    interactionMode: z.enum(["builder", "preview"]),
    viewportCity: z.string().max(80).nullable().optional(),
    systemScreen: z.enum(["none", "splash", "offline", "auth"]).default("none"),
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("PATCH"),
    seq: z.number().int().positive(),
    baseRevision: z.number().int().nonnegative(),
    nextRevision: z.number().int().positive(),
    command: z.custom<AppDocumentCommand>(
      (val) => Boolean(val && typeof val === "object" && typeof (val as any).type === "string"),
      "Comando de patch inválido.",
    ),
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("RESYNC"),
    revision: z.number().int().nonnegative(),
    document: AppDocumentSchema,
    activeScreenId: z.string().min(1).max(80),
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("SELECT"),
    target: BridgeTargetSchema,
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("NAVIGATE"),
    screenId: z.string().min(1).max(80),
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("MODE"),
    interactionMode: z.enum(["builder", "preview"]),
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("VIEWPORT_CONTEXT"),
    viewportCity: z.string().max(80).nullable().optional(),
    systemScreen: z.enum(["none", "splash", "offline", "auth"]).optional(),
  }),
]);
export type HostToPreviewMessage = z.infer<typeof HostToPreviewMessageSchema>;

// Mensagens Preview (Iframe) -> Host (Editor)
export const PreviewToHostMessageSchema = z.discriminatedUnion("type", [
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    type: z.literal("READY"),
    slug: z.string().min(1).max(120),
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("ACK"),
    seq: z.number().int().nonnegative(),
    revision: z.number().int().nonnegative(),
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("SELECT"),
    target: BridgeTargetSchema,
    rect: BridgeRectSchema.optional(),
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("NAVIGATE"),
    screenId: z.string().min(1).max(80),
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("QUICK_ACTION"),
    nodeId: z.string().min(1).max(100),
    action: BridgeQuickActionSchema,
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("INLINE_COMMIT"),
    nodeId: z.string().min(1).max(100),
    field: z.string().min(1).max(60),
    value: z.string().max(1000),
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("RESYNC_REQUEST"),
    expectedRevision: z.number().int().nonnegative(),
    receivedBaseRevision: z.number().int().nonnegative(),
  }),
  z.object({
    channel: z.literal(BRIDGE_PROTOCOL_CHANNEL),
    version: z.literal(BRIDGE_PROTOCOL_VERSION),
    nonce: z.string().min(8).max(128),
    type: z.literal("ERROR"),
    code: z.string().min(1).max(64),
    nodeId: z.string().max(100).optional(),
    message: z.string().max(400),
  }),
]);
export type PreviewToHostMessage = z.infer<typeof PreviewToHostMessageSchema>;

export function createBridgeSessionNonce(): string {
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return `nonce_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function verifyHostMessageEvent(params: {
  origin: string;
  source: MessageEventSource | null;
  data: unknown;
  expectedOrigin: string;
  expectedSource: MessageEventSource | null;
  expectedNonce?: string | null;
}): HostToPreviewMessage | null {
  if (!params.expectedOrigin || params.origin !== params.expectedOrigin) return null;
  if (!params.expectedSource || params.source !== params.expectedSource) return null;
  const parsed = HostToPreviewMessageSchema.safeParse(params.data);
  if (!parsed.success) return null;
  if (params.expectedNonce && parsed.data.type !== "INIT" && parsed.data.nonce !== params.expectedNonce) {
    return null;
  }
  return parsed.data;
}

export function verifyPreviewMessageEvent(params: {
  origin: string;
  source: MessageEventSource | null;
  data: unknown;
  expectedOrigin: string;
  expectedSource: MessageEventSource | null;
  expectedNonce?: string | null;
}): PreviewToHostMessage | null {
  if (!params.expectedOrigin || params.origin !== params.expectedOrigin) return null;
  if (!params.expectedSource || params.source !== params.expectedSource) return null;
  const parsed = PreviewToHostMessageSchema.safeParse(params.data);
  if (!parsed.success) return null;
  if (
    parsed.data.type !== "READY" &&
    params.expectedNonce &&
    parsed.data.nonce !== params.expectedNonce
  ) {
    return null;
  }
  return parsed.data;
}

export interface PreviewDocumentPatchState {
  document: AppDocument | null;
  revision: number;
  lastSeq: number;
}

/**
 * Aplica PATCH incremental de forma idempotente no Preview runtime.
 * Retorna `needsResync: true` se houver gap de revisão (baseRevision !== current revision).
 */
export function applyBridgePatchToPreviewState(
  state: PreviewDocumentPatchState,
  patchMsg: Extract<HostToPreviewMessage, { type: "PATCH" }>,
  executor: (doc: AppDocument, cmd: AppDocumentCommand) => { document: AppDocument; changed: boolean },
): { state: PreviewDocumentPatchState; applied: boolean; duplicate: boolean; needsResync: boolean } {
  if (patchMsg.seq <= state.lastSeq) {
    return { state, applied: false, duplicate: true, needsResync: false };
  }
  if (!state.document || patchMsg.baseRevision !== state.revision) {
    return { state, applied: false, duplicate: false, needsResync: true };
  }
  const res = executor(state.document, patchMsg.command);
  return {
    state: {
      document: res.document,
      revision: patchMsg.nextRevision,
      lastSeq: patchMsg.seq,
    },
    applied: res.changed,
    duplicate: false,
    needsResync: false,
  };
}
