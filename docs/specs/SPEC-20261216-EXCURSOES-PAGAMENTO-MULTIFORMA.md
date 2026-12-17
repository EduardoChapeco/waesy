# SPEC-20261216-EXCURSOES-PAGAMENTO-MULTIFORMA

Origem: auditoria aprovada em 2026-12-16 (artefato `auditoria_excursoes_layout_pagamentos.md`).
Escopo desta spec: Ondas 0 e 1 (sem SQL). Ondas 2-7 dependem de autorização explícita (B.31).

## 1. Requisitos (EARS)

- **REQ-01 (SSOT de meios):** O sistema DEVE expor um único enum de meios de pagamento (`cash, pix, debit, credit, transfer, boleto, carne, voucher_credit, operator_billed, other`) em `src/lib/payments/tender.ts`.
- **REQ-02 (Adaptadores):** QUANDO um módulo legado fornecer um valor de meio de pagamento, o sistema DEVE convertê-lo para o enum canônico via `normalizePaymentMethod`, sem perder a distinção crédito/débito, e retornar `other` apenas para valores desconhecidos.
- **REQ-03 (Compatibilidade de saída):** O sistema DEVE converter o meio canônico para os vocabulários legados de caixa (`toCashRegisterMethod`) e de caixa de viagem (`toTourCashMethod`), de modo que `credit` nunca vire `other` indevidamente onde o destino aceita crédito.
- **REQ-04 (Validação de soma):** QUANDO uma venda tiver N formas de pagamento, `validateTenders` DEVE rejeitar valores não inteiros, negativos ou zero, parcelas fora de 1..48, soma superior ao total (pagamento a maior) e retornar o saldo restante em centavos.
- **REQ-05 (Classificação):** `summarizeTenders` DEVE separar o valor recebido (`paid`), a receber (`pending`/`billed`) e o saldo não alocado, em centavos inteiros.
- **REQ-06 (Parcelamento):** `splitInstallments` DEVE dividir um valor em N parcelas somando exatamente o total (resto na primeira parcela) com vencimentos mensais.

## 2. Invariantes
- Dinheiro sempre em centavos inteiros; sem `parseFloat`.
- Módulo puro: sem imports de UI, DOM ou Supabase.
- Nenhuma alteração em dados ou schema nesta fase.

## 3. Perguntas em aberto (não bloqueiam Ondas 0-1)
1. Receita da excursão própria: bruta ou margem?
2. Taxa de assento: receita da agência ou repasse?
3. Política padrão de reembolso/multa.
Até a resposta, nenhuma regra contábil é codificada.

## 4. Evidência esperada
- `src/lib/payments/tender.test.ts` verde.
- `design-lint` sem novas violações (arquivos sem UI).
- Registro em `docs/design/DECISIONS.md` (DEC-663).
