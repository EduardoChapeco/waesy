# SPEC-20261220-TOURISM-E2E-COMPLETENESS-DEC680

## 1. Objetivo
Fechar end-to-end as 5 frentes pendentes após `052fe8ef` (`DEC-679`): editabilidade/visibilidade integral da viagem, alinhamento completo InfoTravel/Wooba/OCR, telemetria e logs completos para admins com restauração de versão, fechamento de inputs Apple HIG remanescentes e auditoria dos arquivos paralelos/migration untracked.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Transfers & Passeios Editáveis):** QUANDO o agente editar uma viagem em `TripOperationalStructureEditor` ou no `VoucherSidebarEditor`, o sistema DEVE expor todos os campos canônicos de transfers (`origin`, `destination`, `pickup_time`, `supplier`, `vehicle_type`, `emergency_phone`, `confirmation`, `observations`), passeios (`end_time`, `duration`, `address`, `city`, `supplier`, `contact_name`, `confirmation_code`, `inclusions`, `exclusions`, `recommendations`), hotéis (`nights`) e voos (campos separados `terminal`, `gate`, `cabin_class`, `arrival_date`, `ticket_number`, `seat`).
- **REQ-02 (Voucher A4/Story & Portal Escopado):** QUANDO o viajante ou agente abrir `VoucherCanvasRenderer`, `TravelerItineraryTab` ou `TravelerVouchersTab`, o sistema DEVE exibir dados ricos de passeios extras, agrupamento familiar/quarto (`Titular`, `Criança`, `Bebê`, `Pet`, `Responsável`) e filtrar passeios/transfers/vouchers extras via `filterScopedTravelServices` e `resolveViewerFamilyScope`.
- **REQ-03 (Visibilidade de Seções):** QUANDO o agente alternar toggles em `portal_content.visibility` na aba `Portal do Viajante` ou `Logs & Versões`, o sistema DEVE persistir via `updateTripPortalCustomization` e refletir a ocultação/exibição em `TravelerPortalNav`, `TravelerOverviewTab`, `TravelerVouchersTab`, `VoucherWebShowcase` e `VoucherCanvasRenderer`.
- **REQ-04 (InfoTravel, Wooba & Prompts OCR):** QUANDO reservas/cotações vierem via InfoTravel, Wooba ou OCR (`processOperatorQuoteOcr`, `parseUniversalDocumentOCR`), o sistema DEVE preservar direção de conexão (`classifyFlightJourneyDirections`), localizadores PNR/GDS (`backfillFlightLocatorsAndTickets`), campos ricos de hotéis/passeios e nunca sobrescrever vouchers extras (`tour`/`activity`) nem edições manuais de família/quarto.
- **REQ-05 (Telemetria, Logs Admin & Restore):** QUANDO ocorrer `applyParsedVoucherToTrip`, `deleteTripPassenger`, `saveConfirmationItem` ou restauração de versão, o sistema DEVE registrar `recordTripVersionAndTelemetry` (com `try/catch` defensivo sem `.catch` sobre PostgrestFilterBuilder) e permitir filtragem, busca, exportação JSON/CSV e restauração não-destrutiva de versão.
- **REQ-06 (Apple HIG Inputs):** QUANDO houver inputs com `CLAMP_OR_FALLBACK_NONZERO` ou `type="password"` crus no escopo priorizado, o sistema DEVE migrá-los para `NumericField` / `PasswordField`, preservando digitação livre e alvos `h-11 min-h-11`.
- **REQ-07 (Auditoria `052fe8ef` & Migration Pendente):** A migration `20270912000000_travel_genui_canonical_places_and_itineraries.sql` e os arquivos paralelos de `052fe8ef` DEVEM passar em `check-schema-consolidation`, `check-bff-table-contracts`, `dead-code-detector --ci` e `design-lint --ratchet`.

## 3. Invariantes
- Zero `!important`, zero cores hardcoded, grade 4px (`DL-03`), sem sombras decorativas (`DL-07`), sem card-dentro-de-card (`DL-31`), `:focus-visible:ring-2` (`DL-15`), `h-11 min-h-11` (`DL-14`).
- Mutação cirúrgica via `edit_file` em arquivos existentes.
- Commit explícito apenas com arquivos do escopo (proibido `git add src/` cego).
