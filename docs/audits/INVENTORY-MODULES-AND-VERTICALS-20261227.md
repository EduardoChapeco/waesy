# Inventário Mestre de Módulos, Verticais, Planos e Isolamento (2026-12-27)

> Fonte: inspeção direta dos arquivos reais em `c:\Users\aline\.gemini\antigravity\scratch\waesy` pelos 3 auditores paralelos somente leitura (`31f20982`, `9ba3b4ca`, `8fc74f01`). Nenhum dado foi assumido de `DECISIONS.md` ou specs antigas.

---

## Tabela A — Inventário de Módulos & Submódulos

### A.1 Módulos Comerciais / Add-ons (`COMMERCIAL_MODULE_CATALOG` — `src/lib/architecture/module-plan-governance.ts:76-181`)

| ModuleKey | Label | Rotas Principais | BFF Services | Categoria | Status Real | Dependências / Gaps |
| --- | --- | --- | --- | --- | --- | --- |
| `module_omnichannel_whatsapp` | Omnichannel & WhatsApp | `/workspace/atendimento/*`, `/workspace/whatsapp/*`, `/workspace/crm` | `whatsapp-messaging`, `whatsapp-channel-instances`, `chat-quick-actions`, `automation`, `opportunity-radar` | `ADDON:talk` | `PARCIAL` | `chat.functions.ts` só protege 2/57 funções; `vertical-entitlement.ts:540` libera `talk` se `activeList.includes("crm")` |
| `module_ai_copilot_voice` | Copilot IA & Voz | `/workspace/copilot`, `/workspace/squads`, `/workspace/skills`, `/workspace/ia` | `ai-conversations`, `whatsapp-voice-ai`, `ai-sdr`, `vertical-ai-modules` | `ADDON:copilot` | `PARCIAL` | P0/P1: verticais standalone com `baseTier: professional` herdam `copilot` sem pagar o add-on; 16 endpoints de `vertical-ai-modules.functions.ts` sem check de plano |
| `module_financial_erp` | Financeiro & ERP | `/workspace/financeiro/*`, `/workspace/fiscal/nfe` | `cash.functions`, `billing`, `hr.functions` | `ADDON:financial` | `PARCIAL` | 13 rotas `/workspace/financeiro/*` e `/workspace/fiscal/nfe` retornam `null` (core) em `resolveTargetVerticalFromPath`; `cash`/`hr` sem gate de plano |
| `module_tourism_studio` | Turismo Studio | `/workspace/turismo/*` | `travel-proposal`, `travel-operator-ocr`, `travel-*` | `VERTICAL:turis` | `PARCIAL` | `module_tourism_studio` diz `includedInTiers: [professional, enterprise]`, mas `STORE_PLANS.professional` omite; 21/22 fns de `travel-proposal.functions.ts` sem check |
| `module_food_delivery` | Food & Delivery | `/workspace/pdv`, `/workspace/pdv/cozinha`, `/workspace/reservas` | `pdv`, `kitchen-prep`, `reservations`, `ifood-reconciliation` | `VERTICAL:wider` | `PARCIAL` | `applicableVerticals` omite `"gastronomy"` (lista apenas `market_perishables, retail`); `starter`/`professional` não incluem embora `includedInTiers` diga que incluem |
| `module_ads_booster` | Ads Booster | `/workspace/marketing/anuncios/*`, `/workspace/marketing/patrocinadores` | `ads.functions`, `sponsors.functions` | `ADDON:ads` | `PARCIAL` | Rotas `/workspace/marketing/*` retornam `null` (core) em `resolveTargetVerticalFromPath` |

### A.2 Chaves de Módulo de Domínio (`MODULE_REGISTRY` — `src/lib/module-registry.ts:21-318`)

| ModuleKey | Categoria | Status Real | Drift / Observação |
| --- | --- | --- | --- |
| `catalog`, `orders`, `tables`, `reservations`, `crm`, `proposals`, `boarding`, `fleet`, `financial`, `tasks`, `inventory`, `couriers` | `operations` / `commercial` / `field` / `backoffice` | `MISTURADO` | **12 de 19** chaves não existem em `platform_modules_config` (DB tem 21 chaves diferentes) |
| `kds`, `contracts`, `quotes`, `support`, `simlab`, `affiliates`, `marketing` | `operations` / `commercial` / `growth` | `DUPLICADO` | Chaves divergem de `platform_modules_config` (`kds` vs `kds_gastronomy`, `contracts` vs `juridico_contratos`, `quotes` vs `crm_turismo`, `support` vs `suporte_helpdesk`, `simlab` vs `simlab_econometrics`, `affiliates` vs `afiliados`) |

### A.3 Pares Duplicados / Sobreposições em `workspace.*` e `admin-master.*`

| Módulo / Par | Rotas | Categoria | Status | Ação |
| --- | --- | --- | --- | --- |
| Folha de Pagamento | `/workspace/rh/folha` vs `/workspace/financeiro/funcionarios` | `CORE/RH` | `DUPLICADO` | Ambos carregam `listEmployeesBalance`/`listStoreEmployees`; desambiguar rótulos/escopo sem apagar rotas |
| Estúdio Criativo | `/workspace/estudio` vs `/workspace/marketing/studio` | `VERTICAL:studio` | `DUPLICADO` | Mesmo ícone `Palette`; dar nomes/papéis distintos |
| CRM vs Clientes | `/workspace/crm` vs `/workspace/clientes` | `CORE/CRM` | `PARCIAL` | `DEC-742` separou CRM (`Clientes & CRM`, `Users`) de `Funil` (`/workspace/comercial`, `Kanban`); ainda coexistem no menu |
| Admin Master sob `/workspace/*` | `/workspace/master/influencers`, `/workspace/moderacao/*`, `/workspace/design-system` | `MASTER` | `MISTURADO` | Fazem redirect client-side para `/admin-master/*`, mas retornavam `null` em `resolveTargetVerticalFromPath` |
| NDAs / Avaliações / Afiliados | `/workspace/captacao/ndas`, `/workspace/avaliacoes`, `/workspace/*/afiliados` | `CROSS-PILLAR` | `MISTURADO` | Aparecem em múltiplos pilares/grupos |

---

## Tabela B — Matriz de Isolamento dos 24 Subsistemas (`src/lib/vertical-subsystems.ts`)

Dimensões verificadas: (1) Host/Landing, (2) Auth/Redirect, (3) Sessão/Cookie/Tenant, (4) Branding/SEO, (5) Perfil/Segurança, (6) Nav/Sidebar/All-Tools, (7) Guard UI, (8) Guard BFF Zero-Trust, (9) RLS, (10) Links/Toasts/Mensagens, (11) Onboarding por nicho, (12) Upgrade/Paywall.

| # | Subsistema | Domínio Canônico | Categoria | `Scope` Entitlement | Isolamento 12/12 | Gaps Principais |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `waesy` | `waesy.com.br` | `sales_hub` | `all` | 10/12 | Cookie sem `Domain` em `auth.functions.ts`; `isStorePlanExempt` aceita flags `settings` |
| 2 | `explorer` | `explorer.waesy.com.br` | `public_app` | *(público)* | 10/12 | Cookie compartilhado `*.waesy.com.br` |
| 3 | `marketplace` | `marketplace.waesy.com.br` | `public_app` | *(público)* | 10/12 | `WAESY_CANONICAL_ORIGIN` estático |
| 4 | `classificados` | `classificados.waesy.com.br` | `public_app` | *(público)* | 10/12 | `WAESY_CANONICAL_ORIGIN` estático |
| 5 | `noticias` | `noticias.waesy.com.br` | `public_app` | `news` | 8/12 | `news.functions.ts` RBAC reforçado (`DEC-743`); falta migration RLS `sponsors_magic_token_public_read`, `media_assets` |
| 6 | `go` | `go.waesy.com.br` | `public_app` | *(público)* | 10/12 | Cookie/tenant compartilhado |
| 7 | `places` | `places.waesy.com.br` | `public_app` | *(público)* | 10/12 | `WAESY_CANONICAL_ORIGIN` estático |
| 8 | `admin` | `admin.waesy.com.br` | `admin` | `admin` | 9/12 | `admin-master.tsx` colapsar no rail + `admin-master.modulos.tsx` preços/SKUs hardcoded; redirects `/workspace/master/*` |
| 9 | `pro` | `pro.waesy.com.br` | `vertical_workspace` | `all` | 8/12 | `waesy_bundle_pro` vs `enterprise` (R$ 399/20 WA vs R$ 599/50 WA); cancelamento ausente |
| 10 | `studio` | `studio.waesy.com.br` | `vertical_workspace` | *unmapped* → corrigir | 6/12 | Ausente de `BRAND_OR_SUBSYSTEM_TO_SCOPE` e `/workspace/estudio` = `null`; duplicado com `/workspace/marketing/studio` |
| 11 | `talk` | `talk.waesy.com.br` | `vertical_workspace` | `talk` | 7/12 | `chat.functions.ts` 55/57 sem check de módulo; `talk` liberado por `activeList.includes("crm")` |
| 12 | `copilot` | `copilot.waesy.com.br` | `public_app` (drift!) | `copilot` | 6/12 | Marcado `public_app` (pula `hostVertical`); `ai-chat-shell.tsx` vaza `"Waesy"`; verticais `baseTier: professional` herdam grátis |
| 13 | `turis` | `turis.waesy.com.br` | `saas_brand` | `tourism` | 7/12 | `travel-proposal` 21/22 sem gate; WhatsApp/embarques citam `"Waesy"`; fallback `"Chapecó"` em `cotacoes` |
| 14 | `wider` | `wider.waesy.com.br` | `saas_brand` | `gastronomy` | 8/12 | Ticket cozinha cita `"Waesy Cozinha Inteligente"`; `module_food_delivery` sem `"gastronomy"` |
| 15 | `wowbook` | `wowbook.waesy.com.br` | `saas_brand` | `services` | 8/12 | Drift `primaryNicheId` (`beauty_salon` vs `healthcare` em `multi-brand-engine`); `/workspace/reservas` bloqueado p/ `services` |
| 16 | `eventio` | `eventio.waesy.com.br` | `saas_brand` | `events` | 7/12 | `defaultVerticalSku` = `waesy_bundle_pro` (errado!); ausente em `vertical-manifest.ts` |
| 17 | `juris` | `juris.waesy.com.br` | `saas_brand` | `legal` | 7/12 | `/workspace/agenda` duplicado no pilar; ausente em `vertical-manifest.ts` |
| 18 | `talentlink` | `talentlink.waesy.com.br` | `saas_brand` | `jobs` | 7/12 | `defaultVerticalSku` = `waesy_legal_office` (incompatível!); `hr.functions.ts` sem check |
| 19 | `omnipage` | `omnipage.waesy.com.br` | `saas_brand` | `omnipage` | 6/12 | **Sequestrado**: `/workspace/catalogo`, `/pdv`, `/pedidos` mapeados para `"omnipage"`, enquanto `/workspace/builder` retorna `null` |
| 20 | `signflow` | `signflow.waesy.com.br` | `saas_brand` | `signflow` | 6/12 | `/workspace/contratos/*` retorna `null` (nunca atinge `"signflow"`); `contracts.functions.ts` sem check |
| 21 | `autocenter` | `oficinas.waesy.com.br` | `saas_brand` | `automotive` | 7/12 | Ausente de `BRAND_VERTICALS_REGISTRY`; `/ordens-servico` e `/agenda` duplicados no pilar |
| 22 | `imobiliaria` | `imoveis.waesy.com.br` | `saas_brand` | `real_estate` | 7/12 | Ausente de `BRAND_VERTICALS_REGISTRY`; fallback cidade em telas irmãs |
| 23 | `store` | `store.waesy.com.br` | `saas_brand` | `retail` | 7/12 | Ausente de `BRAND_VERTICALS_REGISTRY`; PDV fallback `"Waesy Comércio Local"` |
| 24 | `mercado` | `mercado.waesy.com.br` | `saas_brand` | `retail` | 7/12 | Ausente de `BRAND_VERTICALS_REGISTRY`; cookie/tenant compartilhado |

---

## Tabela C — Matriz Atual vs Proposta de Planos, SKUs & Add-ons

| Plano / SKU | Preço Atual (`module-plan-governance.ts`) | `baseTier` / Escopo | Módulos Inclusos Reais | Gaps Encontrados |
| --- | --- | --- | --- | --- |
| `free` | R$ 0 (1 staff / 1 WA / 40 itens / 100 AI) | `free` | Nenhum | `multi-brand-engine` inclui `"marketing"`; botão `"Mudar para Gratuito"` sempre falha; `waesy_bundle_pro` + `free` ganhava `hasAllAccess: true` |
| `basic` | R$ 19,90/mês (anual R$ 9,90) | `basic` | Nenhum | `company-mvp.functions.ts:88` cobra 15% OFF em vez de 50% OFF; `normalizeTierId` mapeia para `starter` |
| `ultra_basic` | R$ 49,90/mês (anual R$ 39,90) | `ultra_basic` | Nenhum | `multi-brand-engine` libera `"crm"` (WhatsApp Inbox) indevidamente |
| `starter` | R$ 99/mês (anual R$ 79) | `starter` | `omnichannel_whatsapp` | `STORE_PLANS` e `multi-brand-engine` divergem |
| `professional` | R$ 249/mês (anual R$ 199) | `all` (se sem SKU/vertical) | `omnichannel, ai_copilot_voice, financial_erp` | Não separa add-ons de verticais standalone |
| `enterprise` | R$ 599/mês (anual R$ 499) | `all` (50 WA) | Todos 6 | `plan-activation.server.ts:148` força `vertical_sku: "waesy_bundle_pro"` (R$ 399 / 20 WA) |
| `master_full` | R$ 0 (`adminOnly`) | `all` | Todos 6 | `isStorePlanExempt` aceitava flags mutáveis em `stores.settings` |
| `waesy_salon_beauty` | R$ 119/mês | `services` (`baseTier: professional`) | `omnichannel, financial_erp` | **Escalada P0**: herdava `ai_copilot_voice` via `baseTier` |
| `waesy_barbershop` | R$ 89/mês | `services` (`baseTier: starter`) | `omnichannel` | OK após fix de `isStoreModuleActive` |
| `waesy_health_clinic` | R$ 169/mês | `services` (`baseTier: professional`) | `omnichannel, ai_copilot_voice, financial_erp` | OK |
| `waesy_gastro_delivery` | R$ 129/mês | `gastronomy` (`baseTier: professional`) | `omnichannel, food_delivery, financial_erp` | **Escalada P0**: herdava `ai_copilot_voice`; `admin-master.modulos` mostra R$ 99 |
| `waesy_automotive_workshop` | R$ 149/mês | `automotive` (`baseTier: professional`) | `omnichannel, financial_erp` | **Escalada P0**: herdava `ai_copilot_voice` |
| `waesy_tourism_pro` | R$ 249/mês | `tourism` (`baseTier: enterprise`) | `omnichannel, ai_copilot_voice, financial_erp, tourism_studio` | **Escalada P0**: herdava `food_delivery` & `ads_booster` via `baseTier: enterprise` |
| `waesy_real_estate` | R$ 159/mês | `real_estate` (`baseTier: professional`) | `omnichannel, financial_erp` | **Escalada P0**: herdava `ai_copilot_voice` |
| `waesy_retail_commerce` | R$ 99/mês | `retail` (`baseTier: starter`) | `omnichannel, food_delivery` | `admin-master.modulos` mostra R$ 149 |
| `waesy_legal_office` | R$ 149/mês | `legal` (`baseTier: professional`) | `omnichannel, financial_erp` | **Escalada P0**: herdava `ai_copilot_voice`; `talentlink` apontava para cá |
| `waesy_bundle_pro` | R$ 399/mês | `all` (`baseTier: enterprise`, 20 WA) | Todos 6 | `admin-master.modulos` mostra R$ 599 |

---

## Classificação de Severidade (P0 / P1 / P2 / P3)

- **P0:**
  1. `modules.functions.ts:25-106` (`getStoreActiveModules`): sem `assertStoreAccess` + bug `!Array.isArray(rawStoreModules)` liberando todos os módulos.
  2. `module-plan-governance.ts:551` + `plan-activation.server.ts:189`: escalada de privilégio de `vertical_sku` via `STORE_PLANS[baseTier].includedModules`.
  3. `module-plan-governance.ts:608-627` + `vertical-entitlement.ts:53-62`: `isStorePlanExempt` / `isMasterLicenseStore` confiando em flags mutáveis de `stores.settings`.
  4. `vertical-entitlement.ts:299-301,414-621`: `checkStoreVerticalAccess` ignora `subscription_status` (`cancelled`/`suspended`) e concede `hasAllAccess` para `free` + `waesy_bundle_pro`.
  5. `store-modules.functions.ts:460-462` + `escolher.tsx:266`: `"Mudar para Gratuito"` sempre falha.
  6. `context-auth.ts` vs `auth.functions.ts` / `api.auth.callback.ts`: cookies de tenant inconsistentes (host-only vs `Domain=.waesy.com.br`).
  7. `workspace-account-switcher.tsx`, `tenant-switcher.tsx`, `auth.portal-selector.tsx`: switchers listam lojas incompatíveis com o host vertical isolado.
- **P1:**
  1. `vertical-entitlement.ts:330-407`: `/workspace/catalogo`, `/pdv`, `/pedidos` mal classificados como `"omnipage"`; `/workspace/reservas` exclusivo de `gastronomy`; `/workspace/master/*`, `/moderacao*`, `/design-system` retornando `null`; `/workspace/estudio` e `studio` sem mapeamento; `copilot` / `talk` permissivos em excesso.
  2. `plan-activation.server.ts:82-95`: alias `"pro"` rejeitado em `pendingUpgrade.target_tier`.
  3. `admin-master.modulos.tsx:715,1097-1178`: preços/SKUs hardcoded e desatualizados, `waesy_copilot_extension` ausente da aba Extensões.
  4. `store-modules.functions.ts:491-535`: troca de plano no checkout gera faturas órfãs.
  5. `workspace-shell.tsx:1011-1023`: itens duplicados dentro de `activeMasterPillar.groups` (`legal`, `automotive`).
  6. `_store.entrar.tsx:48-70`, `_store.cadastro.tsx:107`, `auth-split-shell.tsx:95`: SSR / pós-cadastro / brand link vazando para `/` em hosts verticais isolados.
  7. `chat-commerce-card.tsx:474`, `order-message-card.tsx:123`: fallback para `/conta/pedidos/$id`.
  8. `workspace.turismo.cotacoes.tsx:342,1502`, `workspace.viabilidade.tsx:191,392,528`, `workspace.simulacao.tsx:146`, `workspace.configuracoes.equipe.tsx:321,561`: fallbacks de cidade hardcoded.
  9. `workspace.turismo.cotacoes.tsx:742,1163,1769`, `workspace.turismo.embarques.tsx:1210,1260`, `workspace.pdv.cozinha.tsx:618`: marca `"Waesy"` em saídas voltadas ao cliente.
- **P2:** Drift de `eventio`/`talentlink` `defaultVerticalSku`, `multi-brand-engine.ts` `free`/`ultra_basic` permissivo, `NavGroup.id` duplicados, pares `rh.folha`/`financeiro.funcionarios` e `estudio`/`marketing/studio`, `workspace-profile-menu.tsx` sem `?vertical=`, `user-profile-editor.tsx:207,1005` default `"SC"`, `admin-master.tsx` colapsar no rail.
- **P3:** Constantes duplicadas, código legado `admin-shell.tsx`, placeholders regionais, testes adversariais de paridade SSOT ↔ BFF.
