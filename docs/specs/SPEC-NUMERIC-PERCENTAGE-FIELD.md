# SPEC-NUMERIC-PERCENTAGE-FIELD — Edição Livre e Sanitização em Blur para Campos Numéricos e Percentuais

- **Data (ISO):** 2026-12-10
- **Status:** Aprovada para Implementação
- **Escopo:** Primitivo canônico `NumericField` (`src/components/ui/numeric-field.tsx`) e propagação para todos os nichos e superfícies de configuração com clamping em `onChange`.

## 1. Problema Identificado
Campos numéricos e percentuais controlados (`<Input type="number" />`) que executam clamping (`Math.min(max, Math.max(min, ...))`) ou fallback (`|| default`) diretamente dentro de `onChange` impedem a edição livre pelo usuário:
1. Ao apagar o campo para digitar um novo número, o fallback reidrata imediatamente o valor padrão (ex.: `10`, `1` ou `0`).
2. Ao digitar o primeiro dígito de um número multi-dígito menor que `min` (ex.: digitar `2` para compor `20` quando `min=5`), o `onChange` força imediatamente o valor para `5` ou `90`, impossibilitando a digitação fluida.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Edição Livre):** QUANDO o usuário estiver com foco ativo em um `NumericField` e digitar ou apagar caracteres numéricos, O SISTEMA DEVERÁ manter o rascunho textual (`draftValue`) sem aplicar clamping de `min`/`max` ou fallback até que o campo perca o foco (`onBlur`) ou seja submetido.
- **REQ-02 (Propagação Segura em Tempo Real):** ENQUANTO o usuário digita um número válido dentro dos limites `[min, max]`, O SISTEMA DEVERÁ emitir `onChange(parsedValue)` imediatamente para manter pré-visualizações (ex.: cálculo de entrada + saldo) sincronizadas.
- **REQ-03 (Clamping e Fallback no Blur):** QUANDO o campo perder o foco (`onBlur`), SE o rascunho estiver vazio, inválido (`NaN`) ou fora do intervalo `[min, max]`, O SISTEMA DEVERÁ resolver para `fallbackValue` (quando vazio/NaN) ou aplicar `clamp(val, min, max)`, atualizar o texto exibido e emitir `onChange(resolved)`.
- **REQ-04 (Suporte Decimal e Inteiro):** QUANDO `allowDecimal` for `true`, O SISTEMA DEVERÁ aceitar `.` e `,` como separador decimal durante a digitação e arredondar opcionalmente conforme `precision`. Quando `false` (padrão), DEVERÁ aceitar apenas dígitos inteiros.
- **REQ-05 (Conformidade Visual & Acessibilidade):** O `NumericField` DEVERÁ herdar o primitivo canônico `Input`, manter altura mínima de toque de 44px (`h-11 min-h-11` por padrão, `compact` opcional para tabelas densas desktop), expor `role="spinbutton"`, `aria-valuemin`, `aria-valuemax`, `aria-valuenow` e `:focus-visible:ring-2`, sem cores literais, valores arbitrários ou `!important`.
- **REQ-06 (Propagação Multi-Nicho):** O SISTEMA DEVERÁ substituir os inputs numéricos/percentuais com clamping em `onChange` nas telas de:
  1. Configurações da Empresa (`src/routes/workspace.configuracoes.index.tsx` — Sinal Antecipado `%` e Dias de Antecedência).
  2. Política Global de Pagamentos (`src/components/finance/GlobalPaymentPolicyPanel.tsx` — Parcelas Máx., Sem Juros, Desconto Máx. %, Parcela Mín., Sinal Padrão %, Antecedência).
  3. Turismo / Grupos (`src/components/tourism/groups/group-tour-content-editor.tsx` — Percentual de Sinal `%`).
  4. Turismo / Hotéis (`src/routes/workspace.turismo.hoteis.tsx` — Parcelamento Máx.).
  5. Classificados & Serviços (`src/components/classifieds/creator/sections/classified-payment-methods-section.tsx` — Parcelas Cartão e Boletos).
  6. Catálogo / Upsell (`src/components/admin/catalog/product-upsell-card.tsx` — Desconto Promocional `%`).
  7. Builder & Tema (`src/components/admin/builder/builder-global-theme-panel.tsx` — Overlay `%`; `src/components/builder/universal-block-inspector.tsx` — Limite de Itens).
  8. Atendimento Autônomo IA (`src/components/atendimento/AiAutonomousAgentsConfigPanel.tsx` — Turnos, Cooldown, Debounce).

## 3. Invariantes e Evidências
- **Invariantes:** Nenhuma alteração de contrato BFF ou schema SQL necessária; defesa em profundidade mantida na camada de persistência.
- **Evidências:**
  1. Testes unitários em `src/components/ui/numeric-field.test.ts` provando digitação livre (`""`, `"2"` -> `"25"` com `min=5, max=90`), clamping no `blur`, fallback no `blur` vazio e suporte decimal.
  2. `npm run typecheck` com Exit Code 0.
  3. `node scripts/design-lint.mjs --ratchet` sem novas violações P0/P1.
