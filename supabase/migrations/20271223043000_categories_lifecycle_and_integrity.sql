-- Migration: 20271223040000_categories_lifecycle_and_integrity.sql
-- Permite status 'archived' em public.categories (usado pela UI em /workspace/catalogo/categorias)
-- e garante indice de ordenacao por loja/status/sort_order.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'categories'
      AND constraint_name = 'categories_status_check'
  ) THEN
    ALTER TABLE public.categories DROP CONSTRAINT categories_status_check;
  END IF;
END $$;

ALTER TABLE public.categories
  ADD CONSTRAINT categories_status_check
  CHECK (status IN ('active', 'inactive', 'archived'));

CREATE INDEX IF NOT EXISTS idx_categories_store_status_sort
  ON public.categories (store_id, status, sort_order);

CREATE INDEX IF NOT EXISTS idx_categories_parent_id
  ON public.categories (parent_id)
  WHERE parent_id IS NOT NULL;
