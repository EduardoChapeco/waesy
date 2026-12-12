# SPEC-TRAVEL-PRICING-DISCOUNTS-POLICIES — Motor de Precificação, Detecção Gross/Net, Descontos Auditáveis e Políticas Comerciais

## 1. Contexto e Objetivo
Unificar e tornar 100% editável e auditável o ciclo financeiro de precificação de turismo no Waesy:
1. Detecção inteligente de regime tarifário (`net`, `gross`, `gross_plus_over`) em ofertas vindas via API (InfoTravel/GDS/Orquestrador) vs propostas capturadas ou manuais, evitando duplo markup quando a tarifa já inclui comissão e preservando o markup por canal quando vem `net`.
2. Decomposição interna editável na proposta (Tarifa Tabela, Custo Net, Taxas, Comissão Embutida, Over/Markup, Taxa DU/RAV, Descontos Tipados, Margem Líquida), com isolamento Zero-Trust da visualização pública do cliente.
3. Motor de descontos com atribuição financeira clara (Operadora, PIX Operadora, Agência, Consultor, Compartilhado) refletido deterministicamente no motor de comissões (`commission-engine.ts`).
4. Políticas comerciais configuráveis por agência (tetos de desconto por alçada, piso mínimo de margem, motivo obrigatório) e auditoria de descontos aplicados nas métricas.

## 2. Requisitos em Sintaxe EARS

- **REQ-01 (Detecção API Gross vs Net):** WHEN uma oferta de turismo é recebida de uma API externa com `commissionPercent > 0`, `agencyCommissionBrl > 0` ou par explícito (`supplierNetCents > 0` e `grossTotalCents > supplierNetCents`), THE SYSTEM SHALL classificar a tarifa como `gross` (ou `gross_plus_over` se configurado no fornecedor), evitando a aplicação duplicada de markup sobre tarifa já comissionada.
- **REQ-02 (Preservação Tarifa Net):** WHEN uma oferta de API não informa comissão embutida e o fornecedor/agência opera em regime `net`, THE SYSTEM SHALL preservar a aplicação do markup por canal (`app`, `agency`, `corporate`) exatamente como configurado.
- **REQ-03 (Regime Híbrido Gross + Over):** WHEN um fornecedor ou proposta utiliza `fare_pricing_mode = 'gross_plus_over'`, THE SYSTEM SHALL preservar a comissão embutida da operadora e somar apenas o Over (%) ou Taxa de Serviço/RAV configurada.
- **REQ-04 (Descontos no Motor de Comissões):** WHEN uma venda possui preço final inferior à tabela da operadora ou possui descontos registrados, THE SYSTEM SHALL preservar `operatorTablePriceCents` integral, calcular `discountFromTableCents`, abater `agencyFundedDiscountCents` da receita da agência e abater `agentFundedDiscountCents` da comissão do consultor, sem reduzir receita quando o desconto for `supplier_funded` ou `supplier_pix`.
- **REQ-05 (Composição Editável na Proposta):** WHILE o consultor ou gestor edita uma proposta no Studio (`unified-proposal-workspace`), THE SYSTEM SHALL permitir editar regime tarifário, tarifa tabela, custo net, comissão embutida, over/markup, taxa de serviço e múltiplos descontos com origem e motivo, recalculando em tempo real o preço final, o total de descontos e o status de política comercial.
- **REQ-06 (Isolamento Zero-Trust Público):** THE SYSTEM SHALL strip todas as chaves internas de precificação (`internal_pricing`, `supplier_net`, `embedded_commission`, `agency_markup`, `policy_violation`, `margin`, `cost`) antes de servir qualquer proposta na rota pública `/proposta/$token`.
- **REQ-07 (Políticas Comerciais & Alçadas):** WHEN o percentual de desconto total excede o limite do consultor, excede o limite do gerente ou derruba a margem líquida abaixo do piso da agência, THE SYSTEM SHALL classificar a proposta como `requires_manager_approval` ou `blocked_below_floor`, registrando as violações para governança e auditoria.
- **REQ-08 (Auditoria de Descontos):** WHEN o gestor acessa Métricas em Fornecedores/Turismo, THE SYSTEM SHALL exibir total vendido, total de descontos aplicados (separado por fonte pagadora), taxa média de desconto e contagem de exceções de política comercial.

## 3. Arquivos no Escopo
- `src/lib/travel-pricing.ts` (motor de precificação, detecção API, descontos e política comercial)
- `src/lib/travel/commission-engine.ts` (correção de desconto sobre tabela e fontes de desconto)
- `src/types/travel-suppliers.ts` e `src/types/corporate-travel.ts` (tipos canônicos)
- `src/services/travel-supply-orchestrator.service.ts` (propagação de detecção `gross`/`net`/`gross_plus_over`)
- `src/services/travel-gds-workbench.functions.ts` (propagação em pacotes/hotéis/voos/carros)
- `src/services/travel-suppliers.functions.ts` (CRUD políticas comerciais, regime `gross_plus_over` e auditoria de descontos)
- `src/services/travel-proposal.functions.ts` (persistência + sanitização Zero-Trust de `internal_pricing`)
- `src/services/travel-commissions-unified.functions.ts` e `src/services/travel-financials.functions.ts` (propagação de descontos para o motor de comissões)
- `src/components/tourism/studio/ProposalInternalPricingPanel.tsx` (novo painel editável no Studio)
- `src/components/tourism/unified-proposal-workspace.tsx` (integração do painel interno)
- `src/routes/workspace.turismo.fornecedores.tsx` (regime `gross_plus_over`, modal de Políticas Comerciais e auditoria de descontos)
- Testes unitários em `src/lib/travel-pricing.test.ts` e `src/lib/travel/commission-engine.test.ts`

## 4. Critérios de Aceite (DoD)
- Testes unitários cobrindo detecção API `gross`/`net`/`gross_plus_over`, descontos por fonte pagadora, alçadas de política comercial e sanitização pública.
- `npm run typecheck` Exit Code 0.
- `npm run build` Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
