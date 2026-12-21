-- ============================================================================
-- MIGRATION: 20270928000000_service_package_recurrences_fks.sql
-- Adiciona as foreign keys ausentes em public.service_package_recurrences para
-- habilitar joins PostgREST em listPackageRecurrences / getMyPackageRecurrences
-- (aba Assinaturas Mensais em /workspace/pacotes e /conta/pacotes).
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'service_package_recurrences_customer_pass_id_fkey'
  ) THEN
    ALTER TABLE public.service_package_recurrences
      ADD CONSTRAINT service_package_recurrences_customer_pass_id_fkey
      FOREIGN KEY (customer_pass_id) REFERENCES public.customer_service_passes(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'service_package_recurrences_package_id_fkey'
  ) THEN
    ALTER TABLE public.service_package_recurrences
      ADD CONSTRAINT service_package_recurrences_package_id_fkey
      FOREIGN KEY (package_id) REFERENCES public.service_packages(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'service_package_recurrences_customer_id_fkey'
  ) THEN
    ALTER TABLE public.service_package_recurrences
      ADD CONSTRAINT service_package_recurrences_customer_id_fkey
      FOREIGN KEY (customer_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'service_package_recurrences_store_id_fkey'
  ) THEN
    ALTER TABLE public.service_package_recurrences
      ADD CONSTRAINT service_package_recurrences_store_id_fkey
      FOREIGN KEY (store_id) REFERENCES public.stores(id) ON DELETE CASCADE;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
