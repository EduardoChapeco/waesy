# SPEC-20261214-SSR-RESOLVE-MATCHER-INDEX

**Data:** 2026-12-14
**Microfase:** W14.5 — indexação do matcher de módulos exclusivos de cliente no SSR
**Escopo:** matcher usado pelo plugin `waesy-client-only-server-core-guard`, helper puro e testes de equivalência. Nenhuma lista de componentes, regra de resolução, shim, rota, contrato de runtime ou gate será removido ou reduzido.

## Evidência e hipótese

- No workflow `49292911945`, Vite concluiu o build cliente em 58,47s, o build SSR em 21m51s e o build Nitro em 16,24s. O gate completo passou no SHA `919ec4910d0f5cb66d3aed0b006eac75ab335242`.
- `vite.config.ts` executa `SSR_CLIENT_ONLY_COMPONENTS.some(...)` para cada resolução SSR e percorre a lista de centenas de componentes para verificar aliases, sufixos, caminhos relativos e barrels.
- Hipótese: essa busca linear repetida adiciona custo no estágio SSR. Os logs provam o estágio lento, não provam que o matcher seja sua causa dominante.

## Requisitos EARS

- **EARS-01 (Ubíquo):** A resolução SSR SHALL preservar exatamente as correspondências atuais para alias, sufixos diretos, caminhos relativos e imports por barrel.
- **EARS-02 (Evento):** Quando Vite resolver imports SSR, o matcher SHALL consultar índices pré-computados em vez de percorrer novamente todos os componentes cadastrados.
- **EARS-03 (Defensivo):** Imports que não correspondam a uma entrada cadastrada SHALL continuar sem resolução pelo matcher; shims existentes e guardas de client/server SHALL manter a mesma ordem e resultado.
- **EARS-04 (Preservação):** A otimização SHALL manter 100% das entradas atuais de `SSR_CLIENT_ONLY_COMPONENTS`, os mesmos módulos substituídos e os mesmos arquivos de saída.

## Validação

1. Testes focados cobrem alias exato, sufixo com/sem `.tsx`, import relativo resolvido, extensão `.ts`, barrel, caminho parecido não correspondente e import comum.
2. Executar teste focal, typecheck, lint/design e `git diff --check`.
3. Executar build de produção no SHA final quando houver runner autorizado; comparar duração das fases client/SSR/Nitro com o baseline de 58,47s/21m51s/16,24s.
4. Se a duração SSR não melhorar ou se surgir divergência de resolução, reverter somente a indexação, preservando a linha de base do build.

## Resultado atual

- Implementação da indexação concluída; 14 testes focados de equivalência passam, incluindo entradas com múltiplos barrels.
- Typecheck focal, ESLint focal, Prettier dos novos arquivos, validação do release ledger, JSON e `git diff --check` passam.
- A suíte completa passa: 731 arquivos aprovados, 3 skipped; 5.101 testes aprovados, 13 skipped. O gate local de dead code também passa com 0 arquivos órfãos e 0 duplicações exatas.
- Ratchet de design/contraste, verificação de ciclos e verificação de tipos SSOT também passam: 0 violações DL, 0 ciclos, 0 tipos duplicados.
- Typecheck root segue bloqueado localmente por heap OOM. O build completo no SHA final ainda não foi executado; redução de duração SSR permanece não comprovada.

## Limites

- A alteração melhora a complexidade do matcher, mas não garante redução significativa do tempo total sem comparação de build no mesmo runner.
- O executor local tem 2,9 GiB de memória visível; o typecheck root excedeu o heap de 1.250 MiB e o build local foi encerrado por exit 137. Isso não será tratado como aprovação de build.
- Não modificar os limites de memória, excluir componentes, afrouxar verificação SSR/client ou dividir o escopo do typecheck para simular sucesso.
