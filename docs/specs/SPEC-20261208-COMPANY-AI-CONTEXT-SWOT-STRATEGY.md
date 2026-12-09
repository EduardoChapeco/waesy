# SPEC-20261208-COMPANY-AI-CONTEXT-SWOT-STRATEGY

## 1. Contexto e Objetivo
Unificar o contexto empresarial, setorial (21 nichos canônicos do SSOT), geográfico/IBGE, portfólio multi-nicho e inteligência competitiva regional em um motor determinístico server-side (`company-ai-context`), garantindo que todas as IAs de planejamento estratégico e marketing (`SWOT`, `BMC`, `Canvas Pecados`, `Briefing`, `Brand Kit`, `Brand DNA`, `Squad Content` e `Ads`) operem com dados reais da empresa cadastrada, endereço/região, catálogo multi-nicho e concorrentes locais sem alucinações ou vazamentos cross-tenant.

## 2. Requisitos em Sintaxe EARS

### R1 — Escopo Estratégico Nichado (`src/lib/ai/niche-strategic-scopes.ts`)
- **WHEN** um módulo de IA estratégico ou de marketing processar dados de uma loja, **THE SYSTEM SHALL** resolver o nicho canônico (`UnifiedNicheId`) via `resolveUnifiedNicheId` e aplicar o escopo setorial correspondente (`NicheStrategicScope`), incluindo eixos SWOT, lentes BMC, rótulos de catálogo, regras de conformidade editorial/regulatória e palavras-chave de diretório sem colisão por substring.
- **WHEN** o contexto for formatado para prompts de LLM via `formatCompanyAiContextForPrompt`, **THE SYSTEM SHALL** separar explicitamente fatos cadastrados de inferências (`Hipótese: `), escapar delimitadores XML e higienizar textos de fontes externas contra prompt injection.

### R2 — Motor Server-Side de Contexto Empresarial (`src/services/company-ai-context.server.ts` & `.functions.ts`)
- **WHEN** `buildCompanyAiContext({ storeId })` for executado para uma loja autorizada, **THE SYSTEM SHALL** agregar de forma resiliente:
  1. Dados cadastrais de `stores` (`name`, `description`, `address`, `city`, `state`, `zip_code`, `cnpj`, `ai_knowledge_base`, `enabled_modules`, `google_rating`/`google_review_count` quando `google_review_count > 0`).
  2. Portfólio multi-nicho real em `products`, `booking_services`, `tourism_experiences`, `classifieds` e `events`.
  3. Concorrentes monitorados (`market_competitors` + último `competitor_snapshots`).
  4. Concorrentes regionais da mesma cidade e nicho compatível (`directory_listings` e `stores` públicos com `publish_to_marketplace = true`, excluindo `targetStoreId` e sem expor dados privados de outro tenant).
  5. Indicadores IBGE (`getIbgeMarketIntelligence`) e último estudo de viabilidade (`market_viability_studies`).
  6. Memória estratégica prévia (`brand_dna_profiles`, `store_business_model_canvas`, `briefings`).
- **IF** uma consulta auxiliar falhar ou um mock parcial não implementar determinada tabela, **THE SYSTEM SHALL** degradar graciosamente a fonte auxiliar sem falhar a construção do contexto principal.
- **WHEN** `getCompanyAiContextSummary` ou `listStoreOfferingsUnified` for chamado via BFF, **THE SYSTEM SHALL** validar identidade e vínculo multi-tenant via `getServerIdentity()` e `assertStoreAccess()`.

### R3 — Refatoração dos Serviços BFF de IA
- **WHEN** `generateAiSwotAnalysis` for acionado, **THE SYSTEM SHALL** consumir `buildCompanyAiContext`, aplicar `STRATEGIC_FRAMEWORKS.swot` e a lente do nicho, suportar `mode` (`replace` | `complement`), `targetQuadrant` (`all` | quadrante específico) e `focusInstruction` opcional, preservar quadrantes não selecionados e deduplicar em modo complementar, mantendo `confidence: null` e `analysis_status: "ai_generated_draft"`.
- **WHEN** `generateAiBmcFromStore` ou `getStoreBmc` for acionado, **THE SYSTEM SHALL** preservar `evidence` em `normalizeBlock`, consumir o contexto completo e suportar `mode` (`replace` | `complement`) e `focusInstruction`.
- **WHEN** `listStoreProductsQuickLogic` e `generateSevenSinCopyLogic` forem acionados, **THE SYSTEM SHALL** listar ofertas de todas as 5 tabelas de catálogo do workspace e injetar empresa, nicho, região e diretrizes de Brand DNA na geração sem inventar preços, descontos ou garantias.
- **WHEN** `generateBrandBriefingWithAI` e `generateBrandKitWithAI` forem acionados, **THE SYSTEM SHALL** consultar o contexto empresarial completo e as colunas JSONB reais de `briefings`, retornando chaves exatamente compatíveis com a UI (`brand_dna`, `tagline`, `tone_of_voice`, `target_audience`, `brand_personality`, `main_differentials`, `value_proposition`, `content_pillars`, `keywords`, `avoid_topics`).
- **WHEN** `extractBrandDnaWithAiLogic`, `executeOrchestrateMarketingPost` e `generateAiAdCreative` forem acionados, **THE SYSTEM SHALL** enriquecer defensivamente seus prompts com o contexto empresarial, escopo nichado e localização.

### R4 — Interface e Experiência do Usuário
- **WHEN** o usuário abrir `/workspace/marketing/swot`, `/workspace/marketing/canvas-bmc`, `/workspace/marketing/canvas-pecados` ou `/workspace/marketing/briefing`, **THE SYSTEM SHALL** exibir o painel expansível `CompanyAiContextBar` demonstrando as fontes reais carregadas pela IA, prontidão do contexto e atalhos diretos para preencher lacunas cadastrais.
- **WHEN** o usuário operar a Matriz SWOT (`/workspace/marketing/swot`), **THE SYSTEM SHALL** oferecer geração global ou por quadrante individual, escolha entre `Complementar` e `Substituir`, foco estratégico opcional, edição inline de itens, distinção visual de hipóteses (`Hipótese:`), skeletons durante geração, exportação/cópia em Markdown, alvos de toque acessíveis no mobile (`>= 44px`), foco teclado visível e zero violações de Design Lint (P0/P1/P2/P3).

## 3. Escopo de Arquivos
- Novos:
  - `docs/specs/SPEC-20261208-COMPANY-AI-CONTEXT-SWOT-STRATEGY.md`
  - `src/lib/ai/niche-strategic-scopes.ts`
  - `src/services/company-ai-context.server.ts`
  - `src/services/company-ai-context.functions.ts`
  - `src/components/marketing/company-ai-context-bar.tsx`
  - `src/services/__tests__/company-ai-context-and-strategy.test.ts`
- Modificados (cirurgicamente via `edit_file`):
  - `src/services/canvas-bmc.functions.ts`
  - `src/services/seven-sins-simlab.functions.ts`
  - `src/services/studio.functions.ts`
  - `src/services/market-radar.functions.ts`
  - `src/services/squad-content.functions.ts`
  - `src/services/ads.functions.ts`
  - `src/routes/workspace.marketing.swot.tsx`
  - `src/routes/workspace.marketing.canvas-bmc.tsx`
  - `src/routes/workspace.marketing.canvas-pecados.tsx`
  - `src/routes/workspace.marketing.briefing.tsx`
  - `docs/design/DECISIONS.md`

## 4. Critérios de Aceite e Evidências
- Suíte Vitest dedicada + regressão de `canvas-bmc`, `market-radar`, `seven-sins-simlab` e `wave-c3-bff-integrity` 100% aprovadas.
- `npm run typecheck` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` com 0 violações.
- `npm run build` com Exit Code 0.
