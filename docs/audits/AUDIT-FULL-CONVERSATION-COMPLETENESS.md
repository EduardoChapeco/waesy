# Auditoria Forense Completa — Pedidos vs Entregas (2026-12-27)

## Resumo Executivo
- Escopo: todos os 27 turnos de solicitação em `transcript.jsonl` mapeados em 10 frentes auditadas diretamente nos arquivos-fonte (UI, rotas, BFF `src/services/`, schemas Zod, migrations SQL, testes e logs).
- Auditores paralelos read-only executados: `9f5cc1ce` (Frentes 1, 2, 3, 7), `09cca86e` (Frentes 4, 5, 6, 8) e `cd7035fd` (Frentes 9, 10).
- Worktree preservado: `185` entradas pré-existentes (`git status -s`).
- Nenhum deploy ou migration SQL em produção foi executado sem confirmação humana explícita.

## 1. Matriz de Rastreabilidade (`REQ-XX`)

| ID | Frente | Pedido do Usuário | Planejado | Status Real | Arquivo:Linha | Evidência / Gap Real |
| --- | --- | --- | --- | --- | --- | --- |
| REQ-01 | F1 | Logo full-bleed no topo do rail sem card/borda branca | `DEC-733` | `CONCLUÍDO` | `src/components/workspace/workspace-shell.tsx:780-793`; `workspace-account-switcher.tsx:62-80` | `size-11 p-0 overflow-hidden rounded-xl bg-transparent` + `size-full` |
| REQ-02 | F1 | Botão colapsar no header principal (`size-11` mobile) | `DEC-733` | `PARCIAL` | `src/components/workspace/workspace-shell.tsx:1079-1084,1138-1154`; `admin-master.tsx:307-325` | Workspace OK; em `admin-master.tsx` o botão colapsar ainda está no topo do rail |
| REQ-03 | F1 | Zero duplicação de perfil/workspace entre rail/sub-sidebar/header | `DEC-733` | `CONCLUÍDO` | `workspace-shell.tsx:781,935,951-1064,1138-1214` | Rail concentra account switcher e profile menu; sub-sidebar apenas nav |
| REQ-04 | F1 | `isSubSidebarOpen` default `false` e remoção de `workspace-sidebar-header.tsx` | `DEC-733` | `CONCLUÍDO` | `workspace-shell.tsx:649-657`; `admin-master.tsx:183` | `Test-Path workspace-sidebar-header.tsx` = `False`; `0` refs em `src/` |
| REQ-05 | F1 | Separação módulos `master` vs verticais | `DEC-733` | `CONCLUÍDO` | `src/lib/workspace-navigation.ts:1110-1115` | `ADMIN_MASTER_ISOLATED_ROUTES` redireciona para `/admin-master/*` |
| REQ-06 | F2 | Isolamento do editor de perfil (`mode="workspace" \| "civil"`) + `coverUrl` | Ondas 1–4 | `CONCLUÍDO` (1 P1 corrigido) | `src/components/profile/user-profile-editor.tsx:588,783-826`; `auth.functions.ts:1428` | Corrigido redirect pós-exclusão em `isWorkspace` para `/auth/portal-selector` e reason genérico |
| REQ-07 | F2 | Erradicar fallbacks sintéticos de cidade e AI-smell | Ondas 1–4 | `PARCIAL` | `workspace.configuracoes.sessoes.tsx:375,458` (corrigido); demais pendentes | Restam fallbacks em `empregos.*`, `pedidos.*`, `simulacao`, `turismo.cotacoes`, `viabilidade`, `_store.conta.*`, `linkedin-profile-import-modal.tsx` |
| REQ-08 | F3 | Isolamento multi-subsistema vertical (zero vazamento `/` ou marca Waesy) | Ondas 1–4 | `PARCIAL` | `onboarding.empresa.tsx:444,944` (corrigido); `auth.portal-selector.tsx:88-95` | `onboarding.empresa.tsx` respeita `isVerticalBrand`; SSR de `portal-selector`, `ai-chat-shell.tsx`, `chat-commerce-card.tsx` e títulos `\| Workspace Waesy` permanecem no backlog P2 |
| REQ-09 | F4 | Consolidação de toolbars em camadas minimalistas | `DEC-734`/`735`/`739`/Onda 8 | `PARCIAL` | `workspace.pdv.index.tsx:1399-1525` (`Ações`); `workspace.suporte.tsx:521-699` | PDV consolidado; `workspace.suporte` (`pepinos_kanban`), `advocacia.index`, `eventos.$id` (16 abas) e cores/sombras brutas em rotas secundárias seguem como backlog P1/P2 |
| REQ-10 | F5 | Kanbans full-vertical sem faixa vazia inferior | `DEC-738`/`740` | `PARCIAL` | `styles.css:235-267`; `full-viewport-kanban.tsx:91-142`; `workspace.tarefas.tsx:1683,1779`; `workspace.comercial.tsx:1139`; `workspace.orcamentos.index.tsx:180`; `workspace.empregos.candidatos.tsx:394`; `workspace.suporte.tsx:493,834` | Principais fluxos corrigidos (incl. remoção de `pb-20` duplo); `pedidos/emissions`, `advocacia`, `agenda`, `editorial`, `eventos`, `payroll` usam `.waesy-kanban-min-h` (refatoração estrutural completa pendente) |
| REQ-11 | F6 | Todos os botões/abas/view switchers de `/workspace/tarefas?view=kanban` | `DEC-741` | `CONCLUÍDO` | `use-workspace-view-mode.ts:1-162`; `workspace.tarefas.tsx:325-390,1299-1324`; `workspace.clientes.index.tsx:92-95,836` | Eliminado loop de `allowedModes` inline e travamento de `Projetos`/`Calendário`; `clientes.index` agora isola `storeId` e limpa `?novo=true` |
| REQ-12 | F7 | Desambiguação CRM vs Funil + outros pares duplicados | `DEC-742` | `CONCLUÍDO` (CRM/Funil) / `PARCIAL` (irmãos) | `workspace.crm.tsx:116-492,909`; `workspace-navigation.ts:135,220,701,715,728,741`; `workspace-all-tools-dialog.tsx:76,205` | `GROUP_TALK_CRM` e `all-tools-dialog` alinhados para `Clientes & CRM` (`Users`); link morto `/workspace/turismo/propostas/novo` corrigido. Backlog: duplicidade `rh.folha.tsx` vs `financeiro.funcionarios.tsx` (P1) e `/workspace/captacao/ndas` |
| REQ-13 | F8 | Detecção canônica de Salão de Beleza (`beauty_salon`) & todos os nichos | `DEC-737`/`738` | `CONCLUÍDO` | `niche-ssot.ts`; `vertical-entitlement.ts:242-345`; `kanban-niche-taxonomy.ts:1086-1119`; `niche-dictionary.ts:1357-1363`; `niche-kanban-board.tsx:52`; `workspace.agenda.index.tsx:332`; `workspace.agenda.recursos.tsx:85`; `workspace.clientes.$id.tsx:54` | `Rafaella Beauty Studio` (com/sem `segment`, ou com `segment="services"`) resolve para `beauty_salon` → `services` → `Avaliação Capilar` / `Horário Sugerido` → Salão-Parceiro em todas as 4 rotas corrigidas |
| REQ-14 | F9 | Domicílio / In-Loco & Comanda vs OS (Elo 1–9) | Ondas P0–P3 + `20271227100000` | `PARCIAL` (P0 corrigidos) | `booking.functions.ts:710-873,1211-1245,1410-1420,2678-2690,4961-4972`; `belasis-booking-rules.ts:178-184`; `home-service-rules.ts:379-388`; `b2b-portfolio-routes.functions.ts:655-815`; `workspace.configuracoes.index.tsx:1486-1522` | Corrigidos: `cepData.latitude/longitude`, `listComandasHistory`, `createAppointment` fallback `modality`, `discountCents` excluindo `travelFeeCents`, `getAvailableSlots` (`allowed_modalities` + sem vazar horário presencial), `bulkBookingServicesAction`, `resolveEffectiveHomeServiceHours`, `Rotas GPS` sem early return e status `"completed"`, gating `isHomeServiceEligibleNiche` em config. Pendentes: OSRM dentro de `createAppointment`, UI de `appointment_id -> OS`, backfill `allowed_modalities` em migration |
| REQ-15 | F10 | News Experience Platform (3 builders independentes, RBAC, mídia, SEO) | `DEC-736`/`739` | `PARCIAL` (P0/P1 RBAC corrigidos) | `news.functions.ts:583,765,940-960,2155-2175`; `sponsors.functions.ts:385-875`; `_store.noticias.$slug.tsx`; `_store.noticias.index.tsx`; `sitemap-news[.]xml.ts` | Corrigidos IDORs em `getEditorialAdNetworkAnalyticsFn`/`getSponsorAnalytics`, `assertStoreAccess` em `getWorkspaceArticleById`/`deleteSponsor` e 10 endpoints de `sponsors.functions.ts`. Pendentes: `sponsors` em `OmniEditor`, stage tablet/paisagem em `BrandedApp`, embed YouTube/Vimeo, migrations SQL/RLS |

## 2. Bugs Corrigidos nesta Auditoria

| Severidade | Arquivo:Linha | Causa Raiz | Correção | Teste |
| --- | --- | --- | --- | --- |
| P0 | `src/services/booking.functions.ts:1410-1420` | `resolveHomeServiceDistanceAndFee` lia `cepData.lat/lng` (sempre `undefined`) em vez de `latitude/longitude` | Atualizado para `cepData.latitude`/`cepData.longitude` | `forensic-audit-wave-regressions.test.ts` |
| P0 | `src/services/booking.functions.ts:4961-4972` | `listComandasHistory` omitia `service_address, distance_km, travel_fee_cents` | Incluídas todas as colunas no `richSelect` (mantendo fallback `baseSelect`) | `forensic-audit-wave-regressions.test.ts` |
| P0 | `src/services/b2b-portfolio-routes.functions.ts:655-815` | Early return `{ route: null, stops: [] }` impedia exibir paradas `at_home`; status `"visited"` inválido | Removido early return; status `"completed"` alinhado a `RouteStopDTO` | `forensic-audit-wave-regressions.test.ts` |
| P0 | `src/services/news.functions.ts:2155-2175` | `getEditorialAdNetworkAnalyticsFn` expunha analytics cross-tenant sem `assertStoreAccess` | `assertStoreAccess` + trava `storeId === identity.store_id` para não-admin | `forensic-audit-wave-regressions.test.ts` |
| P1 | `src/services/news.functions.ts:765,940,583` + `sponsors.functions.ts:385-875` | 13 endpoints administrativos sem `assertStoreAccess` | `assertStoreAccess(identity, ["owner","admin","manager","editor"])` em todos | `news-experience-platform-fixes.test.ts` |
| P1 | `src/lib/booking/belasis-booking-rules.ts:178-184` | Desconto fixo em R$ era limitado a `subtotalCents` (com `travelFeeCents`) | Limitado a `chargeableBaseCents + extrasTotalCents` | `forensic-audit-wave-regressions.test.ts` |
| P1 | `src/services/booking.functions.ts:710-873,1211-1245` | `getAvailableSlots` ignorava `allowed_modalities` e vazava horário presencial; fallback `createAppointment` perdia `modality` | Validação de `allowed_modalities`, retorno `[]` sem horário domicílio, `modality` preservada e removida chave duplicada | `forensic-audit-wave-regressions.test.ts` |
| P1 | `src/lib/booking/home-service-rules.ts:379-388` | `home_service_use_store_hours=false` + grade vazia herdava horário da loja | Retorna `{ source: "professional", hours: [] }` | `forensic-audit-wave-regressions.test.ts` |
| P1 | `src/lib/niches/kanban-niche-taxonomy.ts:1086-1119` + `niche-dictionary.ts:1357-1363` | `resolveKanbanNicheId` ignorava `segment`/`name` e `getNicheTranslation` parava em `"services"` | Refinamento via `tryResolveUnifiedNicheId` e preferência por `unifiedNicheId` específico | `forensic-audit-wave-regressions.test.ts` |
| P1 | `src/routes/workspace.agenda.index.tsx:332`, `workspace.agenda.recursos.tsx:85`, `workspace.clientes.$id.tsx:54` | `useNicheTranslation(routeCtx?.store)` sempre recebia `undefined` | Passado `useWorkspaceStore()` como fonte primária | `beauty-salon-niche-resolution.test.ts` |
| P1 | `src/routes/workspace.configuracoes.index.tsx:1486-1522` | Ramo `else` exibia switch `Domicílio / In-Loco` para nichos não elegíveis | Protegido por `isHomeServiceEligibleNiche({ ...(store || {}), primary_niche_id: segment })` | `home-service-rules.test.ts` |
| P1 | `src/components/profile/user-profile-editor.tsx:588` + `auth.functions.ts:1428` | Exclusão de conta em `isWorkspace` redirecionava para `/` civil | Redirect para `/auth/portal-selector` em `isWorkspace` e motivo neutro | `profile-unification-and-brandkit-cover.test.ts` |
| P1 | `src/routes/onboarding.empresa.tsx:444,944` | `<Link to="/">` e `"Waesy Platform"` incondicionais em hosts verticais | Respeita `initialVerticalContext.brandHeader.isVerticalBrand` | `design-lint --ratchet` |
| P1 | `src/lib/workspace-navigation.ts:135` + `workspace-all-tools-dialog.tsx:76,205` | `GROUP_TALK_CRM` e All-Tools ainda exibiam rótulo/ícone antigos de CRM | Unificado para `Clientes & CRM` (`Users`) | `design-lint --ratchet` |
| P1 | `src/routes/workspace.clientes.index.tsx:92-95,836` | `useWorkspaceViewMode` sem `storeId` e `?novo=true` reabrindo modal | Adicionado `storeId: store?.id` e limpeza via `router.navigate` | `workspace-view-modes.adversarial.test.tsx` |
| P1 | `src/routes/workspace.suporte.tsx:493` + `workspace.tarefas.tsx:1683` | Non-kanban cortado em `overflow-hidden`; mobile tarefas em `overflow-hidden` | `overflow-y-auto scrollbar-waesy` fora de kanban; `sm:overflow-hidden` em tarefas | `workspace-multicolumn-and-quick-chat.test.tsx` |
| P2 | `src/services/booking.functions.ts:2678-2690` | `bulkBookingServicesAction` com ajuste de preço descartava `allowed_modalities` | Propagação com fallback `isMissingSchemaObjectError` | `home-service-e2e-regressions.test.ts` |
| P2 | `src/routes/workspace.configuracoes.sessoes.tsx:375,458` | Fallback hardcoded `"São Miguel do Oeste"` | Substituído por `"Localização não informada"` | `design-lint --ratchet` |
| P2 | `src/routes/workspace.comercial.tsx:1139`, `workspace.orcamentos.index.tsx:180`, `workspace.crm.tsx:909` | Duplo `pb-20` no mobile + link direto para redirect `/turismo/propostas/novo` | Removido `pb-20` no modo Kanban; link aponta para `/workspace/turismo/propostas?new=true` | `design-lint --ratchet` |

## 3. Verificações Reais Executadas

| Comando | Exit Code | Resultado Real |
| --- | --- | --- |
| `node scripts/design-lint.mjs --ratchet` | `0` | `0/2926` violações (`P0=0, P1=0, P2=0, P3=0`) |
| Vitest (10 suítes, `task-1938` + reexecução pós-regex) | `0` | `10/10` arquivos, `80/80` testes verdes |
| `npm.cmd run build` standalone (`task-1946`) | `0` | `8m23s`; `dist/_worker.js/index.js` = `24.930 MiB` (`26,141,121` bytes, folga `73,279` bytes vs `25.00 MiB`). *Nota: executado antes dos últimos 3 edits (`news.functions.ts:765`, `sponsors.functions.ts`, `onboarding.empresa.tsx`); rebuild obrigatório antes de deploy.* |
| `npm.cmd run typecheck` controlado (`task-1952`) | `TIMEOUT` | Encerrado após `180s` (`TIMEOUT=180s`) sem travar; **não** aprovado |

## 4. Pendências de Decisão Humana & Backlog Restante

1. **Deploy Cloudflare Pages (`usewaesy` / `main`):** Produção segue em `1d3d2161.usewaesy.pages.dev`. Necessita rebuild final + confirmação explícita para publicar `Onda 8 + DEC-736..DEC-744`.
2. **Migrations SQL & RLS (exigem aprovação humana):**
   - `sponsors_magic_token_public_read` (`20260922000001_press_consortium_and_sponsor_display_network.sql:32-33`)
   - `media_assets` multi-tenant (`0067_media_assets_pipeline.sql:24-47`)
   - `lead_form_submissions` public insert (`20261111000000_universal_lead_forms_engine.sql:212-215`)
   - Schema editorial ausente (`news_articles.{seo_title,seo_description}`, `public.authors`, `public.newsletter_subscribers`, `public.newsletter_campaigns`)
   - Backfill de `booking_services.allowed_modalities` para serviços legados `at_home`/`online`
   - RLS legada permissiva em `0080_booking_appointments.sql:60-62` e PII em `20260810170000_booking_resources.sql:46-48`
   - Regenerar `src/integrations/supabase/types.ts` após migrations
3. **Backlog P1/P2 de Código Restante (próximas ondas):**
   - Unificar/desambiguar `workspace.rh.folha.tsx` vs `workspace.financeiro.funcionarios.tsx` (P1)
   - Executar OSRM/geocoding por CEP dentro de `createAppointment` e UI de conversão `appointment_id -> OS` (P1)
   - Conectar `sponsors` no preview do `OmniEditor` (`workspace.builder.$documentId.editor.tsx` + `builder.functions.ts`) (P1)
   - Remover fallbacks residuais de cidade (`São Miguel do Oeste`/`Chapecó`) em `empregos.*`, `pedidos.*`, `simulacao`, `turismo.cotacoes`, `viabilidade`, `_store.conta.*` (P2)
   - Corrigir SSR host check em `auth.portal-selector.tsx:88-95` e leaks residuais `"Waesy"` em `ai-chat-shell.tsx` / `<head>` titles de verticais isolados (P2)
   - Reduzir `filterSlot`/camadas em `workspace.suporte.tsx`, `workspace.advocacia.index.tsx`, `workspace.eventos.$id.tsx` e remover cores/sombras literais residuais (P2)
   - Adicionar palco `tablet`/paisagem em `BrandedAppDeviceStage` e embed YouTube/Vimeo em `_store.noticias.$slug.tsx` (P2)
   - `typecheck` travando > `180s` (avaliar `tsc --skipLibCheck` / project references) e instalação opcional de Playwright
