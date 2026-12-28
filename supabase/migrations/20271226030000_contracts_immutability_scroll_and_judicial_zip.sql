-- Hard SQL Immutability Guard for Signed/Sealed Contracts + Behavioral Scroll Telemetry
-- Strictly additive: extends existing contract_audit_chain without removing any column or behavior.
BEGIN;

ALTER TABLE public.contract_audit_chain
  ADD COLUMN IF NOT EXISTS scroll_depth_pct integer CHECK (scroll_depth_pct IS NULL OR (scroll_depth_pct BETWEEN 0 AND 100)),
  ADD COLUMN IF NOT EXISTS time_on_doc_seconds integer CHECK (time_on_doc_seconds IS NULL OR time_on_doc_seconds >= 0),
  ADD COLUMN IF NOT EXISTS ip_hash text,
  ADD COLUMN IF NOT EXISTS user_agent text;

-- Append-only enforcement & FORCE RLS on forensic audit trail
ALTER TABLE public.contract_audit_chain ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contract_audit_chain FORCE ROW LEVEL SECURITY;
REVOKE UPDATE, DELETE ON public.contract_audit_chain FROM PUBLIC, anon, authenticated;

-- Block silent modification/deletion of legal content once a contract is sealed.
-- Any post-signature adjustment MUST be issued via public.contract_addendums.
CREATE OR REPLACE FUNCTION public.prevent_sealed_contract_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('sealed', 'completed') THEN
      RAISE EXCEPTION 'Contrato selado/concluido (%) e imutavel e nao pode ser excluido.', OLD.id;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status IN ('sealed', 'completed') THEN
    IF (to_jsonb(NEW) - 'updated_at' - 'metadata')
       IS DISTINCT FROM
       (to_jsonb(OLD) - 'updated_at' - 'metadata')
    THEN
      -- Allow controlled status transitions only to completed/cancelled
      IF NEW.status IS DISTINCT FROM OLD.status
         AND NEW.status IN ('completed', 'cancelled')
         AND (to_jsonb(NEW) - 'updated_at' - 'metadata' - 'status')
             IS NOT DISTINCT FROM
             (to_jsonb(OLD) - 'updated_at' - 'metadata' - 'status')
      THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'Contrato selado/concluido (%) e imutavel. Registre um adendo em contract_addendums.', OLD.id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_sealed_contract_mutation ON public.contracts;
CREATE TRIGGER trg_prevent_sealed_contract_mutation
  BEFORE UPDATE OR DELETE ON public.contracts
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_sealed_contract_mutation();

COMMIT;
NOTIFY pgrst, 'reload schema';
