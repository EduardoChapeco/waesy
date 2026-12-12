# SPEC-ALL-VERTICALS-E2E-ALIGNMENT

## 1. Objetivo e Escopo
Alinhar de ponta a ponta todas as 7 macro-verticais e 21 nichos do ecossistema Waesy (`src/lib/niches/niche-ssot.ts`), eliminando vazamentos de módulos entre verticais, grupos compartilhados com nomenclatura incorreta, rotas duplicadas entre pilares e desalinhamento de dashboards e catálogo de ferramentas.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Navegação Estratégica Isolada)**: `resolveWorkspaceNavigation` SHALL usar `GROUP_STRATEGY_PLANNING` (`id: "marketing-strategy"`) para nichos fora de Turismo, mantendo `GROUP_TURISMO_STRATEGY` exclusivo do Turismo.
- **REQ-02 (Eliminação de Vazamento B2B/Licitações)**: `resolveWorkspaceNavigation` SHALL remover `GROUP_B2B_PROCUREMENT` (`Compras B2B`, `Licitações`, `Viagens da Empresa`) de `real_estate`, `vehicles`, `beauty_salon`, `barbershop`, `aesthetics_clinic`, `healthcare`, `dental` e `psychology`, restringindo-o a nichos B2B/corporativos (`legal`, `law_firm`, `accounting`, `wholesale`, `services`, `organizations`).
- **REQ-03 (Eliminação de Caixa PDV em Verticais Não-Balcão)**: `resolveWorkspaceNavigation` SHALL usar grupo comercial dedicado sem `/workspace/pdv` para `real_estate`, `vehicles`, `legal`, `law_firm`, `accounting`, `wholesale` e `rental`.
- **REQ-04 (Campanhas Sem Patrocinadores/Marketplaces Fora do Escopo)**: `resolveWorkspaceNavigation` SHALL usar `GROUP_BEAUTY_MARKETING_CAMPAIGNS` (sem `Patrocinadores` e sem `Canais de Venda Externos`) para `beauty_salon`, `barbershop`, `aesthetics_clinic`, `healthcare`, `dental`, `psychology`, `legal`, `law_firm`, `accounting`, `real_estate`, `vehicles`, `rental`, `tech_repair` e `automotive`.
- **REQ-05 (Registro de Módulos)**: `MODULE_REGISTRY.quotes` (`/workspace/turismo/cotacoes`) SHALL habilitar `defaultEnabledNiches: ["tourism"]` apenas, removendo `"services"`.
- **REQ-06 (Todas as Ferramentas Alinhado à Vertical)**: `WorkspaceAllToolsDialog` SHALL filtrar `SECTOR_TOOL_GROUPS` pelas rotas resolvidas para a loja/nicho ativo em `resolveWorkspaceNavigation(activeStore)` (mais rotas universais de apoio), e adaptar `getFrequentToolsForNiche` para todas as verticais (`beauty_salon`/`barbershop`/`aesthetics_clinic`, `healthcare`/`dental`/`psychology`, `real_estate`/`vehicles`, `automotive`/`tech_repair`, `legal`/`accounting`, `tourism`, `gastronomy`, `retail`).
- **REQ-07 (Dashboards Polimórficos Fiéis)**: `PolymorphicDashboardRenderer` SHALL rotear `beauty_salon`, `barbershop`, `aesthetics_clinic`, `healthcare`, `dental`, `psychology` e `vet_petshop` para `AppointmentServicesDashboard` (com `nicheId` canônico), rotear `real_estate` e `vehicles` para `HighValueLeadsDashboard`, e rotear `automotive` e `tech_repair` (OS) para visão operacional de Ordens de Serviço sem cair no dashboard genérico de varejo.
- **REQ-08 (Atalhos Contextuais da Home)**: `workspace.index.tsx` SHALL exibir atalhos fiéis por vertical (sem `/workspace/pdv/comandas` de mesas para salão de beleza e sem `/workspace/ordens-servico` para concessionária `vehicles`).

## 3. Arquivos Autorizados
- `src/lib/workspace-navigation.ts`
- `src/lib/module-registry.ts`
- `src/components/workspace/workspace-all-tools-dialog.tsx`
- `src/components/workspace/dashboard/PolymorphicDashboardRenderer.tsx`
- `src/routes/workspace.index.tsx`
- `src/lib/__tests__/workspace-navigation-pillars.test.ts`
- `src/lib/__tests__/workspace-supermodules-e2e.test.ts`
- `src/services/__tests__/niche-vertical-systems-e2e.test.ts`
