# SPEC-WAESY-WORKSPACE-EVOLUTION-MULTISTORE-ORDERS

## 1. Contexto e Objetivo
Evolucao end-to-end do ecossistema operacional do Workspace Waesy aprovada pelo usuario em 6 ondas atomicas, sem duplicacao de tabelas/rotas/BFFs e com retrocompatibilidade integral para lojas unicas:
1. **Onda 1 (Integridade P0 & Layout):** Correcao de bugs reais em estoque multi-local, RBAC de cozinha/equipe, cancelamento atomico, selecao de `variant_id`, filtro Realtime de notificacoes, oclusao do `WorkspaceQuickChatDock` e remocao de SLA hardcoded no KDS.
2. **Onda 2 (Dashboard Inicial Completo — 21 Nichos):** Periodos reais (`today | 7d | 30d | month | custom`), comparativo real vs periodo anterior, serie temporal real, cancelamentos e perda financeira, agregadores nativos por nicho (Turismo, Agenda/Saude/Beleza, OS/Automotivo, Imobiliario, Eventos, Varejo/Gastro), remocao de botoes duplicados na TopBar, substituicao do legado `PolymorphicDashboardRenderer` por `niche-dashboard-config.ts` + `DashboardSalesChart.tsx` em `workspace.index.tsx` e Departamentos 100% dirigidos por `niche-semantics.ts`.
3. **Onda 3 (Schema Aditivo Multi-Loja + Franqueadora):** Enriquecimento aditivo de `organizations`, `organization_members`, `store_locations` (vinculo 1:1 com `inventory_locations` + perfil da unidade no App), `location_id` nas tabelas operacionais, `workspace_members.allowed_location_ids`, `location_product_overrides`, e camada Zero-Trust de Franqueadora (`franchise_networks`, `franchise_units`, `franchise_network_members`, RPCs agregadas com `FORCE RLS`).
4. **Onda 4 (Central `/workspace/lojas`, Switcher Inline & App Multi-Vitrine):** Substituicao do redirect em `/workspace/lojas` pela Central de Lojas com KPIs, filtros, copiar configuracoes, tela de detalhes com preview ao vivo (`Detalhes | Cartao de lista`), switcher inline em `WorkspaceAccountSwitcher`, gestao por unidade e suporte Multi-Vitrine no App Oficial (`/app/$slug`).
5. **Onda 5 (Painel de Pedidos Split-View + Catalogo 3 Abas + Replicacao):** Split-View Master-Detail em `/workspace/pedidos` (auto-aceite, SLA real, recorrencia do cliente, timeline 6 etapas, estender tempo de preparo, cancelamento parcial atomico com pausa de item, chat integrado, despacho unificado), Catalogo em 3 abas canonicas sobre `option_groups` e correcao integral de `replicateCatalogToStores`.
6. **Onda 6 (Console da Franqueadora `/workspace/franquia`):** Governanca consolidada Zero-Trust com ranking, status online/offline, apuracao de royalties/fundo de marketing e publicacao de catalogo mestre.

## 2. Requisitos em Sintaxe EARS
- **REQ-W1-01:** WHEN `_adjustStock` recebe `locationId`, THE SYSTEM SHALL atualizar o saldo especifico em `product_location_inventories` pelo delta (`+qty` / `-qty`), nunca sobrescrevendo o local com o saldo global `product_variants.stock_on_hand`.
- **REQ-W1-02:** WHEN um operador com papel `kitchen`, `cook` ou `operations` acessa `kitchen-prep.functions.ts`, THE SYSTEM SHALL autorizar a operacao sem bloqueio por `assertStoreAccess` duplicado.
- **REQ-W1-03:** WHEN um pedido e cancelado via `cancelOrderByStoreSafely`, THE SYSTEM SHALL executar a RPC atomica `cancel_order` preservando estorno de estoque e comissoes.
- **REQ-W1-04:** WHEN `KDSPage` calcula tempo medio de preparo e entrega, THE SYSTEM SHALL derivar os valores a partir dos timestamps reais dos pedidos (`prep_started_at`, `ready_at`, `delivered_at`) ou omitir/exibir `--` quando indisponivel (Regra B.33).
- **REQ-W1-05:** WHEN `WorkspaceQuickChatDock` e renderizado no Workspace Desktop, THE SYSTEM SHALL posiciona-lo sem sobrepor cards ou controles do conteudo principal.
- **REQ-W2-01:** WHEN o operador alterna o periodo no Dashboard (`today | 7d | 30d | month`) ou a unidade ativa, THE SYSTEM SHALL recalcular todos os KPIs, deltas comparativos, serie temporal e atividades a partir de consultas reais limitadas por janela temporal e adequadas ao nicho ativo.
- **REQ-W2-02:** WHEN a loja pertence a um nicho nao-varejo (ex.: Turismo, Saude, Beleza, Automotivo, Imobiliario, Juridico), THE SYSTEM SHALL agregar metricas e atividades reais das tabelas do dominio correspondente (`travel_sales`, `travel_quotes`, `travel_proposals`, `booking_appointments`, `service_orders`, `quotes`, `proposals`) em complemento a `orders`.
- **REQ-W3-01:** WHERE a organizacao opera em modo `multi_store`, THE SYSTEM SHALL segregar estoque (`inventory_location_id`), pedidos (`location_id`), equipe (`allowed_location_ids`) e overrides de catalogo (`location_product_overrides`) mantendo 100% de compatibilidade com registros legados (`location_id IS NULL`).
- **REQ-W3-02:** WHERE uma rede opera em modo `franchise_network`, THE SYSTEM SHALL preservar isolamento estrito por `store_id` entre franqueados e permitir leitura agregada pela franqueadora exclusivamente via RPCs `SECURITY DEFINER` com `franchise_units.status = 'active'` e `data_sharing_consent_at IS NOT NULL`.
- **REQ-W4-01:** WHEN uma marca possui mais de uma unidade ativa com `expose_in_brand_app = true`, THE SYSTEM SHALL exibir seletor de lojas e perfil proprio por unidade dentro do App Oficial (`/app/$slug`), roteando pedidos para o `location_id` (ou `store_id`) selecionado.
- **REQ-W5-01:** WHEN o operador usa o Painel de Pedidos em Desktop (`>=840px`), THE SYSTEM SHALL prover visualizacao Split-View Master-Detail em tempo real com auto-aceite configuravel, contagem de SLA real, recorrencia de pedidos do cliente, timeline de 6 etapas, extensao de tempo de preparo e cancelamento parcial atomico de itens em falta.

## 3. Criterios de Aceite Globais
- `npm run typecheck` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` sem novas violacoes P0/P1.
- `npm run build` com Exit Code 0.
- Suites Vitest de regressao passando para cada onda.
- Registro em `docs/design/DECISIONS.md`.
