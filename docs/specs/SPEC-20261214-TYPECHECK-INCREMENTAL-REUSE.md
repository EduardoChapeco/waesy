# SPEC-20261214-TYPECHECK-INCREMENTAL-REUSE

**Data:** 2026-12-14
**Microfase:** W14.5 — deterministic typecheck with reusable compiler state
**Escopo:** `package.json` typecheck command plus forensic records in `docs/audits/EVIDENCE_LEDGER_20261213_FORENSIC_BASELINE.md`, `reparo/00-timeline.md` and `reparo/05-ledger.json`. This spec does not authorize changing application modules, compiler strictness, file coverage, build behavior, or CI gates.

## Requisitos EARS

- **EARS-01 (Ubíquo):** The `npm run typecheck` command SHALL typecheck the complete `tsconfig.json` project with the existing strict compiler options and SHALL emit no JavaScript.
- **EARS-02 (Evento):** When the typecheck command runs repeatedly without source changes, it SHALL reuse TypeScript's existing incremental configuration instead of explicitly disabling incremental state.
- **EARS-03 (Defensivo):** If TypeScript reports diagnostics or fails to complete, the command SHALL return a non-zero status; it SHALL NOT hide errors, omit source trees, or substitute a successful partial check.
- **EARS-04 (Preservação):** The change SHALL preserve all existing project inputs, strictness, TypeScript version, and CI gate order.

## Reprodução e evidência inicial

- `tsconfig.json` already sets `incremental: true`, but `package.json` explicitly passes `--incremental false`.
- On this host, Node's full root typecheck reproduced a V8 heap exhaustion with a 1,100 MiB heap cap; peak process RSS was approximately 1.21 GiB.
- The services-only configuration also exhausted 1,400 MiB of V8 heap (about 1.53 GiB RSS), showing that this host cannot establish a full successful compile independently of incremental reuse.
- The production build was killed with exit 137 during Vite client transformation on a host reporting 2.9 GiB RAM and no swap. Its generated bundle diff was restored; no build output is treated as a successful validation.
- GitHub Actions run `49292911945` passed typecheck, design lint, tests, production Edge Worker build, and dead-code checks on SHA `919ec4910d0f5cb66d3aed0b006eac75ab335242`. This SHA predates the local package-script change; it establishes that the pre-change project completes in CI, not that the updated command passes.
- The remote production build completed in 23m13s. Its output included bundler warnings concerning `sideEffects` and `devlop.mjs`; they were non-fatal and are not classified as a defect without impact evidence.

## Critérios de aceite

1. `npm run typecheck` no longer overrides `incremental: true`.
2. Existing strictness, project scope, and no-emit behavior remain unchanged.
3. The exact updated command completes successfully on a runner with sufficient memory; a subsequent unchanged run reuses compiler state. This criterion remains unverified because no remote run has included the local script change and local execution is blocked by exit 137.
4. Local failure caused by the constrained host is reported as blocked, not as a TypeScript pass.

## Limites

- This change can reduce repeated typecheck work but does not reduce the memory required for the first full compilation.
- The production build's exit 137 remains a separate validation result; no build optimization is authorized by this microphase without a reproducible root cause.
