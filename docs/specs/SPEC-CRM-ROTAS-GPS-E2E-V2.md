# SPEC-CRM-ROTAS-GPS-E2E-V2.md

## 1. Contexto e Diagnóstico
Auditoria completa do módulo **Rotas GPS** (`/workspace/crm` -> aba `rotas` -> `FieldRoutesView` + `b2b-portfolio-routes.functions.ts`) identificou:
- Impossibilidade de criar rotas, selecionar clientes do CRM ou adicionar clientes/reuniões externas avulsas.
- `sales_route_stops.customer_id` exigia `NOT NULL REFERENCES profiles(id)`, bloqueando clientes de `customers_crm` e clientes externos.
- Ausência de fluxo para justificar não-visita ou registrar atendimento remoto (`whatsapp`, `site`, `telefone`, `reagendado`, `nao_visitado`) e propagar para a carteira Dia a Dia (`seller_portfolio_assignments`).
- Coordenadas hardcoded falsas no mapa quando `lat`/`lng` eram nulos e ausência de ferramenta para pinar/capturar localização real.
- Desvios visuais (cores `emerald-*`, `truncate` em nomes, ausência de skeleton/ErrorState/EmptyState canônicos).

## 2. Requisitos em Sintaxe EARS
- **[EARS-1] (Ubíquo — Destinos Híbridos):** O sistema deverá suportar paradas de rota vinculadas a `customers_crm`, `profiles` ou clientes/reuniões externas (`external_name`, `external_phone`, `address`, `lat`, `lng`).
- **[EARS-2] (Event-Driven — Planejamento de Rota):** Quando o usuário adicionar uma parada ou criar uma rota para um dia da semana (Seg–Sáb), o sistema deverá persistir em `sales_routes` e `sales_route_stops`, permitindo reordenar e remover paradas.
- **[EARS-3] (Event-Driven — Atendimento Remoto & Justificativa com Propagação):** Quando o usuário marcar uma parada como atendida via `whatsapp`, `site`, `telefone` ou justificar `nao_visitado`/`reagendado`, o sistema deverá persistir `attention_channel`, `skip_reason`, `resolution_notes` e `resolved_at`, propagando `last_visit_at` e `notes` para `seller_portfolio_assignments`.
- **[EARS-4] (Event-Driven — Check-in GPS Multi-Nicho):** Quando o usuário confirmar check-in presencial com GPS, o sistema deverá validar geofence Haversine (200m) quando houver coordenadas da parada, registrar em `sales_visit_logs` (inclusive para `crm_customer_id` ou `external_name`) e concluir a parada.
- **[EARS-5] (Visual & Mapa):** O mapa tático deverá exibir apenas paradas com coordenadas reais e permitir capturar GPS atual ou clicar no mapa para definir coordenadas da parada.
- **[EARS-6] (Bidirecionalidade Dia a Dia ⇄ Rotas GPS):** O usuário deverá poder enviar um cliente diretamente da fila Dia a Dia para a rota do dia e importar em lote os clientes agendados no Dia a Dia para as paradas da rota sem duplicidades.
