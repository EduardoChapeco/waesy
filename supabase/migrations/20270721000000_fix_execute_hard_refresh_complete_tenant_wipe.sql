-- ============================================================================
-- Waesy Platform — Migration 20270721000000
-- SPEC-20261204-HARD-REFRESH-SYSTEM-RESET-E2E
--
-- Corrige definitivamente public.execute_hard_refresh:
-- 1. Remove referencia inexistente a public.stores.owner_id (erro SQL 42703)
--    e autoriza proprietarios (owner/store_owner/proprietario/admin em
--    workspace_members) e platform_admin/master globais com validacao estrita
--    de existencia do store_id alvo.
-- 2. Normaliza frase de confirmacao (aceita CONFIRMAR EXCLUSAO TOTAL e
--    CONFIRMAR EXCLUSÃO TOTAL, trim e case-insensitive).
-- 3. Cobre 100% dos dominios operacionais reais em ordem topologica segura
--    contra violacoes de FK (23503), incluindo tabelas filhas sem store_id,
--    auto-FK (group_tour_cash_ledger.reversal_of_id) e travel_quote_sessions
--    (agency_id/company_id).
-- 4. Preserva identidade, login, stores, equipe staff, instancias WhatsApp,
--    ledgers imutaveis (compliance fiscal/auditoria) e catalogos globais.
-- 5. Retorna contagens reais (GET DIAGNOSTICS ROW_COUNT) por tabela e dominio.
-- ============================================================================

DROP FUNCTION IF EXISTS public.execute_hard_refresh(TEXT);
DROP FUNCTION IF EXISTS public.execute_hard_refresh(TEXT, UUID, UUID, BOOLEAN);
DROP FUNCTION IF EXISTS public.execute_hard_refresh(TEXT, UUID, UUID, BOOLEAN, BOOLEAN);

CREATE OR REPLACE FUNCTION public.execute_hard_refresh(
  p_confirm_text TEXT,
  p_store_id UUID DEFAULT NULL,
  p_actor_id UUID DEFAULT NULL,
  p_include_catalog BOOLEAN DEFAULT FALSE,
  p_include_whatsapp_metadata BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor_id UUID;
  v_store_id UUID;
  v_org_id UUID;
  v_org_store_count INT := 0;
  v_role TEXT;
  v_profile_role TEXT;
  v_is_platform_admin BOOLEAN := FALSE;
  v_normalized_confirm TEXT;
  v_tbl TEXT;
  v_row_count BIGINT := 0;
  v_total_rows_deleted BIGINT := 0;
  v_deleted_tables TEXT[] := ARRAY[]::TEXT[];
  v_deleted_counts JSONB := '{}'::JSONB;

  -- Domain counters (real counts before deletion)
  v_total_orders BIGINT := 0;
  v_total_leads BIGINT := 0;
  v_total_customers BIGINT := 0;
  v_total_trips BIGINT := 0;
  v_total_proposals BIGINT := 0;
  v_total_quotes BIGINT := 0;
  v_total_tasks BIGINT := 0;
  v_total_chat_threads BIGINT := 0;
  v_total_whatsapp_records BIGINT := 0;
  v_total_contracts BIGINT := 0;
  v_total_financial BIGINT := 0;
  v_total_products BIGINT := 0;

  -- Ordem topologica estrita: filhos (NO ACTION / RESTRICT) ANTES dos pais
  v_operational_tables TEXT[] := ARRAY[
    -- A. Faturas comerciais, pagamentos, trocas, WMS e RMA (filhos de orders/contracts/customers/leads)
    'commercial_invoices',
    'gift_cards',
    'exchanges',
    'payments',
    'payment_charges',
    'payment_invoices',
    'pos_multi_payments',
    'wms_picking_sessions',
    'wms_picking_batches',
    'rma_requests',

    -- B. Turismo: comissoes, pagamentos de venda, vendas, propostas, cotacoes, vouchers, embarques, viagens, grupos
    'travel_commission_allocations',
    'travel_commission_payout_receipts',
    'travel_agent_commission_splits',
    'travel_agent_commission_tiers',
    'travel_operator_commissions',
    'travel_operator_billing_batches',
    'travel_sale_payments',
    'travel_sale_financial_sheets',
    'travel_sales_spreadsheet_rows',
    'travel_sales',
    'travel_proposal_acceptances',
    'travel_proposal_versions',
    'travel_proposals',
    'travel_budget_items',
    'travel_budgets',
    'travel_booking_installments',
    'travel_bookings',
    'travel_flight_reaccommodations',
    'travel_flight_alternatives',
    'travel_flight_change_cases',
    'travel_flight_segments',
    'travel_flight_itineraries',
    'travel_document_conflict_resolutions',
    'travel_document_conflicts',
    'travel_document_reconciliation_values',
    'travel_document_reconciliation_runs',
    'travel_document_ingestions',
    'travel_voucher_apply_operations',
    'travel_vouchers',
    'tourism_vouchers',
    'travel_timeline_events',
    'travel_alerts',
    'travel_client_demands',
    'travel_opportunities',
    'travel_opportunity_matches',
    'travel_interests',
    'travel_leads_qualification',
    'travel_commercial_contacts',
    'travel_quote_capture_items',
    'travel_quote_captures',
    'travel_quote_bundles',
    'travel_quote_room_configs',
    'travel_quote_requests',
    'travel_quotes',
    'travel_price_observations',
    'travel_price_history',
    'travel_pre_boarding_presentations',
    'travel_rooming_allocations',
    'travel_trip_cancellations_and_credits',
    'travel_trip_installment_boletos',
    'travel_trip_official_documents',
    'travel_visa_ds160_evaluations',
    'travel_visas',
    'traveler_forms',
    'boarding_checklist_items',
    'boarding_documents',
    'trip_confirmation_items',
    'trip_passengers',
    'trip_commissions',
    'trip_memories',
    'group_tour_cash_ledger',
    'group_tour_boardings',
    'group_tour_passenger_tokens',
    'travel_group_tours',
    'tourism_trips',
    'travel_departures_kanban',
    'tourism_incident_tickets',
    'travel_tax_shield_ledger',
    'travel_monthly_closings',

    -- C. Contratos
    'travel_contract_certificates',
    'travel_contract_signers',
    'travel_contracts',
    'jus_contracts',
    'contracts',

    -- D. Tarefas e Jobs IA
    'workspace_task_attachments',
    'workspace_tasks',
    'ai_async_jobs',

    -- E. Atendimento, Chat e E-mail Corporativo
    'corporate_email_outbox',
    'corporate_email_messages',
    'corporate_email_threads',
    'corporate_email_automation_logs',
    'corporate_email_campaigns',
    'chat_messages',
    'chat_artifacts',
    'chat_conversation_keys',
    'chat_thread_identities',
    'chat_thread_routing_events',
    'chat_thread_tag_assignments',
    'chat_thread_transfers',
    'chat_contact_deletion_requests',
    'chat_access_audit_events',
    'chat_threads',
    'sdr_chat_sessions',
    'support_tickets',
    'store_support_tickets',
    'operator_support_tickets',

    -- F. Financeiro, Caixa e Fiscal (exclui ledgers imutaveis de compliance)
    'cash_registers',
    'financial_transactions',
    'financial_ledger',
    'financial_obligations',
    'receivables',
    'billing_invoices',
    'store_nfe_invoices',
    'order_fiscal_invoices',
    'logistics_invoices',
    'merchant_affiliate_invoices',
    'employee_financial_records',
    'store_cashback_ledger',
    'invoice_ledger',

    -- G. Pedidos, Orcamentos, PDV, KDS, Agendamentos e Logistica
    'kds_order_items',
    'kds_orders',
    'order_events',
    'shipments',
    'shipping_quotes',
    'service_orders',
    'store_orders',
    'event_subpanel_orders',
    'marketplace_external_orders',
    'production_orders',
    'store_table_reservations',
    'booking_appointments',
    'customer_service_passes',
    'quotes',
    'abandoned_carts',
    'abandoned_carts_log',
    'carts',
    'orders',

    -- H. CRM, Leads, Clientes e Atribuicao/Marketing Operacional
    'ad_attribution_touchpoints',
    'group_click_sessions',
    'store_ad_daily_metrics',
    'meta_audience_sync_logs',
    'offer_campaign_dispatches',
    'campaign_metrics',
    'store_ad_campaigns',
    'ad_campaigns',
    'pwa_telemetry',
    'review_booster_submissions',
    'reviews',
    'deal_reviews',
    'lead_conversion_telemetry',
    'lead_activities',
    'lead_meetings',
    'lead_form_submissions',
    'crm_cadence_enrollments',
    'crm_clinical_records',
    'crm_universal_import_batches',
    'crm_universal_spreadsheet_import_batches',
    'crm_leads',
    'launch_leads',
    'leads_crm',
    'customer_anamnesis_records',
    'customer_credits',
    'customer_documents',
    'customer_loyalty_cards',
    'customer_price_table_assignments',
    'customer_referral_credits',
    'customer_store_affinity',
    'customers_crm',
    'user_cart_telemetry',
    'raffle_tickets'
  ];

  -- Metadados e eventos operacionais do WhatsApp (preserva whatsapp_channel_instances)
  v_whatsapp_metadata_tables TEXT[] := ARRAY[
    'whatsapp_outbox_attempts',
    'whatsapp_outbox',
    'whatsapp_scheduled_messages',
    'whatsapp_campaign_recipients',
    'whatsapp_campaigns',
    'whatsapp_flow_runs',
    'whatsapp_delivery_events',
    'whatsapp_webhook_inbox',
    'whatsapp_provider_webhook_events',
    'whatsapp_history_sync_jobs',
    'whatsapp_group_membership_events',
    'whatsapp_group_members',
    'whatsapp_group_campaigns',
    'whatsapp_group_campaign_pools',
    'whatsapp_groups_directory',
    'whatsapp_lead_conversions',
    'whatsapp_leads',
    'whatsapp_contact_identities',
    'whatsapp_channel_audit_events'
  ];

  -- Catalogo opcional (children antes de parents)
  v_catalog_tables TEXT[] := ARRAY[
    'inventory_adjustments_log',
    'stock_movements',
    'supply_inventory_movements',
    'product_waitlist_entries',
    'product_location_inventories',
    'product_recipes',
    'product_modifier_groups',
    'channel_listings',
    'creator_showcase_products',
    'mined_products',
    'event_store_products',
    'gift_card_products',
    'hot_offers',
    'classifieds',
    'store_promotional_flyers',
    'promotions',
    'coupons',
    'price_tables',
    'products',
    'product_types',
    'categories',
    'booking_services',
    'booking_resources'
  ];
BEGIN
  IF auth.uid() IS NOT NULL THEN
    v_actor_id := auth.uid();
  ELSIF COALESCE(auth.role(), '') = 'service_role'
     OR current_user IN ('postgres', 'supabase_admin') THEN
    v_actor_id := p_actor_id;
  ELSE
    RAISE EXCEPTION 'Autenticacao obrigatoria para executar o Hard Refresh.';
  END IF;

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao obrigatoria para executar o Hard Refresh.';
  END IF;

  -- 1. Check global platform_admin / master privilege safely from public.profiles
  IF to_regclass('public.profiles') IS NOT NULL THEN
    SELECT LOWER(TRIM(COALESCE(p.role, ''))) INTO v_profile_role
    FROM public.profiles p
    WHERE p.id = v_actor_id
    LIMIT 1;

    IF v_profile_role IN ('platform_admin', 'master', 'admin_master', 'superadmin') THEN
      v_is_platform_admin := TRUE;
    END IF;
  END IF;

  -- 2. Resolve store_id & verify strict owner/platform_admin authorization (ZERO reference to stores.owner_id)
  IF p_store_id IS NOT NULL THEN
    SELECT wm.store_id, wm.role INTO v_store_id, v_role
    FROM public.workspace_members wm
    WHERE wm.profile_id = v_actor_id
      AND wm.store_id = p_store_id
      AND COALESCE(wm.is_active, TRUE) = TRUE
      AND LOWER(TRIM(COALESCE(wm.role, ''))) IN ('owner', 'store_owner', 'proprietario', 'admin')
    LIMIT 1;

    IF v_store_id IS NULL AND v_is_platform_admin THEN
      SELECT s.id, 'platform_admin' INTO v_store_id, v_role
      FROM public.stores s
      WHERE s.id = p_store_id
      LIMIT 1;
    END IF;
  ELSE
    SELECT wm.store_id, wm.role INTO v_store_id, v_role
    FROM public.workspace_members wm
    WHERE wm.profile_id = v_actor_id
      AND COALESCE(wm.is_active, TRUE) = TRUE
      AND LOWER(TRIM(COALESCE(wm.role, ''))) IN ('owner', 'store_owner', 'proprietario', 'admin')
    ORDER BY (LOWER(TRIM(COALESCE(wm.role, ''))) = 'owner') DESC, wm.created_at ASC
    LIMIT 1;
  END IF;

  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'Acesso negado. Apenas proprietarios (owner) da empresa podem zerar os dados da conta.';
  END IF;

  SELECT s.organization_id INTO v_org_id
  FROM public.stores s
  WHERE s.id = v_store_id
  LIMIT 1;

  IF v_org_id IS NOT NULL THEN
    SELECT COUNT(*) INTO v_org_store_count
    FROM public.stores s
    WHERE s.organization_id = v_org_id;
  END IF;

  -- 3. Validate confirmation phrase (accent/case/whitespace normalized)
  v_normalized_confirm := UPPER(
    TRIM(
      TRANSLATE(
        COALESCE(p_confirm_text, ''),
        'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
        'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc'
      )
    )
  );

  IF v_normalized_confirm <> 'CONFIRMAR EXCLUSAO TOTAL' THEN
    RAISE EXCEPTION 'Frase de seguranca incorreta. Digite exatamente: CONFIRMAR EXCLUSAO TOTAL';
  END IF;

  -- 4. Snapshot domain metrics before wipe
  IF to_regclass('public.orders') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_total_orders FROM public.orders WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.leads_crm') IS NOT NULL THEN
    SELECT v_total_leads + COUNT(*) INTO v_total_leads FROM public.leads_crm WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.crm_leads') IS NOT NULL THEN
    SELECT v_total_leads + COUNT(*) INTO v_total_leads FROM public.crm_leads WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.launch_leads') IS NOT NULL THEN
    SELECT v_total_leads + COUNT(*) INTO v_total_leads FROM public.launch_leads WHERE store_id = v_store_id;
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
  IF to_regclass('public.quotes') IS NOT NULL THEN
    SELECT v_total_quotes + COUNT(*) INTO v_total_quotes FROM public.quotes WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.travel_quotes') IS NOT NULL THEN
    SELECT v_total_quotes + COUNT(*) INTO v_total_quotes FROM public.travel_quotes WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.workspace_tasks') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_total_tasks FROM public.workspace_tasks WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.chat_threads') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_total_chat_threads FROM public.chat_threads WHERE store_id = v_store_id;
  END IF;
  IF p_include_whatsapp_metadata THEN
    IF to_regclass('public.whatsapp_contact_identities') IS NOT NULL THEN
      SELECT v_total_whatsapp_records + COUNT(*) INTO v_total_whatsapp_records FROM public.whatsapp_contact_identities WHERE store_id = v_store_id;
    END IF;
    IF to_regclass('public.whatsapp_provider_webhook_events') IS NOT NULL THEN
      SELECT v_total_whatsapp_records + COUNT(*) INTO v_total_whatsapp_records FROM public.whatsapp_provider_webhook_events WHERE store_id = v_store_id;
    END IF;
    IF to_regclass('public.whatsapp_groups_directory') IS NOT NULL THEN
      SELECT v_total_whatsapp_records + COUNT(*) INTO v_total_whatsapp_records FROM public.whatsapp_groups_directory WHERE store_id = v_store_id;
    END IF;
  END IF;
  IF to_regclass('public.contracts') IS NOT NULL THEN
    SELECT v_total_contracts + COUNT(*) INTO v_total_contracts FROM public.contracts WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.travel_contracts') IS NOT NULL THEN
    SELECT v_total_contracts + COUNT(*) INTO v_total_contracts FROM public.travel_contracts WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.financial_transactions') IS NOT NULL THEN
    SELECT v_total_financial + COUNT(*) INTO v_total_financial FROM public.financial_transactions WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.receivables') IS NOT NULL THEN
    SELECT v_total_financial + COUNT(*) INTO v_total_financial FROM public.receivables WHERE store_id = v_store_id;
  END IF;
  IF to_regclass('public.commercial_invoices') IS NOT NULL THEN
    SELECT v_total_financial + COUNT(*) INTO v_total_financial FROM public.commercial_invoices WHERE store_id = v_store_id;
  END IF;
  IF p_include_catalog AND to_regclass('public.products') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_total_products FROM public.products WHERE store_id = v_store_id;
  END IF;

  -- 5. Break self-referencing RESTRICT FKs & clean child tables without store_id
  IF to_regclass('public.group_tour_cash_ledger') IS NOT NULL THEN
    UPDATE public.group_tour_cash_ledger
    SET reversal_of_id = NULL
    WHERE store_id = v_store_id AND reversal_of_id IS NOT NULL;
  END IF;

  -- RMA / WMS / Order / Quote child rows without store_id (block orders / order_items / product_variants / quotes)
  IF to_regclass('public.rma_items') IS NOT NULL AND to_regclass('public.orders') IS NOT NULL AND to_regclass('public.order_items') IS NOT NULL THEN
    DELETE FROM public.rma_items
    WHERE order_item_id IN (
      SELECT oi.id FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
      WHERE o.store_id = v_store_id
    );
    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    IF v_row_count > 0 THEN
      v_total_rows_deleted := v_total_rows_deleted + v_row_count;
      v_deleted_tables := array_append(v_deleted_tables, 'rma_items');
      v_deleted_counts := v_deleted_counts || jsonb_build_object('rma_items', v_row_count);
    END IF;
  END IF;

  IF to_regclass('public.wms_picking_items') IS NOT NULL AND to_regclass('public.orders') IS NOT NULL AND to_regclass('public.order_items') IS NOT NULL THEN
    DELETE FROM public.wms_picking_items
    WHERE order_item_id IN (
      SELECT oi.id FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
      WHERE o.store_id = v_store_id
    );
    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    IF v_row_count > 0 THEN
      v_total_rows_deleted := v_total_rows_deleted + v_row_count;
      v_deleted_tables := array_append(v_deleted_tables, 'wms_picking_items');
      v_deleted_counts := v_deleted_counts || jsonb_build_object('wms_picking_items', v_row_count);
    END IF;
  END IF;

  IF to_regclass('public.quote_items') IS NOT NULL AND to_regclass('public.quotes') IS NOT NULL THEN
    DELETE FROM public.quote_items
    WHERE quote_id IN (SELECT id FROM public.quotes WHERE store_id = v_store_id);
    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    IF v_row_count > 0 THEN
      v_total_rows_deleted := v_total_rows_deleted + v_row_count;
      v_deleted_tables := array_append(v_deleted_tables, 'quote_items');
      v_deleted_counts := v_deleted_counts || jsonb_build_object('quote_items', v_row_count);
    END IF;
  END IF;

  IF to_regclass('public.cash_register_entries') IS NOT NULL AND to_regclass('public.cash_registers') IS NOT NULL THEN
    DELETE FROM public.cash_register_entries
    WHERE cash_register_id IN (SELECT id FROM public.cash_registers WHERE store_id = v_store_id);
    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    IF v_row_count > 0 THEN
      v_total_rows_deleted := v_total_rows_deleted + v_row_count;
      v_deleted_tables := array_append(v_deleted_tables, 'cash_register_entries');
      v_deleted_counts := v_deleted_counts || jsonb_build_object('cash_register_entries', v_row_count);
    END IF;
  END IF;

  IF to_regclass('public.signature_envelopes') IS NOT NULL AND to_regclass('public.contract_versions') IS NOT NULL AND to_regclass('public.contracts') IS NOT NULL THEN
    DELETE FROM public.signature_envelopes
    WHERE contract_version_id IN (
      SELECT cv.id FROM public.contract_versions cv
      JOIN public.contracts c ON c.id = cv.contract_id
      WHERE c.store_id = v_store_id
    );
    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    IF v_row_count > 0 THEN
      v_total_rows_deleted := v_total_rows_deleted + v_row_count;
      v_deleted_tables := array_append(v_deleted_tables, 'signature_envelopes');
      v_deleted_counts := v_deleted_counts || jsonb_build_object('signature_envelopes', v_row_count);
    END IF;
  END IF;

  IF to_regclass('public.contract_versions') IS NOT NULL AND to_regclass('public.contracts') IS NOT NULL THEN
    DELETE FROM public.contract_versions
    WHERE contract_id IN (SELECT id FROM public.contracts WHERE store_id = v_store_id);
    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    IF v_row_count > 0 THEN
      v_total_rows_deleted := v_total_rows_deleted + v_row_count;
      v_deleted_tables := array_append(v_deleted_tables, 'contract_versions');
      v_deleted_counts := v_deleted_counts || jsonb_build_object('contract_versions', v_row_count);
    END IF;
  END IF;

  -- 6. Execute isolated tenant wipe across all operational store_id tables
  FOREACH v_tbl IN ARRAY v_operational_tables LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = 'store_id'
      ) THEN
        EXECUTE format('DELETE FROM public.%I WHERE store_id = $1', v_tbl) USING v_store_id;
        GET DIAGNOSTICS v_row_count = ROW_COUNT;
        v_deleted_tables := array_append(v_deleted_tables, v_tbl);
        IF v_row_count > 0 THEN
          v_total_rows_deleted := v_total_rows_deleted + v_row_count;
          v_deleted_counts := v_deleted_counts || jsonb_build_object(v_tbl, v_row_count);
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- 7. Operational WhatsApp metadata & webhook history (preserves whatsapp_channel_instances)
  IF p_include_whatsapp_metadata THEN
    FOREACH v_tbl IN ARRAY v_whatsapp_metadata_tables LOOP
      IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = 'store_id'
        ) THEN
          EXECUTE format('DELETE FROM public.%I WHERE store_id = $1', v_tbl) USING v_store_id;
          GET DIAGNOSTICS v_row_count = ROW_COUNT;
          v_deleted_tables := array_append(v_deleted_tables, v_tbl);
          IF v_row_count > 0 THEN
            v_total_rows_deleted := v_total_rows_deleted + v_row_count;
            v_deleted_counts := v_deleted_counts || jsonb_build_object(v_tbl, v_row_count);
          END IF;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- 8. Travel quote sessions scoped by agency_id / company_id -> stores(id)
  IF to_regclass('public.travel_quote_sessions') IS NOT NULL THEN
    DELETE FROM public.travel_quote_sessions
    WHERE agency_id = v_store_id OR company_id = v_store_id;
    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    v_deleted_tables := array_append(v_deleted_tables, 'travel_quote_sessions');
    IF v_row_count > 0 THEN
      v_total_rows_deleted := v_total_rows_deleted + v_row_count;
      v_deleted_counts := v_deleted_counts || jsonb_build_object('travel_quote_sessions', v_row_count);
    END IF;
  END IF;

  -- 9. Legacy organization-scoped tourism operational tables (only if org is exclusive to this store)
  IF v_org_id IS NOT NULL AND v_org_store_count = 1 THEN
    FOREACH v_tbl IN ARRAY ARRAY['boarding_cards', 'group_tours', 'vouchers', 'trips'] LOOP
      IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = 'organization_id'
        ) THEN
          EXECUTE format('DELETE FROM public.%I WHERE organization_id = $1', v_tbl) USING v_org_id;
          GET DIAGNOSTICS v_row_count = ROW_COUNT;
          IF v_row_count > 0 THEN
            v_total_rows_deleted := v_total_rows_deleted + v_row_count;
            v_deleted_tables := array_append(v_deleted_tables, v_tbl);
            v_deleted_counts := v_deleted_counts || jsonb_build_object(v_tbl, v_row_count);
          END IF;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- 10. Remove workspace operational notifications for members exclusive to this store & customer-only memberships
  IF to_regclass('public.notifications') IS NOT NULL
     AND to_regclass('public.workspace_members') IS NOT NULL THEN
    DELETE FROM public.notifications n
    WHERE n.link_url LIKE '/workspace%'
      AND n.user_id IN (
        SELECT wm.profile_id
        FROM public.workspace_members wm
        WHERE wm.store_id = v_store_id
          AND NOT EXISTS (
            SELECT 1 FROM public.workspace_members wm2
            WHERE wm2.profile_id = wm.profile_id
              AND wm2.store_id <> v_store_id
              AND COALESCE(wm2.is_active, TRUE) = TRUE
          )
      );
    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    v_deleted_tables := array_append(v_deleted_tables, 'notifications(workspace)');
    IF v_row_count > 0 THEN
      v_total_rows_deleted := v_total_rows_deleted + v_row_count;
      v_deleted_counts := v_deleted_counts || jsonb_build_object('notifications', v_row_count);
    END IF;
  END IF;

  IF to_regclass('public.workspace_members') IS NOT NULL THEN
    DELETE FROM public.workspace_members WHERE store_id = v_store_id AND role = 'customer';
    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    v_deleted_tables := array_append(v_deleted_tables, 'workspace_members(customer)');
    IF v_row_count > 0 THEN
      v_total_rows_deleted := v_total_rows_deleted + v_row_count;
      v_deleted_counts := v_deleted_counts || jsonb_build_object('workspace_members(customer)', v_row_count);
    END IF;
  END IF;

  -- 11. Optional catalog wipe (children before parents)
  IF p_include_catalog THEN
    IF to_regclass('public.quote_items') IS NOT NULL
       AND to_regclass('public.product_variants') IS NOT NULL
       AND to_regclass('public.products') IS NOT NULL THEN
      DELETE FROM public.quote_items
      WHERE product_variant_id IN (
        SELECT pv.id FROM public.product_variants pv
        JOIN public.products p ON p.id = pv.product_id
        WHERE p.store_id = v_store_id
      );
      GET DIAGNOSTICS v_row_count = ROW_COUNT;
      IF v_row_count > 0 THEN
        v_total_rows_deleted := v_total_rows_deleted + v_row_count;
        v_deleted_counts := v_deleted_counts || jsonb_build_object(
          'quote_items', COALESCE((v_deleted_counts->>'quote_items')::BIGINT, 0) + v_row_count
        );
      END IF;
    END IF;

    FOREACH v_tbl IN ARRAY v_catalog_tables LOOP
      IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = 'store_id'
        ) THEN
          EXECUTE format('DELETE FROM public.%I WHERE store_id = $1', v_tbl) USING v_store_id;
          GET DIAGNOSTICS v_row_count = ROW_COUNT;
          v_deleted_tables := array_append(v_deleted_tables, v_tbl);
          IF v_row_count > 0 THEN
            v_total_rows_deleted := v_total_rows_deleted + v_row_count;
            v_deleted_counts := v_deleted_counts || jsonb_build_object(v_tbl, v_row_count);
          END IF;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- 12. Immutable audit log in system_wipe_logs
  IF to_regclass('public.system_wipe_logs') IS NOT NULL THEN
    INSERT INTO public.system_wipe_logs (actor_id, store_id, details)
    VALUES (
      v_actor_id,
      v_store_id,
      jsonb_build_object(
        'actor_role', v_role,
        'include_catalog', p_include_catalog,
        'include_whatsapp_metadata', p_include_whatsapp_metadata,
        'total_rows_deleted', v_total_rows_deleted,
        'orders_deleted', v_total_orders,
        'leads_deleted', v_total_leads,
        'customers_deleted', v_total_customers,
        'trips_deleted', v_total_trips,
        'proposals_deleted', v_total_proposals,
        'quotes_deleted', v_total_quotes,
        'tasks_deleted', v_total_tasks,
        'chat_threads_deleted', v_total_chat_threads,
        'whatsapp_records_deleted', v_total_whatsapp_records,
        'contracts_deleted', v_total_contracts,
        'financial_deleted', v_total_financial,
        'products_deleted', v_total_products,
        'deleted_counts', v_deleted_counts,
        'tables_wiped_count', COALESCE(array_length(v_deleted_tables, 1), 0)
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'status', 'success',
    'store_id', v_store_id,
    'message', format('Hard Refresh concluido com sucesso (%s registros removidos).', v_total_rows_deleted),
    'total_rows_deleted', v_total_rows_deleted,
    'deleted_counts', v_deleted_counts,
    'stats', jsonb_build_object(
      'orders', v_total_orders,
      'leads', v_total_leads,
      'customers', v_total_customers,
      'trips', v_total_trips,
      'proposals', v_total_proposals,
      'quotes', v_total_quotes,
      'tasks', v_total_tasks,
      'chat_threads', v_total_chat_threads,
      'whatsapp_records', v_total_whatsapp_records,
      'contracts', v_total_contracts,
      'financial', v_total_financial,
      'products', v_total_products,
      'total_rows_deleted', v_total_rows_deleted
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.execute_hard_refresh(TEXT, UUID, UUID, BOOLEAN, BOOLEAN) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.execute_hard_refresh(TEXT, UUID, UUID, BOOLEAN, BOOLEAN) FROM anon;
GRANT EXECUTE ON FUNCTION public.execute_hard_refresh(TEXT, UUID, UUID, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.execute_hard_refresh(TEXT, UUID, UUID, BOOLEAN, BOOLEAN) TO service_role;
