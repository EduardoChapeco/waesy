# SPEC-MODULO-3-APP-PORTAL-CLASSIFICADOS-CLIENTES-E2E

- **Data:** 2026-12-02
- **Módulo:** P0-M3 — Portal do Cliente App PWA, Classificados (`DESAPEGO_TAXONOMY`) & Clientes CRM (`filteredCustomers`, `REG-14`, `REG-15`)
- **Status:** Aprovada para Execução
- **Base:** `AGENTS.md` (B.1–B.36), `docs/audits/WAESY_E2E_SDD_MASTER_LEDGER_2026-12-02.md`

## Requisitos Normativos (EARS)

- **REQ-M3-01 (Ações Rápidas de Chamado no App Portal):** Quando o viajante clicar em `Solicitar Cotação`, `Reunião Pré-Embarque` ou `Vistos & Documentos` em `app-client-portal-tab.tsx`, o sistema DEVE invocar `openPrefilledSupportTicket` com `title` e `description` tipados.
- **REQ-M3-02 (Sincronização de Passageiros no Portal do App):** Quando o cliente atualizar seu perfil em `branded-app-portal-actions.functions.ts`, o sistema DEVE utilizar `identity.customerEmail` (campo canônico de `ScopedAppPortalIdentity`) para sincronização bilateral em `trip_passengers` isolada por `store_id`.
- **REQ-M3-03 (QR Code de Compartilhamento da Loja):** `StoreShareQrModalProps["store"]` DEVE tipar `is_app_enabled?: boolean | null`.
- **REQ-M3-04 (Erradicação de `ReferenceError` em Classificados e Clientes):** `_store.conta.classificados.novo.tsx` DEVE importar `DESAPEGO_TAXONOMY` no escopo local; `workspace.clientes.index.tsx` DEVE utilizar `filteredCustomers` no recálculo RFV.
- **REQ-M3-05 (Resgate `REG-14` & `REG-15`):** Arquivamento de cliente em `workspace.clientes.index.tsx` DEVE oferecer desfazer imediato via `restoreCustomer` no toast (conforme B.8), e `workspace.clientes.$id.tsx` DEVE integrar gestão de múltiplos endereços via `upsertCustomerAddress` e `deleteCustomerAddress` (respeitando `store_id`).

## Escopo Autorizado (`edit_file`)

- `src/components/branded-app/app-client-portal-tab.tsx`
- `src/services/branded-app-portal-actions.functions.ts`
- `src/components/workspace/store-share-qr-modal.tsx`
- `src/routes/_store.conta.classificados.novo.tsx`
- `src/routes/workspace.clientes.index.tsx`
- `src/routes/workspace.clientes.$id.tsx`
- `src/services/crm.functions.ts`
