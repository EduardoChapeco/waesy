-- ============================================================================
-- Migration: 20271226100000_hr_employee_hub_zero_trust_rls.sql
-- Spec: docs/specs/SPEC-20261226-EMPLOYEE-HUB-E2E-HARDENING.md
-- Governança: AGENTS.md B.4, B.8, B.31 & Supabase Postgres Best Practices
-- Endurece RLS nas 9 tabelas de RH (EMP-P0-05) sem remover dados existentes.
-- ============================================================================

-- 1. Habilitar FORCE ROW LEVEL SECURITY em todas as tabelas do Hub de RH
ALTER TABLE public.hr_departments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.hr_positions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.employees FORCE ROW LEVEL SECURITY;
ALTER TABLE public.employee_time_entries FORCE ROW LEVEL SECURITY;
ALTER TABLE public.employee_payslips FORCE ROW LEVEL SECURITY;
ALTER TABLE public.employee_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.employee_pins FORCE ROW LEVEL SECURITY;
ALTER TABLE public.employee_context_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.employee_pin_audit_logs FORCE ROW LEVEL SECURITY;

-- 2. Substituir policies permissivas (is_store_staff FOR ALL) por RBAC de gestão/RH/financeiro
DROP POLICY IF EXISTS staff_manage_hr_departments ON public.hr_departments;
CREATE POLICY hr_departments_manager_all ON public.hr_departments
  FOR ALL TO authenticated
  USING (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']))
  WITH CHECK (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']));

DROP POLICY IF EXISTS staff_manage_hr_positions ON public.hr_positions;
CREATE POLICY hr_positions_manager_all ON public.hr_positions
  FOR ALL TO authenticated
  USING (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']))
  WITH CHECK (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']));

DROP POLICY IF EXISTS staff_manage_employees ON public.employees;
CREATE POLICY employees_hr_manager_all ON public.employees
  FOR ALL TO authenticated
  USING (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']))
  WITH CHECK (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']));

DROP POLICY IF EXISTS staff_manage_time_entries ON public.employee_time_entries;
CREATE POLICY employee_time_entries_hr_manager_all ON public.employee_time_entries
  FOR ALL TO authenticated
  USING (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']))
  WITH CHECK (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']));

DROP POLICY IF EXISTS staff_manage_payslips ON public.employee_payslips;
CREATE POLICY employee_payslips_hr_manager_all ON public.employee_payslips
  FOR ALL TO authenticated
  USING (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']))
  WITH CHECK (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']));

DROP POLICY IF EXISTS staff_manage_employee_requests ON public.employee_requests;
CREATE POLICY employee_requests_hr_manager_all ON public.employee_requests
  FOR ALL TO authenticated
  USING (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']))
  WITH CHECK (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']));

DROP POLICY IF EXISTS staff_manage_employee_pins ON public.employee_pins;
CREATE POLICY employee_pins_hr_manager_all ON public.employee_pins
  FOR ALL TO authenticated
  USING (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh']))
  WITH CHECK (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh']));

DROP POLICY IF EXISTS staff_manage_context_sessions ON public.employee_context_sessions;
CREATE POLICY employee_context_sessions_hr_manager_all ON public.employee_context_sessions
  FOR ALL TO authenticated
  USING (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh']))
  WITH CHECK (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh']));

-- Audit log de PIN: estritamente append-only para leitura de gestores/RH
DROP POLICY IF EXISTS staff_manage_pin_audit_logs ON public.employee_pin_audit_logs;
CREATE POLICY employee_pin_audit_logs_hr_read ON public.employee_pin_audit_logs
  FOR SELECT TO authenticated
  USING (public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'rh']));

REVOKE UPDATE, DELETE ON public.employee_pin_audit_logs FROM anon, authenticated;
REVOKE ALL ON public.employee_pin_audit_logs FROM anon;
REVOKE ALL ON public.employee_pins FROM anon;
REVOKE ALL ON public.employee_payslips FROM anon;
REVOKE ALL ON public.employees FROM anon;

-- 3. Self-service do colaborador com checagem estrita de store_id + initPlan (SELECT auth.uid())
DROP POLICY IF EXISTS employee_read_own_record ON public.employees;
CREATE POLICY employee_read_own_record ON public.employees
  FOR SELECT TO authenticated
  USING (profile_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS employee_read_own_time_entries ON public.employee_time_entries;
CREATE POLICY employee_read_own_time_entries ON public.employee_time_entries
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_time_entries.employee_id
        AND e.store_id = employee_time_entries.store_id
        AND e.profile_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS employee_insert_own_time_entry ON public.employee_time_entries;
CREATE POLICY employee_insert_own_time_entry ON public.employee_time_entries
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_time_entries.employee_id
        AND e.store_id = employee_time_entries.store_id
        AND e.profile_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS employee_read_own_payslips ON public.employee_payslips;
CREATE POLICY employee_read_own_payslips ON public.employee_payslips
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_payslips.employee_id
        AND e.store_id = employee_payslips.store_id
        AND e.profile_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS employee_acknowledge_own_payslip ON public.employee_payslips;
CREATE POLICY employee_acknowledge_own_payslip ON public.employee_payslips
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_payslips.employee_id
        AND e.store_id = employee_payslips.store_id
        AND e.profile_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    status = 'acknowledged'
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_payslips.employee_id
        AND e.store_id = employee_payslips.store_id
        AND e.profile_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS employee_read_own_requests ON public.employee_requests;
CREATE POLICY employee_read_own_requests ON public.employee_requests
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_requests.employee_id
        AND e.store_id = employee_requests.store_id
        AND e.profile_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS employee_create_own_request ON public.employee_requests;
CREATE POLICY employee_create_own_request ON public.employee_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'pending'
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_requests.employee_id
        AND e.store_id = employee_requests.store_id
        AND e.profile_id = (SELECT auth.uid())
    )
  );

-- 4. Trigger de proteção contra adulteração salarial pelo próprio colaborador no aceite de holerite
CREATE OR REPLACE FUNCTION public.fn_guard_employee_payslip_self_ack()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND NOT public.has_workspace_role(OLD.store_id, ARRAY['owner', 'admin', 'manager', 'rh', 'finance']) THEN
    IF NEW.gross_salary_cents IS DISTINCT FROM OLD.gross_salary_cents
       OR NEW.net_salary_cents IS DISTINCT FROM OLD.net_salary_cents
       OR NEW.inss_discount_cents IS DISTINCT FROM OLD.inss_discount_cents
       OR NEW.irrf_discount_cents IS DISTINCT FROM OLD.irrf_discount_cents
       OR NEW.fgts_provision_cents IS DISTINCT FROM OLD.fgts_provision_cents
       OR NEW.bonus_additions_cents IS DISTINCT FROM OLD.bonus_additions_cents
       OR NEW.overtime_pay_cents IS DISTINCT FROM OLD.overtime_pay_cents
       OR NEW.other_discounts_cents IS DISTINCT FROM OLD.other_discounts_cents
       OR NEW.salary_breakdown IS DISTINCT FROM OLD.salary_breakdown
       OR NEW.reference_period IS DISTINCT FROM OLD.reference_period
       OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
       OR NEW.store_id IS DISTINCT FROM OLD.store_id THEN
      RAISE EXCEPTION 'Operação bloqueada: apenas RH/Gestão pode alterar valores do holerite.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_employee_payslip_self_ack ON public.employee_payslips;
CREATE TRIGGER trg_guard_employee_payslip_self_ack
  BEFORE UPDATE ON public.employee_payslips
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_guard_employee_payslip_self_ack();
