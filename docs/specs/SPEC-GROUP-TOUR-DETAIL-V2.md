# SPEC-GROUP-TOUR-DETAIL-V2 — Modernização End-to-End do Módulo Grupos & Excursões

**Data:** 2026-12-17  
**Referência Visual Canônica:** `/workspace/turismo/viagens/$id` (`TripDetailHeader` + `SegmentedControl` + `TripOverviewTab`)  
**Escopo:** `/workspace/turismo/grupos`, `/workspace/turismo/grupos/$id`, `/workspace/turismo/grupos/$id/embarque`

## 1. Requisitos em Sintaxe EARS

1. **WHEN** o operador abrir `/workspace/turismo/grupos/$id`, **THE SYSTEM SHALL** renderizar o cabeçalho canônico `GroupTourDetailHeader` (`rounded-2xl bg-card border border-border/70`) com botão voltar nativo, título integral (`break-words`), seletor de status da excursão, metadados de origem/destino/noites/veículo, barra de ações hierarquizada (exatamente 1 CTA primário `Disparar Kit WhatsApp`, ações rápidas `Embarque` e `Página Web`, botão copiar link e menu `Mais ações`) e faixa plana de 4 KPIs (`Período`, `Ocupação`, `Tarifa Base`, `Receita Estimada`).
2. **WHEN** o operador navegar pelas abas de `/workspace/turismo/grupos/$id`, **THE SYSTEM SHALL** apresentar um `SegmentedControl` horizontal rolável iniciando em `Visão Geral` (`overview`), seguido por `Mapa do Ônibus` (com badge `ocupados/total`), `Passageiros` (com badge de contagem), `Rooming List` (com badge de quartos), blocos financeiros condicionais a `can_view_financials !== false` (`Orçamento`, `Caixa`, `Fechamento`), `Transporte & Regras` e `Conteúdo & Web`.
3. **WHILE** a aba `Visão Geral` estiver ativa, **THE SYSTEM SHALL** exibir layout assimétrico de 12 colunas (`xl:col-span-8` principal + `xl:col-span-4` lateral), contendo à esquerda cards de `Transporte & Frota (ANTT)`, `Pontos de Embarque`, `Hospedagem & Rooming List` e `Roteiro & Itens Inclusos`, e à direita `Prontidão da Excursão` (checklist interativo `X/5` com navegação direta para a aba correspondente), `Resumo Financeiro` e `Ações Operacionais`.
4. **WHILE** a aba `Passageiros` estiver ativa, **THE SYSTEM SHALL** exibir a lista consolidada de passageiros alocados nas poltronas com busca por nome/documento/poltrona/telefone, filtros rápidos (`Todos`, `Sem Documento`, `Sem Telefone`, `Sem Embarque`), envio individual via WhatsApp, exportação CSV e exportação do Manifesto ANTT (PDF).
5. **WHEN** o operador alterar o status da excursão no cabeçalho, **THE SYSTEM SHALL** persistir imediatamente via `updateGroupTourAllocations({ id, status })` e atualizar o estado local com feedback em toast.
6. **WHEN** o operador visualizar `/workspace/turismo/grupos` ou `/workspace/turismo/grupos/$id/embarque`, **THE SYSTEM SHALL** formatar datas ISO via `formatIsoDatePtBr`, remover `truncate`/`line-clamp-1` de títulos principais e aplicar tokens semânticos de status sem cores literais ou Containeritis.

## 2. Invariantes & Gates de Design
- Zero `!important`, zero cores hex/rgb literais, zero classes arbitrárias `-[...]`.
- Zero Containeritis (DL-31) e zero grid aninhado sem descompressão (DL-32).
- Todos os controles interativos com `h-11 min-h-11` e `:focus-visible:ring-2`.
- Preservação integral de `BusSeatMap`, `RoomingListManager`, `GroupTourBudgetManager`, `GroupTourCashLedger`, `GroupTourMonthlyClosingPanel`, `GroupTourSeatPolicyBar`, `GroupTourContentEditor`, `GenerateMagicLinkModal` e `BusFleetSelectorModal`.

## 3. Evidências de Aceite
- `npm run typecheck` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
- `npm run build` com Exit Code 0.
