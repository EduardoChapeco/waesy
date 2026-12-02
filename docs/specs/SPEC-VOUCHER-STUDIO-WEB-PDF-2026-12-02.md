# SPEC-VOUCHER-STUDIO-WEB-PDF-2026-12-02

## 1. Contexto e Problema
- A rota pública `/voucher/$token` (`src/routes/_store.voucher.$token.tsx`) renderiza dentro do `AppShell` completo da plataforma Waesy (barra lateral de exploração, header global e botão Assessor), violando o isolamento de documento standalone.
- A visualização pública atual não oferece Página Web imersiva nem seleção de templates/layouts modernos, mídia/fotos editáveis ou personalização de marca.
- No Workspace (`/workspace/turismo/vouchers`), não existe rota de Studio dedicada (`/workspace/turismo/vouchers/$id`) em modo imersivo com canvas centralizado e painel editor na direita no padrão do Studio de Propostas.

## 2. Requisitos EARS
- **REQ-01 (Isolamento Público Standalone):** WHEN a user navigates to `/voucher/$token`, THE `AppShell` SHALL treat the route as `isStandalonePage` and render without Waesy storefront navigation chrome.
- **REQ-02 (Isolamento Imersivo no Workspace):** WHEN an agency staff member navigates to `/workspace/turismo/vouchers/$id`, THE `WorkspaceLayout` SHALL activate `isImmersiveEditor` and render the Voucher Studio full-screen without the Waesy workspace sidebar.
- **REQ-03 (Layout Canônico do Voucher Studio):** WHEN editing a voucher in `/workspace/turismo/vouchers/$id`, THE `VoucherStudio` SHALL display a top toolbar (`Lâmina PDF` | `Página Web`, Zoom/Viewport, Salvar, PNG, PDF, Link Público, WhatsApp), a centered preview frame (`StudioFrame` or responsive `VoucherWebShowcase`), and an information/design editor panel on the right side (mobile bottom sheet on `< 840px`).
- **REQ-04 (Edição Completa, Fotos e Templates):** WHEN editing in the right-side panel, THE staff user SHALL be able to edit destination, cover image, media gallery, travelers, flights, hotels (including photos), transfers, tours, day-by-day itinerary, emergency contacts, traveler rules, PDF template (`a4-boarding`, `editorial-clean`, `executive-dark`, `story-916`), and Web Showcase theme/layout/brand color.
- **REQ-05 (Página Web Digital + PDF Público):** WHEN a traveler opens `/voucher/$token`, THE public page SHALL render `VoucherWebShowcase` (with gallery, itinerary, flights, hotels, transfers, tours, rules, emergency contacts, QR Code) and allow switching to `Lâmina PDF` with PDF download and print.
- **REQ-06 (Vínculo com Viagem e Minhas Viagens):** WHEN a voucher is linked to a `tourism_trips` record, THE BFF SHALL synchronize `tourism_vouchers` with a stable `public_token` so the traveler accesses `/voucher/$token` directly from `/conta/viagens` (Minhas Viagens).

## 3. Arquivos no Escopo
- `src/components/shell/app-shell.tsx`
- `src/routes/workspace.tsx`
- `src/types/travel-vouchers.ts`
- `src/services/travel-vouchers.functions.ts`
- `src/services/travel-lifecycle.functions.ts`
- `src/components/tourism/vouchers/VoucherWebShowcase.tsx` (novo)
- `src/components/tourism/vouchers/VoucherCanvasRenderer.tsx` (novo)
- `src/components/tourism/vouchers/VoucherSidebarEditor.tsx` (novo)
- `src/routes/workspace.turismo.vouchers.$id.tsx` (novo)
- `src/routes/_store.voucher.$token.tsx`
- `src/routes/workspace.turismo.vouchers.index.tsx`
- `src/routes/workspace.turismo.viagens.$id.tsx`
- `src/routes/_store.conta.viagens.tsx`

## 4. Critérios de Aceite & Evidências
- `cmd /c npm run typecheck` com Exit Code 0.
- `cmd /c npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
- `cmd /c npx vitest run src/services/travel-public-voucher-projection.test.ts` aprovado.
