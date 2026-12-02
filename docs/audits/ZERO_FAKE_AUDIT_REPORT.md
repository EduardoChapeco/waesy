# Relatório de Varredura Forense Anti-Fake & Zero-Fallback (Produção)

**Data:** 2026-12-01  
**Escopo:** Varredura mecânica em `src/routes/`, `src/components/`, `src/services/` e `src/lib/` (excluindo `*.test.*`, `__tests__` e `simlab*`) contra 6 padrões proibidos: arrays/constantes fake, fallbacks silenciosos em `catch`/defaults mágicos, ações "casca fake" sem BFF, mídias externas de estoque (`unsplash`/`pexels`/`picsum`/`via.placeholder`), `setTimeout` simulado e persistência volátil.

---

## 1. Achados Verificados e Remediações Aplicadas

| Arquivo | Linha | Tipo de Fake / Fallback | Ação Aplicada (Saída A / Saída B) | Status Pós-Fix |
|---|---|---|---|---|
| `src/components/tourism/booking/OtaSelfServiceCheckoutModal.tsx` | 239–246 | Chave Pix hardcoded (`financeiro@waesy.com.br`) | **Saída A/B:** Exige `pixKey` explícita da agência; exibe aviso honesto se ausente. | `CORRIGIDO` |
| `src/components/tourism/booking/OtaSelfServiceCheckoutModal.tsx` | 160–175 | Fallback silencioso mantendo `"Tarifa garantida pela agência"` no `catch` | **Saída B:** Bloqueia avanço no checkout se `storeId` faltar ou `infotravelCheckRateFn` falhar. | `CORRIGIDO` |
| `src/components/tourism/groups/bus-fleet-selector-modal.tsx` | 22–59 | Array estático `FLEET_VEHICLE_PRESETS` com 3 ônibus e motoristas fictícios (`WSY-2026`, `TUR-4040`, `BRS-1234`) | **Saída A:** Substituído por `useQuery` em `listVehicleLayouts` (`vehicle_layouts`) + `<EmptyState>` real quando vazio. | `CORRIGIDO` |
| `src/components/tourism/corporate-voll-concierge-view.tsx` | 368 | Casca de ação: 11 de 12 botões do grid VOLL renderizavam `<CarRentalShowcaseRail />` | **Saída B:** `CarRentalShowcaseRail` restrito a `selectedQuickModule === "aluguel"`; demais módulos direcionam ao Painel B2B (`/workspace/empresa/viagens`) ou Concierge. | `CORRIGIDO` |
| `src/components/crm/UniversalCrmSpreadsheetImporterModal.tsx` | 50 | `useState(SAMPLE_CRM_SPREADSHEET)` pré-carregava 3 CPFs/leads fictícios no modal de importação | **Saída B:** Inicializado com `useState("")` para impedir ingestão acidental de dados fictícios no CRM. | `CORRIGIDO` |
| `src/components/admin/infotravel-integration-panel.tsx` | 249, 257 | Slug hardcoded `"orinter"` para importação CSV | **Saída A:** Alterado padrão para `"infotravel"` alinhado ao painel. | `CORRIGIDO` |
| `src/components/tourism/group-tours/NewGroupTourWizard.tsx` | 358 | Origem hardcoded `"São Miguel do Oeste"` no submit | **Saída A:** Lê `data.departureCity` do formulário com fallback `"A Definir"`. | `CORRIGIDO` |
| `src/routes/workspace.turismo.radar.tsx` | 314 | `<RadarMapWidget />` chamado sem `travelers` (sempre vazio) | **Saída A:** Conectado a `listStoreTrips` filtrando viagens `confirmed`/`in_progress`. | `CORRIGIDO` |
| `src/services/corporate-travel.functions.ts` | 47–81, 151–274 | Auto-aprovação B2B sem `platform_admin` e ausência de `assertStoreAccess` | **Saída A:** Exige `requirePlatformAdmin()` para aprovação e `assertStoreAccess` + verificação de tenant. | `CORRIGIDO` |

---

## 2. Varredura de Mídias de Estoque (`unsplash` / `pexels` / `picsum` / `via.placeholder`)
- **Resultado:** 0 usos transacionais de fallback de estoque encontrados em vitrines ou catálogos. Todas as ocorrências em `src/services/` (`master-catalog.functions.ts`, `admin-home-cms.functions.ts`, `news.functions.ts`, `rma.functions.ts`, `trust-and-safety.functions.ts`, `hospitality-harvester.ts`, `integrity-gate.ts`) são **filtros defensivos de bloqueio**, e os arquivos em `src/lib/builder/` (`unsplash-api.ts`, `asset-contract.ts`) referem-se ao seletor oficial autenticado de mídia do Builder.

## 3. Pendências Registradas para Próxima Onda (Sem Simulação)
- **`src/components/tourism/boarding/smart-packing-checklist.tsx:76-101`:** Ainda persiste itens da mala em `localStorage` (`waesy_packing_list_${tripId}`) com defaults locais; migrar para coluna JSONB em `tourism_trips` ou tabela dedicada via BFF.
- **`src/components/tourism/promotional-flyer/travel-promo-flyer-modal.tsx:630-719`:** `handleRunStoryAiCommand` é um parser determinístico por regex/keywords (não chamada IA real), devendo manter rótulo honesto de "Comando Rápido" até eventual integração LLM.

---

## 4. Segunda Onda — Auditoria Profunda (Site/CMS, App, Catálogo/Onboarding, BFFs) — 2026-12-01

### 4.1 Corrigidos

| Arquivo | Tipo de Fake | Ação Aplicada | Status |
|---|---|---|---|
| `src/routes/workspace.turismo.viagens.$id.tsx` | Botão "Emitir Vouchers para Todos" apenas com `toast.success` | Agora chama `releaseTripVouchersToTraveler` (BFF), recarrega o agregado e trata erro | CORRIGIDO |
| `src/routes/workspace.turismo.viagens.$id.tsx` | `trip.total_cents \|\| 100000` na calculadora de multa | Default `0` (sem valor inventado) | CORRIGIDO |
| `src/routes/viajante.viagem.$id.tsx` | `birthDate "1990-01-01"`, `ocrConfidenceScore 99.8`, bagagem `10kg/1 mala` inventadas | Valores ausentes viram `""`/`null` | CORRIGIDO |
| `src/components/classifieds/creator/SpecializedClassifiedEditor.tsx` | `catch` exibia `toast.success("Rascunho salvo no seu navegador!")` com falha real | `toast.error` com mensagem do servidor | CORRIGIDO |
| `src/components/admin/catalog/product-editor/product-preview-pane.tsx` | `price_cents \|\| 425000` | `?? 0` | CORRIGIDO |
| `src/components/onboarding/live-company-preview.tsx` | Telefone fictício `(49) 99999-9999` | "Telefone não informado" | CORRIGIDO |
| `src/components/commerce/dynamic-sections/travel-product-detail.tsx` | Nota `5.0` inventada; `toast.success("Iniciando fluxo de reserva...")` sem ação | Nota só exibida se existir; erro honesto quando não há canal de reserva | CORRIGIDO |
| `src/routes/_store.turismo.aluguel-carros.$id.tsx` | Diária inventada `R$ 139` | `0` quando o veículo não tem preço | CORRIGIDO |
| `src/components/commerce/dynamic-sections/portal-contracts-widget.tsx` | Assinatura fake (hash aleatório no cliente + `useState`) | Redireciona para o fluxo real `/contrato/$token` | CORRIGIDO |
| `src/components/commerce/dynamic-sections/careers-application-form.tsx` | URL demo `demo-cv.pdf` + `toast.success` sem persistência | Removido; exige currículo/LinkedIn e informa que o envio depende de integração com vaga | CORRIGIDO (parcial, ver 4.2) |
| `src/components/commerce/travel/travel-package-detail-view.tsx` | `<img src="">` sem guard (hero e resort) | Renderiza imagem só se existir; iniciais como fallback neutro | CORRIGIDO |
| `src/routes/workspace.turismo.grupos.index.tsx` | Cidade/UF `"São Miguel do Oeste, SC"` hardcoded | Usa cidade/UF da loja; vazio se ausente | CORRIGIDO |
| `src/services/travel-lifecycle.functions.ts` | `catch` engolia falha de sincronização financeira e retornava "sincronizados com sucesso" | Propaga erro explícito | CORRIGIDO |
| `src/services/travel-continuous-flow.functions.ts` | `catch {}` mudo no sync de lead/radar | Log + `syncWarning` no retorno | CORRIGIDO |
| `src/services/travel-suppliers.functions.ts` | `catch` retornava `[]` | Lança erro | CORRIGIDO |
| `src/services/group-tours.functions.ts` | Data inválida virava `now()` silenciosamente | Valida e lança erro | CORRIGIDO |
| `src/routes/_store.faq.tsx` | `DEFAULT_FAQS` (6 FAQs estáticas) como fallback | Removido; usa `EmptyState` já existente | CORRIGIDO |

### 4.2 Pendências Registradas (requerem decisão ou backend novo — NÃO simuladas)

| Item | Arquivo | Motivo |
|---|---|---|
| Candidatura de vagas sem BFF | `careers-application-form.tsx` | Não existe server function de candidatura; o formulário agora informa a indisponibilidade em vez de fingir sucesso. Criar `submitJobApplication` + tabela. |
| Fallback legal | `_store.termos.tsx`, `_store.trocas-e-devolucoes.tsx` | `DEFAULT_TERMOS/TROCAS` são textos jurídicos reais, mas estáticos. Remover deixaria o site sem Termos publicados; decisão do responsável jurídico (publicar em `legal_documents` e então remover o default). |
| CMS com defaults estáticos | `surface-cms.functions.ts` (1090, 1119, 1351 cupom `WAESY10`, 1786, 1812), `_store.explorar.tsx`, `_store.destaques.$slug.tsx`, `_store.ofertas.tsx`, `_store.marketplace.index.tsx`, `trust-badges.tsx` | Violam B.20 (CMS bilateral). Exige criar registros equivalentes em `marketplace_sections`/`hotpages` antes de remover o default, senão a home fica vazia. |
| Notas inventadas | `testimonial-carousel.tsx`, `TestimonialsSocialProof.tsx`, `OmniEditor.tsx` (default 5 estrelas), `_store.conta.empresa.tsx` (`average_rating: 5.0`) | Mudar para omitir estrela quando ausente; afeta o contrato visual do Builder. |
| Persistência em `localStorage` | `smart-packing-checklist.tsx`, `PreBoardingPresentationStudio.tsx` | Requer coluna/tabela nova + BFF. |
| Defaults mágicos em BFF | `travel-supply-orchestrator.service.ts` (markup 10%), `travel-quote-capture.functions.ts` (`infotravel_default`), `travel-auto-quote-whatsapp.server.ts` (URL), `NewGroupTourWizard`/`SpecializedClassifiedEditor` (`SC`, `Chapecó`) | Requerem configuração por loja (`stores.settings`). |
| Casca em Corporativo | `workspace.turismo.corporativo.tsx` (botão "Configurar" = `toast.info`) | Exige modal de autonomia + BFF `updateCorporateAccount` já existente. |
| Avaliação consular com inputs fabricados | `workspace.turismo.vistos.tsx` (65–83) | Coletar renda, vínculos e custo no formulário. |
| Seed/exemplo na UI | `workspace.turismo.radar.tsx` (seed), `oportunidades.tsx` ("Inserir Exemplo") | Remover botões ou mover para ambiente de demo. |
| ~60 BFFs órfãs | lista em auditoria (`travel-commission.functions.ts` inteiro, `travel-installments`, `travel-issuance-guard`, `travel-credit-vault` etc.) | Conectar à UI ou remover código morto; decisão de produto. |
| Loaders que engolem erro | `workspace.turismo.{cotacoes,contratos.index,destinos,propostas.index,radar,frota.index,viagens.index}.tsx` | Trocar `catch → []` por error boundary/estado de erro. |

### 4.3 Verificações

- `node scripts/design-lint.mjs --ratchet`: 0 violações em 2.542 arquivos.
- Vitest (voucher lifecycle, projeção pública, atomic apply, corporate): passam. `tourism-e2e-truth-remediation` MF-04 falha em `multi-domain-payment-settlement.service.ts:104` (`.neq` ausente no mock do teste). Esse arquivo foi alterado às 21:46, fora das edições desta onda; não foi tocado.
- `typecheck`/`build` completos não finalizaram neste ambiente (reinicializações do servidor); rodar localmente.

---

## 5. Terceira Onda — Refatoração de Regras Reais, Notas 5.0 e Defaults Mágicos

| Arquivo | Tipo de Fake / Fallback | Ação Aplicada | Status |
|---|---|---|---|
| `src/routes/workspace.turismo.corporativo.tsx` | Botão `Configurar` apenas com `toast.info` | Modal real conectado a `updateCorporateAccount` (status, autonomia, WhatsApp e e-mail) | CORRIGIDO |
| `src/routes/workspace.turismo.vistos.tsx` | `handleRunConsularEvaluation` com booleanos/custo/dias fabricados (`1500000`, `10`, `true`) | Conectado a 6 inputs reais no formulário DS-160 | CORRIGIDO |
| `src/routes/workspace.turismo.oportunidades.tsx` | Botão `Inserir Exemplo` com PII sintética (`Mariana Souza`, `49999112233`) | Removido botão e dados sintéticos | CORRIGIDO |
| `src/components/commerce/dynamic-sections/testimonial-carousel.tsx` | Fallback de `5` estrelas quando `rating` ausente | Retorna `0` (sem nota inventada) | CORRIGIDO |
| `src/components/builder/blocks/TestimonialsSocialProof.tsx` | Fallback de `5` estrelas quando `rating` ausente | Retorna `0` (sem nota inventada) | CORRIGIDO |
| `src/routes/_store.conta.empresa.tsx` | `average_rating: 5.0` com `total_reviews: 0` | Alterado para `0` | CORRIGIDO |
| `src/components/onboarding/fast-company-onboarding.tsx` | Fallback `"SC"` quando UF não informada | Alterado para `""` | CORRIGIDO |
| `src/services/travel-supply-orchestrator.service.ts` | Markup padrão mágico `?? 10` (10%) | Alterado para `?? 0` | CORRIGIDO |

**Gate Visual:** `node scripts/design-lint.mjs --ratchet` aprovado com **0 violações** em 2.542 arquivos.

---

## 6. Quarta Onda — Persistência Real, Remoção de Seed Estático e Loaders Sem Swallow

| Arquivo | Tipo de Fake / Fallback | Ação Aplicada | Status |
|---|---|---|---|
| `src/components/tourism/boarding/smart-packing-checklist.tsx` & `src/services/travel-lifecycle.functions.ts` | Checklist do viajante persistido apenas em `localStorage` | Adicionadas BFFs `getTripPackingChecklist` e `saveTripPackingChecklist` persistindo em `tourism_trips.portal_content.packing_checklist` | CORRIGIDO |
| `src/routes/workspace.turismo.radar.tsx` | `handleSeedCanonical` com destinos/métricas hardcoded na UI | Removido seed estático e botão `"Semear Destinos Recomendados"` | CORRIGIDO |
| `src/components/builder/OmniEditor.tsx` | `Number(t.rating) \|\| 5` (5 estrelas inventadas) | Alterado para `\|\| 0` | CORRIGIDO |
| `src/services/travel-supply-orchestrator.service.ts` | Markup mágico `?? 10` em rotas de ônibus Wooba | Alterado para `?? 0` | CORRIGIDO |
| `src/routes/workspace.turismo.{contratos.index,destinos,propostas.index,frota.index,radar}.tsx` | Loaders com `.catch(() => [])` engolindo erros de BFF | Removido `.catch(() => [])` e propagado `loadError` explícito | CORRIGIDO |
