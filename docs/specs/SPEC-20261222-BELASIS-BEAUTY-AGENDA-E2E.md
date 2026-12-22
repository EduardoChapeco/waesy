# SPEC-20261222 — Evolução E2E do Ecossistema de Beleza, Agendamentos, Comandas, Profissionais, Comissões e Prontuário (Padrão Belasis / Avec)

## 1. Contexto & Diagnóstico Forense (Verificado em Código Real)
Após auditoria forense das 4 camadas (PostgreSQL/RLS → BFF → Workspace UI → Cliente) e inspeção visual dos screenshots de operação real (`Rafaella Beauty Studio`), foram identificadas as seguintes lacunas e desconexões reais no repositório atual:

1. **Vazamento Multi-Tenant em Contratos (`src/services/contracts.functions.ts`):** `listContracts` utiliza `getIdentity()` (`identity.store_id`) sem reconciliar com `resolveTenantStoreId()`, podendo exibir contratos de outra empresa do mesmo usuário após troca de tenant.
2. **Sobreposição de Nomenclatura na Sidebar de Beleza (`src/lib/niches/niche-dictionary.ts` / `niche-semantics.ts`):** O rótulo `"Serviços & Homecare"` para o catálogo de varejo duplica visualmente o módulo `"Serviços"` da Agenda. Deve ser clarificado para `"Produtos Homecare"` no nicho `beauty_salon` (preservando demais nichos intactos).
3. **Desconexão Financeira & de Comissões na Conclusão de Agendamento (`src/services/booking.functions.ts`):**
   - `beneficiaryId` atribuía comissão a `completed_by || identity.id` (recepcionista) em vez do profissional vinculado (`booking_resources.employee_id`).
   - Atendimentos pagos via Passe/Pacote (`appt.pass_id`) não geravam comissão para o profissional executor.
   - A conclusão não registrava lançamento em `financial_transactions` (deixando DRE e Dashboard zerados), fixava `payment_method = "other"` e não repassava `consumedProductsCostCents` para o cálculo da Lei do Salão Parceiro (`commission-orchestrator.server.ts`).
4. **Ausência de Comanda Eletrônica de Salão (`src/routes/workspace.pdv.comandas.tsx`):** A rota `/workspace/pdv/comandas` opera exclusivamente no paradigma de Mesas de Restaurante. Para nichos de beleza/serviços/clínicas, deve bifurcar para **Comandas de Atendimento** (serviços + produtos homecare + abatimento de pacote + forma de pagamento + desconto/gorjeta + fechamento atômico), preservando 100% do fluxo de Mesas para gastronomia.
5. **Lacunas Funcionais da Agenda vs Belasis (`workspace.agenda.index.tsx`, `booking.functions.ts`, `manual-appointment-modal.tsx`):**
   - Falta **Bloqueio de Horário** (`booking_resource_blocks`) respeitado por `getAvailableSlots` (online e interno).
   - Falta **Intervalo de Almoço/Pausa** (`break_start`/`break_end`) em `booking_resource_availabilities` respeitado por `getAvailableSlots`.
   - Falta **Encaixe Rápido** controlado pela recepção e busca de cliente CRM no `ManualAppointmentModal`.
   - Falta **Visão Mensal** e **Lista de Espera** (`booking_waitlist`) na Agenda.
   - Falta **Perfil Completo de Profissional** em `workspace.agenda.recursos.tsx` (avatar, especialidade, comissão padrão %, vínculo com colaborador do workspace, cor na agenda, toggle agenda online, telefone/email, intervalo diário).
6. **Prontuário & Anamnese Órfãos / Bloqueados (`booking.functions.ts`, `workspace.agenda.index.tsx`):**
   - `updateAppointmentClinicalNotes` (`formula_notes`, `service_checklist`, `return_reminder_at`) já existe no banco e no BFF mas não possui nenhuma UI conectada.
   - `addClinicalRecord` lança erro bloqueante para clientes walk-in/guest (`!appt.customer_id`) e não expõe upload/visualização de fotos Antes/Depois (embora `crm_clinical_records.attachments` já exista no schema).
7. **Limpeza de Legado (`workspace.agenda.servicos.index.tsx`):** Remoção de imports/uso legados de `PageHeader` e `StatTile`.

---

## 2. Requisitos em Sintaxe EARS

- **[EARS-TENANT-01]** QUANDO o usuário listar contratos ou pastas de contratos no Workspace, O SISTEMA DEVE resolver o `store_id` ativo via `resolveTenantStoreId()` (fail-closed), impedindo vazamento de contratos entre lojas do mesmo usuário.
- **[EARS-FIN-02]** QUANDO um atendimento agendado for concluído via `updateAppointmentStatus` ou `completeAppointmentCheckout`, O SISTEMA DEVE:
  1. Resolver o profissional beneficiário real a partir de `booking_resources.employee_id` (ou override explícito) antes de recorrer ao operador logado.
  2. Calcular e gravar comissão idempotente via `recordTransactionalCommissionServer`, inclusive para atendimentos liquidados por Passe/Pacote (usando `unit_price_cents` do passe ou preço do serviço) e deduzindo `consumedProductsCostCents` conforme a Lei do Salão Parceiro.
  3. Registrar a receita de forma idempotente em `financial_transactions` (alimentando DRE e Dashboard) e em `cash_register_entries` (quando houver caixa aberto) com o `payment_method` selecionado (`pix`, `credit_card`, `debit_card`, `cash`, `package_credit`, `other`).
  4. Processar itens extras (produtos homecare / adicionais) com baixa de estoque e persistência auditável.
- **[EARS-COMANDA-03]** QUANDO uma loja de nicho de serviços/beleza/estética/barbearia/saúde acessar `/workspace/pdv/comandas`, O SISTEMA DEVE exibir a visão **Comandas de Atendimento**, mantendo 100% intacta a visão de **Mesas de Salão** para gastronomia/restaurantes/bares.
- **[EARS-AGENDA-04]** QUANDO um profissional possuir bloqueio em `booking_resource_blocks` ou intervalo (`break_start`/`break_end`) em `booking_resource_availabilities`, O SISTEMA DEVE omitir automaticamente os horários conflitantes em `getAvailableSlots` (tanto na agenda interna quanto no agendamento público).
- **[EARS-AGENDA-05]** QUANDO a recepção criar um agendamento manual com modo **Encaixe** ativado, O SISTEMA DEVE permitir gravar o horário informado mesmo fora da grade livre padrão, sinalizando `is_overbooking_fit = true`, e permitir selecionar cliente diretamente da base CRM.
- **[EARS-AGENDA-06]** ENQUANTO o operador estiver em `/workspace/agenda`, O SISTEMA DEVE disponibilizar visão **Mensal**, gestão de **Bloqueios de Horário**, gestão de **Lista de Espera** e modal de **Fechamento / Comanda do Atendimento**.
- **[EARS-PRO-07]** QUANDO o gestor cadastrar ou editar um profissional em `/workspace/agenda/recursos`, O SISTEMA DEVE permitir configurar foto/avatar, especialidade, telefone/email, colaborador vinculado (`employee_id`), comissão padrão %, cor na grade, disponibilidade para agenda online, serviços vinculados e intervalo diário (`break_start`/`break_end`), com fallback gracioso caso a migration ainda não tenha sido aplicada no ambiente remoto.
- **[EARS-CLINICAL-08]** QUANDO o profissional abrir o histórico/prontuário de qualquer agendamento (inclusive cliente walk-in sem `customer_id`), O SISTEMA DEVE permitir registrar anamnese/evolução/alerta de alergia com fotos **Antes/Depois** (`attachments`), além de editar e persistir **Fórmula Química**, **Checklist de Atendimento** e **Data de Retorno** via `updateAppointmentClinicalNotes`.
- **[EARS-DESIGN-09]** TODOS os novos controles e superfícies DEVEM cumprir `AGENTS.md` (B.4/B.8/B.26/B.31): zero `!important`, zero cores hex/rgb literais fora de tokens, zero classes arbitrárias com colchetes, zero containeritis (DL-31), alvos táteis >= 44px (`h-11 min-h-11`) e `:focus-visible:ring-2`.

---

## 3. Escopo de Arquivos Autorizados (Mutação Cirúrgica)
- **Migration SQL (aditiva, idempotente, NÃO aplicada remotamente sem aprovação):**
  - `supabase/migrations/20270917000000_belasis_beauty_agenda_comandas_complete.sql`
- **Camada BFF (`src/services/`):**
  - `src/services/contracts.functions.ts` (fix tenant resolution em `listContracts`)
  - `src/services/booking.functions.ts` (fix comissão/DRE/insumos, `completeAppointmentCheckout`, bloqueios, waitlist, recursos ricos, prontuário com fotos + walk-in fallback, `getAvailableSlots` com bloqueios e intervalos)
- **Camada Lib (`src/lib/`):**
  - `src/lib/niches/niche-dictionary.ts` e `src/lib/niches/niche-semantics.ts` (desambiguar `"Produtos Homecare"` para `beauty_salon`)
- **Camada UI (`src/components/` e `src/routes/`):**
  - `src/components/booking/appointment-checkout-modal.tsx` (novo — Fechamento/Comanda do Atendimento)
  - `src/components/booking/salon-comandas-board.tsx` (novo — Comandas de Atendimento para nichos de beleza/serviços)
  - `src/components/booking/resource-block-and-waitlist-modals.tsx` (novo — Bloqueio de Horário + Lista de Espera)
  - `src/components/booking/manual-appointment-modal.tsx` (busca CRM + modo encaixe + fórmula inicial)
  - `src/routes/workspace.agenda.index.tsx` (visão mensal, bloqueios, waitlist, checkout/comanda, prontuário completo com Antes/Depois + Fórmula/Checklist/Retorno)
  - `src/routes/workspace.agenda.recursos.tsx` (perfil completo do profissional + intervalo diário + vínculo colaborador/comissão)
  - `src/routes/workspace.pdv.comandas.tsx` (bifurcação limpa: Gastronomia → Mesas intacto | Serviços/Beleza → `SalonComandasBoard`)
  - `src/routes/workspace.agenda.servicos.index.tsx` (remoção de `PageHeader` e `StatTile` legados)
- **Testes Automatizados:**
  - `src/services/__tests__/belasis-beauty-agenda-e2e.test.ts` (testes positivos, negativos, multi-tenant, cálculo de slots com bloqueios/almoço, comissão em passe/pacote e profissional real, prontuário walk-in).

---

## 4. Critérios de Aceite & Evidências
- [ ] Migration SQL idempotente criada com RLS estrito (`ENABLE/FORCE ROW LEVEL SECURITY` e isolamento por `store_id`).
- [ ] Testes unitários e de regressão passando em `vitest run src/services/__tests__/belasis-beauty-agenda-e2e.test.ts`.
- [ ] `node scripts/design-lint.mjs` sem novas violações P0/P1 nos arquivos criados/modificados.
- [ ] `npm.cmd run build` concluído com Exit Code `0`.
- [ ] Registro de decisão arquitetural em `docs/design/DECISIONS.md`.
