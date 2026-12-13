# SPEC-TRAVEL-PACKAGE-BUILDER-V2 — Revisão Completa, Correção de Preview e Paridade Editorial/Comercial do Construtor de Pacotes & Roteiros

## 1. Contexto e Diagnóstico
O construtor de Pacotes e Roteiros (`/workspace/catalogo/produtos/novo` e `/workspace/catalogo/produtos/$id` em `showcaseMode === "travel"`, composto por `TravelPackageForm`, `TravelPackageUnifiedExtensions`, `ProductPreviewPane` e `TravelPackageDetailView`) apresentava:
1. **Mockup Preview quebrado**: `ProductPreviewPane` não propagava o `viewport` (`compact` / `medium` / `expanded`) para `TravelPackageDetailView` nem para `ProposalWebShowcase` (`compactPreview`). Como resultado, `useWindowSizeClass()` e breakpoints `sm:/md:/lg:` renderizavam layout desktop dentro de contêiner `384px`, causando estouro horizontal, cabeçalho esmagado e barra sticky vazando.
2. **Paridade incompleta com Propostas, Orçamentos e Reservas**: Ausência de campos e módulos presentes em `TravelProposalDTO` / `UnifiedProposalWorkspace` / `GroupTour`, incluindo:
   - Ingressos e Parques (`tickets`), Seguro Viagem (`insurances`), Locação de Veículos (`car_rentals`), Trechos Rodoviários (`bus_segments`) e Pets (`pets`).
   - Precificação interna, tarifa Net/Gross/Over, markup, margem e comissão (`internal_pricing`), moeda (`currency`), câmbio (`exchange_rate`), taxa de embarque (`boarding_tax_cents`), outras taxas (`other_taxes_cents`) e descontos (`discount_cents`).
   - Opções comparativas de pacote (`options`), datas base (`travel_start_date`, `travel_end_date`), validade da oferta (`valid_until`), pontos de embarque estruturados (`boarding_points`), conexões aéreas detalhadas, política de cancelamento (`cancellation_policy`), notas especiais (`special_notes`) e inteligência regulatória (`ProposalRegulatoryNoticesSection`).
   - Gerador de roteiro com IA (`generateProposalItineraryAI`) e templates rápidos (`TRAVEL_PACKAGE_TEMPLATES`).
3. **Inconsistência entre Criação e Edição**: `workspace.catalogo.produtos.$id.tsx` despejava `TravelPackageForm` inteiro sem abas acima de `ProductEditGeneralForm`, duplicando campos.
4. **Dívida de Design e Monolito**: `travel-package-form.tsx` com 3.419 linhas, mistura de `h-10` vs `h-11`, `shadow-2xs` decorativo, inputs numéricos manuais para moeda em vez de `CurrencyField`, e checkbox HTML cru.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Preview Responsivo Fidedigno):** Quando o usuário selecionar `compact` (390px), `medium` (768px) ou `expanded` (1280px) no `ProductPreviewPane`, o sistema deve propagar `previewViewport` para `TravelPackageDetailView` e `compactPreview` para `ProposalWebShowcase`, impedindo que grades desktop ou barras `fixed` quebrem o mockup.
- **REQ-02 (Paridade Completa de Campos):** Enquanto o usuário estiver editando um Pacote Turístico (`TravelPackageForm`), o editor deve disponibilizar todos os módulos de Propostas/Orçamentos/Reservas (Roteiro com IA e Templates, Múltiplos Hotéis com datas/estrelas/amenidades, Múltiplos Voos com conexões/D+1/classe, Rodoviário/Frota, Cruzeiros, Traslados, Passeios, Ingressos, Seguro Viagem, Locação de Carros, Pets, Precificação Interna/Margem, Moeda/Taxas, Opções Comparativas, Política de Cancelamento, Avisos Regulatórios e Página Web/PDF).
- **REQ-03 (Blueprint SSOT):** Quando `blueprintFromPackage` e `blueprintToTravelProposalDTO` converterem `TravelPackageData` para `ProposalWebShowcase` e `ProposalCanvasRenderer`, todos os novos campos (taxas, moeda, parcelas, validade, ingressos, seguros, carros, trechos rodoviários, pets, cancelamento, notas especiais e IA SDR) devem ser preservados sem perda.
- **REQ-04 (Unificação Novo vs Edição):** Quando o usuário abrir `/workspace/catalogo/produtos/$id` em modo turismo, a interface deve utilizar a mesma estrutura modular de abas de `/workspace/catalogo/produtos/novo`, preservando 100% da persistência existente.
- **REQ-05 (Conformidade Design Lint):** Todos os componentes novos e modificados devem respeitar a grade de 4px, piso tátil `h-11 min-h-11`, anéis `:focus-visible`, zero `shadow-*` decorativa em superfícies de aplicação, zero cores literais e zero classes com colchetes arbitrários.

## 3. Escopo de Arquivos
- `src/types/travel-package.ts`
- `src/lib/tourism/travel-blueprint.ts`
- `src/components/admin/catalog/product-editor/product-preview-pane.tsx`
- `src/components/commerce/travel/travel-package-detail-view.tsx`
- `src/components/commerce/travel/travel-package-form.tsx`
- `src/components/commerce/travel/travel-package-unified-extensions.tsx`
- `src/components/commerce/travel/sections/*` (novos módulos fatiados)
- `src/routes/workspace.catalogo.produtos.novo.tsx`
- `src/routes/workspace.catalogo.produtos.$id.tsx`

## 4. Critérios de Verificação
- `npm.cmd run typecheck` com Exit Code 0.
- `npm.cmd run build` com Exit Code 0.
- `node scripts/design-lint.mjs` com 0 violações P0/P1.
