-- Migration: 20270916000000_forensic_e2e_security_atomic_publish_and_rls.sql
-- Correção forense end-to-end (forward-only, idempotente):
--   1. RPC transacional `public.branded_app_publish_atomic` com CAS em `cache_version`,
--      upsert de `store_pwa_configs`, sync de `stores` e substituição atômica de `store_page_sections`.
--   2. Hardening RLS de Storage (`cms-media`): remove políticas amplas legadas `cms_media_staff_*`
--      que permitiam sobrescrever `platform/*` e `brand/*`, restringindo escrita ao Admin Master
--      ou à pasta da própria loja (`stores/<store_id>/*`).
--   3. Hardening RLS multi-tenant de `lead_forms`, `lead_form_fields` e `lead_form_submissions`:
--      remove bypass onde `profiles.role = 'admin'` de loja tinha acesso global; restringe leitura
--      pública de `lead_form_fields` somente a formulários ativos.
--   4. Hardening RLS de leitura pública de `store_page_sections` exigindo `store_pwa_configs.is_published = true`
--      e remoção de políticas legadas permissivas em `marketplace_surfaces` / `marketplace_sections`.

BEGIN;

-- ============================================================================
-- 1. RPC Transacional Atômica de Publicação do Branded App (V08 / Onda 17)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.branded_app_publish_atomic(
  p_store_id UUID,
  p_expected_cache_version INT DEFAULT NULL,
  p_pwa_payload JSONB DEFAULT '{}'::JSONB,
  p_store_updates JSONB DEFAULT '{}'::JSONB,
  p_sections JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_service_role BOOLEAN;
  v_current_version INT;
  v_next_version INT;
  v_saved_pwa RECORD;
  v_keep_ids UUID[];
  v_sec JSONB;
  v_sec_id UUID;
  v_idx INT := 0;
  v_saved_sections JSONB := '[]'::JSONB;
  v_sec_row RECORD;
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

  -- Trava pessimista na configuração do App para Compare-And-Swap (CAS)
  SELECT cache_version INTO v_current_version
  FROM public.store_pwa_configs
  WHERE store_id = p_store_id
  FOR UPDATE;

  IF NOT FOUND THEN
    v_current_version := 0;
  END IF;

  IF p_expected_cache_version IS NOT NULL AND v_current_version <> p_expected_cache_version THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'REVISION_CONFLICT',
      'current_version', v_current_version
    );
  END IF;

  v_next_version := COALESCE(v_current_version, 0) + 1;

  INSERT INTO public.store_pwa_configs (
    store_id,
    app_name,
    short_name,
    description,
    template_id,
    is_app_enabled,
    is_published,
    theme_color,
    background_color,
    logo_square_url,
    icon_192_url,
    icon_512_url,
    maskable_icon_512_url,
    cover_url,
    splash_image_url,
    entry_animation,
    display_mode,
    orientation,
    start_url,
    custom_domain,
    custom_domain_status,
    omni_page_id,
    allow_customer_self_signup,
    city_targeting_enabled,
    navigation_tabs,
    niche_features,
    settings,
    cache_version,
    published_at,
    updated_at
  )
  VALUES (
    p_store_id,
    COALESCE(p_pwa_payload->>'app_name', 'App'),
    COALESCE(p_pwa_payload->>'short_name', 'App'),
    p_pwa_payload->>'description',
    COALESCE(p_pwa_payload->>'template_id', 'standard_catalog'),
    COALESCE((p_pwa_payload->>'is_app_enabled')::BOOLEAN, true),
    COALESCE((p_pwa_payload->>'is_published')::BOOLEAN, true),
    COALESCE(p_pwa_payload->>'theme_color', '#171717'),
    COALESCE(p_pwa_payload->>'background_color', '#ffffff'),
    p_pwa_payload->>'logo_square_url',
    p_pwa_payload->>'icon_192_url',
    p_pwa_payload->>'icon_512_url',
    p_pwa_payload->>'maskable_icon_512_url',
    p_pwa_payload->>'cover_url',
    p_pwa_payload->>'splash_image_url',
    COALESCE(p_pwa_payload->>'entry_animation', 'pulse'),
    COALESCE(p_pwa_payload->>'display_mode', 'standalone'),
    COALESCE(p_pwa_payload->>'orientation', 'portrait'),
    p_pwa_payload->>'start_url',
    p_pwa_payload->>'custom_domain',
    p_pwa_payload->>'custom_domain_status',
    CASE
      WHEN NULLIF(p_pwa_payload->>'omni_page_id', '') IS NOT NULL
      THEN (p_pwa_payload->>'omni_page_id')::UUID
      ELSE NULL
    END,
    COALESCE((p_pwa_payload->>'allow_customer_self_signup')::BOOLEAN, true),
    COALESCE((p_pwa_payload->>'city_targeting_enabled')::BOOLEAN, false),
    COALESCE(p_pwa_payload->'navigation_tabs', '[]'::JSONB),
    COALESCE(p_pwa_payload->'niche_features', '{}'::JSONB),
    COALESCE(p_pwa_payload->'settings', '{}'::JSONB),
    v_next_version,
    CASE
      WHEN COALESCE((p_pwa_payload->>'is_published')::BOOLEAN, true) THEN now()
      ELSE NULL
    END,
    now()
  )
  ON CONFLICT (store_id) DO UPDATE SET
    app_name = EXCLUDED.app_name,
    short_name = EXCLUDED.short_name,
    description = EXCLUDED.description,
    template_id = EXCLUDED.template_id,
    is_app_enabled = EXCLUDED.is_app_enabled,
    is_published = EXCLUDED.is_published,
    theme_color = EXCLUDED.theme_color,
    background_color = EXCLUDED.background_color,
    logo_square_url = EXCLUDED.logo_square_url,
    icon_192_url = EXCLUDED.icon_192_url,
    icon_512_url = EXCLUDED.icon_512_url,
    maskable_icon_512_url = EXCLUDED.maskable_icon_512_url,
    cover_url = EXCLUDED.cover_url,
    splash_image_url = EXCLUDED.splash_image_url,
    entry_animation = EXCLUDED.entry_animation,
    display_mode = EXCLUDED.display_mode,
    orientation = EXCLUDED.orientation,
    start_url = EXCLUDED.start_url,
    custom_domain = EXCLUDED.custom_domain,
    custom_domain_status = EXCLUDED.custom_domain_status,
    omni_page_id = EXCLUDED.omni_page_id,
    allow_customer_self_signup = EXCLUDED.allow_customer_self_signup,
    city_targeting_enabled = EXCLUDED.city_targeting_enabled,
    navigation_tabs = EXCLUDED.navigation_tabs,
    niche_features = EXCLUDED.niche_features,
    settings = EXCLUDED.settings,
    cache_version = v_next_version,
    published_at = EXCLUDED.published_at,
    updated_at = now()
  RETURNING * INTO v_saved_pwa;

  -- Sincronização atômica na tabela stores
  IF p_store_updates IS NOT NULL AND jsonb_typeof(p_store_updates) = 'object' THEN
    UPDATE public.stores
    SET
      logo_url = CASE WHEN p_store_updates ? 'logo_url' THEN p_store_updates->>'logo_url' ELSE logo_url END,
      banner_url = CASE WHEN p_store_updates ? 'banner_url' THEN p_store_updates->>'banner_url' ELSE banner_url END,
      custom_domain = CASE WHEN p_store_updates ? 'custom_domain' THEN p_store_updates->>'custom_domain' ELSE custom_domain END,
      settings = CASE WHEN p_store_updates ? 'settings' THEN p_store_updates->'settings' ELSE settings END,
      waesy_marketplace_enabled = CASE
        WHEN p_store_updates ? 'waesy_marketplace_enabled'
        THEN (p_store_updates->>'waesy_marketplace_enabled')::BOOLEAN
        ELSE waesy_marketplace_enabled
      END,
      publish_to_marketplace = CASE
        WHEN p_store_updates ? 'publish_to_marketplace'
        THEN (p_store_updates->>'publish_to_marketplace')::BOOLEAN
        ELSE publish_to_marketplace
      END,
      updated_at = now()
    WHERE id = p_store_id;
  END IF;

  -- Sincronização atômica de store_page_sections dentro da mesma transação
  IF p_sections IS NOT NULL AND jsonb_typeof(p_sections) = 'array' THEN
    SELECT COALESCE(array_agg((elem->>'id')::UUID), ARRAY[]::UUID[])
    INTO v_keep_ids
    FROM jsonb_array_elements(p_sections) AS elem
    WHERE (elem->>'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';

    IF array_length(v_keep_ids, 1) IS NOT NULL THEN
      DELETE FROM public.store_page_sections
      WHERE store_id = p_store_id
        AND NOT (id = ANY(v_keep_ids));
    ELSE
      DELETE FROM public.store_page_sections
      WHERE store_id = p_store_id;
    END IF;

    FOR v_sec IN SELECT * FROM jsonb_array_elements(p_sections)
    LOOP
      v_sec_id := NULL;
      IF (v_sec->>'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
        v_sec_id := (v_sec->>'id')::UUID;
      END IF;

      IF v_sec_id IS NOT NULL THEN
        UPDATE public.store_page_sections
        SET
          section_type = v_sec->>'section_type',
          section_order = COALESCE((v_sec->>'section_order')::INT, v_idx),
          title = v_sec->>'title',
          is_active = COALESCE((v_sec->>'is_active')::BOOLEAN, true),
          layout_mode = COALESCE(v_sec->>'layout_mode', 'carousel'),
          source_type = COALESCE(v_sec->>'source_type', 'products'),
          source_id = v_sec->>'source_id',
          tab_id = COALESCE(NULLIF(v_sec->>'tab_id', ''), 'home'),
          city_filter = v_sec->>'city_filter',
          items_limit = COALESCE((v_sec->>'items_limit')::INT, 12),
          config = COALESCE(v_sec->'config', '{}'::JSONB),
          updated_at = now()
        WHERE id = v_sec_id
          AND store_id = p_store_id
        RETURNING * INTO v_sec_row;

        IF NOT FOUND THEN
          INSERT INTO public.store_page_sections (
            store_id, section_type, section_order, title, is_active,
            layout_mode, source_type, source_id, tab_id, city_filter,
            items_limit, config, updated_at
          )
          VALUES (
            p_store_id,
            v_sec->>'section_type',
            COALESCE((v_sec->>'section_order')::INT, v_idx),
            v_sec->>'title',
            COALESCE((v_sec->>'is_active')::BOOLEAN, true),
            COALESCE(v_sec->>'layout_mode', 'carousel'),
            COALESCE(v_sec->>'source_type', 'products'),
            v_sec->>'source_id',
            COALESCE(NULLIF(v_sec->>'tab_id', ''), 'home'),
            v_sec->>'city_filter',
            COALESCE((v_sec->>'items_limit')::INT, 12),
            COALESCE(v_sec->'config', '{}'::JSONB),
            now()
          )
          RETURNING * INTO v_sec_row;
        END IF;
      ELSE
        INSERT INTO public.store_page_sections (
          store_id, section_type, section_order, title, is_active,
          layout_mode, source_type, source_id, tab_id, city_filter,
          items_limit, config, updated_at
        )
        VALUES (
          p_store_id,
          v_sec->>'section_type',
          COALESCE((v_sec->>'section_order')::INT, v_idx),
          v_sec->>'title',
          COALESCE((v_sec->>'is_active')::BOOLEAN, true),
          COALESCE(v_sec->>'layout_mode', 'carousel'),
          COALESCE(v_sec->>'source_type', 'products'),
          v_sec->>'source_id',
          COALESCE(NULLIF(v_sec->>'tab_id', ''), 'home'),
          v_sec->>'city_filter',
          COALESCE((v_sec->>'items_limit')::INT, 12),
          COALESCE(v_sec->'config', '{}'::JSONB),
          now()
        )
        RETURNING * INTO v_sec_row;
      END IF;

      v_saved_sections := v_saved_sections || jsonb_build_array(to_jsonb(v_sec_row));
      v_idx := v_idx + 1;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'cache_version', v_next_version,
    'app_config', to_jsonb(v_saved_pwa),
    'sections', v_saved_sections
  );
END;
$$;

REVOKE ALL ON FUNCTION public.branded_app_publish_atomic(UUID, INT, JSONB, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.branded_app_publish_atomic(UUID, INT, JSONB, JSONB, JSONB) TO authenticated, service_role;

-- ============================================================================
-- 2. Storage RLS Hardening: `cms-media` (erradicar overwrite cross-tenant/platform)
-- ============================================================================
DROP POLICY IF EXISTS "cms_media_staff_insert" ON storage.objects;
DROP POLICY IF EXISTS "cms_media_staff_update" ON storage.objects;
DROP POLICY IF EXISTS "cms_media_staff_delete" ON storage.objects;
DROP POLICY IF EXISTS "cms_media_scoped_insert" ON storage.objects;
DROP POLICY IF EXISTS "cms_media_scoped_update" ON storage.objects;
DROP POLICY IF EXISTS "cms_media_scoped_delete" ON storage.objects;

CREATE POLICY "cms_media_scoped_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'cms-media'
    AND (
      public.is_platform_admin()
      OR (
        (storage.foldername(name))[1] = 'stores'
        AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
        AND public.is_store_staff(((storage.foldername(name))[2])::UUID)
      )
    )
  );

CREATE POLICY "cms_media_scoped_update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'cms-media'
    AND (
      public.is_platform_admin()
      OR (
        (storage.foldername(name))[1] = 'stores'
        AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
        AND public.is_store_staff(((storage.foldername(name))[2])::UUID)
      )
    )
  )
  WITH CHECK (
    bucket_id = 'cms-media'
    AND (
      public.is_platform_admin()
      OR (
        (storage.foldername(name))[1] = 'stores'
        AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
        AND public.is_store_staff(((storage.foldername(name))[2])::UUID)
      )
    )
  );

CREATE POLICY "cms_media_scoped_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'cms-media'
    AND (
      public.is_platform_admin()
      OR (
        (storage.foldername(name))[1] = 'stores'
        AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
        AND public.is_store_staff(((storage.foldername(name))[2])::UUID)
      )
    )
  );

-- ============================================================================
-- 3. Multi-Tenant RLS Hardening: `lead_forms`, `lead_form_fields`, `lead_form_submissions`
-- ============================================================================
DROP POLICY IF EXISTS "lead_forms_store_staff_manage" ON public.lead_forms;
DROP POLICY IF EXISTS "lead_forms_tenant_manage" ON public.lead_forms;
CREATE POLICY "lead_forms_tenant_manage"
  ON public.lead_forms FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "lead_form_fields_store_staff_manage" ON public.lead_form_fields;
DROP POLICY IF EXISTS "lead_form_fields_public_read" ON public.lead_form_fields;
DROP POLICY IF EXISTS "lead_form_fields_tenant_manage" ON public.lead_form_fields;
DROP POLICY IF EXISTS "lead_form_fields_active_public_read" ON public.lead_form_fields;

CREATE POLICY "lead_form_fields_tenant_manage"
  ON public.lead_form_fields FOR ALL TO authenticated
  USING (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.lead_forms lf
      WHERE lf.id = lead_form_fields.form_id
        AND public.is_store_staff(lf.store_id)
    )
  )
  WITH CHECK (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.lead_forms lf
      WHERE lf.id = lead_form_fields.form_id
        AND public.is_store_staff(lf.store_id)
    )
  );

CREATE POLICY "lead_form_fields_active_public_read"
  ON public.lead_form_fields FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.lead_forms lf
      WHERE lf.id = lead_form_fields.form_id
        AND lf.status = 'active'
    )
  );

DROP POLICY IF EXISTS "lead_form_submissions_store_staff_read" ON public.lead_form_submissions;
DROP POLICY IF EXISTS "lead_form_submissions_store_staff_update" ON public.lead_form_submissions;
DROP POLICY IF EXISTS "lead_form_submissions_tenant_read" ON public.lead_form_submissions;
DROP POLICY IF EXISTS "lead_form_submissions_tenant_update" ON public.lead_form_submissions;

CREATE POLICY "lead_form_submissions_tenant_read"
  ON public.lead_form_submissions FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id) OR profile_id = auth.uid());

CREATE POLICY "lead_form_submissions_tenant_update"
  ON public.lead_form_submissions FOR UPDATE TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

-- ============================================================================
-- 4. Public Read Hardening: `store_page_sections` & `marketplace_*`
-- ============================================================================
DROP POLICY IF EXISTS "store_page_sections_public_read" ON public.store_page_sections;
DROP POLICY IF EXISTS "store_page_sections_public_active_read" ON public.store_page_sections;
DROP POLICY IF EXISTS "store_page_sections_published_public_read" ON public.store_page_sections;

CREATE POLICY "store_page_sections_published_public_read"
  ON public.store_page_sections FOR SELECT TO anon, authenticated
  USING (
    (
      is_active = true
      AND EXISTS (
        SELECT 1 FROM public.store_pwa_configs cfg
        WHERE cfg.store_id = store_page_sections.store_id
          AND cfg.is_published = true
      )
    )
    OR public.is_platform_admin()
    OR public.is_store_staff(store_id)
  );

DROP POLICY IF EXISTS "Public read for marketplace surfaces" ON public.marketplace_surfaces;
DROP POLICY IF EXISTS "Public read for marketplace sections" ON public.marketplace_sections;

NOTIFY pgrst, 'reload schema';

COMMIT;
