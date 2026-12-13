-- ============================================================================
-- Migration: 20270807000000_fix_staff_proposal_acceptance_and_contract_pipeline.sql
-- Spec: docs/specs/SPEC-TRAVEL-PROPOSAL-CONTRACT-ISSUANCE-REFACTOR.md
-- Objetivos:
--   1. Garantir coluna accepted_option_id em public.travel_proposals.
--   2. Criar RPC atômica public.ensure_staff_travel_proposal_acceptance
--      compatível com índice único parcial uq_travel_proposal_acceptances_active_proposal.
--   3. Permitir category IN ('tourism', 'tourism_package') em
--      get_public_travel_contract_by_token (defesa em profundidade).
-- ============================================================================

ALTER TABLE public.travel_proposals
  ADD COLUMN IF NOT EXISTS accepted_option_id TEXT;

CREATE OR REPLACE FUNCTION public.ensure_staff_travel_proposal_acceptance(
  p_proposal_id UUID,
  p_store_id UUID,
  p_actor_profile_id UUID,
  p_client_document TEXT DEFAULT NULL,
  p_passenger_manifest JSONB DEFAULT NULL,
  p_reason TEXT DEFAULT 'staff_admin_direct_issuance'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
SET row_security = off
AS $$
DECLARE
  v_proposal public.travel_proposals%ROWTYPE;
  v_active public.travel_proposal_acceptances%ROWTYPE;
  v_doc TEXT;
  v_selected_option_id TEXT := NULL;
  v_manifest JSONB;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_fingerprint TEXT;
  v_idempotency_key TEXT;
  v_lead_name TEXT;
BEGIN
  IF p_proposal_id IS NULL OR p_store_id IS NULL OR p_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'Proposta, loja e ator são obrigatórios.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.workspace_members AS wm
     WHERE wm.profile_id = p_actor_profile_id
       AND wm.store_id = p_store_id
       AND wm.role IN ('owner', 'store_owner', 'proprietario', 'admin', 'manager', 'gerente', 'seller', 'finance', 'content', 'support', 'stock')
  ) THEN
    RAISE EXCEPTION 'Ator não possui membership staff ativo nesta loja.' USING ERRCODE = '42501';
  END IF;

  v_doc := regexp_replace(COALESCE(p_client_document, ''), '[^0-9]', '', 'g');
  IF v_doc <> '' AND v_doc !~ '^([0-9]{11}|[0-9]{14})$' THEN
    RAISE EXCEPTION 'CPF ou CNPJ do contratante inválido.' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('travel-staff-accept:' || p_store_id::TEXT || ':' || p_proposal_id::TEXT));

  UPDATE public.travel_proposals
     SET status = 'approved',
         acceptance_status = 'accepted',
         canonical_status = 'approved',
         approved_at = COALESCE(approved_at, v_now),
         updated_at = v_now
   WHERE id = p_proposal_id
     AND store_id = p_store_id
   RETURNING * INTO v_proposal;

  IF NOT FOUND OR v_proposal.snapshot_hash IS NULL THEN
    RAISE EXCEPTION 'Proposta não encontrada nesta loja ou sem snapshot válido.' USING ERRCODE = 'P0002';
  END IF;

  IF jsonb_typeof(COALESCE(v_proposal.options, '[]'::jsonb)) = 'array'
     AND jsonb_array_length(COALESCE(v_proposal.options, '[]'::jsonb)) > 0 THEN
    SELECT COALESCE(
      (SELECT opt ->> 'id'
         FROM jsonb_array_elements(v_proposal.options) AS o(opt)
        WHERE COALESCE((opt ->> 'is_recommended')::BOOLEAN, (opt ->> 'isRecommended')::BOOLEAN, FALSE) = TRUE
          AND NULLIF(btrim(COALESCE(opt ->> 'id', '')), '') IS NOT NULL
        LIMIT 1),
      (SELECT opt ->> 'id'
         FROM jsonb_array_elements(v_proposal.options) AS o(opt)
        WHERE NULLIF(btrim(COALESCE(opt ->> 'id', '')), '') IS NOT NULL
        LIMIT 1)
    ) INTO v_selected_option_id;
  END IF;

  IF p_passenger_manifest IS NOT NULL
     AND jsonb_typeof(p_passenger_manifest) = 'array'
     AND jsonb_array_length(p_passenger_manifest) BETWEEN 1 AND 40 THEN
    v_manifest := p_passenger_manifest;
  ELSE
    v_lead_name := COALESCE(NULLIF(btrim(v_proposal.client_name), ''), 'Passageiro Titular');
    v_manifest := jsonb_build_array(
      jsonb_build_object(
        'name', v_lead_name,
        'full_name', v_lead_name,
        'document', NULLIF(v_doc, ''),
        'phone', v_proposal.client_whatsapp,
        'email', v_proposal.client_email,
        'is_lead', TRUE
      )
    );
  END IF;

  v_lead_name := COALESCE(NULLIF(btrim(v_manifest -> 0 ->> 'name'), ''), NULLIF(btrim(v_proposal.client_name), ''), 'Passageiro Titular');
  v_fingerprint := encode(
    extensions.digest(
      convert_to(p_store_id::TEXT || ':' || p_proposal_id::TEXT || ':' || v_proposal.snapshot_hash || ':' || p_actor_profile_id::TEXT || ':' || v_now::TEXT, 'UTF8'),
      'sha256'
    ),
    'hex'
  );
  v_idempotency_key := 'staff-direct:' || p_store_id::TEXT || ':' || p_proposal_id::TEXT || ':' || v_proposal.snapshot_hash;

  SELECT a.* INTO v_active
    FROM public.travel_proposal_acceptances AS a
   WHERE a.store_id = p_store_id
     AND a.proposal_id = p_proposal_id
     AND a.status = 'accepted'
   ORDER BY a.created_at DESC
   LIMIT 1
   FOR UPDATE;

  IF FOUND AND v_active.proposal_snapshot_hash = v_proposal.snapshot_hash THEN
    UPDATE public.travel_proposal_acceptances
       SET acceptance_fingerprint = COALESCE(acceptance_fingerprint, v_fingerprint),
           selected_option_id = v_selected_option_id,
           passenger_manifest = v_manifest,
           accepted_by_name = v_lead_name,
           accepted_by_email = v_proposal.client_email,
           accepted_at = v_now,
           evidence = COALESCE(evidence, '{}'::jsonb) || jsonb_build_object(
             'source', 'staff_admin_direct',
             'actor_profile_id', p_actor_profile_id,
             'reason', COALESCE(NULLIF(btrim(p_reason), ''), 'staff_admin_direct_issuance')
           )
     WHERE id = v_active.id
     RETURNING * INTO v_active;
  ELSE
    UPDATE public.travel_proposal_acceptances
       SET status = 'superseded'
     WHERE store_id = p_store_id
       AND proposal_id = p_proposal_id
       AND status = 'accepted';

    INSERT INTO public.travel_proposal_acceptances (
      store_id, proposal_id, budget_id, status, proposal_snapshot_hash,
      terms_version, accepted_by_name, accepted_by_email, accepted_at,
      acceptance_fingerprint, selected_option_id, passenger_manifest,
      idempotency_key, evidence
    ) VALUES (
      p_store_id, p_proposal_id, v_proposal.budget_id, 'accepted', v_proposal.snapshot_hash,
      'travel-v1', v_lead_name, v_proposal.client_email, v_now,
      v_fingerprint, v_selected_option_id, v_manifest,
      v_idempotency_key,
      jsonb_build_object(
        'source', 'staff_admin_direct',
        'actor_profile_id', p_actor_profile_id,
        'reason', COALESCE(NULLIF(btrim(p_reason), ''), 'staff_admin_direct_issuance')
      )
    ) RETURNING * INTO v_active;
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'acceptance_id', v_active.id,
    'snapshot_hash', v_proposal.snapshot_hash,
    'selected_option_id', v_selected_option_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_staff_travel_proposal_acceptance(UUID, UUID, UUID, TEXT, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_staff_travel_proposal_acceptance(UUID, UUID, UUID, TEXT, JSONB, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.get_public_travel_contract_by_token(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
SET row_security = off
AS $$
DECLARE
  v_contract public.contracts%ROWTYPE;
  v_version public.contract_versions%ROWTYPE;
  v_meta JSONB;
  v_store_id UUID;
  v_store public.stores%ROWTYPE;
BEGIN
  IF p_token IS NULL OR length(p_token) < 8 OR length(p_token) > 160 THEN
    RETURN NULL;
  END IF;

  SELECT c.* INTO v_contract
    FROM public.contracts AS c
   WHERE c.verification_code = p_token
     AND c.category IN ('tourism', 'tourism_package')
     AND c.status IN ('signing', 'completed')
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT cv.* INTO v_version
    FROM public.contract_versions AS cv
   WHERE cv.contract_id = v_contract.id
     AND cv.version_number = v_contract.current_version;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_meta := COALESCE(v_contract.metadata, '{}'::jsonb);
  BEGIN
    v_store_id := COALESCE(v_contract.store_id, NULLIF(v_meta ->> 'store_id', '')::UUID);
  EXCEPTION WHEN invalid_text_representation THEN
    v_store_id := NULL;
  END;

  IF v_store_id IS NOT NULL THEN
    SELECT s.* INTO v_store
      FROM public.stores AS s
     WHERE s.id = v_store_id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_contract.id,
    'store_id', v_store_id,
    'agency_name', COALESCE(v_store.name, v_meta ->> 'agency_name', ''),
    'agency_cnpj', v_store.cnpj,
    'agency_address', v_store.address,
    'agency_whatsapp', COALESCE(v_store.settings ->> 'whatsapp_phone', v_store.settings ->> 'phone', v_meta ->> 'agency_whatsapp'),
    'public_token', v_contract.verification_code,
    'proposal_id', v_meta ->> 'proposal_id',
    'contract_title', COALESCE(v_version.title, v_contract.title),
    'client_name', COALESCE(v_meta ->> 'client_name', ''),
    'client_document', COALESCE(v_meta ->> 'client_document', ''),
    'client_email', v_meta ->> 'client_email',
    'client_phone', COALESCE(v_meta ->> 'client_phone', ''),
    'client_address', v_meta ->> 'client_address',
    'passengers', CASE WHEN jsonb_typeof(v_meta -> 'passengers') = 'array' THEN v_meta -> 'passengers' ELSE '[]'::jsonb END,
    'destination', COALESCE(v_meta ->> 'destination', ''),
    'travel_start_date', v_meta ->> 'travel_start_date',
    'travel_end_date', v_meta ->> 'travel_end_date',
    'package_summary', COALESCE(v_meta ->> 'package_summary', ''),
    'total_value_cents', COALESCE(NULLIF(v_meta ->> 'total_value_cents', '')::BIGINT, 0),
    'payment_conditions', COALESCE(v_meta ->> 'payment_conditions', ''),
    'clauses', CASE WHEN jsonb_typeof(v_version.clauses) = 'array' THEN v_version.clauses ELSE '[]'::jsonb END,
    'signatures', CASE WHEN jsonb_typeof(v_meta -> 'signatures') = 'array' THEN v_meta -> 'signatures' ELSE '[]'::jsonb END,
    'status', v_contract.status,
    'signed_at', v_meta ->> 'signed_at',
    'content_hash', v_meta ->> 'content_hash',
    'certificate_serial', v_meta ->> 'certificate_serial',
    'pdf_url', v_meta ->> 'pdf_url',
    'created_at', v_contract.created_at,
    'updated_at', v_contract.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_travel_contract_by_token(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_travel_contract_by_token(TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
