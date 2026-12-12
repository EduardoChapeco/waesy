# SPEC-BEAUTY-VERTICAL-PROFESSIONALS-REFACTOR

## 1. Contexto e Diagnóstico End-to-End
1. **Desalinhamento de Módulos na Vertical Beleza (`beauty_salon`, `barbershop`, `aesthetics_clinic`)**:
   - `src/lib/workspace-navigation.ts` agrupava `beauty_salon`, `barbershop`, `aesthetics_clinic`, `healthcare`, `dental`, `psychology`, `services` e `organizations` no mesmo bloco `rawGroups`, expondo `GROUP_B2B_PROCUREMENT` (`Licitações e B2B`: Compras B2B, Licitações, Viagens da Empresa), duplicando `/workspace/pdv` (`GROUP_SERVICES_CATALOG` e `GROUP_COMMERCIAL_SALES`), duplicando `/workspace/clientes` (`GROUP_CRM_CLIENTS` e `GROUP_SERVICES_CATALOG`) e exibindo `Patrocinadores` / `Canais de Venda Externos` em `GROUP_MARKETING_CAMPAIGNS`.
2. **Mistura de Profissionais com Recursos Físicos na Agenda**:
   - `src/routes/workspace.agenda.recursos.tsx` era rotulada como `"Profissionais"` no menu lateral, mas renderizava título `"Recursos"`, CTA `"Novo Recurso"`, modal `"Novo Recurso da Agenda"`, campo `"Nome do Recurso / Profissional *"` e seletor misturando `"Profissional / Atendente"`, `"Sala / Espaço Físico"` e `"Equipamento / Máquina"`.
   - Consumidores (`manual-appointment-modal.tsx`, `booking-drawer-sheet.tsx`, `workspace.agenda.index.tsx`) também misturavam rótulos e listas de pessoas com salas/equipamentos.

## 2. Requisitos em Sintaxe EARS
- **REQ-01**: WHEN `resolveWorkspaceNavigation` resolver a navegação para `beauty_salon`, `barbershop` ou `aesthetics_clinic` (bem como `healthcare`, `dental`, `psychology`), THE SYSTEM SHALL omitir `GROUP_B2B_PROCUREMENT` (`/workspace/b2b`, `/workspace/licitacoes`, `/workspace/empresa/viagens`).
- **REQ-02**: WHEN `resolveWorkspaceNavigation` resolver os grupos de `beauty_salon`, `barbershop` ou `aesthetics_clinic`, THE SYSTEM SHALL fornecer grupo comercial e de catálogo/agenda sem rotas duplicadas (`/workspace/pdv`, `/workspace/clientes`) e campanha de marketing focada em aquisição local/social (sem `Patrocinadores` e `Canais de Venda Externos`).
- **REQ-03**: WHEN o usuário acessar `/workspace/agenda/recursos`, THE SYSTEM SHALL separar estritamente **Profissionais** (`resource_type === "person"`) de **Salas & Equipamentos** (`resource_type === "room" | "equipment"`) em abas distintas com formulários, placeholders, títulos e ações dedicadas ao nicho ativo.
- **REQ-04**: WHEN o usuário criar ou editar na aba **Profissionais**, THE SYSTEM SHALL fixar `resource_type = "person"` sem exibir seletor de sala/equipamento.
- **REQ-05**: WHEN o usuário criar ou editar na aba **Salas & Equipamentos**, THE SYSTEM SHALL restringir `resource_type` a `"room"` ou `"equipment"` sem misturar pessoas.
- **REQ-06**: WHEN `BookingDrawerSheet` ou `ManualAppointmentModal` listar opções de atendimento, THE SYSTEM SHALL separar profissionais (`person`) de espaços físicos (`room`/`equipment`), exibindo apenas profissionais no seletor público de preferência de atendimento (salvo quando houver apenas espaços cadastrados).

## 3. Escopo de Arquivos Autorizados
- `src/lib/workspace-navigation.ts`
- `src/routes/workspace.agenda.recursos.tsx`
- `src/routes/workspace.agenda.index.tsx`
- `src/components/booking/manual-appointment-modal.tsx`
- `src/components/booking/booking-drawer-sheet.tsx`
- `src/components/workspace/dashboard/PolymorphicDashboardRenderer.tsx`
- `src/lib/__tests__/workspace-navigation-pillars.test.ts`

## 4. Critérios de Aceite e Evidência
- Testes unitários em `workspace-navigation-pillars.test.ts` validando ausência de `licitacoes`/`b2b`/`viagens` e ausência de duplicidade em `beauty_salon`, `barbershop` e `aesthetics_clinic`.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado.
