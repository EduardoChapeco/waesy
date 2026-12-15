# SPEC-CRM-PERSONAS-ENGINE — Refatoração Real do Módulo Personas & Estágio de Compra (CRM)

## 1. Diagnóstico do Estado Atual (Baseline)
1. **Split-brain de telemetria:** `useTelemetry()` grava em `telemetry_logs` via `ingest_telemetry_batch` (e `emergencyFlush` envia para `/_server/telemetry-batch` inexistente), enquanto `getAiPersonaContextInternal()` lê `user_behavior_events` (populada em apenas 3 rotas e sem `dwell_time_ms`).
2. **Desconexão com CRM e Pedidos:** `ai_persona_profiles` só é gravada quando `chatWithSDR` ou `buildAiPersonaContext` (0 callers) são chamados; `customers_crm`, `leads_crm`, `orders` e `rfv-lifecycle-engine.ts` não alimentam Personas.
3. **Bugs de escopo e agregação:** `listStorePersonasOverview` ignora clientes sem `profile_id` e leads, retorna sem `intentDistribution` quando `scopedUserIds` é vazio, e calcula `intentDistribution` após o filtro de intenção e `.limit(limit)`.
4. **Classificação rasa:** 6 linhas de `if/else` sem estágio de compra real (ex.: `order_complete` vira `ready_to_buy`) e sem síntese de IA real.

## 2. Requisitos em Sintaxe EARS
- **REQ-01:** Quando `computeDeterministicPersona` receber telemetria (`telemetry_logs`, `user_behavior_events`, `search_history`, `user_category_affinity`) e/ou dados transacionais (`orders`, `customers_crm`, `leads_crm`), o sistema DEVE calcular deterministicamente `buyingStage` (6 estágios), `intent` (5 intenções), `propensityScore` (0–100), `priceBracket`, `recommendedTone`, `signalsUsed` e `nextBestAction`.
- **REQ-02:** Quando `getAiPersonaContextInternal` for chamado sem `userId` e sem `sessionId`, o sistema DEVE retornar contexto vazio seguro sem consultar tabelas globais sem filtro.
- **REQ-03:** Quando `getAiPersonaContextInternal` persistir uma persona anônima (`userId === null`, `sessionId !== null`), o sistema DEVE atualizar o registro existente por `session_id` em vez de inserir duplicatas.
- **REQ-04:** Quando `listStorePersonasOverview` for chamado por uma loja, o sistema DEVE unificar clientes de `customers_crm`, leads de `leads_crm`, pedidos de `orders` e perfis de `ai_persona_profiles`, calculando `intentDistribution` e `buyingStageDistribution` sobre o conjunto completo da loja antes de aplicar filtros.
- **REQ-05:** Quando o operador acionar `syncStorePersonasFn`, o sistema DEVE recalcular e persistir os estágios RFV e perfis comportamentais reais da carteira da loja.
- **REQ-06:** Quando o operador acionar `analyzePersonaWithAiFn`, o sistema DEVE invocar `executeUnifiedAiCall` com o contexto real consolidado e retornar diagnóstico tático estruturado (resumo, justificativa de estágio, objeções previstas e script de abordagem WhatsApp).
- **REQ-07:** Na interface `StorePersonasMatrix`, cada persona DEVE exibir identidade real (quando vinculada a cliente/lead), estágio de compra, score de propensão, sinais reais observados, ações de CRM/WhatsApp e conformidade total com WCAG 2.2 AA e gates DL-01..DL-32.

## 3. Arquivos Autorizados
- `src/lib/crm/persona-intelligence-engine.ts` (novo)
- `src/services/ai-persona.functions.ts` (edição cirúrgica)
- `src/hooks/use-telemetry.ts` (edição cirúrgica)
- `src/components/workspace/crm/store-personas-matrix.tsx` (edição cirúrgica)
- `src/lib/crm/__tests__/persona-intelligence-engine.test.ts` (novo)
- `docs/design/DECISIONS.md` (registro de decisão)

## 4. Critérios de Aceite & Evidência
- Testes unitários em `persona-intelligence-engine.test.ts` cobrindo os 6 estágios de compra, decay/score, ausência de dados e integridade de parâmetros.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
