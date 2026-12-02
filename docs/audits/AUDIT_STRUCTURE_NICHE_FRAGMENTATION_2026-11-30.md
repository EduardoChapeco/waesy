# Auditoria estrutural: duplicação, fragmentação por nicho e peso (somente leitura)

Data: 2026-11-30 | Branch: release/prod-20261113-fullpage-chat-copilot | Código alterado por esta auditoria: nenhum

## Método e limites

Heurísticas estáticas sobre `src/` e `supabase/functions/` (3.173 arquivos TS/TSX/SQL), mais os guards existentes (`check:duplication`, `check:deadcode`). Cada achado é **candidato**, não veredito: nada aqui autoriza remoção. Antes de mexer em qualquer item é preciso provar uso zero, incluindo chamadas dinâmicas, registries, RPC, triggers SQL, Edge Functions e cron.

## Achados ranqueados

| # | Sev | Achado | Evidência | Ação proposta (exige spec) |
|---|---|---|---|---|
| 1 | P1 | Worker acima do teto de bundle | `dist/_worker.js/index.js` = 24,73 MB (teto 24,5); gate local bloqueia | Medir contribuição por módulo com sourcemap/analyzer; mover handlers verticais pesados para import dinâmico por nicho |
| 2 | P1 | Duas camadas de primitivas de UI | `components/ui/{button,badge,input,tabs,squircle-card}` têm 582 a 985 imports; `design-system/primitives/*` têm 0 (card: 2). Conteúdo diferente (ex.: card 125 vs 623 linhas) | Decidir SSOT. Migrar por onda ou aposentar a camada sem uso. Proibido apagar sem decisão |
| 3 | P1 | 515 de 2.711 server functions sem referência fora do próprio arquivo | Concentração: `vertical-ai-modules` 16, `chat-commerce` 13, `builder` 11, `cms` 11, `central-knowledge` 10, `travel-continuous-flow` 10, `affiliates`/`master-catalog`/`mobility`/`nexus-operations`/`store` 9 | Classificar cada uma: usada por registry/MCP/cron/webhook (manter) vs realmente morta (candidata). Cobrir com teste antes |
| 4 | P2 | 88 de 586 tabelas sem referência textual no código | Grupos por nicho: turismo (`travel_sales`, `travel_budgets`, `travel_group_tours`, `bus_*`, `boarding_*`, `trip_rooming_list`), RH (`hr_*`), IA (`ai_squad_*`, `ai_skill_*`), reputação, simlab, RMA, mobilidade (`mobility_stops`, `mobility_offers_negotiations`) | Verificar uso por RPC, trigger, view, Edge Function e SQL antes de classificar. Tabela sem dado e sem referência vira candidata a migration de arquivamento, nunca DROP direto |
| 5 | P2 | 16 arquivos órfãos + 9 entradas obsoletas no ledger | `ProspectingCsvCampaignPanel`, `TransferTicketDialog`, `pwa/*`, `Studio*Picker`, `business-segments.ts` etc. | Confirmar se são superfícies planejadas por nicho; religar ou registrar como intencional |
| 6 | P2 | Colisões de nome entre módulos | `registry.ts` x4, `types.ts` x6, `utils.ts` x2, `product-grid.tsx` x2, `field.tsx` x2, `adapters.ts` x2, `infotravel.ts` x2 | Não são cópias exatas (guard reporta 0). Renomear por escopo de nicho reduz risco de import errado |
| 7 | P3 | Escape HTML duplicado | `lib/builder/builder-artifact-router.ts` declara o que `lib/sanitize.ts` já possui | Importar do dono |
| 8 | P3 | Arquivos monolíticos | `TourismPipeCardDossier` 410 KB, `_store.conta.classificados.novo` 399 KB, `AtendimentoChatWorkspace` 364 KB, `chat.functions` 317 KB, `crm.functions` 247 KB | Fatiar por responsabilidade mantendo comportamento; também reduz custo de build e de memória |

## Fragmentação por nicho (peso por domínio, KB de fonte)

Turismo (`components/tourism` 2.986 + `lib/tourism` 544 + `lib/travel` 418), commerce 1.823, chat 1.322 + atendimento 456, classificados 1.215 + `lib/classifieds` 372, builder 1.166 + `lib/builder` 577, admin 989.

Observação: o turismo está espalhado em `components/tourism`, `components/commerce/travel`, `lib/tourism`, `lib/travel`, `services/travel-*` e `services/infotravel.ts`. A divisão por nicho existe, mas sem fronteira única.

## Pontos já saudáveis

- `check:duplication`: 0 duplicidades de campo canônico em 3.026 arquivos.
- `check:deadcode`: 0 duplicações exatas.
- Migrations: 691 locais, aplicadas nos 3 projetos Supabase.

## Próximos passos propostos (cada um com spec EARS própria)

1. Onda 0: medir contribuição de bundle por módulo (resolve P1 #1 sem mudar comportamento).
2. Onda 1: decisão sobre SSOT de primitivas (P1 #2).
3. Onda 2: classificação das 515 server functions e das 88 tabelas, com prova de uso.
4. Onda 3: fronteira de módulo do turismo, depois classificados/marketplace, atendimento/chat e mobilidade.

## Pendências de entrega anteriores

- Typecheck e `npm test` não concluídos no deploy de 2026-11-30.
- Correções em 2 migrations e 2 arquivos TS sem commit.
