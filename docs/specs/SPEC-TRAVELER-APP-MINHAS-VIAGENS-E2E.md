# SPEC-TRAVELER-APP-MINHAS-VIAGENS-E2E

## 1. Matriz de Inventário & Lacunas (Fase 1)
| Domínio / Capacidade | App Global (`_store.conta.viagens` / `viajante.viagem.$id`) | Branded App Isolado (`/app/$slug`) | Workspace Admin (`viagens.$id.tsx`) | Classificação |
| :--- | :--- | :--- | :--- | :--- |
| Minhas Viagens + Link Voucher Standalone (`/voucher/$token`) | Sim (`_store.conta.viagens.tsx:442`, `viajante.viagem.$id.tsx:374`) | Sim (`app-client-portal-tab.tsx:644`, isolado por `store_id`) | Sim (`viagens.$id.tsx`) | `[COMPLETO]` |
| Reacomodação de Voos + Multas (`FlightReaccommodationComparator`) | Sim (`viajante.viagem.$id.tsx`) | Sim (`AppTravelerFullTripDialog`) | Sim (`travel-reaccommodation.functions.ts`) | `[COMPLETO]` |
| Tickets & Chat Realtime Bilateral | Sim (`createTourismIncident`) | Sim (`AppClientPortalTicketsView`, `use-store-app-realtime.ts`) | Sim (`workspace.turismo.incidentes.tsx`) | `[COMPLETO]` |
| Financeiro, Taxas, Boletos & Recibos | Sim (`viajante.viagem.$id.tsx`, `TripPaymentReceiptCard`) | Sim (`app-client-portal-tab.tsx`, `TripPoliciesAndPenaltyModal`) | Sim (aba `financial`) | `[COMPLETO]` |
| Controle de Visibilidade pelo Admin (ocultar financeiro/suporte/abas) | Não lê `portal_content.visibility` | Não lê `portal_content.visibility` | Não tem toggles na aba `portal` | `[AUSENTE]` |
| Auto-atualização de Ficha + Endereço + CPF + Passaporte -> Sync `trip_passengers` & `customers_crm` | Perfil global separado | Só edita nome/telefone/cidade/estado; não sincroniza `trip_passengers` | Lê `trip_passengers` e `customers_crm` | `[PARCIAL]` |
| Ações Rápidas de Turismo no Branded App (Solicitar Cotação, Reunião Pré-Embarque, Visto/E-Ticket) | Link para WhatsApp | `openPrefilledSupportTicket` existe mas não exposto na aba Viagens | Recebe tickets em `support_tickets` | `[PARCIAL]` |

## 2. Requisitos EARS (Fase 2)
- **REQ-01 (Controle Bilateral de Visibilidade pelo Admin):** WHEN an agency staff member toggles section visibility (`hide_financial`, `hide_support`, `hide_pre_boarding`, `hide_itinerary`, `hide_group_album`) in `workspace.turismo.viagens.$id.tsx`, THE `updateTripPortalCustomization` BFF SHALL persist `portal_content.visibility` AND both `viajante.viagem.$id.tsx` and `app-client-portal-tab.tsx` SHALL hide those tabs/values for the traveler.
- **REQ-02 (Ficha Completa + Endereço + Passaporte com Sync Bilateral):** WHEN a traveler updates profile fields (`fullName`, `phone`, `birthDate`, `cpf`, `passportNumber`, `passportExpiry`, `addressStreet`, `addressNumber`, `addressNeighborhood`, `addressZip`, `city`, `state`) in `AppProfileDocumentsView`, THE `updateBrandedAppClientProfileFn` BFF SHALL persist to `profiles`, `customers_crm` (scoped to `store_id`), and synchronize matching `trip_passengers` rows for that `store_id` without cross-tenant leakage.
- **REQ-03 (Ações Rápidas de Turismo no Branded App):** WHEN viewing the Trips module in `app-client-portal-tab.tsx`, THE traveler SHALL have one-tap buttons (`h-11 min-h-11`) to open prefilled requests for "Solicitar Cotação", "Agendar Reunião Pré-Embarque" and "Assessoria de Vistos / Documentos".
