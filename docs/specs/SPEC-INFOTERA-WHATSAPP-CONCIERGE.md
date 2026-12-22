# SPEC-INFOTERA-WHATSAPP-CONCIERGE

Status: Implementação local concluída (adapter desativado por padrão até autorização/configuração).

## 1. Requisitos (EARS)

1. **Quando** o administrador ativar o adapter Infotera B2C com `baseUrl` HTTPS, `allowedHosts` e `agencyId`, **o sistema deve** consultar disponibilidade via adapter isolado no servidor e normalizar hotéis, quartos, voos e serviços em DTOs Waesy.
2. **Enquanto** `enabled !== true` ou o host não estiver na allowlist, **o sistema deve** falhar fechado (`INFOTERA_ADAPTER_DISABLED` / `INFOTERA_HOST_NOT_ALLOWED`) sem emitir chamadas externas.
3. **Quando** o cliente solicitar reserva no WhatsApp ("quero reservar", "fechar pacote", "emitir"), **o sistema deve** coletar os dados dos passageiros e encaminhar exclusivamente para o CRM/proposta do Waesy (`externalBookingAllowed: false`, `createInfotravelQuoteAllowed: false`).
4. **Quando** o catálogo global importar hotéis ou serviços, **o sistema deve** armazenar somente URLs externas HTTPS deduplicadas (`binaryDownloads: 0`) e deduplicar registros por `giataCode` > `external_ref` > `nome + cidade` > `alias + cidade` > `geo (<=150m) + similaridade (>=0.65)`.
5. **Quando** a mensagem no WhatsApp estiver incompleta ou ambígua, **o sistema deve** fazer uma única pergunta objetiva para preencher o próximo slot faltante, ou confirmar os slots antes da busca, e transferir para humano após 2 turnos sem progresso ou pedido explícito de atendente.

## 2. Arquitetura (Reuso do Ecossistema Existente)

```mermaid
flowchart LR
  WA["WhatsApp (texto / áudio)"] --> CONC["whatsapp-travel-concierge.ts"]
  CONC -->|"slots incompletos"| Q["Pergunta objetiva / confirmação"]
  CONC -->|"intenção de reserva"| WY["Waesy CRM / Proposta (Waesy-only)"]
  CONC -->|"atendente / 2 falhas"| HO["toolHandoffToHuman (human_queue)"]
  CONC -->|"slots completos + autorizado"| BFF["travel-auto-quote-whatsapp.server.ts"]
  BFF --> ADP["infotera-b2c-adapter.server.ts (JSONL tRPC)"]
  ADP --> DEDUP["global-catalog-dedup.ts"]
  DEDUP --> DB[("global_hotels / global_travel_services (URL-only)")]
  BFF --> CAR["Carrossel estilo Passabot -> /proposta/:token"]
```

## 3. Reaproveitamento de Código Existente

| Módulo existente | Papel reaproveitado |
|---|---|
| `src/lib/travel/travel-intent-parser.ts` | Extração determinística de destino, origem, datas e pax |
| `src/services/travel-auto-quote-whatsapp.server.ts` | Disparo de carrossel e outbox idempotente no WhatsApp |
| `src/services/whatsapp-ai-agent-tools.server.ts` | `toolHandoffToHuman` e `toolSearchLiveGdsTravelQuote` |
| `src/services/infotravel.ts` | Fluxo oficial InfoTravel v1 com credenciais por loja |
| `supabase/migrations/20261008090000_global_hotels_deduplication.sql` | Tabelas base `global_hotels` e `hotel_aliases` |

## 4. Artefatos Criados Localmente

- `supabase/migrations/20270927000000_global_travel_catalog_url_media.sql` (não aplicada remotamente)
- `src/lib/travel/global-catalog-dedup.ts`
- `src/services/infotera-b2c-adapter.server.ts`
- `src/services/global-catalog-miner.server.ts` (diff mínimo, idempotência, dry-run, 8 procedures de serviços avulsos)
- `src/services/global-catalog-miner.functions.ts` (BFF Master-only `requirePlatformAdmin`)
- `src/lib/travel/whatsapp-travel-concierge.ts`
- `src/services/__tests__/infotera-and-whatsapp-concierge-23.test.ts` (23 cenários com fixtures sintéticas)
- `src/services/__tests__/global-catalog-miner.test.ts` (5 cenários: diff, dry-run, idempotência 3 passadas, 8 procedures, RBAC Master)

## 4.1 TravelMenu (Infotera / Infotravel) — Fatos Verificados

- **Infotera** é a fabricante; **Infotravel** é o core de reservas; **TravelMenu** é o módulo B2C/vitrine/motor de busca multi-tenant por domínio.
- **API REST oficial:** `https://{domain}/infotravel/api/v1` com `POST /api/v1/authenticate` -> `Authorization: Bearer {accessToken}` (já integrada em `src/services/infotravel.ts`).
- **Módulo B2C oficial:** `Search Engine V1` (widgets redirecionam busca para página B2C), `topVenda` (vitrines/banners via API), `SSO` (`postMessage`), `dataLayer` (GTM/GA4/RD Station).
- **Credenciais / homologação:** `suporte@infotera.com.br` (ambientes separados de homologação e produção).

## 5. Troca Futura de Conta (Orinter -> Conta Própria)

Basta atualizar a configuração por tenant/plataforma:
- `baseUrl`: URL HTTPS do novo motor
- `agencyId`: ID da agência própria
- `allowedHosts`: domínio autorizado do novo motor
- `providerCode`: identificador lógico (ex.: `infotera_proprio`)

O restante do pipeline (dedup, catálogo URL-only, concierge, carrossel, reserva Waesy-only) permanece inalterado.

## 6. Gate Antes de Ativar em Produção

1. Confirmar autorização comercial/contratual com Orinter/Infotera (ou obter API oficial) antes de ativar `enabled: true` ou executar mineração real.
2. Confirmar política de hotlink/exibição das URLs de `media.omnibees.com` e `media.infotravel.com.br`.
3. Recapturar no HAR os corpos ausentes de `getEngineConfig`, `getHotelDetail` e `getTransfersInfinity`/serviços.
4. Aplicar a migration `20270927000000_global_travel_catalog_url_media.sql` somente após autorização explícita.
5. Ligar `whatsapp-travel-concierge.ts` ao handler de webhook em `whatsapp-ai-orchestrator.server.ts` com feature flag por loja (`ai_only_mode`).
