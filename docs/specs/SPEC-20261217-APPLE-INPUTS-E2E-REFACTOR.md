# SPEC-20261217-APPLE-INPUTS-E2E-REFACTOR — Padronização Apple HIG & Integridade E2E de Inputs

## 1. Contexto e Evidência de Inventário
Varredura estática em `1.593` arquivos `.tsx`/`.jsx` de `src/` identificou `5.242` instâncias de entrada de dados (`4.149` `Input`, `517` `<input>`, `390` `Textarea`, `164` `CurrencyField`, `18` `NumericField`, `4` `PhoneField`), com as seguintes classes de defeitos reais:
1. **Clamping e fallback não-zero durante digitação (`89` `CLAMP` + `44` `FALLBACK_NONZERO`):** Handlers `onChange` que aplicam `Math.max(min, ...)`, `Math.min(max, ...)`, `|| 90`, `|| 1` ou `Number(e.target.value)` no meio da digitação impedem apagar o campo ou fazem o dígito `"2"` saltar para `"90"` / `"12"`.
2. **Inputs monetários acoplados a `cents / 100` (`50` ocorrências `centsDiv100Value`):** Campos ligados diretamente a `value={Math.round(x / 100)}` ou `(x / 100).toFixed(...)` perdem precisão decimal, impedem digitação livre de centavos e divergem entre CMS e formulários.
3. **Datas, horas e `datetime-local` crus (`318` ocorrências `dateOrTimeRawInput`):** `202` `type="date"`, `61` `type="datetime-local"` e `55` `type="time"` sem digitação livre padronizada + ícone clicável para abrir seletor visual (`Calendar` / relógio).
4. **Senhas sem alternância de visibilidade (`51` `passwordWithoutToggle`):** Campos `type="password"` sem botão acessível (`h-11 min-h-11` / `:focus-visible`) de exibir/ocultar senha.
5. **Campos numéricos e percentuais crus (`551` `type="number"`):** Suscetíveis a rolagem acidental de mouse (`wheel`), caracteres inválidos e perda de rascunho ao digitar decimais (`pt-BR` vírgula vs ponto).

## 2. Requisitos em Sintaxe EARS
- **REQ-INP-01 (Digitação Livre & Draft State):** QUANDO o usuário focar e digitar em qualquer campo numérico, percentual (`%`) ou monetário (`R$`), O SISTEMA DEVE preservar o rascunho digitado sem clamping (`Math.min`/`Math.max`) ou substituição por fallback não-zero durante a digitação, aplicando normalização e limites (`min`/`max`) apenas no evento `onBlur` ou submissão.
- **REQ-INP-02 (Moeda Canônica Unificada — `CurrencyField`):** QUANDO um formulário ou editor CMS editar valores monetários em centavos inteiros (`*_cents`), O SISTEMA DEVE utilizar `CurrencyField` (com suporte a digitação livre decimal opcional ou máscara progressiva, `currencySymbol`, `allowZero`, `allowNegative` e `onBlur` padronizado), eliminando `value={cents / 100}` e `Math.round(cents / 100)` em inputs controlados.
- **REQ-INP-03 (Data, Hora e Data+Hora com Digitação Livre + Picker por Ícone):** QUANDO o usuário interagir com campos de data (`DateField`), hora (`TimeField`) ou data+hora (`DateTimeField`), O SISTEMA DEVE permitir digitação livre em formato brasileiro (`DD/MM/AAAA`, `HH:MM`, `DD/MM/AAAA HH:MM`) OU colagem ISO, mantendo contrato externo ISO (`YYYY-MM-DD`, `HH:MM`, `YYYY-MM-DDTHH:MM`), E AO CLICAR no ícone lateral (`Calendar` ou `Clock`, área tátil acessível com `:focus-visible:ring-2`), DEVE abrir o seletor visual (`Popover` + `Calendar` / grade de horários).
- **REQ-INP-04 (Senha com Visibilidade Acessível):** QUANDO o usuário interagir com campos de senha (`PasswordField`), O SISTEMA DEVE fornecer botão lateral com `aria-label` e `:focus-visible:ring-2` para alternar entre texto oculto e visível, preservando `autoComplete` semântico.
- **REQ-INP-05 (Conformidade Apple HIG & Design Lint Gates):** TODOS os primitivos e botões de ação em inputs DEVEM respeitar altura mínima tátil (`h-11 min-h-11`), zero classes arbitrárias com colchetes (`-[...]`), zero `!important`, zero cores literais, anel `:focus-visible:ring-2`, e contrato intacto com BFF/DB (schemas Zod e colunas de persistência).

## 3. Escopo de Primitivos Canônicos (`src/components/ui/`)
1. `src/components/ui/numeric-field.tsx`: Suporte a `suffix="%"`, bloqueio de `onWheel` acidental, normalização `pt-BR` (`,` -> `.`) e `onChange` seguro.
2. `src/components/ui/currency-field.tsx`: Suporte a modo `free` (digitação livre de reais/centavos sincronizada no blur) além do modo `progressive`, preservando 100% dos 164 callers atuais.
3. `src/components/ui/password-field.tsx`: Novo primitivo canônico sobre `Input` com toggle `Eye`/`EyeOff` acessível.
4. `src/components/ui/date-time-field.tsx`: Primitivos canônicos `DateField`, `TimeField` e `DateTimeField` (digitação livre + ícone clicável que abre `Popover` com `Calendar` pt-BR e/ou seletor de hora, preservando contratos `YYYY-MM-DD`, `HH:MM`, `YYYY-MM-DDTHH:MM`).

## 4. Critérios de Verificação
- Testes unitários de regressão em Vitest provando digitação livre (`"2"` não salta para `"90"` ou `"1"`), limpeza de campo, `pt-BR` decimais, `DateField`/`TimeField`/`DateTimeField` manual + picker, `PasswordField` toggle e `CurrencyField`.
- `npm run typecheck`, `design-lint --ratchet`, `contrast-audit`, gates de segurança/BFF e `npm run build` com Exit Code 0.
