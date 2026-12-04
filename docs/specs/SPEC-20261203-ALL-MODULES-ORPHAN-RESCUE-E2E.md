# SPEC-20261203-ALL-MODULES-ORPHAN-RESCUE-E2E

- **Data:** 2026-12-03
- **Escopo:** Resgate, compatibilização, nativização e fechamento E2E de todos os 8 clusters funcionais pendentes de `docs/audits/AUDITORIA_FEATURES_PERDIDAS.md` (`REG-08`, `REG-10`, `REG-13`, `REG-14`, `REG-19`, `REG-20`, `REG-21`, `REG-24`, `REG-26`, `REG-29`).
- **Base:** `AGENTS.md` (B.1–B.36), `docs/design/DESIGN.md`, `docs/design/DESIGN-LINT.md`, `skills/waesy-integrity-auditor/SKILL.md`.
- **Orçamento Cloudflare Worker:** Manter `dist/_worker.js/index.js < 25 MB` via componentes enxutos e sem duplicação.

## Requisitos Normativos (Sintaxe EARS)

- **REQ-OA-01 (`REG-14` CRM Leads — Arquivo, Restauração & Deduplicação):** Quando o operador abrir `/workspace/crm`, o sistema DEVE oferecer: (a) arquivar lead com toast imediato via `archiveLead`, (b) visualizar leads arquivados via `listArchivedLeads` (com estados loading/empty/error), (c) deduplicar e vincular lead a cliente existente via `deduplicateAndLinkLead`, e (d) exibir estatísticas reais de funil (`getLeadStats`).
- **REQ-OA-02 (`REG-19` Chat — Etiquetas de Conversa):** Quando o operador abrir uma conversa ativa em `AtendimentoChatWorkspace`, o sistema DEVE exibir e gerenciar etiquetas reais da thread via `listChatThreadTags`, `createChatThreadTag`, `assignTagToThread` e `removeTagFromThread`, refletindo imediatamente após persistência e reload.
- **REQ-OA-03 (`REG-20` Suporte — Handover, Escalonamento SLA & Editor de Macros):** Quando o operador gerenciar chamados em `/workspace/suporte`, o sistema DEVE expor ações reais de transferência (`handoverSupportTicket`), escalonamento de SLA (`escalateTicketSla`) e criação/edição de macros (`saveSupportMacro`) sem silenciar erros.
- **REQ-OB-01 (`REG-08` Turismo — Qualificação Estruturada & Múltiplos Signatários Pagadores):** No módulo de Turismo (`workspace.turismo.index.tsx` e `workspace.turismo.contratos.index.tsx`), o sistema DEVE permitir consultar/salvar a qualificação estruturada do lead (`getLeadQualification` / `upsertLeadQualification`) e configurar/listar múltiplos signatários pagadores (`listContractSigners` / `configureContractSigners`).
- **REQ-OB-02 (`REG-10` Turismo — Layouts de Ônibus, Reserva de Poltronas & Check-in):** Em `workspace.turismo.grupos.index.tsx` / `workspace.turismo.grupos.$id.tsx`, o sistema DEVE expor gestão real de layouts de frota (`listBusLayouts` / `createBusLayout`), reserva de poltronas (`listExperienceSeatReservations` / `reserveExperienceSeat`) e validação de check-in QR (`validateEventTicketCheckin`).
- **REQ-OC-01 (`REG-13` Viagens Corporativas Completo):** Em `workspace.turismo.corporativo.tsx`, o sistema DEVE conectar integralmente Contratos Corporativos (`listCorporateContracts` / `saveCorporateContract`), Linha de Crédito (`getCorporateCreditLine`), Orçamentos (`listCorporateTravelBudgets` / `saveCorporateTravelBudget`), Adiantamentos (`requestCorporateTravelAdvance`), Despesas/Reembolsos (`listCorporateTravelExpenses`) e Magic Link do Viajante (`generateCorporateTravelerMagicLink`).
- **REQ-OD-01 (`REG-24` Contratos — Quitação com Termo de Descarga, Reconciliação CPF & Templates):** Em `workspace.contratos.index.tsx` e `workspace.turismo.contratos.index.tsx`, o sistema DEVE expor quitação com emissão de termo de descarga (`settleContractAndIssueDischarge`), reconciliação de contratos por CPF (`reconcileUserContractsByCpf`), catálogo de templates (`listContractTemplates`, `listAgencyContractTemplates`) e geração/edição de cláusulas (`generateContractDocument`, `updateContractClauses`).
- **REQ-OE-01 (`REG-26` PDV & KDS — Configurações, Mesas, Multi-Pagamento & Bumping por Item):** Em `workspace.pdv.index.tsx`, `workspace.pdv.comandas.tsx` e `workspace.pdv.cozinha.tsx`, o sistema DEVE integrar `getPosSettings` / `savePosSettings`, gestão de mesas (`saveRestaurantTable` / `deleteRestaurantTable`), `processPosMultiPayment` e bumping granular por pedido/item (`updateKdsOrderStatus` / `updateKdsItemStatus` + `KdsOrderCard`).
- **REQ-OF-01 (`REG-21` Chat Commerce Conversacional & `REG-29` Ad-Engine Reforma Tributária 2026):** Em `AtendimentoChatWorkspace`, o operador DEVE poder abrir a gaveta de Chat Commerce (`searchChatCommerceProducts`, `addChatCartItem`, `getChatCartSummary`, `listChatBookingServices`, `getChatAvailableSlots`, `createChatAppointment`, `requestChatQuote`, `processChatOrderPayment`, `processChatBookingPayment`); e na rota de criação/edição de anúncios (`_store.conta.classificados.novo.tsx`), o sistema DEVE oferecer modo unificado/fiscal conectado ao `ad-engine` (`ListingFiscalSection` / `CanonicalListingPreviewFrame`).

## Gates de Aprovação

1. `node scripts/design-lint.mjs --ratchet` com `0` violações (`Exit 0`).
2. `npm run check:bff`, `check:schema`, `check:tokens`, `check:types-ssot`, `check:cycles`, `audit:buttons`, `audit:secrets`, `contrast-audit` com `Exit 0`.
3. `npm run typecheck` com `0` erros (`Exit 0`).
4. Suíte Vitest de regressão cobrindo todas as ondas (`100%` PASS).
5. `npm run build` com `Exit 0` e `dist/_worker.js/index.js < 25 MB`.
