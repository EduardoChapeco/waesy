# SPEC — Redesign Minimalista e Arquitetura End-to-End do Estúdio de Contratos

**Data:** 2026-12-01  
**Escopo:** `/workspace/contratos/novo`, `/workspace/contratos/$id/editor` e módulos acoplados (`ContractWorkspaceStudio`, `ContractVariablePicker`, `WaesyDocumentEditor`).  
**Status:** Aguardando aprovação para implementação.

---

## 1. Diagnóstico End-to-End (Estado Atual vs. Alvo)

| Área / Camada | Defeito Observado | Impacto / Violação | Solução Alvo |
|---|---|---|---|
| **Topo do Estúdio** | 4 barras empilhadas (`WorkspaceShell` + Header Contrato + Barra Origem + Stepper 4 Etapas) | ~200px verticais consumidos antes do editor | **Header único consolidado** (1 linha de 56px): `<- Cofre`, título inline editável, badge de status, stepper compacto centralizado (4 etapas) e **1 único CTA primário** |
| **Navegação & Origem** | Stepper superior duplica `SegmentedControl` da sidebar (`Documento \| Assinantes \| Campos \| Cofre & Envio`); Barra `De Proposta \| Do CRM \| Em Branco` compete com `Minuta \| Upload \| Negócio` | Redundância cognitiva e competição por espaço | Eliminar `SegmentedControl` redundante da sidebar e eliminar a barra horizontal extra de origem; unificar origem em seletor único contextual na Etapa 1 (`Minuta`, `Upload`, `CRM/Proposta`) |
| **Coluna Lateral (`aside`)** | Largura fixa comprimida com cascata de dropdowns + `ContractVariablePicker` aberto por padrão | Poluição visual, scroll excessivo, sobreposição com dock inferior (`9+`) | Sidebar minimalista (`w-72 xl:w-80`) com **Progressive Disclosure**: apenas propriedades da etapa ativa, sem cards aninhados e sem footer competindo com o dock |
| **Campos Automáticos (`ContractVariablePicker`)** | Card com borda/sombra dentro da sidebar, ícone estrela, badge `"Preenchimento Inteligente"`, texto explicativo prolixo e acordeões com borda | **DL-31 (Containeritis)** e **AI-Smell** (`AGENTS.md` B.8) | Converter em lista plana minimalista (sem card externo, sem badge decorativo, sem texto explicativo), acessível sob demanda via popover/drawer ou painel limpo |
| **Ação Primária Única** | `Criar e Posicionar Campos` no header + `Avançar ->` primário no rodapé da sidebar | Viola regra de **1 ação primária (`variant="default"`) por superfície** | Manter apenas **1 CTA primário** contextual no header (ou no rodapé da etapa) e usar ações secundárias (`outline`/`ghost`) para navegação entre etapas |
| **Editor A4 (`WaesyDocumentEditor`)** | Ribbon quebra em 2 linhas (`Padrão` + `Visualizar` caem para linha inferior) e folha A4 inicia colada/cortada | Compressão da área útil de leitura/redação | Ribbon em linha única com overflow colapsado em menu `Mais` (`...`) em viewports médios, e respiro superior garantido acima da folha A4 |
| **Monólito (`2.751` linhas)** | `contract-workspace-studio.tsx` concentra estado, queries, compilação, 4 etapas e modais | Alto risco de regressão e manutenção difícil | Fatiar visualmente as 4 etapas em subcomponentes coesos sem alterar contratos BFF (`contracts.functions.ts`) |

---

## 2. Requisitos em Sintaxe EARS

- **REQ-01 (Topo Único Consolidado):** QUANDO o usuário acessar `/workspace/contratos/novo` ou `/workspace/contratos/$id/editor`, O ESTÚDIO DEVE renderizar exatamente **uma barra de cabeçalho** própria (`h-14`), contendo retorno (`Cofre`), título editável, status, indicador de etapas (1–4) e **no máximo 1 botão primário (`variant="default"`)**.
- **REQ-02 (Eliminação de Navegação Duplicada):** QUANDO a barra de etapas estiver visível no cabeçalho, O PAINEL LATERAL NÃO DEVE renderizar um segundo seletor de abas (`Documento | Assinantes | Campos | Cofre & Envio`).
- **REQ-03 (Unificação de Origem na Etapa 1):** QUANDO o contrato estiver em `mode="create"` na Etapa 1 (`Minuta & Redação`), O ESTÚDIO DEVE apresentar um único seletor de origem (`Minuta` | `Upload` | `Importar CRM/Proposta`), removendo a barra horizontal extra acima do workspace.
- **REQ-04 (Erradicação de Containeritis e AI-Smell em Variáveis):** QUANDO o usuário abrir `Campos Automáticos`, O COMPONENTE `ContractVariablePicker` DEVE renderizar em superfície plana sem card aninhado (`DL-31`), sem badge `"Preenchimento Inteligente"` e sem texto instrucional prolixo (`AGENTS.md` B.8).
- **REQ-05 (Ribbon em Linha Única e Respiro A4):** QUANDO `WaesyDocumentEditor` operar em `layoutMode="word_header"` em desktop (`>=1024px`), A BARRA DE FERRAMENTAS DEVE permanecer em linha única sem quebra órfã de `Padrão`/`Visualizar`, e a folha A4 DEVE manter padding superior visível (`p-6 md:p-8`) sem colar na borda da barra.
- **REQ-06 (Desobstrução do Rodapé da Sidebar):** QUANDO o painel lateral exibir ações de navegação de etapa (`Voltar` / `Avançar`), O RODAPÉ DEVE respeitar `pb-safe` / margem de respiro e usar variante secundária para não competir com o CTA primário do cabeçalho nem colidir com o dock flutuante do `WorkspaceShell`.
- **REQ-07 (Integridade End-to-End):** TODAS as jornadas existentes (criar de proposta, criar do CRM, criar em branco, upload PDF/DOCX, inserir cláusula/variável, configurar signatários, posicionar campos na A4, salvar rascunho, selar e enviar, cancelar contrato) DEVEM preservar 100% da paridade funcional e passar nos testes existentes e novos testes de regressão.

---

## 3. Arquivos Previstos no Escopo Atômico

1. `src/components/contracts/contract-workspace-studio.tsx` (consolidação do header único, remoção da barra dupla de origem e do `SegmentedControl` duplicado, ajuste do rodapé da sidebar e fluxo das 4 etapas).
2. `src/components/contracts/contract-variable-picker.tsx` (remoção de card aninhado DL-31, remoção de badge/texto AI-smell, layout plano minimalista).
3. `src/components/studio/WaesyDocumentEditor.tsx` (ajuste de ribbon em linha única e respiro superior da folha A4).
4. `src/components/contracts/__tests__/contract-word-header-editor.test.tsx` (testes de regressão para o layout consolidado e ausência de duplicidade).

---

## 4. Critérios de Verificação (Definition of Done)

- `npm run typecheck` com Exit Code `0`.
- `npm run build` com Exit Code `0`.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
- Testes unitários de `src/components/contracts/__tests__/` e `src/services/contracts*.test.ts` passando integralmente.
