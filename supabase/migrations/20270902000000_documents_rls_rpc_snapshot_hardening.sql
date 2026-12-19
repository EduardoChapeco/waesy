-- Migration: 20270902000000_documents_rls_rpc_snapshot_hardening.sql
-- Objetivo: Fechar os 4 achados residuais P0/P1 de RLS, RPC e snapshot identificados
-- na auditoria forense do ecossistema de documentos, propostas, vouchers e contratos.

-- 1. P0 RLS: Remover leitura pública indiscriminada (USING true) em travel_contract_signers
--    que expunha PII (full_name, cpf_cnpj, email, whatsapp, public_sign_token).
--    A leitura por token público ocorre exclusivamente via BFF service_role / RPC segura.
DROP POLICY IF EXISTS "travel_contract_signers_public_token" ON public.travel_contract_signers;

-- 2. P0 RLS: Restringir escrita em legal_documents apenas a administradores da plataforma
--    (antes permitia qualquer workspace_members com role IN ('owner', 'admin')).
DROP POLICY IF EXISTS "Admins can manage legal documents" ON public.legal_documents;
CREATE POLICY "Admins can manage legal documents" ON public.legal_documents
  FOR ALL
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- 3. P0 RPC Zero-Trust: Garantir que convert_accepted_travel_proposal valide auth.uid()
--    e posse de tenant (is_store_staff(store_id) ou is_platform_admin() ou service_role).
CREATE OR REPLACE FUNCTION public.convert_accepted_travel_proposal(
  p_proposal_id UUID,
  p_idempotency_key TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_proposal public.travel_proposals%ROWTYPE;
  v_acceptance public.travel_proposal_acceptances%ROWTYPE;
  v_sale public.travel_sales%ROWTYPE;
  v_trip_id UUID;
  v_voucher_id UUID;
  v_contract_id UUID;
  v_total BIGINT;
  v_meta JSONB;
  v_trip_number TEXT;
  v_voucher_token TEXT;
  v_contract_token TEXT;
  v_name TEXT;
  v_is_service_role BOOLEAN;
BEGIN
  v_is_service_role := COALESCE(current_setting('request.jwt.claim.role', true), '') = 'service_role';

  PERFORM pg_advisory_xact_lock(hashtext('travel-convert:' || p_proposal_id::TEXT));

  SELECT * INTO v_proposal FROM public.travel_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proposta não encontrada.'; END IF;

  IF NOT v_is_service_role THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Autenticação obrigatória para converter proposta.';
    END IF;
    IF NOT public.is_platform_admin() AND NOT public.is_store_staff(v_proposal.store_id) THEN
      RAISE EXCEPTION 'Acesso negado: usuário não pertence à loja da proposta.';
    END IF;
  END IF;

  SELECT * INTO v_sale FROM public.travel_sales WHERE proposal_id = p_proposal_id;
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'replayed', true, 'sale_id', v_sale.id, 'trip_id', v_sale.trip_id);
  END IF;

  SELECT * INTO v_acceptance FROM public.travel_proposal_acceptances
  WHERE proposal_id = p_proposal_id AND status = 'accepted';
  IF NOT FOUND THEN RAISE EXCEPTION 'A proposta precisa ter aceite válido antes da conversão.'; END IF;

  v_meta := COALESCE(v_proposal.pricing, '{}'::jsonb);
  v_total := GREATEST(COALESCE((v_meta->>'total_price_cents')::BIGINT, 0), 0);
  v_name := COALESCE(v_proposal.client_name, 'Passageiro Principal');
  v_trip_number := 'VIAGEM-' || to_char(now(), 'YYYY') || '-' || replace(left(gen_random_uuid()::TEXT, 13), '-', '');
  v_voucher_token := 'vch_' || encode(gen_random_bytes(18), 'hex');
  v_contract_token := 'ctr_' || encode(gen_random_bytes(18), 'hex');

  INSERT INTO public.tourism_trips (
    store_id, created_by_profile_id, source_proposal_id, trip_number, title, destination_city,
    travel_start_date, travel_end_date, adults_count, children_count, currency, total_cents,
    status, client_name, client_whatsapp, client_email, cover_image_url, flights, hotels,
    itinerary, includes, excludes, notes
  ) VALUES (
    v_proposal.store_id, auth.uid(), v_proposal.id, v_trip_number, v_proposal.title,
    v_proposal.destination_city, v_proposal.travel_start_date, v_proposal.travel_end_date,
    v_proposal.adults_count, v_proposal.children_count, COALESCE(v_meta->>'currency', 'BRL'),
    v_total, 'confirmed', v_name, v_proposal.client_whatsapp, v_proposal.client_email,
    v_proposal.hero_image_url, v_proposal.flights, v_proposal.hotels, v_proposal.itinerary,
    v_proposal.includes, v_proposal.excludes, array_to_string(v_proposal.important_notes, E'\n')
  ) RETURNING id INTO v_trip_id;

  INSERT INTO public.trip_passengers (trip_id, store_id, full_name, email, phone, is_lead_passenger)
  VALUES (v_trip_id, v_proposal.store_id, v_name, v_proposal.client_email, v_proposal.client_whatsapp, true);

  INSERT INTO public.travel_contracts (
    store_id, created_by_profile_id, proposal_id, trip_id, public_token, contract_title,
    client_name, client_document, client_email, client_phone, destination,
    travel_start_date, travel_end_date, package_summary, total_value_cents,
    payment_conditions, passengers, clauses, signatures, status
  ) VALUES (
    v_proposal.store_id, auth.uid(), v_proposal.id, v_trip_id, v_contract_token,
    'Contrato de Prestação de Serviços Turísticos: ' || v_proposal.destination_city,
    v_name, 'PENDENTE', v_proposal.client_email, v_proposal.client_whatsapp,
    v_proposal.destination_city, v_proposal.travel_start_date, v_proposal.travel_end_date,
    v_proposal.title, v_total, 'Condições conforme proposta aceita.',
    jsonb_build_array(jsonb_build_object('name', v_name)),
    jsonb_build_array(jsonb_build_object('title', 'Objeto', 'content', 'Intermediação dos serviços turísticos descritos na proposta aceita.')),
    '[]'::jsonb, 'draft'
  ) RETURNING id INTO v_contract_id;

  INSERT INTO public.tourism_vouchers (
    trip_id, store_id, public_token, voucher_code, voucher_type, template, destination,
    flights, hotels, passengers, observations
  ) VALUES (
    v_trip_id, v_proposal.store_id, v_voucher_token,
    'VOUCH-' || upper(replace(left(gen_random_uuid()::TEXT, 8), '-', '')),
    'general', 'a4-boarding', v_proposal.destination_city, v_proposal.flights,
    v_proposal.hotels, jsonb_build_array(jsonb_build_object('name', v_name)),
    'Voucher pendente de confirmação operacional dos fornecedores.'
  ) RETURNING id INTO v_voucher_id;

  INSERT INTO public.travel_sales (
    store_id, proposal_id, acceptance_id, budget_id, trip_id, status, currency, total_cents,
    idempotency_key, created_by_profile_id
  ) VALUES (
    v_proposal.store_id, v_proposal.id, v_acceptance.id, v_proposal.budget_id, v_trip_id,
    'confirmed', COALESCE(v_meta->>'currency', 'BRL'), v_total, p_idempotency_key, auth.uid()
  ) RETURNING * INTO v_sale;

  UPDATE public.travel_proposals
  SET canonical_status = 'converted', updated_at = now()
  WHERE id = v_proposal.id;

  INSERT INTO public.travel_timeline_events (
    store_id, proposal_id, budget_id, sale_id, trip_id, event_type, correlation_id, payload
  ) VALUES (
    v_proposal.store_id, v_proposal.id, v_proposal.budget_id, v_sale.id, v_trip_id,
    'proposal.converted_to_trip', p_idempotency_key,
    jsonb_build_object('acceptance_id', v_acceptance.id, 'contract_id', v_contract_id, 'voucher_id', v_voucher_id)
  );

  RETURN jsonb_build_object('success', true, 'replayed', false, 'sale_id', v_sale.id, 'trip_id', v_trip_id,
                            'trip_number', v_trip_number,
                            'contract_id', v_contract_id, 'voucher_id', v_voucher_id, 'voucher_token', v_voucher_token);
END;
$$;

REVOKE ALL ON FUNCTION public.convert_accepted_travel_proposal(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.convert_accepted_travel_proposal(UUID, TEXT) TO authenticated, service_role;

-- 4. P1 Integridade de Snapshot: Incluir arrays estendidos e URLs de mapa no hash
--    para que alterações em cruzeiros, ônibus, ingressos, seguros, carros, quartos
--    ou mapas invalidem aceites antigos da proposta.
CREATE OR REPLACE FUNCTION public.travel_proposal_snapshot_payload(p public.travel_proposals)
RETURNS JSONB
LANGUAGE SQL
IMMUTABLE
SET search_path = public, extensions
AS $$
  SELECT jsonb_build_object(
    'schema_version', 'travel-proposal-snapshot-v2',
    'title', p.title,
    'subtitle', p.subtitle,
    'destination_city', p.destination_city,
    'client_name', p.client_name,
    'travel_start_date', p.travel_start_date,
    'travel_end_date', p.travel_end_date,
    'adults_count', p.adults_count,
    'children_count', p.children_count,
    'canvas_format', p.canvas_format,
    'template_theme', p.template_theme,
    'hero_image_url', p.hero_image_url,
    'flights', COALESCE(p.flights, '[]'::jsonb),
    'hotels', COALESCE(p.hotels, '[]'::jsonb),
    'itinerary', COALESCE(p.itinerary, '[]'::jsonb),
    'transfers', COALESCE(p.transfers, '[]'::jsonb),
    'tours', COALESCE(p.tours, '[]'::jsonb),
    'bus_segments', COALESCE(to_jsonb(p)->'bus_segments', '[]'::jsonb),
    'cruises', COALESCE(to_jsonb(p)->'cruises', '[]'::jsonb),
    'tickets', COALESCE(to_jsonb(p)->'tickets', '[]'::jsonb),
    'insurances', COALESCE(to_jsonb(p)->'insurances', '[]'::jsonb),
    'car_rentals', COALESCE(to_jsonb(p)->'car_rentals', '[]'::jsonb),
    'rooms', COALESCE(to_jsonb(p)->'rooms', '[]'::jsonb),
    'map_image_url', to_jsonb(p)->'map_image_url',
    'captured_map_url', to_jsonb(p)->'captured_map_url',
    'pricing', COALESCE(p.pricing, '{}'::jsonb),
    'includes', to_jsonb(COALESCE(p.includes, ARRAY[]::TEXT[])),
    'excludes', to_jsonb(COALESCE(p.excludes, ARRAY[]::TEXT[])),
    'options', COALESCE(p.options, '[]'::jsonb),
    'valid_until', p.valid_until
  );
$$;
