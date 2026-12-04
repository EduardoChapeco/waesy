# SPEC-20261201-CORPORATE-EMAIL-PROVIDER-E2E

## 1. Escopo e Objetivo
Completar o módulo de E-mail Corporativo (`/workspace/atendimento/email`) em nível de provedor completo (Ondas A, B, C e D):
- **Onda A (Infraestrutura & MIME):** Verificação DNS real (`MX`, `SPF`, `DKIM`, `DMARC`), validação Svix HMAC no webhook inbound, threading RFC 5322 (`Message-ID`, `In-Reply-To`, `References`) e bucket privado `corporate-email-attachments`.
- **Onda B (Operação de Caixa):** Suporte a `CC`, `CCO (BCC)`, `Encaminhar`, `Anexar arquivos`, `Agendar envio (scheduled_at)` via `corporate_email_outbox`, `Rascunhos`, e `Aliases Anônimos / Mascarados`.
- **Onda C (Memória IA & WebMCP):** Remoção de citações repetidas (`stripQuotedEmailReplies`), `ai_digest` JSON compacto (~60 tokens), busca FTS e tools WebMCP `email_get_thread_digest` e `email_search_semantic`.
- **Onda D (Templates & Campanhas):** Tabela `corporate_email_templates` e `corporate_email_campaigns` com compilador HTML table-safe e integração na UI com preview em `EmailHtmlFrame`.

## 2. Requisitos EARS
- **REQ-A1 (Verificação DNS):** WHEN the user requests DNS verification for `primaryDomain`, THE system SHALL query DNS-over-HTTPS for `MX`, `TXT` (SPF), `_dmarc` (DMARC) and `_domainkey` (DKIM), returning pass/warn/fail status and exact records to configure.
- **REQ-A2 (Threading RFC 5322):** WHEN an inbound email arrives with `inReplyTo` or `references`, THE system SHALL match existing `corporate_email_messages.external_message_id` before falling back to `#EML-` subject hash.
- **REQ-B1 (Envio Completo & Agendamento):** WHEN sending an email with `scheduledAt` in the future, THE system SHALL enqueue it in `corporate_email_outbox` and dispatch it via `/api/cron/email-automations`, supporting `ccEmails`, `bccEmails`, `attachments`, `anonymousAlias`, and `isDraft`.
- **REQ-C1 (AI Digest & WebMCP):** WHEN an email is ingested or queried via `email_get_thread_digest`, THE system SHALL store and return `body_delta_text` (quoted replies stripped) and compact `ai_digest` JSON to minimize LLM token consumption.
- **REQ-D1 (Templates & Campanhas):** WHEN creating or dispatching a template/campaign, THE system SHALL compile rich HTML into sanitized table-safe email HTML, support variable substitution (`{{nome}}`, `{{pnr}}`), and include `List-Unsubscribe` headers on campaigns.

## 3. Critérios de Aceite
- Testes unitários aprovados cobrindo DNS parser, quote stripping, AI digest, RFC threading, outbox/agendamento, BCC/aliases, templates table-safe e tools WebMCP.
- Zero violações de `design-lint` nos componentes de `src/components/email/`.
