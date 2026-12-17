# SPEC-COMBOS-KITS-ASSINATURAS-E2E — Combos, Kits, Mídia Rica, Personalização, Pagamentos & Assinatura Mensal

## 1. Contexto e Objetivo
O módulo atual de Pacotes e Serviços (`service_packages`, `workspace.pacotes.index.tsx`, `ServicePackagesRail`, `_store.conta.pacotes.tsx`) suporta apenas um vínculo único de `service_id`, sem imagem de capa, galeria ou vídeo, sem composição mista de Serviços + Produtos em formato de cards comparativos (preço original vs. preço no combo), sem grupos de personalização, sem seleção granular de meios de pagamento e sem fluxo real de Assinatura Mensal recorrente conectado a `service_package_recurrences`.

Esta especificação padroniza a evolução ponta a ponta (Schema, BFF, Vitrine Pública `/_store/pacotes/$slug`, Editor Workspace e Portal do Cliente) propagável para todos os nichos de serviços, beleza, saúde, gastronomia, varejo, automotivo, educação e eventos.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Composição Híbrida & Mídia Rica):** WHEN um lojista criar ou editar um pacote, combo ou kit, THE SYSTEM SHALL permitir vincular mídia rica (`cover_image_url`, `gallery_urls`, `video_url`), tipo (`credits` | `combo` | `subscription`), e múltiplos itens em `service_package_items` (serviços de `booking_services` e/ou produtos de `products`) com `original_price_cents` e `combo_price_cents` individuais.
- **REQ-02 (Página Pública Dedicada do Combo/Kit `/_store/pacotes/$slug`):** WHEN um visitante ou cliente acessar `/pacotes/$slug` (ou por ID), THE SYSTEM SHALL renderizar página dedicada bifurcada (`useEffectiveViewport`) com galeria/vídeo (omitindo mídia inexistente conforme B.33), cards dos itens inclusos lado a lado (`grid-cols-1 lg:grid-cols-2`, sem `DL-31`) exibindo preço original riscado vs. preço no combo e economia total, seletores de personalização e painel de contratação.
- **REQ-03 (Formas de Pagamento & Assinatura Mensal):** WHEN o pacote permitir assinatura (`allow_subscription = true`) ou compra avulsa, THE SYSTEM SHALL respeitar `allowed_payment_methods` (`pix`, `credit_card`, `cash`, `carne`), permitir alternar entre compra avulsa e assinatura recorrente (`weekly` | `biweekly` | `monthly` | `quarterly` | `yearly`), e registrar `service_package_recurrences` atomicamente no checkout (`buyServicePackageDirect`) junto ao pedido (`orders`), passe (`customer_service_passes`) e ledger (`service_pass_ledger`).
- **REQ-04 (Gestão de Assinaturas no Workspace & Portal do Cliente):** WHEN o cliente acessar `/_store/conta/pacotes` ou o lojista acessar `/workspace/pacotes`, THE SYSTEM SHALL exibir assinaturas ativas com próxima data de cobrança, forma de pagamento, intervalo e ações de pausar, retomar ou cancelar assinatura (`manageCustomerSubscription`) com isolamento estrito multi-tenant.
- **REQ-05 (Propagação Multi-Nicho & Vitrines):** WHEN `ServicePackagesRail` renderizar pacotes em `_store.beleza`, `_store.servicos`, `_store.agendar` e demais vitrines, THE SYSTEM SHALL exibir capa real (quando existir), comparativo de preço original vs. combo, badge de assinatura mensal quando aplicável, e navegação direta para `/pacotes/$slug` com alvos táteis >= 44px (`h-11 min-h-11`).

## 3. Arquivos no Escopo
- `supabase/migrations/20270817000000_service_packages_combos_media_subscriptions.sql`
- `src/services/service-packages.functions.ts`
- `src/routes/_store.pacotes.$slug.tsx`
- `src/components/commerce/service-packages-rail.tsx`
- `src/routes/workspace.pacotes.index.tsx`
- `src/routes/_store.conta.pacotes.tsx`
- `src/routes/_store.agendar.index.tsx`
- `src/services/__tests__/service-packages-and-passes-end-to-end.test.ts`
- `docs/design/DECISIONS.md`
