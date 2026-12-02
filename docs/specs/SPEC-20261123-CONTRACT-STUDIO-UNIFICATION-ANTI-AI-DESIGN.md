# SPEC-20261123-CONTRACT-STUDIO-UNIFICATION-ANTI-AI-DESIGN

## Escopo
- `src/lib/contracts/travel-contract-autofill.ts`
- `src/components/tourism/contract/new-travel-contract-sheet.tsx`
- `src/components/contracts/contract-workspace-studio.tsx`
- `src/routes/workspace.contratos.novo.tsx`
- `src/routes/workspace.contratos.index.tsx`
- `src/routes/workspace.turismo.contratos.index.tsx`
- `src/services/travel-contract.functions.ts`
- `src/services/contracts.functions.ts`

## Requisitos (EARS)
- **REQ-01 (Auto-Preenchimento Integral):** Ao selecionar uma Proposta Aprovada ou um Cliente do CRM, o sistema DEVE preservar 100% dos dados (destino, datas, passageiros, itinerário, voos, hotéis, inclusões, valores, qualificação civil, campos personalizados e políticas de cancelamento/cláusulas da agência) e compilá-los diretamente na minuta A4 + SignFlow.
- **REQ-02 (Unificação com Studio Full-Page):** Em vez de editar o contrato dentro de um `Sheet`, `NewTravelContractSheet` DEVE atuar como seletor limpo de origem (`De Proposta`, `Do CRM`, `Em Branco`) abrindo `/workspace/contratos/novo` com auto-hidratação imediata em `ContractWorkspaceStudio` (`WaesyDocumentEditor` + SignFlow), complementado por barra rápida de origem no topo do próprio Studio.
- **REQ-03 (Erradicação de AI-Smell e Containeritis):** O fluxo de criação e listagem de contratos NÃO DEVE exibir badge `"VALIDADE JURÍDICA"`, subtítulos jurídicos prolixos, caixas explicativas redundantes, ícones `Sparkles` ou botões duplicados competindo no cabeçalho/empty state.
- **REQ-04 (Visibilidade Bilateral Turismo ⇄ Cofre):** Contratos turísticos criados no Studio (`tourism_package`) DEVEM persistir metadados estruturados em `contracts.metadata` e aparecer tanto em `/workspace/contratos` quanto em `/workspace/turismo/contratos` com ação direta `"Editar no Studio"`.

## Gates
- `node scripts/design-lint.mjs --ratchet` (`0` violações, `0 P0`, `0 P1`, `0 P2`, `0 P3`)
- Vitest (`travel-contract-autofill.test.ts` + suítes de contratos)
- `tsc --noEmit` (8192MB e 4096MB) e `npm run build` com Exit Code 0.
