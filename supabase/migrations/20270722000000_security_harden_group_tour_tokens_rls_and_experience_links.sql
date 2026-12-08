-- ==============================================================================
-- MIGRAÇÃO P0 DE SEGURANÇA & UNIFICAÇÃO RELACIONAL DE TURISMO (DEC-619)
-- ==============================================================================
-- 1. Revoga policies públicas amplas (`anon, authenticated`) em
--    `public.group_tour_passenger_tokens` que permitiam leitura/alteração de
--    PII (CPF, telefone, nascimento, contato de emergência) de todos os tokens
--    ativos via PostgREST direto sem filtro pelo valor do token.
--    O acesso público de preenchimento passa a ocorrer exclusivamente via BFF
--    (`group-tour-tokens.functions.ts` com `getServerClient()` filtrado por
--    `.eq("token", data.token)` e trava contra re-submissão após `completed`).
-- 2. Adiciona colunas relacionais canônicas `product_id` e `cruises` em
--    `public.tourism_experiences` para unificação Pacotes <-> Excursões.
-- ==============================================================================

-- 1. Blindagem RLS P0 em public.group_tour_passenger_tokens (Deny-by-Default para anon)
ALTER TABLE public.group_tour_passenger_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read passenger token by token value"
    ON public.group_tour_passenger_tokens;

DROP POLICY IF EXISTS "Public update passenger token by token value"
    ON public.group_tour_passenger_tokens;

REVOKE ALL ON TABLE public.group_tour_passenger_tokens FROM anon;

-- Garante política estrita de isolamento multi-tenant para equipe autenticada
DROP POLICY IF EXISTS "Workspace members manage tour passenger tokens"
    ON public.group_tour_passenger_tokens;

CREATE POLICY "Workspace members manage tour passenger tokens"
    ON public.group_tour_passenger_tokens
    FOR ALL
    TO authenticated
    USING (
        store_id IN (
            SELECT store_id
            FROM public.workspace_members
            WHERE profile_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1
            FROM public.profiles
            WHERE id = auth.uid()
              AND role IN ('admin', 'superadmin', 'platform_admin')
        )
    )
    WITH CHECK (
        store_id IN (
            SELECT store_id
            FROM public.workspace_members
            WHERE profile_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1
            FROM public.profiles
            WHERE id = auth.uid()
              AND role IN ('admin', 'superadmin', 'platform_admin')
        )
    );

-- 2. Unificação relacional segura em public.tourism_experiences
ALTER TABLE public.tourism_experiences
    ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES public.products(id) ON DELETE SET NULL;

ALTER TABLE public.tourism_experiences
    ADD COLUMN IF NOT EXISTS cruises JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_tourism_experiences_product_id
    ON public.tourism_experiences(product_id)
    WHERE product_id IS NOT NULL;

COMMENT ON COLUMN public.tourism_experiences.product_id IS
    'Vínculo relacional opcional entre excursão/grupo e produto do catálogo (public.products.id).';
COMMENT ON COLUMN public.tourism_experiences.cruises IS
    'Blocos estruturados de cruzeiros associados à experiência turística.';
