# Security Matrix — Waesy App Builder

| Tabela / Bucket | RLS | FORCE RLS | Escrita | Leitura Pública | Notas |
|---|---|---|---|---|---|
| `public.store_pwa_configs` | `ON` | `ON` | Staff/Admin da loja | Apenas `is_published = true` ou `is_app_enabled = true` | SSOT do App |
| `public.store_page_sections` | `ON` | `ON` | Staff/Admin da loja | Apenas `is_active = true` | M00 sincronizou CHECK (88 tipos) |
| `public.store_app_client_tokens` | `ON` | `ON` | Escopo tenant | Negada (`anon`) | Sessões de portal |
| `public.store_promotional_flyers` | `ON` | `ON` | Staff/Admin da loja | Ativos/publicados | Encartes |
| `public.store_support_tickets` | `ON` | `ON` | Staff/Owner | Negada (`anon`) | Suporte |
| `public.cms_collections` | `ON` | `ON` | Staff/Admin da loja | Apenas `is_public = true` | CMS Dinâmico (Onda 2) |
| `public.cms_collection_fields` | `ON` | `ON` | Staff/Admin da loja | Apenas se coleção pública | Schema de colunas |
| `public.cms_collection_items` | `ON` | `ON` | Staff/Admin da loja | Apenas `status = 'published'` e dentro de `starts_at..ends_at` | Conteúdo |
| `public.lead_forms` | `ON` | `ON` | Staff/Admin da loja | Apenas `status = 'active'` | Formulários (Onda 3) |
| `public.lead_form_fields` | `ON` | `ON` | Staff/Admin da loja | Definições de forms ativos | Revisão RLS na Onda 3 |
| `public.lead_form_submissions` | `ON` | `ON` | Insert controlado / Staff | Negada (`anon`) | PII/CRM protegido |
| `storage.buckets (store-assets)` | — | — | Tenant folder (`store_id`) | Público (`20 MB`, sem SVG) | Mídia pública de app |

## Invariantes
- Nenhuma migration edita arquivos históricos.
- `image/svg+xml` bloqueado em `store-assets`.
- Nenhuma nova tabela criada sem `ENABLE + FORCE ROW LEVEL SECURITY` e `REVOKE ALL FROM anon, PUBLIC`.
