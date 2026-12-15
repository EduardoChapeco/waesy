# Waesy — Índice Canônico do Sistema para IAs (Token-Efficient SSOT)

> Leia este arquivo primeiro para economizar tokens. Evite varrer `docs/PROMPTS_HISTORICO_500_INTEGRA.md`, arquivos `.ini`/`.sty` ou relatórios `MASTER_*`/`AUDITORIA_*` históricos sem necessidade explícita.

## 1. Mapa de Camadas e Contratos
- **Rotas (TanStack Router):** `src/routes/` (`_store.*` público, `workspace.*` lojista/agência, `admin-master.*` plataforma, `api.*` REST/MCP/Webhooks).
- **BFF (Server Functions):** `src/services/*.functions.ts` e `*.server.ts` (único lugar permitido para `.from("tabela")` no Supabase).
- **Registries & MCP:** `src/registries/mcp-tool-registry.ts` + `src/registries/mcp-workspace-analytics-tools.ts` (**94 tools** via `getAllMcpTools()`).
- **Design Tokens & Regras:** `AGENTS.md`, `docs/design/DESIGN.md`, `docs/design/DESIGN-LINT.md`.

## 2. Descoberta Externa & Protocolos de IA
| Superfície | Caminho / Endpoint | Origem |
| :--- | :--- | :--- |
| LLM Index | `/llms.txt`, `/llms-full.txt` | `public/llms.txt`, `public/llms-full.txt` |
| Well-Known | `/.well-known/mcp.json`, `/.well-known/agent-instructions.md` | `public/.well-known/*` (excluído em `public/_routes.json`) |
| Discovery REST | `GET /api/v1/public/discovery` | `src/routes/api.v1.public.discovery.ts` |
| WebMCP & OpenAPI | `GET /api/webmcp.json`, `GET /api/openapi.json` | `src/routes/api.webmcp[.]json.ts`, `src/routes/api.openapi[.]json.ts` |
| MCP JSON-RPC 2.0 | `POST /api/mcp/v1/tools/call` | `src/routes/api.mcp.v1.tools.call.ts` |
| CLI Oficial | `node scripts/waesy-cli.mjs <status\|search\|mcp\|markdown\|audit>` | `scripts/waesy-cli.mjs` |

## 3. Fluxos Ponta a Ponta (UI → BFF → Persistência)
| Fluxo | UI / Rota | BFF (`src/services/`) | Tabelas / RPCs Principais |
| :--- | :--- | :--- | :--- |
| **Busca & Catálogo** | `_store.buscar.tsx`, `_store.explorar.tsx`, `_store.produto.$slug.tsx` | `search.functions.ts`, `faceted-search.functions.ts`, `catalog.functions.ts`, `product.functions.ts` | `products`, `product_variants`, `stores`, `classifieds`, `directory_listings` |
| **Carrinho & Checkout** | `_store.carrinho.tsx`, `_store.checkout.tsx`, `_store.pedido.$publicToken.confirmacao.tsx` | `cart.functions.ts`, `checkout.functions.ts`, `payment.functions.ts`, `payment-gateway.server.ts` | `carts`, `cart_items`, `orders`, `order_items`, `payments`, `process_checkout_transaction_v2` |
| **Webhooks Pagamento/Frete** | `api.webhooks.payments.ts`, `api.webhooks.pix.ts`, `api.webhooks.shipment.ts` | `multi-domain-payment-settlement.service.ts` | `process_marketplace_payment_webhook_atomic`, `proposals`, `receivables` |
| **Agendamentos & Turismo** | `_store.agendar.$id.tsx`, `_store.turismo.$id.tsx`, `_store.proposta.$token.tsx`, `_store.voucher.$token.tsx`, `viajante.$token.tsx` | `booking.functions.ts`, `tourism.functions.ts`, `travel-proposal.functions.ts`, `travel-vouchers.functions.ts`, `travel-lifecycle.functions.ts` | `booking_appointments`, `tourism_experiences`, `travel_proposals`, `travel_vouchers`, `tourism_trips`, `contracts` |
| **FAQ, Suporte & Moderação** | `_store.faq.tsx`, `_store.conta.suporte.tsx`, `workspace.suporte.tsx`, `reclamar.novo.tsx`, `admin-master.denuncias.tsx` | `catalog.functions.ts` (`getPublicFaqs`), `support-tickets.functions.ts`, `claim-intelligence.functions.ts`, `master.functions.ts` | `support_tickets`, `support_ticket_messages`, `operator_support_tickets`, `consumer_claims`, `moderation_reports` |

## 4. Builders, Editores e Geradores Ativos vs. Legados
- **Ativos:**
  - **Omni-Builder (Sites/Vitrines/Páginas/Biolink):** `workspace.builder.$documentId.editor.tsx` (`OmniEditor`) → `omni-builder.functions.ts` → `experience_documents` + `experience_versions` → `OmniPageRenderer`.
  - **Hub Office & Copilot:** `workspace.builder.index.tsx` (`WaesyStudioShell` TipTap) → `builder-copilot-bridge.ts` → `workspace_builder_documents`.
  - **Branded App / PWA:** `workspace.configuracoes.pwa.tsx` → `branded-app.functions.ts` → `app.$slug.tsx` / `app.preview.$slug.tsx`.
  - **Estúdio Gráfico:** `workspace.estudio.index.tsx` (`StudioCanvas`) → `studio.functions.ts` → `studio_projects`.
  - **Documentos Comerciais & Turismo:** Contratos (`workspace.contratos.$id.editor.tsx`), Orçamentos (`workspace.orcamentos.$id.editor.tsx`), Propostas (`workspace.turismo.propostas.$id.tsx`), Vouchers (`workspace.turismo.vouchers.$id.tsx`), Currículo (`_store.conta.curriculo.tsx`), E-mail (`workspace.atendimento.email.tsx`).
- **Legados / Órfãos (Não expandir):** `pages` / `page_sections` (`cms.functions.ts`), `link_in_bio` (`getLinkInBio`), `ai-builder-generator.ts`, `builder-exporter.ts`, `builder-canvas.tsx`, `universal-profile-editor.tsx`.
