# SPEC-TURISMO-EMBARQUES-TORRE-CONTROLE — Refatoração End-to-End do Módulo de Embarques

- **Data:** 2026-12-17
- **Escopo:** `/workspace/turismo/embarques` e camada de sincronização viva com Turismo (`tourism_trips`, `trip_passengers`, `trip_confirmation_items`, `tourism_vouchers`, `travel_vouchers`, `travel_visas`, `travel_trip_installment_boletos`, `tourism_incident_tickets`, `group_tours`).
- **Invariantes:** `AGENTS.md` B.4, B.7, B.8, B.25, B.33, B.34.

## 1. Requisitos em Sintaxe EARS

1. **Fonte Única Viva (Sync Automático):**
   - WHEN a staff member converts a proposal to a trip (`convertProposalToTrip`), creates a manual trip (`createManualTrip`), imports an operator voucher (`applyParsedVoucherToTrip`), syncs operator bookings (`travel-operator-sync`), saves a confirmation item (`saveConfirmationItem`), or releases vouchers to the traveler (`releaseTripVouchersToTraveler`), THE SYSTEM SHALL upsert a linked record in `travel_departures_kanban` (always populating `trip_id`, flight/hotel/locator metadata, and default checklist items when absent) without blocking the parent transaction.
   - WHEN `listDepartureCards` is called for a store, THE SYSTEM SHALL backfill missing departure cards for active `tourism_trips` (status != `cancelled` with `travel_start_date`) and enrich every card with live operational readiness signals (`trip_number`, `operator_name`, `passengers`, `flights`, `hotels`, `vouchers_count`, `vouchers_released`, `visas_pending_count`, `financial_overdue_count`, `open_incidents_count`, `suggested_stage`, `source_kind`), plus active `group_tours` departures for unified calendar/control-tower visibility.
2. **Integridade de Dados & Segurança Multi-Tenant:**
   - WHEN any mutation in `travel-departures.functions.ts` (`updateDepartureStage`, `updateDepartureDetails`, `toggleChecklistItem`, `deleteChecklistItem`, `deleteBoardingDocument`, `updateDocumentOcrData`, `deleteDepartureCard`) is executed, THE SYSTEM SHALL enforce `store_id` ownership verification before modifying or deleting rows.
   - WHEN regulatory checklist items are synced from `travel-lifecycle.functions.ts`, THE SYSTEM SHALL map fee/layover categories to `'financial'` (never `'payment'`, which violates the DB CHECK constraint).
3. **Contrato Corrigido do Dossiê (`CardDetailPanel`):**
   - WHEN a departure card is opened in `CardDetailPanel`, THE SYSTEM SHALL properly unpack `{ departure, checklist, documents, tripContext }` from `getDepartureWithChecklist`, display `departure.destination`, expose stage transition controls, quick links to `/workspace/turismo/viagens/$id` and Portal do Viajante, unified documents (`boarding_documents` + `tourism_vouchers` + `travel_trip_official_documents`), WhatsApp milestone scripts (`D-30`, `D-7`, `D-2`, `D-0`, `D+2`), Digital Companion Card 9:16 trigger, and PDF Boarding Guide export.
4. **Torre de Controle Operacional (`/workspace/turismo/embarques`):**
   - WHEN viewing the Kanban (`Estágios`), Calendar (`Calendário`), or Daily (`Diário`) views, THE SYSTEM SHALL render rich departure cards with readiness traffic-light pills (Vouchers, Check-in, Docs/Vistos, Financeiro), checklist progress bar, PNR copy button, direct airline check-in link, and drag-and-drop + quick stage advance controls.
   - WHEN filtering by stage tabs (`Todos`, `Urgentes`, `Confirmados`, `Vouchers`, `Check-in 48h`, `Em Viagem`, `Pós-Venda`), THE SYSTEM SHALL match canonical `DepartureStage` IDs (`booked`, `vouchers_ready`, `checkin_48h`, `traveling`, `post_trip`).
   - WHEN loading a departure into `PreBoardingPresentationStudio`, THE SYSTEM SHALL pass `dep.trip_id || dep.id` so pre-boarding meetings sync directly with `viajante.viagem.$id`.
   - THE SYSTEM SHALL remove dead code, eliminate emojis from UI strings, maintain >= 44px (`h-11`/`min-h-11`) touch targets, preserve `:focus-visible` rings, and avoid Containeritis (`DL-31`).

## 2. Arquivos Autorizados no Escopo
- `src/types/travel-departures.ts`
- `src/services/travel-departures.functions.ts`
- `src/services/travel-departures-sync.server.ts` (novo helper canônico de sincronização compartilhada)
- `src/services/travel-lifecycle.functions.ts`
- `src/services/travel-vouchers.functions.ts`
- `src/services/travel-operator-sync.server.ts`
- `src/components/tourism/boarding/CardDetailPanel.tsx`
- `src/components/tourism/boarding/PreBoardingPresentationStudio.tsx`
- `src/routes/workspace.turismo.embarques.tsx`
- `src/services/__tests__/travel-departures-control-tower.test.ts` (novo teste de regressão/contrato)

## 3. Critérios de Aceite & Evidência
- `npx vitest run src/services/__tests__/travel-departures-control-tower.test.ts` passando 100%.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1 nos arquivos alterados.
- Registro em `docs/design/DECISIONS.md`.
