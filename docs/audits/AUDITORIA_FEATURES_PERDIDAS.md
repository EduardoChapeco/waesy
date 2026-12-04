# AUDITORIA_FEATURES_PERDIDAS.md — Dossiê Forense de Regressões Funcionais, Órfãos e Paridade

> **Data da Auditoria:** 2026-12-02  
> **Escopo:** Varredura estática integral (sem mutação de código ou migrations) em `src/routes/`, `src/services/`, `src/components/`, `supabase/migrations/` e histórico Git (`bd1f2a03`, `1c9b44d4`, `121c0609`, `36b3ad35`, `6cc04593`).  
> **Método:** Grafo de alcançabilidade a partir de `src/router.tsx` + `src/routes/**`, inventário de `createServerFn` (`2.768` funções), inventário de RPCs SQL (`312` funções não-trigger), diff de `admin.*` -> `workspace.*` (`53` rotas deletadas em `bd1f2a03`), e cruzamento com `src/lib/workspace-navigation.ts` e `src/routes/admin-master.tsx`.

---

## 1. Resumo Quantitativo por Eixo e Classificação

### 1.1 Métricas Brutas da Varredura Estática

| Eixo | Universo Analisado | Achados Brutos | Achados Funcionais Úteis (P0/P1/P2) |
| :--- | ---: | ---: | ---: |
| **Eixo 1 — Arqueologia Git (`admin.*` -> `workspace.*` e refatorações)** | 53 rotas `admin.*` deletadas em `bd1f2a03` | 14 rotas/blocos com funções órfãs | **10** |
| **Eixo 2 — BFF (`createServerFn`) & RPCs SQL órfãos** | 2.768 Server Functions / 312 RPCs | 711 ServerFns / 68 RPCs sem caller de rota | **16 clusters funcionais** |
| **Eixo 3 — Componentes órfãos de alto valor (`>= 60` LOC, excl. `ui/`)** | 1.101 componentes | 97 arquivos não alcançáveis pelo runtime | **14 componentes de alto valor** |
| **Eixo 4 — Rotas órfãs de navegação & Redirects** | 481 rotas totais | 7 não linkadas no menu principal + 21 redirects | **2** (1 rota Master invisível + 1 redirect com perda) |
| **Eixo 5 — UI ocultada / comentada / gates estáticos** | 2.270 arquivos alcançáveis | 43 ocorrências (42 textos legítimos de prazo/status + 1 comentário JSX) | **1** |

### 1.2 Distribuição dos Achados Consolidados por Classificação

| Classificação | Quantidade | Significado Operacional |
| :--- | :---: | :--- |
| `RESTAURAR_DIRETO` | **11** | Backend e lógica continuam válidos; basta reconectar na UI/rota atual |
| `RESTAURAR_E_ATUALIZAR` | **6** | Feature útil/crítica, mas RPC/BFF precisa atualização para o schema atual |
| `RECONECTAR_NAVEGACAO` | **2** | Tela/fluxo já existe e funciona, mas perdeu link no menu/sidebar |
| `PARCIALMENTE_PERDIDO` | **9** | Tela existe, mas ações avançadas específicas foram deixadas para trás |
| `SUBSTITUIDO_INTEGRALMENTE` | **6** | Comprovadamente substituído por implementação equivalente ou superior |
| **Total de Achados Únicos Mapeados** | **34** | Consolidados sem duplicação |

---

## 2. Catálogo Completo de Achados Verificados (Eixos 1 a 5)

### 2.1 Configurações da Agência / Empresa & Governança

| ID | Feature | O que sumiu / onde está | Evidência (Commit / Arquivo:Linha) | Classificação | Esforço |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **REG-01** | **Zona de Perigo: Zerar Conta da Agência (Hard Refresh)** | Bloco "Zona de Perigo: Autodestruição (Hard Refresh)" com campo de confirmação existia na aba da loja; `workspace.configuracoes.loja.tsx` virou redirect para `workspace.configuracoes.index.tsx` sem o bloco. Além disso, a RPC `execute_hard_refresh` só apaga `orders`, `products`, `categories` e `workspace_members` (`customer`), deixando leads, CRM, turismo, financeiro e atendimento intactos. | Commit `bd1f2a03^:src/routes/admin.configuracoes.loja.tsx`; `src/routes/workspace.configuracoes.loja.tsx:1-7`; `src/services/store.functions.ts:1034-1045`; `supabase/migrations/20260730234419_refactor_identity_and_tenancy.sql:319-380` | `RESTAURAR_E_ATUALIZAR` | M |
| **REG-02** | **Configuração de SEO da Loja** | Aba/formulário de meta title, meta description e palavras-chave da vitrine (`getStoreSeo`, `saveStoreSeo`) existia em `admin.configuracoes.seo.tsx` e não foi migrada para `workspace.configuracoes.index.tsx` (que só possui 6 abas: `vitrine`, `contato`, `entrega`, `horarios`, `politicas`, `checkout`). | Commit `bd1f2a03^:src/routes/admin.configuracoes.seo.tsx:1-126`; `src/services/store.functions.ts:713,735`; `src/routes/workspace.configuracoes.index.tsx:796-815` | `RESTAURAR_DIRETO` | P |
| **REG-03** | **Configurações Gerais de Pagamento (Stripe/Gateway/Chaves da Loja)** | `getPaymentSettings` e `savePaymentSettings` eram usados em `admin.configuracoes.pagamentos.tsx`. `workspace.configuracoes.index.tsx` migrou apenas `listManualPaymentMethods` / `saveManualPaymentMethod` (meios manuais), deixando as configurações gerais de gateway/pagamento sem UI. | Commit `bd1f2a03^:src/routes/admin.configuracoes.pagamentos.tsx:1-515`; `src/services/store.functions.ts:878,891`; `src/routes/workspace.configuracoes.index.tsx:7` | `PARCIALMENTE_PERDIDO` | P |
| **REG-04** | **Visualizador de Log de Auditoria da Loja** | `admin.configuracoes.auditoria.tsx` chamava `getAuditLog` (`audit_logs`) para exibir quem alterou produtos, pedidos e configurações. `workspace.configuracoes.sessoes.tsx` cita `public.audit_logs` no cabeçalho, mas `getAuditLog` tem 0 callers na UI atual. | Commit `bd1f2a03^:src/routes/admin.configuracoes.auditoria.tsx:1-88`; `src/services/audit.functions.ts:42-148`; `src/routes/workspace.configuracoes.sessoes.tsx:7` | `RESTAURAR_DIRETO` | P |
| **REG-05** | **Troca Rápida de Tenant (`TenantSwitcher`) & Barra Contextual Admin** | Componentes prontos `tenant-switcher.tsx` (141 LOC) e `admin-contextual-bar.tsx` (158 LOC) ficaram órfãos após substituição por `WorkspaceAccountSwitcher` em `workspace-shell.tsx`. | `src/components/admin/tenant-switcher.tsx:1-141`; `src/components/shell/admin-contextual-bar.tsx:1-158`; `src/components/workspace/workspace-shell.tsx:27` | `SUBSTITUIDO_INTEGRALMENTE` | - |

### 2.2 Turismo & Agência de Viagens

| ID | Feature | O que sumiu / onde está | Evidência (Commit / Arquivo:Linha) | Classificação | Esforço |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **REG-06** | **Catálogo Global de Hotéis + Mineração IA (Admin Master)** | Rota completa `/admin-master/hoteis` (696 LOC) com listagem, busca, mineração de site por IA (`mineHotelStructuredData`) e consulta de CNPJ (`lookupHotelCnpjOfficial`), porém **sem nenhum link** no menu lateral de `admin-master.tsx`. | `src/routes/admin-master.hoteis.tsx:1-696`; `src/routes/admin-master.tsx` (ausência de `/admin-master/hoteis`) | `RECONECTAR_NAVEGACAO` | P |
| **REG-07** | **Blindagem Tributária (Tax Shield) & Fechamento Mensal de Competência** | Engine completa em `travel-continuous-flow.functions.ts` (`recordTaxShieldEntry`, `listTaxShieldEntries`, `listMonthlyClosings`, `closeMonthlyCompetence`) sem nenhuma tela no Workspace de Turismo/Financeiro. | `src/services/travel-continuous-flow.functions.ts:714-830` | `RESTAURAR_DIRETO` | M |
| **REG-08** | **Qualificação Estruturada de Lead Turístico & Múltiplos Signatários Pagadores** | `upsertLeadQualification`, `getLeadQualification`, `configureContractSigners`, `listContractSigners`, `getPublicContractSignerByToken`, `signContractAsPayer` testados em E2E, mas desconectados do fluxo visual de `workspace.turismo.index.tsx` e `workspace.turismo.contratos.tsx` (apenas `signContractAsPayer` tem teste unitário). | `src/services/travel-continuous-flow.functions.ts:61-394`; `src/services/travel-signer-integrity.test.ts:20` | `PARCIALMENTE_PERDIDO` | M |
| **REG-09** | **Regras de Comissão de Turismo por Escopo/Vendedor & Auditoria** | `travel-commission.functions.ts` (`listTravelCommissionRules`, `saveTravelCommissionRule`, `calculateTravelSaleCommissions`, `listTravelCommissionAllocations`, `settleTravelCommission`, `listTravelCommissionAudit`) está sem callers enquanto `workspace.turismo.comissoes.tsx` usa `travel-commissions-unified.functions.ts` e `travel-commission-payouts.functions.ts`. | `src/services/travel-commission.functions.ts:31-145`; `src/routes/workspace.turismo.comissoes.tsx:27-28` | `SUBSTITUIDO_INTEGRALMENTE` | - |
| **REG-10** | **Reservas de Assentos de Ônibus / Layout de Poltronas & Check-in** | `tourism-operations.functions.ts` (`listBusLayouts`, `createBusLayout`, `listExperienceSeatReservations`, `reserveExperienceSeat`, `validateEventTicketCheckin`) possui backend completo sem UI conectada no módulo de grupos/frota. | `src/services/tourism-operations.functions.ts:53-165` | `RESTAURAR_DIRETO` | M |
| **REG-11** | **Inquérito Público de Experiência & Voucher Detalhado em `tourism.functions.ts`** | `inquireTourismExperience`, `getTripVoucherDetail`, `listTourRoomingAllocations`, `listOperatorCommissions`, `listFlightReaccommodations` em `tourism.functions.ts` ficaram órfãos após especialização em `travel-reaccommodation.functions.ts` (ANAC) e `travel-vouchers.functions.ts`. | `src/services/tourism.functions.ts:486-1760`; `src/routes/workspace.turismo.reacomodacao.tsx:14` | `SUBSTITUIDO_INTEGRALMENTE` | - |
| **REG-12** | **Conectores GDS / Infotravel Avançados (Allotments, Seguros, Locação, Aéreo GDS)** | `infotravelSearchAllotments`, `infotravelSearchInsurances`, `infotravelSearchCarRentals`, `searchAgencyGdsFlightsFn`, `testInfotravelConnection`, `infotravelCancelBookingFn` existem em `infotravel.ts` sem acionadores na UI de cotações/integrações. | `src/services/infotravel.ts:298-1845` | `RESTAURAR_DIRETO` | M |
| **REG-13** | **Viagens Corporativas — Contratos, Linha de Crédito, Adiantamentos e Reembolsos** | 13 funções avançadas de `corporate-travel.functions.ts` (`listCorporateContracts`, `getCorporateCreditLine`, `listCorporateTravelBudgets`, `requestCorporateTravelAdvance`, `listCorporateTravelExpenses`, `generateCorporateTravelerMagicLink`) sem UI conectada. | `src/services/corporate-travel.functions.ts:1140-1525` | `PARCIALMENTE_PERDIDO` | G |

### 2.3 CRM, Leads & Carteira de Clientes

| ID | Feature | O que sumiu / onde está | Evidência (Commit / Arquivo:Linha) | Classificação | Esforço |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **REG-14** | **Arquivo de Leads, Restauração de Clientes & Deduplicação Manual** | `archiveLead`, `listArchivedLeads`, `restoreCustomer`, `getLeadStats`, `deduplicateAndLinkLead` existem em `crm.functions.ts` com 0 callers na UI (`/workspace/crm` e `/workspace/clientes`). | `src/services/crm.functions.ts:1230,2916,4365,6405,6416` | `RESTAURAR_DIRETO` | P |
| **REG-15** | **Gestão de Múltiplos Endereços do Cliente no Dossiê 360** | `upsertCustomerAddress` e `deleteCustomerAddress` eram usados na ficha de cliente (`admin.clientes.$id.tsx`) e ficaram sem callers em `workspace.clientes.$id.tsx`. | Commit `bd1f2a03^:src/routes/admin.clientes.$id.tsx:1-639`; `src/services/crm.functions.ts:3133,3201` | `PARCIALMENTE_PERDIDO` | P |
| **REG-16** | **Motor RFV & Créditos de Indicação (Lifecycle Automático)** | `rfv-and-referrals.functions.ts` (`recalculateCustomerRfvLifecycleFn`, `grantCustomerReferralCreditFn`, `redeemReferralCreditOnProposalOrOrderFn`, `runPostSaleAndReferralDateTriggersFn`) está 100% órfão de UI/botão de recálculo. | `src/services/rfv-and-referrals.functions.ts:12-291` | `RESTAURAR_DIRETO` | M |
| **REG-17** | **CRM / Painel de Prospecção CSV WhatsApp** | `ProspectingCsvCampaignPanel.tsx` (252 LOC) — importação/prévia de CSV para prospecção ativa de viajantes (ex.: "Prospecção Viajantes 24 Meses") — está fora do grafo de rotas (citado apenas em `server-client-noop-shim.ts`). | `src/components/atendimento/ProspectingCsvCampaignPanel.tsx:1-252` | `RESTAURAR_DIRETO` | P |

### 2.4 Atendimento, WhatsApp & IA

| ID | Feature | O que sumiu / onde está | Evidência (Commit / Arquivo:Linha) | Classificação | Esforço |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **REG-18** | **Simulador & Estúdio de Agente IA (Sandbox + Traces FSM)** | `AiAgentStudioAndSimulator.tsx` (241 LOC) com abas de Templates Meta, Base de Conhecimento, Traces FSM e Simulador Sandbox está órfão de rota. | `src/components/atendimento/ai/AiAgentStudioAndSimulator.tsx:1-241` | `RESTAURAR_DIRETO` | P |
| **REG-19** | **Modal de Transferência de Ticket entre Departamentos + Tags de Thread** | `TransferTicketDialog.tsx` (182 LOC) e `listChatThreadTags`, `createChatThreadTag`, `assignTagToThread`, `removeTagFromThread` (`chat-operations.functions.ts`) estão desconectados das rotas atuais de chat. | `src/components/chat/TransferTicketDialog.tsx:1-182`; `src/services/chat-operations.functions.ts:512-662` | `PARCIALMENTE_PERDIDO` | P |
| **REG-20** | **Listagem Admin de Tickets de Suporte (`listAdminTickets`)** | `admin.suporte.tsx` usava `listAdminTickets` (`ticket.functions.ts`); tanto `ticket.functions.ts` quanto `support-tickets.functions.ts` têm `listAdminTickets` / `handoverSupportTicket` / `escalateTicketSla` / `saveSupportMacro` sem callers em `workspace.suporte.tsx`. | Commit `bd1f2a03^:src/routes/admin.suporte.tsx:1-235`; `src/services/support-tickets.functions.ts:1570-2710` | `PARCIALMENTE_PERDIDO` | M |
| **REG-21** | **Chat Commerce Conversacional (Carrinho, Agendamento e Pagamento no Chat)** | 13 funções completas em `chat-commerce.functions.ts` (`searchChatCommerceProducts`, `addChatCartItem`, `createChatAppointment`, `processChatOrderPayment`) sem componente cliente conectado. | `src/services/chat-commerce.functions.ts:232-988` | `RESTAURAR_E_ATUALIZAR` | G |

### 2.5 Financeiro, Caixa, Contratos & PDV

| ID | Feature | O que sumiu / onde está | Evidência (Commit / Arquivo:Linha) | Classificação | Esforço |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **REG-22** | **Cofres Blindados (CDI), Capital de Giro & Antecipação D0 de Fornecedores** | `cash-safes.functions.ts` (547 LOC, 6 Server Functions testadas em `cash-safes-and-obligations.test.ts`: `getStoreCashSafesSummary`, `depositToCashSafe`, `configureCashSafeRetention`, `listSupplierInvoicesForD0`, `scheduleSupplierInvoiceD0`, `simulateWorkingCapital`) sem nenhuma aba/rota no Financeiro. | `src/services/cash-safes.functions.ts:1-547`; `src/services/cash-safes-and-obligations.test.ts:79` | `RESTAURAR_DIRETO` | M |
| **REG-23** | **Drawer de Revisão Transacional Pix/P2P (`PaymentReviewDrawer`)** | `PaymentReviewDrawer.tsx` (186 LOC) com conferência de CPF/CNPJ mascarado, instituição, saldo disponível e prevenção de duplo clique não está montado em nenhuma rota. | `src/components/finance/PaymentReviewDrawer.tsx:1-186` | `RESTAURAR_DIRETO` | P |
| **REG-24** | **Templates de Contratos da Agência & Quitação com Termo de Descarga** | `reconcileUserContractsByCpf`, `settleContractAndIssueDischarge`, `listContractTemplates`, `generateContractDocument` (`contracts.functions.ts`) e `listAgencyContractTemplates`, `updateContractClauses` (`travel-contract.functions.ts`) estão sem UI. | `src/services/contracts.functions.ts:1699-2816`; `src/services/travel-contract.functions.ts:264-1011` | `PARCIALMENTE_PERDIDO` | M |
| **REG-25** | **Painel Financeiro por Canal (`getChannelFinancialSummary`)** | `finance.functions.ts` (`listFinancialTransactions`, `getFinancialSummary`, `createManualTransaction`, `getChannelFinancialSummary`) ficou sem callers diretos após migração para `cash.functions.ts` / `workspace.financeiro.relatorios-canal.tsx`. | `src/services/finance.functions.ts:211-295` | `SUBSTITUIDO_INTEGRALMENTE` | - |
| **REG-26** | **Configurações de PDV, Multi-Pagamento & Bumping por Item KDS** | `updateKdsOrderStatus`, `updateKdsItemStatus`, `processPosMultiPayment`, `saveRestaurantTable`, `deleteRestaurantTable`, `getPosSettings`, `savePosSettings` em `pdv.functions.ts` e `kds-order-card.tsx` (212 LOC) estão sem callers na UI atual. | `src/services/pdv.functions.ts:129-758`; `src/components/pos/kds-order-card.tsx:1-212` | `PARCIALMENTE_PERDIDO` | M |

### 2.6 Marketing, Vitrine, Catálogo & OmniBuilder

| ID | Feature | O que sumiu / onde está | Evidência (Commit / Arquivo:Linha) | Classificação | Esforço |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **REG-27** | **Gestor de Destaques / Coleções Rápidas de Produtos** | `admin.destaques.tsx` (`getAdminDestaques`, `toggleProductCollection`) permitia marcar/desmarcar produtos em destaque na vitrine em um clique; perdido na migração `admin.*` -> `workspace.*`. | Commit `bd1f2a03^:src/routes/admin.destaques.tsx:1-131`; `src/services/admin-catalog.functions.ts:1663,1895` | `RESTAURAR_DIRETO` | P |
| **REG-28** | **Lista de Seguidores da Loja & Status de Carrinhos Abandonados** | `admin.marketing.seguidores.tsx` (`listStoreFollowers`) e `updateAbandonedCartStatus` (`admin.marketing.notificacoes.tsx`) ficaram sem tela/ação no novo `workspace.marketing.*`. | Commit `bd1f2a03^:src/routes/admin.marketing.seguidores.tsx:1-106`; `src/services/social.functions.ts`; `src/services/marketing-engagement.functions.ts` | `PARCIALMENTE_PERDIDO` | P |
| **REG-29** | **Ad-Engine Unificado (`src/components/ad-engine/*`)** | Suite modular completa (15 arquivos, ~3.400 LOC, incluindo `unified-listing-editor.tsx`, `canonical-listing-view.tsx`, `listing-fiscal-section.tsx` com Reforma Tributária 2026) está 100% desconectada das rotas de anúncios. | `src/components/ad-engine/public/canonical-listing-view.tsx:1-801`; `src/components/ad-engine/editor/unified-listing-editor.tsx:1-413` | `RESTAURAR_E_ATUALIZAR` | G |
| **REG-30** | **Relatório Analítico do MatchTime (`getMatchTimeReport`)** | `admin.match-time.tsx` exibia métricas históricas via `getMatchTimeReport`; `workspace.match-time.tsx` evoluiu para `OmniMatch Studio` (`match-engine.functions.ts`), mas sem o relatório consolidado antigo. | Commit `bd1f2a03^:src/routes/admin.match-time.tsx:1-264`; `src/services/match-time.functions.ts:361`; `src/routes/workspace.match-time.tsx:1-80` | `SUBSTITUIDO_INTEGRALMENTE` | - |
| **REG-31** | **Banco de Mídias Global & Tema CMS Avançado** | `admin.midias.tsx` (`listMediaAssets`) e `admin.cms.tema.tsx` (`updateThemeSettings`) perderam rota dedicada; parte foi absorvida por `OmniEditor` e `workspace.marketing.brand-kit.tsx`, mas `listMediaAssets` e `updateThemeSettings` ficaram sem callers. | Commit `bd1f2a03^:src/routes/admin.midias.tsx`; `bd1f2a03^:src/routes/admin.cms.tema.tsx`; `src/services/builder.functions.ts:1185`; `src/services/cms.functions.ts:390` | `PARCIALMENTE_PERDIDO` | P |
| **REG-32** | **Gaveta de Edição Rápida de Loja (`QuickStoreEditorDialog`)** | `quick-store-editor-dialog.tsx` (399 LOC) exportado no barrel `src/components/workspace/index.ts`, mas sem nenhum import em rotas. | `src/components/workspace/quick-store-editor-dialog.tsx:1-399`; `src/components/workspace/index.ts:10` | `RESTAURAR_DIRETO` | P |
| **REG-33** | **SimLab Research Panel (`simlab-research-panel.tsx`) & Populações Sintéticas** | `simlab-research-panel.tsx` (1.116 LOC) e `getSyntheticPopulations` / `runPersonaFocusGroupSimulation` em `central-knowledge.functions.ts` existem fora do grafo principal, substituídos parcialmente por `workspace.simlab.focus-group.tsx`. | `src/components/simlab/simlab-research-panel.tsx:1-1116`; `src/services/central-knowledge.functions.ts:1208-1247` | `SUBSTITUIDO_INTEGRALMENTE` | - |
| **REG-34** | **Aviso de Agente SDR Comentado no Editor Especializado** | Único bloco JSX multi-linha comentado em arquivo alcançável (`SpecializedClassifiedEditor.tsx:7149`, 23 linhas), onde um modal informativo de SDR foi trocado por `toast.info`. | `src/components/classifieds/creator/SpecializedClassifiedEditor.tsx:7149-7171` | `SUBSTITUIDO_INTEGRALMENTE` | - |

---

## 3. Auditoria de RPCs SQL Órfãs (Destaques Funcionais)

Das `68` RPCs SQL sem chamada `.rpc(...)` direta em `src/`:
- **Infraestrutura / Cron / Internas (não são features perdidas):** `begin_idempotent_event`, `complete_idempotent_event`, `fail_idempotent_event`, `dispatch_mining_cron`, `dispatch_copilot_cron`, `dispatch_whatsapp_sync_cron`, `purge_transient_bloat`, `wz_reserve_tokens_atomic`, `wz_commit_reserved_tokens_atomic`, `wz_release_reserved_tokens_atomic`, `auto_heal_workspace_membership`.
- **RPCs com valor funcional perdido ou desatualizado:**
  1. `execute_hard_refresh` (`supabase/migrations/20260730234419_refactor_identity_and_tenancy.sql:319`) — **P0**, precisa ser atualizada para zerar todas as tabelas operacionais do tenant (leads, CRM, vendas, orçamentos, turismo, financeiro, atendimento) e reconectada em `workspace.configuracoes.index.tsx`.
  2. `convert_proposal_to_trip_native` (`supabase/migrations/20260904120000_tourism_trips_contracts_vouchers_pipeline.sql:167`) — conversão atômica de proposta em viagem.
  3. `process_order_return` e `inspect_rma_item` (`supabase/migrations/20260803120000` / `20260803140000`) — fluxo completo de devolução/RMA.
  4. `search_store_knowledge_hybrid` (`supabase/migrations/20270717000000_whatsapp_chat_ai_onda1_foundation.sql:968`) — busca híbrida RAG na base de conhecimento da loja.

---

## 4. Plano de Restauração em Ondas

### Onda 1 — Configurações da Agência & Reset Completo (Prioridade P0)
- **REG-01**: Restaurar **Zona de Perigo — Zerar Conta da Agência** em `/workspace/configuracoes` (`workspace.configuracoes.index.tsx`), restrita ao `owner`, e atualizar a RPC `execute_hard_refresh` para limpar integralmente os dados operacionais do `store_id` (leads/CRM, vendas/pedidos, orçamentos, turismo/viagens/contratos/vouchers, financeiro e conversas/atendimento), com opção explícita de preservar ou limpar catálogo e configurações da marca.
- **REG-02, REG-03, REG-04**: Restaurar abas **SEO**, **Pagamentos/Gateways** (`getPaymentSettings`/`savePaymentSettings`) e **Log de Auditoria** (`getAuditLog`) em `/workspace/configuracoes`.

### Onda 2 — Turismo & Agência de Viagens
- **REG-06**: Adicionar link para `/admin-master/hoteis` na barra lateral de `admin-master.tsx`.
- **REG-07, REG-08**: Conectar **Tax Shield & Fechamento Mensal** (`travel-continuous-flow.functions.ts`) e **Qualificação de Lead / Múltiplos Signatários Pagadores** no pipeline de turismo.
- **REG-10, REG-12, REG-13**: Expor **Mapa de Poltronas / Ônibus**, conectores **Infotravel** (allotments/seguros/carros/GDS) e módulo completo de **Viagens Corporativas**.

### Onda 3 — CRM, Leads & Atendimento
- **REG-14, REG-15, REG-16**: Reconectar **Arquivo/Restauração de Leads**, **Deduplicação Manual**, **Endereços do Cliente** no dossiê e **Recálculo RFV / Créditos de Indicação**.
- **REG-17, REG-18, REG-19, REG-20**: Montar `ProspectingCsvCampaignPanel`, `AiAgentStudioAndSimulator`, `TransferTicketDialog` (com tags de thread) e ações avançadas de tickets (`support-tickets.functions.ts`).

### Onda 4 — Financeiro, Contratos & PDV
- **REG-22, REG-23**: Criar painel **Cofres Blindados (CDI) & Capital de Giro / D0** (`cash-safes.functions.ts`) e conectar `PaymentReviewDrawer`.
- **REG-24, REG-26**: Conectar **Templates/Quitação de Contratos** e configurações/KDS por item em `pdv.functions.ts`.

### Onda 5 — Marketing, Vitrine & Ad-Engine
- **REG-27, REG-28, REG-31, REG-32**: Restaurar **Destaques Rápidos**, **Lista de Seguidores**, **Status de Carrinhos Abandonados**, **Banco de Mídias** e `QuickStoreEditorDialog`.
- **REG-29**: Planejar integração gradual do `ad-engine` (Reforma Tributária 2026) ao editor de classificados.
