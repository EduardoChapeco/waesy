# SPEC — Cérebro Único Multi-Nicho & Propagação End-to-End (Waesy)

## 1. Requisitos EARS

- **EARS-MN-01 (SSOT Multi-Nicho):** QUANDO `buildUnifiedDomainIntelligence` for invocado com `nicheId` (`UnifiedNicheId`), contexto geográfico/operacional (`destination`, `flights`, `hotels`, `serviceName`), `participantProfiles` / `anamnesis` e `overrides`, O SISTEMA DEVE retornar em contrato único: `obligations` (taxas externas, documentos, preparos, vistorias, vistos), `checklistItems`, `whatsappSummary`, `contractClauseText` e `portalPayload` (`extra_fees`, `required_procedures`).
- **EARS-MN-02 (Separação de Custos Externos):** Custos de terceiros (Visitax, TUUA Lima, ITBI/Escritura, Taxas DETRAN, Custas/ART/RRT) DEVEM ser classificados como externos (`isExternalCost: true`, `payer: "client"` salvo `courtesyByAgency: true`) e NUNCA somados ao valor comercial da proposta/serviço.
- **EARS-MN-03 (Event Bus & OS):** QUANDO `createServiceOrder` abrir uma OS ou `convertProposalToTrip` fechar uma viagem, O SISTEMA DEVE publicar evento canônico em `domain-events.functions.ts` (`service_order.opened`, `reservation.confirmed`, `deadline.approaching`, `document.conflict_detected`) e popular checklist/obrigações do nicho automaticamente se ausentes.
- **EARS-MN-04 (IA Omnichannel Multi-Nicho):** QUANDO `whatsapp-ai-orchestrator.server.ts` processar conversa de qualquer nicho (`nicheId`), O SISTEMA DEVE injetar no contexto da IA as obrigações, documentos, preparos e taxas externas do nicho via `buildUnifiedDomainIntelligence`.
- **EARS-MN-05 (Cron Multi-Nicho Idempotente):** QUANDO `handleCronScheduledTasks` executar, O SISTEMA DEVE varrer tanto `tourism_trips` quanto `service_orders` próximas do prazo (`estimated_delivery_at`) de forma idempotente (`last_reminded_at`).
- **EARS-MN-06 (App PWA Universal):** QUANDO o cliente abrir o Portal/App PWA (`app-client-portal-tab.tsx`) em qualquer nicho com OS/Agendamentos/Viagens, O SISTEMA DEVE exibir suas obrigações, preparos, documentos e prazos sem dados mockados e com alvos táteis `>= 44px`.

## 2. Arquivos no Escopo
- `src/lib/compliance/domain-intelligence-engine.ts` (novo SSOT multi-nicho)
- `src/lib/compliance/__tests__/domain-intelligence-engine.test.ts` (novos testes E2E multi-nicho)
- `src/services/domain-events.functions.ts`
- `src/services/service-orders.functions.ts`
- `src/services/contract-compiler.functions.ts`
- `src/services/whatsapp-ai-orchestrator.server.ts`
- `src/services/travel-regulatory-reminders.server.ts`
- `src/components/tourism/shared/ProposalRegulatoryNoticesSection.tsx`
- `src/components/branded-app/app-client-portal-tab.tsx`
