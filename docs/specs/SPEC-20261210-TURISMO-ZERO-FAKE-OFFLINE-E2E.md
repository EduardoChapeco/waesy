# SPEC-20261210 — Turismo Zero-Fake, Arquitetura Offline-First Segura & Propagação End-to-End

Data: 2026-12-10
Status: Aprovada para execução (`/goal`)
Escopo: Erradicação de dados fake/fallbacks silenciosos em Turismo, Propostas, Templates PDF, Orçamentos e Portal do Viajante; Arquitetura Offline-First segura (SW anti-stale, headers `PRIVATE_MUTABLE`, particionamento `userId + storeId`, purge unificado e Outbox idempotente).

## 1. Requisitos em Sintaxe EARS

### 1.1 Arquitetura Offline-First Segura & Cache Anti-Stale (Fase 3)
- **EARS-CACHE-01**: QUANDO `public/sw.js` executar o evento `install`, O SISTEMA NÃO DEVE chamar `self.skipWaiting()` automaticamente, permitindo que o `PwaUpdatePrompt` detecte o worker em estado `waiting` e aplique `SKIP_WAITING` apenas sob confirmação ou comando explícito.
- **EARS-CACHE-02**: QUANDO `public/sw.js` executar `activate`, O SISTEMA DEVE remover caches antigos e runtime caches obsoletos fora do prefixo/versão atual, e QUANDO receber `PURGE_ALL_PRIVATE_CACHES`, DEVE remover 100% dos caches `waesy-app-runtime-*` e `waesy-magazine-offline-*`.
- **EARS-CACHE-03**: QUANDO `public/sw.js` interceptar rotas autenticadas (`/admin`, `/workspace`, `/conta`, `/painel`, `/afiliados`, `/_server`, `/api`), O SISTEMA DEVE usar `NetworkOnly` sem gravar no Cache Storage público, e `src/server.ts` DEVE aplicar `Cache-Control: private, no-cache, no-store, must-revalidate` nessas rotas.
- **EARS-CACHE-04**: QUANDO o usuário fizer logout ou trocar de conta/tenant (`AccountSwitcherDrawer`, `workspace-shell`, `tenant-switcher`, `admin-shell`, `context-switcher`, `utility-cluster`), O SISTEMA DEVE invocar `purgeAllClientCaches()` limpando `queryClient.clear()`, `router.clearCache()`, `purgeClientSessionResidue()`, `clearChatIndexedDb()`, `clearOfflineOutbox()`, chaves `waesy_mag_offline_*` e enviando `PURGE_ALL_PRIVATE_CACHES` ao Service Worker.
- **EARS-CACHE-05**: QUANDO uma mutação offline for enfileirada no cliente (`src/lib/offline/outbox-db.ts`), O SISTEMA DEVE particioná-la por `${userId}:${storeId}`, gerar `idempotency_key` (UUID), exibir contador pendente honesto em `offline-indicator.tsx` ("Salvo localmente · aguardando conexão"), executar drenagem com backoff exponencial ao disparar `online` e interromper/marcar conflito em HTTP `409`/`412` sem sobrescrever edições mais novas do servidor.

### 1.2 Erradicação de Dados Fake, Defaults Inventados & Catches Silenciosos (Fase 2)
- **EARS-FAKE-01**: QUANDO templates PDF (`TemplateBentoGrid`, `TemplateDarkPremium`, `TemplateEditorialFlat`, `TemplateExecutivo`, `TemplateLandscape`, `TemplateVerticalPremium`) renderizarem um voo sem `flight_number` ou status, O SISTEMA NÃO DEVE exibir `"Confirmado"` ou `"Voo Confirmado"`, devendo exibir rótulo neutro (`"Trecho aéreo"` / `"A definir"`).
- **EARS-FAKE-02**: QUANDO formulários de turismo (`workspace.orcamentos.novo.tsx`, `InfotravelGdsConnectorSheet.tsx`, `NewGroupTourWizard.tsx`, `travel-promo-flyer-modal.tsx`, `OtaSelfServiceCheckoutModal.tsx`, `ProposalCommercialPanel.tsx`, `travel-proposal-checkout-modal.tsx`, `unified-proposal-workspace.tsx`, `studio-sidebar-editor.tsx`, `TourismPipeCardDossier.tsx`) iniciarem ou adicionarem itens, O SISTEMA NÃO DEVE inventar datas futuras (`Date.now() + 30d`), aeroportos fixos (`"XAP"`), estrelas default (`3`/`4`/`5`), parcelas falsas (`10x`/`12x`/`36x`), idade de criança (`6`) ou `"20% de entrada via PIX + 10x"`, devendo iniciar vazio/nulo ou usar apenas o valor real configurado.
- **EARS-FAKE-03**: QUANDO chamadas de leitura ou gravação falharem (`unified-proposal-workspace`, `studio-sidebar-editor`, `OperatorBillingPanel`, `supplier-autocomplete`, `operator-voucher-import-sheet`, `PreBoardingPresentationStudio`), O SISTEMA NÃO DEVE mascarar o erro como lista vazia silenciosa ou sucesso fictício, devendo registrar/exibir erro explícito ao usuário.

### 1.3 Propagação End-to-End (Fase 4)
- **EARS-E2E-01**: QUANDO `PreBoardingPresentationStudio` editar ou criar slides de pré-embarque, O SISTEMA DEVE persistir as alterações no banco via BFF (`tourism_trips.portal_content.pre_boarding_slides`), sobrevivendo a reload completo.
- **EARS-E2E-02**: QUANDO `CustomerTravelPortal` renderizar no Builder ou no Portal do Viajante, O SISTEMA DEVE suportar e exibir `tickets`, `insurances`, `car_rentals` e `bus_segments` além de voos, hotéis, transfers e passeios.

## 2. Critérios de Aceite
- Testes automatizados cobrindo: (a) `outbox-db.ts` (particionamento `userId:storeId`, idempotency key, retry exponencial e conflito 409), (b) `purgeAllClientCaches` e `sw.js` (ausência de `skipWaiting` no `install` e limpeza de caches), (c) zero textos `"Voo Confirmado"`, `"XAP"` hardcoded ou datas sintéticas `+30d` nos arquivos corrigidos.
- `npm run typecheck` (ou verificação isolada dos módulos) e `npx vitest run` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` com 0 violações P0/P1 nos módulos tocados.
