# SPEC-20261226 — Nativização Completa Sem Perdas (Ondas 1–5)

**Status:** Approved for additive execution  
**Princípio Inegociável:** Zero simplificação, zero remoção, zero ocultação de módulos ou funções existentes. Toda entrega é estritamente aditiva e compatível com os contratos atuais do Waesy.

## Requisitos EARS

1. **Flight Scorer Determinístico (`src/lib/tourism/flight-scorer.ts`)**
   - *WHEN* uma lista de opções de voo é fornecida ao `rankFlights(options, preferences)`, *THE SYSTEM SHALL* calcular um score transparente `0..100` decompondo risco de conexão (incluindo hubs críticos `MIA`, `PTY`, `GRU`, `CDG`, `JFK`, `MAD`, `LIS`, `EZE`), eficiência de duração, bagagem despachada, reembolso/flexibilidade, horário biológico e conformidade de política corporativa.
2. **Calculadora ESG / CO2 (`src/lib/tourism/esg-carbon-calculator.ts`)**
   - *WHEN* trechos aéreos com pares IATA e cabine são fornecidos, *THE SYSTEM SHALL* reutilizar `CURATED_AIRPORT_COORDINATES` de `flight-route-geometry.ts`, calcular a distância Great Circle (Haversine) em km e aplicar fatores DEFRA/ICAO por distância e multiplicador de cabine (`economy`, `premium_economy`, `business`, `first`).
3. **Motor Wholesale de Bloqueios Aéreos & Financiamento Interno (`src/lib/tourism/wholesale-group-pricing.ts`)**
   - *WHEN* custos de bloqueio aéreo/terrestre, markup, reserva de inadimplência (padrão 15%), adicional Viagem Flexível (padrão 15%) e parcelamento (padrão 7–8x sem SPC) são informados, *THE SYSTEM SHALL* calcular preço base, preço com reserva, preço flexível, entrada, parcela, ponto de equilíbrio de assentos e datas automáticas de régua `D-70` / `D-65` ligadas às cláusulas canônicas `T1–T9`.
4. **Manifesto de Pacote Jurídico `.ZIP` (`src/lib/contracts/judicial-package-manifest.ts`)**
   - *WHEN* um contrato assinado/selado é exportado, *THE SYSTEM SHALL* gerar `audit_manifest.json` e `VERIFICACAO.txt` com integridade encadeada SHA-256 e empacotá-los via `createZipArchive` (`src/lib/zip-packager.ts`).
5. **Pixel Invisível 1×1 de Abertura de E-mail (`email_tracking_logs` + `/api/t/e/$token`)**
   - *WHEN* o cliente abre um e-mail com token válido, *THE SYSTEM SHALL* incrementar `open_count` via RPC `SECURITY DEFINER`, detectar proxies MPP/Gmail via User-Agent, armazenar apenas hash do IP (LGPD) e responder GIF transparente 1×1 com `Cache-Control: no-store`.
6. **SimsCanvas Template DNA Engine (102 templates / 15 famílias JSON 0–100%)**
   - *THE SYSTEM SHALL* preservar integralmente os 18 componentes `.tsx` existentes em `src/components/social-templates/` e adicionar `TemplateDnaRenderer.tsx` + tabelas `studio_template_families` / `studio_template_variants` alimentadas por script idempotente SHA-256.
7. **Waesy Copilot Chrome Extension Sidepanel (Manifest v3 + SSO Bridge)**
   - *THE SYSTEM SHALL* preservar integralmente `tools/infotravel-extension`, `tools/whatsapp-extension` e `tools/infotravel-miner`, e adicionar `tools/waesy-copilot-extension/` (Sidepanel nativo, zero popup, zero `eval()`, zero Firebase) autenticada via token curto escopado (`extension_session_tokens`).
8. **AI Squad War Room, Memória Semântica Chronos (`pgvector`) & Multi-GDS Aggregator**
   - *THE SYSTEM SHALL* preservar integralmente `InfotravelAdapter` e adicionar `gds-multi-aggregator.server.ts` (`Promise.allSettled`, dedupe menor preço, `rankFlights`, `co2_emission_kg`), `customer_semantic_memories` (com denylist de margem/over) e triggers SQL de imutabilidade em contratos selados (`BEFORE UPDATE OR DELETE`).

## Restrições de Segurança & Design System
- Todas as novas tabelas com `ENABLE` e `FORCE ROW LEVEL SECURITY` e isolamento por `store_id`.
- Views com `security_invoker = true`.
- Novas UIs seguindo WCAG 2.2 AA (`h-11 min-h-11`, `:focus-visible:ring-2`, tokens semânticos sem hex/rgb hardcoded, sem classes arbitrárias entre colchetes).
- Nenhuma migration ou deploy aplicado em produção sem aprovação explícita.
