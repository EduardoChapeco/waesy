# SPEC-BRANDED-APP-REFACTOR — Padronização, Nichamento e Isolamento do App Próprio (`/app/:slug`)

## 1. Objetivo
Reestruturar o ecossistema do **App Próprio da Empresa** (`BrandedApp`) para operar com isolamento estrito por tenant (`store_id`), semântica 100% adaptada ao nicho do negócio, Chat Direto em overlay estilo WhatsApp (sem menu Noor), Lista de Módulos estilo "Minha Conta" mobile, aba/visão de **Meu Perfil & Documentos**, abas de **Empregos/Vagas** e **Notícias/Blogposts**, suporte universal a seções configuráveis em qualquer aba e **Modo Corporativo** restrito a empresas homologadas.

## 2. Requisitos em Sintaxe EARS

- **REQ-01 (Isolamento Zero-Trust de Tenant & Links):**
  Quando o usuário navegar em qualquer superfície de `/app/:slug` ou domínio próprio da empresa, o sistema NÃO DEVE renderizar links para rotas globais da Waesy (`/checkout`, `/workspace`, `/conta`, `/_store`), mantendo toda navegação, carrinho, checkout e autenticação restritos ao escopo do aplicativo da empresa.
- **REQ-02 (Chat Direto Estilo WhatsApp):**
  Quando o cliente tocar no botão dedicado de **Chat** no cabeçalho ou barra de ação do App Próprio, o sistema DEVE abrir uma conversa direta em tela cheia / drawer dedicado estilo WhatsApp (`AppDirectChatDrawer`), isolada ao `storeId` ativo e sem exibir o menu Noor ou conversas de outras empresas.
- **REQ-03 (Semântica & Terminologia por Nicho):**
  Enquanto o App Próprio renderiza abas, títulos, catálogos e módulos da área do cliente, o sistema DEVE adaptar dinamicamente rótulos, ícones e grupos de acordo com o `template_id` e `primary_niche_id` da loja (ex.: Turismo exibe *Minhas Viagens*, *Meus Roteiros*, *Meus Orçamentos*, *Vouchers*; Delivery exibe *Cardápio*, *Meus Pedidos*; Serviços exibe *Serviços*, *Meus Agendamentos*; Eventos exibe *Eventos*, *Meus Ingressos*).
- **REQ-04 (Minha Conta em Lista Modular + Meu Perfil & Documentos):**
  Quando o usuário acessar a aba `client_portal` (`Minha Conta`), o sistema DEVE apresentar uma lista organizada de módulos habilitados para o nicho daquela empresa (com contadores reais) e incluir o módulo **Meu Perfil & Documentos** permitindo visualizar/atualizar dados cadastrais e enviar documentos dentro do próprio app.
- **REQ-05 (Abas de Vagas, Notícias/Blog e Seções por Aba):**
  O Studio (`BrandedAppWorkspaceEditor`) e o Runtime (`BrandedAppShell`) DEVEM suportar abas nativas de `jobs` (Vagas/Empregos), `news` (Notícias/Blogposts) e `profile` (Meu Perfil), além de permitir ativar/desativar e renderizar `AppSectionsRenderer` em **qualquer aba** por `tab_id`.
- **REQ-06 (Modo Corporativo Restrito a Empresas):**
  Quando a aba `corporate` estiver habilitada (exclusiva para agências com `enableCorporateTravel` e capability corporativa aprovada, ex.: Excelência Tour), o sistema DEVE exigir autenticação e vínculo empresarial ativo (`corporate_travel_accounts` aprovado para a agência) antes de liberar o portal de viagens corporativas, exibindo fluxo de solicitação de vínculo/login corporativo caso não esteja vinculado.

## 3. Arquivos no Escopo
- `src/types/branded-app.ts`
- `src/lib/branded-app-niche-taxonomy.ts` (novo SSOT de terminologia e módulos por nicho)
- `src/services/branded-app.functions.ts`
- `src/services/branded-app-portal-actions.functions.ts`
- `src/components/branded-app/app-direct-chat-drawer.tsx` (novo)
- `src/components/branded-app/app-profile-documents-view.tsx` (novo)
- `src/components/branded-app/app-client-portal-tab.tsx`
- `src/components/branded-app/app-sections-renderer.tsx`
- `src/components/branded-app/branded-app-shell.tsx`
- `src/components/branded-app/branded-app-workspace-editor.tsx`

## 4. Critérios de Aceite & Evidências
- Zero links para `/checkout`, `/workspace` ou `/conta` na árvore pública de `src/components/branded-app/` (exceto `branded-app-workspace-editor.tsx` que é o editor administrativo no Workspace).
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
