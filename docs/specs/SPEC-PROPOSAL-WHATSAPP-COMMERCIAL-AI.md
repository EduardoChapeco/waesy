# SPEC — Gerador IA de Mensagens Comerciais WhatsApp (Propostas & Oportunidades)

## 1. Contexto e Objetivo
O modal de compartilhamento WhatsApp (`ProposalShareWhatsappModal`) do editor/builder de propostas de turismo atualmente gera apenas uma mensagem estática simples, sem suporte a múltiplos formatos comerciais, estágios de funil, perfis de cliente, regras de parcelamento (adultos vs família, Campanha Black), auditoria de inconsistências ou link de oportunidade.

Esta especificação define a arquitetura do **Motor Comercial de Mensagens WhatsApp** (determinístico + IA server-side) para propostas e oportunidades.

## 2. Requisitos em Sintaxe EARS

- **REQ-01 (Múltiplos Formatos):** Quando o agente selecionar um formato (`padrao`, `ultracurto`, `curto`, `descritivo`, `emocional`, `comparativo`, `dia_a_dia`, `atualizacao`, `fechamento`, `grupo_promocional`), o sistema deve estruturar a mensagem de acordo com as regras específicas daquele formato, preservando sempre o link público da proposta (`publicUrl`) quando aplicável.
- **REQ-02 (Estágios da Conversa):** Quando o agente selecionar um estágio (`primeiro_contato`, `ja_interessado`, `nova_opcao`, `preco_melhorou`, `preco_aumentou`, `indeciso`, `fechamento`, `sumido`, `comparacao`), o sistema deve adaptar a abertura, a condução e o CTA final para o momento do funil, evitando aberturas robóticas repetitivas.
- **REQ-03 (Perfil e Tom do Cliente):** Quando o agente selecionar um perfil (`consultivo`, `emocional`, `analitico`, `familia`, `casal`), o sistema deve priorizar os argumentos de valor correspondentes (experiência/sensações, custo-benefício/logística, recreação/praticidade ou romance/gastronomia).
- **REQ-04 (Regras de Cálculo Adultos vs Família):**
  - Quando a proposta não possuir crianças (`children_count === 0`), o sistema deve apresentar valores e parcelas **por pessoa** (considerando ocupação duplo/triplo) e opcionalmente o total do grupo/casal quando aplicável.
  - Quando a proposta possuir crianças (`children_count > 0`), o sistema deve apresentar o **valor total da família** e parcelas totais.
- **REQ-05 (Campanha Black & Parcelamento Real):**
  - Enquanto `campaignMode === "black"` estiver ativo, o sistema deve aplicar as condições de Black (até 16x no cartão ou 15x no boleto sem entrada e sem juros, primeira parcela em aproximadamente 40 dias, boleto sujeito à análise de crédito) e exibir o brinde por quarto conforme a faixa de valor (`< R$ 7.000`: bolsa de viagem; `R$ 7.000 a < R$ 10.000`: 2 capas de mala; `>= R$ 10.000`: mala de bordo), caso `includeBlackGift` esteja habilitado.
  - Enquanto `campaignMode === "none"` estiver ativo, o sistema deve usar exclusivamente as condições comerciais reais informadas na proposta (`pricing` / `web_page.payment_display` / `payment_terms`), nunca presumindo parcelamento ou brindes inexistentes.
- **REQ-06 (Auditoria de Inconsistências & Alerta Interno):** Antes de gerar ou exibir a mensagem, o sistema deve auditar datas de voos vs hospedagem e campos ausentes críticos; caso encontre inconsistências, deve retorná-las em `internalAlerts` exibidos em um bloco separado da mensagem ao cliente.
- **REQ-07 (Geração via IA com Fallback Determinístico):** Ao acionar "Gerar com IA" (`generateProposalWhatsappMessageAI`), o servidor deve invocar `executeUnifiedAiCall` com o dossiê completo da proposta (e contexto opcional de oportunidade/lead compatível) e retornar a mensagem pronta para WhatsApp; em caso de indisponibilidade da IA, deve retornar o resultado do motor determinístico sem quebrar o fluxo.
- **REQ-08 (Integração com Oportunidades):** Quando houver `matchedLeads` no modal (ou oportunidade selecionada), o agente deve poder selecionar um lead compatível para preencher destinatário/contexto e gerar uma abordagem personalizada com o link da proposta.

## 3. Arquivos Autorizados
- `src/lib/tourism/proposal-whatsapp-message.ts` (novo — motor determinístico, formatos, estágios, cálculos e auditoria)
- `src/lib/tourism/__tests__/proposal-whatsapp-message.test.ts` (novo — testes unitários)
- `src/services/travel-proposal.functions.ts` (adição de `generateProposalWhatsappMessageAI`)
- `src/components/tourism/studio/proposal-share-whatsapp-modal.tsx` (UI de seleção de opções, alertas internos e botão Gerar com IA)

## 4. Critérios de Aceite
- `npm run typecheck` com Exit Code 0.
- `npx vitest run src/lib/tourism/__tests__/proposal-whatsapp-message.test.ts` passando 100%.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
