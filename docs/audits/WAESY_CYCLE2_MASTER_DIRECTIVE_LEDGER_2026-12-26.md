# WAESY — MASTER DIRECTIVE EXECUTION LEDGER (CICLO 1 & CICLO 2)

- **Data (ISO):** `2026-12-26`
- **Branch / Base SHA:** `main` @ `c4f3c9a7` (worktree único `c:\Users\aline\.gemini\antigravity\scratch\waesy`, 0 stashes, 0 commits remotos à frente)
- **Diretiva:** WAESY Master Engineering Directive (Seções 1–38) + `AGENTS.md` (B.1–B.36)
- **Spec Canônica:** [SPEC-20261226-FULL-NATIVIZATION-WAVES.md](file:///c:/Users/aline/.gemini/antigravity/scratch/waesy/docs/specs/SPEC-20261226-FULL-NATIVIZATION-WAVES.md)
- **Blueprint de Arqueologia:** [WAESY_REVISAO_COMPLETA_E_BLUEPRINT_NATIVIZACAO.md](file:///C:/Users/aline/.gemini/antigravity/brain/4e159504-c955-4c8c-8fc0-0a5d08ac529c/WAESY_REVISAO_COMPLETA_E_BLUEPRINT_NATIVIZACAO.md)

---

## 1. Princípio Constitucional de Preservação Verificável (Zero Perdas)

| Capacidade Legada / Especializada | Estado | Evidência de Preservação |
| :--- | :--- | :--- |
| 18 templates sociais em `src/components/social-templates/` | Preservada | 100% mantidos intactos; galeria `Templates DNA (102+)` adicionada como aba aditiva em `SocialCardGeneratorModal.tsx` |
| 3 extensões Chrome existentes (`infotravel_extension`, `whatsapp_extension`, `infotravel_miner`) | Preservada | `scripts/build-extensions-bundle.mjs` empacota todas as 4 (`infotravel_extension=12, whatsapp_extension=9, infotravel_miner=10, waesy_copilot_extension=10`) |
| 9 abas de gestão em `workspace.turismo.grupos.$id.tsx` | Preservada | Aba `bloqueios` adicionada aditivamente sem remoção ou fusão de abas existentes |
| Abas de cliente em `workspace.clientes.$id.tsx` | Preservada | Aba `Memória IA` (`CustomerChronosMemoryPanel`) adicionada aditivamente |
| Rotas & templates Studio (`24` templates) | Preservada | `audit:studio-templates`: `PASS 12 | WARN 12 | FAIL 0`, `FALHAS EM APROVADOS 0` |
| Registry Branded App (`106` `section_type`, `18` `source_type`, `6` `layout_mode`) | Preservada | `check:app-drift`: 100% sincronizado TS === SQL |

---

## 2. Inventário Master Reconciliado (Snapshot `2026-12-26`)

| Dimensão | Total Descoberto | Estado |
| :--- | :---: | :--- |
| Migrations SQL | 782 | `check:schema` + `check:migration-inventory` PASS (`SHA-256: de3ad334563c...`); 7 novas migrations (`2027122601..07`) locais, **não aplicadas remotamente** |
| Tabelas SQL declaradas | 959 (976 BFF index) | `check:bff` (`804` tabelas referenciadas, `0` ausentes) e `check:bff:columns` (`964` tabelas, `501` BFFs, `0` colunas divergentes) |
| Funções SQL declaradas | 330 | `check:schema` PASS |
| Arquivos TypeScript/TSX inspecionados | 3.778 | `check:types-ssot`: `0` duplicatas; `check:cycles`: `0` ciclos; `check:deadcode`: `0` órfãos / `0` duplicações exatas |
| Controles interativos auditados (AST) | 12.332 (1.638 arquivos) | `audit:buttons`: `P0: 0 | P1: 0 | P2: 0` |
| Superfícies visuais (Design Lint + Contraste) | 2.910 arquivos | `lint:design --ratchet`: `0` violações `P0–P3`; `34/34` pares WCAG 2.2 AA PASS |
| Tokens W3C DTCG | 173 | `check:tokens`: `0` aliases quebrados, `0` variáveis CSS ausentes |
| Tools MCP Tenant/Public (`MCP_TOOL_REGISTRY`) | 126 (`+2` engines puras) | Adicionadas `tourism_rank_flights` e `tourism_calculate_flight_carbon` (zero-PII, `idempotent: true`) |
| Tools MCP Admin Master (`ADMIN_MCP_TOOL_REGISTRY`) | 12 | Isolamento físico verificado em `mcp-oauth-plans-admin-security.test.ts` |
| Tools ChatGPT MCP (`CHATGPT_MCP_TOOLS`) | 30 | `chatgpt-mcp.test.ts`: `7/7` PASS + governança global/override/quota + HTTP 429 |

---

## 3. Matriz de Paridade Funcional e Remediação (Ciclo 2 — Multiagêntico)

| ID | Módulo / Superfície | Causa Raiz Identificada | Ação Executada | Classificação | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `C2-P0-01` | 6 BFFs Ciclo 1 (18 call sites) | `.inputValidator()` inexistente em `@tanstack/react-start@1.168.42` (runtime `TypeError` + `TS2339`); mock mascarava falha | Migrados todos os 18 sites para `.validator(...)` e removido `inputValidator` do mock de teste | Corrigida | Implementado + Testado |
| `C2-P0-02` | `src/routeTree.gen.ts` | 4 novas rotas API (`/api/t/e/$token`, `/api/v1/extension/{checkin-queue,flight-score,match-contact}`) ausentes do routeTree | Regenerado via `@tanstack/router-generator`; todas as 4 rotas registradas | Corrigida | Validado |
| `C2-P0-03` | `mcp-server.functions.ts` (`tier: "public"` bypass) | 8 tools sensíveis (`transact_unified_listing`, `connector_*`, `workspace_vfs_*`, `sandbox_compute(remote_exec)`) pulavam auth/escopo/policy por `tier === "public"` | Barreira fail-closed `401`/`403` exigindo identidade autenticada, `verifyMcpScopeMatch` e `evaluateMcpToolPolicy` para tools sensíveis | Corrigida | Implementado + Testado |
| `C2-P0-04` | `store_mcp_api_keys` (RLS + role) | PostgREST permitia INSERT/UPDATE direto e `resolveMcpCallerIdentity` hardcodava `role: "admin"` | Migration local `20271226070000` (`FORCE RLS` + `REVOKE`) + resolução real via `workspace_members.role` (rejeita staff inativo; fallback least-privilege `"seller"`) | Corrigida | Implementado (SQL pendente de aprovação) |
| `C2-P0-05` | `mcp-server.functions.ts` (HITL) | `selfManagedHitlTools` pulava verificação no banco e faltava `.eq("user_id", actorId)` em `copilot_action_approvals` | Removido bypass e aplicada validação fail-closed de `user_id`, `payload_sha256` e `tool_name` com consumo atômico | Corrigida | Implementado |
| `C2-P0-06` | `mcp-policy-engine.ts` (`matchMcpScope`) | 76/97 tools `store_staff` com prefixo `store:` e aliases `email`/`finance`/`pos`/`fiscal`/`chat` falhavam contra catálogo OAuth | Normalização canônica de prefixo e aliases + testes positivos/negativos | Corrigida | Validado |
| `C2-P0-07` | `travel-mcp-gateway.service.ts` | Falta de filtro de tenant nas 4 queries/updates e uso inicial de `store_id` em `air_ticket_credits` (`check:bff:columns` FAIL) | Tenant scoping `.eq("store_id", companyId)` em `tourism_trips` e `.eq("company_id", companyId)` em `travel_projects`/`air_ticket_credits` | Corrigida | Validado (`check:bff:columns` = 0) |
| `C2-P1-01` | 6 BFFs Ciclo 1 (`assertStoreAccess`) | `targetStoreId` capturado antes de `assertStoreAccess` mutar `identity.store_id`; risco de null deref para `platform_admin` | Reordenado para `assertStoreAccess(...)` primeiro + guarda `if (!targetStoreId) throw` | Corrigida | Implementado |
| `C2-P1-02` | `contract-judicial-package.functions.ts` + `judicial-package-manifest.ts` | `previousHash: null` produzia falso positivo `chainValid: true`; `createZipArchive` em import estático; ausência de `.eq("store_id")` em `contract_audit_chain` | Encadeamento real `previous_hash`, estado honesto `verified | unlinked | broken | empty`, `await import("@/lib/zip-packager")`, `.eq("store_id", targetStoreId)` | Corrigida | Validado (`judicial-package-manifest.test.ts`) |
| `C2-P1-03` | `extension-copilot.functions.ts` + `api.v1.extension.checkin-queue.ts` + `extension-bearer-auth.server.ts` | Fila de check-in trazia viagens antigas/canceladas; Bearer não revalidava `workspace_members` ativo; `revoke` não validava linha atualizada | Filtro `.gte("travel_start_date", todayIso)` + exclusão `cancelled,completed`; verificação de membro ativo em `verifyExtensionBearerRequest`; `.select("id").maybeSingle()` em revoke | Corrigida | Validado (`extension-bearer-auth.test.ts`) |
| `C2-P1-04` | `TemplateDnaGalleryPanel.tsx` + `TemplateDnaRenderer.tsx` | Corrida de filtros paralelos / sobrescrita de erro; falta de validação de protocolo de URL e `onError` em `<img>` | `reqId` guard em `loadFamilies`/`loadVariants`, erros independentes, `sanitizeImageUrl` + estado `failedImages` | Corrigida | Validado (`lint:design` = 0) |
| `C2-P1-05` | `api.mcp.v1.tools.call.ts` + `chatgpt-mcp.server.ts` + `mcp-workspace-analytics-tools.ts` + `rate-limiter.ts` | Rate-limit público usava `authToken` não verificado; `policy.rpmLimit` ignorado; `readOnlyHint` incorreto; ChatGPT MCP ignorava `mcp_global_controls`/`mcp_store_overrides` e mascarava 429; `module: "email"` desalinhado | Rate-limit público por `clientIp`; enforce `policy.rpmLimit`; `readOnlyHint` via `isWriteScopeOrAction`; governança global/override + HTTP 429 no ChatGPT MCP; `module: "corporate_email"` | Corrigida | Validado (`chatgpt-mcp.test.ts` 7/7 + `mcp-oauth-plans-admin-security.test.ts` 6/6) |
| `C2-P1-06` | `FlightRouteMap.tsx` + `CarbonFootprintBadge` + `FlightScoreBadge` | 2 badges novos reportados como órfãos em `check:deadcode` | Conectados ao `FlightRouteMap.tsx` com cálculo automático de CO2e por perna + suporte opcional a `flightScore` | Evoluída | Validado (`check:deadcode` = 0 órfãos) |
| `C2-P2-01` | `mcp-tool-registry.ts` (Paridade Engines) | Motores puros `flight-scorer` e `esg-carbon-calculator` não expostos no protocolo MCP | Expostos como `tourism_rank_flights` e `tourism_calculate_flight_carbon` (públicos, idempotentes, zero-PII) | Nova | Validado |

---

## 4. Registro de Dívida Técnica e Backlog Remanescente (Ciclo 3)

| ID | Severidade | Descrição | Escopo / Arquivo | Estado |
| :--- | :---: | :--- | :--- | :--- |
| `DEBT-01` | P1 | `scripts/check-client-server-leak.mjs` falhou em `dist/` pré-existente por padrão `VITE_*_API_KEY` em chunk alcançável via `api-orchestrator.functions` (rebuild completo `npm run build` pendente) | `src/services/api-orchestrator.functions.ts` / `dist/` | Identificado (Ciclo 3) |
| `DEBT-02` | P1 | `scripts/route-budget-guard.mjs:97` inspeciona `router-*.js` em vez de `index-*.js`, omitindo `index-*.js` (~2.41 MB raw / 550.9 kB gzip) do orçamento | `scripts/route-budget-guard.mjs` | Identificado (Ciclo 3) |
| `DEBT-03` | P2 | Dois renderizadores concorrentes de Branded App (`AppDocumentRenderer` na galeria vs `AppSectionsRenderer` no shell — `A-01`) | `src/components/branded-app/` | Identificado (Ciclo 3) |
| `DEBT-04` | P2 | Divergência SEO/JSON-LD entre `_store.contact.tsx:24-44` e `_store.contato.tsx` (`A-02`) e paridade `_store.explorar.tsx` vs `_store.explorer.tsx` (`A-04`) | `src/routes/_store.contact.tsx`, `_store.explorar.tsx` | Identificado (Ciclo 3) |
| `DEBT-05` | P2 | Cobertura `AI_TOOLS_RISK_REGISTRY` cobre 28/126 tools MCP (fallback seguro via `isWriteScopeOrAction` já ativo em `tools/list`, mas classificação explícita `FINANCIAL`/`IRREVERSIBLE` das demais tools de escrita é recomendada) | `src/registries/ai-tools-risk-registry.ts` | Identificado (Ciclo 3) |
| `DEBT-06` | P2 | `npm run build` completo (Vite SSR + client + `check-client-server-leak` + `wrap-worker`) e `npm run typecheck` global ainda não executados sobre o snapshot pós-Ciclo 2 | Repositório completo | Pendente / Próximo passo imediato |

---

## 5. Parecer do Conselho Técnico (Ciclo 2)

- **Participantes efetivos:** Subagente A (`Studio Email Contracts Integrator`), Subagente B (`Canonical Inputs Travel Integrator`), Subagente C (`Security RLS AI Auditor`), Subagente D (`Backlog Parity & Debt Auditor`), Subagente E (`MCP AI Infrastructure Auditor`), Orquestrador (remediação e validação mecânica).
- **Veredicto:** **APROVADO COM RESSALVAS DOCUMENTADAS** para avanço ao Ciclo 3 / build de produção.
- **Ressalvas explícitas (bloqueadores de deploy/produção):**
  1. As 7 migrations SQL locais (`20271226010000` .. `20271226070000`) **não** foram aplicadas em banco remoto (aguardando autorização explícita do usuário + backup verificável).
  2. O seed `scripts/seed-simscanvas-dna-to-supabase.mjs --write` **não** foi executado em produção (validado apenas `--dry-run`: 15 famílias / 102 variantes / SHA-256 `5ef455ea662b97d6`).
  3. O build completo (`npm run build` + `check-client-server-leak` + `route-budget-guard`) e o `npm run typecheck` global devem ser concluídos antes de qualquer commit/deploy.
  4. Nenhum teste E2E em navegador real foi executado neste ciclo (provas cobertas por testes unitários/integração Vitest e verificadores estáticos/AST).

---

## 6. Evolução Validada — Ciclo 3 (`2026-12-26`)

| ID | Entrega / Gate | Evidência Verificada | Status |
| :--- | :--- | :--- | :--- |
| `DEBT-01` | `npm.cmd run build` + `check-client-server-leak.mjs` | Exit Code 0; **`870` chunks de boot verificados, `0` vazamentos** de runtime servidor ou `VITE_*_API_KEY` | Validado |
| `C3-P0-01` | Orçamento Cloudflare Worker (`25.09 MB` → `24.93 MB`) | Gzip-b64 em `build-extensions-bundle.mjs` + interning seguro em `wrap-worker.js`; `preflight-release.mjs` (`raw=24.93 MB / 25 MB`, `gzip=6.76 MB / 9.5 MB`) + `route-budget-guard.mjs` Exit Code 0 | Validado |
| `DEBT-03` | `A-01` Branded App Renderers | Confirmado `AppDocumentRenderer` inexistente em `src/`; `check:app-drift` 106/106 & 18/18 conectados a `AppSectionsRenderer` | Validado (`CLOSED_IN_HEAD`) |
| `DEBT-04` | `A-02` (`_store.contact.tsx`, `_store.about.tsx`) & `A-04` (`_store.explorar.tsx`) | JSON-LD e contatos ligados a `getPublicBrandSettings()` (zero telefone/endereço fake); deps de `unifiedItems` e `<Star />` órfão corrigidos preservando `/explorar` e `/explorer` | Validado |
| `DEBT-05` | `AI_TOOLS_RISK_REGISTRY` (`28/126` → `126/126`) | 100% das tools MCP classificadas + teste de regressão em `mcp-oauth-plans-admin-security.test.ts` (7/7 PASS) | Validado |
| `C3-QA-01` | Vitest integral do repositório (`src/lib/`, `src/registries/`, `src/routes/`, `src/components/`, `src/hooks/`, `src/services/`) | **`839/840` arquivos (`5.716/5.719` testes) aprovados**; única falha pré-existente em `vitality-and-copilot-internal-mcp-e2e.test.ts` (3 testes com `nowMs = "2026-11-30"` vs data atual `2026-12-26`) | Validado |
| `C3-SEC-01` | Gates adicionais de segurança, navegação e dependências | `check-zero-trust-invariants` (`0` em 374 BFFs + 1.829 UIs), `audit-navigation-completeness` (`369/369`), `check-unmapped-routes` (`0/217`), `audit:dependencies` (PASS), `audit-missing-legacy-exports` (`0`), `audit-mcp-parity` (`96/96` Zod) | Validado |

---

## 7. Handoff para Continuidade (Ciclo 4 / Pré-Deploy)

1. `DEBT-02` (otimização estrutural futura): `index-lDKUv1kb.js` está em `3.19 MB raw / 792.1 kB gzip` (fora do padrão `router-*.js` em `route-budget-guard.mjs`); requer onda dedicada de code-splitting de entry sem regressão de hidratação.
2. Rodar `npm.cmd run typecheck` global completo (não interrompido) antes do commit/merge final.
3. Após autorização explícita do usuário: aplicar as 7 migrations SQL locais (`20271226010000`..`20271226070000`), executar `node scripts/seed-simscanvas-dna-to-supabase.mjs --write`, e rodar validação E2E em navegador nas rotas `/workspace/turismo/grupos/$id`, `/workspace/clientes/$id`, `/workspace/contratos`, `/workspace/extensoes`, `/contact`, `/about` e `/api/mcp/v1/tools/call`.

