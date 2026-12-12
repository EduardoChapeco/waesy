# SPEC-ONBOARDING-PLANOS-PAGAMENTO-E2E

## 1. Contexto e Problema
No fluxo atual entre o Onboarding (`/onboarding/empresa`), a tela de Planos (`/workspace/configuracoes/planos`), Faturas (`/workspace/financeiro/faturas`) e a liquidação de faturas (`platform_invoices`):
1. Lojas no plano `free` com `vertical_sku = null` recebem fallback silencioso para `defaultVerticalSku` em `resolveStoreWorkspaceCapabilities`, fazendo a UI exibir o sistema vertical pago (ex.: `Waesy Salões & Estética`, R$ 119/mês) como `Plano Atual` / `Sistema contratado` e marcando módulos inativos como `Incluso no Plano`.
2. A tela `/workspace/configuracoes/planos` oculta completamente os planos da plataforma (`Gratuito`, `Starter`, `Professional`, `Enterprise` de `STORE_PLANS`) sempre que existem planos verticais no catálogo, causando divergência total com o que foi escolhido no Onboarding.
3. Não existe fluxo de autoatendimento para pagar faturas pendentes de upgrade ou contratar planos/add-ons em `/workspace/configuracoes/planos` (apenas texto estático `"Upgrade gerenciado pelo Admin Master"`), e `pending_plan_upgrade` salvo no Onboarding nunca é lido.
4. A liquidação de `platform_invoices` (via webhook ou Admin Master) não propaga a ativação do plano/módulos para a tabela `stores`.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Estado Verdadeiro de Plano):** Quando uma loja possui `plan_tier = "free"` e `vertical_sku = null`, o sistema DEVE retornar `verticalPlan = null` e `store.verticalSku = null` em `getStorePlanOverview`, exibindo exclusivamente `Gratuito` como plano ativo e nunca marcando planos verticais pagos ou módulos não contratados como ativos/inclusos.
- **REQ-02 (Visibilidade Unificada de Planos):** Na rota `/workspace/configuracoes/planos`, o sistema DEVE exibir os planos da plataforma (`Gratuito`, `Starter`, `Professional`, `Enterprise` — idênticos ao Onboarding) e os sistemas verticais/add-ons aplicáveis à vertical da loja.
- **REQ-03 (Pendência de Pagamento do Onboarding):** Quando uma loja possui `settings.pending_plan_upgrade` ou fatura `pending`/`overdue` em `platform_invoices` (ou parâmetros `?invoice=`/`?target=`/`?upgrade=`), a tela `/workspace/configuracoes/planos` DEVE exibir um banner de ativação pendente com CTA tátil (`h-11 min-h-11`) `"Pagar Agora"` e permitir concluir o pagamento via Pix, Cartão/Boleto ou envio de comprovante.
- **REQ-04 (Checkout Self-Service de Planos e Add-ons):** O lojista (`owner`/`admin`) DEVE poder iniciar checkout de upgrade de tier, plano vertical ou add-on diretamente em `/workspace/configuracoes/planos`, reutilizando fatura pendente equivalente (idempotência) ou criando nova fatura em `platform_invoices` com valor calculado exclusivamente no servidor.
- **REQ-05 (Propagação Automática Pós-Pagamento):** Quando uma `platform_invoices` vinculada a upgrade de plano, vertical ou add-on for liquidada (`status = "paid"` via webhook `/api/webhooks/payments` ou `updateInvoiceStatus` no Admin Master), o sistema DEVE ativar atomicamente `plan_tier`, `subscription_tier`, `subscription_status = "active"`, `vertical_sku`, `enabled_modules`, `settings.active_modules` e limpar `settings.pending_plan_upgrade` na tabela `stores`.

## 3. Escopo de Arquivos
- `src/lib/architecture/module-plan-governance.ts`
- `src/services/plan-activation.server.ts` (novo)
- `src/services/store-modules.functions.ts`
- `src/services/invoices.functions.ts`
- `src/services/company-mvp.functions.ts`
- `src/services/payment-gateway.server.ts`
- `src/services/multi-domain-payment-settlement.service.ts`
- `src/services/master.functions.ts`
- `src/routes/workspace.configuracoes.planos.tsx`
- `src/routes/workspace.financeiro.faturas.tsx`
- `src/components/onboarding/fast-company-onboarding.tsx`
- `src/services/__tests__/onboarding-plan-payment-e2e.test.ts` (novo)

## 4. Critérios de Aceite & Evidência
- Testes unitários/integração cobrindo: loja Free sem falso plano vertical, idempotência de fatura de upgrade, ativação automática pós-pagamento via webhook e Admin Master.
- `npm run typecheck` (Exit Code 0), `node scripts/design-lint.mjs --ratchet` (aprovado), `npm run build` (Exit Code 0).
