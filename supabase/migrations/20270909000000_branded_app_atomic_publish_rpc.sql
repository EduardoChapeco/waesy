-- Migration: 20270909000000_branded_app_atomic_publish_rpc.sql
-- Onda 17 (V08): RPC atomica de incremento de cache_version com Compare-And-Swap (CAS)
-- para impedir lost updates e publicacoes concorrentes silenciosas em store_pwa_configs.
-- Forward-only, idempotente, autorizacao estrita.

BEGIN;

CREATE OR REPLACE FUNCTION public.bump_branded_app_cache_version_cas(
  p_store_id UUID,
  p_expected_version INT DEFAULT NULL
)
RETURNS TABLE (
  ok BOOLEAN,
  new_version INT,
  current_version INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_service_role BOOLEAN;
  v_current INT;
  v_updated INT;
BEGIN
  v_is_service_role := COALESCE(current_setting('request.jwt.claim.role', true), '') = 'service_role';

  IF NOT v_is_service_role THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Autenticacao obrigatoria.';
    END IF;
    IF NOT public.is_platform_admin() AND NOT public.is_store_staff(p_store_id) THEN
      RAISE EXCEPTION 'Acesso negado para a loja informada.';
    END IF;
  END IF;

  SELECT cache_version INTO v_current
  FROM public.store_pwa_configs
  WHERE store_id = p_store_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::INT, NULL::INT;
    RETURN;
  END IF;

  IF p_expected_version IS NOT NULL AND v_current <> p_expected_version THEN
    RETURN QUERY SELECT false, NULL::INT, v_current;
    RETURN;
  END IF;

  UPDATE public.store_pwa_configs
  SET cache_version = COALESCE(cache_version, 0) + 1,
      updated_at = now()
  WHERE store_id = p_store_id
  RETURNING cache_version INTO v_updated;

  RETURN QUERY SELECT true, v_updated, v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.bump_branded_app_cache_version_cas(UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bump_branded_app_cache_version_cas(UUID, INT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
