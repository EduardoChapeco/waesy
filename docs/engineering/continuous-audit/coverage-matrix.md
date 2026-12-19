# Matriz de Cobertura — Auditoria Contínua Waesy

| Vertical / Módulo | Escopo Inventariado | Status Atual | Lote | Evidência / Testes |
| :--- | :--- | :--- | :--- | :--- |
| Propostas — 10 Templates + `blocks/UI.tsx` | 10/10 templates + `UI.tsx` | VERIFIED | 0 | `proposal-forensic-regressions.test.ts`, `design-lint` 0 |
| Propostas — Engine de Pricing, PIX & Parcelas (Zero-Fake) | `pricing.ts`, `payment-policy.ts`, `proposal-payment-calc.ts`, `hot-offer-sanitizer.ts`, `hot-offers.functions.ts`, `price-calculator.ts`, `TourismPipeCardDossier.tsx`, `app-hot-offer-detail-sheet.tsx`, `travel-ecosystem-engines.functions.ts`, `workspace.turismo.fornecedores.tsx` | VERIFIED | 0 + 1 + 2 | 42/42 testes em 7 suítes `vitest` |
| Propostas — Editorial Mapper & Web Showcase | `proposal-editorial-mapper.ts`, `editorial-showcase-view.tsx`, `travel-proposal.functions.ts` | VERIFIED | 1 | `lote1-continuous-audit-guardrails.test.ts` (7/7) |
| Propostas & Vouchers — Framing Público & Viagens | `CanvasArtboard` (`studio-frame.tsx`, `server-client-noop-shim.ts`), `_store.proposta.$token.tsx`, `_store.voucher.$token.tsx`, `workspace.turismo.viagens.$id.tsx` | VERIFIED | 1 | `lote1-continuous-audit-guardrails.test.ts` + `design-lint` 0 + `build` 0 |
| Exportação — PDF, PNG, HTML, DOC, Print | `pdf-export.ts`, `html2canvas-safe.ts`, `document-export.ts` | VERIFIED | 0 + 1 | `unified-document-studio.test.ts` (5/5) + `lote1-continuous-audit-guardrails.test.ts` |
| Contratos — Manifest, Viewers & BFF | `contract-audit-manifest.tsx`, `portal-contracts-widget.tsx`, `office-contract-viewer.tsx`, `contracts.functions.ts`, `travel-contract.functions.ts` | VERIFIED | 0 + 1 | `lote1-continuous-audit-guardrails.test.ts` + `design-lint` 0 + `build` 0 |
| Storage Multi-Tenant | `storage.functions.ts` (`getSignedMediaDownloadUrl`) | VERIFIED | 1 | `storage.functions.test.ts` (8/8) |
| Adapters Legados (`src/lib/adapters.ts`) | Deprecado + guardrail estático de 0 imports em `src/` | VERIFIED | 1 | `lote1-continuous-audit-guardrails.test.ts` |
| Brindes & Campanhas — Motor + Checkout Propostas | `gift-eligibility-engine.ts`, `gift-campaigns.functions.ts` (`getPublicProposalGiftPreview`, `allocatePublicProposalAcceptedGifts`), `TravelProposalCheckoutModal`, `_store.brinde.$claimToken.tsx`, `workspace.marketing.brindes.tsx` | VERIFIED | 0 + 2 | `gift-eligibility-engine.test.ts` (6/6) + `lote2-fallbacks-and-gifts-guardrails.test.ts` (5/5) |
| Cloudflare Worker SSR & Deploy Produção | `vite.config.ts`, `server-client-noop-shim.ts`, `dist/_worker.js/index.js` (`24.351 MiB`) | VERIFIED | 2 | Deploy `https://ab03a8e7.usewaesy.pages.dev` (Exit Code `0`) |
| Supabase Migrations & RLS (Primary `wlxapubsesiwtxzbuygt`) | `20270902000000`, `20270903000000` | VERIFIED | 0 | Consultas live em `pg_policies` / `pg_tables` |
