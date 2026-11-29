# SPEC-20261128-ATTENDANCE-UNLIMITED-CONCURRENCY-AUDIT

## 1. Contexto e Achados da Auditoria Completa
Na tela `/workspace/atendimento/atendentes` (drawer `Vínculos de Atendimento`) e em todo o pipeline de atendimento, equipe, escalas, BI e roteamento automático:
1. O banco de dados (`workspace_members.max_concurrent_chats` e `workspace_members.max_concurrent_tickets`) impunha `NOT NULL` e `CHECK (BETWEEN 1 AND 200)`, impedindo configurar atendentes sem limite ("Ilimitado") ou acima de 200.
2. A UI (`workspace.atendimento.atendentes.tsx`, `workspace.configuracoes.equipe.tsx`, `workspace.atendimento.horarios.tsx`) truncava silenciosamente valores como `1000` para `200`, não oferecia opção `Ilimitado`, e tratava `null`/falsy como `10` (`|| 10` / `?? 10`).
3. O motor de roteamento (`src/lib/atendimento/auto-routing-schedule.ts` e `src/services/attendance-routing-engine.server.ts`) convertia `null` para `10` e bloqueava novas atribuições mesmo para atendentes configurados como ilimitados.
4. O BFF `_inviteTeamMember` (`src/services/admin-team.functions.ts`) omitia `max_concurrent_tickets`, e os esquemas Zod (`admin-team.functions.ts`, `chat.functions.ts`) bloqueavam `null` e limitavam em `200`.
5. No drawer `Vínculos de Atendimento`, quando a loja ainda não possuía instância WhatsApp conectada, os 4 switches por canal ficavam editáveis porém eram silenciosamente descartados ao salvar.

## 2. Requisitos Normativos (Sintaxe EARS)
1. **THE SYSTEM SHALL** definir um SSOT puro em `src/lib/atendimento/concurrency-limits.ts` onde `null` representa explicitamente capacidade **Ilimitada**, inteiros `1..10000` representam capacidade finita e apenas `undefined` cai no padrão `10`.
2. **WHEN** o gestor configurar um atendente em `/workspace/atendimento/atendentes` (drawer `Vínculos de Atendimento`), `/workspace/configuracoes/equipe` (Convite e Edição) ou `/workspace/atendimento/horarios`, **THE SYSTEM SHALL** oferecer seleção explícita entre **`Ilimitado`** e **`Limite fixo`** (com atalhos rápidos e entrada numérica `1..10000`, sem clamp silencioso para `200`) tanto para conversas simultâneas quanto para tickets simultâneos.
3. **WHEN** o valor salvo for `Ilimitado` (`null`), **THE SYSTEM SHALL** persistir `NULL` nas colunas `max_concurrent_chats`/`max_concurrent_tickets` de `public.workspace_members` (via migration idempotente `20270707000000_attendance_unlimited_concurrency_limits.sql`) e espelhar o estado canônico em `stores.settings.whatsapp_governance.agentPermissions`, com fallback resiliente caso o banco ainda possua constraint legada `NOT NULL / <= 200` antes da aplicação da migration.
4. **WHEN** o motor de roteamento (`resolveAutoRouteForIncomingMessage`, `resolveAutoRouteForSupportTicket`, `evaluateIdleOverflowTransfer`, `loadStoreRoutingSnapshot`) avaliar um atendente com limite `null` (Ilimitado), **THE SYSTEM SHALL** considerá-lo sempre elegível independentemente da carga atual (`load >= 0`), preservando o desempate por menor carga (`least_load`) ou rodízio (`round_robin`).
5. **WHEN** o atendente estiver com limite `Ilimitado` (`null`), **THE SYSTEM SHALL** exibir rótulos claros (`Ilimitado`) nos cards de `/workspace/atendimento/atendentes`, na tabela/cards de `AtendimentoOverviewView`, nos badges de `/workspace/configuracoes/equipe` e na escala de `/workspace/atendimento/horarios` (nunca `null` nem `10`).
6. **WHEN** a loja não possuir nenhum canal WhatsApp cadastrado, **THE SYSTEM SHALL** desabilitar explicitamente os 4 switches de permissão por canal no drawer `Vínculos de Atendimento` com aviso objetivo, evitando falha silenciosa ao salvar.
7. **THE SYSTEM SHALL** cumprir todos os gates `DL-01..DL-32` (`h-11 min-h-11`, `:focus-visible:ring-2`, grade 4px, zero hex, zero classes arbitrárias, zero containeritis `DL-31`).

## 3. Escopo de Arquivos Autorizados
- `src/lib/atendimento/concurrency-limits.ts` (novo SSOT)
- `src/components/atendimento/ConcurrencyLimitField.tsx` (novo componente reutilizável)
- `supabase/migrations/20270707000000_attendance_unlimited_concurrency_limits.sql` (nova migration idempotente)
- `src/lib/atendimento/auto-routing-schedule.ts`
- `src/services/attendance-routing-engine.server.ts`
- `src/services/admin-team.functions.ts`
- `src/services/chat.functions.ts`
- `src/services/whatsapp-operations-metrics.functions.ts`
- `src/routes/workspace.atendimento.atendentes.tsx`
- `src/routes/workspace.configuracoes.equipe.tsx`
- `src/routes/workspace.atendimento.horarios.tsx`
- `src/components/atendimento/AtendimentoOverviewView.tsx`
- `src/services/__tests__/attendance-unlimited-concurrency.test.ts` (novo)
- `docs/design/DECISIONS.md`

## 4. Evidências Obrigatórias
- Testes Vitest validando: SSOT `concurrency-limits`, roteamento com agente `Ilimitado` sob carga `1000+` (chats e tickets separados), persistência `null` e `1000` em `_inviteTeamMember` / `_updateTeamMemberProfile` / `_listTeamMembers`, fallback resiliente contra constraint SQL legada `23502`/`23514`, métricas BI (`getAttendanceBusinessIntelligence`) e renderização UI sem `null`/`10` falso.
- Aprovação com Exit Code 0 em `design-lint --ratchet`, `vitest`, `tsc --noEmit` e `npm.cmd run build`.
