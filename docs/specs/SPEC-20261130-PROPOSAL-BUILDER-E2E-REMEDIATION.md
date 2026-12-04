# SPEC-20261130-PROPOSAL-BUILDER-E2E-REMEDIATION

- **Data:** 2026-11-30
- **Escopo:** Auditoria e remediação ponta a ponta (UI, Exportação PDF/PNG/HTML/Word/Print, Publicação de Página Web, Persistência BFF/Supabase) do Builder/Editor de Propostas e Orçamentos.
- **Status:** Aprovada para execução atômica.

## 1. Requisitos em Sintaxe EARS

1. **Exportação PDF/PNG imune a Tailwind v4 e CORS (F1, F2):**
   - WHEN o usuário acionar exportação de PDF ou PNG em qualquer superfície de proposta (`Studio`, `Lista/QuickPreview`, `Modal WhatsApp`, `Página Pública`), THE SYSTEM SHALL inlinar e sanitizar folhas de estilo `<link rel="stylesheet">` e `<style>` substituindo funções de cor não suportadas (`oklch`, `oklab`, `color-mix`, `lab`, `lch`, `color(...)`) por `rgb`/`rgba`, neutralizar `transform` e `transition` CSS antes da medição, forçar `loading="eager"` + decodificação/conversão CORS segura de imagens no clone sem corromper o DOM vivo, e gerar o download sem exceções de parser CSS ou `SecurityError: Tainted Canvas`.
2. **Exportação independente da aba ativa e com orientação fiel (F2, F3, F8):**
   - WHEN o usuário acionar `PDF`, `PNG`, `HTML`, `Word (.doc)`, `Markdown (.md)` ou `Imprimir` estando na aba `Página Web` ou no `Modal WhatsApp`, THE SYSTEM SHALL garantir a montagem do canvas `#proposal-canvas` e carregamento das mídias antes da captura, detectar automaticamente orientação paisagem/retrato conforme o formato (`a4-portrait`, `a4-landscape`, `story-916`, `presentation-169`, `letter-portrait`), remover `transform`/`position: absolute` no clone HTML/Print e sanitizar o nome do arquivo.
3. **Salvamento confiável sem perda de dados ou race conditions (F4, F5, F7):**
   - WHEN o usuário editar qualquer campo no `StudioSidebarEditor` ou `ProposalWebPageBuilder` (incluindo `agency_logo_url`, `cover_image_url`, `destination_gallery_urls`, `web_page`, `pricing`, `flights`, `hotels`, `transfers`, `tours`, `cruises`, `rooms`, `options`, `valid_until`, `customer_id`), THE SYSTEM SHALL higienizar valores vazios/nulos, agregar patches com debounce e fila serializada, disponibilizar botão manual `Salvar` + indicador honesto de estado (`Alterações pendentes` / `Salvando...` / `Salvo` / `Erro ao salvar`), executar flush obrigatório antes de publicar/exportar, e persistir tanto em `travel_proposals` quanto em `proposal_web_pages` (com fallback em `quotes` para registros legados).
4. **Publicação de Página Web E2E com resiliência a schema drift (F5, F6, F8):**
   - WHEN o usuário salvar ou publicar a Página Web via `upsertProposalWebPage`, THE SYSTEM SHALL aceitar objetos opcionais nulos e URLs de até 2048 caracteres, persistir via `writeWithMissingColumnFallback` (com snapshot de preservação em `travel_proposals.custom_fields.web_page_snapshot` em caso de drift de colunas), e promover `travel_proposals.status` de `draft` para `sent` com `valid_until` futuro quando `is_published` e `publishProposal` estiverem ativos, retornando `proposalStatus`, `validUntil` e `snapshotHash` atualizados para a UI.
5. **Paridade da Página Pública, Card Headless e Editor de Orçamentos (F5, F8):**
   - WHILE um visitante visualiza `/proposta/$token` ou `/proposta/$token/card`, THE SYSTEM SHALL preservar parcelas até 36x em `publicPricing`, aceitar caminhos relativos seguros em `publicUrl`, evitar `.eq("proposal_snapshot_hash", null)`, sincronizar `localValidUntil`/`localSnapshotHash` e orientação PDF em `/proposta/$token`, renderizar campos canônicos no `/card` (`total_price_cents`, `travel_start_date`, `travel_end_date`, `includes`, `agency_name`), e hidratar corretamente `discount_cents` + menu de exportação no editor de orçamentos (`/workspace/orcamentos/$id/editor`).
6. **Hot Oferta Omnichannel Sheet 70%, Upload Real em Storage e Herança Canônica (F9):**
   - WHEN o usuário abrir o publicador de Hot Oferta no Studio de Propostas (`HotOfferPublisherDialog`), THE SYSTEM SHALL apresentar um `Sheet` canônico de até 70% da viewport (`size="70"`), sem cartões aninhados (`DL-31`), com campos `h-11`, previews visuais 9:16 e 1:1, upload de imagem via `cms-media` (`uploadStoreMedia` após recorte no `ImageCropperDialog` em vez de salvar `data:base64`), resolução consistente de `total_price_cents` e parcelas em `hot-offer-sanitizer.ts`, e geração de propostas herdadas com `canvas_format: "story-916"`, `template_theme: "dark-premium"`, `valid_until`, `snapshot_hash` e `writeWithMissingColumnFallback`.

## 2. Arquivos Autorizados no Escopo

- `src/lib/canvas/html2canvas-safe.ts`
- `src/lib/canvas/cors-safe-image.ts`
- `src/lib/pdf-export.ts`
- `src/lib/documents/document-export.ts`
- `src/lib/tourism/proposal-validation.ts`
- `src/lib/tourism/proposal-normalization.ts`
- `src/lib/tourism/proposal-security.ts`
- `src/lib/tourism/hot-offer-sanitizer.ts`
- `src/services/travel-proposal.functions.ts`
- `src/services/hot-offers.functions.ts`
- `src/routes/workspace.turismo.propostas.$id.tsx`
- `src/components/tourism/studio/proposal-web-page-builder.tsx`
- `src/components/tourism/studio/studio-sidebar-editor.tsx`
- `src/components/tourism/studio/proposal-canvas-renderer.tsx`
- `src/components/tourism/studio/proposal-web-showcase.tsx`
- `src/components/tourism/studio/proposal-share-whatsapp-modal.tsx`
- `src/components/tourism/studio/hot-offer-publisher-dialog.tsx`
- `src/components/tourism/proposals/TourismProposalsManager.tsx`
- `src/routes/_store.proposta.$token.tsx`
- `src/routes/_store.proposta.$token.card.tsx`
- `src/routes/workspace.orcamentos.$id.editor.tsx`
- Testes de regressão: `src/lib/canvas/html2canvas-safe.test.ts`

## 3. Critérios de Aceite & Evidência

- Sanitização de `<link rel="stylesheet">` e `<style>` contra `oklch`/`oklab`/`color-mix`/`color(...)`, neutralização de `transform`/`transition`, e mapa CORS sem mutação do DOM vivo.
- Serialização e flush garantidos em `workspace.turismo.propostas.$id.tsx`, upload em `cms-media`, promoção `draft -> sent` ao publicar Página Web, e Sheet `size="70"` em `hot-offer-publisher-dialog.tsx`.
- Verificação estrita final em lote único pelo usuário após término dos demais agentes concorrentes (`npm run typecheck`, `npm run build`, `vitest`, `node scripts/design-lint.mjs --ratchet`).
