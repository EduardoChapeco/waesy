# SPEC: Refatoração End-to-End de Serviços da Agenda (`/workspace/agenda/servicos`)

## 1. Contexto e Diagnóstico
Auditoria ponta a ponta na rota `/workspace/agenda/servicos` (`src/routes/workspace.agenda.servicos.index.tsx`), camada BFF (`src/services/booking.functions.ts`, `src/services/services-erp.functions.ts`) e módulos vinculados (`booking_service_resources`, `service_consumed_materials`, `service_collaborator_splits`, `service_packages`, `booking_appointments`, `manual-appointment-modal.tsx`) identificou:
1. **Isolamento Multi-Tenant:** `listBookingServices()` não filtrava por `store_id` nem retornava serviços `archived`, expondo serviços de outras lojas no workspace e ocultando serviços arquivados.
2. **Perda de Persistência no Editor:** Campos locais (`default_commission_type`, `default_commission_value`, `price_type`, `additional_cost_reais`, `return_days`, `seoGeo`) não eram persistidos no banco, enquanto colunas reais do banco (`modality`, `included_items`, `buffer_minutes_before`, `buffer_minutes_after`, `allows_overbooking`) e a tabela pivô `booking_service_resources` não tinham UI no editor.
3. **Ausência de Seleção Múltipla e Ações em Lote:** A listagem não possuía seleção individual, seleção total/filtrada, duplicação, alternância de status, edição em lote, vinculação de recursos em lote, exportação CSV ou exclusão segura em lote.
4. **Acessibilidade & Mobile:** Falta de visualização responsiva para mobile (`< 600px`), botões sem piso de 44px no mobile, ausência de `ErrorState` com retry e `Skeleton` estruturado.

## 2. Requisitos em Sintaxe EARS
- **[EARS-01] Isolamento Multi-Tenant:** Quando o operador acessar `/workspace/agenda/servicos` ou abrir o modal de agendamento manual, o sistema DEVE consultar `listWorkspaceBookingServices` autenticado e filtrado estritamente por `store_id` do tenant ativo, retornando serviços `active` e `archived` com contagens reais de recursos, insumos, comissões, pacotes e agendamentos.
- **[EARS-02] Seleção Múltipla (Multi-Select):** Na listagem de serviços (desktop e mobile), o sistema DEVE permitir selecionar/desmarcar itens individuais, selecionar/desmarcar todos os itens visíveis no filtro atual (com estado indeterminado parcial) e limpar a seleção.
- **[EARS-03] Barra de Ações em Lote:** Enquanto `selectedIds.length > 0`, o sistema DEVE exibir uma barra contextual com ações em lote persistentes:
  - Ativar selecionados (`status = 'active'`)
  - Arquivar selecionados (`status = 'archived'`)
  - Duplicar selecionados (clonando serviço, `booking_service_resources`, `service_consumed_materials` e `service_collaborator_splits`)
  - Editar em lote (atualizar categoria, modalidade, duração ou ajuste percentual/fixo de preço)
  - Vincular profissional/espaço em lote (`booking_service_resources`)
  - Exportar CSV dos selecionados
  - Excluir selecionados (exclusão permanente quando não houver agendamentos vinculados; arquivamento seguro automático com relatório claro quando houver histórico em `booking_appointments`)
- **[EARS-04] Ações Individuais Completas:** Cada serviço DEVE oferecer via `CrudActionsMenu`: Editar, Duplicar, Ver na Vitrine (`/agendar/$id`), Ativar/Arquivar e Excluir.
- **[EARS-05] Editor 100% Persistente e Conectado:** O editor (`ServiceEditorSheet`) DEVE persistir 100% dos campos exibidos nas tabelas reais do Postgres:
  - `booking_services`: `title`, `description`, `duration_minutes`, `price_cents`, `category`, `gender_target`, `modality`, `image_url`, `status`, `included_items`, `buffer_minutes_before`, `buffer_minutes_after`, `allows_overbooking`, `guidelines`, `cancellation_policy`.
  - `booking_service_resources`: vínculo com profissionais e espaços físicos (`booking_resources`).
  - `service_consumed_materials`: kit de insumos/materiais com cálculo automático de custo e margem.
  - `service_collaborator_splits`: regra padrão de comissão (`employee_id: null`).
- **[EARS-06] Estados e Design Lint:** A superfície DEVE implementar `Skeleton` (loading), `EmptyState` (vazio), `ErrorState` (erro com retry), alvos táteis >= 44px no mobile (`h-11 min-h-11`), anel `:focus-visible`, zero cores literais e zero classes arbitrárias.

## 3. Arquivos Autorizados
- `src/services/booking.functions.ts`
- `src/components/workspace/agenda/service-editor-sheet.tsx` (novo)
- `src/components/workspace/agenda/service-bulk-actions-bar.tsx` (novo)
- `src/components/workspace/agenda/service-bulk-edit-dialog.tsx` (novo)
- `src/routes/workspace.agenda.servicos.index.tsx`
- `src/components/booking/manual-appointment-modal.tsx`
- `src/services/__tests__/booking-services-bulk.test.ts` (novo)
- `docs/design/DECISIONS.md`
