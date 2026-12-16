# Linha do Tempo Forense — Queda de Sessão, Loop de Login/Logout e Instabilidade SSR (2026-11-06)

## 1. Sintoma Relatado
O usuário autentica em `/entrar` ou `/painel`, recebe confirmação visual de login, mas ao navegar para `/workspace`, `/admin-master` ou vitrine (`/`), a sessão cai imediatamente ou entra em loop de login/logout sozinho.

## 2. Sequência Cronológica dos Eventos (Causa Raiz Isolada)

1. **`t = 0ms` (Estado Pré-Existente no Navegador):**
   - O navegador possui cookies `waesy-auth-token` / `waesy-auth-token.0` / `waesy-auth-token.1` (ou `sb-*-auth-token*`) gravados como **host-only** (sem atributo `Domain`) em sessões anteriores a `2026-11-06T06:43:17-03:00` (commit `2579c644` / DEC-443).

2. **`t = 50ms` (Execução de Login em `signInWithPassword` — `src/services/auth.functions.ts:243`):**
   - O BFF autentica no Supabase Auth. Para `meuwider@gmail.com` (`2ea9f0aa-8b04-4086-9e1d-e23105560302`), o objeto `user` tem `1242 bytes` e a sessão serializada em base64 tem `~3060 bytes` (`<= 3180 bytes`, limite de chunking do `@supabase/ssr`).
   - O `@supabase/ssr` grava um cookie **unchunked** `waesy-auth-token` com `Domain=.waesy.com.br` (`src/lib/supabase-ssr.server.ts:128`).
   - Como o novo cookie possui `Domain=.waesy.com.br`, o navegador **não sobrescreve nem remove** os cookies host-only antigos (`waesy-auth-token.0`, `waesy-auth-token.1`, `waesy-auth-token` sem `Domain`). Ambos passam a coexistir no `document.cookie` e no header HTTP `Cookie:`.

3. **`t = 120ms` (Dupla Mutação no Cliente — `src/routes/_store.entrar.tsx:285`):**
   - O cliente chama `getBrowserClient().auth.setSession({ access_token, refresh_token })`.
   - O `createBrowserClient` (`src/lib/supabase.ts:108`) lê `document.cookie` usando o parser padrão do `@supabase/ssr`, que retém apenas a **primeira** ocorrência de cada nome de cookie (o cookie host-only antigo/expirado!).
   - Simultaneamente, `setSession()` dispara verificação/refresh concorrente com `router.invalidate()`.

4. **`t = 180ms` (Descarte da Nova Sessão pelo Servidor — `src/lib/supabase-ssr.server.ts:67-80`):**
   - Na requisição seguinte (`getUserSession()` em `/workspace`), o navegador envia tanto o cookie novo (`waesy-auth-token`) quanto o chunk antigo host-only (`waesy-auth-token.0`).
   - Em `src/lib/supabase-ssr.server.ts:67-75`:
     `const hasChunks = parsed.some(c => c.name.startsWith("waesy-auth-token."))` avalia como `true` por causa do `.0` antigo morto.
     A regra `if (hasChunks && c.name === "waesy-auth-token") continue;` **descarta o cookie novo válido recém-logado** e entrega apenas o chunk `.0` morto ao `@supabase/ssr`!
   - Quando ambos são chunked (`.0` e `.1`), a regra `else if (c.value.length > existing.length)` (`linha 79`) mantém o **primeiro** `.0` (pois todo `.0` tem exatamente `3180 chars`, logo `3180 > 3180` é `false`, mantendo o `.0` antigo morto) e o concatena com o `.1` mais longo (novo), gerando JSON corrompido.
   - Ao receber JSON corrompido ou token expirado, o `@supabase/ssr` executa `_removeSession()` e emite `Set-Cookie: waesy-auth-token=; Max-Age=0; Domain=.waesy.com.br`, **apagando a sessão recém-criada** enquanto o cookie host-only morto permanece intacto (pois `setAll` nas linhas `114` e `123` enviava `domain: cookieDomain` em ambas as chamadas).

5. **`t = 250ms` (Perda de Contexto Assíncrono `unctx` e Prerender em Background):**
   - Em `src/lib/identity.server.ts:210-230`, `getRequestHeader("cookie")` e `resolveTenantStoreId()` eram chamados **após** 3 `await`s de rede para o Supabase, perdendo o contexto síncrono do H3/Vinxi (`Context is not available`).
   - Em `src/routes/__root.tsx:328-341`, `<script type="speculationrules">` com `prerender: /*` pré-renderizava rotas `/_store` em background, disparando `src/routes/_store.tsx:137` (`setClientContextCookies({ context: "civil" })`), que apagava o cookie `waesy_active_tenant` enquanto o usuário operava no `/workspace`.

6. **`t = 300ms` (Crash Adicional em Produção Identificado nos Logs do Supabase):**
   - Em `public.system_audit_logs`, 20 ocorrências de `TypeError: Cannot read properties of undefined (reading 'id')` em `/workspace/atendimento` (`src/routes/workspace.atendimento.index.tsx:1933`), causado pelo acesso a `activeThread.id` sem optional chaining dentro do JSX do `<Sheet>` quando nenhuma conversa está selecionada.

---

# Linha do Tempo Forense — Auditoria de Logs Produção, RPCs Quebradas, 404/406 e Schema Drift (2026-11-15)

## 1. Sintomas Observados nos Logs (Supabase & Live Probe)
- **Supabase `edge_logs` / `postgres_logs`:** `52405` requisições analisadas com `400 Bad Request` (`878`), `404 Not Found` (`43`) e `406 Not Acceptable` (`13`).
- **`public.system_audit_logs` (2026-11-12 a 2026-11-15):** `37` ocorrências de `Error: Invariant failed` em `/workspace`, `/workspace/pedidos` e `/workspace/pedidos/frota` vindas do chunk `workspace.pedidos.gestor`, além de `TypeError: Cannot read properties of undefined (reading 'map')` em `/workspace/copilot` (`ArtifactCreativePost`).
- **Probe ao vivo (`https://waesy.com.br`):** `/lojas` retornando HTTP `404`; `/api/cron/ai-jobs` e `/api/cron/ai-scheduled-tasks` retornando `404` no deploy anterior (`3d4859e1`); `/sitemap.xml` consultando 5 tabelas inexistentes no PostgreSQL.

## 2. Causas-Raiz Isoladas e Verificadas no Banco Real (`information_schema` & `pg_proc`)
1. **RPC e Queries de Caixa (`cash_registers` / `cash_register_entries`):**
   - `public.close_cash_register` (Postgres) filtra `WHERE register_id = p_register_id` (coluna inexistente; real: `cash_register_id`) e atualiza `expected_balance_cents` / `final_balance_cents` (colunas inexistentes; reais: `expected_closing_balance_cents` / `actual_closing_balance_cents`).
   - `src/services/dashboard.functions.ts:309` executa `.eq("register_id", activeRegister.id)` em `cash_register_entries`.
   - `src/services/cash.functions.ts` modela `CashRegisterRow` e lê `expected_balance_cents` / `final_balance_cents` sem mapear `expected_closing_balance_cents` / `actual_closing_balance_cents`.
2. **Schema Drift em `order_items`, `orders` e `events` (HTTP 400):**
   - `order_items` possui `(id, order_id, variant_id, product_title, variant_sku, variant_attributes, image_url, qty, unit_price_cents, total_cents, created_at, item_type, item_id, selected_options, notes)`.
   - `src/services/order.functions.ts:86,113,534`, `src/services/event-tickets.functions.ts:289`, `src/services/kitchen-prep.functions.ts:227` e `src/services/chat.functions.ts:2546` selecionam colunas inexistentes (`metadata`, `quantity`, `product_name`, `title`, `price_cents`) e/ou `user_id`/`total_amount_cents`/`payment_method` em `orders` ou `banner_image_url` em `events`.
3. **Filtros UUID vs Slug sem Guarda em `directory_listings` e `stores` (Postgres `22P02` -> HTTP 400):**
   - `src/services/directory.functions.ts:184,342`, `src/services/catalog.functions.ts:958` e `src/services/places-detail.functions.ts:116,189` aplicam `id.eq.<slug>` ou coluna inexistente `directory_listings.slug` quando o identificador não é UUID.
4. **PostgREST `406 Not Acceptable` e Tabelas Mortas (`404`):**
   - `src/services/events.functions.ts:1371` (`_getEventWithLots`) e `:806` usam `.single()` antes do fallback de classificados/lotes, gerando HTTP `406` quando `0` linhas retornam.
   - `src/services/supermarket.functions.ts:119` consulta tabela inexistente `store_delivery_windows`.
   - `src/routes/sitemap[.]xml.ts:70-71,123,126,128` consulta `travel_destinations`, `travel_hotels`, `mined_recipes`, `links_in_bio` e `store_raffles` (reais: `destinations`, `global_hotels`, `mined_raw_extractions`, `link_in_bio` + `stores(slug)`, `raffles`).
5. **Rotas, Testes e Hardening de UI:**
   - `src/components/commerce/ifood/IFoodRecentStoresRail.tsx:26` aponta `viewMoreTo = "/lojas"` (`404`; canônico: `"/diretorio"`).
   - `src/services/__tests__/cross-tenant-rls-isolation.test.ts:88` envia `.eq('id', undefined)` quando sem pool Postgres.
   - `src/components/chat/artifacts/ArtifactCreativePost.tsx:226,232` chama `.map()`/`.join()` em `effectiveBullets` e `hashtags` sem guarda contra `null`.
   - `src/routes/workspace.pedidos.gestor.tsx` já foi isolada localmente (`GestorRoutePage` wrapper), eliminando o `Invariant failed` ativo em produção após redeploy.

---

# Linha do Tempo Forense — Typecheck e Build Local (2026-12-14)

## Escopo da investigação

Falha de ferramenta de desenvolvimento/CI, sem navegação de usuário ou request de produto. Console de browser, tráfego HTTP da aplicação e banco não se aplicam a esta reprodução; a evidência disponível é saída do processo, limites de memória reportados e estado do workflow remoto.

## Eventos cronológicos

1. **13:05:16Z — CI remoto iniciado:** workflow `49292911945` no SHA `919ec4910d0f5cb66d3aed0b006eac75ab335242`; gates de manifest, dependências, secrets, release ledger, schema e contratos BFF concluíram com sucesso.
2. **13:05:58Z — Typecheck remoto começou:** Gate 1 iniciou a compilação completa da branch.
3. **Durante a mesma janela — Build local:** `npm run build` gerou o bundle de extensões e Vite iniciou `building client ... transforming...`; o processo foi morto com exit 137. O aviso `node:crypto` externalizado é um warning observado, não prova isolada de vazamento de código servidor.
4. **Até 13:10:02Z — Limite local observado:** `free -h` reportou 2.9 GiB totais, ~1.5 GiB disponíveis e swap zero; limites `memory.max`/`memory.events` de cgroup não estavam expostos. O typecheck local atingiu heap de 1.1 GiB e encerrou com `FATAL ERROR: ... JavaScript heap out of memory`; RSS amostrado foi ~1.21 GiB. Os projetos `core` e `services` também esgotaram 1.28 GiB e 1.4 GiB de heap.
5. **13:11:27Z — Typecheck remoto passou:** Gate 1 concluiu em 5m29s no SHA atual da branch, usando o script ainda com `--incremental false`.
6. **13:11:29Z — Design lint remoto passou:** Gate 2 concluiu no mesmo SHA.
7. **13:14:44Z — Testes remotos passaram:** Gate 3 concluiu no mesmo SHA; o Gate 4 iniciou a seguir.
8. **13:14:44Z — Build remoto começou:** Gate 4 iniciou no mesmo workflow.
9. **13:38:02Z — Workflow remoto concluído:** Gates 1–5 passaram no SHA `919ec4910d0f5cb66d3aed0b006eac75ab335242`. O typecheck passou em 5m29s; design lint, testes, build Edge Worker e detector de código morto também passaram.
10. **13:14:44Z–13:37:57Z — Build remoto concluído:** Gate 4 levou 23m13s. O worker e `dist/_routes.json` foram gerados; isso confirma que o build termina no runner remoto, apesar da duração elevada. O log mantém warnings de `sideEffects`/`devlop.mjs`; nenhum deles foi alterado nesta microfase.

## Causa primária e limites

- Causa comprovada do bloqueio local: os processos de compilação superam o orçamento de memória disponível e são encerrados pelo kernel/V8 antes de emitir diagnósticos de tipo ou concluir o bundle.
- Fator de repetição confirmado no código: `package.json` passava `--incremental false` embora `tsconfig.json` declare `incremental: true`; a opção explícita foi removida em alteração local.
- A compilação completa de TypeScript e o build passaram no runner remoto; o build levou 23m13s. A eficácia da opção incremental ainda não foi medida porque o Gate 1 antecedeu a alteração local.
- A execução remota validou o SHA anterior à edição local do script. A alteração removendo `--incremental false` permanece sem execução bem-sucedida; a reprodução local continuou bloqueada por exit 137.
- O build remoto emitiu warnings do bundler relacionados a `sideEffects`/`devlop.mjs`. A saída bem-sucedida não demonstra impacto funcional, e esses warnings permanecem como observação sem classificação de defeito.

## Evidência complementar — profiling do build e matcher SSR

1. **13:14:48Z–13:15:47Z — Build client:** Vite concluiu em 58,47 segundos.
2. **13:15:47Z–13:37:38Z — Build SSR:** Vite levou 21m51s; o build Nitro seguinte concluiu em 16,24s. A fase lenta foi isolada como SSR, não como extensão-bundle ou wrapping do worker.
3. **Durante a inspeção do plugin:** `vite.config.ts` continha 333 entradas para componentes client-only e percorria a lista em cada resolução SSR. Isso confirma trabalho repetido potencialmente evitável, mas não quantifica sua contribuição aos 21m51s.
4. **Typecheck local com heap limitado a 1.250 MiB:** terminou em exit 134 por V8 heap OOM perto de 1.243 MiB; nenhum diagnóstico de tipos foi produzido.
5. **13:48:27Z — Teste de equivalência do matcher:** 14 casos passaram contra o comportamento anterior, incluindo imports relativos, barrels duplicados e caminhos Windows. Typecheck focal, ESLint focal, Prettier dos novos arquivos, carregamento da configuração Vite, release ledger, JSON e `git diff --check` passaram; build final ainda não executado.
6. **13:50:10Z–13:56:50Z — Suíte completa:** `npm test -- --maxWorkers=2` passou em 731 arquivos/5.101 testes; 3 arquivos e 13 testes foram skipped.
7. **Gate dead-code local:** 3.361 arquivos inspecionados, 0 órfãos e 0 duplicações exatas; pass.
8. **Gates finais locais:** design lint/contraste passaram com zero violações; check de ciclos encontrou 0 ciclos e check de tipos SSOT encontrou 0 duplicações. Relatórios regenerados foram restaurados para preservar o estado anterior.
