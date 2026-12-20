# Onda 1 — SPEC EARS: Contrato Canônico `AppDocument`, Comandos Imutáveis e Validação Compartilhada

## Requisitos EARS
- **REQ-W1-01:** When a client or server submits an `AppDocument` payload, the system shall validate it against the discriminated Zod schema (`schemaVersion: 2`), enforcing max nodes (<= 400), max nesting depth (<= 6), max serialized bytes (<= 512 KB), unique node/screen IDs, acyclic graph structure, valid asset references, and safe allowlisted URLs.
- **REQ-W1-02:** When any action or link targets a forbidden internal platform route (`/workspace`, `/conta`, `/mercado`, `/checkout`, `javascript:`, `data:`), the system shall reject the payload with a deterministic validation error.
- **REQ-W1-03:** When an uploaded asset or `AssetRef` declares `image/svg+xml` or an inline `data:` URI, the system shall reject it to uphold `store-assets` XSS protection and prevent JSON bloat.
- **REQ-W1-04:** When a node or screen is duplicated via `executeAppDocumentCommand`, the system shall remap all cloned node IDs and internal references so editing the clone never mutates the original.
- **REQ-W1-05:** When a user attempts to delete a screen or asset still referenced by navigation items or nodes without specifying a reallocation target, the system shall return the exact dependency list and block destructive deletion to prevent dead links.
- **REQ-W1-06:** When an existing tenant bundle (`store_pwa_configs` + `store_page_sections`) is hydrated, the system shall deterministically produce a valid canonical `AppDocument` preserving all active tabs, theme tokens, chrome settings, and sections without data loss across two distinct tenants.
- **REQ-W1-07:** When a single node property is edited via `set_node_props`, the system shall apply structural sharing so sibling node references remain strictly referentially equal (`===`).

## Arquivos no Escopo
- `src/features/branded-app/model/app-document.schema.ts`
- `src/features/branded-app/model/app-document.commands.ts`
- `src/features/branded-app/model/app-document.adapter.ts`
- `src/features/branded-app/tests/wave-01-canonical-model.test.ts`

## Critérios de Aceitação & Evidências
- Testes unitários cobrindo cenários positivos e negativos de REQ-W1-01 a REQ-W1-07 (incluindo isolamento entre 2 tenants distintos).
- Zero dependência de React/DOM/Editor em `src/features/branded-app/model/`.
- `npm.cmd run check:cycles` e `npm.cmd run check:types-ssot` com Exit Code 0.
