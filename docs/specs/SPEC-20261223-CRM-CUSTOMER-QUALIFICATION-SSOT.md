# SPEC-20261223-CRM-CUSTOMER-QUALIFICATION-SSOT

## 1. Problema Identificado (Auditoria End-to-End)
O painel principal (`/workspace`) exibia métricas contaminadas em **Viajantes (30d)** / **Novos Clientes (30d)** (ex: `+7` em loja com `0` vendas, `0` cotações, `0` propostas e `0` grupos).

### Causa Raiz (5 Pontos de Contaminação)
1. **Identidade vs. Cliente**: A tabela `public.customers_crm` atua simultaneamente como grafo de identidade de atendimento (`resolve_canonical_chat_thread` para WhatsApp/Instagram), espelho de leads (`sync_lead_to_customer_crm`, `omnichannel-lead-ingestion.ts`, `crm.functions.ts`) e carteira real de clientes.
2. **Contagem sem filtro no Dashboard (`src/services/dashboard.functions.ts`)**: `newCustomers30d` executava `count` bruto em `customers_crm` filtrando apenas `store_id` e `created_at >= last30Days` — sem `.is("deleted_at", null)`, sem exclusão de `status = 'merged' | 'archived'`, e sem qualificação de cliente real.
3. **Contagem sem qualificação em `src/services/workspace-dashboard.functions.ts`**: Contava todo `customers_crm` com `deleted_at IS NULL`, incluindo contatos automáticos de WhatsApp e leads não convertidos.
4. **Select incompleto e mistura na Carteira (`src/services/crm.functions.ts`)**: `listCustomers` listava todos os registros não deletados de `customers_crm` como clientes e omitia no `.select(...)` colunas usadas no mapeamento (`rfv_stage`, `rfv_score`, `referral_credit_balance_cents`, `credit_limit_cents`, `assigned_to`, `custom_fields`, `lifetime_lead_count`).
5. **Ausência de promoção explícita em `createCustomer`**: Ao cadastrar manualmente um cliente cujo telefone/e-mail já existia como contato de WhatsApp ou lead, retornava o registro antigo sem promovê-lo a cliente confirmado.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Taxonomia Canônica)**: O sistema DEVE classificar todo registro de `customers_crm` em um de quatro papéis de relacionamento (`relationship_type`): `customer` (cliente/viajante confirmado), `lead` (prospecto do funil), `contact` (contato automático de chat/WhatsApp/Instagram) e `non_client` (não-cliente/ignorado/fornecedor/spam).
- **REQ-02 (Contagem Honesta no Dashboard)**: QUANDO o Dashboard (`/workspace`), Relatórios (`/workspace/relatorios`) ou Visão Geral do CRM (`/workspace/crm`) calcular `newCustomers30d` e `totalCustomersCount`, o BFF DEVE contabilizar exclusivamente registros com `deleted_at IS NULL`, `status NOT IN ('merged', 'archived')` e qualificação `relationship_type = 'customer'`.
- **REQ-03 (Produtores Não-Clientes)**: QUANDO o WhatsApp/Chat (`resolve_canonical_chat_thread`, `chat.functions.ts`) criar um registro automático em `customers_crm`, o sistema DEVE classificá-lo como `relationship_type = 'contact'` e `rfv_stage = 'unknown'`. QUANDO a ingestão de leads (`sync_lead_to_customer_crm`, `omnichannel-lead-ingestion.ts`, criação de oportunidade) criar um registro em `customers_crm`, DEVE classificá-lo como `relationship_type = 'lead'` sem rebaixar registros que já sejam `customer`.
- **REQ-04 (Promoção Automática e Manual)**: QUANDO um cliente for cadastrado manualmente (`createCustomer`), importado na carteira, vinculado como contratante de voucher/viagem/pedido pago ou promovido via ação `promoteContactToCustomer`, o sistema DEVE marcá-lo como `relationship_type = 'customer'`.
- **REQ-05 (Filtro Segmentado na Carteira)**: Na Carteira de Clientes (`/workspace/clientes`) e aba Clientes do CRM (`/workspace/crm`), a visão padrão DEVE exibir `customer` (Clientes/Viajantes confirmados), oferecendo filtro explícito para inspecionar `lead`, `contact`, `non_client` ou `all`, além de ações de 1 clique para promover contato/lead a cliente ou marcar como não-cliente.
- **REQ-06 (Resiliência Pré-Migração)**: ENQUANTO a coluna `relationship_type` não estiver disponível no schema cache do banco remoto, o BFF DEVE aplicar fallback determinístico via `classifyCustomerRecord` sem erro 500 e sem voltar a contar contatos de chat/leads como clientes.

## 3. Escopo de Arquivos
- `src/lib/crm/customer-qualification.ts` (novo — SSOT puro de classificação e filtros)
- `supabase/migrations/20271001000000_customers_crm_relationship_qualification_ssot.sql` (novo — coluna, backfill seguro, índice, atualização de RPCs SQL)
- `src/services/dashboard.functions.ts`
- `src/services/workspace-dashboard.functions.ts`
- `src/services/crm.functions.ts`
- `src/services/chat.functions.ts`
- `src/services/omnichannel-lead-ingestion.ts`
- `src/services/voucher-parties-crm-enrichment.server.ts`
- `src/routes/workspace.index.tsx`
- `src/routes/workspace.clientes.index.tsx`
- `src/routes/workspace.crm.tsx`
- `src/services/__tests__/crm-customer-qualification.test.ts` (novo — suíte de regressão unitária + BFF)

## 4. Critérios de Aceite
- Loja com 7 contatos de WhatsApp e 0 vendas/cadastros manuais exibe `0` em Viajantes (30d) / Novos Clientes (30d).
- Registros `merged` ou com `deleted_at` nunca entram em contagens ou listagens ativas.
- `npm run typecheck`, `npx vitest run`, `npm run build` e `node scripts/design-lint.mjs --ratchet` com Exit Code 0.
