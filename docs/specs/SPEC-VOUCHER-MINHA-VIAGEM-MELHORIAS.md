# SPEC-VOUCHER-MINHA-VIAGEM-MELHORIAS

## 1. Objetivo
Aprimorar o fluxo completo de **Minha Viagem** e **Voucher (Web e PDF/PNG)** no ecossistema de Turismo Waesy:
1. Disponibilizar botões diretos de **"Ver no App (Minha Viagem)"** e **"Copiar Minha Viagem"** no cabeçalho da viagem (`workspace.turismo.viagens.$id.tsx`) e link de retorno para **"Minha Viagem"** no voucher público (`VoucherWebShowcase.tsx` / `_store.voucher.$token.tsx`).
2. Elevar a qualidade visual do voucher (Web e PDF) com **mais cor semântica** (tokens de paleta, sem hex hardcoded nos componentes) e **separação clara de Voos de Ida e Voos de Volta** (reutilizando `resolveFlightSegmentDirection`).
3. Garantir funcionamento confiável do gerador de **PDF e PNG** (`VoucherCanvasRenderer.tsx` + `workspace.turismo.viagens.$id.tsx` + `pdf-export.ts`), adicionando `break-inside-avoid` / `data-pdf-block` e `forceLoadElementImages`.
4. Adicionar abas explícitas **"O que fazer no destino"** e **"Emergência"** (sempre com números locais e contatos da agência/plantão) tanto no **Voucher** (Web com abas + PDF com blocos estruturados + edição no `VoucherSidebarEditor.tsx`) quanto em **Minha Viagem** (`viajante.viagem.$id.tsx`).

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Acesso Minha Viagem):** Quando o agente abrir a tela de detalhes da viagem (`/workspace/turismo/viagens/$id`), o cabeçalho deve exibir botões táteis (`h-11`) **"Ver no App"** (abrindo `/viajante/viagem/$id`) e **"Copiar Minha Viagem"**. Quando o viajante abrir o voucher público (`/voucher/$token`) vinculado a uma viagem, deve haver um botão **"Minha Viagem"** direcionando para `/viajante/viagem/$id`.
- **REQ-02 (Separação Ida/Volta e Cor no Voucher):** Quando o voucher possuir voos, tanto `VoucherWebShowcase` quanto `VoucherCanvasRenderer` devem classificar cada segmento via `resolveFlightSegmentDirection` e renderizar **Voo de Ida** e **Voo de Volta** com identificação visual colorida distinta, timeline origem → destino, horários, localizador, bagagem e assento.
- **REQ-03 (Abas O que fazer no destino & Emergência no Voucher):** O `VoucherWebShowcase` deve oferecer navegação por abas (`Embarque & Serviços`, `O que fazer no destino`, `Emergência`), mantendo `Lâmina PDF` (`VoucherCanvasRenderer`) com todas as seções completas incluindo dicas do destino e números de emergência locais + agência.
- **REQ-04 (Emergência Local + Nossos Números em Minha Viagem e Voucher):** A aba `Emergência` no Voucher e em `viajante.viagem.$id.tsx` deve exibir sempre: (a) **Nossos Contatos** (agência, WhatsApp/plantão 24h, seguro viagem) e (b) **Números Locais de Emergência** (190, 192, 193, 191, 199 + contatos locais cadastrados).
- **REQ-05 (Estabilidade PDF/PNG):** `VoucherCanvasRenderer` deve marcar blocos com `break-inside-avoid` e `data-pdf-block` para evitar cortes ao meio na paginação A4 de `exportElementAsPdf`, e `workspace.turismo.viagens.$id.tsx` deve exportar `#voucher-canvas` após `forceLoadElementImages`.

## 3. Arquivos no Escopo
- `src/types/travel-vouchers.ts`
- `src/lib/tourism/voucher-emergency-defaults.ts` (novo helper compartilhado para números locais e classificação)
- `src/components/tourism/vouchers/VoucherWebShowcase.tsx`
- `src/components/tourism/vouchers/VoucherCanvasRenderer.tsx`
- `src/components/tourism/vouchers/VoucherSidebarEditor.tsx`
- `src/routes/workspace.turismo.viagens.$id.tsx`
- `src/routes/_store.voucher.$token.tsx`
- `src/routes/viajante.viagem.$id.tsx`
- Testes unitários de regressão para separação de voos, contatos de emergência locais/agência e paginação PDF.
