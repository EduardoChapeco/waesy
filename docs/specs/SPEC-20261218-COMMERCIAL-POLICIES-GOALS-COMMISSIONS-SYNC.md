# SPEC-20261218-COMMERCIAL-POLICIES-GOALS-COMMISSIONS-SYNC

- **Data**: 2026-12-18
- **Status**: Aprovada pelo usuário
- **Domínio**: Metas Comerciais, Canais de Venda, Comissões e Sincronizações de API (Multi-Tenant SSOT)

## 1. Requisitos EARS

- **REQ-01 (Resolução Canônica de Nicho)**: `ALWAYS` os serviços de metas e relatórios por canal SHALL consultar `stores` usando apenas colunas existentes (`id, name, primary_niche_id, vertical_sku, enabled_niches, settings`), eliminando seleção da coluna inexistente `stores.segment` que causava fallback silencioso para `retail`.
- **REQ-02 (Política Comercial Global — Master Switches)**: `WHEN` o gestor alterar qualquer switch em `store_commercial_policies` (`commissions_enabled`, `agency_commission_enabled`, `seller_commission_enabled`, `over_commission_enabled`, `tiered_goals_enabled`, `goals_enabled`, `goals_channels_enabled`, `goals_team_enabled`, `sync_policies`, `conflict_resolution_mode`), o sistema SHALL persistir a política no banco com RLS gerencial e aplicá-la imediatamente em cálculos e interfaces.
- **REQ-03 (Catálogo Vivo de Canais de Meta por Tenant)**: `WHEN` o gestor incluir, renomear, ativar, desativar, arquivar/retirar ou restaurar um canal em `store_commercial_channels`, o sistema SHALL persistir o catálogo do tenant sem reinjetar canais hardcoded de varejo ou turismo. O nicho serve exclusivamente como seed inicial quando a loja ainda não possui canais cadastrados.
- **REQ-04 (Controle de Sincronização API vs Manual)**: `WHILE` a sincronização de uma integração (`meta_ads`, `google_ads`, `crm_leads`, `operator_sync_sheets`, `operator_sync_commissions`, `marketplace_orders`) estiver desativada ou o canal estiver em modo `manual`, o sistema SHALL ignorar dados automáticos daquela fonte para metas e comissões, respeitando exclusivamente valores editados manualmente.
- **REQ-05 (Proteção de Edição Manual — Field-Level Lock)**: `IF` o gestor editar manualmente campos financeiros ou de meta em registros sincronizados (`manual_locked_fields`), `THEN` sincronizações futuras (`travel-operator-sync`, `revenue-goals`) SHALL preservar os valores manuais e armazenar o snapshot da API apenas para referência.
- **REQ-06 (Comissões Ativáveis/Desativáveis em Cascata)**: `WHERE` comissões estiverem desativadas na empresa, no consultor, na operadora/fornecedor ou na venda específica, o motor `commission-engine.ts` e os BFFs SHALL computar valor `0` (sem aplicar fallbacks ocultos de `5%`, `10%`, `30%` ou `60%`) e não gerar pendências falsas.
- **REQ-07 (Métricas e Benchmarks Configuráveis por Canal)**: `WHEN` o gestor ativar ou desativar métricas individuais em um canal (`track_revenue`, `track_orders`, `track_leads`, `track_conversion`, `track_ad_spend`, `include_in_global_goal`), o formulário de metas e a tabela operacional SHALL refletir apenas as métricas habilitadas daquele canal.

## 2. Escopo de Arquivos Autorizados

- `supabase/migrations/20270823000000_commercial_policies_channels_and_commission_toggles.sql`
- `src/lib/commercial/commercial-policies.ts`
- `src/lib/travel/commission-engine.ts`
- `src/services/commercial-policies.functions.ts`
- `src/services/revenue-goals.functions.ts`
- `src/services/channel-reports.functions.ts`
- `src/services/builder.functions.ts`
- `src/services/travel-commissions-unified.functions.ts`
- `src/services/travel-financials.functions.ts`
- `src/services/travel-operator-sync.server.ts`
- `src/services/commission.functions.ts`
- `src/services/travel-suppliers.functions.ts`
- `src/components/commercial/commercial-governance-drawer.tsx`
- `src/routes/workspace.relatorios.metas.tsx`
- `src/routes/workspace.turismo.comissoes.tsx`
- `src/routes/workspace.turismo.minhas-vendas.tsx`
- `src/routes/workspace.financeiro.comissoes.tsx`
- `src/routes/workspace.configuracoes.equipe.tsx`
- `src/services/__tests__/commercial-policies-goals-commissions.test.ts`
- `docs/design/DECISIONS.md`

## 3. Critérios de Aceite & Evidências

- Testes unitários provando: (a) resolução correta de turismo sem `stores.segment`; (b) CRUD + toggle + remoção reversível de canais de meta; (c) cascata de switches ON/OFF de comissões sem fallbacks ocultos; (d) preservação de `manual_locked_fields` e bloqueio de sync quando `is_sync_enabled = false`.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` com Exit Code 0 e zero novas violações P0/P1.
