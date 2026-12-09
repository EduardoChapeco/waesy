# SPEC-NEWS-PORTAL-DIGITAL-MAGAZINE — Portal de Notícias Completo, Revista Digital Mensal, Paywall e Templates no App Próprio

## 1. Contexto e Escopo
Unificação e completude ponta a ponta do ecossistema editorial Waesy:
1. Fechamento de lacunas da Redação (`/workspace/noticias`, `/workspace/noticias/novo`, edição de matéria existente, estágio editorial e paywall na UI, persistência de relatos cidadãos).
2. Módulo de **Revista Digital Mensal** (`magazine_issues`, `magazine_issue_articles`) integrado à publicação dupla (Portal + Revista).
3. **Paywall & Assinaturas de Leitores** (`news_subscription_plans`, `news_reader_subscriptions`) com bloqueio real server-side em `getArticleDetail` e no leitor da revista.
4. Templates **`news_portal`** (espelho do `WaesyNewsPortal` conectado a `news_articles`) e **`digital_magazine`** (Revista Digital com diagramação paginada, textura de papel, anúncios `EditorialAdSlot`, instalação PWA e cache offline) no **App Próprio** (`BrandedAppShell` e `BrandedAppWorkspaceEditor`).

## 2. Requisitos em Sintaxe EARS

### R1 — Redação Completa e Edição de Matérias
- **QUANDO** um usuário autenticado da loja acessa `/workspace/noticias/novo` ou abre a edição de uma matéria existente (`/workspace/noticias/$id` ou modo edição), **O SISTEMA DEVE** permitir definir `editorial_stage` (`em_apuracao`, `apurado`, `publicado`, `oculto`), `is_members_only`, seções, SEO/GEO e opcionalmente vincular a matéria a uma edição da revista mensal (`magazine_issue_articles`).
- **QUANDO** um usuário submete o formulário de edição de matéria existente, **O SISTEMA DEVE** persistir as alterações via `updateArticle` mantendo o `store_id` isolado.
- **QUANDO** um cidadão envia um relato local no `WaesyNewsPortal`, **O SISTEMA DEVE** persistir o relato via `submitCommunityNewsTip` na tabela de pautas comunitárias em vez de mantê-lo apenas em estado local.

### R2 — Revista Digital Mensal (Edições e Diagramação)
- **QUANDO** uma loja credenciada no Consórcio de Imprensa cria uma edição em `/workspace/noticias` (aba Revista), **O SISTEMA DEVE** registrar em `magazine_issues` (`store_id`, `edition_number`, `month`, `year`, `title`, `slug`, `cover_image_url`, `editorial_letter`, `is_subscribers_only`, `status`).
- **QUANDO** o editor adiciona matérias de `news_articles` a uma edição, **O SISTEMA DEVE** persistir em `magazine_issue_articles` com `section_name`, `sort_order` e `layout_variant` (`cover_story`, `double_spread`, `column`, `brief`, `photo_essay`), permitindo reordenar e remover sem duplicar a matéria original.
- **SE** uma edição estiver com `status = 'published'`, **O SISTEMA DEVE** exibi-la na banca do leitor da revista, no App Próprio (`digital_magazine` ou aba Revista) e na rota pública do portal.

### R3 — Leitor de Revista Real (Diagramação, Papel, Anúncios e Offline)
- **QUANDO** o leitor abre uma edição publicada da revista, **O SISTEMA DEVE** renderizar: Capa da Edição, Carta ao Leitor / Sumário interativo, páginas das matérias conforme `layout_variant` e páginas patrocinadas integradas ao `EditorialAdSlot`.
- **ENQUANTO** estiver em viewport desktop (`>= 840px`), **O SISTEMA DEVE** oferecer visualização em página dupla (spread) com sombra de lombada central e navegação por página; em viewport mobile (`< 600px`), página única com navegação tátil (`min-h-11`).
- **O SISTEMA DEVE** aplicar textura sutil de papel via tokens/CSS puro sem violar regras de Design Lint (DL-01..DL-32) e respeitando `prefers-reduced-motion`.
- **QUANDO** o leitor instala o App Próprio via `AppInstallDrawer`, **O SISTEMA DEVE** suportar manifest dinâmico (`/api/pwa/manifest.json`) e cache offline da edição publicada no `public/sw.js`.

### R4 — Templates `news_portal` e `digital_magazine` no App Próprio
- **O SISTEMA DEVE** expandir `BrandedAppTemplateId` e a constraint `store_pwa_configs_template_id_check` para incluir `news_portal` e `digital_magazine`.
- **QUANDO** `template_id` for `news_portal`, **O SISTEMA DEVE** carregar `news_articles` e `magazine_issues` da `store_id` no `getBrandedAppBundle` e renderizar o shell de portal de notícias (`WaesyNewsPortal` integrado ao tema e navegação do App Próprio, com aba opcional da Revista do Mês).
- **QUANDO** `template_id` for `digital_magazine`, **O SISTEMA DEVE** renderizar o App em formato Revista Digital (edição do mês em destaque, leitor paginado, banca de edições anteriores, assinatura e botão de instalar app).

### R5 — Paywall e Assinaturas de Leitores
- **QUANDO** uma loja cria planos em `news_subscription_plans`, **O SISTEMA DEVE** permitir que leitores assinem um plano criando um registro em `news_reader_subscriptions`.
- **QUANDO** `is_members_only = true` em uma matéria (`getArticleDetail`) ou `is_subscribers_only = true` em uma edição (`getMagazineIssueDetail`) e o usuário não possuir assinatura ativa para aquela `store_id` (nem for membro do workspace), **O SISTEMA DEVE** retornar `paywall_locked: true` omitindo o corpo integral do conteúdo no payload BFF e exibindo o card de assinatura/planos na UI.

## 3. Invariantes
- Nenhuma rota ou componente existente dos templates anteriores (`standard_catalog`, `tourism_cvc`, `delivery_ifood`, `events_sympla`, `services_agenda`, `ecommerce_retail`) pode ser quebrada.
- RLS estrita por `store_id` em todas as novas tabelas (`magazine_issues`, `magazine_issue_articles`, `news_subscription_plans`, `news_reader_subscriptions`).
- Conformidade total com Design Lint (`DL-01` a `DL-32`): zero cores hex literais em TSX, zero classes arbitrárias com colchetes, alvos táteis `>= 44px` (`h-11 min-h-11`), zero `!important`, zero card dentro de card.

## 4. Evidências de Verificação Esperadas
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `npm run lint:design` aprovado.
- `npm run check:bff` e `npm run check:types-ssot` aprovados.
- Testes automatizados Vitest cobrindo revista, paywall (positivo e negativo), redação e templates `news_portal` / `digital_magazine` no App Próprio.
