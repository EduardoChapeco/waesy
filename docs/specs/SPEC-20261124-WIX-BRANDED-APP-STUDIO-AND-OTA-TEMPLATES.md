# SPEC-20261124 — Wix Branded App Studio, Click-to-Edit & Templates Turismo OTA / Eventos

## 1. Escopo e Arquivos Autorizados
- `src/lib/branded-app-studio-themes.ts` (novo SSOT puro de temas visuais e sincronização do toggle OTA)
- `src/types/branded-app.ts` (`enableOtaSearch` em `BrandedAppNicheFeatures`)
- `src/styles.css` (classes utilitárias do Split Fixo Full-Height do Studio e `--brand-bg`/`--brand-text` no shell do App)
- `src/components/branded-app/branded-app-workspace-editor.tsx` (Wix Full-Height Split Studio: Rail 4 ícones + Painel 340–380px + `BrandedAppDeviceStage` sempre visível)
- `src/components/branded-app/branded-app-device-stage.tsx` (sincronização bidirecional `selectedSectionId` via `postMessage`)
- `src/routes/app.preview.$slug.tsx` (recebe `selectedSectionId`, encaminha ao shell e despacha `WAESY_APP_PREVIEW_SELECT_SECTION`)
- `src/components/branded-app/branded-app-shell.tsx` (cabeçalho único limpo sem badge Waesy, aplicação real de cor/texto/fundo/fonte do tema)
- `src/components/branded-app/app-sections-renderer.tsx` (destaque visual Click-to-Edit, Turismo OTA + carrossel de ofertas/excursões com diárias/parcelas, Eventos Sympla com Hero/filtros/lotes/QR)
- `src/components/tourism/cvc-navigation-dock.tsx` (dock canônico de turismo: Pacotes, Aéreo, Hotéis, Cruzeiros, Seguros, Corporativo)
- `src/components/tourism/tourism-dynamic-search-panel.tsx` (buscador OTA com 4 modos, Origem/Destino, Ida/Volta, Viajantes/Quartos, busca combinada catálogo + GDS + fallback WhatsApp/Cotação)
- `src/components/pwa/PwaSplashPreview.tsx` (remoção de `"Powered by Waesy"` e classes arbitrárias `DL-02`)
- `src/services/branded-app.functions.ts` (suporte a `enableOtaSearch` + carrossel padrão de ofertas turísticas em `tourism_cvc`)
- `src/services/__tests__/branded-app-wix-studio-ota.test.ts` (suíte Vitest dedicada)

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Split Studio Wix):** ENQUANTO o gestor edita qualquer ferramenta do `BrandedAppWorkspaceEditor`, o layout DEVE exibir uma Rail fina à esquerda com 4 entradas (`Design & Tema`, `Seções`, `Telas / Abas`, `Domínio & Config`), painel contextual de 340–380px no desktop e `BrandedAppDeviceStage` fixo e visível em 100% das abas sem nunca ocultar o celular.
- **REQ-02 (Click-to-Edit Bidirecional):** QUANDO o usuário clicar em qualquer seção renderizada dentro do iframe `/app/preview/$slug`, o preview DEVE enviar `WAESY_APP_PREVIEW_SELECT_SECTION` (com validação de origem) para `BrandedAppDeviceStage`, o editor DEVE abrir o painel `Seções` focado naquela seção (Ativar/Desativar, Título, Ordem, Origem dos Dados) e enviar `selectedSectionId` de volta via `WAESY_APP_PREVIEW_STATE` para destacar suavemente a seção no mockup.
- **REQ-03 (Seletor Visual de Temas Wix):** QUANDO o usuário selecionar um card visual de tema (`Classic`, `Bold`, `Natural`, `Editorial`, `Techy` ou `Usar Brand Kit Oficial`) ou ajustar `Primária`, `Texto` ou `Fundo`, o `livePreviewBundle` e o `BrandedAppShell` DEVEM refletir instantaneamente as cores e a tipografia (`headingFont`, `bodyFont`) no mockup e persistir em `store_pwa_configs.settings`.
- **REQ-04 (Toggle Único de Buscador OTA no Turismo):** QUANDO o template for `tourism_cvc` e o gestor alternar o switch `"Exibir Buscador de Viagens OTA"`, o sistema DEVE sincronizar `nicheFeatures.enableOtaSearch`, `nicheFeatures.enableApiQuoter`, o campo `is_active` da seção `travel_api_quoter` e `enabled` da aba `quoter`, com reflexo imediato no preview e persistência no banco.
- **REQ-05 (Buscador OTA + Dock + Carrossel de Ofertas):** QUANDO a seção `travel_api_quoter` estiver ativa, ela DEVE oferecer seleção de tipo (`Pacotes`, `Aéreo`, `Hotéis`, `Aéreo + Hotel`), `Origem`, `Destino`, `Data de Ida e Volta`, `Viajantes e Quartos` (Adultos, Crianças, Quartos) e botão primário `Buscar / Solicitar Cotação` conectado ao catálogo da agência + GDS + fallback inteligente para orçamento/WhatsApp.
- **REQ-06 (Hierarquia Limpa & Zero Badge Waesy):** O `BrandedAppShell` e o `PwaSplashPreview` NUNCA DEVEM renderizar cabeçalho triplo nem qualquer badge/assinatura `"Waesy"` visível ao cliente final; no mobile existe estritamente 1 `<header>` limpo (Logo + Nome + Cidade) e 1 Bottom Tab Bar.
- **REQ-07 (Eventos Sympla Completo):** QUANDO o template for `events_sympla` ou a seção for `events_rail`, o app DEVE apresentar Hero do próximo evento, filtros por data e categoria, cards de lotes/ingressos clicáveis e atalho direto para a área de ingressos QR do cliente.

## 3. Critérios de Aceite e Evidências
- Vitest (`branded-app-wix-studio-ota.test.ts`, `branded-app.test.ts`, `branded-app-isolation-e2e.test.ts`) com 100% de aprovação.
- `node scripts/design-lint.mjs --ratchet` com Exit Code 0 e zero novas violações P0/P1.
- `node scripts/audit/audit-interactive-buttons.mjs` com 0 P0/P1/P2.
- `npm.cmd run typecheck` (ou `tsc --noEmit`) com Exit Code 0.
- `npm.cmd run build` com Exit Code 0.
