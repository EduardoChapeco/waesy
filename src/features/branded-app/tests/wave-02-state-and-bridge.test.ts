import { describe, expect, it, vi } from "vitest";
import {
  APP_DOCUMENT_SCHEMA_VERSION,
  AppDocumentSchema,
  type AppDocument,
  type VisualNode,
} from "../model/app-document.schema";
import { executeAppDocumentCommand } from "../model/app-document.commands";
import {
  BRIDGE_PROTOCOL_CHANNEL,
  BRIDGE_PROTOCOL_VERSION,
  applyBridgePatchToPreviewState,
  createBridgeSessionNonce,
  verifyHostMessageEvent,
  verifyPreviewMessageEvent,
} from "../bridge/protocol";
import {
  createAutosaveCoordinator,
  createEditorStore,
} from "../editor/state/editor-store";

function make50NodeDoc(): AppDocument {
  const nodes: Record<string, VisualNode> = {
    sec_0: {
      id: "sec_0",
      type: "section",
      name: "Dock Serviços",
      locked: false,
      childIds: [],
      props: {
        sectionType: "tourism_services_grid",
        title: "Serviços",
        layoutMode: "dock",
        columnsMobile: 4,
        columnsDesktop: 5,
        config: {},
      },
    },
  };
  const childIds: string[] = [];
  for (let i = 1; i <= 50; i++) {
    const id = `tile_${i}`;
    childIds.push(id);
    nodes[id] = {
      id,
      type: "service_tile",
      name: `Serviço ${i}`,
      locked: false,
      props: {
        label: `Item ${i}`,
        presentation: "image_text",
        imageFit: "contain",
        imageSize: "md",
        aspectRatio: "1/1",
        orientation: "top",
        surfaceStyle: "squircle",
        disabled: false,
        action: { type: "none" },
      },
    };
  }
  nodes.sec_0.childIds = childIds;

  return AppDocumentSchema.parse({
    schemaVersion: APP_DOCUMENT_SCHEMA_VERSION,
    appId: "store-perf-test",
    templateId: "tourism_discovery",
    vertical: "tourism",
    theme: {
      presetId: "classic",
      mode: "light",
      surfaceStyle: "flat",
      primaryColor: "#1D4ED8",
      backgroundColor: "#FFFFFF",
      textColor: "#0F172A",
    },
    chrome: { variant: "discovery_greeting" },
    navigation: { mode: "bottom", bottomStyle: "floating_pill", items: [] },
    assets: {},
    screens: [
      {
        id: "home",
        slug: "home",
        title: "Início",
        kind: "public",
        systemRole: "home",
        rootNodeIds: ["sec_0"],
      },
    ],
    nodes,
  });
}

describe("Onda 2 — Store Granular, Coalescing, Concorrência Otimista & Bridge v2", () => {
  it("REQ-W2-01 & REQ-W2-02: digitar burst em doc com 50 nós preserva === nos 49 irmãos, agrupa em 1 undo e dispara 1 autosave", async () => {
    vi.useFakeTimers();
    const doc = make50NodeDoc();
    const store = createEditorStore(doc, 1);

    const siblingRefsBefore = Object.fromEntries(
      Array.from({ length: 49 }, (_, idx) => [`tile_${idx + 2}`, store.getSnapshot().document.nodes[`tile_${idx + 2}`]]),
    );

    const persistMock = vi.fn(async () => ({ ok: true as const, serverRevision: 2 }));
    const autosave = createAutosaveCoordinator({
      store,
      debounceMs: 800,
      persist: persistMock,
    });
    autosave.start();

    // Simula burst de 12 teclas no label de tile_1
    const typed = "Pacotes VIP!";
    for (let i = 1; i <= typed.length; i++) {
      store.dispatch(
        {
          type: "set_node_props",
          nodeId: "tile_1",
          patch: { label: typed.slice(0, i) },
        },
        { coalesceKey: "tile_1:label", coalesceWindowMs: 600 },
      );
      vi.advanceTimersByTime(30);
    }

    // Zero writes durante burst
    expect(persistMock).toHaveBeenCalledTimes(0);

    // Todos os 49 nós irmãos mantiveram exatamente a mesma referência (===)
    const afterDoc = store.getSnapshot().document;
    for (let idx = 2; idx <= 50; idx++) {
      expect(afterDoc.nodes[`tile_${idx}`]).toBe(siblingRefsBefore[`tile_${idx}`]);
    }
    expect((afterDoc.nodes.tile_1 as any).props.label).toBe("Pacotes VIP!");

    // Avança debounce -> exatamente 1 escrita coalescida
    await vi.advanceTimersByTimeAsync(850);
    expect(persistMock).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().save.status).toBe("saved");

    // 1 único undo reverte toda a digitação coalescida
    expect(store.undo()).toBe(true);
    expect((store.getSnapshot().document.nodes.tile_1 as any).props.label).toBe("Item 1");
    expect(store.redo()).toBe(true);
    expect((store.getSnapshot().document.nodes.tile_1 as any).props.label).toBe("Pacotes VIP!");

    autosave.stop();
    vi.useRealTimers();
  });

  it("REQ-W2-03: conflito de revisão multiaba ativa status conflict sem sobrescrita silenciosa", async () => {
    const store = createEditorStore(make50NodeDoc(), 5);
    const persistConflict = vi.fn(async () => ({
      ok: false as const,
      conflict: true as const,
      serverRevision: 7,
      message: "Alterado em outra aba",
    }));

    const autosave = createAutosaveCoordinator({
      store,
      debounceMs: 100,
      persist: persistConflict,
    });

    store.dispatch({ type: "set_chrome", patch: { headlineText: "Novo Título" } });
    await autosave.flushNow();

    expect(store.getSnapshot().save.status).toBe("conflict");
    expect(store.getSnapshot().save.serverRevision).toBe(7);

    // Nova chamada flushNow permanece bloqueada enquanto conflito não for resolvido
    await autosave.flushNow();
    expect(persistConflict).toHaveBeenCalledTimes(1);
  });

  it("REQ-W2-04 & REQ-W2-05: Bridge v2 valida origin/source/nonce, aplica PATCH idempotente e solicita RESYNC em gap", () => {
    const nonce = createBridgeSessionNonce();
    const fakeParent = {} as MessageEventSource;
    const fakeIntruder = {} as MessageEventSource;
    const doc = make50NodeDoc();

    const validPatch = {
      channel: BRIDGE_PROTOCOL_CHANNEL,
      version: BRIDGE_PROTOCOL_VERSION,
      nonce,
      type: "PATCH" as const,
      seq: 1,
      baseRevision: 1,
      nextRevision: 2,
      command: {
        type: "set_node_props" as const,
        nodeId: "tile_1",
        patch: { label: "Cruzeiros" },
      },
    };

    // Rejeita origem inválida
    expect(
      verifyHostMessageEvent({
        origin: "https://evil.example.com",
        source: fakeParent,
        data: validPatch,
        expectedOrigin: "https://turis.waesy.com.br",
        expectedSource: fakeParent,
        expectedNonce: nonce,
      }),
    ).toBeNull();

    // Rejeita event.source forjado
    expect(
      verifyHostMessageEvent({
        origin: "https://turis.waesy.com.br",
        source: fakeIntruder,
        data: validPatch,
        expectedOrigin: "https://turis.waesy.com.br",
        expectedSource: fakeParent,
        expectedNonce: nonce,
      }),
    ).toBeNull();

    // Rejeita nonce inválido
    expect(
      verifyHostMessageEvent({
        origin: "https://turis.waesy.com.br",
        source: fakeParent,
        data: { ...validPatch, nonce: "wrong_nonce_123456" },
        expectedOrigin: "https://turis.waesy.com.br",
        expectedSource: fakeParent,
        expectedNonce: nonce,
      }),
    ).toBeNull();

    // Aceita frame válido
    const verified = verifyHostMessageEvent({
      origin: "https://turis.waesy.com.br",
      source: fakeParent,
      data: validPatch,
      expectedOrigin: "https://turis.waesy.com.br",
      expectedSource: fakeParent,
      expectedNonce: nonce,
    });
    expect(verified).not.toBeNull();

    // Preview aplica patch e trata duplicata idempotentemente
    const step1 = applyBridgePatchToPreviewState(
      { document: doc, revision: 1, lastSeq: 0 },
      verified as Extract<typeof verified, { type: "PATCH" }>,
      executeAppDocumentCommand,
    );
    expect(step1.applied).toBe(true);
    expect(step1.needsResync).toBe(false);
    expect((step1.state.document!.nodes.tile_1 as any).props.label).toBe("Cruzeiros");

    // Reenvio duplicado seq=1 -> idempotente
    const dupStep = applyBridgePatchToPreviewState(
      step1.state,
      verified as Extract<typeof verified, { type: "PATCH" }>,
      executeAppDocumentCommand,
    );
    expect(dupStep.duplicate).toBe(true);
    expect(dupStep.applied).toBe(false);

    // Gap de revisão (baseRevision=9 enquanto preview está em 2) -> needsResync=true
    const gapStep = applyBridgePatchToPreviewState(
      step1.state,
      { ...validPatch, seq: 2, baseRevision: 9, nextRevision: 10 },
      executeAppDocumentCommand,
    );
    expect(gapStep.needsResync).toBe(true);

    // Validação Preview -> Host (READY permitido sem nonce, SELECT exige nonce)
    const readyOk = verifyPreviewMessageEvent({
      origin: "https://turis.waesy.com.br",
      source: fakeParent,
      data: {
        channel: BRIDGE_PROTOCOL_CHANNEL,
        version: BRIDGE_PROTOCOL_VERSION,
        type: "READY",
        slug: "excelencia-tour",
      },
      expectedOrigin: "https://turis.waesy.com.br",
      expectedSource: fakeParent,
      expectedNonce: nonce,
    });
    expect(readyOk?.type).toBe("READY");
  });

  it("REQ-W2-06: breadcrumb de seleção resolve Tela > Seção > Elemento", () => {
    const store = createEditorStore(make50NodeDoc(), 1);
    store.selectTarget({ kind: "node", nodeId: "tile_1", parentNodeId: "sec_0" });
    const crumbs = store.getBreadcrumb();
    expect(crumbs.map((c) => c.label)).toEqual(["Início", "Dock Serviços", "Serviço 1"]);
  });
});
