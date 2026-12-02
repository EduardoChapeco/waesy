# M1 & M2 — Captação, CRM, Dossiê do Viajante, Cotações Multi-Canal e Integrações GDS

**Escopo:** `M1` (Captação, CRM, Leads, Radar de Oportunidades & Dossiê 360°) e `M2` (Cotações, Tarifário Multi-Canal, Markup & Conectores GDS/InfoTravel/Wooba/PassHub).
**Status Consolidado:** M1 (`PARCIAL / AVANÇADO COM ACOPLAMENTO PESADO`) | M2 (`PARCIAL / MULTI-CANAL ATIVO COM GAPS DE MÍDIA E MARKUP`).

---

## PARTE I — MÓDULO M1: CAPTAÇÃO, CRM, RADAR & DOSSIÊ DO VIAJANTE

### Bloco A — Narração Conceitual e Fundamento de Negócio (Como Deveria Ser)

1. **Para que serve & Dor que resolve:**
   Centraliza toda a demanda de viagens da agência antes da venda — evitando que leads vindos de WhatsApp, vitrine pública, indicações, extensões de operadora ou grupos de ofertas se percam em planilhas ou conversas individuais de vendedores. Resolve a perda de contexto sobre preferências do viajante (anamnese), vencimentos de passaporte/visto e janelas de follow-up.
2. **Impacto na Empresa:**
   - **Conversão:** Reduz tempo de primeira resposta (SLA) ao pré-estruturar pedidos de cotação com ocupação de quartos e idades de crianças.
   - **Ticket Médio & Cross-Sell:** A Anamnese e o Radar cruzam interesses passados com novas tarifas/pacotes que entram no estoque ou OCR.
   - **Segurança Jurídica & Operacional:** Alertas regulatórios (vistos, vacinas, taxas municipais/ambientais) e consentimento LGPD ficam auditáveis antes da emissão.
3. **Casos de Uso Reais:**
   - **CU-M1-01 (Família Multi-Quarto via Vitrine):** Cliente preenche formulário no App/Vitrine pedindo 2 quartos (Casal + 2 crianças de 4 e 11 anos) para Maceió. O sistema cria/atualiza `customers_crm`, abre card no Kanban com checklist de sondagem preenchido e já classifica a criança de 4 anos na faixa tarifária correta.
   - **CU-M1-02 (Caçador de Oportunidades no Radar):** Vendedor sobe print/PDF de promoção relâmpago para Cancún. O Radar cruza automaticamente com leads/interesses salvos, calcula score de aderência e permite abordar os contatos quentes em 1 clique via WhatsApp ou promover para lead ativo.
   - **CU-M1-03 (Dossiê Internacional com Menor e Passaporte):** Família em negociação para Orlando. No Dossiê 360°, o agente valida o MRZ dos passaportes, checa alerta regulatório de visto americano e taxa de resort, coleta anamnese alimentar/acessibilidade e registra aceite LGPD antes de emitir proposta.
4. **Regras de Negócio & Lógicas:**
   - **Classificação Etária Automática:** `0–1 ano` (Colo/INF), `2–11 anos` (CHD Aéreo/Hotel conforme regra), `12+ anos` (Tarifa Adulto); `>= 10 pax` aciona flag de Grupo/Excursão.
   - **Vitalidade e Temperatura:** Card no Kanban calcula score de vitalidade baseado em `nextFollowUpAt`, última interação e completude da sondagem (`Quente`, `Morno`, `Frio`).
   - **Higiene de Intent:** Texto bruto de WhatsApp/e-mail fica isolado em `rawIntentMarkdown` ocultável (`HiddenRawIntentDisclosure`) sem poluir campos estruturados do card.

### Bloco B — Multifluxos e Passo a Passo Granular (Botão por Botão)

- **Fluxo A — Criação Manual no Cockpit (`/workspace/turismo`):**
  1. Usuário acessa `/workspace/turismo` (`src/routes/workspace.turismo.index.tsx`), aba `kanban`.
  2. Clica em `Novo Lead` -> preenche nome, contato, destino (`DestinationTagsPicker`), período (`TravelPeriodTagsPicker`), ocupação (`RoomOccupancyBuilder`).
  3. Clica em `Salvar` -> BFF `createLead` persiste em `leads_crm`, renderiza `LeadCard` na coluna inicial.
- **Fluxo B — Ingestão Bilateral Vitrine / Extensão (`/turismo` ou API InfoTravel):**
  1. Viajante envia cotação no `TravelQuoteModal` / `TourismQuoteHero` ou extensão envia para `POST /api/v1/ingest/infotravel-quotes` (`src/routes/api.v1.ingest.infotravel-quotes.ts`).
  2. `captureAppTravelQuoteToCrm` / `ingestTravelQuoteCapture` (`src/services/travel-quote-capture.functions.ts`) normaliza quartos (`normalizeAppTravelQuoteRooms`), gera `sondagem_checklist`, cria/vincula `customers_crm` + `leads_crm` e dispara matching no Radar.
- **Fluxo C — Radar de Oportunidades (`/workspace/turismo/oportunidades`):**
  1. Agente sobe print/PDF no `TravelAiImporterBanner` -> `publishExtractedTravelPackageToCatalogAndMatchRadar`.
  2. Ou clica em `Reavaliar Radar` (`reEvaluateUnifiedRadarFn`) / `Analisador de Oferta` (`analyzeIncomingOfferAgainstPipelineFn`).
  3. Na lista de matches, clica em `Abordar` (WhatsApp), `Dispensar` (com Undo 7s) ou `Promover para Lead` (`promoteOpportunityToCrmLeadFn`).
- **Fluxo D — Edição Profunda no Dossiê 360° (`TourismPipeCardDossier`):**
  1. No `LeadCard`, clica para abrir o Dossiê lateral (`src/components/tourism/crm/TourismPipeCardDossier.tsx`).
  2. Navega entre 14 seções (`form`, `inspiration`, `travelers`, `opportunities`, `proposals`, `contracts`, `payment`, `anamnese`, `customer360`, `lgpd`, `meeting`, `checklists`, `attachments`, `comments`).
  3. Pode acionar `Auto-fill por IA de Chat` (`autoFillLeadDossierFromChatAi`), `OCR de Cotação` (`processOperatorQuoteOcr`), validar MRZ (`validateTravelerPassportMrzAction`) ou DS-160 (`evaluateTravelerDs160TiesAction`), adicionar taxas regulatórias à proposta (`DestinationRegulatoryAlertWidget`) e clicar em `Gerar Proposta` (abre `UnifiedProposalWorkspace` com `leadId`).

### Bloco C — Inventário Real do Código vs. Documentação

| Funcionalidade / Engine / Editor | Status Real | Evidências (Arquivos e Símbolos) | Avaliação de Maturidade |
|---|---|---|---|
| Cockpit Kanban Turismo | `COMPLETO E AVANÇADO` | `src/routes/workspace.turismo.index.tsx`, `LeadCard.tsx` | Avançado: 5 abas, importação em massa, customização de colunas, deep-link para proposta e conversão `won`. |
| Dossiê 360° do Lead | `COMPLETO COM ACOPLAMENTO` | `src/components/tourism/crm/TourismPipeCardDossier.tsx` (8.103 linhas) | Muito rico funcionalmente, porém monolítico (14 seções no mesmo componente, risco de estado local dessincronizado). |
| Anamnese do Viajante | `COMPLETO E AVANÇADO` | `src/components/tourism/crm/anamnese-doc-editor.tsx` | Avançado: 3 modos (`checklist`, `doc`, `history`), 6 categorias, snapshot versionado e impressão. |
| Radar de Oportunidades | `COMPLETO E AVANÇADO` | `src/routes/workspace.turismo.oportunidades.tsx` | Avançado: 5 agrupamentos, OCR acoplado, ingestão WhatsApp, undo 7s e promoção para CRM. |
| Lembretes / Follow-up CRM | `PARCIAL` | `src/components/tourism/crm/lead-reminders-manager.tsx` | Atualiza estado local via `onChange`, dependendo de salvamento manual do dossiê e sem motor de disparo push/cron nativo. |

---

## PARTE II — MÓDULO M2: COTAÇÕES, TARIFÁRIO MULTI-CANAL & GDS

### Bloco A — Narração Conceitual e Fundamento de Negócio (Como Deveria Ser)

1. **Para que serve & Dor que resolve:**
   Unifica a pesquisa de tarifas aéreas, hoteleiras, locação de veículos, transfers e pacotes em múltiplos fornecedores (GDS Wooba, InfoTravel, consolidadores e catálogo próprio), aplicando automaticamente a política de markup por canal (`app`, `agency`, `corporate`) e preservando o histórico de cotações enviadas.
2. **Impacto na Empresa:**
   Elimina o "pula-pula" entre 5 portais de operadoras, impede erro humano de cálculo de markup/comissão (especialmente entre tarifa `net` vs `gross`) e garante auditoria de preço cotado vs. preço emitido.
3. **Casos de Uso Reais:**
   - **CU-M2-01 (Cotação Multi-Canal com Markup Diferenciado):** Mesmo hotel net de R$ 1.000 recebe +12% no canal `agency`, +18% no `app` (vitrine pública) e +8% no `corporate` B2B, calculado no servidor sem expor o net ao cliente.
   - **CU-M2-02 (Hold Aéreo + Comparativo na Proposta):** Agente busca voos no `PassHubLiveQuoterPanel`, gera `HOLD_ONLY` no Wooba para segurar tarifa e injeta 2 opções comparativas diretamente no `UnifiedProposalWorkspace`.
   - **CU-M2-03 (Preflight Anti-Duplicidade de Hotel):** Ao cadastrar hotel manualmente, o sistema consulta `hotels_bank` para evitar duplicatas ("Grand Palladium Imbassaí" vs "Palladium Imbassai") e enriquece mídia/SEO.
4. **Regras de Negócio & Lógicas:**
   - **Política de Markup por Canal:** Respeita hierarquia `Fornecedor específico` -> `Política padrão da agência` (`app_markup_percent`, `agency_markup_percent`, `corporate_markup_percent`, `fare_pricing_mode: net | gross`).
   - **Segurança de Integração:** Credenciais criptografadas em cofre (`encryptSecret`/`decryptSecret`) e validação anti-SSRF (`assertSafeOperatorBaseUrl`) antes de qualquer chamada externa.

### Bloco B — Multifluxos e Passo a Passo Granular (Botão por Botão)

- **Fluxo A — Cotador Ao Vivo PassHub (`/workspace/turismo/cotacoes` ou dentro do Builder):**
  1. Usuário abre `PassHubLiveQuoterPanel` (`src/components/tourism/quotes/passhub-live-quoter-panel.tsx`).
  2. Seleciona origem/destino (`AirportCombobox`), datas, quartos (`adults`/`children`), cabine, categorias (`packages`, `flights`, `hotels`, `transfers`, `activities`, `cars`).
  3. Clica em `Buscar` -> `searchPassHubLiveQuoteFn` (`src/services/travel-gds-workbench.functions.ts`) -> cria sessão canônica (`createCanonicalQuoteSession`), executa `executeMultiProviderSearch` (`Promise.allSettled` em Wooba + InfoTravel + catálogo).
  4. Na lista de resultados, clica em `Adicionar à Proposta` / `Adicionar Opção Comparativa` (`onAddFlight`, `onAddHotel`, `onAddComparativeOption`).
- **Fluxo B — Gestão de Fornecedores & Markup (`/workspace/turismo/fornecedores`):**
  1. Acessa `/workspace/turismo/fornecedores` (`src/routes/workspace.turismo.fornecedores.tsx`).
  2. Clica em `Política de Markup` -> edita percentuais de `App Oficial`, `Agência`, `Corporativo`, `net/gross` e parcelamento (1–36x) -> `saveAgencyDefaultChannelMarkupsFn`.
  3. Na aba `infotravel_sync`, gerencia tokens (`issueIngestTokenFn`), testa coletor local (`127.0.0.1:3333/api/status`) e importa JSON/CSV (`ingestOperatorSyncBatch`).
- **Fluxo C — Emissões Aéreas, Hotéis e Destinos:**
  - `/workspace/turismo/aereos`: CRUD de bilhetes/PNR (`listFlightItineraries`, `createFlightItinerary`).
  - `/workspace/turismo/hoteis`: CRUD de hotéis com preflight (`checkHotelPreflightMatch`).
  - `/workspace/turismo/destinos`: CRUD de destinos (`listDestinations`).

### Bloco C — Inventário Real do Código vs. Documentação

| Funcionalidade / Engine / Editor | Status Real | Evidências (Arquivos e Símbolos) | Avaliação de Maturidade |
|---|---|---|---|
| Orquestrador Multi-Provider & Cofre | `COMPLETO E AVANÇADO` | `travel-gds-workbench.functions.ts`, `travel-supply-orchestrator.service.ts`, `travel-wooba-connector.service.ts` | Avançado: `Promise.allSettled`, cofre criptografado, SSRF guard, sessão canônica. |
| Painel PassHub Live Quoter | `COMPLETO E AVANÇADO` | `src/components/tourism/quotes/passhub-live-quoter-panel.tsx` | Avançado: 6 categorias, multi-quarto e callbacks diretos para o Builder. |
| Markup por Canal em Busca Direta Wooba | `PARCIAL` | `travel-wooba-connector.service.ts:209` vs `travel-supply-orchestrator.service.ts:177-188` | `searchWoobaFlights` usa `default_markup_percent` quando chamado direto; `loadSupplierMarkupPolicyForStore` só roda no ramo `isInfoTravelProvider`. |
| Mineração IA de Hotéis | `DESCONECTADO / ÓRFÃO` | `src/services/hotel-mining.functions.ts` (`mineHotelStructuredData`) vs `workspace.turismo.hoteis.tsx` | BFF existe, mas não há botão nem modal na UI de hotéis. |
| Mídia Hoteleira & Links SEO Públicos | `PARCIAL / QUEBRADO` | `workspace.turismo.hoteis.tsx`, `workspace.turismo.destinos.tsx:4` | Faltam `photo_type` (`official`/`guest`), `video_url` e links para `/_store/turismo/hoteis/$slug` e `/destinos/$slug` (`ExternalLink` importado sem uso). |

---

### Bloco D — Matriz de Gaps e Desconexões End-to-End (M1 & M2)

1. **[P1] Markup por canal inconsistente no conector Wooba:** `executeMultiProviderSearch` só aplica `loadSupplierMarkupPolicyForStore` no ramo InfoTravel, deixando buscas diretas Wooba sem política unificada de canal (`app`/`agency`/`corporate`).
2. **[P1] Mineração IA de Hotéis (`mineHotelStructuredData`) órfã:** BFF implementado sem gatilho na UI de `workspace.turismo.hoteis.tsx`.
3. **[P2] Falta de governança de mídia (`official` vs `guest` + `video_url`) e links SEO em Hotéis/Destinos:** Impede o agente de publicar e conferir diretamente a vitrine SEO gerada a partir do workspace.
4. **[P2] Lembretes CRM sem disparo automático:** `LeadRemindersManager` depende de salvamento manual do dossiê e não possui worker de notificação de vencimento.

### Bloco E — Especificação de Melhorias (Sintaxe EARS)

- **[EARS-M2-01 | P1]** `When` a search is executed across any GDS provider (including Wooba and InfoTravel) in `executeMultiProviderSearch`, `the system shall` apply `loadSupplierMarkupPolicyForStore` uniformly according to the target channel (`app`, `agency`, `corporate`) and `fare_pricing_mode` (`net`, `gross`).
- **[EARS-M2-02 | P1]** `When` the agent clicks "Minerar Hotel por URL/Texto" in `workspace.turismo.hoteis.tsx`, `the system shall` invoke `mineHotelStructuredData`, pre-fill structured amenities/media separating `official` vs `guest` photos and `video_url`, and expose a direct link to `/turismo/hoteis/$slug`.
- **[EARS-M1-01 | P2]** `When` a reminder in `LeadRemindersManager` reaches its scheduled `dueAt` timestamp, `the system shall` persist it independently of the full dossier form save and emit an in-app/push notification to the assigned seller.

```mermaid
flowchart LR
    A[Vitrine / WhatsApp / Extensão InfoTravel] -->|captureAppTravelQuoteToCrm / API| B[M1: Leads CRM & Radar]
    B -->|TourismPipeCardDossier| C[Anamnese + Viajantes MRZ/DS160 + LGPD]
    B -->|Gerar Proposta| D[M3: UnifiedProposalWorkspace]
    E[M2: PassHub / Wooba / InfoTravel] -->|Markup Canal net/gross| D
    F[hotel-mining.functions.ts] -.->|ÓRFÃO: sem botão UI| G[workspace.turismo.hoteis.tsx]
```
