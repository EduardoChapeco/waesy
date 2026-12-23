# SPEC-20261223-OMNICHANNEL-CATALOG-PORTFOLIOS-PRICING-ENGINE

- **Data**: 2026-12-23
- **Status**: Aguardando aprovacao escrita do usuario (Gate B.5)
- **Dominio**: Arquitetura Unificada de Catalogos, Cardapios, Portfolios, Mix de Itens/Combos, Modificadores, Tabelas de Preco, Politicas de Pagamento/Entrada, Forca de Vendas, PDV/Garcom e Checkout Zero-Trust Server-Side

---

## 1. Diagnostico Forense da Estrutura Atual (As-Is vs Gaps)

| Camada Atual | Arquivos / Tabelas Atuais | Limitacao Estrutural Identificada |
| --- | --- | --- |
| **Tela de Produtos & Catalogo** | `src/routes/workspace.catalogo.produtos.index.tsx`, `collections` | Mistura repositorio base de itens com um unico "Catalogo Online" global (filtrado apenas por filial `locationId`). Impede criar 1 ou N Cardapios, Portfolios ou Catalogos com regras proprias. |
| **Entidades de Item Fragmentadas** | `products`, `booking_services`, `service_packages`, `service_package_items` | Produtos fisicos, servicos agendaveis, combos/pacotes e roteiros vivem em fluxos separados sem governanca unificada de canais, catalogos e pagamentos. |
| **Modificadores Duplicados** | `option_groups` + `option_values` vs `product_modifier_groups` + `product_modifiers` | Duas modelagens paralelas sem override de preco por canal/catalogo/tabela, sem cota gratuita (`free_quota`) e sem etapas de curso de salao (Entrada, Principal, Sobremesa). |
| **Tabelas de Preco Isoladas** | `price_tables`, `price_table_items` (`src/services/price-tables.functions.ts`) | Nao possuem vinculo relacional ativo com Vendedores, Canais de Venda, Catalogos/Cardapios ou Condicoes de Pagamento, e sao ignoradas pelo RPC `process_checkout_transaction_v2`. |
| **Pagamentos e Entrada no Item** | `ProductPricingTab` (`allow_pix`, `allow_credit_card`, `allow_cash_on_delivery`) vs `GlobalPaymentPolicySchema` | O item possui apenas 3 switches legados desconectados dos 10 metodos canonicos e sem configuracao de Sinal/Entrada (`downpayment`) por oferta, catalogo ou canal. |
| **Vendedor, PDV e Garcom** | `_store.vendedora.$slug.tsx`, `workspace.pdv.index.tsx`, `_store.garcom.tsx` | Link de vendedora apenas grava cookie de afiliado sem filtrar mix/precos/pagamentos; terminal do garcom (`_store.garcom.tsx`) usa campo texto livre em vez de puxar o cardapio de salao; checkout nao revalida escopo de canal/catalogo no servidor. |

---

## 2. Matriz de Benchmarks de Mercado Incorporados

| Plataforma Benchmark | Padrao Arquitetural Extraido para o Waesy |
| --- | --- |
| **iFood Catalog v2** | Desacoplamento estrito entre `Product` (definicao mestre do item), `Catalog` (cardapio por canal/operacao), `Category` (secao com template padrao ou modular/pizza), `Item` (oferta comercial do produto no catalogo com preco, disponibilidade e horario) e `OptionGroups` reutilizaveis com `min/max`. |
| **Wix Stores V3 & Wix Menus** | Separacao entre `Options` (geram `Variants`/SKUs estocados) e `Modifiers / Customizations` (entidades independentes reutilizaveis com itens inclusos gratis ate N escolhas + extras pagos), alem de camada `Channels` (Web, App, POS, Delivery) filtrando disponibilidade e preco. |
| **Bling ERP** | Cadastro mestre central com SKU/ficha tecnica/custo, multiplas Listas de Preco (regras automaticas por canal/loja/regiao/pagamento + planilha/override por canal) e estoque multideposito com baixa bidirecional instantanea evitando overselling. |
| **Mercos (B2B & Forca de Vendas)** | Vinculacao estrita de Tabelas de Preco e Condicoes de Pagamento (valor minimo por condicao, prazos) a Vendedores e Carteiras de Clientes; descontos escalonados por volume; governanca de desconto maximo por vendedor e `Saldo Flex` (conta-corrente de margem). |
| **Programa Consumer** | Operacao integrada PDV + Mapa de Mesas/Comandas + App do Garcom + Cardapio QR Code na Mesa; organizacao de itens/grupos por etapa de curso (`Entrada`, `Principal`, `Sobremesa`, `Bebida`); restricao de grupos exclusivos para lancamento interno (Garcom/PDV) e meios de pagamento separados entre Salao, Retirada e Delivery. |
| **Amo Ofertas & Amo Delivery** | Regras comerciais no nivel da Oferta/Produto e do Canal: escolha exata de metodos aceitos (online vs na entrega/presencial), cobranca de **Entrada / Sinal / Cupom Online** (% ou valor fixo) com quitacao do saldo no estabelecimento, validade temporal da oferta e limite de estoque promocional. |
| **99Food & Keeta (Meituan)** | Hierarquia `Shop -> Catalog -> ShopCategory -> SPU (Item Mestre) -> SKU (Variante) -> ChoiceGroup -> ChoiceGroupSku` (suportando combos multi-slot com sub-modificadores e precificacao condicional do adicional conforme o produto/combo pai), suporte a Dark Kitchens / Multi-Marcas Virtuais na mesma cozinha/estoque e campanhas flash financiadas por canal. |

---

## 3. Arquitetura Alvo em 6 Dominios Desacoplados (SSOT)

1. **Dominio 1 — Repositorio Mestre Universal de Itens (SPU / SKU / BOM)**:
   - Cadastro unico de `products` classificado por `item_kind IN ('product', 'service', 'combo', 'kit', 'asset')`.
   - Todo item existe uma unica vez na base mestre com ficha tecnica/BOM (`product_recipes` / `supplies`), variantes (`product_variants`), fiscal/NCM, midia e custo base (`cost_cents`), mas **onde, por quem, por quanto e com qual pagamento ele e vendido** e governado pelas camadas comerciais abaixo (editaveis tanto de dentro da ficha do item quanto na visao do catalogo/canal).
2. **Dominio 2 — Cardapios, Portfolios e Catalogos (`store_catalogs`) com Modo Simples vs Multi-Catalogo**:
   - **Modo Simples (`catalog_governance_mode = 'single'`)**: A loja opera com 1 Catalogo Padrao automatico; o lojista iniciante cadastra itens sem complexidade adicional.
   - **Modo Multi-Catalogo (`catalog_governance_mode = 'multi'`)**: A loja cria quantos Cardapios, Portfolios ou Catalogos desejar (`catalog_type IN ('menu', 'catalog', 'portfolio', 'b2b_book', 'pos_internal', 'campaign')`), cada um com categorias/ordem propria, janelas de horario/dias, canais vinculados, vendedores autorizados, tabela de preco padrao e politica de pagamento/entrada.
3. **Dominio 3 — Grupos Unificados de Adicionais, Extras, Opcionais e Combos Multi-Slot**:
   - Consolidacao canonica sobre `option_groups` e `option_values` (com migracao transparente de `product_modifier_groups`), adicionando `group_kind IN ('addon', 'optional', 'customization', 'combo_slot', 'course_stage')`, `free_selections_limit` (cota gratis), `price_calculation_mode` (`sum`, `highest`, `average` para meio-a-meio/sabores) e overrides de preco/status por catalogo ou tabela de preco (`option_value_price_overrides`).
4. **Dominio 4 — Motor de Tabelas de Preco, Canais e Forca de Vendas (`price_tables` + `store_commercial_channels` + `seller_commercial_profiles`)**:
   - Tabelas de preco vinculaveis a Canais, Catalogos, Vendedores e Segmentos/Clientes, com faixas de quantidade (`price_table_tiers`), vigencia temporal e governanca de alçada do vendedor (`max_discount_bps`, `allow_price_override`, `flex_balance_cents`).
5. **Dominio 5 — Politica Hierarquica de Pagamentos e Entrada/Sinal (`payment_policy_bindings`)**:
   - Heranca deterministica `Loja (Global) -> Canal de Venda -> Catalogo/Portfolio -> Vendedor -> Oferta/Item`.
   - Permite restringir metodos (`pix`, `credit_card`, `debit_card`, `boleto`, `carne`, `financing`, `cash`, `bank_transfer`, `payment_link`, `deposit_and_balance`), modalidade (`online_gateway` vs `in_person_delivery`), parcelamento/juros e **Regra de Entrada/Sinal** (`none`, `percentage_bps`, `fixed_cents`) por oferta (estilo Amo Ofertas / Pacotes de Turismo) ou por catalogo/vendedor.
6. **Dominio 6 — Motor Transacional Zero-Trust Server-Side, Estoque BOM e Inteligencia DRE/KPIs**:
   - Nenhum calculo de preco, desconto, adicional, combo, frete, entrada ou parcelamento ocorre no cliente.
   - Server Function `quoteCommercialCartFn` + RPC atomico `process_omnichannel_checkout_v3` validam permissao de acesso ao catalogo/canal/vendedor, calculam centavos exatos, bloqueiam vazamento (IDOR), exigem `idempotency_key` com lock transacional, baixam estoque multideposito/BOM e gravam snapshot analitico completo para DRE e KPIs.

---

## 4. Requisitos Normativos em Sintaxe EARS

- **[EARS-01] Modo Catalogo Unico vs Multi-Catalogo (Progressive Disclosure)**: `WHERE` a loja operar em `catalog_governance_mode = 'single'`, o sistema `SHALL` manter e sincronizar automaticamente um unico registro `store_catalogs` (`is_default = true`) sem exigir selecao manual de catalogo; `WHERE` a loja ativar `catalog_governance_mode = 'multi'` ou cadastrar um segundo catalogo/cardapio/portfolio, o sistema `SHALL` habilitar o gerenciador completo de multiplos catalogos, vinculos e filtros por catalogo.
- **[EARS-02] Cadastro Independente de Cardapios, Portfolios e Catalogos**: `WHEN` o gestor criar ou editar um registro em `store_catalogs`, o sistema `SHALL` persistir tipo (`menu`, `catalog`, `portfolio`, `b2b_book`, `pos_internal`, `campaign`), slug publico, status, unidades (`location_ids`), grade de dias/horarios ativos, canais permitidos, tabela de preco padrao, politica de pagamento/entrada e vendedores vinculados.
- **[EARS-03] Configuracao Bidirecional dentro do Item (Produto, Servico, Combo, Kit, Bem)**: `WHEN` o gestor estiver criando ou editando qualquer item (`product`, `service`, `combo`, `kit`, `asset`), o editor `SHALL` permitir configurar diretamente na ficha do item: (a) em quais Catalogos/Cardapios/Portfolios ele aparece; (b) em quais Canais Internos (Vitrine, Marketplace Waesy, App, PDV, Garcom, Link Vendedor, Proposta CRM, WhatsApp) e Marketplaces Externos ele e publicado; (c) precos especificos por canal/tabela quando desejado; e (d) metodos de pagamento, parcelamento e regra de entrada/sinal especificos da oferta ou herdados.
- **[EARS-04] Governanca por Grupo / Categoria Exclusiva de Canal**: `IF` uma categoria ou grupo de itens estiver configurado com restricao de canal (ex: `allowed_channels = ['pdv', 'garcom', 'seller']`), `THEN` todas as Server Functions publicas de vitrine, busca, sitemap e feeds externos `SHALL` omitir 100% dos itens exclusivos daquele grupo, impedindo vazamento de itens internos no storefront publico.
- **[EARS-05] Combos Multi-Slot e Kits com Baixa de Estoque BOM**: `WHEN` um item do tipo `kit` ou `combo` for vendido em qualquer canal, o motor transacional `SHALL` validar as escolhas de slots (`min_selections`..`max_selections`), calcular o preco no servidor (fixo do combo + deltas de upgrades ou soma parametrizada) e deduzir atomicamente o estoque fisico das variantes componentes e dos insumos (`supplies`/`recipes`).
- **[EARS-06] Unificacao de Grupos de Adicionais, Extras e Opcionais**: `ALWAYS` o sistema `SHALL` resolver grupos de adicionais e opcionais a partir do modelo canonico unificado (`option_groups` + `option_values`), suportando obrigatoriedade, `min/max`, quantidade maxima por opcao, cota de itens gratuitos (`free_selections_limit`), regra de calculo (`sum`, `highest`, `average`), etapa de curso (`course_stage`) e override de preco/disponibilidade por catalogo ou tabela de preco.
- **[EARS-07] Vinculacao de Tabelas de Preco e Catalogos a Vendedores**: `WHEN` um vendedor autenticado (ou link publico atribuido a um vendedor `/vendedora/$slug` ou proposta CRM) carregar o catalogo ou submeter um pedido, o BFF `SHALL` restringir estritamente os itens, tabelas de preco, limites de desconto (`seller_max_discount_bps` / `flex_balance_cents`) e condicoes de pagamento ao escopo autorizado para aquele vendedor em `seller_commercial_profiles` e `store_catalog_sellers`.
- **[EARS-08] Cascata Server-Side de Metodos de Pagamento e Entrada por Oferta/Catalogo/Canal**: `WHEN` o checkout (Online, Link de Vendedor, Proposta, Garcom ou PDV) consultar os metodos de pagamento disponiveis para um carrinho, o servidor `SHALL` computar a intersecao estrita das politicas ativas (`Loja ∩ Canal ∩ Catalogo ∩ Vendedor ∩ Itens do Carrinho`), retornando apenas metodos validos, limites de parcelas, descontos/acrescimos em `bps` e o valor exato da **Entrada / Sinal** (`downpayment_cents`) e do **Saldo Remanescente** (`balance_cents`).
- **[EARS-09] Proibicao Absoluta de Calculo Client-Side (Zero-Trust Pricing)**: `IF` um payload de cliente enviar qualquer campo de preco unitario, subtotal, valor de adicional, desconto, taxa, entrada ou total divergente ou manipulado, `THEN` o servidor `SHALL` ignorar completamente os valores monetarios vindos do cliente e recalcular 100% da transacao em centavos inteiros (`INTEGER`) a partir do banco de dados sob lock transacional.
- **[EARS-10] Idempotencia Sistemica Multi-Canal**: `WHEN` qualquer operacao de criacao de pedido, lancamento de comanda, venda PDV ou captura de pagamento receber um `idempotency_key` ja processado para o mesmo `store_id`, o RPC atomico `SHALL` adquirir `pg_advisory_xact_lock`, detectar o registro existente e retornar o resultado original (`is_idempotent_replay = true`) sem duplicar pedido, cobranca, comissao ou baixa de estoque.
- **[EARS-11] Isolamento Multi-Tenant e Anti-Vazamento (RLS Deny-by-Default)**: `ALWAYS` todas as tabelas de catalogos, vinculos de canais, tabelas de preco, custos (`cost_cents`), margens, comissoes e perfis de vendedores `SHALL` operar com RLS `Deny-by-Default` isolado por `store_id`, expondo em endpoints publicos exclusivamente DTOs sanitizados do catalogo/canal ativo (sem jamais serializar `cost_cents`, tabelas B2B privadas ou catalogos internos).
- **[EARS-12] Snapshot Analitico Imutavel para DRE, Estoque e KPIs**: `WHEN` uma transacao for confirmada em qualquer canal, o sistema `SHALL` gravar no pedido e nos itens o snapshot imutavel (`catalog_id`, `channel_key`, `seller_id`, `price_table_id`, `unit_cost_cents`, `modifier_total_cents`, `discount_cents`, `payment_fee_cents`, `downpayment_cents`, `balance_cents`), alimentando relatorios DRE e KPIs por catalogo, canal, vendedor, metodo de pagamento e curva ABC.

---

## 5. Arvore Deterministica de Precedencia de Preco e Pagamento (Server-Side)

### 5.1 Precedencia de Preco Unitario (Centavos Inteiros)
1. **Oferta / Campanha Ativa no Par (Item + Catalogo + Canal)** dentro da janela `valid_from..valid_until` e estoque promocional disponivel.
2. **Override Explicito na Tabela de Preco Resolvida** (`price_table_items.custom_price_cents` + faixa de quantidade `min_quantity`) vinculada ao Vendedor/Cliente/Catalogo/Canal.
3. **Regra Percentual/Fixa da Tabela de Preco Resolvida** (`percentage_discount`, `percentage_markup`, `fixed_discount`, `fixed_markup`) aplicada sobre o preco da variante/item.
4. **Override do Item no Catalogo ou Unidade Fisica** (`store_catalog_items.price_override_cents` -> `location_product_overrides.price_override_cents`).
5. **Preco Base da Variante / Item Mestre** (`COALESCE(product_variants.price_override_cents, products.price_cents)`).
6. **Ajuste de Condicao de Pagamento** (`surcharge_bps` ou `max_discount_bps` do metodo escolhido, validado contra o teto de alçada do vendedor).

### 5.2 Precedencia e Intersecao de Politica de Pagamento & Entrada
- **Conjunto de Metodos Aceitos**: `Metodos(Canal) ∩ Metodos(Catalogo) ∩ Metodos(Vendedor) ∩ (⋂ Metodos(Item_i))`. Se um item promocional aceita apenas `PIX` com 20% de entrada (modelo Amo Ofertas), o carrinho contendo esse item restringe ou separa o checkout conforme a regra mais restritiva, informando claramente ao comprador.
- **Parcelamento Maximo**: `MIN(max_installments)` entre os escopos aplicaveis, respeitando `min_installment_cents`.
- **Entrada / Sinal (`downpayment_cents`)**: Soma das entradas exigidas por cada item/oferta (ou percentual do catalogo/canal quando o item herda), gerando automaticamente parcela imediata (`downpayment`) + cronograma/saldo (`balance`).

---

## 6. Modelagem de Dados Incremental (PostgreSQL + RLS)

Novas tabelas e extensoes nao-destrutivas (preservando 100% dos dados atuais em `products`, `option_groups`, `price_tables`, `store_commercial_channels` e `orders`):

1. `stores` (extensao em `settings` / coluna `catalog_governance_mode TEXT NOT NULL DEFAULT 'single' CHECK (catalog_governance_mode IN ('single', 'multi'))`).
2. `products` (extensao nao-destrutiva):
   - `item_kind TEXT NOT NULL DEFAULT 'product' CHECK (item_kind IN ('product', 'service', 'combo', 'kit', 'asset'))`
   - `booking_service_id UUID REFERENCES public.booking_services(id) ON DELETE SET NULL` (ponte direta para servicos agendaveis)
   - `payment_policy_override JSONB` (schema canonico `ItemPaymentOverrideSchema` com os 10 metodos, online vs presencial, parcelamento e regra de entrada/sinal)
   - `allowed_channel_keys TEXT[]` (null = herda dos catalogos vinculados; array explicito = trava por canal)
3. `categories` (extensao nao-destrutiva):
   - `allowed_channel_keys TEXT[]` (permite restringir grupo inteiro a `['pdv', 'garcom', 'seller']`)
   - `course_stage TEXT CHECK (course_stage IN ('starter', 'main', 'dessert', 'beverage', 'general'))`
4. `store_catalogs` (nova tabela SSOT de Cardapios / Portfolios / Catalogos):
   - `id UUID PK`, `store_id UUID FK`, `name TEXT`, `slug TEXT`, `catalog_type TEXT ('menu'|'catalog'|'portfolio'|'b2b_book'|'pos_internal'|'campaign')`, `description TEXT`, `is_default BOOLEAN`, `status TEXT ('active'|'paused'|'archived')`, `default_price_table_id UUID FK -> price_tables`, `allowed_channel_keys TEXT[]`, `location_ids UUID[]`, `schedule_rules JSONB`, `payment_policy_override JSONB`, `valid_from TIMESTAMPTZ`, `valid_until TIMESTAMPTZ`, `metadata JSONB`, `UNIQUE(store_id, slug)`.
5. `store_catalog_categories` & `store_catalog_items` (mapeamento M:N entre Catalogos e Itens/Categorias):
   - `catalog_id UUID FK`, `product_id UUID FK`, `catalog_category_id UUID FK`, `is_available BOOLEAN`, `price_override_cents INT`, `compare_at_override_cents INT`, `promo_quota_qty INT`, `sort_order INT`, `payment_policy_override JSONB`.
6. `store_catalog_sellers` & `seller_commercial_profiles` (vinculo Mercos de Forca de Vendas):
   - `store_id UUID`, `member_id UUID FK -> workspace_members`, `allowed_catalog_ids UUID[]`, `allowed_price_table_ids UUID[]`, `default_price_table_id UUID`, `max_discount_bps INT`, `flex_balance_cents BIGINT`, `allowed_payment_methods TEXT[]`, `can_sell_internal_groups BOOLEAN`.
7. `product_combo_slots` & `product_combo_slot_items` (Combos configuraveis e Kits BOM):
   - Define os grupos de escolha dentro de um Combo/Pacote (`min_qty`, `max_qty`, `is_required`, itens elegiveis e `price_delta_cents`).
8. `option_groups` & `option_values` (evolucao unificada):
   - Adiciona `group_kind`, `free_selections_limit INT DEFAULT 0`, `pricing_strategy TEXT DEFAULT 'sum' ('sum'|'highest'|'average')`, `allowed_channel_keys TEXT[]` e tabela `option_value_price_overrides` (`option_value_id`, `catalog_id`, `price_table_id`, `price_modifier_cents`, `is_active`).
9. `price_table_bindings` & `price_table_tiers`:
   - Vincula `price_tables` a `channel_key`, `catalog_id`, `seller_member_id` ou `customer_segment`, com prioridade numerica e descontos escalonados por quantidade (`min_qty`, `price_cents`).
10. `orders` & `order_items` (extensao de auditoria DRE/KPI):
    - `catalog_id UUID`, `channel_key TEXT`, `seller_member_id UUID`, `price_table_id UUID`, `downpayment_required_cents INT DEFAULT 0`, `downpayment_paid_cents INT DEFAULT 0`, `balance_due_cents INT DEFAULT 0`, `commercial_resolution_snapshot JSONB`.

---

## 7. Decomposicao em Ondas Atomicas de Implementacao (DAG MECE)

| Onda | Escopo Atomico | Entregaveis Verificaveis |
| --- | --- | --- |
| **Onda 1** | **Schema SQL, RLS & Motor Puro de Resolucao Comercial** | Migration Supabase com `store_catalogs`, `store_catalog_items`, `seller_commercial_profiles`, `product_combo_slots`, extensoes em `products`/`categories`/`option_groups`/`price_tables` + backfill automatico do Catalogo Padrao para todas as lojas existentes + biblioteca pura `src/lib/commerce/commercial-resolution-engine.ts` com 100% de testes unitarios. |
| **Onda 2** | **BFF Zero-Trust, Cotacao Server-Side & Checkout Atomico Idempotente** | Server Functions `catalog-portfolios.functions.ts`, `commercial-quote.functions.ts` e RPC `process_omnichannel_checkout_v3` (lock idempotente, validacao anti-IDOR de canal/catalogo/vendedor, intersecao de pagamentos + entrada/sinal, baixa de estoque variante + Kit/Combo + BOM de adicionais). |
| **Onda 3** | **UX Workspace: Gestor de Cardapios/Portfolios/Catalogos & Ficha Unificada do Item** | Refatoracao cirurgica de `/workspace/catalogo` (Modo Simples 1-Catalogo vs Modo Multi-Catalogo), nova visao de Cardapios/Portfolios/Catalogos, unificacao da aba de Adicionais/Opcionais/Combos e nova secao dentro do Editor de Produto/Servico/Combo para selecionar Catalogos, Canais/Marketplaces, Tabelas de Preco e Metodos de Pagamento/Entrada por oferta. |
| **Onda 4** | **Superficies de Ponta: Vendedor, PDV, Garcom e Vitrines/Marketplaces** | Link e painel do Vendedor (`/vendedora/$slug`, Propostas CRM) respeitando catalogo/tabela/desconto/pagamento do vendedor; Terminal do Garcom (`/_store/garcom`) e PDV (`/workspace/pdv`) consumindo cardapio real de salao/balcao e grupos internos; Vitrine e Checkout exibindo Entrada + Saldo e metodos filtrados no servidor. |
| **Onda 5** | **DRE por Catalogo/Canal/Vendedor, KPIs & Hub de Integracoes** | Expansao de `/workspace/financeiro/relatorios-canal` e Dashboard com KPIs por Catalogo/Portfolio, Vendedor, Tabela de Preco, Entrada vs Saldo, Curva ABC de Itens/Adicionais e adaptadores de sincronizacao de catalogo (`store_catalogs` -> Feeds/APIs externas). |

---

## 8. Criterios de Aceite e Evidencias Exigidas

- Zero calculos monetarios confiados ao cliente: testes adversariais enviando preco/desconto/entrada adulterados devem ser rejeitados ou recalculados pelo servidor em centavos exatos.
- Teste anti-vazamento (Zero-Trust): item ou grupo marcado como exclusivo de `pdv`/`garcom`/`seller` ou tabela de preco B2B restrita retorna `403`/`NOT_FOUND` se requisitado pelo canal `vitrine_online` sem autoridade.
- Teste de idempotencia concorrente: duas chamadas simultaneas com mesmo `idempotency_key` produzem exatamente 1 pedido e 1 deducao de estoque/BOM.
- Conformidade plena com `DESIGN.md` e gates `npm run typecheck`, `npx vitest run`, `npm run build` e `node scripts/design-lint.mjs --ratchet` com Exit Code 0.
