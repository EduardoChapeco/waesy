# SPEC-VERTICAL-ISOLATION-SEMANTICS-BUILDERS-2026-12-18 — Isolamento Estrito de Verticais, Biblioteca Semântica, Planos e Builders por Nicho

## 1. Contexto e Diagnóstico Forense
Auditoria completa no repositório identificou vazamentos cruzados e bloqueios inversos em 4 camadas:
1. **Entitlements & Planos (`vertical-entitlement.ts`, `module-plan-governance.ts`, `multi-brand-engine.ts`):**
   - `COMPATIBLE_VERTICALS.services = ["services", "retail"]` libera `/workspace/pedidos/*` (frota, entregadores, expedição) para barbearias, salões e clínicas.
   - Planos verticais dedicados (`real_estate`, `automotive`, `legal`, `events`, `jobs`, `gastronomy`, `services`) são bloqueados do próprio `/workspace/atendimento` (`talk`), `/workspace/catalogo/*` (`retail`) ou `/workspace/agenda` (`services`).
   - `STORE_PLANS.ultra_basic` inclui `module_food_delivery` para qualquer nicho; `STORE_PLANS.professional` inclui `module_tourism_studio` para qualquer nicho.
   - 14+ `group.id` de `workspace-navigation.ts` estão ausentes/divergentes em `GROUP_ID_TO_CANONICAL_MODULE`, sumindo da sidebar em planos Free/Starter/Pro.
2. **Rotas, Painéis e Guards (`workspace.*.tsx`, `workspace-all-tools-dialog.tsx`):**
   - `workspace.pdv.index.tsx` expõe `Cozinha`, `Comandas` e `Reservas` para todos os nichos.
   - `workspace.atendimento.index.tsx` expõe `Conciliação iFood` para todos os nichos.
   - `workspace.configuracoes.integracoes.tsx` e `workspace.integracoes.marketplaces.tsx` expõem `GDS Turismo` e `iFood/99Food/TriDelivery` para todos os nichos.
   - `workspace.pedidos.index.tsx` testa `nicheId === "services"` ignorando `barbershop`, `beauty_salon`, `healthcare`, `dental`, `psychology`, `aesthetics_clinic`, `vet_petshop`.
   - `workspace.conteudo.receitas.tsx`, `workspace.pedidos.entregadores.index.tsx` e `workspace.pedidos.frota.tsx` usam `NicheOperationalGuard` sem a prop `store` (virando no-op ou bloqueando o nicho legítimo).
   - `workspace-all-tools-dialog.tsx` (`Ctrl+K`) ignora RBAC, `verticalAccess` e `manifest.activeModules`, e envia `vehicles` para `/workspace/imoveis/manutencoes`.
3. **Builders & Editores (`builder-add-panel-3col.tsx`, `branded-app-section-picker.tsx`, `branded-app-template-gallery.tsx`):**
   - Apenas reordenam ou exibem `all`, expondo blocos/seções/templates de Gastronomia, Turismo, Imóveis e Jornalismo para Barbearia/Salão/Varejo.
4. **BFF (`src/services/*.functions.ts`):**
   - Mutações e queries operacionais de KDS, iFood, cozinha, reservas, agenda, OS, imóveis, jurídico, empregos e notícias sem guard de vertical/nicho no servidor.

## 2. Requisitos Estruturados (Sintaxe EARS)
- **REQ-01 (Unwanted Behavior — Isolamento de Serviços vs Delivery/Varejo):** SE o nicho da loja for serviço agendado (`barbershop`, `beauty_salon`, `aesthetics_clinic`, `healthcare`, `dental`, `psychology`, `services`, `law_firm`, `accounting`, `education`), ENTÃO o sistema NÃO DEVE exibir nem permitir acesso a módulos de delivery de alimentos (`Cozinha KDS`, `Comandas`, `Reservas de Mesa`, `Tempo de Preparo`, `Conciliação iFood`, `Receitas`, `Frota/Entregadores` de delivery, `Expedição WMS`).
- **REQ-02 (Event-Driven — Acesso Legítimo de Verticais Dedicadas):** QUANDO uma loja possuir plano vertical dedicado ou SKU vertical válido, o sistema DEVE liberar seu próprio catálogo (`/workspace/catalogo/*`), sua agenda (`/workspace/agenda*` quando `hasAgenda`), e atendimento Omnichannel (`/workspace/atendimento*`, `/workspace/crm`) quando `module_omnichannel_whatsapp` estiver ativo.
- **REQ-03 (Ubiquitous — Completude do Mapa de Grupos e Planos por Vertical):** O mapa `GROUP_ID_TO_CANONICAL_MODULE` DEVE cobrir 100% dos `group.id` de `workspace-navigation.ts`, e `getScopedCommercialModulesForStore` / `STORE_PLANS` NÃO DEVEM vazar `module_food_delivery` ou `module_tourism_studio` para verticais incompatíveis.
- **REQ-04 (Ubiquitous — Isolamento nos Builders e Editores):** `BuilderAddPanel3Col`, `BrandedAppSectionPicker` e `BrandedAppTemplateGallery` DEVEM filtrar categorias, seções e templates estritamente pelo nicho ativo da loja, mantendo visíveis apenas blocos universais + blocos da vertical ativa.
- **REQ-05 (Ubiquitous — Blindagem BFF):** As Server Functions operacionais exclusivas de vertical no Workspace DEVEM validar `requireStoreVerticalAccess` / nicho compatível no servidor antes de ler ou mutar dados.

## 3. Escopo Atômico Autorizado
- `src/lib/architecture/vertical-entitlement.ts`
- `src/lib/architecture/module-plan-governance.ts`
- `src/lib/multi-brand-engine.ts`
- `src/lib/niches/niche-ssot.ts`
- `src/lib/niches/niche-semantics.ts`
- `src/lib/workspace-navigation.ts`
- `src/components/workspace/niche-operational-guard.tsx`
- `src/components/workspace/workspace-all-tools-dialog.tsx`
- `src/components/admin/builder/builder-add-panel-3col.tsx`
- `src/components/branded-app/studio/branded-app-section-picker.tsx`
- `src/components/branded-app/studio/branded-app-template-gallery.tsx`
- `src/components/branded-app/branded-app-workspace-editor.tsx`
- `src/routes/workspace.pdv.index.tsx`
- `src/routes/workspace.atendimento.index.tsx`
- `src/routes/workspace.configuracoes.integracoes.tsx`
- `src/routes/workspace.integracoes.marketplaces.tsx`
- `src/routes/workspace.pedidos.index.tsx`
- `src/routes/workspace.conteudo.receitas.tsx`
- `src/routes/workspace.pedidos.entregadores.index.tsx`
- `src/routes/workspace.pedidos.frota.tsx`
- `src/routes/workspace.pedidos.expedicao.tsx`
- `src/routes/workspace.curriculo.editor.tsx`
- `src/routes/workspace.pedidos.gestor.tsx`
- `src/routes/workspace.reservas.tsx`
- `src/services/pdv.functions.ts`, `src/services/kitchen-prep.functions.ts`, `src/services/ifood-reconciliation.functions.ts`, `src/services/booking.functions.ts`, `src/services/service-orders.functions.ts`
- Testes em `src/services/__tests__/niche-isolation-complete.test.ts`
- `docs/design/DECISIONS.md`
