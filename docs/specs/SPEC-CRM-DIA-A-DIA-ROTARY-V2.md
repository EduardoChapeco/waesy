# SPEC-CRM-DIA-A-DIA-ROTARY-V2.md

## 1. Contexto e Diagnóstico da Auditoria
Auditoria completa do módulo **Dia a Dia** (`/workspace/crm` -> aba `rotary` -> `RotaryQueueView` + `b2b-portfolio-routes.functions.ts`) identificou lacunas funcionais e desvios do Design System:
- Ausência de CRUD na UI para adicionar, editar ou remover clientes da carteira rotativa (`seller_portfolio_assignments`).
- Desconexão de schema: `seller_portfolio_assignments.customer_id` referenciava apenas `profiles(id)`, impedindo o vínculo direto de clientes cadastrados em `customers_crm`.
- Ações operacionais ausentes na UI: `syncCustomerOrderCycleFn` e `auditCommercialAttentionEvidenceFn` existiam no backend sem exposição na interface; ausência de registro de contato/visita rápida.
- Violações de Design Lint e `DESIGN.md`: ausência de `<Skeleton />` (DL-11), ausência de retry no erro (DL-13), `text-2xs` fora da escala tipográfica (DL-10), cores hardcoded `emerald-*` (DL-01/tokens), `truncate` em nomes de clientes (Anti-Truncate), `lg:grid-cols-3` em cards densos (DL-32) e cabeçalho com badges/textos redundantes (DL-20).

## 2. Requisitos em Sintaxe EARS
- **[EARS-1] (Ubíquo — Vínculo Híbrido CRM/Profiles):** O sistema deverá permitir vincular clientes tanto de `customers_crm` (`crm_customer_id`) quanto de `profiles` (`customer_id`) na tabela `seller_portfolio_assignments`, com isolamento estrito por `store_id`.
- **[EARS-2] (Event-Driven — Gestão da Carteira):** Quando o usuário acionar "Adicionar Cliente" ou "Editar" no módulo Dia a Dia, o sistema deverá persistir `visit_weekdays`, `avg_repurchase_days`, `visit_frequency_days` e `notes` via `upsertPortfolioAssignmentFn` e atualizar a fila via React Query.
- **[EARS-3] (Event-Driven — Registro de Contato e Sincronização de Ciclo):** Quando o usuário registrar um contato rápido ou confirmar um pedido na fila, o sistema deverá atualizar `last_visit_at` (via `recordQuickPortfolioContactFn`) ou `last_order_at` e `next_attention_date` (via `syncCustomerOrderCycleFn`).
- **[EARS-4] (Event-Driven — Auditoria de Evidência):** Quando o usuário solicitar auditoria de atenção comercial de um cliente, o sistema deverá consultar `auditCommercialAttentionEvidenceFn` (GPS, WhatsApp e pedidos do dia) e exibir o diagnóstico real.
- **[EARS-5] (Event-Driven — Remoção Reversível):** Quando o usuário remover um cliente da carteira rotativa, o sistema deverá desativar o vínculo (`active = false`) imediatamente sem modal de confirmação e exibir toast com ação "Desfazer" (`active = true`).
- **[EARS-6] (State-Driven — Filtros, Busca e Estados):** Enquanto a fila carrega, o sistema deverá renderizar skeletons espelhados (DL-11); em erro, `ErrorState` com reintento (DL-13); em vazio, `EmptyState` com ação primária (DL-12). Os 4 indicadores de SLA devem atuar como filtros interativos combináveis com busca textual e seletor de dia (Seg-Sex + Todos + Urgentes).
- **[EARS-7] (Design & Acessibilidade):** Todos os alvos interativos móveis e ações primárias devem ter altura mínima de 44px (`h-11 min-h-11`), foco visível (`focus-visible:ring-2`), zero `truncate` em títulos, zero cores literais/hardcoded e grid desktop máximo de 2 colunas para cards densos (`grid-cols-1 lg:grid-cols-2`) ou visão em lista compacta.

## 3. Escopo de Arquivos
- `supabase/migrations/20270817030000_crm_rotary_customers_link.sql` (novo)
- `src/services/b2b-portfolio-routes.functions.ts` (edição cirúrgica)
- `src/components/workspace/crm/rotary-queue-view.tsx` (edição cirúrgica)
- `src/services/__tests__/b2b-rotary-day-by-day.test.ts` (novo)
- `docs/design/DECISIONS.md` (registro de decisão)
