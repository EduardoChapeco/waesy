# Onda 2 — SPEC EARS: Store Granular do Editor, Autosave Coalescido e Protocolo Bridge v2

## Requisitos EARS
- **REQ-W2-01:** When a user edits a node label in a document with 50+ nodes, the editor store shall update only the target node reference (structural sharing) and notify only subscribers whose selected slice changed, preventing sibling re-renders and iframe remounts.
- **REQ-W2-02:** When a user types rapidly in a text field (burst edits with same `coalesceKey`), the store shall coalesce consecutive edits into a single undoable history transaction and fire zero network writes per individual keystroke, issuing a single serialized autosave request after the debounce window (800 ms).
- **REQ-W2-03:** When the server reports a revision conflict (`serverRevision !== baseRevision`), the autosave coordinator shall transition to `status: "conflict"` without performing silent last-write-wins overwrite.
- **REQ-W2-04:** When the editor and preview iframe exchange `postMessage` frames, both ends shall validate exact `event.origin`, exact `event.source`, protocol version (`v2`), session `nonce`, and Zod payload schema, rejecting any forged or cross-origin frame.
- **REQ-W2-05:** When a command executes in the editor, the host shall transmit an incremental `PATCH` delta (`seq`, `baseRevision`, `nextRevision`, `command`) rather than re-serializing the entire 15-dataset bundle; if the preview detects a revision gap, it shall emit `RESYNC_REQUEST` and recover deterministically.
- **REQ-W2-06:** When undo or redo is triggered, the store shall restore `document` (including `theme`, `chrome`, `navigation`, `screens`, `nodes`, and template applications) without corrupting transient `selection` or network fetch states.

## Arquivos no Escopo
- `src/features/branded-app/bridge/protocol.ts`
- `src/features/branded-app/editor/state/editor-store.ts`
- `src/features/branded-app/tests/wave-02-state-and-bridge.test.ts`
