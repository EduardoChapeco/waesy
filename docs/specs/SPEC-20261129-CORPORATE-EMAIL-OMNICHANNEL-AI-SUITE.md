# SPEC-20261129-CORPORATE-EMAIL-OMNICHANNEL-AI-SUITE

## 1. Visão Geral
Refatoração completa ponta a ponta (DB, BFF, IA, Webhooks, Automações e UI) do módulo de **E-mail Corporativo** do Waesy (`/workspace/atendimento/chat` aba E-mail e rota dedicada `/workspace/atendimento/email`), transformando o painel legado de criação de caixas em uma suíte omnichannel moderna estilo Gmail com triagem por IA, rastreamento por Hash/ID, integração nativa com WhatsApp, Clientes (CRM) e Tickets de Suporte, automações de embarque/aniversário e configurações isoladas por aba.

## 2. Requisitos em Sintaxe EARS
1. **Quando** um usuário abrir o E-mail Corporativo no Workspace, **o sistema deve** apresentar três ambientes separados por abas (`Caixa de Entrada`, `Automações`, `Configurações`), impedindo mistura entre leitura operacional e setup de canais/SMTP/DNS.
2. **Quando** um e-mail for enviado ou recebido (via Resend API / Webhook Inbound `/api/webhooks/email-inbound` / registro interno), **o sistema deve** gerar e/ou extrair tokens determinísticos de rastreabilidade (`#EML-XXXX`, `#TK-XXXX`, `[TRD:XXXX]`, `[CID:XXXX]`, `[PNR:XXXX]`) para correlacionar automaticamente a conversa ao Cliente, Ticket de Suporte e Thread do WhatsApp.
3. **Quando** o atendente estiver conversando por e-mail (ex: com operadora ou cliente), **o sistema deve** permitir criar um Ticket de Suporte (`operator_support_tickets`) ou vincular um ticket existente, vincular um Cliente do CRM e vincular/notificar uma conversa do WhatsApp com um clique.
4. **Quando** o motor de IA (`executeUnifiedAiCall`) analisar um e-mail (individualmente ou em lote), **o sistema deve** classificar categoria (`urgent`, `support`, `commercial`, `financial`, `ads`, `spam`, `general`), urgência (`low`, `normal`, `high`, `critical`), resumo executivo, PNR/operadora detectados e rascunho de resposta sugerida, disparando notificação interna (`notifications`) para demandas urgentes.
5. **Quando** as automações de e-mail estiverem ativas (disparadas via `/api/cron/email-automations` ou execução manual), **o sistema deve** enviar e-mails automáticos para viagens/embarques próximos (`D-7`, `D-2`, `24h`), aniversariantes do dia (`customers.birth_date`), pós-retorno NPS e follow-ups com log auditável.
6. **Toda** superfície de UI deve cumprir `AGENTS.md` B.4/B.8 e `DESIGN-LINT.md` (DL-01 a DL-33): zero cores literais, zero colchetes arbitrários, alvos táteis `h-11` no mobile, `:focus-visible:ring-2`, zero containeritis e matriz completa de estados.

## 3. Escopo de Arquivos
- `supabase/migrations/20270708000000_corporate_email_omnichannel_ai_suite.sql` (novo)
- `src/lib/email/email-correlation.ts` (novo — SSOT de hashes, parser de tokens, metadados semânticos)
- `src/services/corporate-email.functions.ts` (novo — BFF completo: caixas, threads, mensagens, vínculo cliente/ticket/WhatsApp, triagem IA, automações)
- `src/routes/api.webhooks.email-inbound.ts` (novo — ingestão inbound + correlação automática por hash + triagem IA)
- `src/routes/api.cron.email-automations.ts` (novo — runner de automações de embarque, aniversário e follow-up)
- `src/components/email/CorporateEmailWorkspace.tsx` (novo — shell Gmail-like com 3 abas: Entrada, Automações, Configurações)
- `src/components/email/CorporateEmailInboxPane.tsx` (novo — lista, leitura, ações omnichannel, modal de ticket/vínculo, compositor)
- `src/components/email/CorporateEmailAutomationsPane.tsx` (novo — gestão de réguas de embarque, aniversário, NPS e histórico)
- `src/components/email/CorporateEmailSettingsPane.tsx` (novo — caixas corporativas, assinaturas, SMTP/cPanel/Inbound Webhook, regras de IA)
- `src/components/atendimento/chat-embedded-panels.tsx` (edição cirúrgica para renderizar `CorporateEmailWorkspace`)
- `src/routes/workspace.atendimento.email.tsx` (novo — rota dedicada `/workspace/atendimento/email`)
- `src/services/__tests__/corporate-email-omnichannel-ai.test.ts` (novo — testes automatizados de regressão e fluxo E2E)

## 4. Critérios de Aceite
- `npm run typecheck` (Exit Code 0)
- `npx vitest run src/services/__tests__/corporate-email-omnichannel-ai.test.ts` (100% pass)
- `node scripts/design-lint.mjs --ratchet` (0 novas violações P0/P1)
- `npm run build` (Exit Code 0)
