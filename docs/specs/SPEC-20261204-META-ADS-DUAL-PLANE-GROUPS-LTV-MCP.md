# SPEC-20261204: Integracao Meta Ads Dual-Plane (API Oficial Tempo Real + Conector Remoto OAuth 2.1), Funil de Grupos, Venda Assistida e LTV/Churn

- **Data:** 2026-12-04 (remediacao final 2026-12-08)
- **Status:** Concluida e Validada End-to-End
- **DEC alvo:** `DEC-616` (hardening final em `DEC-621`)
- **Escopo de Workspace:** `c:\Users\Excelência Tour SMO\Documents\waesy`

---

## 1. Objetivo

Unificar na plataforma Waesy a operacao bidirecional completa de Meta Ads em dois planos complementares sem conflito de estado:
1. **Plano de Dados (Tempo Real / 24x7):** Marketing API v22+ (com suporte a System User Token permanente e serie diaria `time_increment=1`), Lead Ads Webhooks, Conversions API (CAPI) multi-pixel com `external_id` e eventos de grupo (`CompleteRegistration` / `GroupJoin` / `Purchase`), e webhooks de entrada/saida de grupos WhatsApp (Evolution API + WhatsApp Cloud API).
2. **Plano de Controle (Sob Demanda e Agendado):** Conector remoto oficial Meta (`https://mcp.facebook.com/ads`) com autenticacao **OAuth 2.1 + PKCE** e renovacao automatica de token, operando em conjunto com as ferramentas internas do Waesy (grupos, vendas assistidas, retencao, churn, LTV e sincronizacao de publicos personalizados) e execucao agendada por anomalias.

---

## 2. Requisitos Normativos (Sintaxe EARS)

### 2.1 Captura de Atribuicao e Entrada em Grupos
- **REQ-01:** WHEN um visitante acessar a rota publica `/g/$slug`, THE SYSTEM SHALL coletar os sinais de atribuicao do navegador (`fbp`, `fbc`, `fbclid`, `ctwa_clid`, `utm_*`, `campaign_id`, `adset_id`, `ad_id`, `device_id`) e registrar uma sessao em `group_click_sessions` com isolamento estrito por `store_id`.
- **REQ-02:** WHEN o visitante informar seu telefone WhatsApp na pre-captura de `/g/$slug` antes do redirecionamento, THE SYSTEM SHALL normalizar o telefone em E.164, vincular ou criar o lead via `ingestOmnichannelLead` e associar a sessao de clique ao `lead_id` para correlacao deterministica.
- **REQ-03:** WHEN o webhook da Evolution API (`group-participants.update` ou `group.participants.update` com `action` em `add`/`join`) ou o webhook oficial da WhatsApp Cloud API (`group_participants_update` com `participant_joined`) notificar entrada em grupo, THE SYSTEM SHALL persistir o evento de forma idempotente em `whatsapp_group_membership_events`, atualizar `whatsapp_group_members` (`status = 'active'`, `joined_at`, `rejoin_count`, `lead_id`, `customer_id`, `attributed_campaign_id`, `attributed_ad_id`), resolver a atribuicao (deterministica por telefone/leadgen ou probabilistica em janela de 15 minutos em `group_click_sessions`) e disparar Meta CAPI server-side (`CompleteRegistration` + registro em `lead_conversion_telemetry`).
- **REQ-04:** IF o mesmo evento de entrada ou saida for reenviado pelo provedor (replay de webhook), THEN THE SYSTEM SHALL ignorar a duplicata pela chave unica `(store_id, event_key)` sem duplicar contagem nem redisparar CAPI.

### 2.2 Saida de Grupos (Churn) e Retencao
- **REQ-05:** WHEN o webhook da Evolution API (`action` em `remove`/`leave`) ou da WhatsApp Cloud API (`participant_left`/`participant_removed`) notificar saida de participante, THE SYSTEM SHALL marcar `whatsapp_group_members.status` como `'left'` ou `'removed'`, gravar `left_at`, calcular `tenure_seconds`, verificar se houve compra antes da saida (`purchased_before_leave` e `revenue_cents_at_event`) e registrar evento append-only em `whatsapp_group_membership_events`.
- **REQ-06:** THE SYSTEM SHALL nunca enviar eventos negativos de saida como `Purchase` para a Meta CAPI; a saida alimenta o calculo de Churn (D1/D7/D30), Custo por Membro Retido (D7/D30) e a sincronizacao de Publicos Personalizados de exclusao/retencao.

### 2.3 Venda Assistida por Vendedor ou Agente e LTV Real
- **REQ-07:** WHEN um lead proveniente de anuncio, formulario ou grupo fechar venda por atendimento (CRM Kanban `won`, liquidacao de pedido/proposta ou recompra), THE SYSTEM SHALL propagar `external_id` (SHA-256 de `customer_id`), `group_id`, `seller_id` e `days_in_group` no disparo Meta CAPI `Purchase`, preservando o First-Touch imutavel para calculo de LTV de 30, 90, 365 dias e total.
- **REQ-08:** WHEN `calculateStoreLtvAndAdSpend` ou o motor de Unit Economics calcular investimento de midia, THE SYSTEM SHALL considerar a coluna `spend_cents` de `store_ad_campaigns` e os registros diarios de `store_ad_daily_metrics`, eliminando fallback silencioso para `total_budget_cents` quando houver gasto sincronizado real.
- **REQ-09:** WHEN o sincronizador Meta Ads executar (`syncStoreMetaAdsHierarchy` ou `/api/cron/meta-ads-sync`), THE SYSTEM SHALL priorizar o **System User Token** configurado no cofre cifrado da loja (com fallback para OAuth token) e persistir metricas diarias (`time_increment=1`) em `store_ad_daily_metrics`, reconciliando entradas e saidas de grupo do mesmo dia.

### 2.4 Conector Remoto Meta (OAuth 2.1 + PKCE) e Operacao Proativa
- **REQ-10:** WHERE um servidor remoto em `ai_mcp_servers` utilizar `auth_type = 'oauth2_pkce'`, THE SYSTEM SHALL suportar descoberta de metadados OAuth 2.1 (`/.well-known/oauth-authorization-server`) com validacao anti-SSRF, fluxo PKCE `S256` assinado via HMAC-SHA256 em `/api/auth/mcp/callback`, armazenamento cifrado AES-256-GCM de `access_token` e `refresh_token`, e renovacao automatica transparente antes da expiracao.
- **REQ-11:** THE SYSTEM SHALL oferecer preset de conexao 1-clique para `https://mcp.facebook.com/ads` (`streamable_http`, escopos `ads_read`, `ads_management`, `ads_mcp_management`) e expor ferramentas internas de leitura de funil de grupos, deteccao de anomalias e sincronizacao de publicos personalizados no registro interno de ferramentas.
- **REQ-12:** WHEN o cron de sincronizacao detectar anomalia (alta de CPG >30%, churn D1 >20%, fadiga de frequencia >3.5 ou ROAS abaixo de 1.0 com gasto ativo), THE SYSTEM SHALL registrar o alerta operacional estruturado e permitir agendamento de rotina periodica sem depender de perguntas manuais.

### 2.5 Interface Bidirecional, Minimalista, Silenciosa e Sem Termos de IA
- **REQ-13:** THE SYSTEM SHALL integrar o painel bidirecional nas rotas `/workspace/marketing/anuncios`, `/workspace/marketing/telemetria` e `/workspace/atendimento/grupos`, com navegacao direta entre campanhas, telemetria e grupos.
- **REQ-14:** THE SYSTEM SHALL obedecer rigorosamente a `DESIGN.md` e `DESIGN-LINT.md` (DL-01 a DL-32): zero termos ou jargoes de IA visiveis ao usuario, titulos com no maximo 6 palavras, botoes com no maximo 3 palavras, uma unica acao primaria por superficie, alvos de toque >= 44px (`h-11 min-h-11`), `:focus-visible:ring-2`, `motion-reduce:transition-none`, matriz completa de 4 estados (carregamento, vazio, erro e dados), zero containeritis (`DL-31`), zero cores literais (`DL-01`/`DL-18`) e registro em `SSR_CLIENT_ONLY_COMPONENTS` para preservar o orcamento SSR `<= 24.5 MB`.

---

## 3. Arquivos Autorizados no Escopo

### Novos Arquivos
- `docs/specs/SPEC-20261204-META-ADS-DUAL-PLANE-GROUPS-LTV-MCP.md`
- `supabase/migrations/20270720000000_meta_ads_dual_plane_group_funnel_ltv_mcp.sql`
- `src/lib/meta-ads-unit-economics.ts`
- `src/services/whatsapp-group-lifecycle.server.ts`
- `src/services/meta-dual-plane.functions.ts`
- `src/routes/api.auth.mcp.callback.ts`
- `src/components/marketing/meta-dual-plane-panel.tsx`
- `src/services/__tests__/meta-ads-dual-plane-e2e.test.ts`

### Arquivos Existentes (Edicao Cirurgica via `edit_file`)
- `src/lib/pixel-routing.ts`
- `src/lib/ai/mcp-client.ts`
- `src/services/omnichannel-attribution.server.ts`
- `src/services/whatsapp-provider-webhook.server.ts`
- `src/routes/api.webhooks.whatsapp.ts`
- `src/services/whatsapp-groups.functions.ts`
- `src/routes/g.$slug.tsx`
- `src/services/meta-ads-sync.server.ts`
- `src/routes/api.cron.meta-ads-sync.ts`
- `src/services/crm.functions.ts`
- `src/services/pixels.functions.ts`
- `src/services/multi-domain-payment-settlement.service.ts`
- `src/services/mcp-connectors.functions.ts`
- `src/registries/mcp-tool-registry.ts`
- `src/routes/workspace.marketing.anuncios.tsx`
- `src/routes/workspace.marketing.telemetria.tsx`
- `src/routes/workspace.atendimento.grupos.tsx`
- `vite.config.ts`
- `src/lib/server-client-noop-shim.ts`
- `docs/design/DECISIONS.md`

---

## 4. Criterios de Aceite e Evidencias Obrigatorias
1. Suite Vitest `src/services/__tests__/meta-ads-dual-plane-e2e.test.ts` cobrindo:
   - Entrada/saida de grupos (Evolution API + Cloud API), idempotencia contra replay, atribuicao deterministica e probabilistica, calculo de tenure e disparo CAPI `CompleteRegistration`.
   - Unit economics (CPG, retidos D7/D30, churn D1/D7/D30, LTV 30/90/365d, CAC, LTV/CAC, payback, ROAS, vendas por vendedor e deteccao de anomalias).
   - OAuth 2.1 PKCE (geracao S256, anti-SSRF, renovacao de token, preset `https://mcp.facebook.com/ads`).
   - Correcao de `spend_cents` em `store_ad_campaigns` e sincronizacao de publicos de retencao/exclusao.
2. `npm run typecheck` com Exit Code `0`.
3. `node scripts/design-lint.mjs --ratchet` com `0` novas violacoes (`0 P0`, `0 P1`).
4. `npm run build` com Exit Code `0` e `dist/_worker.js/index.js <= 24.5 MB`.
5. Registro em `docs/design/DECISIONS.md` (`DEC-616` e `DEC-621`).
6. Persistencia estruturada de anomalias no cron global e por loja (`/api/cron/meta-ads-sync`), isolamento por `store_id` no conector remoto OAuth 2.1, cofre canonico `meta_pixel` sem ciphertext na coluna legada e workflow agendado `.github/workflows/meta-ads-dual-plane-cron.yml`.
