# Auditoria End-to-End — Checklist Consolidado (2026-12-27)

## Onda 0 — Preflight & Ledger
- [x] `DONE` — Build anterior `task-543` encerrado; `git status -s` preservado (117 entradas pré-existentes intactas).
- [x] `DONE` — Ledger vivo criado e atualizado em disco.

## Onda 1 — P0: Segurança, Preço, Snapshot e Migration
- [x] `DONE` — `home-service-rules.ts` (`haversineDistanceKm`, rejeição `NaN`/negativo, aliases string) + `createAppointment` anti-fraude (valida `offers_home_service === false` mesmo sem `distance_km`; não confia em `distance_km` manual para zerar taxa).
- [x] `DONE` — `appointment-checkout-modal.tsx`: desconto `%` incide só sobre `discountableSubtotal` (nunca sobre `travelFeeCents`).
- [x] `DONE` — `belasis-booking-rules.ts`: `commissionBaseCents` exclui `travelFeeCents`.
- [x] `DONE` — `service-orders.functions.ts`: override manual de `travel_fee_cents` restrito a roles gerenciais; fallback pré-migration em `createServiceOrderFromAppointment`.
- [x] `DONE` — Paridade de fallback pré-migration em `createAppointment` (`location_id` preservado).
- [ ] `BLOCKED_HUMAN` — Migration `20271227100000_home_service_in_loco_and_os_travel_fees.sql` corrigida (`NUMERIC(8,2)`, `CHECK` array, índice `appointment_id`); aplicação em produção aguarda confirmação humana (`AGENTS.md` B.31).

## Onda 2 — P1: Backend & Fluxo Domicílio / In-Loco + Comanda vs OS
- [x] `DONE` — `getAvailableSlots` aceita `modality`, bloqueia `offers_home_service === false` e aplica `resolveEffectiveHomeServiceHours`.
- [x] `DONE` — `listPublicStoreResources` e `getBookingServiceById` retornam campos de domicílio com fallback pré-migration.
- [x] `DONE` — `allowed_modalities` lido, normalizado, salvo e copiado em `listWorkspaceBookingServices`, `listBookingServices`, `getBookingServiceById`, `upsertBookingService`, `duplicateBookingService` (`cloneSingleBookingService`) e `bulkBookingServicesAction`.
- [x] `DONE` — Queries de agenda/comanda (`listAppointments`, `updateAppointmentStatus`, `reconcilePastAppointments`, `getAppointmentDossier`, `openStandaloneComanda`) selecionam `modality`/`service_address`/`distance_km`/`travel_fee_cents`.
- [x] `DONE` — `createServiceOrderFromAppointment` implementado usando `resolveNicheExecutionDocumentKind`.

## Onda 3 — P1: UI Completa
- [x] `DONE` — `_store.agendar.$id.tsx` (crash `ReferenceError` corrigido), `_store.agendar.index.tsx` e `booking-drawer-sheet.tsx` com seletor multi-modal, endereço, taxa estimada, bloqueio fora do raio e filtro de profissionais inaptos.
- [x] `DONE` — `salon-comandas-board.tsx` e `booking-dossier-modal.tsx` exibem `In-Loco`, endereço e taxa de deslocamento.
- [x] `DONE` — `workspace.configuracoes.index.tsx` + `home-service-policy-card.tsx` + `store.functions.ts` habilitados para todos os nichos elegíveis (incl. `pet`/`petshop`/`vet_petshop`) com validação `startTime < endTime` (client e server).
- [x] `DONE` — `workspace.agenda.recursos.tsx` com UI única de `home_service_zones`, toggle explícito `R$ 0` e validação `startTime < endTime`.
- [x] `DONE` — Onboarding (`fast-company-onboarding.tsx` + `company-mvp.functions.ts`) inicializa `defaultHours` Seg–Sex 08:00–18:00 e deriva `accepts_pickup`/`accepts_delivery` da Matriz.
- [x] `DONE` — `Rotas GPS` (`b2b-portfolio-routes.functions.ts`) anexa paradas reais `at_home` de `booking_appointments` e `service_orders`.

## Onda 4 — P2: Isolamento, Shell, Toolbars e Anti-AI
- [x] `DONE` — `workspace-shell.tsx`, `workspace-all-tools-dialog.tsx`, `workspace.rh.ponto.tsx`, `professional-resume-editor.tsx`, `chat-commerce-card.tsx`, `admin-shell.tsx`, `auth.portal-selector.tsx`, `workspace.copilot.tsx`, `workspace.tsx`, `workspace.empregos.candidatos.tsx`, `workspace.financeiro.afiliados.tsx`, `_store.conta.seguranca.tsx`, `auth.functions.ts`.
- [x] `DONE` — `admin-master.tsx` recebeu ação de logout (`signOut` → `/painel`).
- [x] `DONE` — Toolbars: `workspace.crm.tsx` (módulos vs `viewModes`), `workspace.tarefas.tsx` (`labelFilter` mobile), `DUP_DASHBOARD` removido nas 5 rotas (`comissoes`, `pagamentos`, `recebiveis`, `rh.index`, `turismo.index`).

## Onda 5 — P3: Testes de Regressão
- [x] `DONE` — `home-service-rules.test.ts`, `home-service-e2e-regressions.test.ts`, `comandas-multinicho-e2e.test.ts`, `service-editor-enterprise.test.ts`, `vertical-subsystem-isolation.test.ts`, `workspace-canonical-toolbar.test.tsx`, `user-profile-editor.test.tsx`, `workspace-multicolumn-and-quick-chat.test.tsx`.

## Onda 6 — Verificação Final & Decisões Humanas
- [x] `DONE` — `node scripts/design-lint.mjs --ratchet` (verificado após última edição).
- [x] `DONE` — Vitest 8 suítes (verificado após última edição).
- [ ] `BLOCKED_HUMAN` — Aplicação das migrations em produção e deploy em `waesy.com.br` aguardam confirmação humana.
- [ ] `BLOCKED_HUMAN` — Escolha do provedor definitivo de geocoding server-side para conversão de endereço em lat/lng antes do Haversine.
