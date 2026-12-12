-- ============================================================================
-- Waesy Platform — Migration 20270719000000
-- REG-01: Atualiza RPC execute_hard_refresh para limpeza completa e isolada
-- por store_id (Leads, CRM, Vendas, Turismo, Financeiro, Atendimento, Tarefas),
-- com preservação opcional do catálogo e suporte a chamada BFF autenticada.
-- ============================================================================

DROP FUNCTION IF EXISTS public.execute_hard_refresh(TEXT);

CREATE OR REPLACE FUNCTION public.execute_hard_refresh(
  p_confirm_text TEXT,
  p_store_id UUID DEFAULT NULL,
  p_actor_id UUID DEFAULT NULL,
  p_include_catalog BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor_id UUID;
  v_store_id UUID;
  v_role TEXT;
  v_total_orders INT := 0;
  v_total_leads INT := 0;
  v_total_customers INT := 0;
  v_total_trips INT := 0;
  v_total_proposals INT := 0;
  v_total_products INT := 0;
  v_deleted_tables TEXT[] := ARRAY[]::TEXT[];
  v_tbl TEXT;
  v_operational_tables TEXT[] := ARRAY[
    -- Leads & CRM
    'lead_conversion_telemetry',
    'lead_insights',
    'lead_activities',
    'leads_crm',
    'customers_crm',
    -- Atendimento & Chat
    'chat_messages',
    'chat_threads',
    'support_tickets',
    'tasks',
    -- Turismo, Embarques, Propostas & Contratos
    'flight_change_cases',
    'boarding_tickets',
    'boarding_card_activities',
    'boarding_cards',
    'trip_confirmation_items',
    'trip_passengers',
    'trip_commissions',
    'tourism_trips',
    'travel_departures_kanban',
    'travel_proposals',
    'group_tours',
    'signature_envelopes',
    'contract_versions',
    'contracts',
    -- Financeiro, Caixa & Fiscal
    'cash_register_entries',
    'cash_registers',
    'financial_transactions',
    'receivables',
    'payables',
    'store_nfe_invoices',
    'payment_transactions',
    -- Vendas, Pedidos, Orçamentos & Logística
    'rma_requests',
    'shipments',
    'quotes',
    'carts',
    'orders'
  ];
  v_catalog_tables TEXT[] := ARRAY[
    'stock_movements',
    'product_variants',
    'products',
    'product_types',
    'categories',
    'coupons'
  ];
BEGIN
  v_actor_id := COALESCE(auth.uid(), p_actor_id);

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para executar o Hard Refresh.';
  END IF;

  -- 1. Resolve store_id & verify strict owner authorization
  IF p_store_id IS NOT NULL THEN
    SELECT wm.store_id, wm.role INTO v_store_id, v_role
    FROM public.workspace_members wm
    WHERE wm.profile_id = v_actor_id
      AND wm.store_id = p_store_id
      AND wm.role = 'owner'
    LIMIT 1;

    IF v_store_id IS NULL THEN
      SELECT s.id, 'owner' INTO v_store_id, v_role
      FROM public.stores s
      WHERE s.id = p_store_id AND s.owner_id = v_actor_id
      LIMIT 1;
    END IF;
  ELSE
    SELECT wm.store_id, wm.role INTO v_store_id, v_role
    FROM public.workspace_members wm
    WHERE wm.profile_id = v_actor_id AND wm.role = 'owner'
    LIMIT 1;
  END IF;

  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'Acesso negado. Apenas proprietários (owner) da empresa podem zerar a conta.';
  END IF;

  -- 2. Validate confirmation phrase
  IF p_confirm_text <> 'CONFIRMAR EXCLUSAO TOTAL' THEN
    RAISE EXCEPTION 'Frase de segurança incorreta. Digite exatamente: CONFIRMAR EXCLUSAO TOTAL';
  END IF;

  -- 3. Snapshot metrics before wipe
  IF to_regclass('public.orders') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_total_orders FROM public.orders WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.leads_crm') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_total_leads FROM public.leads_crm WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.customers_crm') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_total_customers FROM public.customers_crm WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.tourism_trips') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_total_trips FROM public.tourism_trips WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.travel_proposals') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_total_proposals FROM public.travel_proposals WHERE store_id = v_store_id;
  END IF;
  IF p_include_catalog AND to_regclass('public.products') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_total_products FROM public.products WHERE store_id = v_store_id;
  END IF;

  -- 4. Execute isolated tenant wipe across all operational tables
  FOREACH v_tbl IN ARRAY v_operational_tables LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = 'store_id'
      ) THEN
        EXECUTE format('DELETE FROM public.%I WHERE store_id = $1', v_tbl) USING v_store_id;
        v_deleted_tables := array_append(v_deleted_tables, v_tbl);
      END IF;
    END IF;
  END LOOP;

  -- Remove customer-only memberships (preserve staff/owners)
  IF to_regclass('public.workspace_members') IS NOT NULL THEN
    DELETE FROM public.workspace_members WHERE store_id = v_store_id AND role = 'customer';
    v_deleted_tables := array_append(v_deleted_tables, 'workspace_members(customer)');
  END IF;

  -- Optional catalog wipe
  IF p_include_catalog THEN
    FOREACH v_tbl IN ARRAY v_catalog_tables LOOP
      IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = 'store_id'
        ) THEN
          EXECUTE format('DELETE FROM public.%I WHERE store_id = $1', v_tbl) USING v_store_id;
          v_deleted_tables := array_append(v_deleted_tables, v_tbl);
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- 5. Audit log
  IF to_regclass('public.system_wipe_logs') IS NOT NULL THEN
    INSERT INTO public.system_wipe_logs (actor_id, store_id, details)
    VALUES (
      v_actor_id,
      v_store_id,
      jsonb_build_object(
        'include_catalog', p_include_catalog,
        'orders_deleted', v_total_orders,
        'leads_deleted', v_total_leads,
        'customers_deleted', v_total_customers,
        'trips_deleted', v_total_trips,
        'proposals_deleted', v_total_proposals,
        'products_deleted', v_total_products,
        'tables_wiped', v_deleted_tables
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'status', 'success',
    'message', 'Hard Refresh concluído com sucesso.',
    'stats', jsonb_build_object(
      'orders', v_total_orders,
      'leads', v_total_leads,
      'customers', v_total_customers,
      'trips', v_total_trips,
      'proposals', v_total_proposals,
      'products', v_total_products
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.execute_hard_refresh(TEXT, UUID, UUID, BOOLEAN) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.execute_hard_refresh(TEXT, UUID, UUID, BOOLEAN) FROM anon;
GRANT EXECUTE ON FUNCTION public.execute_hard_refresh(TEXT, UUID, UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.execute_hard_refresh(TEXT, UUID, UUID, BOOLEAN) TO service_role;
