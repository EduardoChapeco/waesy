# M3 — Builder e Editor de Propostas & Orçamentos

**Escopo:** `UnifiedProposalWorkspace`, `StudioSidebarEditor`, `ProposalWebPageBuilder`, `TourismProposalsManager`, rotas `/workspace/turismo/propostas/*`, `/workspace/orcamentos/*` e visão pública `/_store/proposta.$token*`.
**Status Consolidado:** `COMPLETO E AVANÇADO` (maior nível de maturidade do ecossistema, com ressalva de duplicidade de superfícies e ausência de lista nominal de passageiros dentro do `StudioSidebarEditor`).

---

## Bloco A — Narração Conceitual e Fundamento de Negócio (Como Deveria Ser)

1. **Para que serve & Dor que resolve:**
   É o coração comercial da agência: transforma cotações técnicas frias (linhas de GDS, textos de operadora, prints de hotel) em propostas interativas de alta conversão — tanto em **Lâmina PDF/Story** quanto em **Página Web Editorial responsiva** com opções comparativas, mapas de voo/cruzeiro, contagem regressiva e aceite digital juridicamente rastreável.
2. **Impacto na Empresa:**
   - **Taxa de Fechamento:** Apresentação visual padrão boutique (10 templates) reduz objeção de preço e compara pacotes lado a lado sem planilhas confusas.
   - **Velocidade Operacional:** OCR + IA de roteiro + busca PassHub reduzem a montagem de uma proposta complexa de 45 minutos para < 5 minutos.
   - **Blindagem Jurídica:** `snapshot_hash` SHA-256 trava exatamente o que o cliente aceitou, impedindo divergência entre proposta e contrato.
3. **Casos de Uso Reais:**
   - **CU-M3-01 (Pacote Comparativo 3 Opções):** Cliente pede Cancún em junho. Agente monta 1 proposta com 3 opções (`Econômica`, `All-Inclusive 5*`, `Luxo Frente Mar`) no `UnifiedProposalWorkspace`, publica link web com PIN de acesso e countdown de 48h.
   - **CU-M3-02 (Proposta Multi-Quarto Familiar):** 2 casais + 3 crianças (2, 7 e 14 anos). O `RoomOccupancyBuilder` calcula rateio por quarto e `payerName` separado, exibindo valor transparente na página pública.
   - **CU-M3-03 (Aceite Staff vs. Aceite Público):** Cliente aprova pelo WhatsApp; o agente clica em `Converter em Viagem` ou `Emitir Contrato` no Studio, e `ensureStaffProposalAcceptanceForAction` registra aceite administrativo idempotente com hash criptográfico.
4. **Regras de Negócio & Lógicas:**
   - **Aceite Público Estrito:** Só permitido quando `status === "sent"`, `snapshot_hash` válido e `valid_until` não expirado (`_store.proposta.$token.tsx`).
   - **Visibilidade & Segurança:** 4 modos (`public`, `link_only`, `password` com PIN via `ProposalPasswordDialog`, `private`) + flag `is_hidden`.
   - **Parcelamento Dinâmico:** Limite até 36x herdado da política do fornecedor (`StudioSupplierInstallmentsCard`).

---

## Bloco B — Multifluxos e Passo a Passo Granular (Botão por Botão)

- **Fluxo A — Criação Rápida via `UnifiedProposalWorkspace` (Standalone, Lead CRM ou Cotação):**
  1. Usuário clica em `Nova Proposta` (`/workspace/turismo/propostas?new=true`), `Gerar Proposta` no `LeadCard`/`TourismPipeCardDossier`, ou `Converter em Proposta` em `/workspace/turismo/cotacoes`.
  2. Escolhe modo `quick_canvas` ou `wizard`. Pode importar cotação via OCR (`processOperatorQuoteOcr` / `parseUniversalDocumentOCR`) ou buscar ao vivo no `PassHubLiveQuoterPanel`.
  3. Define cliente (`CustomerSearchCombobox`), destino, datas (`sanitizeTripRange`), quartos (`RoomOccupancyBuilder`), voos (`proposalFlights[]`), hotéis (`proposalHotels[]`), transfers, cruzeiros (`proposalCruises[]`), passeios, pets (`TravelPetsEditor`), inclusões/exclusões e termos (`WaesyDocumentEditor`).
  4. Clica em `Salvar & Abrir Studio` (`createTravelProposal`) ou `Salvar & WhatsApp` (`ProposalShareWhatsappModal`).
- **Fluxo B — Edição Avançada no Studio (`/workspace/turismo/propostas/$id`):**
  1. Alterna entre visão `canvas` (Lâmina PDF/PNG com `ProposalCanvasRenderer`) e `web` (`ProposalWebShowcase` desktop/mobile).
  2. Na barra lateral (`StudioSidebarEditor` — 12 abas: `design`, `web`, `dados`, `voos`, `hotel`, `rodoviario`, `cruzeiro`, `roteiro`, `servicos`, `inclusoes`, `opcoes`, `preco`), ajusta template (10 opções), formato (5 formatos), seções ocultas e dados operacionais; salvamento ocorre em fila serializada com debounce + `flushPendingSaves`.
  3. Na aba `web` (`ProposalWebPageBuilder`), escolhe tema (`editorial`, `modern`, `boutique`, `dark`), hero (`split`, `gallery_mosaic_3`, `gallery_bento_4`, etc.), reordena 22 tipos de blocos, configura `countdown_config` e sobe PDF de conhecimento para o Consultor IA (`extractProposalKnowledgePdfText`).
  4. No header, executa: `Exportar` (`DocumentExportMenu` PDF/PNG/HTML/Word), `Publicar Hot Oferta` (`HotOfferPublisherDialog`), `Emitir Contrato` (`createContractFromProposal` ou `issueCustomizedContractFromProposal`), ou `Converter em Viagem` (`convertProposalToTrip`).
- **Fluxo C — Fluxo Público do Viajante (`/_store/proposta.$token` e `.card`):**
  1. Cliente abre `/proposta/$token`. Se `password`, digita PIN (`verifyTravelProposalAccessPin`).
  2. Alterna entre `Página Web` e `Lâmina PDF`, seleciona opção comparativa, tira dúvidas com `TourismProposalAiDrawer` ou baixa PDF.
  3. Clica em `Aceitar Proposta` -> abre `TravelProposalCheckoutModal` -> preenche `passenger_manifest` nominal e conclui aceite (`approveTravelProposal`).
- **Fluxo D — Orçamentos Genéricos vs. TravelOS (`/workspace/orcamentos/*`):**
  - `/workspace/orcamentos/novo` permite escolher modo `commercial` (`createQuote` -> `/workspace/orcamentos/$id/editor`) ou `travelos` (`createTravelProposal`).

---

## Bloco C — Inventário Real e Avaliação de Maturidade do Builder

| Componente / Rota | Status Real | O que edita de forma avançada | Limitações / Pontos de Atenção |
|---|---|---|---|
| `src/routes/workspace.turismo.propostas.$id.tsx` | `COMPLETO E AVANÇADO` | Dual-mode (`canvas` + `web`), fila de save com flush, exportação multi-formato, contrato e conversão em viagem. | Arquivo denso (1.263 linhas). |
| `src/components/tourism/studio/studio-sidebar-editor.tsx` | `COMPLETO E AVANÇADO` | 12 abas completas (voos com conexões/bagagem/SVG, hotéis, rodoviário, cruzeiro, roteiro IA, serviços, opções comparativas, preço/parcelas). | **Não edita lista nominal de passageiros (`pax_list`)** — edita apenas `currentRooms` (contagens). |
| `src/components/tourism/studio/proposal-web-page-builder.tsx` | `COMPLETO E AVANÇADO` | 4 temas, 6 heros, 22 blocos, `countdown_config` com 5 posições, Consultor IA com PDF. | Nenhuma limitação crítica. |
| `src/components/tourism/unified-proposal-workspace.tsx` | `COMPLETO E AVANÇADO` | Criação rápida + OCR + PassHub + `RoomOccupancyBuilder` + `TravelPetsEditor` + cruzeiros. | Monólito de 6.250 linhas; sobrepõe escopo com `workspace.orcamentos.novo.tsx` (3.161 linhas). |
| `src/components/tourism/proposals/TourismProposalsManager.tsx` | `COMPLETO E AVANÇADO` | Planilha (`ProposalsSheetTable`) + Grid, bundle multi-proposta em link único, PIN, preview e WhatsApp. | — |
| `src/routes/_store.proposta.$token.tsx` | `COMPLETO E AVANÇADO` | PIN, alternância Web/PDF, Consultor IA, aceite com `snapshot_hash` e `TravelProposalCheckoutModal`. | — |

---

## Bloco D — Matriz de Gaps e Desconexões End-to-End (M3)

1. **[P1] Ausência de Editor Nominal de Passageiros (`pax_list`) no `StudioSidebarEditor`:** `studio-sidebar-editor.tsx` (linhas 2020–2100) edita quartos e contagens (`currentRooms`), obrigando o agente a preencher nomes/CPFs/passaportes apenas no `TourismPipeCardDossier` ou esperar o cliente preencher no `TravelProposalCheckoutModal`.
2. **[P2] Fragmentação de 3 Builders Semelhantes:** `UnifiedProposalWorkspace` (6.250 linhas), `StudioSidebarEditor` (4.925 linhas) e `workspace.orcamentos.novo.tsx` (3.161 linhas) duplicam lógica de montagem de itens e formulários, aumentando custo de manutenção e risco de deriva entre `commercial` e `travelos`.

---

## Bloco E — Especificação de Melhorias (Sintaxe EARS)

- **[EARS-M3-01 | P1]** `When` an agent opens the `dados` tab in `StudioSidebarEditor` (`src/components/tourism/studio/studio-sidebar-editor.tsx`), `the system shall` provide an inline nominal passenger manifest editor (`pax_list` with full name, CPF/passport, birth date, and room assignment) synchronized with `TourismPipeCardDossier` and pre-populated into `convertProposalToTrip` and `createContractFromProposal`.
- **[EARS-M3-02 | P2]** `When` a user initiates a tourism quote from `/workspace/orcamentos/novo`, `the system shall` route directly to the canonical `UnifiedProposalWorkspace` without maintaining duplicate travel form state inside `workspace.orcamentos.novo.tsx`.

```mermaid
flowchart LR
    L[M1: Lead / Cotação / OCR] --> U[UnifiedProposalWorkspace]
    P[M2: PassHub / GDS] --> U
    U -->|createTravelProposal| S[Studio: propostas.$id]
    S -->|12 Abas + WebPageBuilder| PUB[_store.proposta.$token]
    PUB -->|Aceite + snapshot_hash| CHK[TravelProposalCheckoutModal]
    S -->|Aceite Staff| ST[ensureStaffProposalAcceptanceForAction]
    CHK --> NEXT[M4: convertProposalToTrip / M5: Contrato]
    ST --> NEXT
```
