# SPEC-20261123-GDS-INFOTRAVEL-WOOBA-AND-SUPPLIER-CHANNEL-MARKUP

## Escopo
1. Unificação e correção real das regras de API InfoTravel v1 e Wooba Travellink (`supabase/functions/_shared/infotravel.ts`, `supabase/functions/infotravel-connector/index.ts`, `src/lib/security/operator-url-guard.ts`, `src/services/infotravel.ts`, `src/services/travel-gds-workbench.functions.ts`).
2. Redesign minimalista da interface de integrações GDS sem lista hardcoded nem campo de markup técnico (`src/components/settings/travel-gds-connectors-panel.tsx`, `src/components/admin/infotravel-integration-panel.tsx`, `src/routes/workspace.configuracoes.integracoes.tsx`).
3. Governança comercial de Markup por Canal (App Oficial, Agência/Consultor, Corporativo) e Regime Tarifário (`net` vs `gross`) em Fornecedores e padrão da agência com propagação ao vivo em todos os motores de cotação (`src/services/travel-suppliers.functions.ts`, `src/routes/workspace.turismo.fornecedores.tsx`, `src/services/travel-gds-workbench.functions.ts`).

## Requisitos (EARS)
- **REQ-01 (Normalização de Base URL):** Sempre que uma credencial InfoTravel ou Wooba for salva, testada ou consultada, o sistema DEVE remover barras finais e sufixos `/api` ou `/api/v1` repetidos, impedindo `/api/v1/api/v1/...`, e rejeitar URLs não-HTTPS ou IPs privados (SSRF Guard).
- **REQ-02 (Autenticação InfoTravel v1):** Quando o modo for Credenciais (`username`, `password`, `client`, `agency`), o sistema DEVE autenticar via `POST {origin}/api/v1/authenticate` com `redirect: "manual"` e enviar `Authorization: Bearer <accessToken>` nas consultas subsequentes, nunca enviando `Basic Auth`. Quando o modo for Token Fixo, DEVE enviar `Authorization: Bearer <token>`.
- **REQ-03 (Diagnóstico Real com `exceptionCode`):** Quando InfoTravel ou Wooba retornar erro HTTP ou de autenticação, o sistema DEVE preservar e exibir a mensagem real da API e o `exceptionCode` (string ou numérico, ex.: `2109`), além de persistir o último diagnóstico (`last_test_ok`, `last_test_at`, `last_test_latency_ms`, `last_test_message`, `last_test_exception_code`).
- **REQ-04 (Wooba Travellink):** Quando o motor for Wooba, o sistema DEVE validar e testar estritamente com `endpointUrl`, `agencyCode`, `userName` e `password`, com `redirect: "manual"` e diagnóstico detalhado.
- **REQ-05 (Visão Minimalista de Conectores):** A tela de integrações DEVE exibir exclusivamente os conectores cadastrados em tabela limpa (`Operadora`, `Motor`, `Status`, `Último Teste`, ações `Testar`, `Editar`, `Ativar/Pausar`, `Remover`) ou empty state com CTA `Nova Integração`, abrindo modal de 2 etapas sem cards vazios hardcoded e sem `Markup Padrão (%)` na camada técnica.
- **REQ-06 (Markup por Canal em Fornecedores & Propagação Ao Vivo):** Cada fornecedor e a política padrão da agência (`stores.settings.travel_channel_markups`) DEVEM suportar `app_markup_percent`, `agency_markup_percent`, `corporate_markup_percent` e `fare_pricing_mode` (`net` | `gross`), propagados ao vivo em `searchPassHubLiveQuoteFn`, `executeMultiProviderSearch` e `publicTourismAutoServiceSearchFn`.

## Critérios de Aceite & Gates
- `node scripts/design-lint.mjs --ratchet` com `0` violações (`0 P0`, `0 P1`, `0 P2`, `0 P3`).
- `node scripts/check-bff-table-contracts.mjs` com `0` tabelas sem declaração local.
- Vitest cobrindo normalização `/api/v1`, `/api/v1/authenticate` → Bearer + rejeição de Basic Auth + `exceptionCode`, cadastro dinâmico sem lista hardcoded e cálculo distinto de Markup App (`12%`) vs Agência (`14%`) + Net vs Gross.
- `tsc --noEmit` (4096MB) e `npm run build` com Exit Code 0.
