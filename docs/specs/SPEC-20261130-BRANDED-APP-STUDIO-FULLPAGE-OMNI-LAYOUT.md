# SPEC-20261130-BRANDED-APP-STUDIO-FULLPAGE-OMNI-LAYOUT

## 1. Contexto & Problema Raiz
A rota `/workspace/configuracoes/pwa` (`BrandedAppWorkspaceEditor`) renderizava confinada dentro do `WorkspaceShell` (perdendo ~300px horizontais para a barra lateral dupla e ~56px verticais para o topo global), com uma gaveta de apenas 340px–380px onde subpainéis declaravam grades dependentes da largura da viewport (`lg:grid-cols-4`, `lg:grid-cols-12`, `sm:grid-cols-12`). Como resultado, o painel de `Instalações` espremia 4 KPIs e 3 colunas lado a lado dentro de ~280px úteis, quebrando URLs caractere por caractere, colidindo rótulos e esmagando o QR Code, enquanto o palco de prévia ficava encapsulado em um card com borda redundante.

## 2. Requisitos Normativos (Sintaxe EARS)
1. **Imersão Fullpage Padrão OmniBuilder:**
   - WHEN o operador acessar `/workspace/configuracoes/pwa` (exceto quando `?view=embedded` ou `?view=sidebar` for explicitamente informado), THE sistema SHALL renderizar o editor em modo imersivo tela cheia (`h-dvh w-full overflow-hidden`) sem o `WorkspaceShell`, seguindo exatamente o contrato do OmniBuilder (`/workspace/builder/$documentId/editor`).
2. **Cabeçalho Unificado Estilo OmniBuilder:**
   - THE editor SHALL exibir uma barra superior fixa edge-to-edge (`h-14 sticky top-0 z-30 border-b border-border bg-background`) contendo botão de retorno ao Workspace (`ArrowLeft` -> `/workspace`), selo `App Studio`, nome do aplicativo + slug público, indicador de status (`Salvo` / `Alterações não salvas`), ações secundárias (`Copiar Link`, `Abrir App`) e ação primária única (`Salvar`, `variant="default"`).
3. **Arquitetura 3-Zonas Full-Height (Rail + Inspector + Canvas):**
   - WHILE em viewport desktop (`>= 1024px`), THE editor SHALL operar em grade full-height `flex-1 min-h-0 overflow-hidden` composta por:
     - **Rail Acoplada Esquerda (`.waesy-app-studio-rail`):** `bg-rail border-r border-sidebar-border`, 4 ferramentas canônicas (`Design & Tema`, `Seções`, `Abas`, `Domínio & Config`) e atalhos inferiores (`Omni Builder`, `Painel Workspace`).
     - **Painel Contextual Espaçoso (`.waesy-app-studio-drawer`):** `border-r border-border bg-card`, largura confortável de `26rem` a `32rem` (`416px`–`512px`, expansível no modo `Domínio & Config` / `Instalações` até `36rem`) com rolagem vertical interna independente e zero containeritis (DL-31).
     - **Palco de Prévia Full-Bleed (`.waesy-app-studio-stage`):** `flex-1 min-w-0 bg-muted/25`, barra de controles de viewport superior estilo `BuilderViewportFrame` (`App Ao Vivo | Abertura`, `Celular 390px | Desktop 1280px`, `Ajustar | 100%`, `QR Code`, `Copiar`), e dispositivo centralizado escalado proporcionalmente por largura e altura disponíveis.
4. **Eliminação de Quebra e Compressão nos Subpainéis:**
   - THE `BrandedAppTelemetryPanel` SHALL utilizar grade `grid-cols-2` para os 4 KPIs e empilhamento vertical limpo (`space-y-4`) para `Plataformas dos Clientes`, `Kit de Balcão & QR` e `Atividade Recente`, sendo estritamente proibido o uso de `lg:grid-cols-4` ou `lg:grid-cols-12` dentro da gaveta.
   - THE `BrandedAppIdentityDomainPanel` SHALL renderizar seções planas delimitadas por divisores sutis diretamente sobre a superfície da gaveta (sem cards aninhados — DL-31).
   - THE `HostingDomainConnectContent` SHALL renderizar registros DNS em layout adaptativo resistente a contêineres estreitos (sem `sm:grid-cols-12` comprimindo 4 colunas em menos de 420px).
5. **Ergonomia Mobile & Acessibilidade (WCAG 2.2 AA):**
   - WHILE em viewport compacta (`< 1024px`), THE editor SHALL empilhar barra superior, faixa horizontal de ferramentas + alternador rápido `Editor / Prévia` e conteúdo com alvos de toque `>= 44x44px` (`h-11 min-h-11`), anéis `:focus-visible:ring-2` e zero acúmulo lateral de padding.
6. **Preservação Integral de Contratos & Click-to-Edit:**
   - THE editor SHALL manter intactos o palco `<BrandedAppDeviceStage>` montado em todas as abas, sincronização `postMessage` bidirecional com validação de origem, atalho `Ctrl/Cmd+S`, guarda `beforeunload`, temas visuais + Brand Kit, toggle OTA e persistência via `saveBrandedAppConfigAndSectionsFn`.

## 3. Escopo de Arquivos Autorizados
- `src/routes/workspace.tsx`
- `src/routes/workspace.configuracoes.pwa.tsx`
- `src/routes/app.preview.$slug.tsx`
- `src/lib/branded-app-defaults.ts`
- `src/services/branded-app.functions.ts`
- `src/services/pwa.functions.ts`
- `src/styles.css`
- `src/components/branded-app/branded-app-workspace-editor.tsx`
- `src/components/branded-app/branded-app-device-stage.tsx`
- `src/components/branded-app/studio/branded-app-telemetry-panel.tsx`
- `src/components/branded-app/studio/branded-app-identity-domain-panel.tsx`
- `src/components/builder/HostingDomainConnectModal.tsx`
- `src/services/__tests__/branded-app-wix-studio-ota.test.ts`
- `docs/design/DECISIONS.md`

## 4. Requisitos End-to-End Auditados (Onda Complementar)
- **Hidratação Auth & Imersão Segura:** `isHydratingAuth || !session?.user` é avaliado ANTES de `isImmersiveEditor` em `src/routes/workspace.tsx`, evitando flash de acesso negado durante carregamento inicial.
- **SSOT de Templates & Defaults:** `buildDefaultTabsForTemplate` e `buildDefaultSectionsForTemplate` residem em `src/lib/branded-app-defaults.ts`, importados por UI (`BrandedAppWorkspaceEditor`) e BFF (`branded-app.functions.ts`) sem duplicação divergente.
- **Integridade Multi-Tenant em Telemetria:** `getPwaTelemetryMetrics` (`src/services/pwa.functions.ts`) aceita `storeId` opcional via Zod e valida `assertStoreAccess`, e o editor injeta `setup?.store?.id`.
- **Editores Completos & Sincronização:** Editor expõe `custom_text_block`, `brand_story`, `coupons_grid`, auto-alinhamento de `source_type` via `resolveDefaultSourceForSectionType`, `items_limit`, construtor completo de `highlight_cards`/`custom_text_block`/`custom_domain_cta`/`corporate_travel_cta`, link direto ao `/workspace/builder/$documentId/editor`, gerenciamento completo de `navigation_tabs` (`target_url`, `target_category_id`, `target_form_id`, contador `X/5`, remoção segura com reatribuição para `home`), bloqueio/persistência de `legalAccepted` + dirty-check integral e escala mobile fixa no modo splash (`previewMode === "splash"`).
- **Stage & Preview Interativo:** `app.preview.$slug.tsx` centraliza seções selecionadas via `scrollIntoView` e neutraliza cliques acidentais em âncoras dentro do iframe de edição.

## 5. Critérios de Aceite & Evidências
- Verificação estática completa de contratos E2E, rotas TanStack Router, schemas Zod e regras DL-01..DL-32 em todos os arquivos do escopo.
- Execução final consolidada de `npm run typecheck`, `vitest`, `node scripts/design-lint.mjs` e `npm run build` sob responsabilidade do operador após término paralelo dos agentes concorrentes.
