# Onda 7 — SPEC EARS & Proposta de Migration Aditiva: Draft vs Published Imutável e Isolamento Multi-Tenant

> **Aguardando confirmação explícita do proprietário antes de aplicar a migration SQL no banco.**

## Requisitos EARS
- **REQ-W7-01:** When a manager saves changes in the Studio, the system shall persist the canonical `AppDocument` strictly to the tenant's `draft` revision without altering the `published` snapshot served by `/app/$slug`.
- **REQ-W7-02:** When a manager clicks "Publicar", the server shall run full `validateAppDocumentIntegrity`, asset ownership checks, URL safety validation, and WCAG contrast verification, present a structured diff, and atomically commit an immutable snapshot + advance `published_revision_id` via PostgreSQL RPC.
- **REQ-W7-03:** When a manager triggers Rollback, the system shall point `published_revision_id` to a prior validated immutable revision belonging strictly to the same `store_id` without deleting revision history.
- **REQ-W7-04:** When two distinct tenants operate in the same browser, Service Worker caches (`waesy-app-runtime-<slug>`), `/app/preview/*` exclusions, and BFF queries shall remain strictly partitioned with zero cross-tenant leakage.

## Proposta de Migration Aditiva (Não destrutiva, reversível)
```sql
-- Tabela imutável de revisões do App Oficial por loja (tenant-scoped + FORCE RLS)
CREATE TABLE IF NOT EXISTS public.store_app_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  revision_number integer NOT NULL CHECK (revision_number > 0),
  status text NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
  document_json jsonb NOT NULL,
  checksum text NOT NULL,
  summary text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  UNIQUE (store_id, revision_number)
);

ALTER TABLE public.store_app_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_app_revisions FORCE ROW LEVEL SECURITY;

-- Ponteiros aditivos em store_pwa_configs (zero perda de colunas atuais)
ALTER TABLE public.store_pwa_configs
  ADD COLUMN IF NOT EXISTS draft_revision_id uuid REFERENCES public.store_app_revisions(id),
  ADD COLUMN IF NOT EXISTS published_revision_id uuid REFERENCES public.store_app_revisions(id);

-- RPC transacional atômica para publicação + rollback com controle otimista
-- (CREATE OR REPLACE FUNCTION public.publish_store_app_revision(...))
```

## Rollback Seguro
- Remover ponteiros (`draft_revision_id`, `published_revision_id`) e retornar leitura direta para `store_pwa_configs` + `store_page_sections` sem perda de nenhum dado comercial de produtos, reservas ou clientes.
