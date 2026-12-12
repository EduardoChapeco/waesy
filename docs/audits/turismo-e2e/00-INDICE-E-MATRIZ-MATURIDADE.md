# Índice Mestre — Mapeamento Conceitual, Auditoria End-to-End & Maturidade do Nicho de Turismo (Waesy)

**Data da Auditoria:** 2026-12-01  
**Escopo:** 12 Macro-Módulos (`M1` a `M12`), fluxos completos, multifluxos, editores, builders, engines, specs (`docs/specs/`) e código real (`src/routes/`, `src/components/`, `src/services/`).  
**Regra de Evidência:** Todos os apontamentos abaixo foram verificados diretamente nos arquivos-fonte e documentações listados em cada dossiê.

---

## 1. Índice de Dossiês Gerados

| Arquivo | Módulos Cobertos | Foco Principal |
|---|---|---|
| [`01-M1-M2-CRM-COTACOES-GDS.md`](./01-M1-M2-CRM-COTACOES-GDS.md) | M1 & M2 | Captação, Kanban, Dossiê 360°, Radar, PassHub, Wooba, InfoTravel & Markup |
| [`02-M3-PROPOSTAS-BUILDER.md`](./02-M3-PROPOSTAS-BUILDER.md) | M3 | `UnifiedProposalWorkspace`, `StudioSidebarEditor` (12 abas), `ProposalWebPageBuilder`, Aceite & Templates |
| [`03-M4-RESERVAS-VOUCHERS-PARIDADE.md`](./03-M4-RESERVAS-VOUCHERS-PARIDADE.md) | M4 | Viagens, Vouchers (`travel_vouchers` vs `tourism_vouchers`), Portal do Viajante & **Paridade Proposta vs. Voucher** |
| [`04-M5-CONTRATOS-ASSINATURA.md`](./04-M5-CONTRATOS-ASSINATURA.md) | M5 | `ContractWorkspaceStudio`, Cláusulas, Aditivos, Multifluxos & Assinatura (`/_store/contrato/$token` vs `/assinar/$token`) |
| [`05-M6-EXCURSOES-GRUPOS-FROTA.md`](./05-M6-EXCURSOES-GRUPOS-FROTA.md) | M6 | `NewGroupTourWizard`, Frota 2D, `BusSeatMap`, Rooming List, Livro-Caixa, Magic Link & Embarques |
| [`06-M7-M8-OCR-POS-VENDA-REACOMODACAO.md`](./06-M7-M8-OCR-POS-VENDA-REACOMODACAO.md) | M7 & M8 | Hub OCR/InfoTravel, Conflitos, Incidentes, Reacomodação ANAC 400, Vistos DS-160/MRZ & Radar |
| [`07-M9-FINANCEIRO-COMISSOES-FORNECEDORES.md`](./07-M9-FINANCEIRO-COMISSOES-FORNECEDORES.md) | M9 | 8 Blocos Financeiros, Recibos Off-Payroll SHA-256, Borderôs Operadoras & Metas EWMA |
| [`08-M10-M11-M12-VITRINE-CORPORATIVO-FLYER.md`](./08-M10-M11-M12-VITRINE-CORPORATIVO-FLYER.md) | M10, M11 & M12 | Vitrine Pública, Checkout OTA, KYC, Turismo Corporativo B2B (VOLL) & Promotional Flyer Studio |

---

## 2. Score de Maturidade por Módulo e por Editor/Builder/Engine

| Módulo / Editor / Builder / Engine | Maturidade (1–5) | Status Real | Principais Pontos Fortes / Gargalos |
|---|---|---|---|
| **M1 — CRM, Dossiê 360° & Radar** (`TourismPipeCardDossier`, `AnamneseDocEditor`) | **4.2 / 5** | `COMPLETO COM ACOPLAMENTO` | Dossiê 360° riquíssimo (14 seções, MRZ, DS-160, LGPD), mas componente monolítico (8.103 linhas) e lembretes sem cron push. |
| **M2 — Cotações & GDS** (`PassHubLiveQuoterPanel`, `travel-supply-orchestrator`) | **3.8 / 5** | `PARCIAL` | Cofre criptografado, SSRF guard e PassHub ativos; falta markup de canal no ramo direto Wooba e botão UI para `mineHotelStructuredData`. |
| **M3 — Builder de Propostas** (`StudioSidebarEditor`, `ProposalWebPageBuilder`, `UnifiedProposalWorkspace`) | **4.7 / 5** | `COMPLETO E AVANÇADO` | 10 templates, 22 blocos web, countdown, PIN, aceite SHA-256. Falta editor nominal de passageiros (`pax_list`) no Studio e há sobreposição com `orcamentos.novo`. |
| **M4 — Criador/Editor de Vouchers & Reservas** (`VoucherCreationSheet` vs `VoucherStudio`) | **2.3 / 5** | `PARCIAL / BIFURCADO` | **Gargalo central:** `travel_vouchers` vs `tourism_vouchers` desconectados; `VoucherStudio` órfão; `VoucherCreationSheet` raso (sem CRM, sem pax 1:N, sem financeiro, sem preview). |
| **M5 — Studio de Contratos & Assinatura** (`ContractWorkspaceStudio`, `/_store/contrato/$token`) | **3.9 / 5** | `COMPLETO COM BUG P0` | Studio Word/A4 excelente, mas `getTripAggregate` filtra `"tourism"` enquanto Studio grava `"tourism_package"`; falta criar contrato direto de `tripId`. |
| **M6 — Excursões, Grupos & Frota** (`NewGroupTourWizard`, `BusSeatMap`, `vehicle_layouts`) | **3.7 / 5** | `PARCIAL` | Rooming list, orçamento e livro-caixa RPC sólidos; `BusFleetSelectorModal` órfão em `grupos.$id`, `BusSeatMap` quebra Double Decker, capacidade zerada em `frota.index`. |
| **M7 — Hub OCR & InfoTravel** (`documentos-ocr.tsx`, `travel-canonical-pipeline`) | **4.0 / 5** | `COMPLETO COM BUG P1` | Extração mecânica + visão IA + SHA-256 funcionais; `analyzeConflictsMutation` envia todos os docs da fila para um único `tripId`. |
| **M8 — Pós-Venda, Vistos, Radar & Reacomodação** | **2.5 / 5** | `PARCIAL / QUEBRADO` | Abas de Vistos retornam vazio por mismatch de status; link de Reacomodação aponta para rota errada; `createFlightAlternative` sem UI; `RadarMapWidget` sem `travelers`. |
| **M9 — Financeiro, Comissões & Borderôs** (`travel-commissions-unified`, `OperatorBillingPanel`) | **4.3 / 5** | `COMPLETO COM DUPLICIDADE` | 8 blocos + recibos SHA-256 + metas EWMA excelentes; coexiste motor legado `travel-commission.functions.ts` e planilha in-page em JSON separado. |
| **M10 — Vitrine Pública & Checkout OTA** (`OtaSelfServiceCheckoutModal`, `SmartTravelBookingModal`) | **3.5 / 5** | `PARCIAL / BUG P0 PIX` | KYC e Excursões 2D ótimos, mas `OtaSelfServiceCheckoutModal` tem chave Pix hardcoded (`financeiro@waesy.com.br`) e fallback silencioso de tarifa. |
| **M11 — Turismo Corporativo B2B** (`workspace.turismo.corporativo`, `CorporateVollConciergeView`) | **2.6 / 5** | `PARCIAL / BUG P0 RBAC` | Políticas, EMDs e WhatsApp Wooba bons; **falha crítica de RBAC** (auto-aprovação sem `platform_admin` + falta `assertStoreAccess`) e 11/12 botões VOLL apontam para carros. |
| **M12 — Promotional Flyer Studio** (`TravelPromoFlyerModal`, `TravelPromoArtboard`) | **4.1 / 5** | `COMPLETO COM RESSALVAS` | Exportação PNG/vídeo CORS-safe muito boa; comando rápido limita em 24x em vez de 36x. |

---

## 3. Top 10 Gaps Críticos (P0 / P1 Prioritários)

| # | Sev. | Módulo | Gap Encontrado (Com Evidência) | Impacto Direto |
|---|---|---|---|---|
| 1 | **P0** | M4 | **Bifurcação `travel_vouchers` vs. `tourism_vouchers`** (`travel-vouchers.functions.ts` vs `travel-lifecycle.functions.ts`) | Vouchers de propostas/OCR não aparecem na Central de Vouchers; vouchers manuais não aparecem na Viagem nem no Portal do Viajante. |
| 2 | **P0** | M5 | **Divergência de categoria `"tourism"` vs `"tourism_package"`** (`travel-lifecycle.functions.ts:423` vs `travel-contract-autofill.ts`) | Contratos emitidos pelo `ContractWorkspaceStudio` ficam invisíveis na aba `Contrato Digital` da Viagem. |
| 3 | **P0** | M10 | **Chave Pix hardcoded no Checkout OTA** (`OtaSelfServiceCheckoutModal.tsx:239-246`) | Pagamentos Pix de reservas OTA vão para `"financeiro@waesy.com.br"` em vez do Pix da agência. |
| 4 | **P0** | M10 | **Fallback silencioso de tarifa OTA** (`OtaSelfServiceCheckoutModal.tsx:160-175`) | Exibe `"Tarifa garantida pela agência"` mesmo quando `infotravelCheckRateFn` falha. |
| 5 | **P0** | M11 | **Auto-homologação Corporativa & falta de `assertStoreAccess`** (`workspace.turismo.corporativo.tsx:118-131`, `corporate-travel.functions.ts:47-81,151-274`) | Qualquer staff pode auto-aprovar capacidade B2B e acessar contas/membros sem validação de tenant (IDOR). |
| 6 | **P0** | M8 | **Filtro de Vistos quebrado + Link de Reacomodação errado** (`vistos.tsx:92-95`, `reacomodacao.tsx:369`) | Abas `Em Andamento`/`Entrevistas`/`Aprovados` retornam vazio; link de aceite de voo abre ficha cadastral em vez de reacomodação. |
| 7 | **P1** | M4 | **`VoucherStudio` órfão & `VoucherCreationSheet` raso** (`vouchers.index.tsx:14`, `voucher-creation-sheet.tsx`) | Editor visual completo não é usado; criador atual não edita `trip_id`, `passengers_data`, `tours_data`, `pickupTime`, financeiro nem preview. |
| 8 | **P1** | M5 | **Sem fluxo "Contrato a partir de Viagem" & Assinatura pública dual** (`new-travel-contract-sheet.tsx`, `viagens.$id.tsx:1464`) | Botão na viagem não passa `tripId`; `/_store/contrato/$token` não tem OTP/Gov.br de `/assinar/$token`. |
| 9 | **P1** | M6 | **`BusFleetSelectorModal` órfão + `BusSeatMap` sem `floor` + origem hardcoded** (`grupos.$id.tsx:1`, `bus-seat-map.tsx:75`, `NewGroupTourWizard.tsx:358`) | Não escolhe veículo real da frota 2D no grupo; ônibus Double Decker sobrescrevem assentos; origem fixa em `"São Miguel do Oeste"`. |
| 10 | **P1** | M7/M8 | **Conflitos OCR em lote errado + Sem UI de `createFlightAlternative` + Radar vazio** (`documentos-ocr.tsx:186`, `reacomodacao.tsx`, `radar.tsx:314`) | Analisa docs de viagens diferentes juntos; alternativas de voo não têm UI; mapa radar não recebe viajantes ativos. |

---

## 4. Fluxo Ideal Conectado End-to-End (Visão Alvo)

```mermaid
flowchart LR
    M1[M1: CRM & Radar] --> M2[M2: GDS / PassHub / Markup]
    M2 --> M3[M3: Proposal Studio + pax_list]
    M3 -->|Aceite + Hash| M4[M4: Viagem + SSOT Vouchers + VoucherStudio]
    M3 -->|Aceite + Hash| M5[M5: Contrato Studio + Assinatura Unificada]
    M4 <-->|tripId + tourism_package| M5
    M7[M7: OCR & InfoTravel] --> M1 & M3 & M4
    M4 --> M6[M6: Grupos / Frota 2D / Embarque]
    M4 --> M8[M8: Radar / Incidentes / Reacomodação ANAC]
    M4 & M5 & M6 --> M9[M9: SSOT Financeiro / Borderôs / Recibos]
    M10[M10: Vitrine / OTA Pix Real] --> M1 & M4
    M11[M11: B2B RBAC + VOLL] --> M2 & M4 & M9
    M12[M12: Flyer Studio 36x] --> M10
```
