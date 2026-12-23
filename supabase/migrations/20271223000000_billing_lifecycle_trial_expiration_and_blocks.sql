-- ============================================================================
-- MIGRAÇÃO: Ciclo de Vida de Trial, Expirações, Bloqueios & Política de Cobrança
-- Data: 2026-12-23
-- Spec: docs/specs/SPEC-20261223-TRIAL-EXPIRATION-BILLING-LIFECYCLE-E2E.md
-- ============================================================================

-- 1. Índices parciais para varredura rápida de trials expirados e faturas vencidas
CREATE INDEX IF NOT EXISTS idx_stores_trial_expiration
  ON public.stores (subscription_status, trial_ends_at)
  WHERE subscription_status = 'trialing' AND trial_ends_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_platform_invoices_open_due_date
  ON public.platform_invoices (status, due_date)
  WHERE status IN ('pending', 'overdue');

-- 2. Reforçar proteção Zero-Trust em public.stores.settings para novas chaves de cobrança
CREATE OR REPLACE FUNCTION public.protect_store_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role TEXT;
  v_reserved_keys TEXT[] := ARRAY[
    'plan_tier',
    'subscription_tier',
    'vertical_sku',
    'active_modules',
    'enabled_modules',
    'subscription_status',
    'blocked_due_to_debt',
    'debt_block_reason',
    'debt_block_type',
    'trial_expired_at',
    'grace_ends_at',
    'billing_policy',
    'approval_status'
  ];
  v_k TEXT;
BEGIN
  BEGIN
    v_jwt_role := current_setting('request.jwt.claims', true)::jsonb->>'role';
  EXCEPTION WHEN OTHERS THEN
    v_jwt_role := NULL;
  END;

  IF v_jwt_role IS DISTINCT FROM 'service_role' THEN
    IF NEW.is_platform_root IS DISTINCT FROM OLD.is_platform_root
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.approval_status IS DISTINCT FROM OLD.approval_status
       OR NEW.plan_tier IS DISTINCT FROM OLD.plan_tier
       OR NEW.subscription_tier IS DISTINCT FROM OLD.subscription_tier
       OR NEW.subscription_plan IS DISTINCT FROM OLD.subscription_plan
       OR NEW.vertical_sku IS DISTINCT FROM OLD.vertical_sku
       OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
       OR NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at
       OR NEW.billing_cycle IS DISTINCT FROM OLD.billing_cycle
       OR NEW.primary_niche_id IS DISTINCT FROM OLD.primary_niche_id
       OR NEW.enabled_niches IS DISTINCT FROM OLD.enabled_niches
       OR NEW.enabled_modules IS DISTINCT FROM OLD.enabled_modules
       OR NEW.quota_overrides IS DISTINCT FROM OLD.quota_overrides
       OR NEW.brand_origin IS DISTINCT FROM OLD.brand_origin
       OR NEW.verified_badge_url IS DISTINCT FROM OLD.verified_badge_url THEN
      RAISE EXCEPTION 'Somente o Admin Master Global pode alterar plano, SKU vertical, status de aprovacao ou modulos da empresa.';
    END IF;

    FOREACH v_k IN ARRAY v_reserved_keys LOOP
      IF (COALESCE(NEW.settings, '{}'::jsonb) -> v_k) IS DISTINCT FROM (COALESCE(OLD.settings, '{}'::jsonb) -> v_k) THEN
        RAISE EXCEPTION 'Chave reservada de governanca (%) nao pode ser alterada diretamente pelo cliente.', v_k;
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

-- 3. Atualizar check_store_vertical_quota para bloquear trial expirado e dívida em tempo real
CREATE OR REPLACE FUNCTION public.check_store_vertical_quota(
  p_store_id uuid,
  p_resource text,
  p_planned_increment integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_store record;
  v_plan_limits jsonb;
  v_limit_key text;
  v_limit integer;
  v_current integer := 0;
  v_blocked_debt boolean := false;
  v_grace_ends timestamptz;
BEGIN
  IF auth.role() <> 'service_role'
     AND NOT public.is_platform_admin()
     AND NOT public.is_store_staff(p_store_id) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'Acesso não autorizado a este tenant');
  END IF;

  SELECT
    id,
    slug,
    is_platform_root,
    plan_tier,
    vertical_sku,
    subscription_status,
    trial_ends_at,
    quota_overrides,
    settings
  INTO v_store
  FROM public.stores
  WHERE id = p_store_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'Loja não encontrada');
  END IF;

  IF COALESCE(v_store.is_platform_root, false)
     OR COALESCE(v_store.subscription_status, '') = 'exempt'
     OR COALESCE(v_store.plan_tier, '') = 'master_full'
     OR COALESCE((v_store.settings ->> 'master_license')::boolean, false)
     OR COALESCE((v_store.settings ->> 'all_modules_enabled')::boolean, false) THEN
    RETURN jsonb_build_object('allowed', true, 'exempt', true, 'current', 0, 'limit', 999999);
  END IF;

  v_blocked_debt := COALESCE((v_store.settings ->> 'blocked_due_to_debt')::boolean, false);
  IF v_blocked_debt THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', COALESCE(NULLIF(v_store.settings ->> 'debt_block_reason', ''), 'Conta bloqueada por inadimplência. Regularize suas faturas.')
    );
  END IF;

  BEGIN
    v_grace_ends := NULLIF(v_store.settings ->> 'grace_ends_at', '')::timestamptz;
  EXCEPTION WHEN OTHERS THEN
    v_grace_ends := NULL;
  END;

  IF COALESCE(v_store.subscription_status, 'trialing') IN ('cancelled', 'canceled', 'past_due') THEN
    IF v_store.subscription_status <> 'past_due' OR v_grace_ends IS NULL OR now() > v_grace_ends THEN
      RETURN jsonb_build_object(
        'allowed', false,
        'reason', format('Assinatura com status "%s". Regularize a fatura para continuar.', v_store.subscription_status)
      );
    END IF;
  END IF;

  IF COALESCE(v_store.subscription_status, '') = 'trialing'
     AND v_store.trial_ends_at IS NOT NULL
     AND v_store.trial_ends_at <= now() THEN
    IF v_grace_ends IS NULL OR now() > v_grace_ends THEN
      RETURN jsonb_build_object(
        'allowed', false,
        'reason', format('Período de teste expirado em %s. Ative um plano para continuar.', to_char(v_store.trial_ends_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY'))
      );
    END IF;
  END IF;

  v_limit_key := CASE p_resource
    WHEN 'catalog_items' THEN 'maxCatalogItems'
    WHEN 'team_members' THEN 'maxTeamMembers'
    WHEN 'whatsapp_instances' THEN 'maxWhatsappInstances'
    WHEN 'ai_calls' THEN 'maxMonthlyAiCalls'
    ELSE p_resource
  END;

  IF v_store.vertical_sku IS NOT NULL THEN
    SELECT limits INTO v_plan_limits
    FROM public.platform_vertical_plans
    WHERE sku = v_store.vertical_sku
      AND is_active = true;
  END IF;

  v_limit := NULLIF((COALESCE(v_store.quota_overrides, '{}'::jsonb) ->> v_limit_key), '')::integer;

  IF v_limit IS NULL AND v_plan_limits IS NOT NULL THEN
    v_limit := NULLIF((v_plan_limits ->> v_limit_key), '')::integer;
  END IF;

  IF v_limit IS NULL THEN
    v_limit := CASE
      WHEN v_limit_key = 'maxTeamMembers' AND v_store.plan_tier IN ('enterprise', 'WAESY_MAX') THEN 999
      WHEN v_limit_key = 'maxTeamMembers' AND v_store.plan_tier = 'professional' THEN 15
      WHEN v_limit_key = 'maxTeamMembers' AND v_store.plan_tier = 'starter' THEN 5
      WHEN v_limit_key = 'maxTeamMembers' THEN 2
      WHEN v_limit_key = 'maxWhatsappInstances' AND v_store.plan_tier IN ('enterprise', 'WAESY_MAX') THEN 20
      WHEN v_limit_key = 'maxWhatsappInstances' AND v_store.plan_tier = 'professional' THEN 3
      WHEN v_limit_key = 'maxWhatsappInstances' AND v_store.plan_tier = 'starter' THEN 1
      WHEN v_limit_key = 'maxWhatsappInstances' THEN 0
      WHEN v_limit_key = 'maxCatalogItems' AND v_store.plan_tier IN ('enterprise', 'WAESY_MAX') THEN 50000
      WHEN v_limit_key = 'maxCatalogItems' AND v_store.plan_tier = 'professional' THEN 1000
      WHEN v_limit_key = 'maxCatalogItems' AND v_store.plan_tier = 'starter' THEN 250
      WHEN v_limit_key = 'maxCatalogItems' THEN 40
      ELSE 100
    END;
  END IF;

  IF p_resource = 'catalog_items' THEN
    SELECT count(*)::integer INTO v_current FROM public.products WHERE store_id = p_store_id;
  ELSIF p_resource = 'team_members' THEN
    SELECT count(*)::integer INTO v_current FROM public.workspace_members WHERE store_id = p_store_id AND is_active = true;
  ELSIF p_resource = 'whatsapp_instances' THEN
    SELECT count(*)::integer INTO v_current FROM public.whatsapp_channel_instances WHERE store_id = p_store_id AND is_active = true;
  ELSE
    v_current := 0;
  END IF;

  IF (v_current + GREATEST(p_planned_increment, 0)) > v_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'current', v_current,
      'limit', v_limit,
      'reason', format('Limite de %s (%s/%s) atingido para o plano atual.', p_resource, v_current, v_limit)
    );
  END IF;

  RETURN jsonb_build_object('allowed', true, 'current', v_current, 'limit', v_limit);
END;
$$;

REVOKE ALL ON FUNCTION public.check_store_vertical_quota(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_store_vertical_quota(uuid, text, integer) TO authenticated, service_role;

-- 4. RPC de varredura de faturas vencidas (opcionalmente acionável por pg_cron)
CREATE OR REPLACE FUNCTION public.mark_overdue_platform_invoices()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_updated integer := 0;
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Acesso negado.';
  END IF;

  UPDATE public.platform_invoices
  SET status = 'overdue',
      updated_at = now()
  WHERE status = 'pending'
    AND due_date IS NOT NULL
    AND due_date < now();

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_overdue_platform_invoices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_overdue_platform_invoices() TO service_role;
