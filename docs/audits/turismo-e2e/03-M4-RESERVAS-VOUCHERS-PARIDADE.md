# M4 — Reservas, Vouchers, Jornada Pré-Embarque & Paridade com Editor de Propostas

**Escopo:** Gestão de Viagens/Reservas (`tourism_trips`), Emissão/Edição de Vouchers (`travel_vouchers` vs. `tourism_vouchers`), Portal do Viajante (`/viajante/viagem/$id`) e **Comparativo de Paridade** entre o Editor de Propostas (`UnifiedProposalWorkspace` / `StudioSidebarEditor`) e os Criadores/Editores de Voucher & Reserva.
**Status Consolidado:** `PARCIAL / BIFURCADO` (existem duas tabelas concorrentes de vouchers e o editor ativo `VoucherCreationSheet` é raso frente ao Editor de Propostas, enquanto o `VoucherStudio` está órfão).

---

## Bloco A — Narração Conceitual e Fundamento de Negócio (Como Deveria Ser)

1. **Para que serve & Dor que resolve:**
   Após o cliente aceitar a proposta ou comprar um pacote, a agência precisa transformar a venda em **Dossiê Operacional de Viagem** e emitir **Vouchers Oficiais** (aéreo, hotel, transfer, passeio, seguro) com localizadores reais (PNR), horários confirmados, regras de bagagem, contatos de emergência 24h e portal interativo do viajante. Resolve o caos de enviar PDFs soltos de operadoras por WhatsApp e evita embarques perdidos por dados divergentes.
2. **Impacto na Empresa:**
   - **Zero Retrabalho Pós-Venda:** Tudo o que foi montado na Proposta (voos, hotéis, quartos, roteiro, passageiros) deve migrar 100% editável para a Reserva e para os Vouchers.
   - **Experiência Premium (Padrão Concierge):** O viajante acessa `/viajante/viagem/$id` e `/_store/voucher/$token` com cartão Story 9:16, PDF A4, checklist de bagagem na nuvem, boletos e copilot IA aterrado nos documentos reais da viagem.
3. **Casos de Uso Reais:**
   - **CU-M4-01 (Conversão Proposta -> Viagem -> Vouchers Editáveis):** Cliente fecha pacote de 3 trechos aéreos + 2 hotéis + 2 transfers. A viagem nasce pré-preenchida; o agente apenas insere os PNRs emitidos e ajusta um horário de voo alterado sem perder o layout nem recriar nada do zero.
   - **CU-M4-02 (Emissão Avulsa Completa de Voucher):** Cliente comprou apenas hotel + transfer corporativo direto no balcão. O agente abre o Editor de Voucher e consegue editar múltiplos passageiros, múltiplas diárias/quartos, endereço do hotel, horário de pickup, seguro e preview A4/9:16 em tempo real.
   - **CU-M4-03 (Importação OCR de Operadora -> Conciliação):** Agente recebe PDF da CVC/Orinter/InfoTravel, importa via `OperatorVoucherImportSheet`, revisa nas 7 abas (`resumo`, `passageiros`, `voos`, `hospedagem`, `transfers`, `roteiro`, `financeiro`) e aplica atomicamente na viagem e na central de vouchers.
4. **Regras de Negócio & Lógicas:**
   - **Fonte Única da Verdade (SSOT):** Vouchers exibidos na Central (`/workspace/turismo/vouchers`), no Dossiê da Viagem (`/workspace/turismo/viagens/$id`), no Portal do Viajante (`/viajante/viagem/$id`) e no link público (`/_store/voucher/$token`) DEVEM pertencer à mesma entidade relacional vinculada a `trip_id`.
   - **Paridade de Edição:** Tudo que é editável na Proposta (trechos 1:N, conexões, bagagem, hotéis 1:N, quartos, transfers com data/hora, passeios, roteiro, emergência, seguro) deve ser editável na Reserva e no Voucher.

---

## Bloco B — Multifluxos e Passo a Passo Granular (Botão por Botão)

1. **Fluxo A — Proposta Aprovada -> Viagem + Voucher (`convertProposalToTrip`):**
   - Origem: `/workspace/turismo/propostas/$id` -> `Converter em Viagem`, ou card movido para `won` no Kanban (`workspace.turismo.index.tsx:587`).
   - Ação: RPC `convert_accepted_travel_proposal_staff` cria `tourism_trips`, `trip_passengers`, **`tourism_vouchers`** e `contracts` (draft).
   - **Ruptura Atual:** O voucher vai para `tourism_vouchers`, mas `/workspace/turismo/vouchers/` consulta `travel_vouchers` — logo, **não aparece na central de vouchers**.
2. **Fluxo B — Importação OCR de Operadora (`OperatorVoucherImportSheet`):**
   - Origem: Toolbar de `/workspace/turismo/viagens/`, `/workspace/turismo/vouchers/` ou aba `Vouchers` de `/workspace/turismo/viagens/$id`.
   - Passos: Upload/Ctrl+V -> `parseOperatorVoucherAI` -> revisão em 7 abas -> `applyParsedVoucherToTrip` -> grava em `tourism_trips`, `trip_passengers` e **`tourism_vouchers`**.
   - **Ruptura Atual:** Quando disparado de `/workspace/turismo/vouchers/`, grava em `tourism_vouchers`, mas a própria tela lista `travel_vouchers`.
3. **Fluxo C — Emissão Manual de Voucher (`VoucherCreationSheet`):**
   - Origem: `/workspace/turismo/vouchers/` -> `Emitir Manual` -> escolhe tipo (`flight`, `hotel`, `transfer`, `package`) -> `Emitir Voucher Oficial` (`createTravelVoucher`).
   - **Ruptura Atual:** Grava em `travel_vouchers` sem `trip_id`, sem `customer_id`, sem lista nominal de passageiros na UI e sem link público `/_store/voucher/$token`.
4. **Fluxo D — Edição Pós-Venda no Dossiê da Viagem (`/workspace/turismo/viagens/$id`):**
   - 7 abas: `overview` (`TripOperationalStructureEditor`), `passengers` (`saveTripPassenger`), `services`, `locators` (`saveConfirmationItem`), `contract`, `vouchers` (`VoucherBoardingCard`), `financial` (Boletos 3-em-1, `saveTripFinancialDetails`), `portal` (`updateTripPortalCustomization`).
5. **Fluxo E — Portal do Viajante (`/viajante/viagem/$id`):**
   - Abas: `resumo` (documentos + `.ics`), `pre_embarque` (`PreBoardingPresentationStudio` + `SmartPackingChecklist`), `roteiro`, `financeiro` (envio de comprovante + auto-match), `copilot` (IA aterrada), `emergencia` (`createTourismIncident`), `grupo` (mural de memórias).

---

## Bloco C — Comparativo Linha a Linha: Editor de Proposta vs. Criador/Editor de Voucher & Reserva

| Dimensão / Bloco | Editor de Proposta (`UnifiedProposalWorkspace` / `StudioSidebarEditor`) | Criador/Editor de Voucher Ativo (`VoucherCreationSheet`) | Editor Visual de Voucher (`VoucherStudio` — Órfão) | Criador/Editor de Reserva (`NewTripSheet` + `TripOperationalStructureEditor`) |
|---|---|---|---|---|
| **Cliente / CRM** | Busca CRM (`CustomerSearchCombobox`) + criação inline + nome, tel, e-mail, CPF. | Só texto livre `passengerName` e `passengerDocument`. **Sem CRM/tel/e-mail.** | Lista `passengers[]` (`name`, `document`, `seat`). Sem CRM. | `NewTripSheet`: texto livre sem busca CRM. |
| **Multi-Passageiros (1:N)** | `RoomOccupancyBuilder` (até 8 quartos, idades 0-17). (Falta lista nominal no Studio). | **Só 1 titular** na UI (apesar de `passengers_data` existir no schema). | Sim (`passengers[]`). | `NewTripSheet`: só contadores. 1:N só após criar na aba `Viajantes`. |
| **Origem / Destino / Datas** | Autocomplete de destinos + gateway aeroporto + `departureDate`/`returnDate` com `sanitizeTripRange`. | **Sem origem/destino global** e **sem período global** da viagem. | Só `destination` texto livre + `general_locator`. | `destinationCity`, `travelStartDate`, `travelEndDate` sem autocomplete. |
| **Malha Aérea (1:N)** | `proposalFlights[]`: direção, cia, nº voo, IATA, datas/horas saída+chegada, bagagem, paradas/conexões, duração. | Voo principal sem direção, sem chegada, sem conexões, sem PNR do voo. **`extraFlights` só tem 4 campos** (`airline`, `flightNumber`, `origin`, `destination`). | `flights[]` completo básico; falta assento por trecho, bagagem e conexões na UI. | Cia, nº voo, origem, destino, data, saída, chegada, `locator`. Falta bagagem, classe e conexões. |
| **Hospedagem & Quartos** | `hotels_bank` autocomplete, `proposalHotels[]`, `rooms[]` com categoria, regime, ocupação e pagador. | Hotel principal + extras; faltam endereço, telefone, noites, divisão de quartos e idades. | `accommodation[]` com `SupplierAutocomplete`; falta `meal_plan` na UI. | Hotel, cidade, regime, check-in/out, confirmação; falta divisão de quartos (`rooms`). |
| **Transfers & Rodoviário** | Rota, tipo, veículo, data, privativo/regular, preço, notas. | **Falta `<Input>` de data e hora** no transfer principal (`pickupTime` existe no state mas não no JSX!). | `transfers[]` sem hora de coleta, veículo ou motorista. | `transfers[]` básicos em `TripOperationalStructureEditor`. |
| **Cruzeiros / Passeios / Pets** | Cruzeiros (`CruiseRouteSvgMap`), Passeios 1:N, Pets (`TravelPetsEditor`), Inclusões/Exclusões em tags. | **Ausentes na UI** (mesmo `tours_data` existindo no schema). | **Ausentes na UI.** | Passeios sim (`tours[]`); Cruzeiros e Pets ausentes; Inclusões só em `<Textarea>`. |
| **Roteiro Dia a Dia** | `proposalItinerary[]` com IA (`generateProposalItineraryAI`), fotos e refeições. | Somente título/cidade/hotel/descrição quando `package`. Sem IA/mídia/refeições. | `itinerary[]` básico sem data, refeições ou IA. | `itinerary[]` básico. |
| **Preços, Regras & Seguro** | Cálculo multi-quarto, comissão, parcelamento até 36x, termos `WaesyDocumentEditor`. | **Zero campos financeiros, seguro ou emergência.** | `emergency_contacts[]` na UI; sem financeiro e sem editor de seguro. | Financeiro pós-venda com RBAC e boletos 3-em-1; regras tarifárias apenas leitura. |
| **Preview em Tempo Real** | Sim (`StudioFrame` em 5 formatos + `ProposalWebShowcase`). | **Nenhum preview** dentro do editor. | Sim (`StudioFrame` A4, Story 9:16, WhatsApp). | Preview A4 na aba `Vouchers` após salvar. |

---

## Bloco D — Matriz de Gaps e Desconexões End-to-End (M4)

1. **[P0] Bifurcação de Tabelas de Vouchers (`travel_vouchers` vs. `tourism_vouchers`):** `src/services/travel-vouchers.functions.ts` lê/grava `travel_vouchers`; `src/services/travel-lifecycle.functions.ts` e `src/routes/_store.voucher.$token.tsx` lêem/gravam `tourism_vouchers`. Resultado: vouchers criados por proposta ou importados por OCR somem da central `/workspace/turismo/vouchers/`, e vouchers manuais nunca aparecem na viagem nem no portal do viajante.
2. **[P1] `VoucherStudio` Órfão:** Importado em `src/routes/workspace.turismo.vouchers.index.tsx:14`, mas nunca renderizado. A edição cai no `VoucherCreationSheet` raso.
3. **[P1] Paridade Quebrada em `VoucherCreationSheet`:** Schema `CreateTravelVoucherSchema` já aceita `trip_id`, `passengers_data` e `tours_data`, mas a UI não expõe inputs para eles; `pickupTime` do transfer principal (L69) não tem `<Input>` no JSX (L577–626); `extraFlights` (L678–683) omite data, horários, localizador e bagagem.
4. **[P2] `SmartPackingChecklist` Apenas Local (`localStorage`):** `src/components/tourism/boarding/smart-packing-checklist.tsx:76-101` perde a lista ao trocar de dispositivo.
5. **[P2] `PreBoardingPresentationStudio` Desconectado da Visão do Agente:** Não há atalho em `/workspace/turismo/viagens/$id` para o agente customizar os slides pré-embarque antes do envio ao viajante.

---

## Bloco E — Especificação de Melhorias (Sintaxe EARS)

- **[EARS-M4-01 | P0]** `The system shall` unify `travel_vouchers` and `tourism_vouchers` into a single canonical voucher store linked to `tourism_trips.id` so that vouchers generated by `convertProposalToTrip`, `applyParsedVoucherToTrip`, `MultimodalOcrUploader`, and manual creation are visible across `/workspace/turismo/vouchers/`, `/workspace/turismo/viagens/$id`, `/viajante/viagem/$id`, and `/_store/voucher/$token`.
- **[EARS-M4-02 | P1]** `When` an agent creates or edits a voucher in `/workspace/turismo/vouchers/`, `the system shall` activate `VoucherStudio` (or upgrade `VoucherCreationSheet` to full parity with `UnifiedProposalWorkspace`) supporting `trip_id` linking, CRM customer lookup, 1:N `passengers_data`, full `flights_data` (arrival, connections, baggage, PNR), `transfers_data` with `pickupTime`, `tours_data`, emergency contacts, and real-time A4/9:16 preview.
- **[EARS-M4-03 | P2]** `When` a traveler updates items in `SmartPackingChecklist` (`/viajante/viagem/$id`), `the system shall` persist the checklist state in the database via BFF rather than `localStorage` alone.

```mermaid
flowchart LR
    P[Proposta Aprovada] -->|convertProposalToTrip| TV[(tourism_vouchers)]
    OCR[OperatorVoucherImportSheet] -->|applyParsedVoucherToTrip| TV
    MAN[VoucherCreationSheet] -->|createTravelVoucher| TRV[(travel_vouchers)]
    SCAN[Scanner 9:16 IA] -->|createTravelVoucher| TRV
    TV --> VP[Portal Viajante / _store/voucher/$token]
    TRV --> VC[Central /workspace/turismo/vouchers/]
    VS[VoucherStudio] -.->|ÓRFÃO L14| VC
```
