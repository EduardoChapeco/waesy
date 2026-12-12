# SPEC-20261127-ORPHAN-ROUTES-FALLBACK-SWEEPER-CMS-MARKETING

## Status
Aprovada para execução imediata — 2026-11-27 (`DEC-578`)

## Escopo Delimitado
- `src/lib/workspace-navigation.ts`
- `src/services/editorial.functions.ts`
- `src/services/banner.functions.ts`
- `src/routes/workspace.cms.calendario.tsx`
- `src/routes/workspace.cms.bio.tsx`
- `src/routes/workspace.marketing.banners.tsx`
- `src/routes/workspace.marketing.encartes.tsx`
- `src/routes/workspace.marketing.social.tsx`
- `src/routes/workspace.marketing.stories.tsx`
- `src/routes/workspace.marketing.swot.tsx`
- `src/routes/workspace.marketing.canvas-bmc.tsx`
- `src/routes/workspace.marketing.publicacoes.tsx`
- `src/services/__tests__/editorial-orphans-and-marketing-audit.test.ts`
- `docs/design/DECISIONS.md`

## Requisitos EARS

### R1 — Cobertura 100% de Rotas `workspace.*` (Zero Órfãs)
- **UBIQUITOUS**: 100% das rotas ativas em `src/routes/workspace.*.tsx` (incluindo `workspace.cms.*`, `workspace.marketing.*`, `workspace.inteligencia.*`, `workspace.configuracoes.*`, `workspace.turismo.*`) DEVEM estar mapeadas em seu supermódulo correspondente em `src/lib/workspace-navigation.ts` (ou formalmente classificadas em `WORKSPACE_REDIRECT_COMPAT_ROUTES` / `ADMIN_MASTER_ISOLATED_ROUTES` / subrotas `/novo` e `$id` cobertas pelo prefixo do supermódulo pai), impedindo desaparecimento da sidebar ou rotas 404.

### R2 — Erradicação Total de Mocks, Fallbacks Silenciosos e Vazamento Multi-Tenant (`fallback-sweeper`)
- **WHEN** `listScheduledPosts` / `_listScheduledPostsForStore` for chamada para uma empresa sem agendamentos reais no Supabase, **THE SYSTEM SHALL** retornar `[]` (zero itens fake hardcoded como `"Flyer Oficial: Sunset Sessions no Rooftop"` ou `"Lançamento Coleção Drop Limitado (50 un)"`), renderizando Empty State honesto e acionável (`"Nenhuma publicação agendada"` + `"Agendar Publicação"`).
- **UBIQUITOUS**: A gestão de banners do workspace (`workspace.marketing.banners.tsx`) DEVE consultar exclusivamente `listStoreBanners` autenticado e filtrado por `identity.store_id` (exibindo ativos e pausados apenas da empresa ativa), proibindo vazamento cross-tenant via `listActiveBanners` anônimo.
- **UBIQUITOUS**: Submódulos de Marketing e CMS (`social`, `stories`, `banners`, `encartes`, `swot`, `canvas-bmc`, `publicacoes`, `bio`) NÃO DEVEM conter strings/valores fake de demonstração (`"Item de demonstração"`, `"Preço de exemplo"`, `"Minha Loja"`, `"Waesy Loja"`, `"https://usewaesy.com"`, `"Oferta Especial Exclusiva"` hardcoded) e DEVEM exibir `<ErrorState>` em falhas reais de carregamento.

### R3 — Calendário Editorial Funcional & Nichado (`workspace.cms.calendario.tsx`)
- **UBIQUITOUS**: O Calendário Editorial DEVE oferecer visões reais **Mensal**, **Semanal** e **Lista**, criação/edição/reagendamento/exclusão persistidos no Supabase por `store_id`, tipos editoriais adaptados ao nicho via `resolveUnifiedNicheId` (`niche-ssot.ts`), upload de mídia real, seleção de canal de destino (`Vitrine / App`, `Redes Sociais`, `WhatsApp`, `Todos`) e conexão direta com **Estúdio Criativo** (`/workspace/estudio`), **Publicações / Social** (`/workspace/marketing/publicacoes`, `/workspace/marketing/social`) e **WhatsApp** (`/workspace/whatsapp/automacoes`), com controles padronizados via `<Button>` (`rounded-lg`, `h-11`, `:focus-visible:ring-2`) e no máximo 1 CTA primário.

## Critérios de Aceite
- Tabela final `Rota Órfã / Arquivo | Supermódulo Destino | Mock/Fake Removido | Status`.
- Teste Vitest validando `listScheduledPosts` retornando `[]` para loja nova, isolamento `store_id` em `listStoreBanners` e cobertura 100% das rotas `workspace.*`.
- Exit Code 0 em `design-lint --ratchet`, `audit-interactive-buttons`, `check-type-duplications`, `vitest`, `tsc --noEmit` e `npm run build`.
