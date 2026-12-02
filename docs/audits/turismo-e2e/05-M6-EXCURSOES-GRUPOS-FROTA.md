# M6 — Excursões, Grupos, Frota & Fretamento

**Escopo:** Criação de excursões em 7 etapas, editor 2D de frota/ônibus, mapa de poltronas, rooming list, orçamento/break-even, livro-caixa em trânsito, link mágico de inscrição (`/m/excursao/$token`) e embarques (`workspace.turismo.grupos.*`, `workspace.turismo.frota.*`, `workspace.turismo.embarques`).
**Status Consolidado:** `COMPLETO COM GAPS PONTUAIS DE UI/FROTA` (pipeline transacional robusto, porém `BusFleetSelectorModal` está órfão no detalhe do grupo, `BusSeatMap` ignora `floor` em Double Decker e `workspace.turismo.frota.index.tsx` zera capacidade total).

---

## Bloco A — Narração Conceitual e Fundamento de Negócio (Como Deveria Ser)

1. **Para que serve & Dor que resolve:**
   Gerencia viagens em grupo e excursões rodoviárias/aéreas (romarias, bate-volta, compras, turismo escolar/melhor idade), controlando inventário de poltronas em tempo real, distribuição de quartos (rooming list), pontos de embarque com horários, lista de check-in do guia, viabilidade financeira (break-even) e livro-caixa de despesas em trânsito.
2. **Impacto na Empresa:**
   - **Zero Overbooking de Poltronas/Quartos:** Assentos e leitos são bloqueados atomicamente com seleção visual pelo cliente ou agente.
   - **Controle de Margem:** Orçamento compara custos fixos (ônibus, motorista, guia) vs. variáveis (ingresso, refeição por pax) para mostrar o ponto de equilíbrio antes da saída.
   - **Agilidade no Embarque:** Guia faz check-in pelo celular por ponto de embarque e registra suprimentos/despesas no caixa em trânsito com estorno auditável.
3. **Casos de Uso Reais:**
   - **CU-M6-01 (Excursão Double Decker 60 Lugares):** Agência cadastra ônibus DD (Piso 1 Leito + Piso 2 Semileito) na Frota 2D, cria excursão no `NewGroupTourWizard`, libera link `/m/excursao/$token` no WhatsApp e passageiros escolhem poltrona e ponto de embarque.
   - **CU-M6-02 (Rooming List para Hotel):** A 7 dias da saída, agente distribui os 44 passageiros em quartos `double_couple`, `double_twin`, `triple` no `RoomingListManager` e exporta CSV/PDF para a recepção do hotel.
   - **CU-M6-03 (Caixa em Trânsito do Guia):** Guia recebe R$ 2.000 de suprimento (`inflow`), lança pedágios/estacionamentos (`outflow`) no `GroupTourCashLedger` e presta contas ao retornar.
4. **Regras de Negócio & Lógicas:**
   - **Índice de Poltrona Composto:** Em veículos de 2 andares (Double Decker), a chave única do assento DEVE considerar `(floor, row, column)` ou `seat_number` para evitar colisão entre Piso 1 e Piso 2.
   - **Livro-Caixa Idempotente:** Lançamentos e estornos via RPC (`record_group_tour_cash_entry`, `reverse_group_tour_cash_entry`) garantem trilha imutável sem deleção destrutiva.

---

## Bloco B — Multifluxos e Passo a Passo Granular (Botão por Botão)

1. **Fluxo A — Criação de Excursão (`NewGroupTourWizard` em `/workspace/turismo/grupos/`):**
   - Clica em `Nova Excursão` -> percorre 7 etapas (`Essencial`, `Data & Vagas`, `Hospedagem & Vídeo`, `Tarifas & Opcionais`, `Valores & Inclusos`, `Itinerário`, `Revisão`), sobe capa (`uploadMediaUniversal`), seleciona `vehicle_layouts` se `transportType === "bus"` -> `createGroupTour` grava em `tourism_experiences`.
2. **Fluxo B — Gestão da Excursão (`/workspace/turismo/grupos/$id`):**
   - Mapa de poltronas (`BusSeatMap`): clica na poltrona -> abre modal -> preenche passageiro -> `handleSaveAllocation` (`updateGroupTourAllocations`).
   - `RoomingListManager`: aloca quartos e exporta CSV/PDF.
   - `GroupTourBudgetManager`: lança custos fixos/variáveis e visualiza break-even.
   - `GroupTourCashLedger`: lança entradas/saídas e estornos.
   - `GroupTourContentEditor`: edita `Dados & Mídias` e `Página Web Editorial` (`ProposalWebPageBuilder`), regras de sinal (`calcDepositAndBalancePlan`) e pontos de embarque.
   - `GenerateMagicLinkModal`: gera link `/m/excursao/$token` (`generatePassengerMagicLink`) ou `/f/$slug`.
3. **Fluxo C — Inscrição Pública (`/m/excursao/$token`):**
   - Passageiro acessa link, preenche dados, escolhe assento disponível -> `submitPassengerForm` grava em `group_tour_passenger_tokens` e sincroniza poltrona em `tourism_experiences`.
4. **Fluxo D — Check-in de Embarque (`/workspace/turismo/grupos/$id/embarque` e `/workspace/turismo/embarques`):**
   - Lista pontos de embarque (`listTourBoardingPoints`), realiza check-in (`togglePassengerCheckin`).
   - Em `/workspace/turismo/embarques`: alterna entre `Calendário`, `Estágios` (Kanban), `Diário` (21 dias) e `Apresentação` (`PreBoardingPresentationStudio`) para embarques individuais.
5. **Fluxo E — Frota 2D (`/workspace/turismo/frota/` e `/workspace/turismo/frota/$id`):**
   - Lista layouts (`listVehicleLayouts`), abre editor 2D com undo/redo, presets e renumeração (`updateVehicleLayout`).

---

## Bloco C — Inventário Real e Maturidade dos Builders

| Componente / Rota | Status Real | Evidências | Avaliação de Maturidade |
|---|---|---|---|
| `NewGroupTourWizard` | `COMPLETO COM RESSALVA` | `src/components/tourism/group-tours/NewGroupTourWizard.tsx:358-362` | Wizard 7 etapas rico, mas fixa `departureCity: "São Miguel do Oeste"`, `departureTime: "06:00"`, `returnTime: "20:00"` hardcoded no submit. |
| `BusSeatMap` | `PARCIAL` | `src/components/tourism/groups/bus-seat-map.tsx:75-81` | Indexa apenas por `(row, column)`, sobrescrevendo Piso 1 com Piso 2 em ônibus Double Decker. |
| `BusFleetSelectorModal` | `DESCONECTADO / ÓRFÃO` | `workspace.turismo.grupos.$id.tsx:1,31,71-93` vs `bus-fleet-selector-modal.tsx:22-59` | Importado mas nunca renderizado no detalhe do grupo; usa presets estáticos `FLEET_VEHICLE_PRESETS` em vez de `listVehicleLayouts`. |
| `VehicleLayoutsListPage` | `QUEBRADO (Métricas/Props)` | `workspace.turismo.frota.index.tsx:151-158,205-221,407-412` | `listVehicleLayouts` não retorna `seat_map`, zerando `totalSeatsInFleet`; `WorkspaceDashboardSheet` e `WorkspaceCanonicalToolbar` recebem props incompatíveis. |
| `RoomingListManager`, `GroupTourBudget`, `GroupTourCashLedger` | `COMPLETO E AVANÇADO` | `src/components/tourism/groups/*`, `group-tours.functions.ts`, `group-tour-cash.functions.ts` | Operacionais end-to-end com exportação e RPC idempotente. |

---

## Bloco D — Matriz de Gaps e Desconexões End-to-End (M6)

1. **[P1] `BusFleetSelectorModal` Órfão e Estático:** `workspace.turismo.grupos.$id.tsx` declara `fleetModalOpen` e `handleSelectFleetVehicle`, mas nunca renderiza o modal; além disso, o modal lê `FLEET_VEHICLE_PRESETS` hardcoded em vez dos veículos cadastrados em `vehicle_layouts`.
2. **[P1] Colisão de Andares em `BusSeatMap` (Double Decker):** `bus-seat-map.tsx:75-81` ignora `floor`, impedindo gestão real de ônibus de 2 pisos.
3. **[P1] Origem e Horários Hardcoded no `NewGroupTourWizard`:** `NewGroupTourWizard.tsx:358-362` força `"São Miguel do Oeste"`, `"06:00"` e `"20:00"` sem inputs no formulário.
4. **[P2] Telemetria Zerada e Props Divergentes em `workspace.turismo.frota.index.tsx`:** `totalSeatsInFleet` retorna `0` por não somar `curr.total_capacity`, e `WorkspaceDashboardSheet`/`WorkspaceCanonicalToolbar` usam nomes de props divergentes do padrão.

---

## Bloco E — Especificação de Melhorias (Sintaxe EARS)

- **[EARS-M6-01 | P1]** `When` the agent clicks "Selecionar Veículo da Frota" in `workspace.turismo.grupos.$id.tsx`, `the system shall` render `BusFleetSelectorModal` populated dynamically from `listVehicleLayouts` (`vehicle_layouts`) and apply the selected seat map to the tour.
- **[EARS-M6-02 | P1]** `When` `BusSeatMap` renders a multi-floor vehicle layout, `the system shall` group and index seats by `(floor, row, column)` with a floor switcher tab (`Piso 1` / `Piso 2`) preventing seat overwrites.
- **[EARS-M6-03 | P1]** `When` creating a tour in `NewGroupTourWizard`, `the system shall` expose editable inputs for `departureCity`, `departureTime`, and `returnTime` instead of hardcoded defaults.
- **[EARS-M6-04 | P2]** `When` `workspace.turismo.frota.index.tsx` computes fleet capacity, `the system shall` sum `total_capacity` and pass canonical props (`isOpen`, `onClose`, `metrics`, `searchPlaceholder`, `searchValue`) to shared workspace components.

```mermaid
flowchart LR
    FR[Frota 2D: vehicle_layouts] -.->|ÓRFÃO em grupos.$id| WZ[NewGroupTourWizard / grupos.$id]
    WZ -->|Hardcoded origem/hora| EX[(tourism_experiences)]
    EX --> SM[BusSeatMap - Sem floor DD]
    EX --> RL[RoomingList + Budget + CashLedger]
    EX -->|Magic Link| ML[/m/excursao/$token]
    EX --> CK[Embarques & Check-in]
```
