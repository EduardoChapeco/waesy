-- ============================================================================
-- MIGRATION: 20270711000000_kanban_stage_persistence_and_lead_dedupe_suppression.sql
-- DESCRIPTION:
--   1) Atualiza public.persist_lead_move para sincronizar SEMPRE status,
--      pipeline_stage e custom_fields.kanban_stage_key / kanban_stage_purpose (zero snapback).
--   2) Normalização canônica de telefone BR (DDI 55 + 9º dígito, remove :device, 00 e trunk 0).
--   3) Higienização idempotente de leads da própria loja/equipe/suprimidos
--      (sincronizando status='archived', pipeline_stage='archived' e
--      custom_fields.kanban_stage_key='archived') e consolidação de leads
--      abertos duplicados antes de criar índice único parcial.
--   4) Índice único parcial uq_leads_crm_active_store_phone impedindo duplicação
--      concorrente de leads ativos por (store_id, canonical_phone_key).
-- ============================================================================

BEGIN;

-- 1. Função pura para canonicalizar telefone BR (DDI 55 + 9º dígito celular)
CREATE OR REPLACE FUNCTION public.canonicalize_crm_phone_br(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_local text;
  v_digits text;
BEGIN
  IF p_raw IS NULL OR btrim(p_raw) = '' THEN
    RETURN NULL;
  END IF;
  v_local := split_part(split_part(btrim(p_raw), '@', 1), ':', 1);
  v_digits := regexp_replace(v_local, '\D', '', 'g');
  IF v_digits LIKE '00%' AND length(v_digits) > 10 THEN
    v_digits := substr(v_digits, 3);
  END IF;
  IF left(v_digits, 1) = '0' AND length(v_digits) = 11 THEN
    v_digits := substr(v_digits, 2);
  END IF;
  IF length(v_digits) < 8 OR length(v_digits) > 15 THEN
    RETURN NULL;
  END IF;
  IF length(v_digits) IN (10, 11) AND left(v_digits, 2) <> '55' THEN
    v_digits := '55' || v_digits;
  END IF;
  IF length(v_digits) = 12 AND left(v_digits, 2) = '55' AND substr(v_digits, 5, 1) ~ '[6-9]' THEN
    v_digits := left(v_digits, 4) || '9' || substr(v_digits, 5);
  END IF;
  RETURN v_digits;
END;
$$;

-- 2. Coluna canonical_phone_key e trigger em leads_crm
ALTER TABLE public.leads_crm ADD COLUMN IF NOT EXISTS canonical_phone_key text;
ALTER TABLE public.leads_crm ADD COLUMN IF NOT EXISTS pipeline_stage text;

CREATE OR REPLACE FUNCTION public.trg_sync_leads_crm_canonical_phone()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.canonical_phone_key := public.canonicalize_crm_phone_br(NEW.phone);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_leads_crm_canonical_phone ON public.leads_crm;
CREATE TRIGGER trg_sync_leads_crm_canonical_phone
  BEFORE INSERT OR UPDATE OF phone
  ON public.leads_crm
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_sync_leads_crm_canonical_phone();

UPDATE public.leads_crm
SET canonical_phone_key = public.canonicalize_crm_phone_br(phone)
WHERE canonical_phone_key IS DISTINCT FROM public.canonicalize_crm_phone_br(phone);

-- 3. Sincroniza leads já marcados como status='archived' ou suprimidos em whatsapp_contact_identities
--    para que pipeline_stage e custom_fields.kanban_stage_key também fiquem 'archived'
UPDATE public.leads_crm l
SET pipeline_stage = 'archived',
    custom_fields = coalesce(l.custom_fields, '{}'::jsonb)
      || jsonb_build_object('kanban_stage_key', 'archived', 'kanban_stage_purpose', 'archived')
WHERE l.status IN ('archived', 'ignored', 'disqualified')
  AND (
    l.pipeline_stage IS DISTINCT FROM 'archived'
    OR coalesce(l.custom_fields->>'kanban_stage_key', '') <> 'archived'
  );

-- Arquiva leads abertos cujo telefone pertence ao próprio número da loja / instância WhatsApp
UPDATE public.leads_crm l
SET status = 'archived',
    pipeline_stage = 'archived',
    custom_fields = coalesce(l.custom_fields, '{}'::jsonb)
      || jsonb_build_object(
           'kanban_stage_key', 'archived',
           'kanban_stage_purpose', 'archived',
           'ignored_as_non_lead', true,
           'contact_scope', 'internal_team',
           'archived_reason', 'Número próprio da loja ou canal WhatsApp conectado',
           'archived_at', now()
         ),
    updated_at = now()
WHERE l.canonical_phone_key IS NOT NULL
  AND l.status NOT IN ('won', 'closed', 'lost', 'archived', 'ignored', 'disqualified')
  AND (
    EXISTS (
      SELECT 1 FROM public.stores s
      WHERE s.id = l.store_id
        AND (
          public.canonicalize_crm_phone_br(s.phone) = l.canonical_phone_key
          OR public.canonicalize_crm_phone_br(s.settings->>'whatsapp') = l.canonical_phone_key
          OR public.canonicalize_crm_phone_br(s.settings->>'contactWhatsapp') = l.canonical_phone_key
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.whatsapp_channel_instances wci
      WHERE wci.store_id = l.store_id
        AND public.canonicalize_crm_phone_br(wci.display_phone_number) = l.canonical_phone_key
    )
    OR EXISTS (
      SELECT 1 FROM public.whatsapp_contact_identities idn
      WHERE idn.store_id = l.store_id
        AND (idn.suppress_lead_capture = true OR idn.contact_scope <> 'lead')
        AND public.canonicalize_crm_phone_br(idn.phone_e164) = l.canonical_phone_key
    )
  );

-- 4. Consolida eventuais leads abertos duplicados do mesmo (store_id, canonical_phone_key)
WITH ranked_open AS (
  SELECT
    id,
    store_id,
    canonical_phone_key,
    first_value(id) OVER (
      PARTITION BY store_id, canonical_phone_key
      ORDER BY created_at ASC, id ASC
    ) AS keeper_id,
    row_number() OVER (
      PARTITION BY store_id, canonical_phone_key
      ORDER BY created_at ASC, id ASC
    ) AS rn
  FROM public.leads_crm
  WHERE canonical_phone_key IS NOT NULL
    AND status NOT IN ('won', 'closed', 'lost', 'archived', 'ignored', 'disqualified')
),
dups AS (
  SELECT id, store_id, keeper_id FROM ranked_open WHERE rn > 1
),
rebind_threads AS (
  UPDATE public.chat_threads t
  SET lead_id = d.keeper_id,
      updated_at = now()
  FROM dups d
  WHERE t.store_id = d.store_id AND t.lead_id = d.id
  RETURNING t.id
)
UPDATE public.leads_crm l
SET status = 'archived',
    pipeline_stage = 'archived',
    custom_fields = coalesce(l.custom_fields, '{}'::jsonb)
      || jsonb_build_object(
           'kanban_stage_key', 'archived',
           'kanban_stage_purpose', 'archived',
           'merged_into_lead_id', d.keeper_id,
           'archived_reason', 'Duplicata consolidada por canonical_phone_key',
           'archived_at', now()
         ),
    updated_at = now()
FROM dups d
WHERE l.id = d.id AND l.store_id = d.store_id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_crm_active_store_phone
  ON public.leads_crm (store_id, canonical_phone_key)
  WHERE canonical_phone_key IS NOT NULL
    AND status NOT IN ('won', 'converted', 'closed', 'lost', 'archived', 'ignored', 'disqualified')
    AND coalesce(custom_fields->>'ignored_as_non_lead', 'false') <> 'true';

-- 5. Garante RPC persist_lead_move sincronizando status + pipeline_stage + custom_fields (kanban_stage_key + kanban_stage_purpose)
CREATE OR REPLACE FUNCTION public.persist_lead_move(
  _lead_id uuid,
  _to_status text,
  _reordered_ids uuid[] DEFAULT ARRAY[]::uuid[],
  _store_id uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_stage text := lower(btrim(coalesce(_to_status, 'new')));
  v_is_terminal boolean := v_stage IN ('won', 'lost', 'converted', 'closed', 'archived', 'ignored', 'disqualified');
  v_purpose text := CASE
    WHEN v_stage IN ('won', 'converted', 'viagem_confirmada', 'proposta_aceita', 'proposal_accepted', 'contrato_assinado', 'signed', 'closed') THEN 'won'
    WHEN v_stage IN ('lost', 'archived', 'ignored', 'disqualified') THEN 'lost'
    WHEN v_stage IN ('new', 'novo', 'inbox', 'unread') THEN 'inbox'
    ELSE 'active'
  END;
BEGIN
  UPDATE public.leads_crm
  SET status = v_stage,
      pipeline_stage = v_stage,
      custom_fields = (coalesce(custom_fields, '{}'::jsonb) - 'ignored_as_non_lead')
        || jsonb_build_object(
             'kanban_stage_key', v_stage,
             'kanban_stage_purpose', v_purpose,
             'kanban_stage_updated_at', now()
           ),
      last_contacted_at = now(),
      closed_at = CASE WHEN v_is_terminal THEN coalesce(closed_at, now()) ELSE NULL END,
      updated_at = now()
  WHERE id = _lead_id
    AND (_store_id IS NULL OR store_id = _store_id);
END;
$$;

COMMIT;

NOTIFY pgrst, 'reload schema';
