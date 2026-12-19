# Arquitetura Canônica e Fontes Únicas da Verdade (SSOT) — Waesy

| Domínio | Fonte Única da Verdade (SSOT) | Caminhos Legados / Concorrentes | Regra de Governança |
| :--- | :--- | :--- | :--- |
| Cálculo Financeiro de Propostas | `src/lib/tourism/pricing.ts` (`resolveProposalPricingSummary`) + `src/lib/tourism/proposal-payment-calc.ts` | Cálculos inline em templates / `hot-offer-sanitizer.ts` / `proposal-editorial-mapper.ts` | `pricing.total_price_cents` prevalece sobre soma parcial de `line_items`; PIX cap 50%, sem duplo desconto, fallback `?? 0` (B.33). |
| Normalização & Adapters de Proposta | `src/lib/tourism/adapters.ts` | `src/lib/adapters.ts` (legado) | Todos os templates e mappers consomem `@/lib/tourism/adapters`. Novos imports de `@/lib/adapters` proibidos por guardrail. |
| Dimensões de Artboard & Frame | `CANVAS_DIMENSIONS` (`src/components/tourism/studio/studio-frame.tsx`) + `@container` | `max-w-4xl` ad-hoc em rotas públicas / `sm:/md:/lg:` acoplados à viewport | 6 formatos canônicos (`a4-portrait`, `a4-landscape`, `story-916`, `presentation-169`, `letter-portrait`, `vertical-scroll`). |
| Pipeline de Exportação (PDF/PNG/HTML/DOC/Print) | `src/lib/pdf-export.ts` + `src/lib/canvas/html2canvas-safe.ts` + `src/lib/documents/document-export.ts` | `window.print()` sem preparo ou downgrade para resumo Markdown no `.doc` | Aguardar imagens + `document.fonts.ready` antes de medir; respeitar `[data-pdf-block]` e `.no-print`; sanitizar DOM no export. |
| Sanitização HTML Rico | `sanitizeRichDocumentHtml` (`src/lib/security/html-sanitizer.ts` / equivalente canônico) | Regex blacklist inline em `WaesyDocumentEditor.tsx` | Zero `<script>`, `<iframe>`, `on*=`, `javascript:`. |
| QR Code Offline | `generateQrCodeDataUri` (`@/lib/qr-code` via `uqr`) | `api.qrserver.com` externo | 100% offline SVG Data URI, zero vazamento de URL/token para terceiros. |
| Motor de Brindes & Campanhas | `src/lib/gifts/gift-eligibility-engine.ts` + `src/services/gift-campaigns.functions.ts` | N/A | Elegibilidade, faixas e estoque validados server-side com RLS `FORCE ROW LEVEL SECURITY`. |
| Storage Multi-Tenant | `src/services/storage.functions.ts` | Prefixos divergentes (`stores/${folder}` vs `${store_id}/`) | Padronizar resolução compatível com paths novos e históricos sem quebrar objetos já gravados. |
| Autenticação & Acesso BFF | `@/lib/server-access` (`requireStaff`, `assertStoreAccess`, `getServerIdentity`) + `@/lib/supabase` (`getServerClient`) | Imports incorretos (`@/lib/supabase-server`) | Validação Zod estrita + isolamento `store_id` obrigatório (B.25). |
