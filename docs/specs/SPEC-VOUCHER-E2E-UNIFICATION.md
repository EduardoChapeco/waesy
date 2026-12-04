# SPEC-VOUCHER-E2E-UNIFICATION

## 1. Inventário e Diagnóstico E2E (Fase 1)
- **Banco de Dados (`tourism_vouchers` vs `travel_vouchers`):**
  - `tourism_vouchers` possui restrições `CHECK` em `template IN ('a4-boarding', 'story', 'minimal')` e `voucher_type IN ('general', 'flight', 'hotel', 'transfer', 'tour')`.
  - A RPC `get_public_tourism_voucher_by_token` exige `observations IS NULL` na projeção pública (garantido por teste de regressão) e retorna `insurance` (JSONB), `template`, `cover_image_url`, `passengers`, `flights`, `hotels`, `transfers`, `tours`, `itinerary` e `emergency_contacts`.
  - `listCustomerAgencyTrips` (`/_store/conta/viagens`) e `branded-app.functions.ts` consultam `tourism_trips` com `tourism_vouchers(public_token, voucher_code)`.
- **BFF (`src/services/travel-vouchers.functions.ts`):**
  - `deleteTravelVoucher` e `duplicateTravelVoucher` operam apenas sobre `travel_vouchers`, falhando em registros de `tourism_vouchers`.
  - `saveVoucherStudio` precisa respeitar os `CHECK` constraints de `tourism_vouchers` persistindo `pdf_template` rico dentro de `insurance.studio_config` e permitindo criação/vínculo rápido de viagem (`tourism_trips`) para emissão imediata de `public_token`.
- **Rotas & UI:**
  - `workspace.turismo.vouchers.index.tsx` ainda abre `VoucherCreationSheet` (modal legado) e modais legados de `TemplateVoucherA4` / `DigitalCompanionCard`, concorrendo com o Studio `/workspace/turismo/vouchers/$id`.
  - `workspace.turismo.viagens.$id.tsx` (aba Vouchers) ainda renderiza `<VoucherBoardingCard />` legado em vez de `<VoucherCanvasRenderer />`.
  - Arquivos legados órfãos: `VoucherStudio.tsx`, `voucher-creation-sheet.tsx`, `voucher-boarding-card.tsx`, `templates/TemplateVoucherEmbarqueA4.tsx`, `templates/TemplateVoucherStory.tsx`, `templates/template-voucher-a4.tsx`, `templates/template-voucher-story.tsx`.

## 2. Requisitos EARS (Fase 2)
- **REQ-01 (Entrada Única no Studio):** WHEN a user creates a manual voucher, imports via OCR, or clicks edit on any voucher in `/workspace/turismo/vouchers`, THE system SHALL create/open the record and navigate directly to `/workspace/turismo/vouchers/$id` in immersive mode.
- **REQ-02 (Compatibilidade Estrita de Schema):** WHEN `saveVoucherStudio` persists to `tourism_vouchers`, THE BFF SHALL map `template` and `voucher_type` to valid DB `CHECK` values while storing the full Studio template (`a4-boarding` | `editorial-clean` | `executive-dark` | `story-916`) and media/theme config inside `insurance.studio_config`.
- **REQ-03 (Vínculo Rápido com Cliente/Viagem):** WHEN editing an unlinked voucher in `/workspace/turismo/vouchers/$id`, THE user SHALL be able to link an existing trip OR create & link a trip for the customer directly from the right panel, generating `public_token` and exposing the voucher in `/_store/conta/viagens` and Branded App.
- **REQ-04 (CRUD Completo Unificado):** WHEN deleting or duplicating any voucher from `/workspace/turismo/vouchers`, THE BFF SHALL handle both `travel_vouchers` and `tourism_vouchers`.
- **REQ-05 (Consistência Visual e Faxina):** THE trip detail Vouchers tab (`workspace.turismo.viagens.$id.tsx`) SHALL render `VoucherCanvasRenderer` and all dead legacy voucher components/templates with zero callers SHALL be removed.
