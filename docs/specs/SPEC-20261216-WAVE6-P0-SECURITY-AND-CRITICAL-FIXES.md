# SPEC-20261216-WAVE6-P0-SECURITY-AND-CRITICAL-FIXES

## 1. Escopo e Objetivo
Corrigir integralmente os achados críticos `F-P0-01` a `F-P0-09` identificados na auditoria forense das 5 verticais (`AUDITORIA_FORENSE_COMPLETA_VERTICAIS_E_SISTEMAS.md`), eliminando vazamentos de PII/IDOR, quebras funcionais em Check-in de Eventos, PDV, Mobilidade, Carona e Pedidos.

## 2. Requisitos em Sintaxe EARS
- **REQ-W6-01 (PII & IDOR em BFFs):**
  - `getLeadConsentBundle` (`legal-telemetry.functions.ts`): QUANDO chamado sem sessão ou token de consentimento válido, DEVE exigir autenticação (`getServerIdentity`) + `assertStoreAccess` sobre o `store_id` do lead OU token público criptografado/assinado, nunca expondo PII anônima por UUID bruto.
  - `recordStaffActionLog` (`admin-360-governance.functions.ts`): DEVE validar `assertStoreAccess(identity, undefined, safeStoreId)` antes de inserir em `employee_tenant_audit_logs`.
  - `listAiArtifactVersions` (`ai-artifact-compiler.functions.ts`): DEVE verificar propriedade do `ai_artifacts` pai (`user_id === identity.id` ou `assertStoreAccess` em `store_id`/`workspace_id`) antes de retornar versões.
- **REQ-W6-02 (Check-in de Eventos & Embarque em Excursões):**
  - `workspace.eventos.$id.checkin.tsx` e `events.functions.ts`: O loader DEVE desempacotar corretamente o objeto do evento (suportando rascunho/publicado para staff autorizado), alinhar colunas reais (`nome`, `tipo`, `cargo`, `nivel_acesso`) de `eventos_credenciais`, e `validateCredentialCheckin` DEVE validar pertencimento do evento/credencial a `identity.store_id`.
  - `group-tour-boarding.functions.ts`: `listPassengerCheckins` e `togglePassengerCheckin` DEVEM validar que `tour_id` pertence a `data.store_id` e filtrar mutações por `.eq("store_id", data.store_id)`.
- **REQ-W6-03 (PDV, Mobilidade, Carona & Pedidos):**
  - `pdv.functions.ts`: `processPosMultiPayment` DEVE remover coluna inexistente `orders.payment_status`, validar `sum(payments) >= order.total_cents`, checar erros de update e escopar `product_variants` via `products!inner(store_id)` sem filtrar `product_variants.store_id`.
  - `mobility.functions.ts` & `waesy-go.functions.ts`: `createMobilityRequest` DEVE gravar `authoritativePriceCents` no espelho `orders`; `acceptMobilityRequest` DEVE usar trava atômica `.eq("status", "draft").is("driver_id", null)` e atualizar `mobility_requests`; `recordArrivalAndStartTimer` DEVE persistir `arrived_at` e `cancelByCustomerNoShow` DEVE exigir >= 3 minutos decorridos antes de lançar dívida no `customer_debt_ledger`; `checkCourierWaitingPenalty` DEVE validar posse da corrida/loja.
  - `carona.functions.ts`: `bookIntercityBusTicket` DEVE recalcular tarifa no servidor a partir do schedule/rota; `saveCaronaStopPoint` DEVE exigir `getServerIdentity()` e validar posse da corrida.
  - `order.functions.ts`: Falha em `transition_order_status_atomic` NÃO PODE cair em update direto sem `store_id` e sem validação da máquina de estados.
