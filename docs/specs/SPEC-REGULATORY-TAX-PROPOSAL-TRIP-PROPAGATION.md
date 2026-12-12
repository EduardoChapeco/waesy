# SPEC — Propagação End-to-End de Taxas, Vistos, Escalas, Checklists e Agendamentos

## 1. Objetivo
Garantir propagação contínua e determinística de taxas regulatórias, vistos, documentos obrigatórios e tarifas de conexão/escala (ex: Visitax Cancún, TUUA Lima `LIM`, E-Ticket Punta Cana) desde a inteligência de destino/aeroporto até:
1. O CRM do consultor (checklist automático + avisos sem inflar o preço do pacote);
2. A Proposta Comercial / Visual enviada ao cliente (seção dedicada, estética, não-alarmista e separada do custo do pacote);
3. O fechamento da venda (`convertProposalToTrip`), gerando automaticamente `extra_fees`, `required_procedures` e prazos agendados;
4. O Portal "Minha Viagem" e o App PWA do cliente (`TravelerOperationalPreBoardingSection`).

## 2. Requisitos em Sintaxe EARS
- **EARS-01 (Detecção de Destino + Escalas):** QUANDO uma cotação, proposta ou viagem possuir destino e/ou trechos aéreos com conexões (`connection_airports`, `connections`, `legs`), O SISTEMA DEVE detectar requisitos do destino e tarifas/avisos de trânsito dos aeroportos de escala (ex: `LIM` TUUA) via `airport-intelligence.ts` e `destination-regulatory-intelligence.ts`.
- **EARS-02 (Proposta Sem Distorção de Custo):** QUANDO a proposta for renderizada em `ProposalWebShowcase` ou `ProposalCanvasRenderer`, O SISTEMA DEVE exibir uma seção dedicada ("Preparação, Documentação & Taxas Locais") separada do bloco de preço do pacote, com linguagem acolhedora, indicação clara de quem/quando pagar e links oficiais, SEM somar essas taxas ao valor total da venda.
- **EARS-03 (Checklist no CRM):** QUANDO o consultor visualizar um lead com destino ou escalas detectadas no `TourismPipeCardDossier`, O SISTEMA DEVE permitir sincronizar os requisitos em um grupo de checklist dedicado ("Taxas, Vistos & Requisitos") com prazo relativo e status de conclusão/pagamento.
- **EARS-04 (Agendamento Automático no Fechamento):** QUANDO uma proposta for convertida em viagem via `convertProposalToTrip`, O SISTEMA DEVE popular automaticamente `tourism_trips.portal_content.extra_fees` e `tourism_trips.portal_content.required_procedures` com prazos calculados a partir de `departure_date`/`return_date` (de forma idempotente, preservando itens já pagos ou editados).
- **EARS-05 (Propagação para Minha Viagem & App PWA):** QUANDO o viajante abrir "Minha Viagem" (`/viajante/viagem/:id` ou modal `AppTravelerFullTripDialog` no App PWA), O SISTEMA DEVE exibir as taxas extras (incluindo escalas como Lima), vistos/procedimentos, status (Pendente/Pago/Concluído), prazos e links oficiais.

## 3. Arquivos no Escopo
- `src/lib/travel/destination-regulatory-intelligence.ts`
- `src/lib/travel/__tests__/destination-regulatory-intelligence.test.ts`
- `src/components/tourism/crm/DestinationRegulatoryAlertWidget.tsx`
- `src/components/tourism/crm/TourismPipeCardDossier.tsx`
- `src/components/tourism/studio/proposal-web-showcase.tsx`
- `src/services/travel-lifecycle.functions.ts`
- `src/components/turismo/traveler-reaccommodation-and-curation.tsx`
- `src/routes/viajante.viagem.$id.tsx`

## 4. Critérios de Verificação
- Testes unitários cobrindo destino + escala em `LIM` (Cancún via Lima) e geração de payload de checklist/agendamento.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
