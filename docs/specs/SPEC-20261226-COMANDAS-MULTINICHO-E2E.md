# SPEC-20261226-COMANDAS-MULTINICHO-E2E

- **Data:** 2026-12-26
- **Status:** Aprovada para execução (Expansão End-to-End Multi-Nicho)
- **Base:** Pós-`DEC-716` (Onda 1 concluída)
- **Escopo Estrito:**
  - `src/lib/comanda-receipt.ts` (novo — helper puro multi-nicho de template de recibo/conferência térmica 80mm/58mm e ESC/POS)
  - `src/lib/comanda-receipt.test.ts` (novo)
  - `src/services/service-orders.functions.ts` (mutação cirúrgica — DRE, Caixa, Ledger SHA-256, CRM LTV, RBAC e auditoria em OS)
  - `src/services/cash.functions.ts` (mutação cirúrgica — chave de idempotência opcional vinda do cliente sem `Date.now()` cego)
  - `src/services/multi-domain-payment-settlement.service.ts` (mutação cirúrgica — `reference_date` e verificação de erro em `financial_transactions`)
  - `src/services/booking.functions.ts` (mutação cirúrgica — `listComandasHistory`, `saveAppointmentExtraItems`, `discount_reason` e `override_manager_id`)
  - `src/services/crm.functions.ts` (mutação cirúrgica — `appointments` e `serviceOrders` no `getCustomer360` + `timeline`)
  - `src/components/booking/salon-comandas-board.tsx` (mutação cirúrgica — histórico com filtros avançados, KPIs, impressão térmica 80mm/58mm e conferência)
  - `src/components/booking/appointment-checkout-modal.tsx` (mutação cirúrgica — salvar itens na comanda, desconto `%`/`R$`, PIN gerencial via `ManagerOverrideDialog`, motivo, conferência e recibo térmico)
  - `src/routes/workspace.clientes.$id.tsx` (mutação cirúrgica — aba **Comandas & Atendimentos** com reimpressão de recibo)
  - `src/routes/workspace.pdv.index.tsx` (mutação cirúrgica — contador/atalho contextual de comandas abertas de salão/serviços)
  - `src/services/__tests__/comandas-multinicho-e2e.test.ts` (novo)
  - `docs/design/DECISIONS.md` (DEC-717)

---

## Requisitos EARS Multi-Nicho

### R1 — Template Canônico de Recibo & Conferência Multi-Nicho
- **THE SYSTEM SHALL** prover `buildComandaThermalReceipt(input)` em `src/lib/comanda-receipt.ts` suportando os 4 tipos operacionais: `salon_comanda` (beleza/barbearia/clínica/saúde/pet), `table_comanda` (gastronomia), `service_order` (assistência/oficina/automotivo) e `pos_sale` (varejo/supermercado/farmácia/atacado), gerando `ThermalReceiptData` compatível com `printThermalReceipt` (`80mm`/`58mm`) e `buildEscPosReceipt`.

### R2 — Propagação Financeira/Contábil para Ordens de Serviço (`tech_repair`, `automotive`)
- **WHEN** `updateServiceOrderStatus` transiciona uma OS para `"delivered"` ou `"completed"` (pela primeira vez), **THE SYSTEM SHALL**:
  - verificar `assertWorkspaceModulePermission(identity, "comandas", "finalize")`;
  - lançar em `financial_transactions` com `type: "revenue_pos_sale"`, `reference_date`, `category: "Ordens de Serviço"` de forma idempotente (`[os:${id}]`);
  - lançar em `cash_register_entries` (`channel_source: "service_orders"`) caso haja caixa aberto;
  - registrar no ledger imutável via `recordLedgerEntryCore` (`transactionType: "booking_payment"`, `referenceEntityType: "service_order"`, `idempotencyKey: "service_order_checkout:${id}"`);
  - atualizar `customers_crm` quando `customer_id` existir;
  - gravar trilha em `comanda_audit_logs` (defensivo se tabela pendente).

### R3 — Hardening Cross-Nicho (PDV & Turismo)
- **THE SYSTEM SHALL** aceitar `idempotencyKey` determinística em `processPOSSale` (`cash.functions.ts`) para evitar duplicidade em retries de venda PDV (varejo/supermercado/farmácia/atacado/gastronomia).
- **THE SYSTEM SHALL** gravar `reference_date` e verificar `.error` em `multi-domain-payment-settlement.service.ts` ao registrar pagamentos de propostas de turismo em `financial_transactions`.

### R4 — Persistência de Itens, Histórico Avançado & Governança de Desconto (Salão/Serviços)
- **THE SYSTEM SHALL** prover `saveAppointmentExtraItems` para persistir `extra_items` na comanda aberta sem exigir fechamento imediato.
- **THE SYSTEM SHALL** prover `listComandasHistory` com filtros de período (`date_from`/`date_to`), `status`, `resource_id` (profissional), `payment_method`, `search` e retorno de KPIs agregados.
- **WHEN** o desconto no `AppointmentCheckoutModal` exceder `max_discount_without_pin` (lido de `getPosSettings`), **THE SYSTEM SHALL** exigir autorização via `ManagerOverrideDialog` e registrar `discount_reason` em `comanda_audit_logs`.

### R5 — Ficha 360 do Cliente Unificada (`workspace.clientes.$id.tsx`) & Impressão Térmica
- **THE SYSTEM SHALL** incluir `appointments` (comandas de atendimento) e `serviceOrders` (OS) no retorno de `getCustomer360` e na `timeline` unificada.
- **THE SYSTEM SHALL** exibir a aba **Comandas & Atendimentos** em `workspace.clientes.$id.tsx` listando comandas abertas/fechadas, OS e pedidos com ação direta de **Reimprimir Recibo (80mm/58mm)**.
- **THE SYSTEM SHALL** disponibilizar impressão de **Conferência** (comandas abertas) e **Recibo / 2ª Via** (fechadas) em `SalonComandasBoard` e `AppointmentCheckoutModal`.

### R6 — Badge de Comandas Abertas no PDV
- **THE SYSTEM SHALL** exibir em `workspace.pdv.index.tsx` o contador em tempo real de comandas abertas do dia (usando `listAppointments` em nichos de serviço/beleza ou `getSalonTablesOverview` em gastronomia) no botão de acesso rápido a `/workspace/pdv/comandas`.
