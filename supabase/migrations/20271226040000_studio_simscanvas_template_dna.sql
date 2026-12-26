-- SimsCanvas Template DNA Engine (102+ normalized 0-100% templates in 15 families)
-- Keeps all 18 existing React components in src/components/social-templates/ untouched.
-- Stores template packs data-driven in Postgres to avoid bloating the Cloudflare Worker bundle.
BEGIN;

CREATE TABLE IF NOT EXISTS public.studio_template_families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_key text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  niche_tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  style_dna jsonb NOT NULL DEFAULT '{}'::jsonb,
  fields_dictionary text[] NOT NULL DEFAULT ARRAY[]::text[],
  visible_posts_count integer NOT NULL DEFAULT 0,
  source_pack_hash text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_template_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.studio_template_families(id) ON DELETE CASCADE,
  store_id uuid REFERENCES public.stores(id) ON DELETE CASCADE,
  variant_key text NOT NULL,
  name text NOT NULL,
  primary_text_structure text,
  aspect_ratio text NOT NULL DEFAULT '1:1' CHECK (aspect_ratio IN ('1:1', '4:5', '9:16', '16:9', 'a4_portrait', 'a4_landscape')),
  tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  layers_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  default_copy_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  preview_url text,
  content_hash text,
  is_public boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id, variant_key)
);

CREATE INDEX IF NOT EXISTS idx_studio_template_variants_family_active
  ON public.studio_template_variants (family_id, is_active, is_public);

CREATE INDEX IF NOT EXISTS idx_studio_template_variants_store
  ON public.studio_template_variants (store_id)
  WHERE store_id IS NOT NULL;

ALTER TABLE public.studio_template_families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_template_families FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_template_families FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.studio_template_families TO service_role;

ALTER TABLE public.studio_template_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_template_variants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_template_variants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.studio_template_variants TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
