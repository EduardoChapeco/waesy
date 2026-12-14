# SPEC-20261213-FORENSIC-BASELINE-AUDIT

**Data:** 2026-12-13
**Escopo:** Primeira fase de inventário forense do repositório Waesy em `main`, com referência ao estado observado do PR aberto mais recente. O inventário cobre aplicação, integrações, dados, dependências, automações, configuração e documentação; esta fase identifica gaps e evidências, sem autorizar refatoração de código, migrations, banco remoto, GitHub ou produção.

## Requisitos EARS

- **EARS-01 (Baseline):** Quando a auditoria começar, o agente DEVE registrar branch, SHA, base remota, estado do worktree, ambiente e estado observado de PR/checks antes de executar verificações.
- **EARS-02 (Cobertura):** A auditoria DEVE inventariar entradas de execução, rotas e navegação, componentes e estado, BFF e integrações, tabelas/migrations/RLS/Storage, jobs/filas/webhooks, dependências, configuração/infraestrutura, workflows, testes e documentação, registrando os limites de cada detector.
- **EARS-03 (Rastreabilidade):** Para cada fluxo crítico auditado, o inventário DEVE conectar entrada visível ou externa → rota/handler → estado/validação → serviço/BFF → persistência ou provider → resposta/releitura → gestão operacional, sem presumir conexão pela existência de arquivos.
- **EARS-04 (Evidência):** Quando um detector produzir candidato heurístico, o achado DEVE permanecer como hipótese até haver condição concreta, arquivo/linha e verificação do caminho de execução; código inacessível não pode ser removido sem busca de callers, carregamentos dinâmicos e registros indiretos.
- **EARS-05 (Separação):** Se um check pertencer a branch/PR diferente de `main`, o resultado DEVE ser rotulado separadamente e não atribuído ao SHA de `main`.
- **EARS-06 (Limite):** Se banco, credenciais, provider, browser autenticado ou deploy não forem exercitados nesta sessão, a auditoria DEVE declarar esses níveis como não verificados, sem inferir sucesso ou falha de produção.
- **EARS-07 (Preservação):** Um recurso desconectado DEVE ser classificado para conectar, restaurar, concluir ou manter protegido; falta de referência direta não autoriza exclusão, simplificação ou exposição sem permissão.
- **EARS-08 (Mudanças):** Durante esta fase, nenhuma migration, policy remota, publicação, merge ou alteração de dados será executada; cada correção de código posterior exige spec de microfase, reprodução baseline, paths autorizados, teste regressivo e ledger atualizado.

## Entradas, saídas e invariantes

- **Entrada:** `main` em `3c39ff31a67c7b24f22ed6f7f0b71105683b836c`; `origin/main` no mesmo SHA; PR #55 conforme estado consultado em 2026-12-13.
- **Saídas:** resultados reproduzíveis dos gates locais, mapa quantificado do repositório e achados priorizados com paths, severidade, estado de prova, dependências e limites de validação.
- **Invariantes:** preservar funcionalidades e dados; não simplificar nem generalizar módulos; não apagar código com base apenas em heurística; não converter falha em fallback de sucesso.
- **Critério de aceite:** baseline e cada resultado têm SHA/saída explícitos; achados não verificados são marcados como tais; worktree permanece sem alterações de produto.
- **Teorias aplicadas:** Zero Trust e evidência em camadas para segurança/dados; rastreabilidade bidirecional para contratos; gestão de fluxo de conhecimento para ordenar achados sem ocultar dependências.
