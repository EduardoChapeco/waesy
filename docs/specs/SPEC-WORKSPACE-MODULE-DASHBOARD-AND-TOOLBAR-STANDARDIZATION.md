# SPEC-WORKSPACE-MODULE-DASHBOARD-AND-TOOLBAR-STANDARDIZATION

## 1. Contexto e Diagnóstico do Sistema
Auditoria transversal das 212 rotas `/workspace/*` identificou fragmentação estrutural:
1. **Poluição de Telas Operacionais com KPIs Inline:** 57 rotas do Workspace exibem grids de KPIs (`grid-cols-2 lg:grid-cols-4` / `KpiMetricCard`) diretamente acima de listas, tabelas e quadros operacionais (ex.: `/workspace/crm`), empurrando o conteúdo principal para baixo e violando o princípio de Silêncio Visual (`DESIGN.md` C.2).
2. **Ausência de Módulo Dashboard Especializado por Domínio:** Módulos como CRM, Tarefas, Suporte, Pedidos, Financeiro e RH misturam métricas resumidas nas abas operacionais em vez de possuírem um módulo/aba `Dashboard` dedicado com KPIs especializados, funil, saúde de carteira e canais.
3. **Inconsistência de Menus, Abas e Toolbars:** Apenas 37 de 212 rotas usam `WorkspaceCanonicalToolbar`. As 175 restantes implementam cabeçalhos ad-hoc, botões duplicando abas no topo, e em `/workspace/crm` (linha 594) um bug de classe CSS (`className="grid flex ..."`) empilha o campo de busca, o botão `Filtros` e o botão `+ Novo Cliente` em 100% da largura verticalmente, além de duplicar o CTA primário com `Cadastrar Primeiro Cliente` no `EmptyState`.

## 2. Requisitos em Sintaxe EARS

### R1 — Separação Estrita entre Operação e Dashboard de Módulo
- **WHEN** o usuário acessa qualquer aba operacional de um módulo do Workspace (`Clientes`, `Funil de Vendas`, `Lista`, `Kanban`, `Pedidos`, `Tarefas`, etc.), **THE SYSTEM SHALL** renderizar exclusivamente a `WorkspaceCanonicalToolbar` e a superfície operacional (tabela, kanban, lista ou calendário), sem grids de KPIs inline acima do conteúdo.
- **WHEN** o usuário seleciona a aba `Dashboard` (ou aciona o botão `Dashboard` / `Métricas` na `WorkspaceCanonicalToolbar`), **THE SYSTEM SHALL** exibir o módulo Dashboard especializado daquela vertical com KPIs reais, conversão de funil, canais de aquisição e rankings calculados a partir de dados reais do BFF (zero mocks ou fallbacks sintéticos).

### R2 — Padronização Universal de Toolbars (`WorkspaceCanonicalToolbar`)
- **WHEN** qualquer rota de listagem, gestão ou visão múltipla do Workspace é renderizada, **THE SYSTEM SHALL** utilizar `WorkspaceCanonicalToolbar` como barra única de navegação interna (Tier 1: abas segmentadas + alternador de visão + acionador de Dashboard/Colunas; Tier 2: busca proporcional + filtros consolidados em Popover/BottomSheet + ações secundárias + no máximo 1 CTA primário).
- **IF** a superfície atual está em estado vazio (`EmptyState`) e a `WorkspaceCanonicalToolbar` já expõe o CTA primário (`variant="default"`), **THE SYSTEM SHALL NOT** exibir um segundo botão primário concorrente no corpo da tela (respeitando `AGENTS.md` B.8).

### R3 — Design Bidirecional & Governança Sem Hardcoding
- **WHERE** rótulos de entidades, estágios de funil e canais variam por nicho (`tourism`, `gastronomy`, `services`, `real_estate`, `retail`, etc.), **THE SYSTEM SHALL** resolver nomenclaturas dinamicamente via `useNicheTaxonomy()` / `useNicheTranslation()` e `store` settings, propagando o mesmo padrão visual e semântico bidirecionalmente entre Workspace, CMS e Vitrine.

## 3. Escopo de Implementação — Onda 1 (CRM como Referência Canônica)
1. `src/components/workspace/crm/crm-dashboard-view.tsx` (Novo): Módulo Dashboard especializado de CRM com:
   - KPIs de Carteira: Total de Contatos, Taxa de Ativação, Novos (30d), LTV Total e Ticket Médio.
   - Funil de Leads: Distribuição por estágio (`Novos`, `Em Contato`, `Convertidos`, `Perdidos`), Taxa de Conversão e Valor Potencial em Pipeline.
   - Origem de Aquisição: Distribuição real dos clientes por canal (`WhatsApp`, `Balcão / Direto`, `Site`, `Indicação`, `Instagram`).
   - Top Clientes por LTV: Ranking real dos maiores clientes da carteira com acesso direto ao perfil.
2. `src/routes/workspace.crm.tsx` (Refatoração Cirúrgica):
   - Substituir cabeçalho redundante (`Funil Comercial` / `Base Completa`), strip manual de abas e barra `grid flex` quebrada por `WorkspaceCanonicalToolbar` unificada.
   - Adicionar aba dedicada `Dashboard` (`id: "dashboard"`) como visão analítica especializada do CRM, mantendo `Clientes` (operacional limpa), `Funil de Vendas`, `Personas`, `Leads WhatsApp`, `Dia a Dia (Carteira)` e `Rotas GPS`.
   - Remover os 4 cards de KPI inline da aba `Clientes` e remover o botão primário duplicado no `EmptyState` quando a toolbar já fornece `+ Novo Cliente`.

## 4. Plano de Propagação (Ondas Subsequentes)
- **Onda 2 (Operação Core):** `workspace.tarefas.tsx`, `workspace.suporte.tsx`, `workspace.pedidos.index.tsx`, `workspace.clientes.index.tsx`, `workspace.orcamentos.index.tsx`.
- **Onda 3 (Financeiro & RH):** `workspace.financeiro.index.tsx`, `workspace.financeiro.recebiveis.tsx`, `workspace.financeiro.contas-pagar.tsx`, `workspace.rh.index.tsx`, `workspace.rh.ponto.tsx`.
- **Onda 4 (Marketing, Turismo & Verticais):** `workspace.marketing.anuncios.tsx`, `workspace.turismo.index.tsx`, `workspace.turismo.oportunidades.tsx`, `workspace.eventos.index.tsx`.

## 5. Critérios de Aceite e Evidências
- `npm run typecheck` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` sem novas violações P0/P1.
- `npm run build` com Exit Code 0.
- Zero classes `grid flex` conflitantes, zero KPIs inline em abas operacionais do CRM, e 1 único CTA primário visível na aba `Clientes`.
