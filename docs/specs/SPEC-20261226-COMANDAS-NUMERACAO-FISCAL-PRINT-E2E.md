# SPEC-20261226-COMANDAS-NUMERACAO-FISCAL-PRINT-E2E

- **Data:** 2026-12-26
- **Status:** Aprovada para execução
- **Base:** Pós-`DEC-717`
- **Escopo Estrito:**
  - `supabase/migrations/20271226090000_comandas_numbering_fiscal_print_settings.sql` (novo)
  - `src/lib/comanda-numbering.ts` (novo)
  - `src/lib/comanda-numbering.test.ts` (novo)
  - `src/services/pdv.functions.ts` (mutação cirúrgica — `getPosSettings` / `savePosSettings` completos)
  - `src/services/booking.functions.ts` (mutação cirúrgica — `ensureAppointmentComandaOrder`, `openStandaloneComanda`, `enqueueComandaFiscalEmission`, auto-vínculo no check-in, `require_open_cash_register`, fila fiscal automática no checkout)
  - `src/components/pos/pdv-settings-and-tables-sheet.tsx` (mutação cirúrgica — `PdvSettingsSheet` com 4 abas: Governança, Numeração, Fiscal, Impressão)
  - `src/components/booking/salon-comandas-board.tsx` (mutação cirúrgica — badge `#01`, abertura manual avulsa, botão de configurações, impressão configurável e emissão fiscal)
  - `src/components/booking/appointment-checkout-modal.tsx` (mutação cirúrgica — CPF/CNPJ opcional, auto-impressão, largura/rodapé configuráveis, indicador fiscal)
  - `src/services/__tests__/comandas-numbering-fiscal-e2e.test.ts` (novo)
  - `docs/design/DECISIONS.md` (`DEC-718`)

---

## Requisitos em Sintaxe EARS

### R1 — Numeração Opcional & Configurável (`#01..#999`)
- **THE SYSTEM SHALL** suportar 3 modos configuráveis por loja em `public.pos_settings`: `sequential` (RPC atômica `next_comanda_number` com `FOR UPDATE`), `random` (sorteio dentro de `[min, max]` sem colidir com comandas abertas) e `manual` (operador informa o número na abertura).
- **THE SYSTEM SHALL** formatar o número conforme `comanda_number_prefix` e `comanda_number_padding` (ex.: `#01`..`#999`).

### R2 — Vínculo Automático no Check-in (`comanda_order_id`) & Abertura Manual Avulsa
- **WHEN** um agendamento transiciona para `checked_in` ou `in_service` e `auto_open_comanda_on_checkin` está ativo, **THE SYSTEM SHALL** criar/vincular de forma idempotente um registro real em `public.orders` (`comanda_order_id`) + `comanda_number` + `order_items` inicial + registro em `comanda_audit_logs` (`action: 'open'`).
- **WHEN** o operador aciona `openStandaloneComanda`, **THE SYSTEM SHALL** criar atomicamente o `orders` real + `booking_appointments` (`is_walk_in: true`, `comanda_order_id`, `comanda_number`).

### R3 — Emissão Fiscal / Cupom Configurável (Automática, Manual ou Desativada)
- **WHEN** `fiscal_emission_mode === "auto_on_checkout"`, **THE SYSTEM SHALL** enfileirar de forma idempotente na `public.fiscal_events_queue` os documentos aplicáveis (`NFSe` para serviços se `fiscal_auto_emit_services_nfse`, `NFCe` para produtos se `fiscal_auto_emit_products_nfce`) sem falsificar autorização SEFAZ.
- **WHEN** `fiscal_emission_mode === "manual"`, **THE SYSTEM SHALL** disponibilizar botão explícito na comanda fechada (`enqueueComandaFiscalEmission`) para enfileirar `NFSe`, `NFCe` ou `NFe` com CPF/CNPJ do cliente.

### R4 — Configurações Avançadas de Impressão & Governança
- **THE SYSTEM SHALL** persistir em `public.pos_settings`: `print_paper_width` (`80mm`/`58mm`/`a4`), `print_auto_on_checkout`, `print_auto_conference_on_open`, `print_professional_copy`, `print_default_copies`, `print_show_store_cnpj`, `print_show_return_reminder`, `print_footer_message`, `require_open_cash_register` e `allow_manual_walkin_comanda`.

### R5 — RLS Sem Vazamento Cross-Tenant
- **THE SYSTEM SHALL** habilitar `FORCE ROW LEVEL SECURITY` em `public.pos_settings` e `public.fiscal_events_queue`, corrigindo o bug `wm.user_id` → `public.has_workspace_role(store_id, ...)`.
