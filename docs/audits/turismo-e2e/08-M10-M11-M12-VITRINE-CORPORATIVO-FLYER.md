# M10, M11 & M12 — Vitrine Pública, Checkout OTA, Turismo Corporativo B2B & Promotional Flyer Studio

**Escopo:** `M10` (Vitrine `/turismo`, pacotes, destinos, hotéis, locação, classificados de turismo, KYC e Checkout OTA), `M11` (Turismo Corporativo B2B / VOLL Concierge) e `M12` (Marketing Turístico & Flyer Studio).
**Status Consolidado:** M10 (`PARCIAL — GAP FINANCEIRO CRÍTICO NO PIX OTA`) | M11 (`PARCIAL — GAP DE SEGURANÇA RBAC/IDOR + BOTÕES DECORATIVOS`) | M12 (`COMPLETO COM RESSALVAS`).

---

## PARTE I — MÓDULO M10: VITRINE PÚBLICA, PACOTES & CHECKOUT OTA

### Bloco A — Narração Conceitual e Fundamento de Negócio
1. **Para que serve & Dor que resolve:** Exposição pública de pacotes, destinos SEO, hotéis, aluguel de carros, ônibus e classificados de turismo com conversão self-service (Checkout OTA, Excursões 2D, KYC facial+documento) ou captação de orçamento.
2. **Impacto na Empresa:** Transforma a agência em canal direto de venda 24/7 sem depender apenas de atendimento humano, reduzindo CAC e fraude (KYC + LGPD).
3. **Casos de Uso Reais:**
   - **CU-M10-01 (Compra Self-Service de Excursão):** Cliente abre `/_store/turismo/$id`, abre `SmartTravelBookingModal` em 5 etapas, escolhe poltrona 2D, quarto compartilhado/single (com aviso de base dupla), opta por sinal + saldo em até 36x e conclui reserva (`bookGroupTourReservation`).
   - **CU-M10-02 (Checkout OTA InfoTravel + KYC):** Viajante seleciona oferta InfoTravel no `OtaSelfServiceCheckoutModal`, passa por revalidação de tarifa (`infotravelCheckRateFn`), verificação KYC (`TravelerVerificationFlow` com OCR + selfie + GPS) e paga via Pix/Cartão.
   - **CU-M10-03 (Guia SEO de Destino/Hotel -> Lead):** Visitante lê `/_store/turismo/destinos/$slug` ou `/hoteis/$slug`, clica em `Solicitar Cotação` (`TravelQuoteModal`) e cai direto no CRM (M1).
4. **Regras de Negócio & Lógicas:**
   - **Revalidação Obrigatória de Tarifa OTA:** Se `infotravelCheckRateFn` falhar ou estiver indisponível, o checkout **NUNCA** pode assumir preço em cache como "garantido" — deve bloquear emissão automática e redirecionar para cotação assistida.
   - **Chave Pix da Agência:** Todo BRCode Pix gerado no checkout deve usar exclusivamente `stores.settings.pix_key` da agência vendedora.

### Bloco B & C — Multifluxos, Inventário e Gaps Críticos de M10
- **Rotas & Componentes:** `_store.turismo.index.tsx`, `_store.turismo.$id.tsx`, `_store.turismo.aluguel-carros.$id.tsx`, `_store.turismo.destinos.$slug.tsx`, `_store.turismo.hoteis.$slug.tsx`, `OtaSelfServiceCheckoutModal.tsx`, `SmartTravelBookingModal.tsx`, `TravelerVerificationFlow.tsx`, `travel-package-form.tsx`, `travel-package-detail-view.tsx`, `classified-travel-section.tsx`, `customer-travel-portal.tsx`.
- **Gaps Reais com Evidência:**
  1. **[P0 — Crítico Financeiro] Chave Pix Hardcoded no Checkout OTA:** `src/components/tourism/booking/OtaSelfServiceCheckoutModal.tsx:239-246` chama `generatePixBrCode({ pixKey: "financeiro@waesy.com.br", ... })`, desviando pagamentos Pix da agência para uma chave fixa hardcoded.
  2. **[P0 — Crítico Comercial] Fallback Silencioso de Tarifa OTA:** `OtaSelfServiceCheckoutModal.tsx:160-175` mantém `offer.priceCents` como `"Tarifa garantida pela agência"` no `catch` quando `infotravelCheckRateFn` falha ou `storeId` não existe.
  3. **[P2] Ambiguidade de Rotas `/pacotes`:** `workspace.pacotes.index.tsx` e `_store.conta.pacotes.tsx` são de **Pacotes de Aulas/Serviços** (`service-packages.functions.ts`), não de turismo.

---

## PARTE II — MÓDULO M11: TURISMO CORPORATIVO B2B

### Bloco A — Narração Conceitual e Fundamento de Negócio
1. **Para que serve & Dor que resolve:** Atende empresas clientes (contas B2B) com política de viagens (teto por trecho, antecedência mínima, classe permitida), centros de custo/projetos, fluxo de aprovação por gestores, cofre de documentos dos colaboradores, controle de créditos de bilhetes não voados (EMD `air_ticket_credits`) e concierge via WhatsApp.
2. **Impacto na Empresa:** Abre receita recorrente B2B com governança enterprise (estilo VOLL/Paytrack) e evita perda de créditos aéreos corporativos.
3. **Casos de Uso Reais:**
   - **CU-M11-01 (Solicitação Fora da Política + Aprovação WhatsApp):** Colaborador pede voo pelo WhatsApp (`toolSearchCorporateFlightsWooba`); sistema sinaliza farol amarelo/vermelho de política e dispara aprovação (`toolDispatchWhatsAppApproval`) para o gestor da empresa.
   - **CU-M11-02 (Reaproveitamento de Crédito EMD):** Antes de emitir novo bilhete para o viajante, sistema consulta `air_ticket_credits` e abate crédito pendente na mesma cia aérea.

### Bloco B & C — Multifluxos, Inventário e Gaps Críticos de M11
- **Rotas & Componentes:** `workspace.turismo.corporativo.tsx` (visão Agência: `contas`, `pendencias`, `faturamento`, `conciliacao`, `creditos`, `whatsapp_ia`), `workspace.empresa.viagens.tsx` (visão Empresa: `aprovacoes`, `viagens`, `projetos`, `viajantes`, `membros`, `politica`, `financeiro`), `corporate-voll-concierge-view.tsx`, `corporate-travel.functions.ts`, `whatsapp-corporate-travel-tools.server.ts`.
- **Gaps Reais com Evidência:**
  1. **[P0 — Crítico Segurança/RBAC] Auto-Homologação Corporativa Sem Master Admin:** `src/routes/workspace.turismo.corporativo.tsx:118-131` (`handleRequestCapability`) envia `status: "approved"` direto, e `updateAgencyCorporateCapability` (`src/services/corporate-travel.functions.ts:47-81`) verifica apenas `await requireStaff()`, permitindo que qualquer staff auto-aprove qualquer `storeId` sem ser `platform_admin`.
  2. **[P0 — Crítico Segurança/IDOR] Ausência de `assertStoreAccess` em BFFs B2B:** `listAgencyCorporateAccounts` (L151-155), `updateCorporateAccount` (L174-188) e `saveCorporateMember` (L251-274) em `corporate-travel.functions.ts` usam apenas `await requireStaff()` sem validar pertencimento ao tenant (`assertStoreAccess`).
  3. **[P1] 11 de 12 Botões do Concierge VOLL Desconectados:** Em `src/components/tourism/corporate-voll-concierge-view.tsx:268-377`, clicar em `VOLL Pay`, `Voos`, `Hotéis`, `Ônibus`, `Bilhetes`, `Embarque`, `KM Refund`, `Reembolso`, `Agendar Corrida`, `Eventos` ou `Grupos` renderiza sempre `<CarRentalShowcaseRail />` devido à condição `(selectedQuickModule === "aluguel" || Boolean(selectedQuickModule))`.

---

## PARTE III — MÓDULO M12: PROMOTIONAL FLYER STUDIO

### Bloco A, B & C — Narração, Fluxo e Gaps
- **Componentes:** `TravelAiImporterBanner` (`travel-ai-importer-banner.tsx`), `TravelPromoArtboard` (`travel-promo-artboard.tsx`: `9:16`, `4:5`, `1:1`), `TravelPromoFlyerModal` (`travel-promo-flyer-modal.tsx`: LiquidGlass, `parseRawQuoteToTravelOffer`, `generateWhatsAppOfferCopy`, export PNG CORS-safe, export vídeo `MediaRecorder` e upload `uploadClassifiedMedia`).
- **Gaps Reais com Evidência:**
  1. **[P1] Teto de Parcelamento Divergente (24x vs 36x):** `handleRunStoryAiCommand` (`travel-promo-flyer-modal.tsx:692`) limita `targetCount <= 24`, contrariando `MAX_SUPPORTED_INSTALLMENTS` (36x) importado na linha 46.
  2. **[P2] Comando de Edição Determinístico (Não-IA):** `handleRunStoryAiCommand` (L630–719) usa apenas `cmd.includes(...)` em vez de parser semântico/IA.
  3. **[P2] Link Fallback Genérico & Vídeo no Main Thread:** L466–477 gera `/turismo?oferta=${slug}` quando `propPublicOfferUrl` falta; L818–843 usa `setTimeout(..., 33)` frame-a-frame no main thread.

---

## Bloco E — Especificação de Melhorias (Sintaxe EARS — M10, M11, M12)

- **[EARS-M10-01 | P0]** `When` `OtaSelfServiceCheckoutModal` generates a Pix payment, `the system shall` fetch and validate the agency's explicit `stores.settings.pix_key` on the server and block Pix generation if absent, removing the hardcoded `"financeiro@waesy.com.br"` key.
- **[EARS-M10-02 | P0]** `If` `infotravelCheckRateFn` fails or `storeId` is missing during OTA checkout, `the system shall` prevent instant tariff confirmation and route the traveler to an assisted quote request rather than displaying `"Tarifa garantida pela agência"`.
- **[EARS-M11-01 | P0]** `When` `updateAgencyCorporateCapability` is called with `status: "approved"`, `the system shall` require `platform_admin` role, and all agency/company B2B functions in `corporate-travel.functions.ts` shall enforce `assertStoreAccess`.
- **[EARS-M11-02 | P1]** `When` a user clicks any of the 12 quick modules in `CorporateVollConciergeView`, `the system shall` render the corresponding dedicated module view or mark unavailable modules explicitly instead of rendering `CarRentalShowcaseRail` for all 12.
- **[EARS-M12-01 | P1]** `When` `handleRunStoryAiCommand` parses installment counts in `TravelPromoFlyerModal`, `the system shall` enforce `MAX_SUPPORTED_INSTALLMENTS` (36) instead of `24`.

```mermaid
flowchart LR
    VIT[M10: _store.turismo] --> OTA[OtaSelfServiceCheckoutModal]
    OTA -->|P0: Pix hardcoded + catch tarifa| FAIL1[Risco Financeiro]
    VIT --> EXM[SmartTravelBookingModal] --> KYC[TravelerVerificationFlow]
    B2B[M11: corporativo.tsx] -->|P0: auto-approve + sem assertStoreAccess| FAIL2[Risco RBAC/IDOR]
    VOLL[CorporateVollConciergeView] -->|11/12 botões| CAR[CarRentalShowcaseRail]
    FLY[M12: TravelPromoFlyerModal] -->|Export PNG/Video + Copy| VIT
```
