# SPEC-20261227 — Motor Unificado de Atendimento a Domicílio / In-Loco & Bifurcação Comanda vs OS

## 1. Benchmark BigTech (Fresha, Booksy, Singu, Jobber, ServiceTitan, Urban Company)
- **Ativação explícita por loja:** Negócio físico não vê `Rotas GPS` nem fluxos de deslocamento se não habilitar `at_home` / `in_loco`.
- **Habilitação por profissional:** Cada profissional (`booking_resources`) ativa/desativa `offers_home_service`, pode sobrescrever taxa/raio e escolhe entre **seguir horário padrão de domicílio da loja** ou **definir horário próprio de domicílio**.
- **Precificação transparente de deslocamento:** Taxa fixa base, raio gratuito (km), adicional por km, faixas/zonas de distância ou isenção por pedido mínimo (`min_order_free_cents`), exibidos antes da confirmação.
- **Bifurcação de documento por nicho:**
  - `comanda`: `beauty_salon`, `barbershop`, `aesthetics_clinic`, `healthcare`, `dental`, `psychology`, `vet_petshop`, `pet`.
  - `service_order` (OS): `automotive`, `tech_repair`, `rental`, `services` (assistência/instalação/manutenção in-loco).
  - `booking`: `education`, `legal`, `law_firm`, `accounting`, `events`, `real_estate`, `tourism`, `jobs`, `news`, `organizations`.

## 2. Achados da Auditoria
1. `src/routes/workspace.crm.tsx:374` exibia `Rotas GPS` incondicionalmente para salões físicos (`Rafaella Beauty Studio`).
2. `stores.settings.order_types` em `workspace.configuracoes.index.tsx` não oferecia toggle `at_home` (domicílio / in-loco) para nichos de serviço/beleza/saúde.
3. `booking_resources` não tinha colunas de domicílio (`offers_home_service`, taxa/raio, horários dedicados).
4. `booking_services` já possuía `travel_fee_cents`, `travel_fee_per_km_cents`, `travel_radius_km` e `home_service_notes`, mas sem suporte multi-modal (`allowed_modalities`) e sem uso em checkout/comanda.
5. `calculateAppointmentCheckoutTotals` (`belasis-booking-rules.ts`) não possuía linha `travelFeeCents` para Comandas.
6. `service_orders` (OS) não possuía `modality`, `service_address`, `distance_km`, `travel_fee_cents` nem `appointment_id`.
7. Onboarding inicial (`fast-company-onboarding.tsx`) não perguntava sobre atendimento a domicílio / in-loco.

## 3. Escopo Executado Nesta Onda
- `src/lib/booking/home-service-rules.ts` (SSOT puro: gating `Rotas GPS`, documento `comanda | service_order | booking`, cálculo de taxa de deslocamento e herança de horário loja vs profissional).
- `src/lib/booking/home-service-rules.test.ts` (testes unitários completos).
- `supabase/migrations/20271227100000_home_service_in_loco_and_os_travel_fees.sql` (aditiva/idempotente; **não aplicada em produção sem confirmação humana**).
- `src/routes/workspace.crm.tsx` (oculta `Rotas GPS` quando a loja não oferece domicílio/in-loco e não é venda externa B2B/imóveis/turismo).
- `src/routes/workspace.configuracoes.index.tsx` (adiciona toggle `Atendimento a Domicílio / In-Loco` em `order_types` para nichos de serviços/beleza/saúde).
- `src/lib/booking/belasis-booking-rules.ts` (adiciona `travelFeeCents` opcional em `calculateAppointmentCheckoutTotals`, sem inflar base de comissão do serviço).
- `src/services/service-orders.functions.ts` (`total_cost_cents = parts + labor + travel` pronto para OS in-loco).

## 4. Próximas Ondas (Pós-Aprovação de Migration em Produção)
1. Aplicar migration `20271227100000` após confirmação humana.
2. Expor toggles/horários de domicílio na UI de `workspace.agenda.recursos.tsx` e `service-editor-sheet.tsx` (`allowed_modalities`).
3. Exibir endereço, distância e taxa de deslocamento em `booking-drawer-sheet.tsx`, `AppointmentCheckoutModal` e `workspace.ordens-servico.index.tsx`.
4. Adicionar pergunta `Atendimento a domicílio / in-loco` no `FastCompanyOnboarding` (`onboarding.empresa.tsx`) para nichos elegíveis.
