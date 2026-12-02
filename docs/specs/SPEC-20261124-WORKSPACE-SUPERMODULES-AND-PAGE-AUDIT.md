# SPEC-20261124-WORKSPACE-SUPERMODULES-AND-PAGE-AUDIT

## Status
Aprovada para execução imediata — 2026-11-24

## Escopo Delimitado
- `src/lib/workspace-navigation.ts`
- `src/components/workspace/workspace-shell.tsx`
- `src/components/workspace/workspace-sidebar-flyout.tsx`
- `src/routes/workspace.tsx`
- `src/routes/workspace.index.tsx`
- `src/routes/workspace.onboarding.index.tsx`
- `src/routes/workspace.configuracoes.index.tsx`
- `src/routes/workspace.turismo.aereos.tsx`
- `src/routes/workspace.turismo.radar.tsx`
- `src/routes/workspace.turismo.reacomodacao.tsx`
- `src/services/onboarding.functions.ts`
- `src/lib/__tests__/workspace-supermodules-e2e.test.ts`
- `src/lib/__tests__/workspace-navigation-pillars.test.ts`
- `src/services/niche-isolation-and-routing.test.ts`
- `src/services/__tests__/food-delivery-and-dispatch.test.ts`

## Requisitos EARS

### R1 — Supermódulo Temporário `Ativação` com Auto-Ocultação
- **WHILE** o onboarding do nicho da empresa estiver incompleto (`< 100%`) e não dispensado pelo usuário, **THE SYSTEM SHALL** exibir o supermódulo dedicado `Ativação` (`id: "ativacao"`) na rail principal com progresso real.
- **WHEN** o onboarding atingir `100%` (`onboarding_completed = true` ou `onboarding_progress >= 100`) ou for concluído/arquivado pelo usuário (`onboarding_dismissed = true`), **THE SYSTEM SHALL** ocultar automaticamente o supermódulo `Ativação` da rail principal, preservando acesso discreto dentro de `Configurações` (`/workspace/configuracoes` e submenu `Configurações`).

### R2 — Arquitetura de Supermódulos Coesos (Máximo 9 Ícones Principais na Rail)
- **UBIQUITOUS**: A rail principal (`getMasterSidebarPillars`) DEVE concentrar cada domínio lógico em até 9 supermódulos coesos (mais `Ativação` enquanto ativa), respeitando nicho (`niche-ssot.ts`) e plano (`module-plan-governance.ts`):
  1. `Início` (`overview`): Visão Geral, Relatórios, Tarefas.
  2. `Comercial` (`comercial`): ciclo comercial adaptado ao nicho (no Turismo: Funil CRM, Cotações, Propostas, Orçamentos, Oportunidades, Vendas, Metas & Comissões).
  3. `Operação do Nicho` (`operacao`): no Turismo, `Viagens & Embarques` unificando Viagens/Reservas, Grupos & Excursões, Embarques, Vouchers, Malha Aérea, Frota, Reacomodação, Viagens Corporativas, Fornecedores, Destinos, Hotéis, Vistos e Documentos; nos demais nichos, apenas submódulos reais sem vazamento.
  4. `Clientes & Suporte` (`clientes`): Carteira de Clientes (360º), Suporte (Tickets), Avaliações, Qualidade.
  5. `Atendimento` (`atendimento`): Visão Geral, **Chat** (`externalNewTab: true`, `target="_blank"`), Canais WhatsApp, Grupos, Filas, Atendentes, Horários, Automações & Campanhas, Notificações.
  6. `Financeiro & Documentos` (`financeiro`): Financeiro, Contratos (SignFlow), Faturas & Cobranças, Fiscal.
  7. `Vitrine & Marca` (`vitrine`): App Oficial, Páginas (OmniBuilder), Bio Link, Brand Kit, Catálogo/Ofertas, Marketing & Anúncios.
  8. `Inteligência (IA)` (`inteligencia`): **Copilot** (`externalNewTab: true`, `target="_blank"`), Squads & Skills, Radar & Viabilidade, SimLab, Créditos IA.
  9. `Configurações` (`configuracoes`): Dados da Empresa, Planos & Módulos, Equipe/RH, Integrações, Domínios & App, Privacidade e acesso discreto à Ativação.
- **UBIQUITOUS**: 100% das rotas expostas na navegação DEVEM existir em `src/routeTree.gen.ts` (zero 404).

### R3 — Revisão Página a Página (`workspace.index.tsx` e Subrotas)
- **UBIQUITOUS**: A `Visão Geral` (`workspace.index.tsx`), `Configurações` (`workspace.configuracoes.index.tsx`) e rotas de Turismo DEVEM usar terminologia dinâmica por nicho (sem `"Loja Aberta"`/`"Loja reaberta"`/`"Loja pausada"` em agências de turismo, clínicas ou serviços).
- **UBIQUITOUS**: O banner de avaliação/plano em `workspace.index.tsx` SÓ DEVE ser exibido quando aplicável (`trialing` ou `past_due` em empresas não isentas/master), com link direto para `/workspace/configuracoes/planos` e sem textos genéricos pós-criação.
- **UBIQUITOUS**: Cada tela DEVE conter no máximo 1 CTA primário (`variant="default"` / `bg-primary`), botões padronizados via `<Button>` (`rounded-lg`, `h-11` no mobile `DL-14`, `:focus-visible:ring-2` `DL-15`), zero `as never` para 404 e zero `Containeritis` (`DL-31`).

## Critérios de Aceite e Evidência
- Mapa completo da nova árvore (`Supermódulo | Submódulos/Rotas | Visibilidade por Nicho/Plano | Status`).
- Testes Vitest validando auto-ocultação de `Ativação` em 100% e ao arquivar, isolamento de Turismo sem vazamento de outros nichos, validade 100% das rotas em `src/routeTree.gen.ts` e abertura em nova aba (`externalNewTab` / `target="_blank"`) para `Chat` e `Copilot`.
- Exit Code 0 em `design-lint --ratchet`, `audit-interactive-buttons`, `vitest`, `typecheck` e `build`.
