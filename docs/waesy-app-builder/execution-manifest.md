# Execution Manifest — Waesy App Builder End-to-End

- **base_commit:** `431260dcf199be6c3ce0b42289a0f8545b2d4f53`
- **branch:** `feat/apple-inputs-e2e-waves-dec667`
- **status:** `VERIFIED` (Ondas 0–15 implementadas nos contratos, migrations, anti-drift, testes e rastreabilidade; deploy em produção aguardando autorização explícita)

## Resumo de Ondas

| Onda | Escopo | Status | Migration | Evidência |
|---|---|---|---|---|
| **Onda 0** | Auditoria real, M00 SQL CHECK sync (77→88), script anti-drift, teste Vitest | `VERIFIED` | `supabase/migrations/20270904000000_branded_app_registry_check_sync.sql` | `check-branded-app-registry-drift.mjs` + `registry-sql-drift.test.ts` |
| **Onda 1** | Nós composicionais (`repeater`, `tabs`, `accordion`, `map_split`, `kpi_card`, `coupon_box`, `timeline`, `form_embed`, `calendar_picker`) e 6 novas `AppAction` | `VERIFIED` | `NONE` (extensões aditivas JSONB em `AppDocument v2`) | `app-document-compatibility.test.ts` (`3/3`) + `wave-01-canonical-model.test.ts` (`5/5`) + `wave-09-deep-unification-audit.test.tsx` (`7/7`) |
| **Onda 2** | CMS Dinâmico (`cms_collections`) como dataset (`cmsCollections`, 16) e `source_type = 'cms_collection'` (18) + `cms_collection_view` (89) | `VERIFIED` | `supabase/migrations/20270905000000_branded_app_cms_source.sql` | `cms-dataset.test.ts` (`4/4`) + `check-branded-app-registry-drift.mjs` (`89 === 89`, `18 === 18`, `6 === 6`) |
| **Onda 3** | Formulários polimórficos (`entity_form_bindings`) para produtos/serviços/turismo/eventos/classificados/cms_item com `FORCE RLS` e trigger tenant dos dois lados | `VERIFIED` | `supabase/migrations/20270906000000_entity_form_bindings_and_rls.sql` | `entity-form-bindings.test.ts` (`3/3`) |
| **Onda 4** | Design Packs (10 estilos seguros WCAG 2.2 AA), 4 roundness, 5 estilos de botão, 12 animações | `VERIFIED` | `NONE` | `design-packs.test.ts` (`3/3`, `passedAA: true` em todos os 10 packs) |
| **Onda 5** | Mapeamento 29/29 de `dynamic-sections` sem duplicar componentes | `VERIFIED` | `NONE` | `dynamic-section-coverage.test.ts` (`2/2`) |
| **Onda 6** | Chrome (`social_cover_actions`, `search_vertical_tabs`) e Navigation (`split_pill_with_fab`, `unread`, `reservations`) | `VERIFIED` | `NONE` | `chrome-navigation.test.ts` (`2/2`) |
| **Onda 7** | Discovery (`tinted_channel_rail`, `price_benchmark_meter` min 10 amostras, `offer_ribbon_countdown`) | `VERIFIED` | `supabase/migrations/20270907000000_branded_app_waves_5_to_8_sections.sql` | `discovery-pricing.test.ts` (`3/3`) + `check:app-drift` (`97 === 97`) |
| **Onda 8** | Fitness/Programas/Agenda/On-Demand (`schedule_capacity_list`, `calendar_dots_view`, `membership_pricing_cards`, `programs_challenges_grid`, `on_demand_video_library`) | `VERIFIED` | `supabase/migrations/20270907000000_branded_app_waves_5_to_8_sections.sql` | `fitness-programs.test.ts` (`3/3`) + `check:app-drift` (`97 === 97`) |
| **Onda 9** | Quick-Commerce (`quick_shopping_list`, `installment_radio_list`, cotação/parcelas em centavos) | `VERIFIED` | `supabase/migrations/20270908000000_branded_app_waves_9_to_14_sections.sql` | `quick-shopping-list.test.ts` (`2/2`) |
| **Onda 10** | Turismo/Mapas/Ranking (`map_split_results`, coords válidas, ranking explicável) | `VERIFIED` | `supabase/migrations/20270908000000_branded_app_waves_9_to_14_sections.sql` | `map-results.test.ts` (`2/2`) |
| **Onda 11** | Portais/Passes QR+PIN/Privacidade (`qr_pin_pass_card`, `evaluatePassRedemption`, máscara) | `VERIFIED` | `supabase/migrations/20270908000000_branded_app_waves_9_to_14_sections.sql` | `digital-pass.test.ts` (`2/2`) |
| **Onda 12** | Mídia/Bio/Cupons/Distribuição (`two_line_color_buttons`, `invite_code_qr_row`, `coupon_hero_copy`, `web_to_app_sms_qr`) | `VERIFIED` | `supabase/migrations/20270908000000_branded_app_waves_9_to_14_sections.sql` | `distribution-actions.test.ts` (`2/2`) |
| **Onda 13** | Studio Minimalista (overrides por seção, breakpoints, Mobile Tools, revisão otimista) | `VERIFIED` | `NONE` | `studio-breakpoints.test.ts` (`2/2`) |
| **Onda 14** | Copiloto IA (`ai_prompt_bar_footer`, validação de patch/revisão/chaves proibidas, progresso real) | `VERIFIED` | `supabase/migrations/20270908000000_branded_app_waves_9_to_14_sections.sql` | `ai-architecture-validation.test.ts` (`2/2`) |
| **Onda 15** | Rastreabilidade 82/82 (`reference-coverage.md`), anti-drift `106===106`, suíte completa `src/features/branded-app/__tests__/` | `VERIFIED` | `NONE` | `check:app-drift` + 15 suítes Vitest |

## Contagem Real Verificada no Checkout (Onda 0A)

| Item | Contagem Real |
|---|---:|
| `BRANDED_APP_SECTION_TYPE_LIST` | 88 |
| `store_page_sections_section_type_check` (antes de M00) | 77 |
| `store_page_sections_section_type_check` (após M00) | **88** |
| `BRANDED_APP_SOURCE_TYPE_LIST` | 17 |
| `BRANDED_APP_LAYOUT_MODE_LIST` | 6 |
| `src/components/commerce/dynamic-sections/*.tsx` | 70 (29 sem mapeamento 1:1 no registry) |
| `src/components/builder/blocks/*.tsx` (exceto testes) | 35 |
| Storage Buckets em migrations | 19 |
| Migrations até Onda 0 | `20270904000000_branded_app_registry_check_sync.sql` |

## Caminhos Canônicos Confirmados (E/R)

- Schema v2: `src/features/branded-app/model/app-document.schema.ts`
- Contratos de seção: `src/features/branded-app/model/registry-contracts.ts`
- Registry SSOT: `src/lib/branded-app-sections-registry.ts`
- Theme Engine: `src/features/branded-app/theme/theme-engine.ts`
- Runtime Scope: `src/features/branded-app/theme/AppThemeScope.tsx`
- Temas & Presets: `src/lib/branded-app-studio-themes.ts`
- Templates: `src/lib/branded-app-templates-library.ts`
- Runtime Renderer: `src/features/branded-app/runtime/AppDocumentRenderer.tsx`
- Chrome Header: `src/features/branded-app/runtime/chrome/AppChromeHeader.tsx`
- Bottom Nav: `src/components/branded-app/BrandedAppBottomNav.tsx`
- CMS Grid Block: `src/components/builder/blocks/CmsCollectionGridBlock.tsx`
- Migration histórica (read-only): `supabase/migrations/20270802000000_branded_app_native_sections_and_buckets.sql`
