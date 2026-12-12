# SPEC-ONBOARDING-CONFIG-E2E — Refatoração End-to-End do Onboarding e Configurações

## 1. Contexto e Diagnóstico
Auditoria no fluxo `/workspace/onboarding` ➔ `/workspace/configuracoes` ➔ `/workspace/onboarding/revisao` identificou 6 quebras estruturais:
1. **Desconexão Políticas vs. Contratos (Turismo):** O card "Contratos & Políticas de Viagem" aponta para `/workspace/configuracoes?tab=politicas`, que exibia apenas 3 campos genéricos de e-commerce sem regras de embarque ANAC, validade de cotações, modelo padrão ou vínculo com `/workspace/turismo/contratos`.
2. **Perda de Dados em `_savePolicies`:** `workspace.configuracoes.index.tsx` enviava apenas `{ privacy_policy, return_policy, terms }`, fazendo `_savePolicies` sobrescrever `quotation_policy`, `sensitive_data_policy`, `cancellation_policy` e `custom_policies` com strings vazias.
3. **Falso Pendente em `store_payment`:** `_getOnboardingStatus` verificava apenas `pix_key`, ignorando `payment_processing_mode === "platform_gateway"`, métodos manuais (`manual_payment_methods`) e `store_payment_settings`.
4. **Hardcoding de Gastronomia em `/workspace/onboarding/revisao`:** Agências de turismo clicando em "Importar Tarifários e Vouchers" viam "Cardápio Capturado" e "Nome do Prato/Produto".
5. **Desatualização Pós-Importação:** `<MagicOnboardingCard />` em `/workspace/onboarding` não recebia `storeId` nem `onSuccess` para invalidar o router após importação.
6. **Ausência de Agrupamento e Estados Parciais:** `/workspace/onboarding` listava todas as etapas sem agrupamento por fase e exibia `partially_configured` e `locked` como "Pendente".

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Preservação de Políticas):** QUANDO `savePolicies` for invocado com subconjunto de campos, O sistema DEVE preservar os campos preexistentes de `settings.policies` (incluindo `quotation_policy`, `cancellation_policy`, `sensitive_data_policy`, `boarding_rules` e `custom_policies`) sem sobrescrever com vazio.
- **REQ-02 (Políticas Nichadas & Contratos):** QUANDO o usuário acessar `/workspace/configuracoes?tab=politicas`, O sistema DEVE exibir campos adaptados ao nicho (incluindo Regras de Embarque ANAC e Validade de Cotações para Turismo), botão de preenchimento de modelo padrão editável e atalho direto para o módulo de Contratos (`/workspace/turismo/contratos` ou `/workspace/contratos`).
- **REQ-03 (Cálculo Fidedigno de Pagamento):** QUANDO `_getOnboardingStatus` avaliar `store_payment`, O sistema DEVE considerar configurado se existir `pix_key`, OU `payment_processing_mode === "platform_gateway"`, OU método manual ativo em `manual_payment_methods`, OU configuração em `store_payment_settings`.
- **REQ-04 (Guia de Ativação Organizado):** QUANDO `/workspace/onboarding` renderizar as etapas, O sistema DEVE agrupar por fase (`fundamentos`, `operacao`, `catalogo`, `conversao`, `divulgacao`), distinguir visualmente `partially_configured` ("Parcial") e `locked` ("Bloqueado"), e conectar `MagicOnboardingCard` ao `storeId` e `router.invalidate()`.
- **REQ-05 (Revisão Multimodal Nichada):** QUANDO `/workspace/onboarding/revisao` carregar, O sistema DEVE adaptar títulos e rótulos de campos ao nicho da empresa ativa.

## 3. Arquivos Autorizados
- `src/services/store.functions.ts`
- `src/services/onboarding.functions.ts`
- `src/lib/niches/niche-ssot.ts`
- `src/routes/workspace.configuracoes.index.tsx`
- `src/routes/workspace.onboarding.index.tsx`
- `src/routes/workspace.onboarding.revisao.tsx`
- `src/routes/__tests__/m4-onboarding-contract.test.tsx`
- `src/services/__tests__/store-onboarding-integrity.test.ts`
- `docs/design/DECISIONS.md`

## 4. Critérios de Aceite
- Testes unitários de regressão cobrindo REQ-01 a REQ-05 passando no Vitest.
- `npm run typecheck` e `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
