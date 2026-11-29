# SPEC-20261128-COPILOT-INDEPENDENT-ACCESS-ENTITLEMENT

## 1. Contexto e Diagnóstico
- **Problema 1 (Rótulo e Independência do Copilot):** Em `src/lib/workspace-navigation.ts`, o supermódulo `inteligencia` exibia rótulo genérico/legado (`"Radar"` em deploy anterior / `"Inteligência (IA)"`), gerando confusão com o submódulo `Radar`. Além disso, o `Copilot` (`/workspace/copilot`) precisa operar como aplicativo Full-Page independente aberto em nova aba (`target="_blank" rel="noopener noreferrer"`), sem sidebar do Workspace e sem botões na rail interna que puxem o usuário de volta para o ERP na mesma aba.
- **Problema 2 (Preservação de Admin Master no Contexto de Loja):** Quando um Admin Master (`platform_admin` / `master` / `admin_master` / `superadmin`) opera no contexto de uma loja (`store_id` com vínculo `role: "owner"`), fallbacks e checagens parciais em `src/services/auth.functions.ts`, `src/lib/identity.server.ts`, `src/routes/workspace.tsx` e `src/components/workspace/workspace-shell.tsx` podiam rebaixar ou omitir `isPlatformAdmin` / `isMaster`.
- **Problema 3 (Falso Bloqueio em Enterprise, Professional e Licença Master):** Em `src/lib/identity.server.ts`, `subscription_tier` fazia fallback para `"starter"` mesmo quando `plan_tier` era `"enterprise"` ou `"professional"`. Em `src/lib/architecture/vertical-entitlement.ts`, `checkStoreVerticalAccess` não desempacotava objetos aninhados (`membership.store`), não consultava `isStorePlanExempt` (fonte única de verdade para `"Licença Master Ativa"`) e não consolidava `plan_tier` vs `subscription_tier`. Além disso, rotas irmãs (`workspace.squads.tsx`, `workspace.skills.tsx`, `workspace.inteligencia.radar.tsx`) não aplicavam a mesma checagem unificada de `checkStoreVerticalAccess` em seus loaders, e `multi-brand-engine.ts` não mapeava `tourism-intelligence` em `GROUP_ID_TO_CANONICAL_MODULE`.

## 2. Requisitos Normativos (EARS)
- **REQ-01 (Rótulo Canônico do Supermódulo IA):** `WHILE` qualquer loja de qualquer nicho (incluindo `tourism`) resolver `getMasterSidebarPillars`, o supermódulo `inteligencia` `SHALL` exibir `label: "IA & Copilot"` e `shortLabel: "Copilot"`, mantendo `"Radar"` e `"Radar Turístico"` estritamente como submódulos internos.
- **REQ-02 (Abertura Independente em Nova Aba):** `WHEN` o usuário acionar o item `Copilot` (`/workspace/copilot`) pela sidebar secundária, menu móvel, diálogo de ferramentas ou dock rápido, a aplicação `SHALL` abrir `/workspace/copilot` em nova aba (`target="_blank" rel="noopener noreferrer"`) em modo Full-Page sem sidebar do Workspace e sem controles na rail interna do Copilot que naveguem de volta para o ERP na mesma aba.
- **REQ-03 (Preservação Invariante de Admin Master):** `WHEN` um usuário com privilégio de plataforma (`platform_admin`, `master`, `admin_master`, `superadmin`, `app_metadata.is_master` ou e-mail bootstrap) trocar ou operar dentro de qualquer `store_id` (mesmo com `membership.role === "owner"`), `getServerIdentity`, `getUserSession`, `setTenantContext`, `workspace.tsx` e `workspace-shell.tsx` `SHALL` preservar `isPlatformAdmin: true`, `isMaster: true` e `role: "platform_admin"`.
- **REQ-04 (Bypass Master & Entitlements Pagos/Licença Master no Copilot e Rotas Irmãs):** `WHEN` `checkStoreVerticalAccess` avaliar acesso para `targetVertical === "copilot"` (`/workspace/copilot`, `/workspace/squads`, `/workspace/skills`, `/workspace/inteligencia/*`), o motor `SHALL`:
  1. Conceder acesso imediato (`allowed: true`) se `isPlatformAdmin === true`.
  2. Conceder acesso imediato (`allowed: true`) para lojas com `subscription_tier` ou `plan_tier` em `enterprise`, `professional`, `pro`, `enterprise_pro`, `waesy_max`, `master`, `unlimited`, ou `is_platform_root === true`, ou `isStorePlanExempt(store) === true` (Licença Master Ativa), sem exigir string avulsa em `enabled_modules`.
  3. Bloquear (`allowed: false, requiresProUpgrade: true`) lojas `free` sem isenção/add-on pago, apresentando barreira clara de upgrade.
- **REQ-05 (Consistência em Rotas Irmãs & Segurança de Hooks):** `workspace.copilot.tsx`, `workspace.squads.tsx`, `workspace.skills.tsx` e `workspace.inteligencia.radar.tsx` `SHALL` utilizar o mesmo avaliador canônico baseado em `checkStoreVerticalAccess` sem chamadas condicionais de React Hooks.

## 3. Escopo de Arquivos Autorizados
- `src/lib/workspace-navigation.ts`
- `src/components/workspace/workspace-shell.tsx`
- `src/components/workspace/workspace-all-tools-dialog.tsx`
- `src/lib/identity-core.ts`
- `src/lib/identity.server.ts`
- `src/services/auth.functions.ts`
- `src/services/identity.functions.ts`
- `src/lib/architecture/vertical-entitlement.ts`
- `src/lib/multi-brand-engine.ts`
- `src/routes/workspace.tsx`
- `src/routes/workspace.copilot.tsx`
- `src/routes/workspace.squads.tsx`
- `src/routes/workspace.skills.tsx`
- `src/routes/workspace.inteligencia.radar.tsx`
- `src/services/__tests__/copilot-access-and-navigation.test.ts` (novo)
- `docs/design/DECISIONS.md`

## 4. Critérios de Aceite e Prova Obrigatória (Exit Code 0)
- Vitest cobrindo:
  1. Sessão Admin Master no contexto de loja (`store_id` + `role: "owner"`) preserva `isPlatformAdmin`/`isMaster` e acessa `/workspace/copilot` e rotas irmãs sem bloqueio.
  2. Loja `enterprise`, `professional`, `pro` e `Licença Master Ativa` (`is_platform_root` / `exempt`) acessam `/workspace/copilot`, `/workspace/squads`, `/workspace/skills` e `/workspace/inteligencia/radar` sem `enabled_modules`; loja `free` recebe barreira clara de upgrade.
  3. Override de `tourism` (e todos os nichos) em `workspace-navigation.ts` rotula `inteligencia` como `"IA & Copilot"` (`shortLabel: "Copilot"`), nunca `"Radar"`, mantém `Radar` como submódulo e marca `/workspace/copilot` com `externalNewTab: true`.
- Gates verdes (Exit Code 0): `node scripts/design-lint.mjs --ratchet`, `tsc --noEmit`, `vitest run`, `npm.cmd run build`.
