# SPEC-20261128-EDITORIAL-CALENDAR-STUDIO-MULTICHANNEL

## 1. Contexto e Objetivo
Evoluir o Calendário Editorial (`/workspace/cms/calendario`) de um agendador básico para uma central de produção, aprovação e publicação multicanal nível mLabs/Buffer, 100% integrada ao ecossistema Waesy (Estúdio Criativo, Brand DNA, Catálogo, WhatsApp Automations e Tarefas Pipe), sem dados sintéticos ou mocks.

## 2. Requisitos em Sintaxe EARS

- **R1 (Zero Fake & Navegação Canônica):**
  - WHEN uma loja nova ou sem agendamentos consulta `listScheduledPosts`, THE SYSTEM SHALL retornar `[]` filtrado estritamente por `store_id`, sem itens hardcoded (`Sunset Sessions`, `Drop Limitado`).
  - THE SYSTEM SHALL manter `/workspace/cms/calendario` mapeado no Supermódulo **Vitrine & Marca** (`GROUP_TURISMO_MARKETING` e `GROUP_MARKETING_VITRINE`) em `src/lib/workspace-navigation.ts` sob o rótulo canônico `"Calendário Editorial"` para que a sidebar permaneça ativa e visível em todos os nichos.

- **R2 (Calendário Visual Interativo, Kanban & Datas Sazonais):**
  - THE SYSTEM SHALL oferecer 4 visões sincronizadas sobre os mesmos dados reais: **Grade Mensal**, **Grade Semanal**, **Pipeline Kanban** (`Ideia`, `Em Produção`, `Aguardando Aprovação`, `Agendado`, `Publicado`) e **Lista / Fila de Disparos**.
  - WHEN o usuário arrasta (drag-and-drop) ou aciona reagendamento rápido de uma publicação para outro dia ou coluna Kanban, THE SYSTEM SHALL persistir a nova data (`reschedulePost`) ou estágio (`updateEditorialPostStage`) no Supabase filtrando por `store_id`.
  - WHEN o usuário visualiza um mês ou semana, THE SYSTEM SHALL destacar datas sazonais brasileiras e oportunidades do nicho ativo (`src/lib/editorial/editorial-domain.ts`) com ação de 1 clique para abrir o editor pré-preenchido com data, título e contexto sazonal.

- **R3 (Editor de Conteúdo Multicanal, Mídia, Estúdio & Brand DNA):**
  - THE SYSTEM SHALL permitir multi-seleção de canais de destino: `instagram_feed`, `instagram_reels`, `instagram_stories`, `whatsapp_campaign`, `whatsapp_status`, `app_vitrine`, `google_business` e `email_marketing`.
  - THE SYSTEM SHALL suportar upload multi-arquivo (imagem única, carrossel ordenável, vídeo/reel) para Supabase Storage (`store-assets`), importação de projetos salvos do Estúdio Criativo (`studio_projects`), geração inline de flyer promocional (`TravelPromoFlyerModal`) e vínculo com itens reais do catálogo (`products`/`classifieds`/`destinations`).
  - WHEN o usuário aciona `"Gerar com Brand DNA"`, THE SYSTEM SHALL consultar `brand_dna_profiles` da loja (`archetype`, `tone_of_voice`, `tone_rules`, `do_words`, `forbidden_words`, `content_pillars`), acionar o gateway de IA (`executeUnifiedAiCall`) ou composição estruturada estrita de Brand DNA em fallback explícito, respeitando `do_words` e eliminando `forbidden_words`.
  - THE SYSTEM SHALL renderizar preview ao vivo fiel alternando entre **Instagram**, **WhatsApp**, **App Oficial**, **Google** e **E-mail**.

- **R4 (Fluxo de Aprovação, UTM, Tarefa no Pipe & WhatsApp Campaign Sync):**
  - THE SYSTEM SHALL suportar os status reais `draft`, `pending_approval`, `scheduled`, `published`, `failed` e `cancelled`, permitindo que gestores aprovem (`pending_approval -> scheduled`) ou solicitem ajuste (`pending_approval -> in_production/draft`) com comentário persistido em `approval_comment` e `approval_history`.
  - THE SYSTEM SHALL permitir vínculo com campanha/UTM (`campaign_name`, `target_url`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`), geração de URL rastreável, criação de tarefa vinculada em `workspace_tasks` (`createEditorialPipeTask`) e sincronização opcional de campanha em `whatsapp_campaigns` (`syncEditorialPostToWhatsAppCampaign`).

- **R5 (Persistência Retrocompatível & Blindagem RLS):**
  - THE SYSTEM SHALL criar a tabela `public.editorial_calendar_posts` em migração SQL 100% idempotente (`IF NOT EXISTS`) com `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY` e política multi-tenant baseada em `workspace_members` + `(SELECT auth.uid())`.
  - IF o ambiente remoto ainda não tiver aplicado a migração `editorial_calendar_posts`, THE SYSTEM SHALL operar de modo retrocompatível sobre `public.events` preservando todos os campos estruturados sem erro de runtime.

## 3. Escopo de Arquivos
- `docs/specs/SPEC-20261128-EDITORIAL-CALENDAR-STUDIO-MULTICHANNEL.md`
- `supabase/migrations/20270706000000_editorial_calendar_multichannel_and_approval.sql`
- `src/lib/editorial/editorial-domain.ts`
- `src/lib/workspace-navigation.ts`
- `src/services/editorial.functions.ts`
- `src/components/editorial/editorial-channel-preview.tsx`
- `src/components/editorial/editorial-composer-dialog.tsx`
- `src/components/editorial/editorial-kanban-board.tsx`
- `src/routes/workspace.cms.calendario.tsx`
- `src/services/__tests__/editorial-orphans-and-marketing-audit.test.ts`
- `docs/design/DECISIONS.md`

## 4. Critérios de Aceite e Evidências
- Testes Vitest validando: `[]` para loja nova, CRUD + reagendamento + drag-and-drop/estágio Kanban, multi-canal, aprovação/ajuste com comentário, UTM/campanha, Brand DNA (respeito a `do_words` e remoção de `forbidden_words`), vínculo com tarefa Pipe e isolamento estrito `store_id`.
- Exit Code `0` em `node scripts/design-lint.mjs --ratchet`, `tsc --noEmit`, `vitest run` e `npm.cmd run build`.
