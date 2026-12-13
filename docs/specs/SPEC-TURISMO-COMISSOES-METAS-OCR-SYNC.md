# SPEC-TURISMO-COMISSOES-METAS-OCR-SYNC — Integridade Comercial, Comissões, Metas, OCR & Sincronização Cross-Module

## 1. Requisitos em Sintaxe EARS

1. **Atribuição de Vendedor / Consultor:**
   - **QUANDO** um usuário importar ou editar uma reserva/viagem (`OperatorVoucherImportSheet` / `applyParsedVoucherToTrip`), **O SISTEMA DEVE** permitir selecionar explicitamente o `sellerProfileId` (vendedor/consultor responsável, permitindo que perfis administrativos/operacionais vinculem um colega da equipe), e **DEVE** resolver `seller_name` a partir de `employees.full_name` -> `profiles.full_name` -> `agency_agent_commission_profiles.agent_name`, nunca gravando `"Consultor"` genérico quando houver perfil identificado.
2. **Motor de Comissões & Regras Editáveis (SSOT):**
   - **QUANDO** uma venda for sincronizada em `syncTourismSaleToFinancialSheetServer`, **O SISTEMA DEVE** distinguir `gross_sale_cents`, `operator_table_price_cents`, `non_commissionable_cents` (taxas) e `net_sale_cents` (base comissionável), aplicando regras editáveis da operadora (`travel_suppliers`) e do perfil do consultor (`agency_agent_commission_profiles`), sem mascarar ausência de configuração com percentual silencioso ou zerar comissão sem visibilidade.
   - **QUANDO** um gestor acessar `workspace.turismo.minhas-vendas` ou `workspace.turismo.comissoes`, **O SISTEMA DEVE** disponibilizar edição completa de regras de comissão por consultor (faixas, % base, % over, base de cálculo, gatilho de liberação, chave Pix, ocultação de margem líquida) e recálculo em lote.
3. **Metas por Nicho, Canais & Origens de Lead:**
   - **QUANDO** a loja pertencer ao nicho Turismo (`isTourism`), **O SISTEMA NUNCA DEVE** exibir canais de varejo/delivery (`iFood`, `Mercado Livre`, `Amazon`) em `workspace.relatorios.metas`.
   - **QUANDO** um gestor configurar metas comerciais (`saveRevenueGoals`), **O SISTEMA DEVE** permitir definir metas por **Origem de Lead / Canal de Aquisição** (Meta Ads com benchmark, Google Ads, WhatsApp, Balcão/Presencial, Indicação, Vitrine Online, Operadoras) e metas individuais por consultor, separando claramente **Meta Comercial** de **Comissão do Consultor**.
4. **Financeiro Completo na Viagem & Paridade OCR / Proposta → Viagem:**
   - **QUANDO** o usuário abrir a aba Financeiro de uma viagem (`workspace.turismo.viagens.$id`), **O SISTEMA DEVE** exibir e permitir editar (para Admin/Financeiro) os dados da Ficha Financeira Soberana (`travel_sale_financial_sheets`): preço bruto, taxas não comissionáveis, base comissionável, regime tarifário (`gross`/`net`/`gross_plus_over`), comissão da agência, over, descontos subsidiados, comissão do consultor, rateio por pagador/pax e saldo operadora.
   - **QUANDO** uma proposta for convertida em viagem ou importada via OCR (`OperatorVoucherImportSheet`), **O SISTEMA DEVE** preservar `seller_profile_id`, `lead_origin_channel`, `internal_pricing`, taxas, custos, quartos, passageiros e `payment_splits`.
5. **Sincronização Cross-Module (App do Colaborador, RH/DP e Financeiro):**
   - **QUANDO** um colaborador acessar `_store.conta.colaborador`, **O SISTEMA DEVE** exibir a aba **Vendas, Comissões & Metas** com suas vendas reais, status de liberação, recibos off-payroll e progresso da meta individual, respeitando `hideAgencyNetFromSeller`.

## 2. Arquivos no Escopo
- `src/services/travel-commissions-unified.functions.ts`
- `src/services/travel-lifecycle.functions.ts`
- `src/services/travel-financials.functions.ts`
- `src/services/travel-proposal.functions.ts`
- `src/services/revenue-goals.functions.ts`
- `src/components/tourism/vouchers/operator-voucher-import-sheet.tsx`
- `src/routes/workspace.turismo.minhas-vendas.tsx`
- `src/routes/workspace.turismo.viagens.$id.tsx`
- `src/routes/workspace.relatorios.metas.tsx`
- `src/routes/_store.conta.colaborador.tsx`
- `docs/design/DECISIONS.md`
