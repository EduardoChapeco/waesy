# Auditoria Forense AST — Inventário Real de Duplicação, Monólitos, Legado & Stack

- Gerado em: `2026-12-21T17:11:49.212Z`
- Total arquivos `src/` (não-teste): `2796` (`1,413,848` linhas; top 20 monólitos = `8%` do código)
- Reachable em runtime a partir de rotas/worker/app: `2557` | Inalcançáveis do runtime: `241`
- Classificação anti-perda de inalcançáveis: `192` dormentes úteis (**MANTER/CONECTAR**), `38` `@deprecated`/shims, `11` duplicados/substituídos candidatos a purga
- Quebras de import/re-export: `0` | Violações de camada: `26` | Armadilhas de redirect em rotas: `1`
- Clusters de funções clone AST: `38` | Helpers watchlisted repetidos: `0`
- Quarentena (`legacy_quarantine/`): `0` arquivos | Migrations: `760` (+ `271` referências em `supabase/reference-migrations/`)

## 1. Imports / Re-exports Quebrados

_Nenhum import/re-export quebrado detectado._

## 2. Rotas Pesadas com Redirect Incondicional e Acoplamento Invertido

| Rota | LOC | Importada por |
|---|---:|---|
| `src/routes/_store.entrar.tsx` | 143 | `src/routes/__tests__/m3-auth-contract.test.tsx`, `src/routeTree.gen.ts` |

## 3. Helpers Duplicados Confirmados (AST & Watchlist)

| Helper | Ocorrências | Arquivos |
|---|---:|---|

## 4. Top 20 Monólitos >= 800 LOC

| # | Arquivo | LOC | Funções | Maior Função | Branches | Hooks | `any` |
|---:|---|---:|---:|---:|---:|---:|---:|
| 1 | `src/components/tourism/crm/TourismPipeCardDossier.tsx` | 8413 | 2 | 8161 | 546 | 89 | 135 |
| 2 | `src/services/chat.functions.ts` | 8132 | 5 | 262 | 1006 | 0 | 395 |
| 3 | `src/components/atendimento/AtendimentoChatWorkspace.tsx` | 7960 | 2 | 7609 | 722 | 147 | 145 |
| 4 | `src/components/classifieds/creator/SpecializedClassifiedEditor.tsx` | 7708 | 1 | 7605 | 851 | 354 | 53 |
| 5 | `src/components/tourism/unified-proposal-workspace.tsx` | 7570 | 2 | 7315 | 682 | 92 | 211 |
| 6 | `src/services/travel-lifecycle.functions.ts` | 7304 | 8 | 88 | 747 | 0 | 320 |
| 7 | `src/services/crm.functions.ts` | 7079 | 9 | 203 | 713 | 0 | 252 |
| 8 | `src/services/travel-proposal.functions.ts` | 6427 | 40 | 389 | 802 | 0 | 165 |
| 9 | `src/components/builder/OmniEditor.tsx` | 6308 | 3 | 2930 | 263 | 55 | 124 |
| 10 | `src/components/tourism/studio/studio-sidebar-editor.tsx` | 5380 | 3 | 4816 | 319 | 17 | 70 |
| 11 | `src/lib/builder/omni-templates.ts` | 5024 | 4 | 198 | 6 | 0 | 0 |
| 12 | `src/services/builder.functions.ts` | 4535 | 4 | 418 | 314 | 0 | 103 |
| 13 | `src/services/mining.functions.ts` | 4291 | 2 | 113 | 263 | 0 | 33 |
| 14 | `src/services/classifieds.functions.ts` | 4232 | 3 | 459 | 322 | 0 | 59 |
| 15 | `src/services/marketplace-hub.functions.ts` | 4154 | 11 | 842 | 357 | 0 | 59 |
| 16 | `src/routes/workspace.turismo.viagens.$id.tsx` | 4021 | 2 | 3894 | 195 | 64 | 84 |
| 17 | `src/lib/niches/niche-ssot.ts` | 3879 | 16 | 930 | 61 | 0 | 6 |
| 18 | `src/services/events.functions.ts` | 3865 | 24 | 202 | 274 | 0 | 55 |
| 19 | `src/lib/routes.ts` | 3817 | 3 | 11 | 3 | 0 | 0 |
| 20 | `src/routes/_store.membro.$id.tsx` | 3706 | 12 | 2265 | 168 | 72 | 71 |

## 5. Arquivos `@deprecated` & Callers Reais

| Arquivo | Símbolos `@deprecated` | Callers Ativos | Ação Segura |
|---|---|---:|---|
| `src/lib/adapters.ts` | arquivo inteiro | 0 | Candidato imediato à purga após cross-check |
| `src/lib/ai/legacy-pipeline.ts` | `resolveAiPipelineSteps` | 0 | Candidato imediato à purga após cross-check |
| `src/lib/ai/openrouter.ts` | `callOpenRouter` | 0 | Candidato imediato à purga após cross-check |
| `src/types/omni-builder.ts` | arquivo inteiro | 41 | Migrar callers p/ canônico e remover |
| `src/lib/identity-core.ts` | `PLATFORM_ADMIN_ROLES` | 44 | Migrar callers p/ canônico e remover |

## 6. Inalcançáveis: Candidatos à Purga vs Dormentes Protegidos

### 6A. Candidatos à Purga / Shims / Substituídos (Top 40)

| Arquivo | LOC | Veredito | Motivo |
|---|---:|---|---|
| `src/components/admin/index.ts` | 4 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/builder/index.ts` | 8 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/chat/index.ts` | 13 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/commerce/delivery/index.ts` | 11 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/commerce/index.ts` | 10 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/community/index.ts` | 18 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/courier/index.ts` | 2 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/design-system/actions-family.tsx` | 165 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/design-system/design-system-header.tsx` | 65 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/design-system/forms-family.tsx` | 197 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/design-system/media-showcase-family.tsx` | 135 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/design-system/navigation-family.tsx` | 174 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/design-system/overlays-family.tsx` | 174 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/design-system/state-card.tsx` | 52 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/design-system/surfaces-family.tsx` | 197 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/design-system/viewports-family.tsx` | 138 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/documents/index.ts` | 7 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/eventos/index.ts` | 15 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/forms/index.ts` | 6 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/landing/index.ts` | 3 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/layout/index.ts` | 8 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/profile/index.ts` | 9 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/shell/index.ts` | 12 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/simlab/index.ts` | 3 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/social/index.ts` | 5 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/squads/index.ts` | 2 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/studio/index.ts` | 8 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/tourism/index.ts` | 10 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/ui/canonical/index.ts` | 15 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/ui/chart.tsx` | 332 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/ui/sidebar.tsx` | 740 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/widgets/index.ts` | 27 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/workspace/index.ts` | 19 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/config/route-registry.ts` | 25 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/design-system/ai/index.ts` | 5 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/lib/ad-engine/content-blocks/index.ts` | 8 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/lib/adapters.ts` | 6 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/lib/ai/index.ts` | 11 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/lib/ai/legacy-pipeline.ts` | 307 | `DEPRECATED_OR_SHIM` | Marcado com @deprecated e inalcançável em runtime |
| `src/lib/ai/openrouter.ts` | 54 | `DEPRECATED_OR_SHIM` | Marcado com @deprecated e inalcançável em runtime |

### 6B. Capacidades Dormentes Protegidas — NÃO Excluir sem Nativizar (Top 30)

| Arquivo | LOC | ServerFns | Tabelas/RPCs Únicas |
|---|---:|---:|---|
| `src/components/admin/admin-shell.tsx` | 688 | 0 | lógica isolada |
| `src/components/admin/builder/builder-canvas.tsx` | 270 | 0 | lógica isolada |
| `src/components/admin/builder/builder-floating-action-bar.tsx` | 114 | 0 | lógica isolada |
| `src/components/admin/services/service-bom-card.tsx` | 246 | 0 | lógica isolada |
| `src/components/admin/tenant-switcher.tsx` | 142 | 0 | lógica isolada |
| `src/components/admin/working-hours-editor.tsx` | 37 | 0 | lógica isolada |
| `src/components/builder/GiftCardCommerceBlocks.tsx` | 228 | 0 | lógica isolada |
| `src/components/classifieds/classified-basic-info-section.tsx` | 131 | 0 | lógica isolada |
| `src/components/classifieds/classified-editor-navigation.tsx` | 216 | 0 | lógica isolada |
| `src/components/classifieds/classified-pricing-lifecycle-section.tsx` | 291 | 0 | lógica isolada |
| `src/components/commerce/bottom-nav.tsx` | 13 | 0 | lógica isolada |
| `src/components/commerce/master-hero-cards.tsx` | 326 | 0 | lógica isolada |
| `src/components/commerce/master-squircle-hero.tsx` | 203 | 0 | lógica isolada |
| `src/components/commerce/post-theme-selector.tsx` | 75 | 0 | lógica isolada |
| `src/components/commerce/presentation-renderer.tsx` | 158 | 0 | lógica isolada |
| `src/components/commerce/public-header.tsx` | 197 | 0 | lógica isolada |
| `src/components/commerce/quick-create-modal.tsx` | 258 | 0 | lógica isolada |
| `src/components/commerce/return-modal.tsx` | 27 | 0 | lógica isolada |
| `src/components/commerce/slim-action-banner.tsx` | 181 | 0 | lógica isolada |
| `src/components/commerce/SupermarketCatalogGrid.tsx` | 271 | 0 | lógica isolada |
| `src/components/community/CommunitySpacesView.tsx` | 507 | 0 | lógica isolada |
| `src/components/community/post-creation-drawer.tsx` | 717 | 0 | lógica isolada |
| `src/components/courier/courier-earnings-panel.tsx` | 178 | 0 | lógica isolada |
| `src/components/courier/CourierDashboardHeader.tsx` | 303 | 0 | lógica isolada |
| `src/components/design-system/design-system-types.ts` | 8 | 0 | lógica isolada |
| `src/components/forms/field-group.tsx` | 46 | 0 | lógica isolada |
| `src/components/forms/form-error.tsx` | 38 | 0 | lógica isolada |
| `src/components/forms/form-row.tsx` | 42 | 0 | lógica isolada |
| `src/components/forms/schema-form-renderer.tsx` | 255 | 0 | lógica isolada |
| `src/components/home/CuratedVerticalRails.tsx` | 77 | 0 | lógica isolada |

## 7. `legacy_quarantine/` — Itens que Exigem Extração/Verificação Antes da Purga

| Arquivo em Quarentena | LOC | Tabelas/RPCs Não Presentes em Rotas Ativas |
|---|---:|---|

## 8. Stack, Higiene & Sobreposições (`package.json` / `tsconfig.json` / `eslint.config.js`)

- `tsconfig.json`: `noUnusedLocals=false`, `noUnusedParameters=false`
- `eslint.config.js`: `no-unused-vars=off (true)`, `no-explicit-any=warn (true)`, `rules-of-hooks=warn (true)`
- Dependências em `package.json` com `0` imports diretos em `src/`: `@tailwindcss/vite`, `@tanstack/router-plugin`, `@tiptap/pm`, `@types/canvas-confetti`, `@types/pg`, `framer-motion`, `postgres`, `tailwindcss`, `tw-animate-css`, `vite-tsconfig-paths`

| Grupo de Stack | Pacotes & Imports em `src/` |
|---|---|
| Postgres Drivers | `pg` (4 arq src / 35 scripts) vs `postgres` (0 arq src / 101 scripts) |
| Icon Libraries | `lucide-react` (1311 arq src / 9 scripts) vs `@phosphor-icons/react` (186 arq src / 2 scripts) |
| Client PDF/Rasterizers | `jspdf` (5 arq src / 2 scripts) vs `html2canvas` (1 arq src / 2 scripts) |
| Client Carousels/Sliders | `embla-carousel-react` (3 arq src / 1 scripts) vs `vaul` (4 arq src / 1 scripts) |