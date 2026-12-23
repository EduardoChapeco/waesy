# SPEC-20261223 — Ciclo de Vida de Trial, Expirações, Bloqueios e Faturamento End-to-End

## 1. Contexto e Problema Raiz
Em 23/12/2026 foi evidenciado em produção (`turis.waesy.com.br/workspace` e `/workspace/configuracoes/planos`) que empresas com `subscription_status = "trialing"` e `trial_ends_at = "2026-12-05"` (vencido há 18 dias) permaneciam com:
- `SISTEMA ATIVO` e banner amarelo `"Período de avaliação ativo"`.
- Zero bloqueio de rotas no `workspace.tsx`, zero bloqueio em `auth-guards.server.ts`, zero verificação temporal em `module-plan-governance.ts`, `multi-brand-engine.ts` e `check_store_vertical_quota`.
- Ausência de rotina automática de expiração de trial, marcação de faturas vencidas, geração de fatura de conversão/renovação e bloqueio por inadimplência.
- Dessincronia na quitação: `updateInvoiceStatus` e `plan-activation.server.ts` não reativavam `stores.is_active = true`, `subscription_status = "active"` nem limpavam `trial_ends_at` e `blocked_due_to_debt`.
- Ausência de interface no Admin Master para configurar política global de trial/carência/bloqueio e gerenciar trials individuais por loja.
- Preços hardcoded divergentes nos cards de sistemas verticais em `admin-master.modulos.tsx`.
- Checkout de retorno ao plano `free` bloqueado indevidamente em `requestStorePlanCheckout`.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Avaliação Temporal em Tempo Real):** WHEN qualquer camada (UI, loader, guard BFF, RPC Postgres) avaliar o acesso de uma loja não isenta com `subscription_status = "trialing"` e `trial_ends_at` anterior ao timestamp atual (`now`), the system SHALL classificar a loja como `trial_grace` (se dentro de `trialGraceDays`) ou `trial_expired` (bloqueada), independentemente da execução prévia de cron.
- **REQ-02 (Bloqueio por Inadimplência ou Cancelamento):** WHEN uma loja não isenta possuir `settings.blocked_due_to_debt = true`, `subscription_status IN ("cancelled", "canceled")`, ou `subscription_status = "past_due"` fora do período de carência (`invoiceOverdueGraceDays`), the system SHALL bloquear rotas operacionais do Workspace e chamadas BFF protegidas.
- **REQ-03 (Isenção Segura Zero-Trust):** WHERE a loja possuir `is_platform_root = true`, `subscription_status = "exempt"`, `plan_tier = "master_full"`, `settings.master_license = true` ou `settings.all_modules_enabled = true`, the system SHALL manter acesso irrestrito. Slug/nome de loja nunca concede isenção.
- **REQ-04 (Whitelist Anti-Lockout):** WHILE uma loja estiver bloqueada por assinatura/trial/dívida, the system SHALL permitir acesso às rotas `/workspace/configuracoes/planos`, `/workspace/configuracoes/planos/escolher`, `/workspace/configuracoes/planos/modulos`, `/workspace/financeiro/faturas`, `/workspace/configuracoes/sessoes`, `/workspace/suporte` e `/auth/portal-selector` para regularização.
- **REQ-05 (Bypass Diagnóstico Admin Master):** WHEN um usuário autenticado como Admin Master acessar um tenant com trial expirado ou bloqueado, the system SHALL permitir navegação e exibir faixa diagnóstica alertando o estado real do tenant para clientes.
- **REQ-06 (Motor de Ciclo de Vida / Cron):** WHEN `/api/cron/billing-lifecycle` for acionado com token válido (ou manualmente pelo Admin Master), the system SHALL (a) marcar faturas `platform_invoices` pendentes vencidas como `overdue`, (b) transicionar trials vencidos (emitindo fatura de conversão idempotente quando habilitado e bloqueando após carência), (c) aplicar bloqueio automático por inadimplência após `invoiceOverdueGraceDays`, (d) gerar faturas de renovação mensais/anuais idempotentes quando habilitado, (e) registrar eventos em `forensic_audit_events` e notificações em `notifications`.
- **REQ-07 (Baixa, Webhook e Reativação Bilateral):** WHEN uma fatura `platform_invoices` for marcada como `paid` (por Admin Master, gateway síncrono ou webhook), the system SHALL ativar o plano/vertical/add-on vinculado (quando houver), atualizar `subscription_status = "active"`, limpar `trial_ends_at`, reativar `is_active = true` (se desativada por dívida), limpar `blocked_due_to_debt`, `debt_block_reason`, `debt_block_type`, `trial_expired_at` e `grace_ends_at` caso não restem faturas vencidas, e invalidar o cache de identidade.
- **REQ-08 (Política Global SSOT no Admin Master):** The system SHALL persistir em `stores (is_platform_root = true).settings.billing_policy` (mantendo retrocompatibilidade com `onboarding_trial_days`) a política global de trial, carência e bloqueios automáticos, consumida de forma unificada por `onboarding.functions.ts`, `enterprise-onboarding.functions.ts`, `company-mvp.functions.ts` e pelo motor de ciclo de vida.
- **REQ-09 (Gestão Individual de Trial/Bloqueio no Admin Master):** The system SHALL disponibilizar no Admin Master (`Lojas`, `Módulos > Planos & Verticais` e `Faturas`) ações para conceder/estender/encerrar trial, ativar plano, bloquear/desbloquear por dívida, emitir fatura, alternar status e executar varredura do ciclo de cobrança.
- **REQ-10 (SSOT de Preços e Downgrade Free):** The system SHALL renderizar os cards de sistemas verticais no Admin Master a partir de `VERTICAL_PLAN_CATALOG` / `STORE_PLANS` (zero preços hardcoded divergentes) e permitir retorno self-service ao plano `free` via `requestStorePlanCheckout`.
- **REQ-11 (Transparência e UX de Faturas no Workspace):** The system SHALL exibir no Workspace (`Meu Plano`, `Visão Geral` e `Faturas`) o status real (`Trial Ativo`, `Expira em Xd`, `Em Carência`, `Trial Expirado`, `Fatura Vencida`, `Bloqueada`, `Ativo`, `Licença Master`), modal de pagamento Pix completo (`pixQrCodeBase64`, `pixCopyPaste`, `pixKey`, `beneficiaryName`, `gatewayMessage`) e `ErrorState` real em caso de falha de loader.

## 3. Escopo de Arquivos
- **Novos:**
  - `src/lib/billing/subscription-lifecycle.ts` (SSOT pura de avaliação de acesso, política, carência, whitelist e banners)
  - `src/lib/billing/subscription-lifecycle.test.ts`
  - `src/services/billing-lifecycle.server.ts` (motor server-side de varredura, expiração, bloqueio e geração de faturas)
  - `src/services/billing-lifecycle.functions.ts` (Server Functions Admin Master para política global, gestão de trial e trigger manual de varredura)
  - `src/services/__tests__/billing-lifecycle-e2e.test.ts`
  - `src/routes/api.cron.billing-lifecycle.ts`
  - `src/components/workspace/billing/SubscriptionLockScreen.tsx`
  - `src/components/admin/billing/AdminBillingPolicyPanel.tsx`
  - `supabase/migrations/20271223000000_billing_lifecycle_trial_expiration_and_blocks.sql`
- **Modificados (Cirúrgicos):**
  - `src/lib/architecture/module-plan-governance.ts`
  - `src/lib/multi-brand-engine.ts`
  - `src/lib/identity-core.ts`
  - `src/lib/identity.server.ts`
  - `src/lib/auth-guards.server.ts`
  - `src/services/plan-activation.server.ts`
  - `src/services/master.functions.ts`
  - `src/services/invoices.functions.ts`
  - `src/services/store-modules.functions.ts`
  - `src/services/multi-domain-payment-settlement.service.ts`
  - `src/services/onboarding.functions.ts`
  - `src/services/enterprise-onboarding.functions.ts`
  - `src/routes/workspace.tsx`
  - `src/routes/workspace.index.tsx`
  - `src/routes/workspace.configuracoes.planos.tsx`
  - `src/routes/workspace.configuracoes.planos.escolher.tsx`
  - `src/routes/workspace.financeiro.faturas.tsx`
  - `src/components/workspace/billing/billing-utils.ts`
  - `src/components/workspace/billing/SubscriptionPaymentModal.tsx`
  - `src/routes/admin-master.lojas.tsx`
  - `src/routes/admin-master.modulos.tsx`
  - `src/routes/admin-master.faturas.tsx`

## 4. Critérios de Aceite & Evidências
- `npm run typecheck` com Exit Code 0.
- `vitest run` passando nos testes novos e existentes de planos, billing, isolamento e onboarding.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` sem novas violações P0/P1.
- Registro em `docs/design/DECISIONS.md`.
