# SPEC-20261207-TRAVEL-CATALOG-GROUPS-E2E-UNIFICATION

## 1. Contexto e Escopo
Auditoria end-to-end da criação, edição, pré-visualização, persistência BFF e exibição pública de **Pacotes Turísticos (`/workspace/catalogo/produtos/novo`, `/$id`, `/_store/produto/$slug`)** e **Grupos & Excursões (`/workspace/turismo/grupos/*`, `/embarque`, `/_store/turismo/*`)** no ecossistema Waesy.

## 2. Requisitos em Sintaxe EARS

### Onda 1 — Vitrine Pública, BFF de Pacotes e Preview
- **REQ-01 (Preservação de `attributes.travel` na Vitrine):** WHEN `getProductBySlug` retorna um produto publicado, THE BFF SHALL preservar os dados públicos de `attributes.travel`, `attributes.travel_package`, `attributes.template_style`, `attributes.showcase_mode` e `attributes.food_specs` sem descartar objetos estruturados e sem vazar campos internos de custo/margem.
- **REQ-02 (Integridade de Loja na Vitrine):** WHEN `getProductBySlug` mapeia `product.store`, THE BFF SHALL incluir `settings`, `segment`, `type` e `whatsapp`, AND SHALL NOT injetar `rating: 5.0` hardcoded (AGENTS.md B.8/B.33).
- **REQ-03 (Contenção de Footer no Preview):** WHEN `TravelPackageDetailView` renderiza com `isInteractivePreview={true}`, THE UI SHALL usar posicionamento `sticky bottom-0` em vez de `fixed bottom-0`, impedindo que a barra de reserva vaze para fora do `ProductPreviewPane` e colida com `ProductEditorStickyBar`.
- **REQ-04 (Fidelidade Editor ↔ Blueprint ↔ Vitrine):** WHEN um pacote possui `room_rates`, voo de volta em `flight_details`, `available_seats`, `boarding_gateways`/`meeting_point`, `itinerary_days` multi-dia, `payment_conditions` (incluindo boleto e sinal) ou `adults_count`/`children_count`, THE `blueprintFromPackage` e `TravelPackageDetailView` SHALL renderizar esses dados sem omissões, sem afirmações hardcoded falsas (bagagem 23kg/transfer) e sem violar B.33 (preço dentro da aba Hospedagem).

### Onda 2 — Editor de Pacotes (`/novo` e `/$id`)
- **REQ-05 (Preço De/Por):** WHEN o usuário altera "Preço Promocional (De)" no `TravelPackageForm`, THE UI SHALL atualizar `compare_at_cents` via `onComparePriceChange` sem sobrescrever `price_cents`.
- **REQ-06 (Atomicidade de Estado no Formulário):** WHEN o usuário seleciona Aeroporto Origem/Destino, Cia Aérea, Destino ou Hotel rápido, THE `TravelPackageForm` SHALL aplicar um único patch atômico sobre `value`, eliminando perda de campos por chamadas sequenciais no mesmo tick.
- **REQ-07 (Eliminação de Stale Closure em `/$id`):** WHEN o usuário edita `travelData`, `nicheAttributes`, `fiscalData` ou `bomItems` em `/workspace/catalogo/produtos/$id` e salva o formulário geral, THE editor SHALL preservar 100% dos atributos atualizados (sem sobrescrever com snapshot antigo de `product.attributes`) e reidratar estados quando `product` mudar.
- **REQ-08 (Paridade `/novo` ↔ `/$id` e Vínculo com Excursão):** WHEN `/workspace/catalogo/produtos/$id` abre um pacote turístico, THE editor SHALL repassar todas as props canônicas ao `TravelPackageForm`, manter apenas 1 CTA primário por superfície, salvar `destination_id`/`hotel_id` e permitir vincular `linked_group_tour_id` de `listAgencyGroupTours`.

### Onda 3 — Grupos & Excursões, Embarque e Poltronas
- **REQ-09 (Visibilidade Pública de Excursões):** WHEN `listPublicTourism` consulta excursões públicas, THE BFF SHALL incluir status `"active"`, `"open"` e `"confirmed"`, tornando visíveis em `/_store/turismo/` as excursões criadas pelo Studio.
- **REQ-10 (Wizard & Duplicação Sem Erro Zod/SQL):** WHEN `createGroupTour` recebe `status: "draft"`, THE BFF SHALL aceitar o status no schema Zod; WHEN `updateGroupTourContent` salva conteúdo com `cruises`, THE BFF SHALL persistir `cruises` em `web_page_config` sem enviar coluna inexistente em `tourism_experiences`; WHEN `updateGroupTourAllocations` altera `seats`, THE BFF SHALL recalcular `total_seats` e `available_seats`.
- **REQ-11 (Embarque Real com Passageiros):** WHEN `getTourBoardingOverview` carrega a tela de embarque, THE BFF SHALL ler `seats` e `boarding_points` das colunas canônicas de `tourism_experiences` (mesclando com `group_tour_boardings`) e validar `identity.store_id`.
- **REQ-12 (Seleção de Poltronas na Vitrine Pública):** WHEN `/_store/turismo/$id` abre `SmartTravelBookingModal`, THE rota SHALL passar `seats={experience.seats}`, e o botão "Voltar" no Passo 4 SHALL retornar ao Passo 2 quando não houver mapa de poltronas.

### Onda 4 — Design System & Ergonomia
- **REQ-13 (Conformidade Design Lint P0/P1):** THE arquivos modificados SHALL manter zero novas violações P0/P1 (DL-31 sem containeritis, DL-15 `:focus-visible`, DL-14 `h-11`, DL-01 tokens semânticos, B.8 sem sombras decorativas ou textos explicativos prolixos) e passar na catraca `node scripts/design-lint.mjs --ratchet`.

## 3. Critérios de Aceite e Evidências
- Testes unitários de regressão aprovados via `npx vitest run`.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` com Exit Code 0.
- Registro consolidado em `docs/design/DECISIONS.md`.
