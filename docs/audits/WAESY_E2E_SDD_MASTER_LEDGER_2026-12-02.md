# Ledger de Evidências — Auditoria Total SDD E2E (Waesy)

## Snapshot e Escopo (Onda 0)

- **Data/hora (ISO, fuso):** 2026-12-02T23:43:00-03:00
- **Repositório:** `EduardoChapeco/waesy`
- **Branch/HEAD:** `main` @ `3bf138fb`
- **Worktree inicial preservada:** 15 arquivos do módulo App Studio (`DEC-611`), todos preservados sem descarte.
- **Baseline Mecânica (Onda 0):**
  - `check:schema`: PASS (`701` migrations, `879` tabelas, `313` funções, unicidade OK)
  - `check:bff`: PASS (`721` tabelas BFF, `0` sem declaração local)
  - `check:tokens`: PASS (`173/173` tokens, `0` aliases quebrados)
  - `check:types-ssot`: PASS (`3260` arquivos, `0` tipos duplicados)
  - `check:cycles`: PASS (`3260` arquivos, `0` ciclos)
  - `audit:buttons`: PASS (`1495` arquivos, `10966` controles, `0` P0/P1/P2)
  - `design-lint --ratchet`: **FAIL (Exit 1)** — `0 P0`, `0 P1`, `0 P2`, `10 P3 (DL-30)` em `9` arquivos
  - `npm run typecheck`: **FAIL (Exit 1)** — `96` erros TS em `33` arquivos (incluindo 4 crashes `ReferenceError` e 11 chamadas trocadas de `assertStoreAccess`)
  - `audit:secrets`: **FAIL (Exit 1)** — `1` achado (`tests/e2e/consolidation-suite/e2e.setup.ts:53`)

## Preflight de Leitura por Módulo

| Módulo | AGENTS/skill/plano lidos | Paths lidos antes de mutar | Commit base | Leitura concluída? |
| :--- | :--- | :--- | :---: | :---: |
| P0-M1 (Identidade, Auditoria, Multi-Tenant & Secrets) | `AGENTS.md`, `waesy-integrity-auditor/SKILL.md`, `AUDITORIA_FEATURES_PERDIDAS.md`, `SPEC-MODULO-1` | `auth-guards.server.ts`, `server-access.ts`, `identity-core.ts`, `audit.functions.ts`, `receivables.functions.ts`, `commercial-invoices.functions.ts`, `corporate-travel.functions.ts`, `fiscal-nfe.functions.ts`, `group-tours.functions.ts`, `reservations.functions.ts`, `tourism.functions.ts`, `waitlist.functions.ts`, `e2e.setup.ts`, `forensic-p0-security-and-niche-regression.test.ts` | `3bf138fb` | Sim |
| P0-M2 (Checkout, Pagamentos, PDV & Liquidação) | `AGENTS.md`, `waesy-integrity-auditor/SKILL.md`, `SPEC-MODULO-2` | `payment-policy.ts`, `GlobalPaymentPolicyPanel.tsx`, `store.functions.ts`, `_store.checkout.tsx`, `checkout.functions.ts`, `_store.pedido.$publicToken.confirmacao.tsx`, `workspace.pdv.index.tsx`, `quick-order.functions.ts`, `multi-domain-payment-settlement.service.ts`, `workspace.financeiro.contas-pagar.tsx`, `workspace.orcamentos.novo.tsx` | `3bf138fb` | Sim |
| P0-M3 (App Portal, Classificados & Clientes CRM) | `AGENTS.md`, `waesy-integrity-auditor/SKILL.md`, `SPEC-MODULO-3` | `app-client-portal-tab.tsx`, `branded-app-portal-actions.functions.ts`, `store-share-qr-modal.tsx`, `_store.conta.classificados.novo.tsx`, `workspace.clientes.index.tsx`, `workspace.clientes.$id.tsx`, `crm.functions.ts` | `3bf138fb` | Sim |
| P1-M4 (Turismo, Vouchers, Contratos & E-mail) | `AGENTS.md`, `waesy-integrity-auditor/SKILL.md`, `SPEC-MODULO-4` | `VoucherSidebarEditor.tsx`, `proposal-theme-palettes.ts`, `vehicle-layouts.functions.ts`, `bus-fleet-selector-modal.tsx`, `workspace.turismo.radar.tsx`, `workspace.turismo.viagens.$id.tsx`, `travel-continuous-flow.functions.ts`, `contract-workspace-studio.tsx`, `contract-parties-model.ts`, `email-security-scanner.ts` | `3bf138fb` | Sim |
| P2-M6 (Design Lint Ratchet 0/2572) | `AGENTS.md`, `scripts/design-lint.mjs` | `NewGroupTourWizard.tsx`, `VoucherSidebarEditor.tsx`, `workspace.catalogo.tabelas.tsx`, `workspace.financeiro.afiliados.tsx`, `workspace.pedidos.entregadores.index.tsx`, `workspace.turismo.comissoes.tsx`, `workspace.turismo.corporativo.tsx`, `_store.developers.tsx`, `_store.produto.$slug.tsx` | `3bf138fb` | Sim |

## Registro de Findings Fechados (Código + Testes + Gates Mecânicos)

| ID | Severidade | Estado | Path(s)/Linha(s) | Prova Pós-Correção |
| :--- | :---: | :--- | :--- | :--- |
| M1-F1 | P0 | código corrigido + testes | `src/lib/auth-guards.server.ts`, `src/lib/server-access.ts` | `npm run typecheck` Exit 0; `identity.server.adversarial.test.ts` (12/12) + `security-rbac-multitenant-isolation.test.ts` (12/12) PASS. |
| M1-F2 | P0 | código corrigido + testes | `identity-core.ts`, `commercial-invoices`, `fiscal-nfe`, `reservations`, `tourism`, `waitlist` | 11 chamadas corrigidas para `assertStoreAccess(identity, STAFF_ROLES, targetStoreId)`; `forensic-p0-security-and-niche-regression.test.ts` (9/9, incluindo prova comportamental `storeA !== storeB`) PASS. |
| M1-F3 | P0 | código corrigido + typecheck | `src/services/audit.functions.ts:51` | `isPlatformAdminIdentity(identity)`; `typecheck` Exit 0. |
| M1-F4 | P0 | código corrigido + typecheck | `src/services/receivables.functions.ts:5,1571` | `requireStaff` importado; `typecheck` Exit 0. |
| M1-F5 | P0 | código corrigido + typecheck | `src/services/corporate-travel.functions.ts:307-520` | Escopo validado por `accountId` (membros), `companyId` (viajantes) e `traveler_profiles.company_id` (documentos); `typecheck` Exit 0. |
| M1-F6 | P1 | código corrigido + gate | `tests/e2e/consolidation-suite/e2e.setup.ts:53` | `audit:secrets` PASS (`0/7230`). |
| M2-F1..F5 | P0 | código corrigido + testes | `payment-policy.ts`, `_store.checkout.tsx`, `checkout.functions.ts`, `quick-order.functions.ts`, `multi-domain-payment-settlement.service.ts`, `workspace.financeiro.contas-pagar.tsx`, `workspace.pdv.index.tsx`, `_store.pedido.$publicToken.confirmacao.tsx`, `workspace.orcamentos.novo.tsx` | `payment-policy.test.ts` (6/6), `payments-operational-end-to-end.test.ts` (9/9), `cash-safes-and-obligations.test.ts` (5/5), `financial-settlement.test.ts` (3/3) PASS; `typecheck` Exit 0. |
| M3-F1..F5 | P0 | código corrigido + testes | `app-client-portal-tab.tsx`, `branded-app-portal-actions.functions.ts`, `store-share-qr-modal.tsx`, `_store.conta.classificados.novo.tsx`, `workspace.clientes.index.tsx` | Crashes `DESAPEGO_TAXONOMY`/`filtered` eliminados; `customerEmail` restaurado; `restoreCustomer` (`REG-14`) conectado em desfazer via toast; `branded-app-isolation-e2e.test.ts` (30/30) + `branded-app-studio-unification.test.tsx` (4/4) PASS. |
| M4-F1..F4 | P1 | código corrigido + testes | `VoucherSidebarEditor.tsx`, `vehicle-layouts.functions.ts`, `bus-fleet-selector-modal.tsx`, `workspace.turismo.radar.tsx`, `workspace.turismo.viagens.$id.tsx`, `travel-continuous-flow.functions.ts`, `contract-workspace-studio.tsx`, `contract-parties-model.ts`, `email-security-scanner.ts` | `listVehicleLayouts` isolado com `assertStoreAccess`; cores do Voucher Studio corrigidas (`.value`); `tourism-policies-receipt-ocr.test.ts` (4/4) + `travel-signer-integrity.test.ts` (10/10) PASS; `typecheck` Exit 0. |
| M6-F1 | P2 | código corrigido + gate | 9 arquivos `DL-30` (`VoucherSidebarEditor`, `NewGroupTourWizard`, `catalogo.tabelas`, `financeiro.afiliados`, `pedidos.entregadores`, `turismo.comissoes`, `turismo.corporativo`, `_store.developers`, `_store.produto.$slug`) | `node scripts/design-lint.mjs --ratchet` PASS (`0/2572`, `0 P0/P1/P2/P3`). |

## Gates Finais Executados (Worktree sobre `main` @ `3bf138fb`)

| Gate | Resultado | O que NÃO prova |
| :--- | :--- | :--- |
| `node scripts/check-schema-consolidation.mjs` | PASS (`Exit 0`: 701 migrations, 879 tabelas, 313 funções) | Não executa apply remoto em Supabase |
| `node scripts/check-bff-table-contracts.mjs` | PASS (`Exit 0`: 721 tabelas, 0 ausentes) | Não substitui RLS real com JWT no Postgres |
| `node scripts/token-sync.mjs --check` | PASS (`Exit 0`: 173/173 tokens) | Não substitui inspeção visual em browser |
| `node scripts/check-type-duplications.mjs` | PASS (`Exit 0`: 3260 arquivos, 0 duplicados) | Análise estática de tipos |
| `node scripts/check-circular-deps.mjs` | PASS (`Exit 0`: 3260 arquivos, 0 ciclos) | Análise de grafo de imports |
| `node scripts/audit/audit-interactive-buttons.mjs` | PASS (`Exit 0`: 10966 controles, 0 P0/P1/P2) | Análise AST, não clique em browser |
| `node scripts/audit/scan-secrets.mjs` | PASS (`Exit 0`: 7230 arquivos, 0 achados) | Regex de segredos em arquivos rastreados |
| `node scripts/design-lint.mjs --ratchet` | PASS (`Exit 0`: 0/2572 violações) | Regras estáticas `DL-01..DL-33` |
| `node scripts/contrast-audit.mjs` | PASS (`Exit 0`: 34/34 pares WCAG 2.2 AA) | Pares de tokens CSS, não imagens dinâmicas |
| `npm run typecheck` | PASS (`Exit 0`: 0 erros em 3260 arquivos) | Não substitui testes de integração/browser |
| Vitest (13 suítes cross-módulo) | PASS (`Exit 0`: 13/13 arquivos, 116/116 testes) | Testes unitários/contrato locais (sem Postgres/browser ao vivo) |
| `npm run build` | PASS (`Exit 0`: `_worker.js` `24,93 MB`, `767` chunks sem leak) | Não confirma deploy em produção |

## Fase 2 — Resgate Integral de Módulos Órfãos & Blindagem Zero-Trust (`DEC-613`, Ondas A–G)

| Onda / Cluster | Escopo Resgatado & Blindagens | Arquivos Principais | Prova Pós-Edição |
| :--- | :--- | :--- | :--- |
| Onda A (`REG-14/19/20/21`) | CRM (`archiveLead`, `listArchivedLeads`, `deduplicateAndLinkLead`, `getLeadStats`), Etiquetas Relacionais de Chat, Chat Commerce (carrinho/Pix/agenda/orçamento), Macros & Supervisão SLA | `workspace.crm.tsx`, `chat-thread-tags-bar.tsx`, `chat-commerce-drawer.tsx`, `AtendimentoChatWorkspace.tsx`, `support-macros-and-supervision-sheet.tsx`, `workspace.suporte.tsx` | `orphan-rescue-e2e-waves.test.tsx` PASS; `design-lint` 0/2580; `typecheck` Exit 0 |
| Onda B (`REG-08/10`) | Qualificação de Viagem, Múltiplos Signatários Pagadores, Layouts 2D, Poltronas e Check-in QR (`validateEventTicketCheckin` blindado com `assertStoreAccess`) | `tourism-operations.functions.ts`, `travel-qualification-and-signers-sheet.tsx`, `bus-operations-and-checkin-sheet.tsx`, `workspace.turismo.contratos.index.tsx`, `workspace.turismo.grupos.index.tsx` | `orphan-rescue-e2e-waves.test.tsx` + `tourism-operations-security.test.ts` + `tourism-seats-and-invoices.test.ts` PASS |
| Onda C (`REG-13`) | Contratos Corporativos, Crédito, Orçamentos, Adiantamentos, Despesas & Magic Link (6 endpoints blindados com `getServerIdentity` + `assertStoreAccess`) | `corporate-travel.functions.ts`, `corporate-governance-finance-panel.tsx`, `workspace.turismo.corporativo.tsx` | `orphan-rescue-e2e-waves.test.tsx` PASS; `typecheck` Exit 0 |
| Onda D (`REG-24`) | Quitação SHA-256 (`settleContractAndIssueDischarge` + `getOrPrepareCountertopEnvelope` blindados contra IDOR cross-tenant), Modelos Jurídicos, Cláusulas & Reconciliação CPF | `contracts.functions.ts`, `contract-settlement-and-templates-sheet.tsx`, `workspace.contratos.index.tsx` | `orphan-rescue-e2e-waves.test.tsx` + `contracts-mutation-security.test.ts` + `contracts-envelope-security.test.ts` + `contracts-vault-lifecycle.test.ts` + `travel-contract-templates.test.ts` PASS |
| Onda E (`REG-26`) | Regras PIN PDV (`getPosSettings`/`savePosSettings`), Multi-Pagamento (`processPosMultiPayment`), CRUD Mesas (`saveRestaurantTable`/`deleteRestaurantTable`) e KDS por Item (`KDSOrderCard` + `updateKdsItemStatus`) | `pdv-settings-and-tables-sheet.tsx`, `workspace.pdv.index.tsx`, `workspace.pdv.comandas.tsx`, `workspace.pdv.cozinha.tsx`, `pdv-floor-plan.test.ts` | `orphan-rescue-e2e-waves.test.tsx` + `pdv-floor-plan.test.ts` + `w1b4-pdv-nativization.test.ts` PASS |
| Onda F (`REG-29`) & Transversal | Reforma Tributária 2026 (`ListingFiscalSection` lazy + `attributes.fiscal_reforma_2026`), schema Zod PT-BR em `saveSevenSinHookToStore`, remoção de `.catch(() => null)` em `workspace.tarefas.tsx`, SSR shim `< 25 MiB` | `SpecializedClassifiedEditor.tsx`, `seven-sins-simlab.functions.ts`, `workspace.tarefas.tsx`, `vite.config.ts`, `server-client-noop-shim.ts` | `orphan-rescue-e2e-waves.test.tsx` + `workspace-parity-bridge.test.ts` + `m8-omnichannel-crm-email-support-contract.test.tsx` PASS; `npm run build` Exit 0 (`24,91 MiB`) |

## Gates Finais Pós-`DEC-613` (Worktree Consolidado)

| Gate | Resultado | O que NÃO prova |
| :--- | :--- | :--- |
| `npm run typecheck` | PASS (`Exit 0`: `0` erros em `3.269` arquivos) | Não substitui testes de integração/browser |
| `node scripts/design-lint.mjs --ratchet` | PASS (`Exit 0`: `0/2580` violações, `0 P0/P1/P2/P3`) | Regras estáticas `DL-01..DL-33` |
| 8 demais gates canônicos (`check:schema`, `check:bff`, `check:tokens`, `check:types-ssot`, `check:cycles`, `audit:buttons`, `audit:secrets`, `contrast-audit`) | PASS (`Exit 0`: `701` migrations, `721` tabelas BFF, `173/173` tokens, `0` duplicados, `0` ciclos, `0/11024` botões, `0/7230` segredos, `34/34` contraste) | Verificações estáticas e de contrato local |
| Vitest (18 suítes cross-módulo) | PASS (`Exit 0`: `18/18` arquivos, `126/126` testes) | Testes unitários/SSR/contrato locais (sem Postgres/browser ao vivo) |
| `npm run build` | PASS (`Exit 0`: `dist/_worker.js/index.js` = `24,91 MiB` / `26.123.804 bytes`, sem leak server/client) | Não confirma deploy remoto em produção |

## Pendências Abertas / Verificações de Nível Superior

- **Backlog funcional de features órfãs secundárias (`REG-08..REG-29`):** **ZERADO** em código, rotas, BFF, blindagem Zero-Trust, gates visuais, testes unitários/SSR e build de produção.
- **Verificações de nível superior pendentes de ambiente/autorização:** E2E em browser real com sessão autenticada, teste de RLS em Postgres/Supabase efêmero e deploy remoto no Cloudflare Pages.

