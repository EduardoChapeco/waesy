# M7 & M8 — OCR Multimodal, Hub de Documentos, Pós-Venda, Vistos, Radar & Reacomodação

**Escopo:** `M7` (Extração mecânica + IA multimodal, Hub de ingestão InfoTravel/PDF, resolução de conflitos documentais) e `M8` (Incidentes, Reacomodação ANAC 400, Vistos DS-160/MRZ e Radar de Viajantes).
**Status Consolidado:** M7 (`COMPLETO COM BUG DE CONFLITO EM LOTE`) | M8 (`PARCIAL / LINKS E FILTROS QUEBRADOS`).

---

## PARTE I — MÓDULO M7: OCR, EXTRAÇÃO MULTIMODAL & HUB DE DOCUMENTOS

### Bloco A — Narração Conceitual e Fundamento de Negócio (Como Deveria Ser)

1. **Para que serve & Dor que resolve:**
   Agências recebem centenas de PDFs, prints de tela e e-mails de operadoras (CVC, Orinter, InfoTravel, cias aéreas) com layouts heterogêneos. O Hub de OCR extrai passageiros, localizadores, voos, hotéis e valores automaticamente, deduplica por hash SHA-256, detecta conflitos entre versões (ex: mudança de horário ou sobrenome diferente) e injeta os dados no CRM, Proposta, Reserva ou Financeiro.
2. **Impacto na Empresa:**
   Reduz em até 80% o tempo de digitação manual e elimina erros de digitação de PNR, datas de embarque e nomes de passageiros.
3. **Casos de Uso Reais:**
   - **CU-M7-01 (PDF de Reserva InfoTravel -> Viagem):** Agente sobe PDF ou usa extensão; `extractDocumentMechanically` lê texto puro sem gastar tokens de visão; se for imagem, faz fallback para IA multimodal e aplica na viagem.
   - **CU-M7-02 (Detecção de Conflito Documental):** Novo PDF de reemissão traz horário de saída diferente do cadastrado na viagem. O motor gera conflito em `travel_document_conflicts` para aprovação explícita do agente.
   - **CU-M7-03 (Scanner 9:16 no Embarque):** Agente cola print (`Ctrl+V`) no `MultimodalOcrUploader` e gera instantaneamente o `DigitalCompanionCard` do passageiro.
4. **Regras de Negócio & Lógicas:**
   - **Idempotência SHA-256:** Mesmo arquivo não deve duplicar ingestões (`travel_document_ingestions`).
   - **Isolamento por Viagem:** Análise de conflitos (`analyzeTravelDocumentConflicts`) deve comparar exclusivamente documentos pertencentes ao mesmo `tripId`.

### Bloco B — Multifluxos e Passo a Passo Granular (Botão por Botão)

- **Fluxo A — Hub de Documentos (`/workspace/turismo/documentos-ocr`):**
  1. Usuário abre `/workspace/turismo/documentos-ocr` (`TravelDocumentReviewPage`).
  2. Clica em `Upload / Colar Documento` -> `handleFileUpload` lê arquivo -> clica em `Escanear com OCR` -> `ingestTravelDocumentForReview`.
  3. Na fila (`needs_review`/`applied`/`failed`), clica em `Aplicar em Viagem/Rascunho` (`applyReviewedTravelDocumentToTrip` / `applyTravelOcrToDraft`) ou `Analisar Conflitos` (`analyzeTravelDocumentConflicts`).
- **Fluxo B — Extensões & Ingestão (`/workspace/extensoes` e `InfotravelIntegrationPanel`):**
  1. Gera token Bearer -> baixa extensão `.zip` -> envia capturas automaticamente ou importa CSV/JSON via `ingestOperatorSyncBatch`.
- **Fluxo C — Scanner Embutido (`MultimodalOcrUploader`, `OperatorVoucherImportSheet`, `TravelAiImporterBanner`):**
  - Acionados dentro de Vouchers, Viagens, Embarques, Reacomodação, Radar e Flyer Studio.

### Bloco C — Inventário Real e Gaps de M7

| Funcionalidade / Engine | Status Real | Evidências | Limitação / Bug Encontrado |
|---|---|---|---|
| Extração Mecânica + Visão IA | `COMPLETO E AVANÇADO` | `mechanical-document-extractor.server.ts`, `multimodal-ocr.functions.ts` | Operacional com cobrança `charge_token_tollbooth`. |
| Pipeline Canônico & Dedupe SHA-256 | `COMPLETO E AVANÇADO` | `travel-canonical-pipeline.functions.ts` | Operacional com `hotels_bank` auto-catalogação. |
| Análise de Conflitos na UI | `QUEBRADO (P1)` | `src/routes/workspace.turismo.documentos-ocr.tsx:186-188` | `analyzeConflictsMutation` envia `documents.map(d => d.id)` (todos os docs da fila, de viagens diferentes) para um único `tripId`. |
| Upload Assíncrono no Modal OCR | `PARCIAL (Race)` | `src/routes/workspace.turismo.documentos-ocr.tsx:102-124` | `reader.readAsDataURL` assíncrono não bloqueia botão `Escanear com OCR` durante leitura de arquivos grandes (até 15MB). |
| Importação CSV InfoTravel | `PARCIAL (Hardcoded)` | `src/components/admin/infotravel-integration-panel.tsx:249` | `parseOperatorCsvToSyncItems(text, "orinter")` fixa slug `"orinter"` para qualquer CSV. |

---

## PARTE II — MÓDULO M8: PÓS-VENDA, INCIDENTES, VISTOS, RADAR & REACOMODAÇÃO

### Bloco A — Narração Conceitual e Fundamento de Negócio (Como Deveria Ser)

1. **Para que serve & Dor que resolve:**
   Sustenta a operação crítica após a venda: gerencia processos consulares de vistos (incluindo pré-análise DS-160 e leitura MRZ de passaporte), monitora viajantes em trânsito no Radar Geográfico com alertas de destino, registra incidentes com timeline e calcula automaticamente direitos ANAC 400 (assistência material, reacomodação, reembolso) em alterações/cancelamentos de voo, enviando link de aceite ao passageiro.
2. **Impacto na Empresa:**
   Transforma crises aéreas em fidelização (resposta rápida com base legal ANAC 400), evita perda de prazos de visto e centraliza a gestão de risco de viajantes no exterior.
3. **Casos de Uso Reais:**
   - **CU-M8-01 (Alteração Involuntária de Voo > 4h):** Cia aérea altera voo. Agente sobe notificação via OCR em `/workspace/turismo/reacomodacao`, sistema calcula direitos ANAC 400 (`calculateAnacRights`), agente cadastra 2 alternativas de voo (`createFlightAlternative`) e envia link público para o cliente escolher e aceitar.
   - **CU-M8-02 (Gestão de Visto Americano):** Agente abre `/workspace/turismo/vistos`, cria processo no `NewVisaWizard`, roda scanner MRZ do passaporte + avaliação de vínculos DS-160 (`evaluateUsVisaDs160ConsularTies`), acompanha abas `Em Andamento` e `Entrevistas`.
   - **CU-M8-03 (Radar de Crise no Destino):** Furacão ou greve aérea em destino ativo. Agente abre `/workspace/turismo/radar`, vê no mapa todos os viajantes com embarque próximo na região e dispara alerta/incidente.

### Bloco B — Multifluxos e Passo a Passo Granular (Botão por Botão)

- **Vistos (`/workspace/turismo/vistos`):** `SegmentedControl` filtra status -> `NewVisaWizard` cria -> cards atualizam status (`updateTravelVisaStatus`), exportam CSV, ou abrem `Pré-Análise DS-160 & Scanner MRZ`.
- **Reacomodação (`/workspace/turismo/reacomodacao`):** KPIs ANAC -> `Nova Contingência` (com OCR `parseUniversalDocumentOCR`, cálculo `calculateAnacRights`) -> card permite mudar status, enviar WhatsApp e clicar em `Copiar Link de Aceite`.
- **Incidentes (`/workspace/turismo/incidentes`):** Lista tickets -> sheet de detalhe com timeline (`addIncidentEvent`), cálculo ANAC 400 e botão WhatsApp; sheet de novo incidente (`createTourismIncident`).
- **Radar (`/workspace/turismo/radar`):** Filtro por continente -> `RadarMapWidget` -> alertas ativos -> grid de destinos (`upsertDestinationIntelligence`, `createTravelAlert`).

### Bloco C — Inventário Real e Gaps de M8

| Funcionalidade / Tela | Status Real | Evidências | Limitação / Bug Encontrado |
|---|---|---|---|
| Filtro de Abas em Vistos | `QUEBRADO (P0/P1)` | `workspace.turismo.vistos.tsx:92-95,506-516` vs `travel-visas.functions.ts:57-59` | UI passa `"in_progress"`, `"interview"`, `"approved"` para `q.eq('status', data.status)`, mas banco usa `coleta_documentos`, `entrevista_agendada`, `aprovado`. Abas retornam vazio! |
| Link de Aceite em Reacomodação | `QUEBRADO (P0)` | `workspace.turismo.reacomodacao.tsx:369` vs `src/routes/viajante.$token.tsx:11-28` | Botão copia `/viajante/${c.id}` (UUID do caso), mas `/viajante/$token` espera token de ficha cadastral (`getTravelerFormContext`), não aceite de reacomodação. |
| Alternativas de Voo (`createFlightAlternative`) | `DESCONECTADO / SEM UI` | `travel-reaccommodation.functions.ts:189-250` vs `reacomodacao.tsx` | BFF completo existe (`createFlightAlternative`, `analyzeFlightDifferences`), mas `reacomodacao.tsx` não renderiza alternativas nem formulário para criá-las. |
| `RadarMapWidget` | `DESCONECTADO` | `workspace.turismo.radar.tsx:314` vs `radar-map-widget.tsx:19` | `<RadarMapWidget />` é chamado sem `travelers` (`travelers = []`), exibindo sempre mapa vazio de viajantes. |
| Incidentes <-> Viagem/Reacomodação | `PARCIAL` | `tourism-incidents.functions.ts:132-133` vs `incidentes.tsx:134-147` | BFF aceita `trip_id` e `flight_change_case_id`, mas UI não tem seletores para vincular. |
| `WorkspaceDashboardSheet` em Radar | `QUEBRADO (Props)` | `workspace.turismo.radar.tsx:307-312` | Passa `open`/`onOpenChange`/`items` em vez de `isOpen`/`onClose`/`metrics`. |

---

### Bloco D & E — Gaps Consolidados e Especificação EARS (M7 & M8)

- **[EARS-M7-01 | P1]** `When` the agent clicks `Analisar Conflitos` in `workspace.turismo.documentos-ocr.tsx`, `the system shall` filter `ingestionIds` strictly to documents associated with the selected `tripId` and disable `Escanear com OCR` while `FileReader` is reading the file.
- **[EARS-M8-01 | P0]** `When` an agent selects `Em Andamento`, `Entrevistas`, or `Aprovados` in `workspace.turismo.vistos.tsx`, `the system shall` map tab keys to the canonical database status arrays (e.g., `in` filter) inside `listTravelVisas`.
- **[EARS-M8-02 | P0]** `When` an agent clicks `Copiar Link de Aceite` in `workspace.turismo.reacomodacao.tsx`, `the system shall` generate a dedicated reaccommodation acceptance route/token displaying the case details and `travel_flight_alternatives` created via `createFlightAlternative` UI.
- **[EARS-M8-03 | P1]** `When` `workspace.turismo.radar.tsx` loads, `the system shall` query active trips (`tourism_trips` / `travel_departures_kanban`) and pass real `travelers` coordinates to `<RadarMapWidget travelers={...} />`.

```mermaid
flowchart LR
    DOC[M7: documentos-ocr.tsx] -->|Bug: envia todos IDs| CONF[analyzeTravelDocumentConflicts]
    VIS[M8: vistos.tsx] -->|Bug: filtro literal in_progress| VDB[(travel_visas - coleta_documentos)]
    REA[reacomodacao.tsx] -->|Falta UI| ALT[createFlightAlternative]
    REA -->|Link errado /viajante/id| TOK[viajante.$token - Ficha Cadastral]
    RAD[radar.tsx] -.->|travelers=[] vazio| MAP[RadarMapWidget]
```
