# SPEC-20261227 — Refatoração Estrutural do Layout, Grid e Navegação Multi-Vertical do Workspace

## 1. Contexto e Evidência
Auditoria visual e estática sobre `/workspace` (incluindo `workspace-shell.tsx`, `workspace-sidebar-header.tsx`, `workspace-account-switcher.tsx`, `workspace-navigation.ts`, `admin-master.tsx` e `styles.css`) identificou duplicações críticas de controles globais, vazamento do dock flutuante sobre conteúdo principal e mistura de itens mestre/corporativos dentro de menus verticais.

### Problemas Inventariados
1. **Perfil duplicado 3x no desktop**:
   - Trilho principal inferior (`E` → apenas link direto para `/workspace/configuracoes/sessoes`).
   - Cabeçalho da sidebar contextual (`Olá, Eduardo / Meu perfil`).
   - Header superior direito (`Eduardo Antônio Ramos [E]`).
2. **Seletor de Empresa (Workspace) duplicado**:
   - Presente dentro da sidebar contextual (`WorkspaceSidebarHeader`) e no header superior quando recolhida, em vez de residir no trilho principal.
3. **Ações globais duplicadas**:
   - `Ferramentas (⌘K)` em 3 pontos (trilho principal, header superior e rodapé da sidebar contextual).
   - `App Oficial` (header) vs `App PWA` (rodapé da sidebar contextual).
   - `Workspace` e `Vitrine` duplicados no `admin-master.tsx` (trilho principal e header).
4. **Sidebar contextual aberta por padrão**:
   - Quebra o contrato `w-14 bg-rail` + coluna 2 recolhida (`workspace-multicolumn-and-quick-chat.test.tsx`).
5. **Sobreposição do Quick Chat Dock**:
   - `WorkspaceQuickChatDock` (`right-5`, `w-14`) sobrepõe o 4º card de KPI e controles alinhados à direita em viewports `>= 840px`.
6. **Mistura e duplicação de módulos em `workspace-navigation.ts`**:
   - `/workspace/extensoes` em `tourism-trips` (nicho) e `settings` (corporativo).
   - `/workspace/configuracoes/pwa` duplicado entre `tourism-marketing`, `marketing` e `settings`.
   - `/workspace/relatorios/metas` e `/workspace/turismo/minhas-vendas` duplicados em `tourism-commercial`, `tourism-finance` e `finance`.
   - `/workspace/qualidade` e `/workspace/configuracoes/conformidade` duplicados em `governance-audit`.
   - `/workspace/automacoes?contexto=marketing` duplicado dentro de `GROUP_MARKETING_CAMPAIGNS`.

## 2. Requisitos (EARS)
- **WHEN** o usuário acessa `/workspace` em viewport expandido (`>= 840px`), **THE** `WorkspaceShell` **SHALL** renderizar o seletor de empresa e o menu unificado de perfil exclusivamente no trilho principal (`w-14 bg-rail`), mantendo a sidebar contextual (`w-56 bg-sidebar`) recolhida por padrão e livre de perfil/switcher/CTA gigante.
- **WHEN** o usuário abre a sidebar contextual em qualquer vertical, **THE** `WorkspaceShell` **SHALL** exibir exclusivamente o título do setor, badge opcional, os submódulos filtrados por nicho/RBAC e o link de ajuda.
- **WHEN** o usuário acessa o menu unificado de perfil (`WorkspaceProfileMenu`), **THE** sistema **SHALL** preservar 100% das ações existentes (Meu Perfil, Notificações, Configurações, Sessões e Dispositivos, Segurança, Instalar App, Criar Nova Empresa, Trocar Empresa, Painel Admin Master exclusivo para `isPlatformAdmin`, e Sair).
- **WHEN** o usuário visualiza páginas do `/workspace` em `>= 840px`, **THE** layout **SHALL** reservar folga lateral direita (`padding-right: 5.5rem`) para impedir oclusão de cards/tabelas pelo `WorkspaceQuickChatDock`.
- **WHEN** o usuário navega em `/admin-master` em `>= 840px`, **THE** `AdminShell` **SHALL** manter os atalhos globais `Workspace` e `Vitrine` no trilho principal sem duplicá-los no header.
- **WHEN** qualquer nicho é resolvido via `workspace-navigation.ts`, **THE** resolução **SHALL** manter 100% das rotas válidas no `routeTree.gen.ts`, preservar os 12 supermódulos canônicos e eliminar duplicações intra-nicho de módulos mestres/configurações.

## 3. Escopo de Arquivos
- `src/components/workspace/workspace-profile-menu.tsx` (novo)
- `src/components/workspace/workspace-account-switcher.tsx` (edicao cirurgica: modo `compact`)
- `src/components/workspace/workspace-shell.tsx` (edicao cirurgica)
- `src/routes/admin-master.tsx` (edicao cirurgica)
- `src/styles.css` (edicao cirurgica: clearance do dock direito)
- `src/lib/workspace-navigation.ts` (edicao cirurgica: deduplicacao e separacao master/vertical)
- `src/components/workspace/__tests__/workspace-multicolumn-and-quick-chat.test.tsx` (novas assercoes de regressao)

## 4. Critérios de Aceite
- Testes Vitest de navegação, supermódulos, plano e multicolumn passam 100%.
- `npm run typecheck` sem erros nos arquivos alterados.
- `npm run build` aprovado com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` sem novas violações P0/P1.
- Registro em `docs/design/DECISIONS.md`.
