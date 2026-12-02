# M5 — Contratos Digitais, Cláusulas, Aditivos & Assinatura Eletrônica

**Escopo:** Emissão, edição em Studio estilo Word/A4, cláusulas padrão de turismo, aditivos contratuais, multifluxos de criação e assinatura pública (`/workspace/turismo/contratos/`, `/workspace/contratos/*`, `/_store/contrato/$token`, `/assinar/$token`).
**Status Consolidado:** `COMPLETO COM DESCONEXÕES P0/P1` (o Studio de edição é avançado, mas há bug P0 de categoria no vínculo com Viagens, falta fluxo "a partir de Viagem" e coexistem duas experiências distintas de assinatura pública).

---

## Bloco A — Narração Conceitual e Fundamento de Negócio (Como Deveria Ser)

1. **Para que serve & Dor que resolve:**
   Formaliza juridicamente a prestação de serviços turísticos (intermediação, fretamento, pacotes, regras de cancelamento, no-show, responsabilidade civil e LGPD) com assinatura eletrônica rastreável e certificado SHA-256. Elimina contratos em Word enviados por e-mail que voltam sem assinatura ou com cláusulas desatualizadas.
2. **Impacto na Empresa:**
   - **Blindagem Jurídica & Chargeback:** Comprova aceite expresso de multas de cancelamento, regras de bagagem e manifestos nominais de passageiros.
   - **Agilidade Comercial:** Pré-preenchimento automático a partir da Proposta, CRM ou Viagem evita redigitação de CPFs, valores e datas.
   - **Governança:** Aditivos registram alterações pós-assinatura (troca de passageiro, upgrade de hotel, alteração de data) sem perder o histórico original.
3. **Casos de Uso Reais:**
   - **CU-M5-01 (Contrato Instantâneo Pós-Aceite de Proposta):** Cliente aprova proposta no Studio -> agente clica em `Emitir Contrato` -> documento nasce com qualificação, passageiros, serviços, cronograma de parcelas e cláusulas padrão da agência, pronto para assinatura via link.
   - **CU-M5-02 (Aditivo de Troca de Passageiro/Upgrade):** Contrato já assinado precisa incluir mais uma diária ou substituir um viajante. Agente abre `Aditivos Contratuais`, gera aditivo vinculado ao contrato original e coleta nova rubrica.
   - **CU-M5-03 (Assinatura Multimodal + OTP + Balcão):** Cliente assina remotamente via `/assinar/$token` com validação OTP por e-mail/WhatsApp ou Gov.br, ou presencialmente na agência via `CountertopSigningModal`.
4. **Regras de Negócio & Lógicas:**
   - **Imutabilidade Pós-Assinatura:** Contratos assinados (`status === "signed"`) não podem ter o texto base alterado silenciosamente; alterações exigem `ContractAddendumsSheet` (`createContractAddendum`).
   - **Consistência de Categoria:** Contratos de turismo devem ser indexados e consultados de forma unificada (`tourism` / `tourism_package`) entre `contracts`, `travel_contracts` e `tourism_trips`.

---

## Bloco B — Multifluxos e Passo a Passo Granular (Botão por Botão)

1. **Fluxo A — A partir da Proposta (Direto vs. Customizado):**
   - Origem: `/workspace/turismo/propostas/$id`.
   - `handleGenerateContract` (`createContractFromProposal`) gera contrato direto via RPC `create_staff_travel_contract_from_proposal` e redireciona para `/workspace/turismo/contratos`.
   - `handleGenerateCustomizedContract` (`issueCustomizedContractFromProposal`) cria rascunho e abre `/workspace/contratos/$id/editor` (`ContractWorkspaceStudio`).
2. **Fluxo B — A partir da Central de Contratos (`/workspace/turismo/contratos/`):**
   - Clica em `Novo Contrato` -> `NewTravelContractSheet` (`src/components/tourism/contract/new-travel-contract-sheet.tsx`) -> escolhe `De Proposta`, `Do CRM` (com quick-create de cliente) ou `Em Branco`, escolhe `templateId` (`ADVANCED_CONTRACT_TEMPLATES`) e `policyKey` (`cancellationPolicies`) -> navega para `/workspace/contratos/novo?source=...`.
   - No `ContractWorkspaceStudio` (`src/components/contracts/contract-workspace-studio.tsx`), percorre 4 etapas: `documento` (`WaesyDocumentEditor` em `layoutMode="word_header"`, `ContractVariablePicker`, importação PDF/DOCX/OCR), `assinantes`, `posicionamento` (`SignaturePositionerCanvas`), `envio`.
   - Botão `Cláusulas Padrão` abre `AgencyClausesEditorModal` (persiste em `stores.settings.tourism_contract_clauses`).
   - Em contrato `signed`, botão `Aditivos Contratuais` abre `ContractAddendumsSheet`.
3. **Fluxo C — A partir da Viagem (`tourism_trips`):**
   - `convertProposalToTrip` e `createManualTrip` (quando `generateContract = true`) geram contrato automático.
   - **Ruptura:** Na aba `Contrato Digital` de `/workspace/turismo/viagens/$id`, se não houver contrato, `Emitir Novo Contrato` navega para `/workspace/turismo/contratos` **sem `tripId`**.
4. **Fluxo D — Assinatura Pública (`/_store/contrato/$token` vs. `/assinar/$token`):**
   - `/_store/contrato/$token` (`signTravelContract`): exibe qualificação, serviços, manifesto, cláusulas, SHA-256, `SignaturePad` (canvas simples), checkbox e `Baixar PDF`.
   - `/assinar/$token` (`signContractEnvelope`): suporta `draw`, `type`, `upload`, `saved`, `govbr` e OTP de 6 dígitos.

---

## Bloco C — Inventário Real e Maturidade dos Editores

| Componente / Rota | Status Real | Evidências | Avaliação de Maturidade |
|---|---|---|---|
| `ContractWorkspaceStudio` | `COMPLETO E AVANÇADO` | `src/components/contracts/contract-workspace-studio.tsx`, `WaesyDocumentEditor` (`word_header`) | Avançado: 4 etapas, variáveis dinâmicas, OCR/DOCX import, posicionamento visual de assinaturas. |
| `AgencyClausesEditorModal` & `ContractAddendumsSheet` | `COMPLETO E AVANÇADO` | `src/components/tourism/contract/agency-clauses-editor-modal.tsx`, `contract-addendums-sheet.tsx` | Avançado: ordenação de cláusulas, regex import, trava `signed` para aditivos. |
| Vínculo Viagem <-> Contrato | `QUEBRADO (P0)` | `travel-lifecycle.functions.ts:423` vs `travel-contract-autofill.ts:305,399,473` | `getTripAggregate` filtra `.eq("category", "tourism")`, mas o Studio grava `"tourism_package"`. |
| Criação de Contrato a partir de Viagem | `DESCONECTADO (P1)` | `new-travel-contract-sheet.tsx`, `workspace.turismo.viagens.$id.tsx:1464-1466` | Sem aba "De Viagem" e sem repasse de `tripId`. |
| Assinatura Pública Turismo | `PARCIAL / DUALIDADE` | `src/routes/_store.contrato.$token.tsx` vs `src/routes/assinar.$token.tsx` | `/_store/contrato/$token` usa `SignaturePad` básico sem OTP/Gov.br/tipografia. |

---

## Bloco D — Matriz de Gaps e Desconexões End-to-End (M5)

1. **[P0] Divergência de Categoria (`"tourism"` vs. `"tourism_package"`):** `getTripAggregate` (`src/services/travel-lifecycle.functions.ts:423`) consulta `contracts` com `.eq("category", "tourism")`, enquanto `compileTravelProposalForStudio`, `compileCrmCustomerForStudio`, `compileBlankContractForStudio` (`src/lib/contracts/travel-contract-autofill.ts:305,399,473`) e `ContractCategoryEnum` (`src/services/contracts.functions.ts:59-61`) gravam `"tourism_package"`. Contratos emitidos pelo Studio somem da aba `Contrato Digital` da viagem.
2. **[P1] Ausência de Fluxo "Contrato a partir de Viagem":** `NewTravelContractSheet` não tem fonte `trip`; botão `Emitir Novo Contrato` em `workspace.turismo.viagens.$id.tsx:1464-1466` não passa `tripId` nem `proposalId`.
3. **[P1] Duas Rotas Públicas de Assinatura Sem Paridade:** `/_store/contrato/$token` não possui OTP, assinatura tipográfica/salva/Gov.br nem posicionamento visual presentes em `/assinar/$token`.

---

## Bloco E — Especificação de Melhorias (Sintaxe EARS)

- **[EARS-M5-01 | P0]** `When` `getTripAggregate` queries `contracts` for a trip, `the system shall` filter using `.in("category", ["tourism", "tourism_package"])` (and standardize all new tourism contracts on `"tourism_package"`) so contracts created via `ContractWorkspaceStudio` appear reliably inside `/workspace/turismo/viagens/$id`.
- **[EARS-M5-02 | P1]** `When` an agent clicks `Emitir Novo Contrato` inside `/workspace/turismo/viagens/$id` or opens `NewTravelContractSheet`, `the system shall` support `source="trip"` with `tripId` pre-filling travelers, confirmed services, locators, and payment schedule into `ContractWorkspaceStudio`.
- **[EARS-M5-03 | P1]** `When` a traveler opens `/_store/contrato/$token`, `the system shall` provide the same multimodal signature options (draw, type, saved, OTP/Gov.br) available in `/assinar/$token`.

```mermaid
flowchart LR
    PR[Proposta] -->|createContractFromProposal| ST[ContractWorkspaceStudio]
    CRM[CRM] -->|NewTravelContractSheet| ST
    TR[Viagem: viagens.$id] -.->|SEM tripId P1| ST
    ST -->|category: tourism_package| DB[(contracts)]
    DB -.->|Busca .eq tourism P0| TR
    DB --> PUB1[/_store/contrato/$token - Básico]
    DB --> PUB2[/assinar/$token - OTP + Gov.br]
```
