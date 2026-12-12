# M9 — Financeiro, Comissões, Fornecedores, Metas & Conciliação

**Escopo:** Composição financeira 8 blocos (`travel_sale_financial_sheets`), comissões e premiações por fora da folha (`include_in_payroll = false` + recibo SHA-256), borderôs e baixas de operadoras (`OperatorBillingPanel`), metas estatísticas (`workspace.relatorios.metas`), política de markup e Pix sem fallback.
**Status Consolidado:** `COMPLETO E AVANÇADO COM DUPLICAÇÃO DE MOTOR` (pipeline soberano robusto, porém coexiste motor legado `travel-commission.functions.ts` e planilha in-page gravando em JSON separado).

---

## Bloco A — Narração Conceitual e Fundamento de Negócio (Como Deveria Ser)

1. **Para que serve & Dor que resolve:**
   Controla a matemática real da agência de turismo — onde o faturamento bruto (GMV) não é receita da agência, mas sim a diferença entre tarifa paga ao fornecedor/operadora (`net`), taxa DU/fee, over/comissão recebida e comissão paga ao consultor. Resolve furos de caixa por vendas não conciliadas com operadoras e evita passivo trabalhista ao formalizar premiações/comissões por fora com recibo assinado/aceito digitalmente.
2. **Impacto na Empresa:**
   - **Proteção de Margem:** Impede que descontos de consultores corroam a margem líquida abaixo do piso.
   - **Conciliação 100% Rastreável:** Borderôs (`receivable_from_operator` e `payable_net_to_operator`) e baixas gravam simultaneamente em `travel_sale_financial_sheets`, `financial_transactions` e `travel_financial_audit_logs`.
   - **Previsibilidade:** Metas com forecast EWMA (`P10/P50/P90`) e pipeline ponderado.
3. **Casos de Uso Reais:**
   - **CU-M9-01 (Venda Comissionada + Borderô da Operadora):** Consultor fecha pacote de R$ 12.000 (Net R$ 10.400, Over/Comissão R$ 1.600). O financeiro gera borderô para a operadora (`OperatorBillingPanel`), registra NFS-e e dá baixa quando o repasse cai na conta.
   - **CU-M9-02 (Fechamento de Premiação Off-Payroll):** No fim do mês, gestor gera recibo `REC-PREM-YYYYMM-XXXX` para o consultor (`include_in_payroll = false`), trava duplicidade via `agent_payout_receipt_id`, liquida e o consultor confirma ciente no `CommissionAwardReceiptModal`.
   - **CU-M9-03 (Simulação de Cancelamento / Carta de Crédito):** Cliente cancela viagem; gestor usa `simulateTripCancellationAndCredit` para calcular multa da operadora vs. retenção da agência e crédito líquido.
4. **Regras de Negócio & Lógicas:**
   - **SSOT Único:** Deve existir **um único motor de cálculo** (`travel-commissions-unified.functions.ts` sobre `travel_sale_financial_sheets`) e zero tabelas paralelas divergentes.
   - **Pix Sem Fallback (`SPEC-20261030`):** Qualquer cobrança Pix deve exigir `stores.settings.pix_key` explícita e falhar antes de emitir contrato/reserva se ausente (`generateTravelReservationCheckout` já cumpre; `OtaSelfServiceCheckoutModal` ainda viola — ver M10).

---

## Bloco B — Multifluxos e Passo a Passo Granular (Botão por Botão)

1. **Fluxo A — Gestão de Comissões & Operações (`/workspace/turismo/comissoes`):**
   - Aba `operacoes`: lista `travel_sale_financial_sheets`, abre Modal 8 Blocos (`upsertTravelSaleFinancialSheet`).
   - Aba `cobranca` (`OperatorBillingPanel`): botões `Atualizar`, `Gerar Borderô` (direção `receivable_from_operator` / `payable_net_to_operator`, NFS-e, vencimento), `Conciliar / Baixar` (`reconcileOperatorReceivableFn` / `settleOperatorBillingBatchFn`).
   - Aba `premiacoes`: breakdown por consultor, `Gerar Recibo` (`createOffPayrollAwardReceiptFn`), `Liquidar` (`markOffPayrollReceiptPaidFn`), `Imprimir PDF` (`CommissionAwardReceiptModal`).
   - Aba `regras` (`InlineSalesSpreadsheetAndGoalsPanel`): edição in-page, `Salvar Planilha`, `Regras de Over por Operadora`, `simulateTripCancellationAndCredit`.
2. **Fluxo B — Visão do Consultor (`/workspace/turismo/minhas-vendas`):**
   - Abas `agencia` (gestor), `consultor` (termômetro de faixa + metas individuais) e `recibos` (`Confirmar Recebimento / Ciente` -> `acknowledgeOffPayrollReceiptFn`).
3. **Fluxo C — Prontuário Comercial do Colaborador (`EmployeeCommercialProfilePanel`):**
   - Seleciona `competenceMonth`, visualiza lançamentos e gera recibo individual.
4. **Fluxo D — Metas & Forecast (`/workspace/relatorios/metas`):**
   - `getRevenueGoalsAndForecast` (EWMA, `P10/P50/P90`, RBAC `isPersonalScope`), `generateGoalsAiInsightsFn`, export CSV e edição de metas (`saveRevenueGoals`).

---

## Bloco C — Inventário Real e Maturidade

| Funcionalidade / Engine | Status Real | Evidências | Avaliação / Problema |
|---|---|---|---|
| Motor Unificado 8 Blocos & Off-Payroll | `COMPLETO E AVANÇADO` | `travel-commissions-unified.functions.ts`, `travel-commission-payouts.functions.ts`, `CommissionAwardReceiptModal.tsx` | Avançado: SHA-256, trava contra duplicidade, RBAC e aceite digital. |
| Borderô & Conciliação de Operadoras | `COMPLETO E AVANÇADO` | `OperatorBillingPanel.tsx`, `travel-operator-billing.functions.ts` | Avançado: gravação tripla + log de auditoria. |
| Metas Estatísticas & Forecast | `COMPLETO E AVANÇADO` | `workspace.relatorios.metas.tsx`, `revenue-goals.functions.ts` | Avançado: EWMA, P10/P50/P90, sazonalidade e IA. |
| Motor Legado Paralelo | `DUPLICADO (P1)` | `src/services/travel-commission.functions.ts:31-160` | Mantém `travel_commission_rules` e `travel_commission_allocations` desconectados do SSOT `travel_sale_financial_sheets`. |
| Planilha In-Page (`InlineSalesSpreadsheetAndGoalsPanel`) | `PARCIAL / DIVERGENTE (P1)` | `InlineSalesSpreadsheetAndGoalsPanel.tsx:76-156` | Persiste linhas no JSON de config (`saveAgencySalesAndCommissionConfigFn`) em vez de sincronizar com `travel_sale_financial_sheets`. |

---

## Bloco D & E — Gaps e Especificação EARS (M9)

- **[EARS-M9-01 | P1]** `The system shall` deprecate and remove/redirect the parallel commission engine in `src/services/travel-commission.functions.ts` so all commission rules, allocations, and settlements read and write exclusively to `travel_sale_financial_sheets` and `travel_commission_payout_receipts`.
- **[EARS-M9-02 | P1]** `When` an operator edits or adds a sale row inside `InlineSalesSpreadsheetAndGoalsPanel`, `the system shall` upsert the corresponding record in `travel_sale_financial_sheets` via `syncTourismSaleToFinancialSheetServer` rather than storing a disconnected copy in agency config JSON.

```mermaid
flowchart LR
    V[Venda / Viagem] -->|syncTourismSaleToFinancialSheetServer| SSOT[(travel_sale_financial_sheets)]
    SSOT --> OP[OperatorBillingPanel - Borderô/Baixa]
    SSOT --> REC[CommissionAwardReceiptModal - Off-Payroll SHA-256]
    SSOT --> MET[workspace.relatorios.metas - EWMA]
    LEG[travel-commission.functions.ts] -.->|Motor Duplicado P1| LDB[(travel_commission_allocations)]
    INL[InlineSalesSpreadsheet] -.->|Salva em JSON paralelo P1| CFG[(agency_config)]
```
