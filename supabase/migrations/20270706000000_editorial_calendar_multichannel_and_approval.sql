-- ==============================================================================
-- Migration: 20270706000000_editorial_calendar_multichannel_and_approval.sql
-- Calendário Editorial Multicanal, Pipeline Kanban, Aprovação com Comentários,
-- Mídia Ordenável, UTM/Campanhas, Vínculo Estúdio/Catálogo/Pipe/WhatsApp.
-- 100% Idempotente e Retrocompatível (IF NOT EXISTS) + RLS Estrita por store_id.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.editorial_calendar_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  caption TEXT,
  first_comment TEXT,
  hashtags TEXT[] NOT NULL DEFAULT '{}'::text[],
  post_type TEXT NOT NULL DEFAULT 'story',
  channels TEXT[] NOT NULL DEFAULT ARRAY['instagram_feed']::text[],
  media_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  editorial_stage TEXT NOT NULL DEFAULT 'scheduled',
  status TEXT NOT NULL DEFAULT 'scheduled',
  scheduled_for TIMESTAMPTZ NOT NULL,
  published_at TIMESTAMPTZ,
  seasonal_key TEXT,
  seasonal_label TEXT,
  campaign_name TEXT,
  target_url TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  linked_catalog_item_id UUID,
  linked_catalog_item_title TEXT,
  linked_studio_project_id UUID,
  linked_task_id UUID REFERENCES public.workspace_tasks(id) ON DELETE SET NULL,
  linked_whatsapp_campaign_id UUID REFERENCES public.whatsapp_campaigns(id) ON DELETE SET NULL,
  approval_comment TEXT,
  approved_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  approval_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  brand_dna_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  created_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Constraints nomeadas idempotentes
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_editorial_calendar_posts_type'
      AND conrelid = 'public.editorial_calendar_posts'::regclass
  ) THEN
    ALTER TABLE public.editorial_calendar_posts
      ADD CONSTRAINT chk_editorial_calendar_posts_type
      CHECK (post_type IN ('story', 'flyer', 'product_drop', 'ad_campaign'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_editorial_calendar_posts_stage'
      AND conrelid = 'public.editorial_calendar_posts'::regclass
  ) THEN
    ALTER TABLE public.editorial_calendar_posts
      ADD CONSTRAINT chk_editorial_calendar_posts_stage
      CHECK (editorial_stage IN ('idea', 'in_production', 'pending_approval', 'scheduled', 'published'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_editorial_calendar_posts_status'
      AND conrelid = 'public.editorial_calendar_posts'::regclass
  ) THEN
    ALTER TABLE public.editorial_calendar_posts
      ADD CONSTRAINT chk_editorial_calendar_posts_status
      CHECK (status IN ('draft', 'pending_approval', 'scheduled', 'published', 'failed', 'cancelled'));
  END IF;
END $$;

-- Índices compostos para consultas de calendário, Kanban, campanhas e RLS
CREATE INDEX IF NOT EXISTS idx_editorial_calendar_posts_store_schedule
  ON public.editorial_calendar_posts (store_id, scheduled_for DESC);

CREATE INDEX IF NOT EXISTS idx_editorial_calendar_posts_store_stage
  ON public.editorial_calendar_posts (store_id, editorial_stage, status);

CREATE INDEX IF NOT EXISTS idx_editorial_calendar_posts_store_campaign
  ON public.editorial_calendar_posts (store_id, campaign_name)
  WHERE campaign_name IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_editorial_calendar_posts_linked_task
  ON public.editorial_calendar_posts (linked_task_id)
  WHERE linked_task_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_editorial_calendar_posts_linked_wa_campaign
  ON public.editorial_calendar_posts (linked_whatsapp_campaign_id)
  WHERE linked_whatsapp_campaign_id IS NOT NULL;

-- Blindagem RLS multi-tenant estrita (FORCE RLS + SELECT auth.uid() otimizado)
ALTER TABLE public.editorial_calendar_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_calendar_posts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS editorial_calendar_posts_tenant_isolation ON public.editorial_calendar_posts;
CREATE POLICY editorial_calendar_posts_tenant_isolation
  ON public.editorial_calendar_posts
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = editorial_calendar_posts.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = editorial_calendar_posts.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  );

NOTIFY pgrst, 'reload schema';
