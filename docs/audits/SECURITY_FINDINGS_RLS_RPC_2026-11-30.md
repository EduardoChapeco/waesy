# Achados de segurança R3: RLS e funções SECURITY DEFINER (somente leitura)

Data: 2026-11-30 | Fonte: consultas SELECT ao catálogo do PRIMARY (`wlxapubsesiwtxzbuygt`) via Management API | Nenhuma alteração aplicada

## Resumo

| Verificação | Resultado |
|---|---|
| Tabelas `public` sem RLS habilitado | 0 |
| Políticas de escrita abertas (`WITH CHECK true`) para anon/public | 31, quase todas INSERT em formulários públicos |
| Funções `SECURITY DEFINER` executáveis por `anon` | 54 |
| Dessas, sem nenhuma checagem de identidade no corpo (`auth.uid()`, `has_workspace_role`, `is_store_*` etc.) | 42 (muitas são funções de trigger, sem risco direto) |

Causa raiz provável: as migrations fazem `REVOKE ALL ... FROM PUBLIC`, mas o Supabase concede EXECUTE a `anon` e `authenticated` por privilégio padrão. A revogação de PUBLIC não os atinge. Exemplo: `claim_ai_async_job` tem teste esperando `REVOKE ALL`, e no banco continua executável por `anon`.

## P0: funções de backend chamáveis por anônimo sem guarda

Qualquer visitante pode chamar via `/rest/v1/rpc/<nome>` com a chave anon pública.

| Função | Risco |
|---|---|
| `dispatch_copilot_cron(p_endpoint, p_app_url, p_cron_token)` | Dispara chamadas HTTP a partir do banco com parâmetros controlados pelo chamador |
| `get_whatsapp_operations_metrics(p_store_id)` | Vazamento de métricas entre tenants |
| `match_copilot_semantic_memory(..., filter_profile_id)` | Leitura de memória semântica de outro perfil |
| `get_next_commercial_invoice_number(p_store_id, p_doc_type)` | Consome numeração fiscal de qualquer loja |
| `finalize_ai_async_job`, `claim_ai_async_job`, `retry_ai_async_job`, `request_cancel_ai_async_job` | Manipula jobs de IA de outros usuários (`p_user_id` informado pelo chamador) |
| `increment_ticket_sold`, `decrement_ticket_sold`, `increment_lot_sold_count` | Adultera estoque e vendas de ingressos |
| `close_due_card_invoices`, `enqueue_due_recurring_billing`, `claim_crawl_queue_batch` | Operações de cron e faturamento |
| `reserve_resource_15min_atomic(..., p_user_id)` | Reserva em nome de outro usuário |
| `log_security_attack_incident`, `record_*`, `ingest_telemetry_batch` | Forjar ou inundar logs e telemetria |

## P1: políticas de INSERT aberto que merecem revisão

`system_audit_logs`, `forensic_audit_events` (forjar trilha de auditoria), `legal_terms_acceptances` (forjar aceite legal), `reputation_interactions` (nome diz "membros autorizados", política é `true`), `store_reputation_claims`, `mobility_requests` (vs invariante B.24 de dívida por CPF).

Os demais INSERTs abertos (waitlists, leads, telemetria, candidaturas, cotações) parecem formulários públicos intencionais, mas precisam de limite de taxa e validação no servidor.

## Correção proposta (não aplicada)

1. Nova migration `REVOKE EXECUTE ... FROM anon, authenticated` (e PUBLIC) nas funções de backend, com `GRANT EXECUTE ... TO service_role`, e `ALTER DEFAULT PRIVILEGES` para não repetir o problema.
2. Antes disso, confirmar para cada função se o chamador em `src/services/*` usa o client de service role. Exemplos que usam variável `supabase` precisam de verificação (`event-tickets`, `payment`, `events`, `news`, `cart`).
3. Adicionar guarda de identidade e tenant dentro de `get_whatsapp_operations_metrics`, `match_copilot_semantic_memory` e `reserve_resource_15min_atomic`, que hoje confiam em parâmetros do chamador.
4. Teste de regressão: `anon` e `authenticated` devem falhar ao chamar cada função; `service_role` deve funcionar.
5. Trocar `with check (true)` por restrições nas tabelas de auditoria e aceite legal.

## Bloqueio

Isto é falha P0 de RLS/privilégios (AGENTS.md B.10 item 4). A aplicação no banco remoto exige decisão do responsável.

## P0 adicional: segredos embutidos no worker pelo build

`scripts/wrap-worker.js` (linhas 13 a 70) lê `.env.secrets` e grava em `dist/_worker.js/index.js` um `fallbackEnv` com `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_OFFLOAD_SERVICE_ROLE_KEY`, `SUPABASE_ARCHIVE_SERVICE_ROLE_KEY`, `VAULT_MASTER_KEY` (que usa a service role como fallback), `EVOLUTION_API_KEY` e `WHATSAPP_WORKER_TOKEN`. O deploy `441e36ba` publicou esse arquivo no Cloudflare Pages.

- O `_worker.js` do Pages não é servido como asset estático, mas os segredos ficam em texto claro no artefato de deploy, e o `dist/` fica no disco.
- O ambiente do Pages tem prioridade em runtime, então o fallback só vale quando a variável não existe lá.
- Os 17 secrets enviados ao Pages NÃO incluem `VAULT_MASTER_KEY`, `EVOLUTION_API_KEY`, `EVOLUTION_API_URL` nem `WHATSAPP_WORKER_TOKEN`. Hoje o runtime pode depender do valor embutido.
- Remover o embutimento sem antes cadastrar essas variáveis no Pages quebraria WhatsApp e o cofre de credenciais. Se `VAULT_MASTER_KEY` hoje é igual à service role, trocá-la exige re-cifrar os dados do cofre.

Ação proposta (exige decisão do responsável): cadastrar as 4 variáveis no Pages, depois remover as chaves secretas do `fallbackEnv` (manter apenas URL e anon key), e avaliar rotação das chaves já publicadas.
