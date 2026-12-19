-- Migration: 20270906000000_entity_form_bindings_and_rls.sql
-- Onda 3 (M03A + M03B): Motor polimorfico de vinculos de formularios (lead_forms)
-- para produtos, servicos, turismo, eventos, classificados e itens CMS.
-- Zero-Trust Multi-Tenant: ENABLE + FORCE ROW LEVEL SECURITY + REVOKE anon/PUBLIC
-- + validacao transacional de tenant dos dois lados (form_id e entity_id).
-- Forward-only, idempotente, preserva classifieds.form_id legado.

BEGIN;

CREATE TABLE IF NOT EXISTS public.entity_form_bindings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  entity_kind TEXT NOT NULL CHECK (
    entity_kind IN (
      'product',
      'booking_service',
      'tourism_experience',
      'event',
      'classified',
      'cms_item'
    )
  ),
  entity_id UUID NOT NULL,
  form_id UUID NOT NULL REFERENCES public.lead_forms(id) ON DELETE CASCADE,
  placement TEXT NOT NULL CHECK (
    placement IN (
      'inline',
      'drawer',
      'sticky_cta',
      'post_checkout',
      'scroll_trigger',
      'exit_intent'
    )
  ),
  button_label TEXT NULL,
  is_required_before_action BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT entity_form_bindings_no_post_checkout_gate CHECK (
    NOT (placement = 'post_checkout' AND is_required_before_action = true)
  ),
  CONSTRAINT entity_form_bindings_unique_slot UNIQUE (
    store_id,
    entity_kind,
    entity_id,
    form_id,
    placement
  )
);

CREATE INDEX IF NOT EXISTS idx_entity_form_bindings_lookup
  ON public.entity_form_bindings (store_id, entity_kind, entity_id, is_active, sort_order ASC);

CREATE INDEX IF NOT EXISTS idx_entity_form_bindings_form
  ON public.entity_form_bindings (form_id, is_active);

-- Validacao estrita de tenant dos dois lados (sem SQL dinamico inseguro)
CREATE OR REPLACE FUNCTION public.enforce_entity_form_binding_tenant()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_form_store_id UUID;
  v_entity_store_id UUID;
BEGIN
  SELECT store_id INTO v_form_store_id
  FROM public.lead_forms
  WHERE id = NEW.form_id;

  IF v_form_store_id IS NULL THEN
    RAISE EXCEPTION '[entity_form_bindings] Formulario nao encontrado.';
  END IF;

  IF v_form_store_id <> NEW.store_id THEN
    RAISE EXCEPTION '[entity_form_bindings] Cross-tenant bloqueado: formulario pertence a outra loja.';
  END IF;

  CASE NEW.entity_kind
    WHEN 'product' THEN
      SELECT store_id INTO v_entity_store_id FROM public.products WHERE id = NEW.entity_id;
    WHEN 'booking_service' THEN
      SELECT store_id INTO v_entity_store_id FROM public.booking_services WHERE id = NEW.entity_id;
    WHEN 'tourism_experience' THEN
      SELECT store_id INTO v_entity_store_id FROM public.tourism_experiences WHERE id = NEW.entity_id;
    WHEN 'event' THEN
      SELECT store_id INTO v_entity_store_id FROM public.events WHERE id = NEW.entity_id;
    WHEN 'classified' THEN
      SELECT store_id INTO v_entity_store_id FROM public.classifieds WHERE id = NEW.entity_id;
    WHEN 'cms_item' THEN
      SELECT store_id INTO v_entity_store_id FROM public.cms_collection_items WHERE id = NEW.entity_id;
    ELSE
      RAISE EXCEPTION '[entity_form_bindings] entity_kind invalido: %', NEW.entity_kind;
  END CASE;

  IF v_entity_store_id IS NULL THEN
    RAISE EXCEPTION '[entity_form_bindings] Entidade (% / %) nao encontrada.', NEW.entity_kind, NEW.entity_id;
  END IF;

  IF v_entity_store_id <> NEW.store_id THEN
    RAISE EXCEPTION '[entity_form_bindings] Cross-tenant bloqueado: entidade pertence a outra loja.';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_entity_form_binding_tenant() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_entity_form_binding_tenant ON public.entity_form_bindings;
CREATE TRIGGER trg_enforce_entity_form_binding_tenant
  BEFORE INSERT OR UPDATE ON public.entity_form_bindings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_entity_form_binding_tenant();

-- RLS Deny-by-Default com FORCE ROW LEVEL SECURITY
ALTER TABLE public.entity_form_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entity_form_bindings FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.entity_form_bindings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.entity_form_bindings TO authenticated;

DROP POLICY IF EXISTS "entity_form_bindings_staff_manage" ON public.entity_form_bindings;
CREATE POLICY "entity_form_bindings_staff_manage"
  ON public.entity_form_bindings
  FOR ALL
  TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

-- Extensao aditiva de rastreabilidade e idempotencia em lead_form_submissions
ALTER TABLE public.lead_form_submissions
  ADD COLUMN IF NOT EXISTS entity_form_binding_id UUID NULL REFERENCES public.entity_form_bindings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_lead_form_submissions_idempotency
  ON public.lead_form_submissions (store_id, form_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- M03B: Backfill idempotente apenas de public.classifieds.form_id real da mesma loja
-- (preserva coluna legada classifieds.form_id intacta)
INSERT INTO public.entity_form_bindings (
  store_id,
  entity_kind,
  entity_id,
  form_id,
  placement,
  is_required_before_action,
  is_active
)
SELECT
  c.store_id,
  'classified',
  c.id,
  c.form_id,
  CASE lf.trigger_mode
    WHEN 'bottom_bar' THEN 'sticky_cta'
    WHEN 'scroll_50' THEN 'scroll_trigger'
    WHEN 'exit_intent' THEN 'exit_intent'
    ELSE 'drawer'
  END,
  false,
  (lf.status = 'active')
FROM public.classifieds c
JOIN public.lead_forms lf
  ON lf.id = c.form_id
 AND lf.store_id = c.store_id
WHERE c.form_id IS NOT NULL
  AND c.store_id IS NOT NULL
ON CONFLICT (store_id, entity_kind, entity_id, form_id, placement) DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
