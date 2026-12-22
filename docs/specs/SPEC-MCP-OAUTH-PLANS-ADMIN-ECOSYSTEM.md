# SPEC-MCP-OAUTH-PLANS-ADMIN-ECOSYSTEM

## Objetivo
Evoluir o ecossistema MCP da plataforma Waesy para uma arquitetura Zero-Trust de 3 planos isolados:
1. **Tenant MCP Server** (`/api/mcp/v1/tools/call` + OAuth 2.1 `aud: "waesy-mcp-tenant"`): estritamente isolado por tenant (`store_id`), governado por plano (`mcp_plan_policies`), módulos contratados, overrides (`mcp_store_overrides`), cotas diárias (`mcp_usage_daily`), escopos granulares e HITL.
2. **Admin Master MCP Server** (`/api/mcp/admin/v1` + OAuth 2.1 `aud: "waesy-mcp-admin"`): fisicamente separado, fail-closed no handshake (`403` imediato para qualquer não-admin), com ferramentas exclusivas de governança global e travas HITL para mutações críticas.
3. **Internal Agent MCP Bus** (`executeInternalAgentMcpTool` em `mcp-server.functions.ts`): ponto único para Copilot, SDR, Squads e Crons respeitando políticas de plano, escopos mínimos, HITL e telemetria.

## Requisitos (EARS)
1. **Quando** qualquer cliente chamar `/api/mcp/v1/tools/call` com token OAuth (`aud: "waesy-mcp-tenant"`), o sistema **deve** travar `storeId` no `store_id` vinculado ao token e rejeitar com `403 Forbidden` qualquer tentativa de acessar outro `storeId`.
2. **Quando** uma loja executar uma ferramenta MCP (externa ou via agente interno), o sistema **deve** validar `mcp_plan_policies`, `mcp_store_overrides`, `mcp_global_controls` (kill-switches), módulos ativos, escopos (`verifyMcpScopeMatch`) e cota diária (`mcp_usage_daily`).
3. **Quando** um usuário gerar uma API Key MCP na loja (`createStoreMcpApiKeyFn`), o sistema **nunca** deve gravar `is_platform_admin: true` nem aceitar `["*"]` irrestrito sem escopos explícitos.
4. **Quando** `tools/list` ou `resources/list` for chamado no Tenant MCP, o sistema **deve** filtrar a resposta retornando apenas tools/resources compatíveis com a identidade autenticada, seu plano, módulos ativos e escopos (ou apenas `public` se anônimo).
5. **Quando** qualquer usuário não-admin (`role ∉ {'platform_admin','master'}`) tentar conectar em `/api/mcp/admin/v1` (em `GET`, `initialize`, `tools/list` ou `tools/call`) ou usar token de audiência errada, o sistema **deve** rejeitar imediatamente com `403 Forbidden` sem expor metadados.
6. **Quando** um Admin Master editar limites de planos, overrides por loja ou kill-switches no painel (`/admin-master/modulos` ou via Admin MCP), o sistema **deve** persistir em `mcp_plan_policies` / `mcp_store_overrides` / `mcp_global_controls` com auditoria append-only.
7. **Quando** um lojista acessar `Configurações → Integrações`, o sistema **deve** exibir o painel **MCP & OAuth** com uso diário do plano, escopos permitidos, criação de chaves com privilégio mínimo e revogação de sessões OAuth/chaves.

## Invariantes
- Tokens `waesy-mcp-tenant` são matematicamente rejeitados em `/api/mcp/admin/v1` e tokens `waesy-mcp-admin` nunca se misturam em endpoints de tenant.
- Nenhum segredo (token OAuth, code, API key) é armazenado em texto claro (apenas SHA-256).
- Zero quebra nos fluxos existentes do Copilot (`copilot-react-orchestrator.ts`) e testes existentes.
- Alvos de toque mínimos `h-11` e conformidade `design-lint` (0 violações nos arquivos alterados).
