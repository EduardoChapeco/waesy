# SPEC-HOTEL-CANONICAL-PIPELINE-20261130

## 1. Objetivo
Unificar e blindar o ecossistema hoteleiro (hotéis, resorts, pousadas e hostels) no Waesy com:
- Banco canônico anti-duplicação (`global_hotels`, `hotel_aliases`, `hotel_rooms`, `hotel_sources`, `hotel_reviews`, `hotel_media`, `hotel_amenities`) sincronizado com `hotels_bank` por tenant.
- Ingestão multi-fonte (Firecrawl/Steel/fetch + JSON-LD/OpenGraph + BrasilAPI CNPJ + Google Places/Maps + Zarpo/Booking/TripAdvisor/Site Oficial/Instagram).
- Identificação automática de hotel e quarto na extração IA de cotações (`parseTravelMediaAI`).
- Exibição na proposta web apenas do(s) quarto(s) cotado(s), com link direto para a página completa da hospedagem (`/turismo/hoteis/$slug`).
- Editor/builder de hotéis e seções customizáveis (`custom_sections`) sem sobrescrever edições manuais (`is_locked_by_editor`).

## 2. Requisitos em Sintaxe EARS

### 2.1 Deduplicação Canônica e Validação Oficial
- **EARS-01**: QUANDO um hotel for inserido ou minerado a partir de qualquer fonte (URL, OCR, harvester, cadastro manual), O SISTEMA DEVE resolver a identidade canônica em `global_hotels` verificando na ordem: (a) `google_place_id` exato, (b) `cnpj` exato (14 dígitos), (c) `normalized_alias` em `hotel_aliases`, (d) similaridade `pg_trgm` (`>= 0.45`) em `normalized_name` dentro da mesma `city`/`state` ou raio geográfico de 200m.
- **EARS-02**: QUANDO um CNPJ válido for informado ou extraído do site oficial/Receita, O SISTEMA DEVE validar os dados cadastrais via `fetchBrasilApiCnpj` (BrasilAPI / ReceitaWS / CNPJ.JA) e persistir `razao_social`, `cnpj`, endereço oficial, telefone e `cnae` em `global_hotels` / `hotels_bank` sem sobrescrever campos com `is_locked_by_editor = true`.
- **EARS-03**: QUANDO uma avaliação externa (Google, Booking, TripAdvisor, Zarpo) for ingerida em `hotel_reviews`, O SISTEMA DEVE deduplicar por `(global_hotel_id, source, external_review_id)` impedindo duplicação em re-sincronizações.

### 2.2 Extração Multi-Fonte & Quartos Normalizados
- **EARS-04**: QUANDO `mineHotelStructuredData` receber uma URL (Zarpo, Booking, TripAdvisor, site oficial) ou texto bruto, O SISTEMA DEVE utilizar `firecrawlScrape` (com fallback automático para Steel/native-fetch) para obter Markdown/HTML renderizado, extraindo: dados do hotel, destaques ("Por que escolher"), políticas/funcionamento, avaliações e lista de quartos (`hotel_rooms`) com fotos, metragem, camas, capacidade e comodidades.
- **EARS-05**: QUANDO um quarto for salvo em `hotel_rooms`, O SISTEMA DEVE deduplicar por `(global_hotel_id, normalized_name)` e respeitar `is_locked_by_editor = true` em atualizações automáticas subsequentes.

### 2.3 Seções Customizáveis e Página Completa do Hotel
- **EARS-06**: ONDE a página pública `/_store/turismo/hoteis/$slug` renderizar um hotel, O SISTEMA DEVE exibir abas estruturadas (`Visão Geral`, `Quartos`, `Destaques e Funcionamento`, `Regras e Políticas`, `Avaliações`), omitindo dinamicamente qualquer aba sem dados reais válidos (Regra B.33).
- **EARS-07**: QUANDO o gestor adicionar blocos livres em `custom_sections` (texto+foto, carrossel, destaques, FAQ, funcionamento), A PÁGINA PÚBLICA DEVE renderizá-los em ordem configurável sem hardcode.

### 2.4 Orçamento/Proposta ↔ Quarto Filtrado ↔ Link da Hospedagem
- **EARS-08**: QUANDO uma proposta/orçamento (`proposal_web_showcase`) incluir um hotel com `room_type` ou `room_category_id`, A PROPOSTA DEVE exibir exclusivamente os dados e fotos do quarto cotado (nunca a lista completa de quartos do hotel) e renderizar o link tátil `"Conhecer a hospedagem"` apontando para `/turismo/hoteis/$slug` quando `hotel_slug` estiver disponível.
- **EARS-09**: QUANDO `parseTravelMediaAI` extrair uma cotação/print/PDF contendo nome de hotel, endereço ou quarto, O SISTEMA DEVE resolver automaticamente `matched_hotel_id` (via `global_hotels` + `hotel_aliases` + `hotels_bank`), `matched_hotel_slug` e `matched_room_name`/`matched_room_id`.

## 3. Escopo de Arquivos Autorizados
- `supabase/migrations/20270708000000_hotel_canonical_pipeline_rooms_sources.sql` (novo)
- `src/services/hotel-canonical-resolver.server.ts` (novo)
- `src/services/hotel-mining.functions.ts` (edição cirúrgica)
- `src/services/travel-ai-extractor.functions.ts` (edição cirúrgica)
- `src/services/travel-catalog.functions.ts` (edição cirúrgica)
- `src/routes/_store.turismo.hoteis.$slug.tsx` (edição cirúrgica)
- `src/routes/workspace.turismo.hoteis.tsx` (edição cirúrgica)
- `src/components/tourism/studio/proposal-web-showcase.tsx` (edição cirúrgica)
- `src/services/__tests__/hotel-canonical-pipeline.test.ts` (novo)

## 4. Critérios de Aceite & Evidência
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` sem novas violações P0/P1.
- Testes unitários/contrato em `hotel-canonical-pipeline.test.ts` cobrindo deduplicação, lock de edição manual, filtro de quarto na proposta e resolução de alias/CNPJ.


## 5. Onda 2 — Requisitos EARS-10 a EARS-14 (Aprovados)

- **EARS-10 (Admin Master Canônico):** QUANDO um usuário `master`/`superadmin` criar ou editar um hotel no painel `/admin-master/hoteis`, O SISTEMA DEVE persistir diretamente em `global_hotels`, `hotel_rooms`, `hotel_aliases`, `hotel_amenities` e `hotel_media` com as colunas canônicas reais (`name`/`is_highlight`, `url`/`display_order`) via `upsertCanonicalHotelAndRooms`, suportando `cnpj`, `instagram_handle`, `why_choose`, `operating_hours`, `custom_sections` e `is_locked_by_editor`.
- **EARS-11 (Proteção Contra Sobrescrita no Harvester):** QUANDO `harvestHotelsAndResorts` encontrar um registro existente em `hotels_bank` com `is_locked_by_editor = true`, O SISTEMA DEVE preservar 100% dos campos editados manualmente e atualizar apenas o vínculo `global_hotel_id` se ausente.
- **EARS-12 (Anti-Fake Estrito na Mineração):** QUANDO `mineHotelStructuredData` não encontrar avaliação real na fonte raspada, O SISTEMA DEVE retornar `internal_rating = null`, proibindo qualquer nota padrão sintética.
- **EARS-13 (Vitrine de Quartos Padrão Zarpo/Booking):** ONDE `/_store/turismo/hoteis/$slug` renderizar a aba `Acomodações`, CADA CARD DE QUARTO DEVE exibir galeria navegável de `room.photos`, metragem, camas, capacidade, descrição integral, grade explícita de `room.amenities` e ação tátil `"Cotar este quarto"` (`h-11 min-h-11`).
- **EARS-14 (Lookup Canônico Prioritário, IA → Proposta & SEO):** QUANDO `getPublicHotelBySlug` receber um `canonical_slug`, O SISTEMA DEVE resolver `global_hotels` primeiro e mesclar com `hotels_bank` por `global_hotel_id`; `parseTravelMediaAI` DEVE retornar `matched_room_snapshot` pronto para o `HotelDTO`; e `sitemap.xml` / JSON-LD DEVEM expor apenas hotéis verificados com dados estruturados completos.
