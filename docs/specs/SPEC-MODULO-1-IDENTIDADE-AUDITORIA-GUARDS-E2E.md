# SPEC-MODULO-1-IDENTIDADE-AUDITORIA-GUARDS-E2E

- **Data:** 2026-12-02
- **Módulo:** P0-M1 — Identidade Zero-Trust, Auditoria, Multi-Tenant Guards, Corporate Travel, Receivables & Secrets
- **Status:** Aprovada para Execução
- **Base:** `AGENTS.md` (B.1–B.36), `skills/waesy-integrity-auditor/SKILL.md`, `docs/audits/WAESY_E2E_SDD_MASTER_LEDGER_2026-12-02.md`

## Requisitos Normativos (EARS)

- **REQ-M1-01 (Preservação Integral de `ServerIdentity`):** Quando `requireRole`, `requireOwner`, `requireManager`, `requireFinance`, `requireAdmin`, `requireStaff` ou `requirePlatformAdmin` autorizarem uma requisição em `src/lib/auth-guards.server.ts`, o sistema DEVE preservar integralmente `memberships`, `isPlatformAdmin`, `isMaster` e demais propriedades de `ServerIdentity` no retorno tipado (`ServerIdentity & { id: string; role: Role; store_id: string }`).
- **REQ-M1-02 (Assinatura Correta de `assertStoreAccess` Multi-Tenant):** Em todas as 11 chamadas em `commercial-invoices.functions.ts`, `fiscal-nfe.functions.ts`, `reservations.functions.ts`, `tourism.functions.ts` e `waitlist.functions.ts`, o sistema DEVE invocar `assertStoreAccess(identity, STAFF_ROLES, targetStoreId)` para impor verificação real de `targetStoreId` contra `identity.memberships` e bloquear acesso cross-tenant (`storeA !== storeB`). Adicionalmente, `assertStoreAccess` em `src/lib/identity-core.ts` DEVE manter defesa em profundidade em runtime caso um chamador sem tipagem envie string no 2º parâmetro.
- **REQ-M1-03 (Auditoria Admin Master):** Quando `logAuditAction` em `src/services/audit.functions.ts` receber uma identidade de Admin Master global, o sistema DEVE avaliar `isPlatformAdminIdentity(identity)` sem referenciar propriedades inexistentes (`is_platform_admin`).
- **REQ-M1-04 (Erradicação de `ReferenceError` em `receivables.functions.ts`):** Quando `searchCustomersForCarne` for chamada, o sistema DEVE autenticar via `getServerIdentity()` + `assertStoreAccess(identity, STAFF_ROLES)` (ou `requireStaff` importado) sem lançar `ReferenceError`, filtrando estritamente clientes autorizados.
- **REQ-M1-05 (Isolamento Real em `corporate-travel.functions.ts`):** Quando `saveTravelerProfile` ou `saveTravelerDocument` forem executadas, o sistema DEVE resolver a conta/empresa alvo a partir de `data.companyId` (em `saveTravelerProfile`) e do `traveler_profiles.company_id` via `data.travelerId` (em `saveTravelerDocument`), validando pertencimento à agência ou empresa da identidade autenticada.
- **REQ-M1-06 (Gate `audit:secrets`):** Quando `node scripts/audit/scan-secrets.mjs` for executado, o fixture `tests/e2e/consolidation-suite/e2e.setup.ts` NÃO PODE conter atribuição literal que acione `service-role-assignment` (usando composição segura de placeholder de teste sem enfraquecer a regex do scanner).

## Escopo Autorizado (`edit_file`)

- `src/lib/auth-guards.server.ts`
- `src/lib/server-access.ts`
- `src/lib/identity-core.ts`
- `src/services/audit.functions.ts`
- `src/services/receivables.functions.ts`
- `src/services/commercial-invoices.functions.ts`
- `src/services/corporate-travel.functions.ts`
- `src/services/fiscal-nfe.functions.ts`
- `src/services/reservations.functions.ts`
- `src/services/tourism.functions.ts`
- `src/services/waitlist.functions.ts`
- `tests/e2e/consolidation-suite/e2e.setup.ts`
- `src/services/__tests__/forensic-p0-security-and-niche-regression.test.ts`

## Critérios de Aceite

1. Zero erros TypeScript em todos os arquivos listados acima + `group-tours.functions.ts`.
2. Teste comportamental em `forensic-p0-security-and-niche-regression.test.ts` provando positivo (`storeA` autorizado), negativo (anônimo bloqueado) e cross-tenant (`storeA` bloqueado em `storeB`) usando `assertStoreAccess` real (não apenas string grep).
3. `node scripts/audit/scan-secrets.mjs` com Exit Code 0.
