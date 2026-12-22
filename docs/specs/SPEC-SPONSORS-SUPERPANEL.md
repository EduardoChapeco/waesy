# SPEC-SPONSORS-SUPERPANEL — Super Painel Recursivo de Patrocinadores e ROI

Data: 2026-12-21
Status: Aprovada para execução
Rota Principal: `src/routes/workspace.marketing.patrocinadores.tsx`
Relatório Público: `src/routes/_store.patrocinador.$token.tsx`

## 1. Diagnóstico do Estado Atual

O módulo de patrocinadores já possui infraestrutura avançada no banco e em `src/services/news.functions.ts`, porém subutilizada na interface atual:

| Camada | Existe hoje | Lacuna encontrada |
|---|---|---|
| Banco (`sponsors`) | `placement_mode`, `allowed_placements`, `target_cities`, `target_categories`, `creatives_by_placement`, `starts_at`, `ends_at`, `max_impressions_quota`, `max_clicks_quota`, `priority_weight`, `public_report_token`, `views_count`, `clicks_count` | Faltam dados cadastrais completos (razão social, CNPJ, contato, WhatsApp, e-mail, categoria, observações), dados comerciais de ROI (valor investido, modelo de cobrança, ciclo, status contratual, leads/conversões manuais ou atribuídos, visibilidade financeira no link mágico) e tabela normalizada de múltiplos criativos por patrocinador |
| Banco (`sponsor_placements`) | Vínculo entre patrocinador, matéria e tipo de placement | Sem UI de gestão de veiculações e matérias exclusivas |
| Banco (`sponsor_ad_events` / `ad_telemetry_events`) | Telemetria IAB (`ad_loaded`, `viewable_impression`, `click`, `view_duration`), `placement_zone`, `article_id`, `viewer_city`, `device_type` | UI exibe apenas `views_count` e `clicks_count` agregados; sem breakdown por canal, dispositivo, cidade, matéria ou período; sem cálculo de CPM, CPC, CPL e ROI |
| UI (`workspace.marketing.patrocinadores.tsx`) | Modal simples com 9 campos básicos e grid de cards | Sem busca, filtros, visão em tabela, KPIs executivos, múltiplos banners por canal, gestão de canais/zonas, segmentação, vigência, quotas, peso de rotação, contrato ou dossiê recursivo de ROI |
| UI (`_store.patrocinador.$token.tsx`) | Relatório público com 4 KPIs, 1 criativo e lista diária | Não exibe múltiplos criativos ativos, breakdown por canal/zona ou progresso de quota contratada |

## 2. Requisitos em Sintaxe EARS

- **REQ-01 (Cadastro Completo):** QUANDO o gestor criar ou editar um patrocinador, o sistema DEVE permitir informar dados cadastrais (nome, razão social, CNPJ/CPF, categoria, responsável, e-mail, WhatsApp, site, descrição, observações internas, status ativo/pausado, tier), dados comerciais (valor investido, modelo comercial, ciclo, início/fim de vigência, quotas de impressões/cliques, meta de leads) e vínculo opcional com loja parceira (`sponsor_store_id`).
- **REQ-02 (Múltiplos Criativos e Materiais):** QUANDO o gestor acessar a aba de Materiais no dossiê do patrocinador, o sistema DEVE permitir cadastrar, editar, ativar/pausar e excluir múltiplos criativos (imagem 16:9, 1:1, 9:16 ou vídeo MP4/WebM), com título/headline, texto de CTA, link de destino, UTM automática e zona de exibição alvo.
- **REQ-03 (Canais e Veiculações):** QUANDO o gestor configurar veiculações, o sistema DEVE permitir alternar entre rotação em todas as zonas (`all`) ou seleção específica (`specific`) entre as zonas canônicas da Rede Display, definir peso de prioridade (1-100), cidades-alvo, editorias-alvo e visualizar matérias/placements onde o patrocinador aparece.
- **REQ-04 (Telemetria e ROI Consolidado):** QUANDO o gestor abrir o Super Painel ou o dossiê de um patrocinador, o sistema DEVE calcular e exibir KPIs reais consolidados a partir de `sponsor_ad_events` e `ad_telemetry_events`: impressões, visualizações IAB, taxa de viewability, cliques, CTR, tempo total de atenção, consumo de quota, CPM real, CPC real, breakdown por zona, dispositivo, cidade e série diária.
- **REQ-05 (Isolamento Multi-Tenant Zero-Trust):** QUANDO qualquer Server Function de `src/services/sponsors.functions.ts` for executada, ela DEVE validar `identity.store_id` via `getServerIdentity()` e restringir leitura/escrita exclusivamente ao tenant autenticado.
- **REQ-06 (Compatibilidade Retroativa):** QUANDO novos criativos forem salvos ou atualizados, o sistema DEVE sincronizar `sponsors.creatives_by_placement` (e campos de fallback `banner_url`/`video_url`/`cta_label`) para garantir funcionamento imediato no `EditorialAdSlot` e `resolveEditorialAdPlacementsFn`.
- **REQ-07 (Relatório Público Auditado):** QUANDO um patrocinador acessar `/patrocinador/$token`, o sistema DEVE exibir os múltiplos criativos ativos, distribuição de performance por canal/zona, progresso de quota contratada (quando configurada) e histórico diário de entregas.

## 3. Arquivos do Escopo

- `supabase/migrations/20270920000000_sponsors_superpanel_creatives_roi.sql` (nova)
- `src/services/sponsors.functions.ts` (novo BFF dedicado)
- `src/lib/sponsors/sponsor-constants.ts` (constantes de zonas, tiers, modelos comerciais e formatadores de ROI)
- `src/components/marketing/sponsors/SponsorFormDialog.tsx` (modal completo em abas)
- `src/components/marketing/sponsors/SponsorDossierSheet.tsx` (Super Painel recursivo com 5 abas)
- `src/routes/workspace.marketing.patrocinadores.tsx` (listagem com KPIs, filtros, modo Cards/Tabela e integração ao dossiê)
- `src/routes/_store.patrocinador.$token.tsx` (relatório público enriquecido com múltiplos criativos e breakdown por canal)
- `src/services/news.functions.ts` (estender `PublicSponsorReportDTO` e `getPublicSponsorReport` de forma cirúrgica para retornar `byZone`, `creatives`, `byDevice` e progresso de quota)

## 4. Invariantes e Gates

- Zero cores hex/rgb/hsl literais em componentes (somente tokens semânticos Tailwind).
- Zero classes com valores arbitrários entre colchetes.
- Zero `!important`.
- Alvos táteis móveis com mínimo `h-11` (44px) e anel `:focus-visible`.
- Estados completos: carregamento, vazio honesto (zero fallbacks sintéticos), erro e dados.
- `npm run typecheck` e `node scripts/design-lint.mjs --ratchet` sem regressões.
