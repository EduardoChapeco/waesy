-- ==============================================================================
-- MIGRAÇÃO: SEGURANÇA MULTI-NÍVEL, QUARENTENA & EXTRAÇÃO DE MÍDIA NO E-MAIL
-- Data: 2026-12-01
-- Spec: SPEC-20261201-CORPORATE-EMAIL-SECURITY-HTML-AI
-- ==============================================================================

ALTER TABLE public.corporate_email_threads
  ADD COLUMN IF NOT EXISTS security_threat_level TEXT NOT NULL DEFAULT 'none'
    CHECK (security_threat_level IN ('none', 'low', 'medium', 'high', 'critical')),
  ADD COLUMN IF NOT EXISTS security_score INTEGER NOT NULL DEFAULT 100
    CHECK (security_score >= 0 AND security_score <= 100),
  ADD COLUMN IF NOT EXISTS security_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS is_quarantined BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS prompt_injection_detected BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS trackers_blocked_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.corporate_email_messages
  ADD COLUMN IF NOT EXISTS sanitized_html TEXT,
  ADD COLUMN IF NOT EXISTS extracted_text TEXT,
  ADD COLUMN IF NOT EXISTS security_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS trackers_blocked INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ai_extracted_media JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_corp_email_threads_quarantine
  ON public.corporate_email_threads (store_id, is_quarantined, security_threat_level)
  WHERE is_quarantined = true OR security_threat_level IN ('high', 'critical');
