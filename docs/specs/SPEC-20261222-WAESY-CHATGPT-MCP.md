# Waesy MCP para ChatGPT — acesso comercial e segurança

Base: f40b1b0db52c39e1114849a5a17e0f56a529bd8c (main); trabalho em branch, sem release.
Escopo aprovado no produto: leitura, operações e execução completa em níveis comerciais distintos.

## Requisitos EARS

- WHEN o ChatGPT inicializa o servidor, o endpoint dedicado SHALL negociar MCP Streamable HTTP sem expor dados privados.
- WHEN um usuário chama uma ferramenta, o servidor SHALL verificar um access token OAuth emitido para o endpoint, cliente autorizado, usuário, validade e audiência; sessão do navegador ou chave legada não substituem esse token.
- WHEN o usuário seleciona uma empresa, o servidor SHALL consultar sua associação ativa, concessão MCP e plano atual no banco; o menor nível entre licença e concessão determina acesso.
- WHILE a licença é Free, cancelada, inadimplente, desconhecida ou sem concessão, o servidor SHALL negar o ERP.
- WHEN uma ferramenta é de leitura, o servidor SHALL permitir somente handlers revisados e explicitamente classificados, não inferir ausência de efeitos pela descrição ou idempotência.
- WHEN uma ferramenta altera dados, o servidor SHALL exigir nível correspondente, RBAC real, chave de idempotência e registrar tentativa antes de executar. Falha/resultado incerto nunca dispara segunda execução automática.
- WHEN o plano é Full, o servidor SHALL permitir ferramentas operacionais avançadas que passaram por revisão, nunca privilégio global, acesso cruzado, segredos ou mutações financeiras não homologadas.
- WHEN uma ferramenta exige outro módulo/vertical, o servidor SHALL respeitar os direitos de módulo e as políticas RLS do usuário. O caminho dedicado não delega à identidade admin sintética das chaves legadas.
- IF um cliente solicita ferramenta não revisada, recurso privado legado ou troca de empresa, THEN o servidor SHALL negar por padrão.

## Matriz proposta (sem alterar preços)

Free: sem ERP MCP; Basic, Ultra Basic, Starter: leitura; Professional: operações; Enterprise, Master Full: execução completa. Aliases canônicos são normalizados. A concessão individual pode reduzir, nunca ampliar o nível; sem concessão, nenhum acesso. Standalone respeita o tier efetivo gravado pelo billing. A política inicial é propositalmente conservadora; não altera a API legada, preços ou cobranças.

## Limites e aceite

Implementar um gateway OAuth opt-in independente do MCP legado; reutilizar os handlers explicitamente revisados, usar cliente Supabase do usuário (RLS), validar argumentos e registrar execução. Incluir descoberta OAuth, metadados MCP, testes negativos para plano/RBAC/tenant/esquema/ações. Antes de produção: revisão adversarial das ferramentas restantes, testes reais de RLS em staging, configuração do servidor OAuth e consentimento, validação Cloudflare, MCP Inspector, instalação ChatGPT, smoke e rollback. Não declarar homologação com testes unitários.

## Implementação candidata

- Endpoint privado: `https://waesy.com.br/api/mcp/v1/chatgpt` (novo; permanece desativado por padrão). OAuth discovery em `/.well-known/oauth-protected-resource/api/mcp/v1/chatgpt`.
- Concessões: Integrações → IA/vault → Waesy no ChatGPT. Administrador da empresa escolhe colaborador, nível limitado conforme plano e validade de 30 dias; revogação e expiração independem do token OAuth. A rota `/oauth/consent` usa o servidor OAuth Supabase e confirma o cliente/callback registrado, sem receber senhas.
- O catálogo externo é uma allowlist de handlers do registro canônico, não a exportação indiscriminada do catálogo legado. Leitura, operações e Full usam a mesma API; os comandos mistos são separados em ferramentas de leitura e escrita. Dados como tokens de proposta e localizadores de reservas são omitidos.
- Cada ação registra uma tentativa e grava a chave de idempotência antes do handler; um timeout/resultado incerto deve ser reconciliado no Waesy, sem repetição automática. Não armazenar corpo/tokens/respostas no ledger.

## Homologação e ativação (não executada nesta branch)

1. Criar staging com banco isolado e aplicar a migration nova, verificar RLS/grants, campos e replay; não usar o banco de produção.
2. Habilitar OAuth 2.1 no Supabase Auth **do staging**, configurar a authorization path `/oauth/consent` e registrar o cliente ChatGPT e callback exatos fornecidos pelo painel Plugins. Usar PKCE, token curto e sem registro dinâmico indiscriminado. Um Custom Access Token Hook deve emitir audiência exclusiva do endpoint MCP para o client_id registrado; confirmar issuer, aud, sub, role, exp e assinatura.
3. Configurar os valores de runtime (sem credenciais no código):
   - `WAESY_CHATGPT_MCP_RESOURCE` = URL HTTPS canônica terminada em `/api/mcp/v1/chatgpt`
   - `WAESY_CHATGPT_MCP_CLIENT_ID` = ID do cliente OAuth registrado.
   - `WAESY_CHATGPT_MCP_REDIRECT_URI` = callback HTTPS exato em chatgpt.com, sem query.
   - `WAESY_CHATGPT_MCP_ENABLED=1` e `WAESY_CHATGPT_MCP_SECURITY_READY=1` **somente após** comprovar a fronteira abaixo; ambos ausentes/desativados bloqueiam a rota.
4. **Gate de segurança obrigatório:** tokens OAuth Supabase normalmente também podem acessar APIs de dados. O hook de audiência, RLS e grants RPC/tabelas precisam ser avaliados para impedir uso direto do token fora do gateway, em particular escrita por clientes Read, acesso por usuário sem concessão, chamadas cross-tenant e chamadas de funções SECURITY DEFINER. Se a combinação de audiência e RLS não permitir esse isolamento, use um authorization server separado e credenciais de execução RLS mantidas apenas no gateway. Não ativar o feature flag de segurança sem prova negativa real. A API MCP legada e suas API keys devem passar por avaliação independente antes de escala comercial; o novo gateway não as usa.
5. Cloudflare: validar pedidos reais do MCP Inspector e cliente ChatGPT; configurar exceção específica somente se necessária nos dois caminhos do gateway/metadata, sem desligar proteções globais, manter rate limiting e autenticação. Pages pode aplicar integridade extra ao domínio, testar em staging. Parametrizar WAN/host, não imitar user-agent de navegador.
6. Testar OAuth ponta a ponta, listar workspaces, token inválido/expirado, audiência indevida, associação revogada, concessão expirada, downgrade de plano, tentativa de acesso a segunda empresa, papel operacional bloqueado, chave duplicada. Testar pelo menos uma consulta por módulo autorizado e uma escrita real isolada, além de aprovação do cliente.
7. Adicionar em [Plugins do ChatGPT](https://chatgpt.com/plugins) → + → Add custom MCP server, URL do staging, OAuth; instalar plugin pessoal e testar via @Waesy. Confirmar disponibilidade no Dot. Para produção, release com rollback e aprovação separada.
8. Expandir gradualmente as ferramentas ainda não homologadas para Full: estoque pelo ledger transacional, pedidos pela máquina de estados, financeiro/fiscal, contratos/assinatura, comunicação, integrações externas e automações. Não expor funções arbitrárias, administrativas globais ou potencialmente irreversíveis sem controles específicos de confirmação e auditoria. Marketplace público separado do ERP e publicação submetida à revisão da OpenAI.

Referências: [OpenAI — autenticação MCP](https://developers.openai.com/plugins/build/auth), [OpenAI — conectar e testar plugin](https://developers.openai.com/plugins/deploy/connect-chatgpt), [Supabase OAuth MCP](https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication), [Supabase segurança de tokens](https://supabase.com/docs/guides/auth/oauth-server/token-security) e [Cloudflare erro 1010](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1010/).

## Evidência local

Testes Vitest direcionados: política de níveis, autenticação/handshake, divisão leitura/escrita, seleção de tenant/grant, idempotência, metadados e compatibilidade com registro real. Typecheck global finalizado pelo ambiente com código 137 (memória); não é homologação. Sem deploy, sem migration aplicada, sem OAuth configurado e sem plugin instalado.

Resultado final local: 37 testes aprovados em 5 arquivos (incluindo a suíte MCP existente); typecheck direcionado confirmou os módulos de autorização/serviços, mas a checagem isolada das rotas sem a árvore global não consegue resolver as declarações TanStack. Typecheck/build globais ainda pendentes.
