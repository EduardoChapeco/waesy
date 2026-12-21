-- ============================================================================
-- Migration: Waesy Forms 2.0 (Aditiva & Retrocompatível)
-- Adiciona seções dinâmicas, modo de exibição, mídia por campo, regras
-- condicionais, campos compostos, multi-roteamento, consentimento LGPD,
-- sincronização Meta Lead Ads e pontuação de leads (lead_score).
-- ============================================================================

ALTER TABLE public.lead_forms
  ADD COLUMN IF NOT EXISTS display_mode text NOT NULL DEFAULT 'step_wizard'
    CHECK (display_mode IN ('single_page', 'step_wizard', 'conversational')),
  ADD COLUMN IF NOT EXISTS sections_config jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS routing_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS submission_intent_mode text NOT NULL DEFAULT 'more_volume'
    CHECK (submission_intent_mode IN ('more_volume', 'higher_intent')),
  ADD COLUMN IF NOT EXISTS consent_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS meta_sync_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_template boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS template_category text;

ALTER TABLE public.lead_form_fields
  ADD COLUMN IF NOT EXISTS section_id text,
  ADD COLUMN IF NOT EXISTS media_url text,
  ADD COLUMN IF NOT EXISTS media_type text
    CHECK (media_type IS NULL OR media_type IN ('image', 'video')),
  ADD COLUMN IF NOT EXISTS visibility_rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS compound_config jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.lead_form_submissions
  ADD COLUMN IF NOT EXISTS lead_score integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS consent_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS routing_results jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Índice parcial para lookup rápido de meta_form_id vindo do webhook Meta Lead Ads
CREATE INDEX IF NOT EXISTS idx_lead_forms_meta_form_id
  ON public.lead_forms ((meta_sync_config->>'meta_form_id'))
  WHERE (meta_sync_config->>'meta_form_id') IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_lead_forms_templates
  ON public.lead_forms (store_id, is_template)
  WHERE is_template = true;

COMMENT ON COLUMN public.lead_forms.sections_config IS 'Configuração ordenada de seções/etapas com título, descrição, mídia e regras de visibilidade.';
COMMENT ON COLUMN public.lead_forms.routing_config IS 'Destinos múltiplos configurados pelo criador (CRM coluna Kanban, Task Inbox, Onboarding, Webhook, Lista Especial).';
COMMENT ON COLUMN public.lead_forms.consent_config IS 'Termo LGPD/disclaimer customizável versionado.';
COMMENT ON COLUMN public.lead_forms.meta_sync_config IS 'Mapeamento direto meta_form_id e evento CAPI.';
COMMENT ON COLUMN public.lead_form_submissions.lead_score IS 'Pontuação calculada no envio a partir das opções selecionadas.';
COMMENT ON COLUMN public.lead_form_submissions.routing_results IS 'Log estruturado dos destinos executados para a submissão.';
