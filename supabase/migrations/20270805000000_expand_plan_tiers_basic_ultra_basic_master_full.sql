-- =============================================================================
-- MIGRATION: 20270805000000_expand_plan_tiers_basic_ultra_basic_master_full.sql
-- OBJETIVO:
-- Expandir os CHECK constraints de plan_tier, subscription_tier, user_plan_tier
-- e base_tier para suportar os novos planos canônicos:
--   - basic (Básico Inicial: R$ 19,90/mês | R$ 9,90/mês anual)
--   - ultra_basic (Ultra Básico: R$ 49,90/mês | R$ 39,90/mês anual)
--   - master_full (Modo Full Admin Master: R$ 0,00 | Licença Liberada / Isenta)
-- =============================================================================

DO $$
DECLARE
  v_conname text;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'stores'
      AND c.contype = 'c'
      AND (
        pg_get_constraintdef(c.oid) ILIKE '%plan_tier%'
        OR pg_get_constraintdef(c.oid) ILIKE '%subscription_tier%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;
END $$;

ALTER TABLE public.stores
  ADD CONSTRAINT stores_plan_tier_check
    CHECK (plan_tier IN ('free', 'basic', 'ultra_basic', 'starter', 'professional', 'enterprise', 'master_full', 'FREE_MVP', 'WAESY_MAX')),
  ADD CONSTRAINT stores_subscription_tier_check
    CHECK (subscription_tier IN ('free', 'basic', 'ultra_basic', 'starter', 'pro', 'professional', 'enterprise', 'master_full', 'vertical_standalone'));

DO $$
DECLARE
  v_conname text;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'profiles'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%user_plan_tier%'
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;
END $$;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_user_plan_tier_check
    CHECK (user_plan_tier IN ('free', 'basic', 'ultra_basic', 'starter', 'professional', 'enterprise', 'master_full', 'WAESY_MAX'));

DO $$
DECLARE
  v_conname text;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'platform_vertical_plans'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%base_tier%'
  LOOP
    EXECUTE format('ALTER TABLE public.platform_vertical_plans DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;
END $$;

ALTER TABLE public.platform_vertical_plans
  ADD CONSTRAINT platform_vertical_plans_base_tier_check
    CHECK (base_tier IN ('free', 'basic', 'ultra_basic', 'starter', 'professional', 'enterprise', 'master_full'));
