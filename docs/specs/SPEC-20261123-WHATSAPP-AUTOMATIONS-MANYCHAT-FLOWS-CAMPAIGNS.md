# SPEC-20261123 — WhatsApp Automações: Construtor de Templates ManyChat/Meta, Flow Builder Real & Campanhas Inteligentes

## 1. Escopo
Elevar `/workspace/whatsapp/automacoes` e o motor unificado (`whatsapp-hybrid-templates.ts`, `whatsapp-automation.functions.ts`, `whatsapp-automation-runtime.server.ts`, `chat-operations.functions.ts`, `whatsapp-outbound-adapters.server.ts`) para padrão ManyChat/Respond.io/SleekFlow sem duplicação de engines e com aderência total a `AGENTS.md` B.4, B.8 e B.9.

## 2. Requisitos em Sintaxe EARS
- **EARS-01 (Scroll & Design Silencioso):** A rota `/workspace/whatsapp/automacoes` DEVE rolar livremente sem `overflow-hidden` bloqueante, sem `<main>` aninhado e com `pb-32 pb-safe`, usando títulos curtos sem `&` (`Templates`, `Integrações de Fluxo`, `Novo Template`), zero subtítulos explicativos longos, zero `Waesy` no rodapé padrão (usando `store.name`), presets e variáveis dinâmicos via `niche-ssot.ts`, zero `<select>`/`<input type="checkbox">` crus, zero `DL-31` Containeritis e máximo 1 `<Button variant="default">` por superfície ativa.
- **EARS-02 (Construtor de Templates ManyChat / Meta Oficial):** O construtor DEVE suportar cabeçalho opcional (`none | text | image | video | document` com upload direto para Storage), corpo com variáveis dinâmicas por nicho, rodapé (padrão = nome real da empresa), até 3 botões tipados (`quick_reply | url | phone | pix_copy`), preview realista ao vivo substituindo todas as `{{variáveis}}` por dados de exemplo editáveis e persistência integral em `store_quick_answers`.
- **EARS-03 (Motor Híbrido Meta Oficial + Evolution/WaSender):** QUANDO a loja possuir instância `meta_cloud_api` ativa, O SISTEMA DEVE gerar payload oficial Meta (`HEADER`, `BODY`, `FOOTER`, `BUTTONS`), enviar para aprovação na Graph API (`/{waba_id}/message_templates`) e sincronizar status reais (`Rascunho`, `Em Análise`, `Aprovado`, `Rejeitado`). QUANDO usar `evolution_api` / `wasender_api`, O SISTEMA DEVE liberar uso imediato no `/atalho` do Chat, fluxos e campanhas renderizando mídia, variáveis, rodapé e botões nativamente.
- **EARS-04 (Flow Builder Real):** O runtime de fluxos DEVE executar todos os gatilhos (`whatsapp_inbound`, `new_lead`, `crm_stage_change`, `post_purchase`, `pre_boarding_d2`, `ticket_event`, `rfv_inactive`), todas as condições (`within_schedule`, `agent_online`, `rfv_stage`, `customer_tag`, `branch_condition`) e todas as ações (`send_text`/`send_template`, `send_buttons`, `send_list`, `ai_sdr_reply`, `send_proposal_png`, `assign_agent` via Round-Robin, `create_support_ticket`, `create_pipe_task`, `apply_tag`, `smart_delay`).
- **EARS-05 (Campanhas Inteligentes & Guardrails Anti-Ban):** As campanhas DEVEM segmentar por RFV, Tags, Origem e Última Compra (nunca disparando para todos quando o segmento retornar 0 contatos), escalonar `next_attempt_at` pela cadência msgs/min, adiar fora do expediente comercial quando habilitado, honrar e aplicar opt-out imediato (`SAIR`) em `whatsapp_contact_identities`, `leads_crm`, `customers_crm` e outbox pendente, e exibir métricas reais (`Enviados`, `Entregues`, `Lidos`, `Respondidos`, `Conversões`).

## 3. Arquivos Autorizados
- `supabase/migrations/20270703000000_whatsapp_templates_manychat_meta_and_campaigns.sql` (novo)
- `src/lib/niches/niche-ssot.ts`
- `src/lib/whatsapp-hybrid-templates.ts`
- `src/services/whatsapp-outbound-adapters.server.ts`
- `src/services/chat-operations.functions.ts`
- `src/services/whatsapp-automation.functions.ts`
- `src/services/whatsapp-automation-runtime.server.ts`
- `src/services/whatsapp-outbox.worker.ts`
- `src/services/whatsapp-provider-webhook.server.ts`
- `src/routes/api.webhooks.whatsapp.ts`
- `src/routes/workspace.whatsapp.automacoes.tsx`
- `src/services/__tests__/whatsapp-automations-manychat-campaigns.test.ts` (novo)

## 4. Prova Obrigatória (Exit Code 0)
- Vitest cobrindo substituição de variáveis + presets por nicho sem `"Waesy"` no rodapé, roteamento híbrido Meta vs Evolution, condições de fluxo (expediente/atendente/RFV/tag) e opt-out + segmentação + cadência em campanhas (`whatsapp-automations-manychat-campaigns`, `whatsapp-automation.contracts`, `whatsapp-fase2-homologation`, `waesy-core-turis-e2e`).
- `node scripts/design-lint.mjs --ratchet`
- `npm run typecheck` (`tsc --noEmit`)
- `npm run build`
