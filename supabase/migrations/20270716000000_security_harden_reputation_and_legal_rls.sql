-- ============================================================================
-- MIGRATION: 20270716000000_security_harden_reputation_and_legal_rls.sql
-- Objetivo:
--   1. Fechar WITH CHECK (true) em public.reputation_interactions exigindo
--      usuario autenticado (auth.uid() IS NOT NULL), alinhando a politica ao
--      proprio nome "Membros autorizados inserem interacoes".
--   2. Remover politicas duplicadas/abertas WITH CHECK (true) de INSERT em
--      public.legal_terms_acceptances (escritores sao BFF getServerClient()
--      com service_role) e manter apenas insercao autenticada do proprio
--      usuario (auth.uid() IS NOT NULL AND (user_id IS NULL OR user_id = auth.uid())).
-- Idempotente e reversivel. Zero DROP destrutivo de tabela/coluna/funcao.
-- ============================================================================

-- 1. reputation_interactions
DROP POLICY IF EXISTS "Membros autorizados inserem interacoes" ON public.reputation_interactions;
CREATE POLICY "Membros autorizados inserem interacoes"
  ON public.reputation_interactions
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

-- 2. legal_terms_acceptances
DROP POLICY IF EXISTS "Anyone can insert legal acceptances" ON public.legal_terms_acceptances;
DROP POLICY IF EXISTS "Users insert legal acceptances" ON public.legal_terms_acceptances;
CREATE POLICY "Users insert legal acceptances"
  ON public.legal_terms_acceptances
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND (user_id IS NULL OR user_id = auth.uid()));

NOTIFY pgrst, 'reload schema';
