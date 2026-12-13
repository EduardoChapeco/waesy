-- 20270806000000_tourism_pilot_unit_policies_ingestion_dedupe_and_approvals.sql
-- Ondas 2, 3, 4 e 5 (SPEC-001):
-- 1) Deduplicacao composta por unidade/operadora/ID estavel em travel_document_ingestions
-- 2) Politicas operacionais versionadas por unidade (travel_unit_policies)
-- 3) Aprovacoes duraveis vinculadas por hash/expiracao no Copilot (copilot_action_approvals)
-- 4) Monitores de check-in ida/volta invalidaveis por reacomodacao (travel_flight_checkin_monitors)

ALTER TABLE IF EXISTS public.travel_document_ingestions
  ADD COLUMN IF NOT EXISTS unit_id text,
  ADD COLUMN IF NOT EXISTS stable_external_id text,
  ADD COLUMN IF NOT EXISTS field_evidence_json jsonb DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_travel_doc_ingestions_unit_operator_ext_kind
  ON public.travel_document_ingestions (
    store_id,
    coalesce(unit_id, 'default'),
    lower(coalesce(operator_code, 'generic')),
    stable_external_id,
    source_kind
  )
  WHERE stable_external_id IS NOT NULL AND extraction_status <> 'failed';

CREATE TABLE IF NOT EXISTS public.travel_unit_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  unit_id text NOT NULL,
  unit_label text NOT NULL,
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_to timestamptz,
  require_signed_contract_before_issuance boolean NOT NULL DEFAULT true,
  allow_tight_deadline_exception boolean NOT NULL DEFAULT false,
  default_origin_iata text,
  default_nights integer,
  policy_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_travel_unit_policies_store_unit_effective
  ON public.travel_unit_policies (store_id, unit_id, effective_from DESC);

ALTER TABLE public.travel_unit_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_unit_policies FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "travel_unit_policies_tenant_select" ON public.travel_unit_policies;
CREATE POLICY "travel_unit_policies_tenant_select"
  ON public.travel_unit_policies
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = travel_unit_policies.store_id
        AND wm.profile_id = auth.uid()
        AND wm.is_active = true
    )
  );

DROP POLICY IF EXISTS "travel_unit_policies_tenant_write" ON public.travel_unit_policies;
CREATE POLICY "travel_unit_policies_tenant_write"
  ON public.travel_unit_policies
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = travel_unit_policies.store_id
        AND wm.profile_id = auth.uid()
        AND wm.is_active = true
        AND wm.role IN ('owner', 'admin', 'manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = travel_unit_policies.store_id
        AND wm.profile_id = auth.uid()
        AND wm.is_active = true
        AND wm.role IN ('owner', 'admin', 'manager')
    )
  );

CREATE TABLE IF NOT EXISTS public.copilot_action_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  execution_id text NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  tool_name text NOT NULL,
  action_tier text NOT NULL CHECK (action_tier IN ('READ', 'DRAFT', 'WRITE', 'EXTERNAL_WRITE', 'FINANCIAL')),
  target_ref text NOT NULL,
  payload_sha256 text NOT NULL,
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'awaiting_approval'
    CHECK (status IN ('awaiting_approval', 'approved', 'rejected', 'expired', 'consumed', 'uncertain_outcome')),
  expires_at timestamptz NOT NULL,
  decided_by uuid REFERENCES auth.users(id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_copilot_action_approvals_store_status
  ON public.copilot_action_approvals (store_id, status, expires_at DESC);

ALTER TABLE public.copilot_action_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copilot_action_approvals FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "copilot_action_approvals_tenant_select" ON public.copilot_action_approvals;
CREATE POLICY "copilot_action_approvals_tenant_select"
  ON public.copilot_action_approvals
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = copilot_action_approvals.store_id
        AND wm.profile_id = auth.uid()
        AND wm.is_active = true
    )
  );

DROP POLICY IF EXISTS "copilot_action_approvals_tenant_write" ON public.copilot_action_approvals;
CREATE POLICY "copilot_action_approvals_tenant_write"
  ON public.copilot_action_approvals
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = copilot_action_approvals.store_id
        AND wm.profile_id = auth.uid()
        AND wm.is_active = true
        AND wm.role IN ('owner', 'admin', 'manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = copilot_action_approvals.store_id
        AND wm.profile_id = auth.uid()
        AND wm.is_active = true
        AND wm.role IN ('owner', 'admin', 'manager')
    )
  );

CREATE TABLE IF NOT EXISTS public.travel_flight_checkin_monitors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  trip_id uuid NOT NULL,
  segment_key text NOT NULL,
  airline_code text NOT NULL,
  flight_number text NOT NULL,
  departure_at_utc timestamptz NOT NULL,
  local_timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  status text NOT NULL DEFAULT 'pending_window'
    CHECK (status IN (
      'pending_window',
      'checked_already_done',
      'eligible_latam_auto',
      'requested_manual',
      'confirmed',
      'invalidated_by_reaccommodation'
    )),
  latam_auto_eligible boolean NOT NULL DEFAULT false,
  airline_evidence_ref text,
  invalidated_reason text,
  invalidated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, trip_id, segment_key)
);

CREATE INDEX IF NOT EXISTS idx_travel_checkin_monitors_store_trip
  ON public.travel_flight_checkin_monitors (store_id, trip_id, status);

ALTER TABLE public.travel_flight_checkin_monitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_flight_checkin_monitors FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "travel_flight_checkin_monitors_tenant_all" ON public.travel_flight_checkin_monitors;
CREATE POLICY "travel_flight_checkin_monitors_tenant_all"
  ON public.travel_flight_checkin_monitors
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = travel_flight_checkin_monitors.store_id
        AND wm.profile_id = auth.uid()
        AND wm.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = travel_flight_checkin_monitors.store_id
        AND wm.profile_id = auth.uid()
        AND wm.is_active = true
    )
  );
