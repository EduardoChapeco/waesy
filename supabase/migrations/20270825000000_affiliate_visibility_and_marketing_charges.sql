-- ============================================================================
-- MIGRATION: 20270825000000_affiliate_visibility_and_marketing_charges.sql
-- PURPOSE:
--   1. Add visibility_status ('visible' | 'hidden' | 'blocked') on
--      public.affiliate_store_partnerships so merchants can hide storefronts
--      without revoking historical commissions or partnerships.
--   2. Create public.affiliate_marketing_charges for recurring marketing
--      budget / ad-spend billing separated from commission payouts.
--   3. Strict multi-tenant RLS (deny-by-default).
-- ============================================================================

BEGIN;

ALTER TABLE public.affiliate_store_partnerships
  ADD COLUMN IF NOT EXISTS visibility_status TEXT NOT NULL DEFAULT 'visible'
  CHECK (visibility_status IN ('visible', 'hidden', 'blocked'));

ALTER TABLE public.affiliate_store_partnerships
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.affiliate_marketing_charges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  affiliate_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  affiliate_handle TEXT,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'overdue', 'cancelled')),
  paid_at TIMESTAMPTZ,
  financial_transaction_id UUID,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_affiliate_marketing_charges_store_status
  ON public.affiliate_marketing_charges (store_id, status, due_date);

ALTER TABLE public.affiliate_marketing_charges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Store finance members manage marketing charges" ON public.affiliate_marketing_charges;
CREATE POLICY "Store finance members manage marketing charges"
  ON public.affiliate_marketing_charges
  FOR ALL TO authenticated
  USING (
    store_id IN (
      SELECT wm.store_id
      FROM public.workspace_members wm
      WHERE wm.profile_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'manager', 'finance')
    )
    OR public.is_platform_admin()
  )
  WITH CHECK (
    store_id IN (
      SELECT wm.store_id
      FROM public.workspace_members wm
      WHERE wm.profile_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'manager', 'finance')
    )
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "Affiliates view own marketing charges" ON public.affiliate_marketing_charges;
CREATE POLICY "Affiliates view own marketing charges"
  ON public.affiliate_marketing_charges
  FOR SELECT TO authenticated
  USING (affiliate_user_id = auth.uid());

COMMIT;
