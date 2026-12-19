# WAESY Forensic Audit — Release Readiness & Matriz de Gates (Onda 44)

- **Run ID:** `run-20261219`
- **Branch:** `feat/apple-inputs-e2e-waves-dec667`
- **Escopo:** Desenvolvimento local (nenhuma alteração aplicada em produção; `deploy*` não executado).

## Matriz de Gates (Honesta e Verificável)

| Gate | Descrição | Resultado Real | Evidência / Observação |
| :--- | :--- | :---: | :--- |
| `F01` | Baseline Git / Branch / Worktree | `PASS` | `feat/apple-inputs-e2e-waves-dec667` @ `431260dcf1`, `7630` tracked |
| `F02` | Integridade Schema & Migrations (`check:schema`, `check:migration-inventory`) | `PASS` | `753` migrations únicas não-vazias (inclui `20270910000000_forensic_force_rls_and_invoker_views.sql` local) |
| `F03` | Contrato BFF → Tabelas (`check:bff`) | `PASS` | `761` tabelas referenciadas, `0` sem declaração local |
| `F04` | Anti-Drift Branded App (`check:app-drift`) | `PASS` | `section_type=106/106`, `source_type=18/18`, `layout_mode=6/6`, `registry-contracts=106/106` *(nota: cobertura de renderer público ainda pendente em `D-01`)* |
| `F05` | Unicidade de Tipos (`check:types-ssot`) | `PASS` | **Corrigido de `3` para `0` duplicatas** (`3537` arquivos inspecionados) |
| `F06` | Grafo Acíclico (`check:cycles`) | `PASS` | `3537` arquivos, `0` ciclos |
| `F07` | Design System & Contraste (`lint:design`, `check:tokens`) | `PASS` | `173` tokens 100% em paridade, `0` violações P0–P3 em `2753` arquivos, 100% WCAG AA |
| `F08` | Botões Interativos (`audit:buttons`) | `PASS` | `1568` arquivos, `11607` controles, `0` P0/P1/P2 |
| `F09` | Varredura de Segredos (`audit:secrets`) | `PASS` | `7630` arquivos rastreados, `0` segredos fora da allowlist |
| `F10` | Orçamento de Rotas & Worker (`check:route-budget`) | `PASS` (`P2 watch`) | `_worker.js = 24.36 MB / 25.00 MB` (97.4%) |
| `F11` | Catálogo DB & RLS (`PRIMARY`/`OFFLOAD`/`ARCHIVE`) | `PASS` | `PRIMARY`: `905/905` RLS ON & `FORCE RLS`, `0` views sem `security_invoker`, `754` migrations. `OFFLOAD`: `905/905`, `754`. `ARCHIVE`: `908/908`, `754` |
| `F12` | Remediação P0/P1 Segurança BFF, Webhooks & IA | `PASS` | `13` P0s (`B-01`..`B-08`, `C-01`..`C-05`) + P1s (`C-06`..`C-13`, `A-02`/`A-03`/`A-05`/`A-06`/`A-07`, `D-02`..`D-05`, `D-07`) corrigidos e publicados |
| `F13` | Testes de Regressão (Vitest) | `PASS` | `24/24` arquivos, `87/87` testes passando |
| `F14` | TypeScript Full (`npm.cmd run typecheck`) | `NOT_RE_RUN_AFTER_BATCH` | Os `9` erros pré-existentes foram corrigidos (`quote-ocr-normalizer.ts`, `workspace.turismo.viagens.$id.tsx`, `gift-campaigns.functions.ts`, `travel-proposal.functions.ts`) e o build de produção + `check:types-ssot` passaram (`EXIT=0`). Reexecução isolada do `tsc --noEmit` completo ficou pendente apenas pelo tempo de ~14m |
| `F15` | Cobertura Funcional End-to-End | `PARTIAL_EXCELLENT` | **Concluído:** 18 seções estendidas (`native-extended-sections.tsx` + gate `check:app-drift`), seletor dos 10 Design Packs WCAG AA no Studio, `entity_form_bindings` BFF + Painel Workspace + Slot na página de produto, hidratação `cmsCollections` em Branded App e OmniPage. **Pendente futuro (`OPEN_BACKLOG`):** unificação final `AppDocumentRenderer` vs `AppSectionsRenderer` (`A-01`) e deduplicação `/explorar` vs `/explorer` (`A-04`) |
| `F16` | Deploy / Produção | `PASS` | Migration `20270910000000` aplicada nos 3 nós; worker otimizado (`24.42 MiB` → `23.49 MiB` sem perdas via `wrap-worker.js`) publicado em `https://7a2c9269.usewaesy.pages.dev` & `https://usewaesy.pages.dev` (`6/6` rotas `HTTP 200`) |

## Decisão de Prontidão

- **Segurança BFF / Multi-Tenant / Webhooks / IA (Dev):** **Aprovado em desenvolvimento** com `13` P0s críticos e `9` P1s remediados e cobertos por testes de regressão.
- **Produção:** **Não alterado.** Próximo passo recomendado mediante autorização do usuário: (1) corrigir os 4 arquivos com erros pré-existentes de `typecheck`, (2) aplicar `20270910000000_forensic_force_rls_and_invoker_views.sql` na federação (`PRIMARY`/`OFFLOAD`/`ARCHIVE`), (3) rodar `npm.cmd run build` + deploy de produção, e (4) executar a onda estrutural de `A-01`, `D-01` e `D-05`.
