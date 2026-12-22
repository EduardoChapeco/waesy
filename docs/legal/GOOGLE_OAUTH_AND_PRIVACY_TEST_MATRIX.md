# Matriz de Documentação Legal, Rastreamento de Terceiros e Dados de Teste (Google OAuth / Ads / LGPD)

**Base técnica auditada:** `9961e1fd` + branch consolidada `feat/google-oauth-ads-gemini-lgpd-consolidation`  
**Escopo:** alinhamento factual com `https://support.google.com/cloud/answer/13806988`, LGPD (Lei nº 13.709/2018) e Consent Mode v2.  
**Aviso:** este documento **não** substitui parecer jurídico e **não** declara conformidade automática até validação dos itens marcados como **PENDENTE**.

## 1. Documentos Legais Atualizados (Versão `4.0`)

| Slug | Rota Pública | Arquivo Fallback | SQL Migration |
|---|---|---|---|
| `termos` | `/termos` | `src/routes/_store.termos.tsx` | `20271001000000_update_legal_documents_google_oauth_lgpd_v4.sql` |
| `privacidade` | `/privacidade` e `/privacy` | `src/routes/_store.privacidade.tsx`, `src/routes/_store.privacy.tsx` | idem |
| `cookies` | `/politicas/cookies` | `src/lib/legal/canonical-legal-docs.ts` | idem |
| `isencao` | `/politicas/isencao` | `src/lib/legal/canonical-legal-docs.ts` | idem |
| `uso-de-ia` | `/politicas/uso-de-ia` | `src/lib/legal/canonical-legal-docs.ts` | idem |
| `lojistas` | `/politicas/lojistas` | `src/lib/legal/canonical-legal-docs.ts` | idem |
| `entregadores` | `/politicas/entregadores` | `src/lib/legal/canonical-legal-docs.ts` | idem |

## 2. Inventário de Rastreamento de Terceiros e Consentimento

| Tecnologia | Onde Carrega | Dado Enviado | Padrão Antes do Aceite (`waesy_cookie_consent`) |
|---|---|---|---|
| Google Consent Mode v2 (`gtag`) | `src/components/analytics/StoreAnalyticsInjector.tsx` | `ad_user_data`, `ad_personalization`, `ad_storage`, `analytics_storage` | **`denied`** (somente `granted` após aceite explícito) |
| Google Analytics 4 / GTM / Google Ads Tag | `src/routes/__root.tsx` + `StoreAnalyticsInjector.tsx` | Pageviews e eventos de vitrine (IDs sanitizados via regex estrita) | Controlado pelo Consent Mode v2 |
| Google Data Manager API v1 | `src/services/ads.functions.ts`, `src/services/pixels.functions.ts` | `transactionId`, valor/moeda, e-mail/telefone SHA-256, `gclid`/`gbraid`/`wbraid` | **`DENIED`** salvo `consentGranted === true` |
| Meta Pixel / CAPI & TikTok Pixel | `src/routes/__root.tsx` + `StoreAnalyticsInjector.tsx` | Apenas quando configurados pela loja | Condicionado às políticas da loja |

## 3. Regras de Dados para Testes (Nível Google OAuth *Testing* & Ads *Test Access*)

1. **Proibido usar dados reais de clientes em testes:** utilizar apenas nomes fictícios, e-mails de teste autorizados (`Test users` no Google Cloud), telefones reservados/fictícios e CPFs de teste válidos sintéticos apenas em ambiente isolado.
2. **Proibido usar Free Tier Gemini com dados pessoais reais:** em produção com CRM/WhatsApp/contratos, usar **Paid Tier** com *Billing* e *Budget Alerts*.
3. **Sem segredos em código ou screenshots:** nunca anexar `access_token`, `refresh_token`, `code`, `code_challenge`, `client_secret`, chaves `AIza*` ou `service_role` em tickets, chats ou vídeos de verificação Google.
4. **Revogação verificável:** manter link `https://myaccount.google.com/permissions` acessível nas políticas e adicionar fluxo de desconexão/revogação na UI de Ads antes de solicitar *Basic/Standard Access*.

## 4. Pendências Externas Obrigatórias (Dono / Jurídico)

- [ ] **Confirmar caixa de e-mail DPO:** `dpo@usewaesy.com` consta nos documentos (`usewaesy.com` não respondeu HTTP na checagem de 22/12/2026) — validar recebimento ou substituir por e-mail ativo em `@waesy.com.br`.
- [ ] **Aplicar migration SQL `20271001000000`** no banco remoto **após** revisão jurídica do texto v4.0 (enquanto não aplicada, as linhas antigas em `legal_documents` têm precedência sobre o fallback TSX).
- [ ] **Definir prazos exatos de retenção e expurgo** (logs de auditoria, cookies, tokens Ads desconectados) e implementar botão de revogação `oauth2.googleapis.com/revoke`.
- [ ] **Confirmar links de privacidade/termos e domínio verificado** no Google Cloud (`waesy.com.br` e `turis.waesy.com.br`) antes de sair do modo *Testing*.
