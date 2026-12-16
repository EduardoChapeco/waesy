---
name: forensic-zero-trust-audit
description: Protocolo canônico WAESY Prompt Mestre 2.0 — Auditoria Forense em 25 Camadas, Segurança Multi-Tenant Zero-Trust, Integridade de Dados e Refatoração End-to-End em Ondas Atômicas (FASE 1 / FASE 2 / FASE 3).
---

# Forensic Zero-Trust Audit — WAESY Prompt Mestre 2.0

## Quando Ativar
Ative esta skill sempre que o usuário solicitar auditoria forense, revisão de segurança multi-tenant, validação Zero-Trust, reconciliação de dados ou refatoração end-to-end de qualquer módulo do WAESY.

## Modos de Execução
- **FASE 1 — Auditoria Forense:** Inspecionar, comprovar com arquivo/linha/evidência real e produzir relatório (Partes A–G) com `RequestFeedback: true`. **Zero alteração de código ou dados.**
- **FASE 2 — Auditoria e Refatoração:** Registrar Spec EARS em `docs/specs/`, executar correções cirúrgicas (`edit_file`) em ondas atômicas (Ondas 1–8), adicionar testes negativos multi-tenant e rodar bateria completa de gates.
- **FASE 3 — Validação Adversarial:** Executar testes negativos de isolamento, RLS, RPCs, concorrência, idempotência e autorização por campo em ambiente controlado.

## Regras Invioláveis
1. Nunca presumir que um fluxo funciona ou é seguro só porque o código existe ou o build passou.
2. Nunca confiar em `store_id`, `role`, `actor_id` ou valores financeiros vindos do cliente sem validação autoritativa server-side (`assertStoreAccess(identity, ROLES, targetStoreId)`).
3. Toda função `SECURITY DEFINER` backend deve ter `SET search_path`, `REVOKE ALL FROM PUBLIC, anon, authenticated` e `GRANT EXECUTE TO service_role`.
4. Proibido fallback silencioso que mascara erro transacional (`cancel_order` sem estorno, `catch {}` vazio) ou parser monetário `parseFloat(x.replace(",", ".")) * 100` (usar sempre `parseReaisToCents` de `@/lib/money`).
5. Trilhas forenses (`system_audit_logs`, `forensic_audit_events`) só podem receber `INSERT` via `service_role` (proibido `INSERT` direto para `authenticated`).
6. Nunca declarar `typecheck`, `build`, `pgTAP` ou `E2E` como aprovados sem execução real após a última edição.

## 25 Camadas Obrigatórias
C01 Arquitetura/SSOT · C02 Migrations/Schema · C03 Roles/Grants · C04 RLS/Multi-Tenant · C05 RPCs/SQL · C06 Views/Triggers · C07 APIs Externas/PostgREST · C08 Auth/Sessões · C09 RBAC/ABAC · C10 BFF/Server Functions · C11 Zod/DTOs · C12 Segredos/Client-Server · C13 Storage/Docs · C14 Input/XSS/SSRF/Brute-Force · C15 Cache/SSR/Realtime · C16 Transações/Concorrência · C17 Financeiro/Dinheiro · C18 Estados/Datas/UTC-3 · C19 Webhooks/Workers/Filas · C20 IA/OCR · C21 Infra/Dependências · C22 Performance/Limites · C23 Privacidade/LGPD/Logs · C24 Backups/DR · C25 UI/UX/Design System/Propagação.

## Gates Obrigatórios (Pós-Última Edição)
1. `node scripts/check-bff-table-contracts.mjs` (0 tabelas órfãs)
2. `node scripts/design-lint.mjs --ratchet` (0 regressões, 0 P0/P1)
3. `cmd /c npx vitest run <suites_do_modulo>` (100% PASS)
4. `cmd /c npm audit --omit=dev` (reporte transparente)
5. `cmd /c npm run typecheck` (0 erros)
6. `cmd /c npm run build` (Exit Code 0, sem client-server leak)
7. Registro em `docs/design/DECISIONS.md`.
