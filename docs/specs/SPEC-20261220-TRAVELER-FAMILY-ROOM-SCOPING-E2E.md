# SPEC-20261220-TRAVELER-FAMILY-ROOM-SCOPING-E2E — Viajantes por Família/Quarto, Papéis, Crianças/Pets & Escopo de Serviços

## 1. Diagnóstico
1. `VoucherWebShowcase.tsx` intitulava todos os passageiros como `"Viajantes Titulares"`, exibindo apenas nome e documento sem papel (`Titular`, `Acompanhante`, `Criança`, `Bebê`, `Pet`), sem agrupamento por quarto/família, sem vínculo de criança/pet ao responsável, sem e-ticket/nascimento/contato e sem alternância entre modo Card e Lista.
2. `TravelerOverviewTab.tsx` e `getTravelerTripPortalDossier` exibiam todos os passeios e traslados indistintamente para todos os viajantes, mesmo quando adquiridos apenas por um quarto/casal específico.
3. `trip_passengers` e `parseOperatorVoucherAI` não modelavam explicitamente `room_number`, `family_group`, `traveler_role`, `guardian_name` nem `assigned_room_numbers` / `assigned_passenger_names` em passeios, traslados e ingressos.

## 2. Requisitos EARS
- **REQ-FAM-01 (Papel & Vínculo Familiar):** CADA viajante DEVE possuir `traveler_role` (`titular` | `acompanhante` | `crianca` | `bebe` | `pet`), `room_number`, `family_group` e `guardian_name` (para crianças/bebês/pets), garantindo no máximo 1 `titular` principal por quarto/família (ou pagador).
- **REQ-FAM-02 (Escopo de Serviços por Quarto/Família):** PASSEIOS, TRASLADOS e INGRESSOS DEVEM suportar `assigned_room_numbers[]` e `assigned_passenger_names[]`, e o Portal do Viajante (`getTravelerTripPortalDossier` + `TravelerOverviewTab`) DEVE filtrar itens exclusivos de outro quarto/família quando o viajante autenticado pertencer a um grupo específico.
- **REQ-FAM-03 (UI Card vs Lista & Completude):** `VoucherWebShowcase.tsx` e `TravelerOverviewTab.tsx` DEVEM exibir título `"Viajantes & Grupos Familiares"`, alternador acessível `Card` / `Lista` (`h-11 min-h-11`, `:focus-visible:ring-2`), agrupamento por quarto/família e dados completos do viajante (papel, documento, nascimento/idade, e-ticket, assento, contato e responsável).
- **REQ-FAM-04 (Configuração no Workspace & OCR):** `parseOperatorVoucherAI`, `applyParsedVoucherToTrip`, `operator-voucher-import-sheet.tsx` e `trip-post-sale-editors.tsx` DEVEM extrair, editar e persistir vínculos de quarto/família, criança/pet e passeios/traslados por pessoa/quarto.
