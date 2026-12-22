-- ==============================================================================
-- MIGRATION: 20270912020000_restore_rls_helper_execute_grants.sql
-- CAUSA RAIZ: 510+ erros em produção (catalog.getStoreCatalog -> HTTP 401 / 42501
--             "permission denied for function auth_user_store_ids").
-- SOLUÇÃO: Restaurar GRANT EXECUTE nas funções helper SECURITY DEFINER de RLS
--          (escopo seguro via auth.uid(), retornam vazio/false para anon).
-- ==============================================================================

DO $$
BEGIN
  IF to_regprocedure('public.auth_user_store_ids()') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.auth_user_store_ids() TO anon, authenticated, service_role;
  END IF;

  IF to_regprocedure('public.is_platform_admin()') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO anon, authenticated, service_role;
  END IF;

  IF to_regprocedure('public.is_store_member(uuid)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.is_store_member(uuid) TO anon, authenticated, service_role;
  END IF;

  IF to_regprocedure('public.is_trip_member_or_owner(uuid)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.is_trip_member_or_owner(uuid) TO authenticated, service_role;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
