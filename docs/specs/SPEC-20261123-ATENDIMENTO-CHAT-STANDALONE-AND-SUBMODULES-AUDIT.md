# SPEC-20261123-ATENDIMENTO-CHAT-STANDALONE-AND-SUBMODULES-AUDIT

## 1. Objetivo
Consolidar o **Chat** (`/workspace/atendimento/chat`) como sistema independente em nova aba (`100vw × 100vh` Full-Page), auditar ponta a ponta todos os 8 submódulos de Atendimento (`Visão Geral`, `Canais WhatsApp`, `Grupos`, `Filas`, `Atendentes`, `Horários`, `Notificações`, `Automações`), erradicar o estado `"unknown"` de `Fila e Worker` com métricas reais de `whatsapp_outbox`, e aplicar minimalismo rigoroso (`AGENTS.md` B.4, B.8, `anti-ai-design`, `content-density`).

## 2. Requisitos em Sintaxe EARS
1. **Quando** o usuário clicar em `Chat` na sidebar (`workspace-navigation.ts`) ou em `Abrir Chat` / `Chat` em `AtendimentoSubmoduleHeader.tsx`, o sistema **deve** abrir `/workspace/atendimento/chat` em nova aba (`target="_blank" rel="noopener noreferrer"`) com ícone de link externo, sem nenhuma ocorrência de `"Chat Ao Vivo"`.
2. **Enquanto** a rota `/workspace/atendimento/chat` estiver ativa sem `?view=embedded`, o sistema **deve** renderizar o `AtendimentoChatWorkspace` em modo Full-Page (`100vw × 100vh`, sem sidebar do Workspace), com botão limpo de retorno para `/workspace/atendimento` acessível em mobile e desktop.
3. **Quando** `getAttendanceBusinessIntelligence` ou `getWhatsAppOperationsMetrics` for chamado, o sistema **deve** resolver o status operacional real do worker/outbox estritamente em `Saudável` (`healthy`), `Degradado` (`degraded`) ou `Inativo` (`inactive`) — jamais `"unknown"` — usando contagens reais de `whatsapp_outbox` e `whatsapp_channel_instances` isoladas por `store_id`.
4. **Onde** o módulo de Atendimento for exibido em desktop (`>= 768px`), `AtendimentoSubmoduleHeader.tsx` **não deve** renderizar barra horizontal duplicada da sidebar (mantendo navegação compacta apenas em `md:hidden` cobrindo todos os 8 submódulos).
5. **Em todas** as telas de Atendimento, títulos **devem** ter no máximo 6 palavras, zero títulos compostos com `&`, zero subtítulos explicativos redundantes, zero `Containeritis` (`DL-31`), zero `shadow-xs` decorativo, `<SegmentedControl size="sm">` nas barras de abas/filtros e `<Button>` (`rounded-lg`, `h-11` mobile, `:focus-visible:ring-2`).

## 3. Escopo de Arquivos
- `src/lib/workspace-navigation.ts`
- `src/components/atendimento/AtendimentoSubmoduleHeader.tsx`
- `src/components/atendimento/AtendimentoOverviewView.tsx`
- `src/components/atendimento/AtendimentoChatWorkspace.tsx`
- `src/components/chat/whatsapp-operations-metrics-panel.tsx`
- `src/services/whatsapp-operations-metrics.functions.ts`
- `src/services/whatsapp-automation-runtime.server.ts`
- `src/routes/workspace.atendimento.index.tsx`
- `src/routes/workspace.atendimento.chat.tsx`
- `src/routes/workspace.atendimento.grupos.tsx`
- `src/routes/workspace.atendimento.filas.tsx`
- `src/routes/workspace.atendimento.horarios.tsx`
- `src/routes/workspace.notificacoes.tsx`
- `src/routes/workspace.whatsapp.automacoes.tsx`
- `src/services/whatsapp-operations-metrics.test.ts`

## 4. Critérios de Aceite & Evidência
- `node scripts/design-lint.mjs --ratchet` → `0` violações (`Exit Code 0`).
- `npm.cmd run typecheck` (`tsc --noEmit`) → `0` erros (`Exit Code 0`).
- `node ./node_modules/vitest/vitest.mjs run` (suítes de atendimento/omnichannel/whatsapp + `whatsapp-operations-metrics.test.ts`) → `100%` PASS (`Exit Code 0`).
- `npm.cmd run build` → `Exit Code 0`.
