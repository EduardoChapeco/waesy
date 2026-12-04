# SPEC-MODULO-2-CHECKOUT-PAGAMENTOS-LIQUIDACAO-E2E

- **Data:** 2026-12-02
- **Módulo:** P0-M2 — Checkout, Política Global de Pagamento, PDV, Contas a Pagar, Orçamentos & Liquidação Multi-Domínio
- **Status:** Aprovada para Execução
- **Base:** `AGENTS.md` (B.1–B.36), `docs/audits/WAESY_E2E_SDD_MASTER_LEDGER_2026-12-02.md`

## Requisitos Normativos (EARS)

- **REQ-M2-01 (Contrato Total de `GlobalPaymentPolicy`):** `GlobalPaymentPolicy` em `src/lib/pricing/payment-policy.ts` DEVE garantir tipagem completa e não-opcional para os 4 canais (`online_store`, `app_pwa`, `pdv`, `proposal_crm`) e os 10 meios canônicos (`PaymentMethodCode`), retornando `rule: rule ?? null` em `evaluatePaymentPolicyCompliance`.
- **REQ-M2-02 (Erradicação de `ReferenceError` e Objeto CPF no Checkout):** Quando o cliente finalizar compra em `_store.checkout.tsx` ou `checkout.functions.ts`, o sistema DEVE extrair o CPF como string a partir do estado real de CPF na nota / documento do cliente (nunca referenciando variável inexistente `cpfOnReceipt` nem passando objeto `{ requested, document }` como string).
- **REQ-M2-03 (Idempotência Canônica em `quick-order.functions.ts`):** Quando `createQuickOrderFn` encontrar pedido existente por `idempotencyKey`, o sistema DEVE retornar o mesmo formato de resposta de sucesso (`status: "success" as const`) preservando `orderId`, `publicToken` e `orderNumber`.
- **REQ-M2-04 (Contrato Único de Liquidação Multi-Domínio):** Em `multi-domain-payment-settlement.service.ts`, retornos de idempotência ou valor insuficiente para propostas e viagens DEVEM obedecer estritamente `UniversalWebhookPaymentResult` (`domain: "proposals"` / `"tourism_trips"`, `status: "already_processed"` / `"not_handled"`, `referenceId` e `message`).
- **REQ-M2-05 (Unwrap Idempotente em Contas a Pagar, Contratos de Pedido/PDV e Orçamentos):** `workspace.financeiro.contas-pagar.tsx` DEVE desempacotar `{ obligation, alreadyPaid }` quando a obrigação já estiver liquidada; `_store.pedido.$publicToken.confirmacao.tsx` e `workspace.pdv.index.tsx` DEVEM tratar `signingUrl`/`whatsappLink` opcionais com fallback seguro; `workspace.orcamentos.novo.tsx` DEVE normalizar `val ?? 0` no `CurrencyField`.

## Escopo Autorizado (`edit_file`)

- `src/lib/pricing/payment-policy.ts`
- `src/components/finance/GlobalPaymentPolicyPanel.tsx`
- `src/services/store.functions.ts`
- `src/routes/_store.checkout.tsx`
- `src/services/checkout.functions.ts`
- `src/routes/_store.pedido.$publicToken.confirmacao.tsx`
- `src/routes/workspace.pdv.index.tsx`
- `src/services/quick-order.functions.ts`
- `src/services/multi-domain-payment-settlement.service.ts`
- `src/routes/workspace.financeiro.contas-pagar.tsx`
- `src/routes/workspace.orcamentos.novo.tsx`
