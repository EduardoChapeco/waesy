# ADR — Arquitetura Canônica do App Studio & App Oficial (WAESY MASTER SPEC SDD)

- **Data:** 2026-12-17
- **Status:** Ativo (Execução em Ondas 1–9)
- **Escopo:** `src/features/branded-app/` + rotas finas (`/workspace/configuracoes/pwa`, `/app/preview/$slug`, `/app/$slug`) + BFF (`src/services/branded-app*`)

---

## ADR-01: Modelo Canônico Único (`AppDocument`) — Representação Normalizada

**Decisão:** Adotar um único `AppDocument` normalizado com `schemaVersion: 2`, validado via **Zod** (já presente no repositório, `zod@^3.24.2`) compartilhado entre cliente e servidor:
- Hierarquia conceitual: `AppDocument` → `screens: ScreenDefinition[]` → `nodes: Record<NodeId, VisualNode>` (raízes por tela + `childIds` / `slots` com profundidade máxima validada `<= 6`, limite de nós `<= 400`, limite de payload serializado `<= 512 KB`).
- Separação estrita:
  - `theme: AppThemeConfig` (paleta, `mode: light | dark | system`, `surfaceStyle: flat | clean | outlined | elevated | editorial | dark_luxury`, tipografia, raios, densidade, `buttons` globais primary/secondary).
  - `chrome: AppChromeConfig` (6 variantes estruturais: `compact`, `cover_profile` [Wix], `immersive_bleed`, `discovery_greeting` [CVC], `editorial_typo`, `minimal_detail`; slots de logo, capa, saudação, busca, CTA, ações).
  - `navigation: AppNavigationConfig` (bottom tabs, top tabs, drawer/overflow, estilos, ícones de biblioteca ou `AssetRef` próprio).
  - `assets: Record<AssetId, AppAssetMeta>` (`AssetRef` por ID — nunca data URI gigante no JSON).
  - `screens`: cada tela possui `id`, `slug`, `title`, `kind` (`public | authenticated | role_gated | system`), `accessRoles`, `showInNavigation`, `rootNodeIds`, `chromeOverride`, `dataRequirements`.
- **Zero fonte dupla:** Durante a transição local antes do cutover final, `hydrateAppDocumentFromLegacyBundle` converte `store_pwa_configs` + `store_page_sections` deterministicamente para `AppDocument`, e `serializeAppDocumentToLegacyPayload` garante persistência compatível até a aprovação da migration aditiva de snapshots Draft/Published (ver ADR-05).

## ADR-02: Gerenciamento de Estado do Editor — Store Granular Zero-Dependência (`useSyncExternalStore`)

**Decisão:** Não adicionar novas bibliotecas de estado ao bundle. Implementar um store granular nativo em `src/features/branded-app/editor/state/editor-store.ts` usando React 19 `useSyncExternalStore`:
- Fatias isoladas: `document` (imutável com structural sharing), `selection` (`selectedNodeId`, `selectedScreenId`, `selectedTarget`, `hoveredNodeId`), `history` (`past`/`future` com limite 50, transações agrupadas para digitação e commit único para drag/template), `saveState` (`idle | dirty | saving | saved | offline | conflict | error`), `workspaceUi` (painéis, zoom, viewport — persistido em `localStorage` separado do documento).
- Selectors granulares (`useNode(nodeId)`, `useTheme()`, `useChrome()`, `useActiveScreen()`, `useSaveState()`): editar um label de um único `VisualNode` altera apenas a referência daquele nó e dispara re-render somente dos inscritos naquele `nodeId` — **zero re-render da workstation inteira e zero remontagem de iframe/irmãos**.
- Autosave coalescido (`800ms` debounce) com fila serializada, revisão otimista (`baseRevision`) e tratamento explícito de conflito multiaba.

## ADR-03: Protocolo Bridge Versionado (`v2`) — Isolamento Total via Iframe

**Decisão:** Substituir o envio integral de `liveBundle` a cada tecla por protocolo `WAESY_BRIDGE_V2` (`src/features/branded-app/bridge/protocol.ts`):
- Mensagens tipadas e validadas com Zod: `READY`, `INIT`, `ACK`, `PATCH` (envio apenas do delta/comandos ou fatia alterada com `seq` e `baseRevision`), `SELECT`, `NAVIGATE`, `MODE`, `VIEWPORT_CONTEXT`, `INLINE_COMMIT`, `ERROR`, `RESYNC`.
- Segurança obrigatória nos dois lados: `event.origin === window.location.origin` **E** verificação estrita de `event.source` (`iframeRef.current.contentWindow` no editor; `window.parent` no preview) + `sessionNonce` gerado por sessão.
- Iframe montado uma única vez por `slug`; trocar para tela de sistema (`splash`) ocorre via estado/tela dentro do runtime ou overlay sem destruir o iframe principal.

## ADR-04: Theme Engine com Escopo em Root + Portais & `surfaceStyle` Real

**Decisão:** Função pura `resolveAppThemeCssVars(theme: AppThemeConfig)` em `src/features/branded-app/theme/theme-engine.ts` executada identicamente em SSR, Preview e Runtime:
- Mapeia todos os tokens semânticos (`--primary`, `--primary-foreground`, `--background`, `--foreground`, `--card`, `--card-foreground`, `--popover`, `--popover-foreground`, `--secondary`, `--secondary-foreground`, `--muted`, `--muted-foreground`, `--accent`, `--accent-foreground`, `--border`, `--input`, `--ring`, estados `success/warning/danger/info`, `--radius`, `--app-btn-radius`, `--app-btn-border-width`, `--font-heading`, `--font-body`).
- **Correção crítica de Portais:** Criar `<AppPortalScopeProvider>` que fornece um `portalContainerRef` montado **dentro** do container com as CSS vars do tenant, ou injeta o estilo de tema no wrapper do portal para que 100% dos `Dialog`, `Sheet`, `Popover` e `Drawer` do App Oficial herdem exatamente a paleta do tenant (nunca vazando para o Studio e nunca sofrendo vazamento da plataforma Waesy).
- Contraste WCAG 2.2 AA verificado matematicamente (`>= 4.5:1` texto normal, `>= 3:1` texto grande / controles) com alertas visíveis no editor sem alterar silenciosamente a cor da marca.

## ADR-05: Decisões Que Exigem Confirmação do Proprietário (Antes de Cutover em Produção)

1. **Migration SQL Aditiva para Draft vs Published Imutável (Onda 7):**
   - Hoje `store_pwa_configs` e `store_page_sections` gravam direto na versão lida pelo app público (sem rascunho isolado, sem snapshots imutáveis, sem transação SQL atômica).
   - **Proposta para Onda 7:** Criar migration aditiva (`supabase/migrations/..._branded_app_document_revisions.sql`) com tabela `store_app_revisions` (`id`, `store_id`, `revision_number`, `status: draft | published | archived`, `document_json`, `checksum`, `created_by`, `published_at`) + coluna ponteiro `published_revision_id` e `draft_revision_id` em `store_pwa_configs` + RPC transacional `publish_store_app_revision(...)` com `FORCE ROW LEVEL SECURITY`.
   - **Enquanto aguarda confirmação para aplicar migration em banco:** todo trabalho local das Ondas 1–6 persiste o `AppDocument` canônico de forma reversível dentro de `store_pwa_configs.settings.appDocumentV2` + projeção sincronizada em `store_page_sections`, mantendo 100% de compatibilidade com os testes e o banco atual sem qualquer alteração destrutiva.
2. **Deploy Público / Alteração em Dados de Produção:** Bloqueado até autorização explícita do proprietário após aprovação visual das capturas de tela.

## ADR-06: Grafo de Dependências Modular & Orçamento SSR (`< 24.5 MB`)

```
src/features/branded-app/
  model/        -> Zero deps de React/DOM/Editor. Compartilhado client + server.
  theme/        -> Função pura CSS vars + WCAG contrast. Compartilhado SSR + client.
  bridge/       -> Protocolo Zod serializável. Compartilhado editor + preview.
  templates/    -> Presets canônicos de AppDocument (sem metadata pesada de editor).
  runtime/      -> AppRenderer, Chrome (6 variantes), Primitives (ButtonElement, ServiceTile...), Blocks, Data Bindings.
                   REGRA INVIOLÁVEL: runtime NUNCA importa de editor/.
  editor/       -> 100% CLIENT-ONLY (registrado no SSR_CLIENT_ONLY_COMPONENTS em vite.config.ts):
                   state/, workspace/, canvas/, inspector/, library/, assets/, ai/.
```
