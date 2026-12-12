# SPEC-20261201-WHATSAPP-CONNECTION-CHAT-E2E-REMEDIATION

## 1. Contexto e Evidência Forense (2026-12-01)
Auditoria ponta a ponta do módulo de Atendimento & WhatsApp identificou falhas críticas que impediam a geração de QR Code e provocavam validação automática falsa de conexões revogadas:

1. **Zombie Socket 401/403 (Evolution API v2.3.7):** A instância `waesy_a125c626_canal_1` retornava `state: "open"` em `/instance/connectionState` e `/instance/connect`, enquanto `/instance/fetchInstances` reportava `disconnectionReasonCode: 401` (`Unauthorized / Connection Failure`) em `2026-11-29T18:32:28Z`. `classifyWhatsAppSessionHealth` e `_connectWhatsAppQrCodeInstance` falhavam em detectar o zumbi porque `connectionStatus` continuava `"open"`, `updatedAt` superava `disconnectionAt + 5000ms` e `last_connected_at` entrava em ciclo auto-reforçado.
2. **Perda imediata do QR no modal:** `WhatsAppQrConnectModal` possuía `instances` na dependência do `useEffect` de inicialização; ao gerar QR em modo `create`, o refresh de `instances` resetava `qrBase64 = null` e `isCreatingNew = true`.
3. **Contrato Zod quebrado na tela de canais:** `workspace.atendimento.whatsapp.tsx` invocava `syncWhatsAppInstanceStatus` com `{ instanceId }` em vez de `{ id }`, falhando silenciosamente em `Promise.allSettled`.
4. **Desconexão incompleta:** `disconnectWhatsAppInstance` preservava `diagnostic_state: "connected"` em `public_config` e não limpava sessões travadas na VPS quando `/instance/logout` falhava.
5. **Env Edge/Cloudflare:** `resolveEvolutionGatewayConfig` usava `process.env` diretamente em vez de `getEnvVar`.
6. **Telemetria zerada:** `whatsapp-outbox.worker.ts` inseria chaves camelCase em `whatsapp_outbox_attempts` (colunas Postgres são snake_case), resultando em 0 registros.
7. **Sync jobs mortos por timeout:** `runEvolutionDeltaSyncForInstance` excedia o orçamento de subrequests/tempo no Cloudflare Worker em contas com 2.400+ chats (9/9 jobs encerrados pelo reaper de 3m).
8. **Retry e fallback quebrados:** `_sendChatMessage` caía em erro enganoso `"WhatsApp Cloud API não configurada"` sem criar outbox, quebrando `retryFailedChatMessage`.
9. **Webhooks presos em `received`:** Exceções ou latência em automações pós-persistência impediam a marcação `processing_status = 'processed'`.
10. **Falta de visibilidade no Chat:** `AtendimentoChatWorkspace` não alertava o operador quando o WhatsApp estava desconectado/revogado nem oferecia ação direta para reconectar QR.

## 2. Requisitos Normativos (Sintaxe EARS)

- **EARS-WA-FIX-01 (Anti-Zombie 401/403/440):** WHEN `/instance/fetchInstances` reportar `disconnectionReasonCode` em `{401, 403, 440}` com `disconnectionAt` válido, THE SYSTEM SHALL classificar a sessão como `session_revoked` (`dbStatus: "revoked"`) mesmo quando `/instance/connectionState` e `connectionStatus` reportarem `"open"`, EXCETO se existir prova independente pós-desconexão (`lastWebhookState === "open"` com `lastWebhookAt > disconnectionAt + 5s` e sem falha de envio posterior).
- **EARS-WA-FIX-02 (Geração Garantida de QR Code):** WHEN o usuário acionar `connectWhatsAppQrCodeInstance` com `forceNewQr: true`, ou em instância cujo estado local seja `disconnected | revoked | degraded | error`, ou cuja saúde remota seja `session_revoked | temporary_send_failure | disconnected`, THE SYSTEM SHALL executar logout + delete da sessão travada na Evolution API, criar/rotacionar sessão limpa e retornar o QR Code ao vivo, NEVER validando automaticamente uma sessão zumbi.
- **EARS-WA-FIX-03 (Desconexão Limpa):** WHEN `disconnectWhatsAppInstance` for acionado, THE SYSTEM SHALL limpar `diagnostic_state`, `diagnostic_reason` e `last_connected_at` no `public_config` e executar `DELETE /instance/delete` na Evolution API caso `/instance/logout` falhe ou `deepDisconnect` seja `true`.
- **EARS-WA-FIX-04 (Integridade de Env e Contrato BFF):** THE SYSTEM SHALL resolver `EVOLUTION_API_URL` e `EVOLUTION_API_KEY` via `getEnvVar` e aceitar tanto `id` quanto `instanceId` em `SyncWhatsAppStatusSchema`, corrigindo todos os chamadores em `workspace.atendimento.whatsapp.tsx`.
- **EARS-WA-FIX-05 (Modal QR Resiliente):** WHILE `WhatsAppQrConnectModal` estiver aberto e o usuário estiver gerando ou exibindo um QR Code, THE SYSTEM SHALL NOT resetar `qrBase64` ou `selectedInstanceId` quando a prop `instances` for recarregada pelo componente pai, e SHALL oferecer botão explícito para forçar novo QR/trocar aparelho.
- **EARS-WA-FIX-06 (Outbox Attempts & Retry E2E):** WHEN `whatsapp-outbox.worker.ts` gravar tentativas em `whatsapp_outbox_attempts`, THE SYSTEM SHALL mapear estritamente para colunas snake_case. WHEN `retryFailedChatMessage` for acionado, THE SYSTEM SHALL resolver a instância conectada atual e criar ou atualizar o item em `whatsapp_outbox` antes de executar o worker.
- **EARS-WA-FIX-07 (Sync dentro do Orçamento Edge):** WHEN `runEvolutionDeltaSyncForInstance` executar em `manual_full` ou `delta`, THE SYSTEM SHALL respeitar orçamento de tempo (`15s`) e limite controlado de subrequests (`maxChats <= 18`, `maxFindMsgCalls <= 10`, `avatarUploads <= 3`), finalizando `whatsapp_history_sync_jobs` deterministicamente.
- **EARS-WA-FIX-08 (Webhook Idempotente sem Travamento em `received`):** WHEN `persistInboundMessage` persistir a mensagem em `chat_messages`, THE SYSTEM SHALL marcar `whatsapp_provider_webhook_events.processing_status = 'processed'` imediatamente antes de disparar fluxos de automação/IA secundários, isolando erros desses fluxos em `try/catch`.
- **EARS-WA-FIX-09 (Cron Anti-Zombie):** WHEN `api.cron.whatsapp-sync.ts` sondar instâncias Evolution, THE SYSTEM SHALL validar `fetchInstances` via `classifyWhatsAppSessionHealth` antes de promover qualquer instância para `connected`.
- **EARS-WA-FIX-10 (Observabilidade e Ação Direta no Chat):** WHEN não houver instância WhatsApp conectada no workspace de chat, THE SYSTEM SHALL exibir banner discreto com motivo real do diagnóstico e ação direta para conectar/parear QR Code sem sair do fluxo.

## 3. Arquivos no Escopo Atômico
- `src/services/whatsapp-channel-instances.functions.ts`
- `src/services/whatsapp-outbox.worker.ts`
- `src/services/whatsapp-outbound-adapters.server.ts`
- `src/services/whatsapp-evolution-sync.server.ts`
- `src/services/whatsapp-provider-webhook.server.ts`
- `src/services/chat.functions.ts`
- `src/routes/api.cron.whatsapp-sync.ts`
- `src/routes/workspace.atendimento.whatsapp.tsx`
- `src/components/chat/whatsapp-qr-connect-modal.tsx`
- `src/components/atendimento/AtendimentoChatWorkspace.tsx`
- `src/components/atendimento/chat-embedded-panels.tsx`
- Testes de regressão em `src/services/__tests__/whatsapp-zombie-qr-and-chat-e2e.test.ts` e `src/components/chat/whatsapp-qr-connect-modal.test.tsx`

## 4. Critérios de Aceite
- Testes unitários reproduzindo exatamente o payload 401/403 zombie da VPS passam.
- `tsc --noEmit` com 0 erros.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem regressões P0/P1.
