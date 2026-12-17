-- Migration: 20270819000000_crm_omnichannel_security_and_rpc_hardening.sql
-- Hardening P0 (M1-01): Restaura guard multi-tenant, ordenação de _reordered_ids
-- e revoga execução direta de persist_lead_move para PUBLIC/anon/authenticated.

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
  v_idx integer := 0;
  v_reordered_id uuid;
BEGIN
  IF _store_id IS NULL THEN
    RAISE EXCEPTION 'TENANT_SCOPE_REQUIRED: _store_id é obrigatório para persist_lead_move';
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    IF NOT (
      public.is_platform_admin()
      OR EXISTS (
        SELECT 1
        FROM public.workspace_members wm
        WHERE wm.store_id = _store_id
          AND wm.profile_id = auth.uid()
          AND wm.role IN ('owner', 'admin', 'manager', 'seller', 'support', 'staff')
      )
    ) THEN
      RAISE EXCEPTION 'ACCESS_DENIED: usuário sem permissão de staff na loja alvo';
    END IF;
  END IF;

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
    AND store_id = _store_id;

  IF _reordered_ids IS NOT NULL AND array_length(_reordered_ids, 1) IS NOT NULL THEN
    FOREACH v_reordered_id IN ARRAY _reordered_ids LOOP
      UPDATE public.leads_crm
      SET custom_fields = coalesce(custom_fields, '{}'::jsonb) || jsonb_build_object('kanban_sort_order', v_idx),
          updated_at = now()
      WHERE id = v_reordered_id
        AND store_id = _store_id;
      v_idx := v_idx + 1;
    END LOOP;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.persist_lead_move(uuid, text, uuid[], uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.persist_lead_move(uuid, text, uuid[], uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
