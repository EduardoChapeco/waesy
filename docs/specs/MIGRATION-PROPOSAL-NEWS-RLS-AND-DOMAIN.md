# Proposta de Migration Aditiva — News Experience, Sponsors & Lead Forms RLS

> **Status:** `PROPOSTA PENDENTE DE APROVAÇÃO HUMANA` (NÃO aplicada em produção).
> **Objetivo:** Fechar os gaps de banco/RLS identificados na auditoria independente das 180 microfases (`MF001–MF120` / `CF001–CF060`) sem quebrar dados existentes.

## 1. Blindagem RLS de `public.sponsors` (P0)
- **Problema atual:** `supabase/migrations/20260922000001_press_consortium_and_sponsor_display_network.sql:32-33` mantém a policy `sponsors_magic_token_public_read` (`FOR SELECT USING (magic_token IS NOT NULL)`), expondo `magic_token`, `public_report_token`, `document_id`, `contact_email`, `contact_phone`, `whatsapp_number`, `internal_notes`, `investment_cents` via PostgREST anônimo.
- **SQL proposto (aditivo/reversível):**
```sql
DROP POLICY IF EXISTS "sponsors_magic_token_public_read" ON public.sponsors;

CREATE OR REPLACE VIEW public.v_public_sponsors
WITH (security_invoker = false) AS
SELECT
  id, store_id, name, logo_url, banner_url, video_url, website_url,
  cta_label, description, tier, active, sponsor_store_id, starts_at, ends_at,
  max_impressions_quota, max_clicks_quota, views_count, clicks_count,
  placements, creatives_by_placement, placement_priority, created_at
FROM public.sponsors
WHERE active = true;

GRANT SELECT ON public.v_public_sponsors TO anon, authenticated;
```
- **Observação:** relatórios via link mágico passam exclusivamente pelo BFF `getPublicSponsorReport` (`service_role`), já higienizado em B1.

## 2. Limpeza de Policies Legadas de `public.lead_form_submissions` (P1)
- **Problema atual:** `20261111000000_universal_lead_forms_engine.sql:212-227` deixou ativas `"Allow public insert lead_form_submissions"` (`WITH CHECK (true)`) e `"Allow store members to read and manage lead_form_submissions"` (`FOR ALL` incluindo `profile_id = auth.uid()`).
- **SQL proposto:**
```sql
DROP POLICY IF EXISTS "Allow public insert lead_form_submissions" ON public.lead_form_submissions;
DROP POLICY IF EXISTS "Allow store members to read and manage lead_form_submissions" ON public.lead_form_submissions;
```
- **Compatibilidade:** `submitPublicLeadForm` e `getPublicLeadFormBySlug` já usam `getServerClient()` (`service_role`).

## 3. Colunas Editoriais Aditivas em `public.news_articles` (P1)
*(Nota: `is_breaking` já existe em `20260828060000_mining_pipeline_and_content_factory.sql:84`.)*
```sql
ALTER TABLE public.news_articles
  ADD COLUMN IF NOT EXISTS seo_title TEXT,
  ADD COLUMN IF NOT EXISTS seo_description TEXT,
  ADD COLUMN IF NOT EXISTS canonical_url TEXT,
  ADD COLUMN IF NOT EXISTS cover_alt TEXT,
  ADD COLUMN IF NOT EXISTS cover_credit TEXT,
  ADD COLUMN IF NOT EXISTS cover_focal_x REAL DEFAULT 0.5,
  ADD COLUMN IF NOT EXISTS cover_focal_y REAL DEFAULT 0.5,
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;
```

## 4. Novas Tabelas de Domínio Editorial (P1/P2)
- `public.authors` (+ `news_articles.author_id UUID REFERENCES public.authors(id)`) com `FORCE ROW LEVEL SECURITY` scoped por `store_id`.
- `public.newsletter_subscribers` (com `consented_at`, `double_opt_in_token`, `unsubscribed_at`, índice único `(store_id, lower(email))`) + `FORCE RLS`.
- `public.newsletter_campaigns` + `FORCE RLS`.
- `public.liveblog_entries` (FK `article_id`, `store_id`, `content`, `published_at`) + `FORCE RLS`.

## 5. RPC Atômica de Visualização de Formulário & Telemetria Multi-Tenant (P1)
```sql
CREATE OR REPLACE FUNCTION public.increment_lead_form_views(p_form_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.lead_forms
     SET views_count = COALESCE(views_count, 0) + 1
   WHERE id = p_form_id AND status = 'active';
$$;
```
- **Verificação:** atualizar `record_editorial_ad_telemetry` para exigir `sponsors.store_id = p_store_id` antes de incrementar métricas.

## 6. Dry-Run & Rollback
- **Dry-run:** aplicar em branch/staging Supabase antes de produção, validar `getPublicSponsorReport`, `listPublicNewsSponsors`, `submitPublicLeadForm` e `news_articles` reads.
- **Rollback:** recriar policy anterior somente se necessário, remover view `v_public_sponsors` (colunas aditivas nullable não exigem drop destrutivo).
