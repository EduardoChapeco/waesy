# Auditoria Forense AST — Inventário Real de Duplicação, Monólitos, Legado & Stack

- Gerado em: `2026-12-02T00:34:46.135Z`
- Total arquivos `src/` (não-teste): `2537` (`1,214,204` linhas; top 20 monólitos = `8.7%` do código)
- Reachable em runtime a partir de rotas/worker/app: `2270` | Inalcançáveis do runtime: `269`
- Classificação anti-perda de inalcançáveis: `223` dormentes úteis (**MANTER/CONECTAR**), `29` `@deprecated`/shims, `17` duplicados/substituídos candidatos a purga
- Quebras de import/re-export: `0` | Violações de camada: `44` | Armadilhas de redirect em rotas: `0`
- Clusters de funções clone AST: `20` | Helpers watchlisted repetidos: `2`
- Quarentena (`legacy_quarantine/`): `0` arquivos | Migrations: `699` (+ `271` referências em `supabase/reference-migrations/`)

## 1. Imports / Re-exports Quebrados

_Nenhum import/re-export quebrado detectado._

## 2. Rotas Pesadas com Redirect Incondicional e Acoplamento Invertido

_Nenhuma rota pesada com redirect incondicional._

## 3. Helpers Duplicados Confirmados (AST & Watchlist)

| Helper | Ocorrências | Arquivos |
|---|---:|---|
| `formatMoney` | 5 | `src/components/tourism/CommissionAwardReceiptModal.tsx`, `src/components/tourism/EmployeeCommercialProfilePanel.tsx`, `src/components/tourism/OperatorBillingPanel.tsx`, `src/lib/money.ts`, `src/routes/workspace.turismo.minhas-vendas.tsx` |
| `isUuid` | 3 | `src/lib/utils.ts`, `src/services/support-tickets.functions.ts`, `src/services/tasks.functions.ts` |

## 4. Top 20 Monólitos >= 800 LOC

| # | Arquivo | LOC | Funções | Maior Função | Branches | Hooks | `any` |
|---:|---|---:|---:|---:|---:|---:|---:|
| 1 | `src/components/tourism/crm/TourismPipeCardDossier.tsx` | 8104 | 2 | 7870 | 512 | 87 | 108 |
| 2 | `src/services/chat.functions.ts` | 8015 | 5 | 262 | 988 | 0 | 391 |
| 3 | `src/components/atendimento/AtendimentoChatWorkspace.tsx` | 7831 | 2 | 7488 | 713 | 145 | 138 |
| 4 | `src/components/classifieds/creator/SpecializedClassifiedEditor.tsx` | 7609 | 1 | 7512 | 840 | 353 | 51 |
| 5 | `src/services/crm.functions.ts` | 6745 | 9 | 203 | 665 | 0 | 241 |
| 6 | `src/components/builder/OmniEditor.tsx` | 6331 | 3 | 2955 | 262 | 55 | 122 |
| 7 | `src/components/tourism/unified-proposal-workspace.tsx` | 6251 | 2 | 6021 | 524 | 78 | 67 |
| 8 | `src/services/travel-proposal.functions.ts` | 5039 | 33 | 336 | 618 | 0 | 96 |
| 9 | `src/components/tourism/studio/studio-sidebar-editor.tsx` | 4926 | 3 | 4547 | 298 | 16 | 49 |
| 10 | `src/lib/builder/omni-templates.ts` | 4805 | 4 | 198 | 6 | 0 | 0 |
| 11 | `src/services/builder.functions.ts` | 4487 | 4 | 407 | 305 | 0 | 99 |
| 12 | `src/services/mining.functions.ts` | 4287 | 2 | 113 | 262 | 0 | 33 |
| 13 | `src/services/classifieds.functions.ts` | 4187 | 3 | 436 | 314 | 0 | 59 |
| 14 | `src/services/marketplace-hub.functions.ts` | 4054 | 11 | 777 | 343 | 0 | 55 |
| 15 | `src/services/ai-conversations.functions.ts` | 3865 | 20 | 968 | 302 | 0 | 47 |
| 16 | `src/lib/niches/niche-ssot.ts` | 3850 | 15 | 930 | 61 | 0 | 6 |
| 17 | `src/services/events.functions.ts` | 3818 | 24 | 202 | 270 | 0 | 55 |
| 18 | `src/lib/routes.ts` | 3817 | 3 | 11 | 3 | 0 | 0 |
| 19 | `src/registries/mcp-tool-registry.ts` | 3745 | 3 | 3 | 166 | 0 | 62 |
| 20 | `src/routes/_store.membro.$id.tsx` | 3692 | 12 | 2265 | 167 | 72 | 71 |

## 5. Arquivos `@deprecated` & Callers Reais

| Arquivo | Símbolos `@deprecated` | Callers Ativos | Ação Segura |
|---|---|---:|---|
| `src/lib/ai/openrouter.ts` | `callOpenRouter` | 2 | Migrar callers p/ canônico e remover |
| `src/services/ai-conversations.functions.ts` | `resolveAiPipelineSteps` | 10 | Migrar callers p/ canônico e remover |
| `src/lib/identity-core.ts` | `PLATFORM_ADMIN_ROLES` | 27 | Migrar callers p/ canônico e remover |
| `src/types/omni-builder.ts` | arquivo inteiro | 40 | Migrar callers p/ canônico e remover |

## 6. Inalcançáveis: Candidatos à Purga vs Dormentes Protegidos

### 6A. Candidatos à Purga / Shims / Substituídos (Top 40)

| Arquivo | LOC | Veredito | Motivo |
|---|---:|---|---|
| `src/components/ad-engine/editor/index.ts` | 12 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/admin/index.ts` | 4 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/builder/index.ts` | 8 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/chat/index.ts` | 13 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/commerce/ifood/index.ts` | 11 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/commerce/index.ts` | 10 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/community/index.ts` | 18 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/courier/index.ts` | 2 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/design-system/actions-family.tsx` | 165 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/design-system/design-system-header.tsx` | 65 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/design-system/ds4-showcase.tsx` | 692 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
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
| `src/components/landing/index.ts` | 6 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/layout/index.ts` | 8 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/office/contract-editor-sheet.tsx` | 699 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/profile/index.ts` | 9 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/shell/index.ts` | 12 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/simlab/index.ts` | 3 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/social/index.ts` | 5 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/squads/index.ts` | 2 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/studio/index.ts` | 8 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/tourism/index.ts` | 8 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/tourism/studio/StudioFormatPicker.tsx` | 74 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/tourism/studio/StudioTemplatePicker.tsx` | 111 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/tourism/studio/StudioToolbar.tsx` | 90 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/tourism/suppliers/supplier-autocomplete.tsx` | 112 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/ui/canonical/index.ts` | 15 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/ui/chart.tsx` | 332 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/ui/sidebar.tsx` | 739 | `CANDIDATE_DUPLICATE_OR_SUPERSEDED` | Símbolos/tabelas já cobertos por módulos canônicos ativos no runtime |
| `src/components/widgets/index.ts` | 27 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |
| `src/components/workspace/index.ts` | 19 | `DEPRECATED_OR_SHIM` | Arquivo apenas reexporta outro módulo (shim) |

### 6B. Capacidades Dormentes Protegidas — NÃO Excluir sem Nativizar (Top 30)

| Arquivo | LOC | ServerFns | Tabelas/RPCs Únicas |
|---|---:|---:|---|
| `src/components/ad-engine/editor/listing-full-editor.tsx` | 288 | 0 | lógica isolada |
| `src/components/ad-engine/editor/listing-precheck-dialog.tsx` | 252 | 0 | lógica isolada |
| `src/components/ad-engine/editor/listing-quick-editor.tsx` | 250 | 0 | lógica isolada |
| `src/components/ad-engine/editor/sections/listing-fiscal-section.tsx` | 166 | 0 | lógica isolada |
| `src/components/ad-engine/editor/sections/listing-media-section.tsx` | 223 | 0 | lógica isolada |
| `src/components/ad-engine/editor/sections/listing-modifiers-section.tsx` | 204 | 0 | lógica isolada |
| `src/components/ad-engine/editor/sections/listing-pricing-section.tsx` | 317 | 0 | lógica isolada |
| `src/components/ad-engine/editor/sections/listing-scope-section.tsx` | 301 | 0 | lógica isolada |
| `src/components/ad-engine/editor/sections/listing-template-selector.tsx` | 183 | 0 | lógica isolada |
| `src/components/ad-engine/editor/sections/listing-variants-section.tsx` | 290 | 0 | lógica isolada |
| `src/components/ad-engine/editor/unified-listing-editor.tsx` | 413 | 0 | lógica isolada |
| `src/components/ad-engine/preview/canonical-listing-preview-frame.tsx` | 224 | 0 | lógica isolada |
| `src/components/ad-engine/public/canonical-listing-view.tsx` | 801 | 0 | lógica isolada |
| `src/components/ad-engine/public/listing-empty-state.tsx` | 171 | 0 | lógica isolada |
| `src/components/admin/admin-shell.tsx` | 688 | 0 | lógica isolada |
| `src/components/admin/builder/builder-canvas.tsx` | 270 | 0 | lógica isolada |
| `src/components/admin/builder/builder-floating-action-bar.tsx` | 114 | 0 | lógica isolada |
| `src/components/admin/services/service-bom-card.tsx` | 246 | 0 | lógica isolada |
| `src/components/admin/tenant-switcher.tsx` | 139 | 0 | lógica isolada |
| `src/components/admin/working-hours-editor.tsx` | 37 | 0 | lógica isolada |
| `src/components/atendimento/ProspectingCsvCampaignPanel.tsx` | 253 | 0 | lógica isolada |
| `src/components/builder/GiftCardCommerceBlocks.tsx` | 228 | 0 | lógica isolada |
| `src/components/chat/TransferTicketDialog.tsx` | 183 | 0 | lógica isolada |
| `src/components/classifieds/ad-details.tsx` | 19 | 0 | lógica isolada |
| `src/components/classifieds/classified-basic-info-section.tsx` | 131 | 0 | lógica isolada |
| `src/components/classifieds/classified-editor-navigation.tsx` | 216 | 0 | lógica isolada |
| `src/components/classifieds/classified-pricing-lifecycle-section.tsx` | 291 | 0 | lógica isolada |
| `src/components/commerce/bottom-nav.tsx` | 13 | 0 | lógica isolada |
| `src/components/commerce/business-location-picker.tsx` | 796 | 0 | lógica isolada |
| `src/components/commerce/classified-form.tsx` | 285 | 0 | lógica isolada |

## 7. `legacy_quarantine/` — Itens que Exigem Extração/Verificação Antes da Purga

| Arquivo em Quarentena | LOC | Tabelas/RPCs Não Presentes em Rotas Ativas |
|---|---:|---|

## 8. Stack, Higiene & Sobreposições (`package.json` / `tsconfig.json` / `eslint.config.js`)

- `tsconfig.json`: `noUnusedLocals=false`, `noUnusedParameters=false`
- `eslint.config.js`: `no-unused-vars=off (true)`, `no-explicit-any=warn (true)`, `rules-of-hooks=warn (true)`
- Dependências em `package.json` com `0` imports diretos em `src/`: `@tailwindcss/vite`, `@tanstack/router-plugin`, `@tiptap/pm`, `@types/canvas-confetti`, `@types/pg`, `framer-motion`, `postgres`, `tailwindcss`, `tw-animate-css`, `vite-tsconfig-paths`

| Grupo de Stack | Pacotes & Imports em `src/` |
|---|---|
| Postgres Drivers | `pg` (4 arq src / 35 scripts) vs `postgres` (0 arq src / 100 scripts) |
| Icon Libraries | `lucide-react` (1208 arq src / 9 scripts) vs `@phosphor-icons/react` (174 arq src / 2 scripts) |
| Client PDF/Rasterizers | `jspdf` (5 arq src / 2 scripts) vs `html2canvas` (1 arq src / 2 scripts) |
| Client Carousels/Sliders | `embla-carousel-react` (3 arq src / 1 scripts) vs `vaul` (4 arq src / 1 scripts) |