# SPEC-20261124-OTA-MULTI-ROOM-QUOTE-CRM-AI-ALL-NICHES

## Status
Aprovada para execução imediata — 2026-11-24

## Escopo Delimitado
- `src/components/tourism/tourism-multi-room-picker.tsx`
- `src/components/tourism/shared/room-occupancy-builder.tsx`
- `src/components/tourism/travel-quote-modal.tsx`
- `src/components/commerce/dynamic-sections/tourism-quote-hero.tsx`
- `src/services/travel-quote-capture.functions.ts`
- `src/services/tourism.functions.ts`
- `src/services/omnichannel-lead-ingestion.ts`
- `src/lib/ai/niche-agent-engine.ts`
- `src/lib/atendimento/sdr-known-facts.ts`
- `src/services/whatsapp-ai-orchestrator.server.ts`
- `src/components/tourism/crm/LeadCard.tsx`
- `src/components/tourism/crm/TourismPipeCardDossier.tsx`
- `src/components/branded-app/app-sections-renderer.tsx`
- `src/services/__tests__/travel-quote-rooms-crm-niche-flows.test.ts`

## Requisitos EARS

### R1 — Redesign Minimalista e Erradicação de AI Smell no Cotador
- **UBIQUITOUS**: O modal de cotação (`TravelQuoteModal`) e o bloco hero (`TourismQuoteHero`) NÃO DEVEM conter emojis, pills decorativos de marketing, subtítulos clichês ou caixas explicativas redundantes.
- **UBIQUITOUS**: Todos os controles interativos e campos de entrada DEVEM respeitar piso tátil `h-11 min-h-11`, anel de foco `:focus-visible:ring-2 focus-visible:ring-ring`, tipografia limpa, ícones Lucide/Phosphor discretos e botões padronizados via `<Button>` (`rounded-lg`).

### R2 — Distribuição Real de Quartos, Grupo e Idade por Criança
- **WHEN** o viajante aciona `+ 1 Quarto`, **THE SYSTEM SHALL** adicionar um novo bloco real de quarto (`Quarto 2`, `Quarto 3`, ..., até 8 quartos) com botão discreto de remoção a partir do Quarto 2.
- **WHEN** o viajante altera o número de crianças dentro de um quarto específico, **THE SYSTEM SHALL** exibir seletores individuais de idade (`0 a 17 anos`) vinculados exatamente àquela criança naquele quarto (`Quarto X · Criança Y`).
- **UBIQUITOUS**: O seletor compartilhado DEVE exibir resumo em tempo real (ex.: `2 Quartos · 4 Adultos · 2 Crianças (6, 2 anos)`) e sinalizar automaticamente o modo `Grupo / Excursão` quando o total de viajantes for `>= 10`.
- **UBIQUITOUS**: Tanto `TravelQuoteModal` quanto `TourismQuoteHero` DEVEM coletar de forma limpa **Datas** (Ida/Volta ou Duração Flexível), **Regime** (*Café da Manhã*, *Meia Pensão*, *All-Inclusive*, *Somente Hospedagem*), **Motivo** (*Lazer*, *Família*, *Lua de Mel*, *Corporativo*) e **Orçamento Estimado**.

### R3 — Alinhamento Bilateral Total com Kanban (`leads_crm` + `customers_crm`), Sondagem 4 As e Agente IA WhatsApp
- **WHEN** um cliente envia uma cotação pelo App Oficial, **THE SYSTEM SHALL** criar ou atualizar automaticamente o lead em `leads_crm` (e vincular/deduplicar `customers_crm`) via `captureAppTravelQuoteToCrm` em `travel-quote-capture.functions.ts`, preenchendo origem, destino, datas, flexibilidade, orçamento estimado, regime, motivo, array estruturado `rooms_distribution` + `room_occupancies`, `sondagem_checklist` marcado nos pilares respondidos (`aonde`/`ambiente`, `agenda`/`prazo`, `acompanhantes`/`composicao`, `alvo`/`orcamento`) e canal `App Oficial`.
- **UBIQUITOUS**: O Card no Kanban Comercial (`LeadCard`, `TourismPipeCardDossier`) e o Agente IA no WhatsApp (`sdr-known-facts.ts`, `whatsapp-ai-orchestrator.server.ts`) DEVEM ler exatamente `rooms_distribution` / `room_occupancies` e `sondagem_checklist` sem `adults: 2` fixo mascarando a distribuição real e sem repetir perguntas já respondidas na cotação.

### R4 — Revisão dos Fluxos Principais de Todos os Templates do App Oficial
- **UBIQUITOUS**: Em `app-sections-renderer.tsx`, os cinco fluxos canônicos DEVEM operar com o mesmo padrão minimalista e integração direta ao Workspace:
  1. `tourism_cvc`: Cotador OTA real (toggle ativar/desativar) + Dock turístico + Carrossel de pacotes.
  2. `delivery_ifood`: Busca + Categorias horizontais + Cardápio com adicionais/observação → Carrinho/Pedido direto no KDS/Pedidos.
  3. `events_sympla`: Hero + Filtros por data, local e categoria + Lotes/Ingressos + Check-in QR na Área do Cliente.
  4. `services_agenda`: Serviços + Profissional + Data/Horário livre real → Agenda/CRM.
  5. `ecommerce_retail`: Grade de produtos + Variações (tamanho/cor) + Frete/Retirada → Pedido.

## Critérios de Aceite e Evidência
- Testes Vitest em `src/services/__tests__/travel-quote-rooms-crm-niche-flows.test.ts` com Exit Code 0 cobrindo adição/remoção de quartos (`+ 1 Quarto`), vínculo exato da idade da criança ao respectivo quarto, detecção de `Grupo / Excursão` (`>= 10`), persistência de `rooms_distribution` e `sondagem_checklist` em `leads_crm` (criação e atualização), leitura pelo Agente IA sem repetir perguntas já respondidas, fluxos dos 5 nichos e zero emojis.
- Exit Code 0 sequencial em: `node scripts/design-lint.mjs --ratchet`, `node scripts/audit/audit-interactive-buttons.mjs`, `vitest`, `npm.cmd run typecheck` e `npm.cmd run build`.
