# SPEC-WAESY-WHATSAPP-CHAT-MASTER-EXCELLENCE

## 1. Preflight & Baseline Registrado (2026-12-01)
- **Branch:** `release/prod-20261113-fullpage-chat-copilot`
- **Base SHA:** `b91b54d8c71f1b3b1e5bace041558fa000686033`
- **Worktree:** 451 linhas modificadas/untracked pré-existentes (preservação obrigatória, mutação cirúrgica via `edit_file`).
- **Design Lint Baseline (`--ratchet`):** 80 violações em 19/2537 arquivos (0 P0, 77 P1, 1 P2, 2 P3; 0 nos arquivos WhatsApp/Chat).
- **Vitest Baseline (19 arquivos omnichannel/chat/whatsapp/email):** 16/19 arquivos aprovados, 151/154 testes aprovados; 1 falha funcional (`whatsapp-realtime-sync-e2e.test.ts:521` — asserção obsoleta pré-hardening) e 2 timeouts de 120s sob contenção de CPU com `tsc` paralelo (a revalidar isoladamente).
- **Supabase Multi-Node:** 698/698 migrations aplicadas em PRIMARY (`wlxapubsesiwtxzbuygt`), OFFLOAD (`vnmqummmgvgyazglnoav`) e ARCHIVE (`jfuebqmltksyznovhlwa`).
- **Infraestrutura Live Sondada (2026-12-01):**
  - Instância ativa DB: `7b0d4612-5207-4796-bae5-799961eacb12` (`waesy_a125c626_canal_1`), `webhook_url` apontando para `https://usewaesy.pages.dev/api/webhooks/whatsapp/evolution/canal_1`, ainda em estado zumbi `401` (`disconnectionAt: 2026-11-29T18:32:28.694Z`) no DB até próxima reconciliação/pareamento.
  - 4 instâncias órfãs mortas na Evolution API (`waesy_32233049_principal`, `waesy_c6ccd3b2_setor_2`, `waesy_c6ccd3b2_geral`, `waesy_c6ccd3b2_principal`) sem vínculo em `whatsapp_channel_instances`.
  - Gateway Evolution ainda atrás de Quick Tunnel efêmero (`https://feb-genre-kathy-indicator.trycloudflare.com`); runbook de Named Tunnel pronto em `scripts/ops/oracle-whatsapp-gateway-setup.sh`.
  - 81 eventos presos em `whatsapp_provider_webhook_events` (`processing_status = 'received'`), 1 item falho em `whatsapp_outbox` (`489f25a0-c889-42d5-8f79-88cbfc1cfb1e`), 0 linhas em `whatsapp_channel_audit_events`, 0 linhas em `whatsapp_webhook_inbox`, 0 linhas em `whatsapp_groups_directory` vs 4 threads `@g.us`, 0 linhas em `whatsapp_outbox_attempts`.

## 2. Requisitos Normativos (EARS-01 a EARS-20)
- **EARS-01:** Padronizar `WHATSAPP_WEBHOOK_ORIGIN=https://waesy.com.br` no Cloudflare Pages e reconciliar webhook URL da instância ativa; documentar/validar cutover do Named Tunnel (`evolution-gw.waesy.com.br` / `api-evolution.waesy.com.br`).
- **EARS-02:** Expurgar as 4 instâncias órfãs mortas da Evolution API liberando recursos da VPS Oracle.
- **EARS-03:** Garantir drenagem segura de `whatsapp_outbox`, `whatsapp_scheduled_messages` e `whatsapp_provider_webhook_events` (os 81 eventos presos em `received` e reconciliação da instância zumbi no DB).
- **EARS-04:** Corrigir `audit()` em `src/services/whatsapp-channel-instances.functions.ts` para inspecionar erros de gravação no Supabase e garantir persistência auditável em `whatsapp_channel_audit_events`.
- **EARS-05:** Garantir reconciliação e merge seguro de identidades `@lid` -> E.164 em `whatsapp-contact-identity.functions.ts` e `whatsapp-thread-merge.server.ts`.
- **EARS-06:** Garantir sincronização automática de grupos em `whatsapp_groups_directory` durante webhook/delta-sync e no painel `workspace.atendimento.grupos.tsx`.
- **EARS-07:** Alinhar `src/services/__tests__/whatsapp-realtime-sync-e2e.test.ts:521` à invariante endurecida (eventos `group.update` não auto-curam instância `disconnected`/`revoked` para `connected`).
- **EARS-08:** Garantir cobertura automatizada de mídia, handoff humano/IA SDR (`fromMe`), submódulos de atendimento e ausência de loop.
- **EARS-09:** Aplicar code-splitting (`React.lazy` + `Suspense`) nos modais e painéis pesados do Chat/Atendimento para reduzir o chunk principal `index-*.js`, e decompor utilitários coesos sem quebrar APIs públicas.
- **EARS-10:** Zerar todas as 80 violações do `design-lint --ratchet` (77 P1, 1 P2, 2 P3), garantir `tsc --noEmit` Exit Code 0, 100% Vitest omnichannel verde, `client-leak` + `secret-scan` OK, deploy completo Multi-Supabase + Cloudflare Pages e registro em `docs/design/DECISIONS.md`.

## 3. Critérios de Aceite & Anti-Falso-Positivo (B.31)
- Toda alteração provada por comando executado no SHA final, diferenciando prova unitária, build, lint, typecheck, migração e verificação live.
