# Ledger de Evidências — Baseline Forense do Repositório

## Snapshot e escopo

- Data/hora: `2026-12-13T22:24:50Z`
- Repositório: `EduardoChapeco/waesy`
- Branch/HEAD: `main` / `3c39ff31a67c7b24f22ed6f7f0b71105683b836c`
- Base remota: `origin/main` no mesmo SHA
- Worktree inicial: limpa; nenhum diff preexistente
- Ambiente: Node `v26.13.0`, npm `11.20.0`
- Dependências: `npm ci` restaurou 1.031 pacotes; npm bloqueou lifecycle scripts de 6 pacotes; nenhum manifest/lockfile alterado
- Spec: `docs/specs/SPEC-20261213-FORENSIC-BASELINE-AUDIT.md`
- Paths de auditoria previstos: `src/**`, `supabase/migrations/**`, `scripts/audit/**`, `package.json`, scripts de qualidade, specs e relatórios relacionados
- Limites: sem sessão autenticada de browser, replay de Postgres/Supabase local/remoto, credenciais de providers ou verificação de produção nesta fase

## PR e checks observados

- No snapshot desta auditoria, PR #55 estava aberta para `main`, head `5f2c0a14d7f97958d1240fa26b1332a3be6ceb6b`, merge state `BLOCKED`
- `5 Quality Gates`: FAILURE
- `Ephemeral Postgres 17 Replay & RLS Catalog Audit`: FAILURE
- `Cloudflare Pages`: IN_PROGRESS
- Esses resultados pertencem ao SHA/branch do PR #55, não ao baseline `main`.

## Estado atual das pull requests — 2026-12-14

- PR #55 e PR #56 foram encerradas a pedido do responsável pelo repositório, sem merge.
- A fila de PRs abertas está vazia. As branches remotas foram preservadas; nenhuma alteração nelas foi descartada.

## Inventário quantificado

Contagens de arquivos rastreados em `main`:

| Área | Arquivos |
|---|---:|
| `src/routes/` | 538 |
| `src/components/` | 1.201 |
| `src/services/` | 915 |
| `supabase/migrations/` | 724 |
| Testes/specs de código | 733 |
| Specs de produto/técnicas | 408 |
| Relatórios em `docs/audits/` | 284 |

## Preflight por fase

| Fase | Leituras concluídas antes da execução | Hash inicial | Mutação autorizada |
|---|---|---|---|
| Baseline W0 | `AGENTS.md`, `DESIGN.md`, `DESIGN-LINT.md`, cartão W0 do masterplan, skill `waesy-integrity-auditor`, template do ledger, specs forenses existentes, scripts de auditoria, configuração e arquivos diretamente examinados | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | Documentar spec/ledger; restaurar dependências pelo lockfile; nenhum código de produto |

## Resultados de validação

| Comando/ambiente | SHA | Resultado | O que não prova |
|---|---|---|---|
| `node scripts/audit/forensic-repo-audit.mjs --strict-broken ...` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | PASS; 2.633 arquivos não-teste, 1.286.712 LOC, 2.402 alcançáveis, 233 não alcançáveis; 185 capacidades dormentes protegidas, 11 candidatos substituídos, 37 alertas de camada, 30 clusters AST clone, 381 arquivos >=800 LOC, 0 imports quebrados, 1 rota candidata a redirecionamento | Estático/heurístico; não prova runtime, ownership ou equivalência funcional |
| `npm run check:schema` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | PASS; 724 migrations, 895 tabelas, 313 funções, versões únicas | Não aplica migrations em Postgres |
| `npm run check:bff` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | PASS; 742 tabelas BFF, 0 sem declaração local | Não prova grants, RLS ou schema remoto |
| `npm run check:cycles`, `check:types-ssot`, `check:tokens` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | PASS; 0 ciclos, 0 tipos duplicados, 173/173 tokens | Não prova contratos de runtime |
| `npm run lint:design` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | PASS; 0 violações DL; 34/34 pares de contraste aprovados | Não substitui inspeção visual/browser |
| `npm run audit:buttons:test` / `npm run audit:buttons` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | PASS; 19 testes, 11.273 controles, 0 issues sintáticas | AST não prova jornada completa/persistência |
| `npm run check:naming` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | FAIL: `src/components/workspace/billing/useSubscriptionActions.ts` não segue kebab-case | Não indica quebra de runtime |
| `npm run check:size:warn` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | WARN: 875 violações de tamanho; 184 críticas, 215 altas, 476 médias | Limite de LOC é sinal de risco de manutenção, não prova defeito funcional |
| `npm run check:duplication:warn` / `npm run audit:forensic:test` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | PASS; 0 duplicidades canônicas; 4 testes do auditor | Não elimina duplicação semântica fora dos padrões catalogados |
| `npm run audit:dependencies` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | PASS pela política atual; 1 advisory HIGH de Zod allowlisted; `npm audit` completo contou 12 HIGH, 2 CRITICAL, 16 MODERATE e 1 LOW (dependências de desenvolvimento também incluídas) | Allowlist não elimina o risco; árvores e reachability ainda precisam de revisão |
| `npm run check:canonical` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | INCOMPLETO; testes de botão/design e scanner passaram; `tsc` foi morto com exit 137 por limite de memória local antes dos testes restantes | Não prova erros de TypeScript no código; suites posteriores não executadas pelo agregador |
| `npm test -- --maxWorkers=2` | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | PASS; 730 arquivos de teste passaram, 3 ignorados; 5.085 testes passaram, 13 ignorados | Testes de execução locais não provam browser autenticado, Postgres/RLS real, providers ou produção |
| `npm run check:canonical` / typecheck | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` | INCOMPLETO; `tsc` foi encerrado pelo sistema (exit 137) com limite local de memória; testes executados em separado e passaram | Não prova erros de TypeScript no código |
| `gh pr view/checks 55` e logs CI | PR head `5f2c0a14d7f97958d1240fa26b1332a3be6ceb6b` | 2 checks FAILURE, Cloudflare IN_PROGRESS; `check:schema` falha por versão duplicada `20270807000000`; replay Postgres aplica 129/728 e falha 599 por ausência de `auth.users` | Resultados do PR, não de `main`; replay incompleto não prova 40 tabelas sem RLS como vulnerabilidade |

## Estado de evidência

- Reproduções de comportamento ponta a ponta em `main`: ainda não executadas.
- Findings de autorização/RLS HIGH reportados por revisão estática independente; aplicação efetiva no banco remoto não verificada.
- Findings mecânicos confirmados em `main`: uma violação de naming; 875 avisos de tamanho classificados como risco de manutenção.
- Candidatos de camada, reachability e redirect: precisam de leitura/callgraph; não são bugs confirmados.
- O audit-all foi inspecionado, mas não executado: sobrescreveria vários artefatos `.audit/` rastreados, portanto o estado histórico foi preservado.
- Próximo gate desta auditoria: finalizar a suite de testes; executar lint e build com limites de memória; depois mapear integrações/rotas por fluxos e registrar falhas com evidência específica.
- **PARADA B.10:** os achados SEC-01/SEC-02 podem representar bypass multi-tenant em RLS/Storage; nenhuma migration ou alteração de política foi feita. Encaminhar para decisão humana e validação em Postgres/JWT antes de qualquer remediação.
- Typecheck completo, lint global, build, browser autenticado, replay local Supabase/Postgres e produção: não verificados nesta sessão.
- Paths de produto e banco intencionalmente não alterados; apenas spec e ledger desta auditoria permanecem como arquivos novos.

## Achados e lacunas de cobertura iniciais

| ID | Prioridade/estado | Evidência | Interpretação e ação segura |
|---|---|---|---|
| BASE-01 | P1, PR #55 confirmado | `check:schema` do PR encontrou colisão `20270807000000` entre `fix_staff_proposal_acceptance_and_contract_pipeline.sql` e `tourism_commercial_parity_ssot.sql` | Bloqueia o PR, não `main`; definir versão única preservando ordem/semântica antes de propor renomeação |
| BASE-02 | P1, PR #55 confirmado; causa parcial | Replay efêmero aplicou 129/728 migrations e registrou 599 falhas começando por ausência de `auth.users` | O replay não representa bootstrap Supabase completo; as 40 tabelas sinalizadas sem RLS não são prova confiável enquanto a cadeia não aplicar |
| BASE-03 | P3, `main` confirmado | `npm run check:naming`: `src/components/workspace/billing/useSubscriptionActions.ts`; 3 imports em rotas de planos | Corrigir o nome e referências em microfase própria, preservando o hook/export e validando imports |
| BASE-04 | Risco de manutenção, `main` confirmado | `check:size:warn`: 875 alertas (184 críticos, 215 altos, 476 médios); AST aponta 381 arquivos >=800 LOC | Planejar extração por responsabilidade com testes de equivalência; não reduzir capacidades nem decompor automaticamente por limite de linhas |
| BASE-05 | Hipótese arquitetural, `main` | AST: 37 acessos `.from()` fora de `src/services/`, incluindo helpers `.server.ts` | Classificar por fronteira server-only, identidade/RLS e callers; detector não prova acesso inseguro |
| BASE-06 | Candidatos protegidos, `main` | AST: 233 módulos não alcançáveis diretamente (185 capacidades dormentes, 37 deprecated/shims, 11 substituídos); 30 clusters de clone | Preservar os 185; auditar registros dinâmicos/rotas antes de qualquer consolidação ou remoção |
| BASE-07 | Gap do próprio auditor | `scripts/audit/run-checks.mjs` declara C01–C43, mas apenas 19 IDs estão em `EVALUATED_IN_THIS_SCRIPT`; inventário de rotas classifica todo arquivo como `ACTIVE` e infere nicho/shell pelo path | Não usar a soma nominal como cobertura integral; expandir verificações com contratos reais ou declarar os IDs não avaliados |
| BASE-08 | Documentação, histórico a revalidar | `MODULE_MAP.md` e `MODULE_INTEGRATION_MATRIX.md` são de 2026-10-21 e cobrem apenas Turismo; inventário possui 408 specs e 284 relatórios prévios | Criar índice atual baseado em código e rastreabilidade; não apagar documentação antiga nem assumir que seus findings continuam ativos |
| BASE-09 | Supply chain, exige triagem | `npm audit`: 31 advisories totais; `npm audit --omit=dev` reporta um HIGH de Zod allowlisted | Separar runtime e desenvolvimento, mapear caminhos alcançáveis/fixabilidade e revisar allowlist antes de alterar versões |
| SEC-01 | HIGH; escalado para parada do protocolo | Revisão de segurança delegada: `supabase/migrations/20270309000000_zero_trust_rls_lockdown_comprehensive.sql:118-129,168-189` | Políticas de cinco tabelas usam apenas sessão autenticada e não o tenant/owner; possível leitura/mutação cruzada. Sem JWT real/Postgres aplicado, estado remoto não verificado |
| SEC-02 | HIGH; escalado para parada do protocolo | Revisão de segurança delegada: `supabase/migrations/20261231000000_storage_rls_lockdown_views_security_invoker.sql:98-220` | Políticas permissivas de Storage não tenant-scoped permanecem ao lado de políticas posteriores com nomes diferentes; não provado em ambiente remoto |
| SEC-03 | MEDIUM; hipótese | Revisão de segurança delegada: `src/services/carona.functions.ts:849-859` | Fallback fixo de chave de assinatura se a variável de ambiente estiver ausente; fluxo completo de validação/uso em runtime não foi comprovado; nenhum valor de segredo reproduzido neste ledger |

## Remediação SEC autorizada

| ID | Estado | Correção aplicada | Evidência posterior | Limite restante |
|---|---|---|---|---|
| SEC-01 | Código SQL corrigido; integração não aplicada | `supabase/migrations/20270806000000_security_drop_broad_authenticated_policies.sql` remove políticas autenticadas amplas de ledger/auditoria, substitui tabelas de turismo por membership/agency/store e usa `is_platform_admin()` | `npm run check:schema` PASS com 725 migrations; `npm run check:bff` PASS com 742 tabelas referenciadas | Migration não aplicada a Postgres/Supabase real; casos por JWT/tenant A/B não executados |
| SEC-02 | Código SQL corrigido; integração não aplicada | A mesma migration remove `media_authenticated_insert/update/delete` legadas e recria insert/update/delete com prefixo de caminho + `store_members.profile_id` | `npm run check:schema` PASS | Policies não testadas com usuário/role real e Storage; browser não executado |
| SEC-03 | Corrigido no código; regressão local passou | `src/services/carona.functions.ts` remove o literal fallback, exige `BUS_TICKET_HMAC_SECRET`, `TICKET_CRYPT_SECRET` ou service-role com mínimo de 32 caracteres | Teste focado passou: 1 arquivo, 6 testes | Não prova emissão/validação real contra banco/provider |

## Remediação integral e replay local

| ID | Estado | Evidência |
|---|---|---|
| REP-01 | PASS em replay local limpo | `npx supabase db reset --yes` aplicou migrations numeradas até `20270806000000_security_drop_broad_authenticated_policies.sql` e executou `supabase/seed.sql`; exit code 0 |
| SEC-04 | PASS em replay local | Naming de hook corrigido para kebab-case; `npm run check:naming` 0 violações críticas |
| SEC-05 | PASS em replay local | Migration corretiva de RLS/Storage aplicada no replay limpo; não substitui teste JWT A/B contra banco remoto |
| PR55-01 | PUSH concluído | PR #55 atualizado na branch `feat/tourism-copilot-e2e-waves-1-5` com rename da migration para `20270807000100`; check de versão único confirmado pelo replay |
| BUILD-01 | BLOQUEADO pelo ambiente | `npm run build` e typecheck direto foram encerrados pelo kernel com exit 137 por memória; retry com heap menor também foi encerrado |
| TEST-01 | PASS | Suite histórica completa passou antes das correções: 730 arquivos, 5.085 testes, 13 ignorados |

## Microfase W14.5 — typecheck e build no SHA da correção

### Snapshot e preflight

- Data/hora: `2026-12-14`
- Repositório: `EduardoChapeco/waesy`
- Branch/HEAD: `fix/security-and-migration-replay-integral` / `919ec4910d0f5cb66d3aed0b006eac75ab335242`
- Base remota: `origin/main` em `3c39ff31a67c7b24f22ed6f7f0b71105683b836c`
- Worktree inicial: limpa; a única alteração transitória de `src/generated/extensions-bundle.server.ts` foi produzida pelo build interrompido e restaurada ao conteúdo do HEAD.
- No snapshot desta microfase, PR #56 estava aberta, merge state `BLOCKED`; Cloudflare Pages estava `IN_PROGRESS`. A execução de CI do PR reportou `action_required` sem jobs/logs; atualmente, PR #56 está encerrada sem merge.
- Ambiente: Node `v26.13.0`, npm `11.20.0`; memória visível `2.9 GiB`, sem swap; limite de memória do cgroup não exposto.
- Paths autorizados nesta microfase: `package.json`, esta spec, este ledger e os registros forenses `reparo/00-timeline.md` / `reparo/05-ledger.json`. Nenhuma alteração em fonte de produto, configuração de build, tipos ou migrations.
- Leituras prévias: `AGENTS.md`, `DESIGN.md`, `DESIGN-LINT.md`, skill de integridade, template do ledger, cartões W1.3/W14.5, spec ativa, `package.json`, `tsconfig*.json`, `vite.config.ts` e workflow de CI.

### Reproduções

| Comando/ambiente | SHA | Resultado | Evidência | O que não prova |
|---|---|---|---|---|
| `node --max-old-space-size=1100 tsc --noEmit --incremental false --project tsconfig.json` | `919ec4910d0f5cb66d3aed0b006eac75ab335242` | FAIL controlado, exit 134; V8 heap OOM | `/tmp/waesy-tsc-baseline.log`; RSS máximo observado 1,209,824 KiB | Não prova erros de tipo nem falha em runner maior |
| `tsc --project tsconfig.core.json` com heap de 1,100 MiB | mesmo SHA | FAIL controlado, exit 134; V8 heap OOM; RSS 1,228,236 KiB | `/tmp/waesy-tsc-core.log` | A configuração não é o comando canônico da CI |
| `tsc --project tsconfig.core.json` com heap de 1,280 MiB | mesmo SHA | FAIL controlado, exit 134; V8 heap OOM; RSS 1,426,324 KiB | `/tmp/waesy-tsc-core-1280.log` | Não estabelece o pico necessário para compilar com sucesso |
| `tsc --project tsconfig.services.json` com heap de 1,100 MiB | mesmo SHA | FAIL controlado, exit 134; V8 heap OOM; RSS 1,249,568 KiB | `/tmp/waesy-tsc-services.log` | Não prova que shard individual esteja quebrado |
| `tsc --project tsconfig.services.json` com heap de 1,400 MiB | mesmo SHA | FAIL controlado, exit 134; V8 heap OOM; RSS 1,530,968 KiB | `/tmp/waesy-tsc-services-1400.log` | Não prova erro de tipagem |
| `npm run build` | mesmo SHA | FAIL, exit 137; Vite foi morto durante `transforming...` | `/tmp/waesy-build-baseline.log`; RAM observada 2.9 GiB, sem swap | Não prova defeito de build em runner com memória adequada; pipeline posterior não executou |
| `npm run typecheck` após remover `--incremental false` | worktree após `919ec4910d0f5cb66d3aed0b006eac75ab335242` | FAIL local, exit 137; o kernel matou o processo | `/tmp/waesy-typecheck-final.log` | Não prova erro de tipo nem reprova em runner com memória adequada |
| `npm run typecheck -- --showConfig` | worktree após a alteração | PASS; `noEmit`, `strict` e `incremental: true` aparecem na configuração efetiva | Saída local do TypeScript | Não executa análise de tipos |
| `npm run check:release-ledger` | worktree após alterações documentais | PASS; 18 fases W0-W17 válidas | Saída local do validador | Não valida sucesso de build/typecheck |
| `npm run check:candidate-baseline` | worktree local | BLOCKED: o objeto `cad8e3da3183f2df3cd2be8c0f66b71fbd11de84` não está disponível no clone | Saída local; o mesmo Gate 0a passou no runner remoto deste SHA | Falta do objeto local não prova falha do candidato |
| `gh workflow run ci.yml --ref fix/security-and-migration-replay-integral` — Gate 1 | `919ec4910d0f5cb66d3aed0b006eac75ab335242` | PASS remoto; `npm run typecheck` concluiu em 5m29s antes da alteração apenas de cache incremental | Run `49292911945`, job `151664725803`, Gate 1 `13:05:58Z–13:11:27Z` | Prova a compilação do SHA remoto, não a execução do comando modificado no worktree |
| Mesmo workflow — Gates 2 e 3 | mesmo SHA | PASS remoto; design lint ratchet e suíte automatizada concluíram | Run `49292911945`, job `151664725803`; Gate 2 `13:11:27Z–13:11:29Z`, Gate 3 `13:11:29Z–13:14:44Z` | Não prova build nem browser/produção |
| Mesmo workflow — Gate 4 | mesmo SHA | PASS; build do Edge Worker concluiu em 23m13s (`13:14:44Z–13:37:57Z`), seguido pelo detector de código morto, também PASS | Run `49292911945`, job `151664725803`; worker e `dist/_routes.json` gerados | Prova build no runner remoto, não neste host; a duração segue elevada e o SHA não inclui a alteração local no script |

### Diagnóstico e estado

- Confirmado: `package.json` desativa incrementalidade embora `tsconfig.json` declare `incremental: true`; cada execução força a checagem completa.
- Confirmado: as execuções locais excedem o limite de heap/recursos disponível; não foi observado diagnóstico de TypeScript antes do OOM.
- Alterado: o comando passa a respeitar `incremental: true`; `tsc --showConfig` confirma que strictness, `noEmit` e cache estão ativos. A primeira execução completa continua bloqueada pela memória local.
- Verificado no runner: typecheck do SHA atual da branch passou em 5m29s antes da alteração somente de `--incremental false`; opções de tipagem e fontes não foram alteradas. A invocação exata pós-ajuste ainda não foi executada remotamente.
- Build remoto passou em 23m13s, acima dos 17m35s do último build bem-sucedido de `main`. Isso prova conclusão no runner remoto, mas indica duração elevada sem determinar a causa raiz. O log também contém warnings do bundler sobre `sideEffects`/`devlop.mjs`, sem falha do gate.
- O workflow remoto passou em todos os gates, mas executou o SHA `919ec4910d0f5cb66d3aed0b006eac75ab335242`, anterior à alteração local em `package.json`. Portanto, o typecheck com a opção incremental habilitada e a reutilização efetiva do cache ainda não estão comprovados.
- Alteração proposta pela spec: remover somente `--incremental false` do comando, mantendo strictness, cobertura, no-emit e retorno de erro.
- Não fazer tuning de heap, particionamento de módulos ou mudanças de build nesta microfase: o runner remoto precisa concluir primeiro; a evidência local atual não distingue custo estrutural de limite ambiental.
- Status do finding: `BUILD-01` aberto/bloqueado para validação local; nenhum build/typecheck está declarado corrigido.

## Preflight W14.6 — indexação do matcher de resolução SSR

- Data/hora: `2026-12-14`
- Branch/HEAD: `fix/security-and-migration-replay-integral` / `919ec4910d0f5cb66d3aed0b006eac75ab335242`
- PRs: fila aberta vazia; PR #55 e PR #56 encerradas sem merge, branches preservadas.
- Worktree preexistente preservada: alterações em `package.json`, este ledger, `reparo/00-timeline.md`, `reparo/05-ledger.json` e `docs/specs/SPEC-20261214-TYPECHECK-INCREMENTAL-REUSE.md`.
- Paths desta microfase: `vite.config.ts`, novo helper `scripts/vite-ssr-client-only-matcher.ts`, teste focal sob `src/`, spec `docs/specs/SPEC-20261214-SSR-RESOLVE-MATCHER-INDEX.md` e atualização deste ledger.
- Leituras prévias: `AGENTS.md`, `docs/design/DESIGN.md`, `docs/design/DESIGN-LINT.md`, skill e template `waesy-integrity-auditor`, cartão W14, spec ativa, `vite.config.ts`, `package.json`, `tsconfig.json`, workflow CI, `check-client-server-leak.mjs` e `vitest.config.ts`.
- Reprodução: CI do SHA acima mediu cliente 58,47s, SSR 21m51s e Nitro 16,24s; typecheck local incremental com heap de 1.250 MiB terminou em exit 134 por OOM. A lentidão do SSR é confirmada; a contribuição causal do matcher permanece hipótese.
- Ação autorizada: substituir a busca linear repetida por índices precomputados, preservando regras e entradas; testes de equivalência devem passar antes de considerar a otimização válida.

### Execução e resultados W14.6

| Comando/ambiente | SHA | Resultado | Evidência | O que não prova |
|---|---|---|---|---|
| `node --max-old-space-size=1250 .../tsc --noEmit --project tsconfig.json` | worktree após `919ec4910d0f5cb66d3aed0b006eac75ab335242` | FAIL, exit 134; heap OOM perto de 1.243 MiB | Saída do TypeScript/V8 nesta sessão | Não prova erro de tipo nem reprova em runner com memória adequada |
| Teste focal `src/lib/vite-ssr-client-only-matcher.test.ts` | worktree após `919ec4910d0f5cb66d3aed0b006eac75ab335242` | PASS; 14 casos de paridade legacy, incluindo alias, sufixos, caminhos relativos, barrels duplicados, Windows e negativos | Vitest `v4.1.10`, 14 testes (`13:47:49Z`) | Não prova melhora no tempo total do build |
| `npm test -- --maxWorkers=2` | worktree após `919ec4910d0f5cb66d3aed0b006eac75ab335242` | PASS; 731 arquivos passaram, 3 skipped; 5.101 testes passaram, 13 skipped | Vitest `v4.1.10`, duração 400,13s | Não prova Postgres/RLS remoto, browser autenticado ou deploy |
| Typecheck focal de `vite.config.ts` e helper | mesma worktree | PASS com strict, Bundler resolution e import `.ts` permitido | `npx tsc --noEmit --target ES2022 --module ESNext --moduleResolution Bundler --strict --skipLibCheck --allowImportingTsExtensions --types vite/client ...` | Não substitui o typecheck root |
| ESLint focal | mesma worktree | PASS, sem erros | `npx eslint vite.config.ts src/lib/vite-ssr-client-only-matcher.test.ts` e `npx eslint --no-ignore scripts/vite-ssr-client-only-matcher.ts` | Não substitui lint global |
| Prettier dos novos arquivos | mesma worktree | PASS | Helper, teste e spec da W14.6 | `vite.config.ts` já falhava no Prettier em `HEAD`; não foi reformatado integralmente |
| Carregamento da configuração Vite | mesma worktree | PASS; configuração carrega sem warning de import extensionless | `loadConfigFromFile({ command: "build", mode: "production" }, "vite.config.ts")` | Não executa os bundles client/SSR/Nitro |
| Detector de código morto e duplicidades | mesma worktree | PASS; 3.361 arquivos inspecionados, 0 órfãos, 0 duplicações exatas | `node scripts/dead-code-detector.mjs --ci` | Não prova comportamento runtime nem substitui revisão dos avisos informativos |
| `npm run check:cycles` e `npm run check:types-ssot` | mesma worktree | PASS; 0 ciclos, 0 tipos duplicados e nenhum `Database=any` | Saídas locais dos dois gates | Não prova execução/runtime |
| `npm run lint:design` | mesma worktree | PASS; 0 violações DL e todos os pares de contraste aprovados | Ratchet e auditoria de contraste locais | Não substitui inspeção visual/browser |
| `npm run check:release-ledger`, parse do JSON e `git diff --check` | worktree atual | PASS | Release ledger: 18 fases W0-W17; JSON válido; diff limpo | Não valida typecheck/build root nem performance |

- Implementação: a busca linear de 333 entradas foi movida para índices precomputados de fontes exatas, sufixos e barrels; a resolução relativa continua usando o mesmo cálculo POSIX.
- Estado: 5.101 testes, equivalência e dead-code gate passaram localmente. Desempenho total, typecheck root e build no SHA final continuam abertos. O baseline de CI permanece client 58,47s / SSR 21m51s / Nitro 16,24s.
- Os relatórios gerados pelo dead-code/design lint foram restaurados ao estado preexistente para não misturar artefatos regenerados no diff de manutenção.
