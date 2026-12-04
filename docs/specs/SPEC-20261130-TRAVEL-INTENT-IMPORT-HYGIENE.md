# SPEC-20261130: Higiene de Importação de Texto Livre e Ocultação Segura no Dossiê CRM

**Status:** Aprovado para Execução (Solicitação direta do usuário)  
**Data:** 2026-11-30  

---

## 1. Requisitos EARS

1. **Quando** o usuário importar texto livre ou conversa de WhatsApp via `TravelIntentAiImporter` (`Importar Texto Livre`), **o sistema deve** consumir e extrair apenas campos estruturados (nome, telefone, e-mail, destinos canônicos, datas de viagem ignorando timestamps de chat, quartos/hóspedes e orçamento inclusive em formato `BRL`) sem vazar o texto bruto para `name`, `destination`, `interestPeriod`, `title` ou `notes`.
2. **Quando** `normalizePeriodSpec` construir `displayLabel` a partir de uma extração de texto livre, **o sistema deve** priorizar datas, meses-alvo, tags sazonais ou flexibilidade estruturada e **nunca** atribuir texto longo, multilinha ou logs de conversa a `displayLabel`.
3. **Quando** o formulário (`workspace.turismo.index.tsx`, `workspace.comercial.tsx`, `workspace.turismo.oportunidades.tsx`) aplicar a extração do `TravelIntentAiImporter`, **o sistema deve** persistir o texto original apenas em `rawIntentMarkdown` (`raw_intent_markdown` / `custom_fields.raw_intent_markdown`), mantendo-o oculto por padrão e nunca preenchendo `notes` com o texto bruto importado.
4. **Dentro do card (dossiê `TourismPipeCardDossier`)**, **quando** existir `rawIntentMarkdown` preservado (ou registro legado poluído), **o sistema deve** disponibilizar um bloco colapsável oculto por padrão (`Ver texto original importado`) para consulta sob demanda.
5. **No card Kanban (`LeadCard`)**, **mesmo** para registros já persistidos anteriormente com texto bruto em `full_name`, `destination` ou `interest_period`, **o sistema deve** sanitizar a exibição e aplicar clamping (`line-clamp-2`) para impedir que conversas ou blocos extensos quebrem a experiência visual da coluna.

---

## 2. Escopo Atômico de Arquivos

- `supabase/migrations/20270712000000_leads_crm_origin_and_rooms_complete_parity.sql` (paridade SQL completa em `leads_crm`: `origin_city`, `origin_iata`, `rooms_count`, `destination_of_interest`, `raw_intent_markdown` + backfill `origin_city` ↔ `departure_city`)
- `src/lib/travel/lead-display-sanitizer.ts` (utilitário puro de sanitização e detecção de transcrição bruta)
- `src/lib/travel/opportunity-matching-engine.ts` (`normalizePeriodSpec` seguro + exportação de `DESTINATION_CLUSTER_RULES`)
- `src/lib/travel/travel-intent-parser.ts` (ignorar timestamps WhatsApp nas datas, detectar origem aérea `XAP (Chapecó)`, varrer clusters regionais como `Maragogi`, limitar `explicitDestLine`, suportar `BRL`, sanitizar `fullName`)
- `src/services/travel-intent-ai.functions.ts` (sanitização de saída LLM para `fullName`, `destinations`, `originCity`, `summaryTitle`)
- `src/components/tourism/shared/hidden-raw-intent-disclosure.tsx` (componente canônico colapsado por padrão para texto bruto importado)
- `src/components/tourism/shared/travel-intent-ai-importer.tsx` (exibição de contato no preview e limpeza após aplicar)
- `src/routes/workspace.turismo.index.tsx`, `src/routes/workspace.comercial.tsx`, `src/routes/workspace.turismo.oportunidades.tsx`, `src/routes/workspace.crm.tsx`, `src/components/chat/c360/C360LeadAndCommerceView.tsx`, `src/components/tourism/crm/TourismPipeCardDossier.tsx`, `src/components/tourism/crm/LeadCard.tsx`
- `src/services/crm.functions.ts`, `src/services/chat.functions.ts`, `src/services/omnichannel-ai-copilot.server.ts`, `src/services/travel-commercial-intelligence.functions.ts`
- `src/lib/travel/travel-intent-import-hygiene.test.ts` (testes de regressão end-to-end)
