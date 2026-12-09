# SPEC-20261208-COMPANY-BRAND-KNOWLEDGE-AI-E2E

## 1. Contexto e Objetivo
Consolidar de ponta a ponta (UI, BFF, SSOT de Banco e Consumidores de IA) os fluxos de:
1. **Informações da Empresa & Identidade (Brand Kit + Voz da Marca + Briefing)** dentro de `/workspace/configuracoes`.
2. **Base de Conhecimento da IA (Diretrizes Comerciais + Biblioteca RAG Híbrida + Sinais Automáticos)** dentro de `/workspace/configuracoes?tab=conhecimento`.
3. **Cofre de Chaves BYOK & Roteador de Modelos** unificados em `/workspace/configuracoes/ai` com isolamento multi-tenant estrito.
4. **Agentes de IA & Estúdio/Simulador** conectados em `/workspace/configuracoes/inteligencia-artificial` e alimentando de forma uniforme WhatsApp/Omnichannel IA, Web SDR e Copilot Interno.

---

## 2. Requisitos Normativos (Sintaxe EARS)

### Onda 1 — Segurança Multi-Tenant (P0), SSOT e BFF RAG
- **REQ-01 (Isolamento BYOK):** Quando `getStoreAiQuotaStatus` consultar `secret_vault` ou `tenant_ai_providers`, o sistema DEVE filtrar estritamente pelo `store_id` do tenant alvo (ou `owner_id` no escopo pessoal), nunca retornando `hasByokConfigured = true` com base em credenciais de outra loja.
- **REQ-02 (Persistência Escopada no Cofre):** Quando `saveSecretKey` salvar uma chave com `scope = "organization"`, o sistema DEVE gravar o `store_id` do tenant autenticado em `secret_vault.store_id`, e `listConfiguredSecrets` DEVE listar chaves cujo `owner_id` ou `store_id` pertençam ao usuário/organização ativa.
- **REQ-03 (Descriptografia em Fallback):** Quando `getActiveSecretForProvider` ou `getBatchActiveSecretsForProviders` ler `tenant_ai_providers.api_key`, o sistema DEVE descriptografar o valor via `decryptSecret()` antes de retorná-lo ao runtime (com fallback controlado apenas para valores legados em texto claro).
- **REQ-04 (Preservação e Sincronização Tripla de Brand Kit):** Quando `saveStoreBrandKit` persistir em `brand_dna_profiles`, o sistema DEVE preservar `archetype`, `voice` e `content_pillars` existentes caso não enviados, espelhar `colors`, `fonts`, `logos` e `voice` em `brand_kits`, sincronizar `logo_url`/`cover_url`/`banner_url` em `stores` e sincronizar `persona_name`, `formality`, `verbosity`, `approved_examples` e `forbidden_terms` em `ai_brand_voice_settings`.
- **REQ-05 (Sincronização Briefing -> Brand DNA):** Quando `saveBrandBriefing` salvar `briefings`, o sistema DEVE sincronizar `tone_of_voice`, `content_pillars` e `forbidden_words` (`avoid_topics`) com `brand_dna_profiles` sem apagar ativos visuais existentes.
- **REQ-06 (Rotas de Lacunas Válidas):** Quando `buildCompanyAiContext` gerar `missingGaps`, todas as `actionRoute` DEVEM apontar exclusivamente para rotas reais (`/workspace/configuracoes`, `/workspace/turismo/viagens`, `/workspace/catalogo/produtos`, `/workspace/inteligencia/radar`, `/workspace/configuracoes?tab=conhecimento`).
- **REQ-07 (Pipeline RAG Multi-Tenant):** O BFF `store-knowledge.functions.ts` DEVE implementar CRUD de `store_knowledge_documents`, fragmentação determinística (`chunkKnowledgeText`), indexação em `store_knowledge_chunks` com embeddings 1536d via `ai-embedding-client.ts` (degradando graciosamente para `embedding = null` + FTS `portuguese` se não houver provedor de embedding), sincronização idempotente de políticas/horários/catálogo (`syncNativeStoreKnowledgeFn`), importação segura de URL (`validateBrandSourceUrl` + `safeEdgeFetch`), consulta híbrida (`search_store_knowledge_hybrid` com fallback léxico isolado por `store_id`) e bundle/simulador para `AiAgentStudioAndSimulator`.

### Onda 2 — Informações da Empresa: Marca (Brand Kit & Voz) e Base de Conhecimento
- **REQ-08 (Abas Canônicas em Dados da Empresa):** A rota `/workspace/configuracoes` DEVE oferecer as abas `marca` (`BrandKitManagerPanel`) e `conhecimento` (`CompanyKnowledgeBasePanel`) integradas via query param `?tab=`.
- **REQ-09 (Voz & Posicionamento no Brand Kit):** O `BrandKitManagerPanel` DEVE conter aba dedicada "Voz & Posicionamento" editando arquétipo, persona, formalidade, verbosidade, tom de voz, palavras recomendadas/proibidas, exemplos aprovados e pilares de conteúdo, preservando integralmente os dados ao salvar qualquer aba visual.
- **REQ-10 (Base de Conhecimento Nichada e Privada):** O `CompanyKnowledgeBasePanel` DEVE exibir sinais automáticos (`CompanyAiContextBar`), editor de diretrizes comerciais (`stores.ai_knowledge_base`) com presets adaptados ao nicho ativo (via `getNicheSemantics`), biblioteca RAG com CRUD + Sync Nativo + Importação URL e sandbox de busca. O campo `ai_knowledge_base` e os documentos RAG NUNCA devem vazar em bundles públicos da vitrine ou Branded App.

### Onda 3 — Chaves BYOK e Operação de Agentes
- **REQ-11 (Cofre BYOK Único):** `/workspace/configuracoes/ai` DEVE exibir chaves de `secret_vault` e chaves legadas de `tenant_ai_providers` com teste de conexão e remoção sem `window.confirm`, além de renderizar e persistir o Roteador de Modelos por Capacidade usando `getAICapabilityBindings` e overrides do tenant (`stores.settings.ai_capability_overrides`).
- **REQ-12 (Operação de Agentes & Estúdio Conectado):** `/workspace/configuracoes/inteligencia-artificial` DEVE focar em `AiAutonomousAgentsConfigPanel` + `AiAgentStudioAndSimulator` conectado ao BFF real (`getAiAgentStudioBundleFn` e `runAiAgentSandboxSimulationFn`), sem formulários duplicados de chaves/base de conhecimento e sem wrapper de card duplicado (conformidade DL-31).

### Onda 4 — Conexão End-to-End nos Agentes Consumidores
- **REQ-13 (Compilador Unificado para Agentes):** `buildOperationalStoreAiBrief` DEVE compilar identidade, contato, horários, políticas, voz da marca, diretrizes comerciais e top-K trechos RAG (`searchStoreKnowledgeHybridServer`) para alimentar:
  1. `whatsapp-memory-layers.server.ts` (`searchSelectiveStoreRagMemory` priorizando RAG da empresa + memória de conversa isolada).
  2. `omnichannel-ai-copilot.server.ts` (WhatsApp / Instagram Copilot).
  3. `ai-sdr.functions.ts` (`chatWithSDR`).
  4. `copilot-memory.functions.ts` (`assembleHierarchicalCopilotContext`).
- **REQ-14 (Sincronização Copilot Memory Sheet):** `CopilotMemorySettingsSheet` DEVE apontar para `/workspace/configuracoes?tab=marca` e `saveBrandVoiceSettings` DEVE manter sincronia com `brand_dna_profiles`.

---

## 3. Escopo de Arquivos Autorizados
- `docs/specs/SPEC-20261208-COMPANY-BRAND-KNOWLEDGE-AI-E2E.md`
- `src/services/secret-vault.functions.ts`
- `src/services/ai-quotas-and-byok.functions.ts`
- `src/services/brand-kit.functions.ts`
- `src/services/studio.functions.ts`
- `src/services/company-ai-context.server.ts`
- `src/services/store-knowledge.server.ts` (helper puro server-side sem ciclo de imports)
- `src/services/store-knowledge.functions.ts`
- `src/services/ai-memory-curation.functions.ts`
- `src/services/whatsapp-memory-layers.server.ts`
- `src/services/omnichannel-ai-copilot.server.ts`
- `src/services/ai-sdr.functions.ts`
- `src/services/copilot-memory.functions.ts`
- `src/components/settings/brand-kit-manager-panel.tsx`
- `src/components/settings/company-knowledge-base-panel.tsx`
- `src/components/chat/copilot-memory-settings-sheet.tsx`
- `src/components/workspace/workspace-shell.tsx`
- `src/lib/workspace-navigation.ts`
- `src/routes/workspace.configuracoes.index.tsx`
- `src/routes/workspace.marketing.brand-kit.tsx`
- `src/routes/workspace.configuracoes.ai.tsx`
- `src/routes/workspace.configuracoes.inteligencia-artificial.tsx`
- `src/routes/workspace.configuracoes.integracoes.tsx`
- `src/services/__tests__/company-knowledge-brand-ai-e2e.test.ts`
- `docs/design/DECISIONS.md`
