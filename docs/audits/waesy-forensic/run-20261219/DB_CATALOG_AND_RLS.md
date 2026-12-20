# WAESY Forensic Audit — Catálogo DB, Federação & RLS (Ondas 30–32)

Introspecção **somente leitura** executada via Supabase Management API sobre os 3 nós da federação.

## 1. Paridade entre Nós da Federação

| Nó | Project Ref | Tabelas `public` | RLS Habilitado | `FORCE RLS` | Migrations Aplicadas |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `PRIMARY` | `wlxapubsesiwtxzbuygt` | `905` | `905` (100%) | `900` (99.4%) | `753` |
| `OFFLOAD` | `vnmqummmgvgyazglnoav` | `905` | `905` (100%) | `900` (99.4%) | `753` |
| `ARCHIVE` | `jfuebqmltksyznovhlwa` | `908` | `908` (100%) | `903` (99.4%) | `753` |

## 2. Achados Confirmados no Catálogo (`PRIMARY`)

| ID | Severidade | Achado | Evidência Real | Status |
| :--- | :---: | :--- | :--- | :--- |
| `F-002` | **P1** | `5` tabelas sem `FORCE ROW LEVEL SECURITY` | `corporate_travel_requests`, `service_package_items`, `store_commercial_channels`, `store_commercial_policies`, `store_team_members` | Migration local forward-only criada: `supabase/migrations/20270910000000_forensic_force_rls_and_invoker_views.sql` (**NÃO aplicada em produção**) |
| `F-003` | **P1** | `2` views `public` sem `security_invoker=true` | `v_public_employer_reviews` (`security_invoker=false`), `v_verified_marketplace_stores` (vazio) | Incluída em `20270910000000_forensic_force_rls_and_invoker_views.sql` (**NÃO aplicada em produção**) |
| `DB-OBS-01` | **P2** | `16` policies públicas de `INSERT` com `WITH CHECK (true)` | Todas em tabelas de captação pública de leads/waitlist/telemetria (`affiliate_clicks`, `directory_inquiries`, `job_applications`, `launch_leads`, `lead_form_submissions`, `portal_pro_waitlist`, `product_waitlist_entries`, `search_history`, `sponsor_ad_events`, `story_analytics_events`, `telemetry_logs`, `tourism_inquiries`, `travel_leads_qualification`, `user_behavior_events`, `whatsapp_lead_conversions`, `workspace_pro_waitlist`). `0` policies permissivas em `UPDATE`/`DELETE`/`ALL`. | Observação P2 para rate-limiting/anti-spam futuro |

## 3. Verificações Limpas (`PASS`)

- **Tabelas sem RLS:** `0` (`905/905` com `relrowsecurity = true`).
- **Funções `SECURITY DEFINER` sem `SET search_path`:** `0` (`537` funções auditadas).
- **Storage Buckets permitindo `image/svg+xml`:** `0` (`28` buckets auditados).
- **CHECK Constraints do Branded App & Forms:** `6/6` com `convalidated = true` (`entity_form_bindings_*` e `store_page_sections_*`).
