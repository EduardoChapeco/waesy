# SPEC — Super Módulo de Parceiros, Afiliados e Comissões E2E

## 1. Diagnóstico do Estado Atual (Inventário E2E)

| Domínio | Rota Atual | Serviços BFF | Tabelas Principais | Problema Encontrado |
| --- | --- | --- | --- | --- |
| Repasses de Afiliados (Loja) | `src/routes/workspace.financeiro.afiliados.tsx` | `affiliates.functions.ts`, `affiliate-ledger.functions.ts` | `affiliate_partners`, `affiliate_commission_ledger`, `affiliate_store_partnerships` | Mistura configuração (`CommercialPoliciesPanel`) com painel operacional; tabela não inclui afiliados externos presentes no ledger (`getCommissionSummary` inclui, `getAffiliatePerformance` não); sem visão de escrow/maturação |
| Comissões Internas (Equipe) | `src/routes/workspace.financeiro.comissoes.tsx` | `commission.functions.ts`, `growth.functions.ts` | `commissions`, `dynamic_commission_rules`, `workspace_members` | `payCommission` e `payAllPendingCommissionsForSeller` engolem erro de `financial_transactions.insert` (risco de baixa sem lançamento contábil) |
| Conciliação de Faturas | `src/routes/workspace.afiliados.conciliacao.tsx` | `affiliate-ledger.functions.ts` | `merchant_affiliate_invoices`, `affiliate_commission_ledger` | Incremento não-atômico de fatura antes do insert no ledger (race condition e double-count em replay `23505`) |
| Saques de Afiliados (Admin/Marketing) | `src/routes/workspace.marketing.afiliados.tsx` | `affiliates.functions.ts` | `affiliate_payout_requests`, `affiliate_partners` | Comprovante bancário PIX enviado para bucket público `classifieds` em vez de `receipts` |
| Parceiros & Contabilidade B2B | `src/routes/workspace.configuracoes.parceiros.tsx` | `b2b-partners.functions.ts`, `affiliates.functions.ts` | `store_accountant_access`, `affiliate_partners` | `getAccountantFinancialSummary` usa percentuais fictícios hardcoded (`14%`, `42%`, `12%`) e CNPJ/nome sintéticos |
| Portal do Afiliado (Público 1) | `src/routes/_store.afiliados.tsx` | `affiliates.functions.ts`, `affiliate-ledger.functions.ts` | `affiliate_partners`, `creator_profiles`, `user_token_wallets` | Links apontando afiliado público para rota interna `/workspace/afiliados/conciliacao` |
| Portal de Comissões (Público 2) | `src/routes/_store.conta.comissoes.tsx` | `affiliates.functions.ts`, `affiliate-ledger.functions.ts` | `affiliate_partners`, `affiliate_payout_requests` | `requestAffiliatePayout` calculava saldo por `total_commission_cents - paid_commission_cents`, permitindo saque de comissões ainda em `tracked_pending`/`awaiting_escrow` |
| Comissões de Turismo | `src/routes/workspace.turismo.comissoes.tsx` | `travel-financials.functions.ts`, `travel-commissions-unified.functions.ts`, `travel-commission-payouts.functions.ts` | `travel_sale_financial_sheets`, `agency_agent_commission_profiles` | Módulo vertical especializado separado (operadoras, over, blindagem tributária) |

## 2. Arquitetura Alvo — Separação Canônica

1. **Configuração / Personalização** (aba dedicada, nunca misturada ao topo do dashboard):
   - Políticas comerciais da loja (`CommercialPoliciesPanel` — switches ON/OFF e taxas padrão).
   - Aprovação e taxas customizadas de parcerias bilaterais (`affiliate_store_partnerships`).
   - Regras dinâmicas e percentuais por colaborador (`dynamic_commission_rules`, `workspace_members`).
2. **Operação / Dashboard Financeiro** (foco em leitura e ação financeira real):
   - Saldos separados por estágio de escrow: Rastreando (`tracked_pending`), Em Garantia (`awaiting_escrow`), Disponível (`available`), Pago (`paid_out`), Cancelado/Clawback (`cancelled_refunded`).
   - Reconciliação de faturas mensais (`merchant_affiliate_invoices`) recomputadas diretamente do ledger.
   - Liquidação e aprovação de saques com trava otimista, validação server-side de saldo maturado e registro obrigatório em `financial_transactions` + `immutable_ledger`.
3. **Portal Público do Parceiro/Afiliado**:
   - Acesso estrito às próprias comissões, extratos de garantia e solicitações de saque (sem links para rotas internas `/workspace/*`).
4. **Organização por Nicho** (Super Módulo Parceiros):
   - Comum a todos: Afiliados, Parceiros Bilaterais, Contabilidade B2B, Comissões da Equipe.
   - Turismo: Operadoras, Over, Fechamento Mensal e Premiação (`/workspace/turismo/comissoes`).
   - Serviços/Beleza: Splits de Salão Parceiro (`service_collaborator_splits`, `workspace_partner_agreements`).
   - Eventos/Classificados: Comissões por lote/ingresso (`event_ticket_affiliates`, `deals`).

## 3. Requisitos EARS desta Entrega

- **WHEN** um pedido com `referralHandle` é registrado no checkout, **THE SYSTEM SHALL** inserir o lançamento em `affiliate_commission_ledger` antes de atualizar `merchant_affiliate_invoices` e recomputar os totais da fatura diretamente do ledger.
- **WHEN** um pedido vinculado a comissão é entregue ou cancelado, **THE SYSTEM SHALL** transicionar o status com trava otimista e recomputar a fatura mensal diretamente do ledger.
- **WHEN** um parceiro solicita saque via `requestAffiliatePayout`, **THE SYSTEM SHALL** validar o valor exclusivamente contra o saldo maturado (`available`) menos saques em aberto (`pending`/`processing`).
- **WHEN** o gestor executa `matureEligibleAffiliateCommissions`, **THE SYSTEM SHALL** promover para `available` apenas lançamentos em `awaiting_escrow` com `matures_at <= now()`.
- **WHEN** o gestor liquida comissões via `payAffiliateCommission` ou `payCommission`, **THE SYSTEM SHALL** aplicar trava otimista antes de alterar o ledger e retornar erro explícito caso o lançamento em `financial_transactions` falhe.
- **WHEN** o contador consulta `getAccountantFinancialSummary`, **THE SYSTEM SHALL** retornar valores reais de `financial_transactions` e `commissions` (ou `null` quando a configuração fiscal estiver ausente), sem percentuais sintéticos.

## 4. Modelo "App Próprio do Afiliado" + Controle da Empresa

| Camada | Onde vive | O que controla |
| --- | --- | --- |
| Vitrine Pública (App do Afiliado) | `/u/$username?modo=comercial` | Loja/vitrine própria do afiliado vinculada à empresa, com produtos curados, banner, links rastreados (`?ref=handle`) e cupons |
| Painel de Gestão do Afiliado | `/afiliados`, `/conta/criadores`, `/conta/comissoes` | Criação de múltiplos perfis/vitrines, curadoria, extrato de garantia (escrow), links e solicitação de saque PIX (100% fora do `/workspace` interno da empresa) |
| Controle da Empresa (Admin/Gerente) | `/workspace/financeiro/afiliados` | Aba **Painel & Repasses** (escrow, maturação, bloqueio de perfil, ver vitrine, cobrança de verba de marketing), Aba **Parcerias Bilaterais** (cadastrar por `@handle`, aprovar, recusar, bloquear, taxa individual `%`, link da vitrine), Aba **Políticas & Regras** (switches ON/OFF e taxas padrão) |
| Faturas & Cobrança de Verba de Marketing | `financial_transactions` (`category = 'verba_marketing_afiliados'`) + `merchant_affiliate_invoices` | Cobrança de cota/verba de marketing e faturas mensais de afiliação separadas contabilmente dos repasses de comissão |

## 5. Evoluções Estruturais Recomendadas (Próxima Migration)
- Adicionar coluna `visibility_status` (`visible` | `hidden` | `blocked`) em `affiliate_store_partnerships` para ocultar vitrines sem revogar histórico.
- Criar tabela dedicada `affiliate_marketing_charges` com status de cobrança (`pending` | `paid` | `overdue`), vencimento e vínculo PIX/boleto para faturamento recorrente de verba de marketing.
- Unificar `/_store/afiliados` e `/_store/conta/comissoes` em uma única shell PWA instalável (manifest próprio por `/u/$username`) para experiência nativa de "app próprio" do afiliado.

