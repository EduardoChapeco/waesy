# Arquitetura & Runbook — Waesy Travel Commerce AI

- **Data:** 2026-12-21
- **Branch:** `feat/tourism-viagens-dossier-refactor-dec683`
- **Base HEAD:** `202abcb761bd9644bb4364ea3db2148bd5445f96`
- **Política Absoluta:** Somente leitura no fornecedor autorizado + persistência/proposta exclusivamente no Waesy. **`DENY` absoluto:** reserva, pagamento, emissão, envio de PII do cliente, `createCheckrate`, `sendRdConversion`.

---

## 1. Mapa Sanitizado do Contrato do Provedor (TravelMenu / Infotravel)

- Nenhum host de terceiro, `agencyId` ou chave de portal é fixado no código-fonte.
- Credenciais/endpoints são lidos por tenant em `stores.settings.travelmenu_b2c` (via `saveTravelMenuB2cConfigFn`) ou por variáveis de ambiente (`TRAVELMENU_ENABLED`, `TRAVELMENU_BASE_URL`, `TRAVELMENU_AGENCY_ID`, `TRAVELMENU_ALLOWED_HOSTS`, `TRAVELMENU_PROVIDER_CODE`).
- Padrão **fail-closed**: `enabled: false` até configuração explícita e validação SSRF (`assertSafeInfoteraBaseUrl`).

| Capacidade | Procedure / Canal | Tipo | Uso Permitido |
|---|---|---|---|
| Autocomplete origem/destino | `main.getAirportSuggestions` | Leitura (cache 24h) | `ALLOW` |
| Disponibilidade pacotes/hotéis (streaming) | `main.getPackagesAvailabilityInfinite` | Leitura tRPC JSONL | `ALLOW` |
| Catálogo standalone (8 tipos de serviço) | `normalizeInfoteraStandaloneServicesBatch` | Leitura / dedup | `ALLOW` |
| API Oficial REST v1 (quando contratada) | `https://{domain}/infotravel/api/v1` (`src/services/infotravel.ts`) | Leitura oficial | `ALLOW` |
| Checkrate / bloqueio de tarifa | `createCheckrate` | Escrita externa | `DENY` |
| Conversão / reserva / emissão / PII | `sendRdConversion` / booking endpoints | Escrita externa | `DENY` |

### Troca Segura (Conexão Autorizada -> Conexão Própria)
1. Acessar o painel InfoTravel no Workspace (`InfotravelIntegrationPanel` -> **Endpoint TravelMenu B2C**).
2. Substituir `URL HTTPS do portal`, `Código da agência` e `Hosts permitidos` pelos dados oficiais próprios.
3. Salvar e executar **Testar Cotação Live** (valida retorno real sem criar reserva).
4. Para rollback imediato, desativar o switch **Ativar consulta server-side** (kill switch instantâneo por loja).

---

## 2. ADR — Streaming Progressivo & Durabilidade

```mermaid
sequenceDiagram
  participant Client as Cliente (UI / WhatsApp)
  participant BFF as BFF / travel-quote-stream
  participant Adapter as infotera-b2c-adapter
  participant Supplier as Endpoint TravelMenu
  participant DB as Postgres (Waesy)

  Client->>BFF: t0 solicitacao (requestRevision)
  BFF->>DB: cria/reaproveita canonical_quote_session
  BFF->>Adapter: t1 streamInfoteraAvailabilityOffers()
  Adapter->>Supplier: GET/POST HTTPS (redirect: manual, timeout, cap bytes)
  loop chunks JSONL (TextDecoder stream:true)
    Supplier-->>Adapter: chunk parcial (UTF-8 seguro)
    Adapter-->>BFF: offer_batch (t2..t5)
    BFF-->>Client: SSE id/event/data (sem priceNet/commission)
  end
  BFF->>DB: t6 finalizeCanonicalQuoteSession (completed/partial/empty/failed)
  BFF->>DB: t7 createMessageOfferBinding (ordinal -> offerSnapshotId)
  Client-->>BFF: t8 reconexao com Last-Event-ID -> replay sem duplicar
```

- **Framing SSE:** `src/services/travel-quote-stream.server.ts` emite frames W3C (`id`, `event`, `data`) com `Cache-Control: no-cache, no-transform` e `X-Accel-Buffering: no`.
- **Reconexão:** `replayQuoteSseEventsAfter(journal, lastEventId)` filtra estritamente `id > cursor`.
- **Sanitização:** `createQuoteSseResponse` remove `priceNet` e `commission` antes de emitir ao cliente.
- **Binding Imutável:** `src/lib/travel/offer-reference-binding.ts` mapeia referências ordinais (`"2ª opção"`, `"a segunda"`) ou `opaqueRefId` para o `offerSnapshotId` efetivamente enviado, sinalizando `isStale`, `isExpired` e `ambiguous`.
- **Auto-cotação WhatsApp:** `src/services/travel-auto-quote-whatsapp.server.ts` seleciona o menor preço positivo (`pricedOffers` ordenado), persiste proposta em `status: "draft"` (nunca `"sent"` antes do envio real) e usa `idempotency_key` por `storeId:leadId:revisionKey`.
- **Fila / Lease / Fencing (Pendente de Infra Remota):** execução distribuída em worker dedicado depende de tabela de leases + migration aplicada no Supabase remoto (CLI ausente neste ambiente).

---

## 3. Registro de Riscos de Segurança

| Risco | Mitigação Implementada | Status |
|---|---|---|
| SSRF / redirect malicioso | `assertSafeInfoteraBaseUrl`, allowlist de hosts, `redirect: "manual"`, bloqueio HTTP/loopback/IP privado | `MITIGADO (LOCAL)` |
| Vazamento de margem (`priceNet` / comissão) | `createQuoteSseResponse` remove campos internos antes do SSE | `MITIGADO (LOCAL)` |
| Reserva indevida em operadora | `externalBookingAllowed: false`, `createInfotravelQuoteAllowed: false`, zero chamada a `createCheckrate`/`sendRdConversion` | `TRAVADO` |
| Download/SSRF de imagem externa | Estratégia URL-only HTTPS (`binaryDownloads: 0`); `mirrorExternalImageToStorage` endurecido (cap 8 MB, rejeita SVG, SHA-256) | `MITIGADO (LOCAL)` |
| Referência trocada (`"2ª opção"`) | `createMessageOfferBinding` + `resolveCustomerOfferReference` com `intentRevision` e `expiresAt` | `MITIGADO (LOCAL)` |
| Inconsistência de proposta enviada vs rascunho | Auto-cotação sempre salva `status: "draft"` | `MITIGADO (LOCAL)` |
| Duplicidade de envio WhatsApp | `idempotency_key = auto_quote:{storeId}:{leadId}:{revisionKey}` com `ignoreDuplicates: true` | `MITIGADO (LOCAL)` |
| RBAC / Isolamento de tenant | `requireStaff()` + `store_id` nas funções TravelMenu; `requirePlatformAdmin()` no minerador global | `MITIGADO (LOCAL)` |
| RLS remoto da nova migration | `20270927000000_global_travel_catalog_url_media.sql` ainda não aplicada remotamente | `PENDENTE (INFRA)` |
| Termos comerciais / licença B2C | Exige uso exclusivamente em conta/endpoint autorizado pelo fornecedor | `GOVERNANÇA EXTERNA` |

---

## 4. Runbook Operacional

### A. Onboarding de Agência
1. Confirmar autorização do fornecedor (ou contrato API oficial REST v1).
2. No Workspace (`/workspace/turismo/...` -> painel InfoTravel), preencher `URL HTTPS do portal`, `Código da agência` e `Hosts permitidos`.
3. Ativar o switch e clicar em **Salvar Endpoint**.
4. Rodar **Testar Cotação Live** com datas futuras válidas.

### B. Queda ou Timeout do Provedor
1. Sintoma: `quoteError` explícito no painel ou `stream_error` no SSE (nunca preço sintético/mock).
2. Ação: verificar `Cache TTL`, conferir se o host segue na allowlist e testar disponibilidade externa fora do Waesy.
3. Contenção: desativar o switch **Ativar consulta server-side** para interromper novas chamadas sem afetar propostas existentes.

### C. Mineração URL-only (Admin Master)
1. Abrir `/admin-master/hoteis` -> **Importador TravelMenu (URL-only)**.
2. Executar sempre com `dryRun: true` primeiro e revisar `itemsCreated`, `itemsMerged`, `itemsSkipped` e `errors`.
3. Confirmar commit apenas após validar zero `binaryDownloads` e URLs HTTPS legítimas.

### D. Pré-requisitos de Release / Deploy
1. Resolver `git status` misto (304 arquivos de agentes paralelos não devem entrar em commit/merge cego).
2. Aplicar `supabase/migrations/20270927000000_global_travel_catalog_url_media.sql` em ambiente com `supabase` CLI autenticado.
3. Reduzir margem do Worker Cloudflare (`dist/_worker.js/index.js` está em `24.75 MB` / limite `25 MB` — `0.25 MB` de folga).
4. Rodar `npm.cmd run check:canonical`, `npm.cmd run build` e `node scripts/preflight-release.mjs` em worktree limpa antes do `wrangler pages deploy`.
