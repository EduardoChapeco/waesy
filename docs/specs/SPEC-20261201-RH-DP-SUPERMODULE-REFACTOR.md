# SPEC-20261201-RH-DP-SUPERMODULE-REFACTOR — Desacoplamento End-to-End de Gente & Gestão (RH/DP) de Configurações

## 1. Contexto e Diagnóstico
O grupo `team-rh` (`Gente & Gestão (RH/DP)`) encontrava-se acoplado ao supermódulo `configuracoes` em `src/lib/workspace-navigation.ts`, fazendo com que toda a operação de Recursos Humanos e Departamento Pessoal (`/workspace/rh`, `/workspace/rh/ponto`, `/workspace/rh/folha`, `/workspace/rh/compliance`, `/workspace/configuracoes/equipe`, `/workspace/financeiro/funcionarios`, `/workspace/financeiro/comissoes`) fosse exibida sob o ícone e título de `Configurações` na rail primária e na barra lateral secundária.

Além disso:
- `/workspace/configuracoes/sessoes` estava duplicado entre `GROUP_TEAM_RH` e `GROUP_SETTINGS`, causando conflito de resolução de pilar ativo.
- O papel `rh` / `recruiter` em `resolveWorkspaceNavigation` recebia um grupo `rh-module` incompleto e não mapeado em `MASTER_PILLAR_DEFINITIONS`.
- A tela `/workspace/rh` (`workspace.rh.index.tsx`) apresentava navegação triplamente redundante (barra `HrSubmoduleNavigation`, barra secundária de links ao lado das abas internas e 3 cards de atalhos repetidos no rodapé).

## 2. Requisitos em Sintaxe EARS
- **UBIQUITOUS (Supermódulo Dedicado `rh`)**: A arquitetura de navegação do Workspace (`CANONICAL_SUPERMODULE_IDS` e `MASTER_PILLAR_DEFINITIONS`) DEVE prover o supermódulo canônico independente `rh` (`Gente & RH` / `RH/DP`) contendo exclusivamente os grupos `team-rh` e `rh-module`.
- **PROHIBITION (Isolamento de Configurações)**: O supermódulo `configuracoes` NÃO DEVE conter `team-rh` nem expor rotas operacionais de RH/DP (`/workspace/rh*`, `/workspace/configuracoes/equipe`, `/workspace/financeiro/funcionarios`, `/workspace/financeiro/comissoes`), limitando-se exclusivamente ao grupo `settings`.
- **STATE-DRIVEN (Pilar Ativo na Rail)**: Quando o usuário navegar para qualquer rota de RH/DP (`/workspace/rh*`, `/workspace/configuracoes/equipe`, `/workspace/financeiro/funcionarios`, `/workspace/financeiro/comissoes`), o shell (`workspace-shell.tsx`) DEVE destacar o supermódulo `rh` na rail primária e exibir `Gente & RH` na barra lateral secundária.
- **ROLE-BASED (Perfil RH/Recrutador)**: Quando `userRole` for `rh` ou `recruiter`, `resolveWorkspaceNavigation` DEVE retornar `GROUP_OVERVIEW` e o conjunto completo de RH/DP + Recrutamento mapeado para o supermódulo `rh`.
- **ANTI-REDUNDANCY (Hub `/workspace/rh`)**: A página `/workspace/rh` DEVE manter `HrSubmoduleNavigation` como navegação única entre submódulos de RH/DP (incluindo acesso a `Acessos & Permissões`), removendo barras de atalhos e cards de links duplicados.
- **RBAC & Catálogo (Sessões)**: A rota `/workspace/configuracoes/sessoes` DEVE residir exclusivamente em `GROUP_SETTINGS` (`Configurações`) e no grupo `management` de `workspace-all-tools-dialog.tsx`.

## 3. Arquivos Autorizados no Escopo
- `docs/specs/SPEC-20261201-RH-DP-SUPERMODULE-REFACTOR.md` (novo)
- `src/lib/workspace-navigation.ts`
- `src/components/workspace/workspace-shell.tsx`
- `src/components/workspace/workspace-all-tools-dialog.tsx`
- `src/components/hr/HrSubmoduleNavigation.tsx`
- `src/routes/workspace.rh.index.tsx`
- `src/lib/__tests__/workspace-navigation-pillars.test.ts`
- `src/lib/__tests__/workspace-supermodules-e2e.test.ts`
- `src/services/wave2-navigation-niche-and-editorial.test.ts`
- `docs/design/DECISIONS.md`

## 4. Critérios de Aceite e Evidências
- `npx vitest run` nos testes de navegação, supermódulos e RH/RBAC com 100% de aprovação.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
