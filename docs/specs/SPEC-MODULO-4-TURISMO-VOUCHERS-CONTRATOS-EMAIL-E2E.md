# SPEC-MODULO-4-TURISMO-VOUCHERS-CONTRATOS-EMAIL-E2E

- **Data:** 2026-12-02
- **Módulo:** P1-M4 — Turismo, Vouchers, Frota/Ônibus, Contratos & E-mail Security Scanner
- **Status:** Aprovada para Execução
- **Base:** `AGENTS.md` (B.1–B.36), `docs/audits/WAESY_E2E_SDD_MASTER_LEDGER_2026-12-02.md`

## Requisitos Normativos (EARS)

- **REQ-M4-01 (Voucher Studio Cores, Galeria e Zero `DL-30`):** `VoucherSidebarEditor.tsx` DEVE ler `preset.value`/`bg.value` (em vez de `.hex` inexistente), atribuir `id` determinístico aos itens de `galleryItems` e substituir `overflow-x-auto` por `waesy-tab-strip` (zerando `DL-30`).
- **REQ-M4-02 (Frota de Ônibus Zero-Trust & Floor 1|2):** `listVehicleLayouts` em `vehicle-layouts.functions.ts` DEVE aceitar `store_id` opcional resolvendo de `identity.store_id` com `assertStoreAccess(identity, STAFF_ROLES, targetStoreId)` (bloqueando IDOR cross-tenant), e `bus-fleet-selector-modal.tsx` DEVE tipar `floor` estritamente como `1 | 2`.
- **REQ-M4-03 (Radar, Voucher da Viagem & Fluxo Contínuo):** `workspace.turismo.radar.tsx` DEVE chamar `listStoreTrips({ data: {} })`; `workspace.turismo.viagens.$id.tsx` DEVE repassar `store?.logo_url` e `store?.whatsapp_phone` reais ao `VoucherCanvasRenderer`; `upsertLeadQualification` DEVE tipar `syncWarning?: string`.
- **REQ-M4-04 (Contratos & E-mail Scanner):** `contract-workspace-studio.tsx` DEVE incluir `"ocr"` no estado `quickOrigin`; `contract-parties-model.ts` DEVE tipar `pushUnique` com `Pick<StudioSignerDraft, "name" | "email" | "phone" | "cpf" | "role">`; `email-security-scanner.ts` DEVE normalizar `dkim`/`dmarc` conforme `EmailSecurityScanReport`.

## Escopo Autorizado (`edit_file`)

- `src/components/tourism/vouchers/VoucherSidebarEditor.tsx`
- `src/services/vehicle-layouts.functions.ts`
- `src/components/tourism/groups/bus-fleet-selector-modal.tsx`
- `src/routes/workspace.turismo.radar.tsx`
- `src/routes/workspace.turismo.viagens.$id.tsx`
- `src/services/travel-continuous-flow.functions.ts`
- `src/components/contracts/contract-workspace-studio.tsx`
- `src/lib/contracts/contract-parties-model.ts`
- `src/lib/email/email-security-scanner.ts`
