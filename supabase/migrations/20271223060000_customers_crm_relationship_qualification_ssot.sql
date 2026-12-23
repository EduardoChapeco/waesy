-- ============================================================================
-- Migration: 20270915000000_customers_crm_relationship_qualification_ssot.sql
-- Spec: docs/specs/SPEC-20261223-CRM-CUSTOMER-QUALIFICATION-SSOT.md
--
-- Objetivo:
-- 1. Introduzir a coluna canônica `relationship_type` em `public.customers_crm`
--    ('customer' | 'lead' | 'contact' | 'non_client') separando formalmente:
--    - Clientes/Viajantes confirmados da Carteira ('customer')
--    - Leads/Prospectos do funil comercial ('lead')
--    - Contatos automáticos do grafo de atendimento WhatsApp/Instagram ('contact')
--    - Contatos ignorados / fornecedores / spam ('non_client')
-- 2. Backfill determinístico dos registros existentes para limpar dashboards
--    e carteiras contaminadas por contatos automáticos de WhatsApp.
-- 3. Trigger de proteção: registros com compra/viagem/proposta aprovada promovem
--    para 'customer', e syncs de chat/lead nunca rebaixam um 'customer'.
-- ============================================================================

BEGIN;

-- 1. Coluna canônica e constraint
ALTER TABLE public.customers_crm
  ADD COLUMN IF NOT EXISTS relationship_type TEXT NOT NULL DEFAULT 'contact';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'customers_crm'
  ) THEN
    ALTER TABLE public.customers_crm
      DROP CONSTRAINT IF EXISTS customers_crm_relationship_type_check;
    ALTER TABLE public.customers_crm
      ADD CONSTRAINT customers_crm_relationship_type_check
      CHECK (relationship_type IN ('customer', 'lead', 'contact', 'non_client'));
  END IF;
END $$;

-- 2. Backfill determinístico seguro dos registros existentes
-- 2.1 Não-clientes explícitos ou mesclados/deletados
UPDATE public.customers_crm
SET relationship_type = 'non_client'
WHERE deleted_at IS NOT NULL
   OR status IN ('merged', 'archived')
   OR rfv_stage = 'non_client';

-- 2.2 Clientes confirmados por transação comercial, documento, RFV de compra ou cadastro manual/direto
UPDATE public.customers_crm c
SET relationship_type = 'customer'
WHERE c.deleted_at IS NULL
  AND COALESCE(c.status, 'active') NOT IN ('merged', 'archived')
  AND COALESCE(c.rfv_stage, 'lead') <> 'non_client'
  AND (
    COALESCE(c.total_orders, 0) > 0
    OR COALESCE(c.total_spent_cents, 0) > 0
    OR c.last_order_at IS NOT NULL
    OR c.rfv_stage IN ('first_purchase', 'recurring', 'ex_client', 'promoter')
    OR NULLIF(regexp_replace(COALESCE(c.document, ''), '\D', '', 'g'), '') IS NOT NULL
    OR COALESCE(c.custom_fields ->> 'customer_origin', '') IN (
      'manual', 'import', 'spreadsheet_import', 'csv', 'voucher_contractor',
      'order_checkout', 'trip_booking', 'proposal_approved', 'contract_signed', 'promoted', 'app_portal', 'admin'
    )
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.customer_id = c.id AND COALESCE(o.status, '') <> 'cancelled'
    )
    OR EXISTS (
      SELECT 1 FROM public.tourism_trips t
      WHERE t.customer_id = c.id AND COALESCE(t.status, '') NOT IN ('cancelled', 'draft')
    )
    OR EXISTS (
      SELECT 1 FROM public.travel_proposals tp
      WHERE tp.customer_id = c.id AND tp.status = 'approved'
    )
    OR EXISTS (
      SELECT 1 FROM public.travel_contracts tc
      WHERE tc.customer_id = c.id
    )
    OR EXISTS (
      SELECT 1 FROM public.customer_documents cd
      WHERE cd.customer_id = c.id
    )
    OR (
      lower(COALESCE(c.channel, 'direct')) IN ('direct', 'manual', 'import', 'csv', 'balcao', 'site', 'ecommerce', 'indicacao')
      AND COALESCE(c.lifetime_lead_count, 0) = 0
      AND NOT (COALESCE(c.tags, ARRAY[]::text[]) && ARRAY['lead', 'Lead Omnichannel', 'atendimento', 'contato'])
    )
  );

-- 2.3 Leads do funil comercial que ainda não são clientes
UPDATE public.customers_crm c
SET relationship_type = 'lead'
WHERE c.deleted_at IS NULL
  AND COALESCE(c.status, 'active') NOT IN ('merged', 'archived')
  AND c.relationship_type NOT IN ('customer', 'non_client')
  AND (
    COALESCE(c.lifetime_lead_count, 0) > 0
    OR c.rfv_stage = 'opportunity'
    OR EXISTS (
      SELECT 1 FROM public.leads_crm l
      WHERE l.customer_id = c.id
    )
    OR (COALESCE(c.tags, ARRAY[]::text[]) && ARRAY['lead', 'Lead Omnichannel'])
  );

-- 2.4 Demais registros auto-criados por chat/WhatsApp permanecem como 'contact'
-- e recebem rfv_stage = 'unknown' caso estejam apenas no default 'lead' sem leads reais
UPDATE public.customers_crm c
SET rfv_stage = 'unknown'
WHERE c.deleted_at IS NULL
  AND c.relationship_type = 'contact'
  AND c.rfv_stage = 'lead'
  AND COALESCE(c.lifetime_lead_count, 0) = 0;

-- 3. Trigger defensivo para impedir rebaixamento acidental de 'customer' e promover automaticamente em compras
CREATE OR REPLACE FUNCTION public.trg_customers_crm_protect_relationship_type()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Se já existe sinal real de compra/RFV de cliente, promove automaticamente para 'customer'
  IF (
    COALESCE(NEW.total_orders, 0) > 0
    OR COALESCE(NEW.total_spent_cents, 0) > 0
    OR NEW.last_order_at IS NOT NULL
    OR NEW.rfv_stage IN ('first_purchase', 'recurring', 'ex_client', 'promoter')
  ) AND NEW.deleted_at IS NULL AND COALESCE(NEW.status, 'active') NOT IN ('merged', 'archived') THEN
    NEW.relationship_type := 'customer';
  END IF;

  -- Nunca permitir que um update automático rebaixe um 'customer' para 'contact' ou 'lead'
  -- (apenas reclassificação explícita para 'non_client' ou arquivamento é aceita)
  IF TG_OP = 'UPDATE'
     AND OLD.relationship_type = 'customer'
     AND NEW.relationship_type IN ('contact', 'lead') THEN
    NEW.relationship_type := 'customer';
  END IF;

  -- Se o registro foi marcado como non_client via rfv_stage, reflete em relationship_type
  IF NEW.rfv_stage = 'non_client' AND COALESCE(NEW.total_orders, 0) = 0 AND COALESCE(NEW.total_spent_cents, 0) = 0 THEN
    NEW.relationship_type := 'non_client';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_customers_crm_protect_relationship_type ON public.customers_crm;
CREATE TRIGGER trg_customers_crm_protect_relationship_type
  BEFORE INSERT OR UPDATE ON public.customers_crm
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_customers_crm_protect_relationship_type();

-- 4. Índice parcial otimizado para Dashboard KPI (Viajantes/Clientes 30d) e Carteira
CREATE INDEX IF NOT EXISTS idx_customers_crm_store_relationship_active
  ON public.customers_crm (store_id, relationship_type, created_at DESC)
  WHERE deleted_at IS NULL;

COMMIT;
