# SPEC-20261128-PROPOSAL-DRAWER-RESPONSIVE-AND-SCHEMA-CACHE

## 1. Contexto e Problema
Em `/workspace/turismo`, o drawer `Nova Proposta` (`src/components/tourism/unified-proposal-workspace.tsx`) apresenta dois defeitos críticos de produção:
1. **Zona morta responsiva e colisão no cabeçalho (telas comprimidas `1024px–1279px` e mobile):**
   - O dock lateral `SEU RESUMO` (que abriga `Criar página web também`, `Salvar & Abrir Studio` e `Salvar & WhatsApp`) usa `hidden xl:flex` (`>= 1280px`).
   - Os botões de salvamento do `SheetFooter` usam `lg:hidden` (`< 1024px`).
   - Entre `1024px` e `1279px` (telas divididas/comprimidas), nenhum botão de salvar é renderizado na interface.
   - No `SheetHeader`, os botões rápidos (`Puxar do Catálogo`, `Importar OCR`, `Colar Texto`, `Publicar no Radar`) colidem com o botão absoluto de fechar (`X`, `right-4 top-4 size-11`) por ausência de folga lateral (`pr-16`) e quebra de linha (`flex-wrap`).
   - No `SheetFooter`, o total usa `calculation.grandTotalCents` em vez de `effectiveGrandTotalCents`, oculta o valor em `< sm` e não expõe a opção `Criar página web também` quando o dock lateral está oculto.
2. **Erro de schema cache ao persistir proposta (`PGRST204` / `captured_map_url`):**
   - `travel_proposals` recebe escrita de 48 colunas, das quais 26 foram adicionadas em migrations posteriores e `cruises` não constava em nenhuma migration.
   - `writeWithMissingColumnFallback` operava com `maxRetries = 8`, abortando quando 9+ colunas estavam ausentes do schema cache do PostgREST, além de não proteger contra re-injeção de colunas já removidas por `preserve` (ex.: `custom_fields`) e de enviar colunas opcionais novas mesmo quando nulas.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Zona Morta Zero — Salvamento Universal):** WHILE o drawer `Nova Proposta` estiver aberto em qualquer viewport `< 1280px` (`< xl`, incluindo mobile, tablet e desktop comprimido `1024px–1279px`), o `SheetFooter` SHALL renderizar visivelmente o toggle `Criar página web também`, o botão secundário `Salvar & WhatsApp` e o CTA primário `Salvar & Abrir Studio`, todos com `h-11 min-h-11` e `:focus-visible:ring-2`.
- **REQ-02 (Sem Duplicação em Telas Amplas):** WHILE a viewport for `>= 1280px` (`>= xl`), o dock lateral `SEU RESUMO` (`hidden xl:flex`) SHALL exibir o resumo, o toggle e os botões de salvamento, enquanto os botões duplicados do rodapé SHALL permanecer ocultos (`xl:hidden`).
- **REQ-03 (Cabeçalho Livre de Colisão):** WHEN o `SheetHeader` do drawer `Nova Proposta` for renderizado em qualquer largura, ele SHALL reservar folga lateral direita (`pr-16`) para o botão de fechar (`X`) e permitir quebra de linha (`flex-wrap`) nas ações de cabeçalho para que `Publicar no Radar` nunca sobreponha o `X`.
- **REQ-04 (Total Consolidado no Rodapé):** WHILE o drawer `Nova Proposta` estiver no modo rápido, o rodapé SHALL exibir `effectiveGrandTotalCents` visível em todas as larguras (inclusive mobile/comprimido).
- **REQ-05 (Schema Completo + Reload PostgREST):** WHEN a migration `20270702000100_travel_proposals_complete_schema_and_cache_reload.sql` for aplicada, `public.travel_proposals` SHALL conter idempotentemente todas as colunas gravadas pelo BFF (incluindo `captured_map_url`, `map_image_url`, `cruises`, `origin_iata`, `destination_iata`, `rooms_count`, `children_ages`, `airfare_per_adult_cents`, `transfer_per_adult_cents`, `custom_fields`, `visibility_mode`, `is_hidden`, `access_pin_hash`, `special_notes`, `subtitle`, `transfers`, `tours`, `rooms`, `options`, `source_listing_id`, `source_listing_origin`, `converted_trip_id`) e executar `NOTIFY pgrst, 'reload schema';`.
- **REQ-06 (Resiliência Total a Schema Cache Drift no BFF):** WHEN o PostgREST retornar `PGRST204` (`Could not find the '<col>' column ... in the schema cache`) ou Postgres `42703` para 1 ou mais colunas (até 32 colunas simultâneas, inclusive `captured_map_url`, `map_image_url`, `cruises` ou `custom_fields`), `writeWithMissingColumnFallback` SHALL remover cada coluna ausente, preservar seu dado em `custom_fields` (ou `pricing.custom_fields` se `custom_fields` também estiver ausente) sem jamais re-injetar uma coluna já removida, e concluir a persistência sem erro.
- **REQ-07 (Omissão de Colunas Opcionais Nulas no Insert):** WHEN `createTravelProposal` construir o payload de inserção e colunas opcionais recentes (`captured_map_url`, `map_image_url`, `origin_iata`, `destination_iata`, `airfare_per_adult_cents`, `transfer_per_adult_cents`, `cruises` vazio) não tiverem valor preenchido, o BFF SHALL omiti-las do payload inicial para reduzir falhas desnecessárias contra caches defasados.

## 3. Arquivos Autorizados
- `docs/specs/SPEC-20261128-PROPOSAL-DRAWER-RESPONSIVE-AND-SCHEMA-CACHE.md` (novo)
- `supabase/migrations/20270702000100_travel_proposals_complete_schema_and_cache_reload.sql` (novo)
- `src/lib/supabase-schema-compat.ts` (edição cirúrgica)
- `src/lib/supabase-schema-compat.test.ts` (edição cirúrgica)
- `src/services/travel-proposal.functions.ts` (edição cirúrgica)
- `src/components/tourism/unified-proposal-workspace.tsx` (edição cirúrgica)
- `src/components/tourism/__tests__/unified-proposal-workspace-responsive.test.ts` (novo)
- `docs/design/DECISIONS.md` (edição cirúrgica — `DEC-587`)

## 4. Critérios de Aceite e Evidência
- Vitest validando: (a) extração e remoção de 12+ colunas ausentes simultâneas (incluindo `captured_map_url`, `map_image_url`, `cruises`, `custom_fields`) sem re-injeção e preservando valores; (b) `createTravelProposal` e `updateTravelProposal` bem-sucedidos sob erro `PGRST204` de `captured_map_url`; (c) contrato responsivo do `UnifiedProposalWorkspace` sem zona morta (`hidden xl:flex` pareado com `xl:hidden`), header `pr-16`, `effectiveGrandTotalCents` e toggle web no rodapé.
- Gates Exit Code 0: `design-lint.mjs --ratchet`, `tsc --noEmit`, `vitest run`, `npm run build`.
