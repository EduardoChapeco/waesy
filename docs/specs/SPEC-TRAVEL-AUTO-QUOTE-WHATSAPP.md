# SPEC-TRAVEL-AUTO-QUOTE-WHATSAPP — Automação Ponta a Ponta de Viagens, Cotação GDS e Carrossel WhatsApp

## 1. Requisitos em Sintaxe EARS
- **REQ-01 (Pré-preenchimento de Formulário):** When a user opens `LeadFormModal` from a travel/classified listing (`classifiedId` / `classifiedTitle` / `classifiedMeta`), the system shall pre-fill matching form fields (pacote, destino, datas de embarque/retorno) without blocking user edits.
- **REQ-02 (Enriquecimento Kanban no `lead-forms.functions.ts`):** When `submitPublicLeadForm` or `submitCivilInquiryLead` receives a `classifiedId`, the server shall load the listing metadata (`title`, `city`, `price_cents`, `niche_id`, `images`, `attributes`) and populate `destination`, `travelStart`, `travelEnd`, `estimatedValueCents`, `sourceListingTitle`, and `customFields.package_images` in `ingestOmnichannelLead`.
- **REQ-03 (Interpolação Completa de Variáveis de Viagem):** When `marketing-cadence.server.ts` dispatches a WhatsApp cadence step, the system shall interpolate `{{destino}}`, `{{pacote}}`, `{{data_embarque}}`, `{{data_retorno}}`, `{{valor}}`, `{{link_pacote}}`, and `{{link_proposta}}` in addition to `{{nome_cliente}}` and `{{loja}}`.
- **REQ-04 (Cotação Automática GDS + Página Web + Carrossel):** When a new lead with `destination` and `phone` is created (`lead_created`) and the agency has `stores.settings.whatsapp_auto_quote.enabled === true`, the server shall:
  1. Consult InfoTravel/Wooba via `searchMultiProviderTravelOffers` if `autoQuoteGds === true` and dates are present (never fabricating fares if credentials are missing).
  2. Create a public proposal page (`/proposta/:token`) in `travel_proposals` when quote/package data is available.
  3. Enqueue an outbound message (`carousel` when `sendCarousel === true` and images exist, or `text`/`image` with the agency's configured template) into `whatsapp_outbox` respecting opt-out and idempotency.
- **REQ-05 (Adapter Carrossel WhatsApp):** When `whatsapp-outbound-adapters.server.ts` receives `messageType === "carousel"`, Meta Cloud API shall send an interactive/template carousel payload and Evolution/WaSender shall send a structured sequence of package image cards + CTA web link without failing on missing optional fields.
- **REQ-06 (Governança do Admin da Agência):** In `/workspace/whatsapp/automacoes`, the agency admin shall be able to enable/disable `whatsapp_auto_quote`, toggle GDS auto-quote (`InfoTravel/Wooba`) and carousel delivery, and customize the default template/message.

## 2. Escopo de Arquivos
- `src/components/leads/lead-form-modal.tsx`
- `src/components/leads/lead-form-renderer.tsx`
- `src/services/lead-forms.functions.ts`
- `src/services/marketing-cadence.server.ts`
- `src/services/whatsapp-outbound-adapters.server.ts`
- `src/services/travel-auto-quote-whatsapp.server.ts` (novo)
- `src/services/omnichannel-lead-ingestion.ts`
- `src/services/whatsapp-automation.functions.ts`
- `src/routes/workspace.whatsapp.automacoes.tsx`
