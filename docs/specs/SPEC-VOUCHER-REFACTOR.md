# SPEC-VOUCHER-REFACTOR — Refatoração Completa do Voucher Digital e Eliminação do Falso "QR Code de Embarque"

- **Data:** 2026-12-17
- **Escopo:** `src/lib/tourism/voucher-airline-checkin.ts`, `src/lib/tourism/voucher-airline-checkin.test.ts`, `src/components/tourism/vouchers/VoucherWebShowcase.tsx`, `src/components/tourism/vouchers/VoucherCanvasRenderer.tsx`, `src/components/tourism/vouchers/VoucherSidebarEditor.tsx`, `src/routes/_store.voucher.$token.tsx`, `src/types/travel-vouchers.ts`

## 1. Contexto e Problema
O voucher digital de viagem atualmente exibe o rótulo "Documento Oficial de Embarque" e dois gatilhos duplicados para "QR Code de Embarque" cujo conteúdo é apenas a URL pública da própria página web. Isso induz o viajante ao erro operacional no aeroporto, pois o cartão de embarque (QR Code de embarque aéreo) é emitido exclusivamente pela companhia aérea no check-in (utilizando o Localizador/PNR). Além disso, a página pública apresenta cabeçalho duplicado com o Hero, repetição do código do voucher 3 vezes acima da dobra, barra de abas sticky oculta atrás do header, ausência de faixa executiva de resumo, e inconsistências de mapeamento de campos entre a visão Web e a Lâmina PDF.

## 2. Requisitos em Sintaxe EARS
1. **UBÍQUO:** O sistema de vouchers de viagem DEVE substituir toda nomenclatura de "Documento Oficial de Embarque" e "QR Code de Embarque" por "Voucher de Viagem" / "Voucher de Serviços Confirmados", deixando explícito que o cartão de embarque aéreo (QR Code) é emitido diretamente pela companhia aérea no check-in.
2. **QUANDO** o viajante abrir a página web pública do voucher (`/_store/voucher/$token`), **O SISTEMA DEVE** remover botões de "QR Code de Embarque" do Hero e exibir uma única identidade limpa (sem duplicar logo, nome da agência, código do voucher e botão "Minha Viagem" entre a barra superior e o Hero).
3. **QUANDO** o voucher possuir trechos aéreos (`flights.length > 0`), **O SISTEMA DEVE**:
   - Exibir orientação operacional clara no bloco de Voos indicando que o check-in e o cartão de embarque (QR Code oficial) são emitidos no site ou aplicativo da companhia aérea usando o Localizador (PNR).
   - Extrair e sanitizar o localizador (`airline_locator || locator || pnr || gds_locator` via `sanitizePlaceholderCode`), oferecendo botão tátil (`h-11 min-h-11`) de cópia em 1 toque com feedback visual imediato.
   - Resolver automaticamente o portal oficial de check-in online da companhia aérea a partir do nome ou código IATA (`LA`, `G3`, `AD`, `TP`, `CM`, `AR`, `AV`, `AA`, `AF`, `IB`, etc.) e exibir botão externo "Check-in na Cia Aérea" quando reconhecida.
4. **QUANDO** o voucher possuir hospedagens (`hotels.length > 0`), **O SISTEMA DEVE** oferecer botão tátil de cópia do código de confirmação da reserva (quando presente) e link direto para abrir a localização do hotel no Google Maps.
5. **QUANDO** o voucher possuir viajantes, datas ou serviços, **O SISTEMA DEVE** exibir uma faixa de resumo executivo no Hero (datas da viagem, quantidade de viajantes, resumo de serviços confirmados e localizador principal copiável, quando houver) sem truncar títulos ou nomes.
6. **SE** a aba "O que fazer no destino" não possuir dicas, passeios, lugares curados nem roteiro cadastrado, **O SISTEMA DEVE** omitir a aba da barra de navegação (Regra B.33 — Omissão Dinâmica de Estados Vazios).
7. **QUANDO** o voucher for renderizado em Lâmina PDF (`VoucherCanvasRenderer`), **O SISTEMA DEVE** manter o QR Code opcional estritamente rotulado como "Versão Digital" (para leitura no papel impresso abrir o voucher atualizado no celular), além de incluir aviso de check-in da companhia aérea no bloco de voos.
8. **QUANDO** o agente editar o voucher no Studio (`VoucherSidebarEditor`), **O SISTEMA DEVE** descrever o toggle `show_qr_code` como "QR Code da Versão Digital (PDF)" e o template A4 como "Voucher estruturado para impressão e PDF".

## 3. Invariantes e Gates de Design
- Zero `!important` (DL-04), zero classes arbitrárias `[...]` (DL-02), zero cores hex literais em novos blocos (DL-01), zero `text-white`/`bg-white` literais (DL-18).
- Alvos táteis mínimos de 44px (`h-11 min-h-11`) e `:focus-visible:ring-2` em todos os controles interativos (DL-14, DL-15).
- Zero Containeritis (`DL-31`), zero `truncate` em títulos, nomes de viajantes ou códigos críticos (C.1.1).
- Preservar compatibilidade total de contrato de dados (`VoucherStudioDTO`, `studio_config.show_qr_code`) e testes existentes.

## 4. Critérios de Aceite e Evidências
- Testes unitários de resolução de check-in aéreo e sanitização de localizador passando via `vitest`.
- Testes existentes do módulo de vouchers (`travel-voucher-studio-e2e.test.ts`, `travel-public-voucher-projection.test.ts`, `voucher-emergency-defaults.test.ts`) passando sem regressão.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
