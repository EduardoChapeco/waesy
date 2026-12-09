-- =============================================================================
-- Migration: 20270720000000_digital_magazine_paywall_and_news_templates.sql
-- Revista Digital Mensal, Paywall & Assinaturas de Leitores, e Templates
-- news_portal / digital_magazine no App Próprio (store_pwa_configs).
-- 100% Idempotente + FORCE ROW LEVEL SECURITY + Índices em FKs.
-- =============================================================================

BEGIN;

-- 1. Expandir constraint de template_id em store_pwa_configs
ALTER TABLE public.store_pwa_configs
  DROP CONSTRAINT IF EXISTS store_pwa_configs_template_id_check;

ALTER TABLE public.store_pwa_configs
  ADD CONSTRAINT store_pwa_configs_template_id_check
  CHECK (template_id IN (
    'standard_catalog',
    'tourism_cvc',
    'delivery_ifood',
    'events_sympla',
    'services_agenda',
    'ecommerce_retail',
    'news_portal',
    'digital_magazine'
  ));

-- 2. Edições da Revista Digital Mensal
CREATE TABLE IF NOT EXISTS public.magazine_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  edition_number INT NOT NULL DEFAULT 1,
  month INT NOT NULL CHECK (month >= 1 AND month <= 12),
  year INT NOT NULL CHECK (year >= 2020 AND year <= 2100),
  title TEXT NOT NULL,
  subtitle TEXT,
  slug TEXT NOT NULL,
  cover_image_url TEXT,
  editorial_letter TEXT,
  theme_preset TEXT NOT NULL DEFAULT 'classic_paper' CHECK (theme_preset IN ('classic_paper', 'modern_editorial', 'dark_ink', 'warm_cream')),
  is_subscribers_only BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  published_at TIMESTAMPTZ,
  created_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_magazine_issues_store_status
  ON public.magazine_issues (store_id, status, year DESC, month DESC);

-- 3. Matérias diagramadas dentro de cada edição da revista (N:N sem duplicar news_articles)
CREATE TABLE IF NOT EXISTS public.magazine_issue_articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id UUID NOT NULL REFERENCES public.magazine_issues(id) ON DELETE CASCADE,
  article_id UUID NOT NULL REFERENCES public.news_articles(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  section_name TEXT NOT NULL DEFAULT 'Reportagem',
  sort_order INT NOT NULL DEFAULT 0,
  layout_variant TEXT NOT NULL DEFAULT 'double_spread' CHECK (layout_variant IN ('cover_story', 'double_spread', 'column', 'brief', 'photo_essay')),
  custom_excerpt TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (issue_id, article_id)
);

CREATE INDEX IF NOT EXISTS idx_magazine_issue_articles_issue_order
  ON public.magazine_issue_articles (issue_id, sort_order ASC);

CREATE INDEX IF NOT EXISTS idx_magazine_issue_articles_article
  ON public.magazine_issue_articles (article_id);

CREATE INDEX IF NOT EXISTS idx_magazine_issue_articles_store
  ON public.magazine_issue_articles (store_id);

-- 4. Planos de Assinatura do Portal / Revista
CREATE TABLE IF NOT EXISTS public.news_subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  price_cents INT NOT NULL CHECK (price_cents >= 0),
  billing_interval TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_interval IN ('monthly', 'quarterly', 'annual')),
  benefits JSONB NOT NULL DEFAULT '[]'::jsonb,
  includes_digital_magazine BOOLEAN NOT NULL DEFAULT true,
  includes_portal_paywall BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_news_subscription_plans_store_active
  ON public.news_subscription_plans (store_id, is_active);

-- 5. Assinaturas de Leitores
CREATE TABLE IF NOT EXISTS public.news_reader_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.news_subscription_plans(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'past_due', 'cancelled', 'expired')),
  payment_method TEXT DEFAULT 'pix',
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_news_reader_subscriptions_user_store
  ON public.news_reader_subscriptions (user_id, store_id, status, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_news_reader_subscriptions_plan
  ON public.news_reader_subscriptions (plan_id);

-- 6. RLS Estrita (FORCE ROW LEVEL SECURITY)
ALTER TABLE public.magazine_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.magazine_issues FORCE ROW LEVEL SECURITY;

ALTER TABLE public.magazine_issue_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.magazine_issue_articles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.news_subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_subscription_plans FORCE ROW LEVEL SECURITY;

ALTER TABLE public.news_reader_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_reader_subscriptions FORCE ROW LEVEL SECURITY;

-- Leitura pública de edições publicadas
DROP POLICY IF EXISTS magazine_issues_public_read ON public.magazine_issues;
CREATE POLICY magazine_issues_public_read
  ON public.magazine_issues
  FOR SELECT
  TO anon, authenticated
  USING (status = 'published');

-- Gestão de edições pelo tenant
DROP POLICY IF EXISTS magazine_issues_tenant_manage ON public.magazine_issues;
CREATE POLICY magazine_issues_tenant_manage
  ON public.magazine_issues
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = magazine_issues.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = magazine_issues.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  );

-- Leitura pública dos itens de edições publicadas
DROP POLICY IF EXISTS magazine_issue_articles_public_read ON public.magazine_issue_articles;
CREATE POLICY magazine_issue_articles_public_read
  ON public.magazine_issue_articles
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.magazine_issues mi
      WHERE mi.id = magazine_issue_articles.issue_id
        AND mi.status = 'published'
    )
  );

-- Gestão dos itens pelo tenant
DROP POLICY IF EXISTS magazine_issue_articles_tenant_manage ON public.magazine_issue_articles;
CREATE POLICY magazine_issue_articles_tenant_manage
  ON public.magazine_issue_articles
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = magazine_issue_articles.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = magazine_issue_articles.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  );

-- Planos: leitura pública de planos ativos + gestão pelo tenant
DROP POLICY IF EXISTS news_subscription_plans_public_read ON public.news_subscription_plans;
CREATE POLICY news_subscription_plans_public_read
  ON public.news_subscription_plans
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS news_subscription_plans_tenant_manage ON public.news_subscription_plans;
CREATE POLICY news_subscription_plans_tenant_manage
  ON public.news_subscription_plans
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = news_subscription_plans.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = news_subscription_plans.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  );

-- Assinaturas de leitores: leitor vê/cria própria assinatura; tenant gerencia assinantes da sua loja
DROP POLICY IF EXISTS news_reader_subscriptions_reader_own ON public.news_reader_subscriptions;
CREATE POLICY news_reader_subscriptions_reader_own
  ON public.news_reader_subscriptions
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS news_reader_subscriptions_reader_insert ON public.news_reader_subscriptions;
CREATE POLICY news_reader_subscriptions_reader_insert
  ON public.news_reader_subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS news_reader_subscriptions_tenant_manage ON public.news_reader_subscriptions;
CREATE POLICY news_reader_subscriptions_tenant_manage
  ON public.news_reader_subscriptions
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = news_reader_subscriptions.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = news_reader_subscriptions.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
