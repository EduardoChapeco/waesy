# WAESY Forensic Audit — Baseline (Onda 30)

- **Run ID:** `run-20261219`
- **Data:** `2026-12-19`
- **Repositório:** `c:/Users/Excelência Tour SMO/Documents/waesy`
- **Branch:** `feat/apple-inputs-e2e-waves-dec667`
- **HEAD SHA (baseline):** `431260dcf199be6c3ce0b42289a0f8545b2d4f53`
- **Runtime:** `Node v24.16.0` | `npm 11.13.0` | `Windows PowerShell 5.1`
- **Arquivos rastreados (`git ls-files`):** `7630`
- **Worktree sujo inicial (`git status --porcelain`):** `181` entradas pré-existentes (preservadas integralmente)
- **Escopo de ambiente:** Desenvolvimento local (produção NÃO alterada; deploy NÃO executado; migrations históricas NÃO modificadas)

## Baseline de Scripts Canônicos (Pré-Remediação)

| Script | Exit Code (Baseline) | Métrica Real |
| :--- | :---: | :--- |
| `check:app-drift` | `0` | `section_type=106/106`, `source_type=18/18`, `layout_mode=6/6`, `registry-contracts=106/106` |
| `check:schema` | `0` | `752` migrations locais, `914` tabelas, `319` funções |
| `check:bff` | `0` | `761` tabelas referenciadas, `0` sem declaração local |
| `check:tokens` | `0` | `173` tokens W3C DTCG, `0` aliases quebrados, `0` variáveis ausentes em `src/styles.css` |
| `check:cycles` | `0` | `3536` arquivos analisados, `0` ciclos |
| `check:types-ssot` | **`1` (FAIL)** | `3` tipos duplicados: `CmsFieldType`, `FinancialSummaryDTO`, `InstallmentOptionDTO` |
| `audit:secrets` | `0` | `7630` arquivos rastreados, `0` segredos fora da allowlist |
| `lint:design` + `contrast-audit` | `0` | `2753` arquivos, `0` P0/P1/P2/P3, 100% pares WCAG AA |
| `audit:buttons` | `0` | `1568` arquivos, `11607` controles, `0` P0/P1/P2 |
| `audit:studio-templates` | `0` | `24` templates (`12 PASS`, `12 WARN`, `0 FAIL`) |
| `check:migration-inventory` | `0` | `752` migrations únicas não-vazias |
| `check:route-budget` | `0` | `_worker.js = 24.36 MB / 25.00 MB` (97.4% — alerta P2 de capacidade) |
