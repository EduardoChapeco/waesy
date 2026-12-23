# SPEC-20261223 — Capas Avançadas, Governança por Etapa, Múltiplos Responsáveis e IA Ao Vivo

**Data:** 2026-12-23
**Status:** Aprovada para execução
**Decisão associada:** `DEC-689`

## 1. Contexto e Objetivo
Unificar e expandir três pilares transversais do ecossistema Waesy Kanban, CRM e IA:
1. **Editor de Personalização de Capa (padrão Trello):** seletor avançado de cor com hex customizado e conta-gotas (`EyeDropper`), gradientes semânticos, animações sutis acessíveis (`prefers-reduced-motion`), upload de ícone/selo personalizado (`iconImageUrl`), novos modos de exibição (`header`, `full`, `stripe`), altura/posição de imagem e recorte aprimorado no `ImageCropperDialog` (proporções múltiplas, zoom, rotação, reset e fallback CORS).
2. **Múltiplos Responsáveis e Governança por Etapa em Todos os Kanbans:** suporte a `assignee_ids` (`UUID[]`) em tarefas e leads/CRM, além de regras configuráveis por coluna em `kanban_stage_configs` (`phase_rules` / `automations`): troca automática de responsável ao entrar na etapa (handoff), bloqueio de edição por etapa/responsável/pessoa/cargo (UI + BFF zero-trust), etapa de revisão com aprovadores e ocultação automática (imediata, após N dias ou para não-responsáveis).
3. **Inteligência de Demandas Ao Vivo e Detecção de Proposta Enviada:** enriquecer `whatsapp-ai-orchestrator.server.ts`, `whatsapp-memory-layers.server.ts` e `travel-proposal.functions.ts` para reconhecer propostas enviadas em tempo real (inclusive via texto/link enviado pela equipe no WhatsApp), refletir etapa, dossiê estruturado e status comercial sem intervenção manual.

## 2. Requisitos em Sintaxe EARS

### 2.1 Personalização Avançada de Capas
- **REQ-01 (Quando):** QUANDO o usuário abrir o seletor de capa (`TaskCardCoverPicker`), o sistema DEVE exibir os estilos `Faixa / Topo`, `Cor no Card` e `Borda Lateral`, paleta de tokens semânticos, seletor avançado de cor customizada com input hexadecimal, botão de conta-gotas nativo (`EyeDropper` com fallback gracioso quando não suportado), presets de gradiente, presets de animação (`none`, `shimmer`, `pulse`, `gradient_flow`, `glow`), controles de altura da capa (`compact`, `default`, `tall`), enquadramento vertical (`top`, `center`, `bottom`), upload de imagem com recorte e upload de ícone/selo personalizado.
- **REQ-02 (Enquanto):** ENQUANTO `CARD_COLOR_PRESETS` existir em `src/lib/tasks/card-appearance.ts`, o sistema NÃO DEVE conter códigos hexadecimais literais nessas classes; cores customizadas selecionadas pelo usuário DEVEM ser aplicadas via CSS custom properties (`--dyn-bg`, `--dyn-fg`, `--dyn-bdr`) e classes utilitárias `waesy-dyn-*` em `src/styles.css`.
- **REQ-03 (Onde):** ONDE animações de capa forem renderizadas, o sistema DEVE desativá-las automaticamente sob `@media (prefers-reduced-motion: reduce)`.
- **REQ-04 (Quando):** QUANDO o usuário selecionar uma imagem de anexo existente como capa, o sistema DEVE preservar `mode`, `colorToken`, `showColorWithImage`, `iconToken`, `iconImageUrl`, `gradientPreset` e `animationPreset`.
- **REQ-05 (Quando):** QUANDO o usuário abrir `ImageCropperDialog` para capa ou recorte livre, o sistema DEVE permitir alternar proporção (quando não travado), ajustar zoom, girar 90 graus, resetar enquadramento e tentar fallback CORS (`fetch` -> `blob`/`dataURL`) ao recortar imagens remotas.

### 2.2 Múltiplos Responsáveis e Governança por Etapa
- **REQ-06 (Ubíquo):** O sistema DEVE suportar múltiplos responsáveis (`assignee_ids: uuid[]`) em `workspace_tasks` e `leads_crm`, mantendo compatibilidade retroativa com colunas singulares (`assigned_to_profile_id` e `assigned_to`).
- **REQ-07 (Quando):** QUANDO um card for movido para uma etapa com `auto_assign_profile_ids` configurado, o sistema DEVE aplicar o modo `auto_assign_mode` (`replace`, `append` ou `keep`), atualizar `assignee_ids` e registrar evento de auditoria na linha do tempo.
- **REQ-08 (Se):** SE uma etapa possuir `lock_editing_to_assignees = true` ou `allowed_editor_profile_ids` / `allowed_editor_roles` restritivos, ENTÃO o BFF (`tasks.functions.ts` e `crm.functions.ts`) DEVE bloquear mutações de conteúdo e exclusão por usuários não autorizados (exceto `platform_admin`, `owner` ou `admin` quando permitido), retornando erro explícito em português; a UI DEVE exibir selo de bloqueio e desabilitar controles de edição.
- **REQ-09 (Se):** SE uma etapa possuir `is_review_stage = true`, ENTÃO o sistema DEVE exibir selo de revisão e destacar os aprovadores designados (`review_approver_profile_ids`).
- **REQ-10 (Se):** SE uma etapa possuir `auto_hide_on_enter = true`, `auto_hide_after_days > 0` ou `hide_from_non_assignees = true`, ENTÃO o Kanban DEVE ocultar esses cards da visão padrão e oferecer um botão alternador explícito para exibir cards ocultos.
- **REQ-11 (Ubíquo):** O modal `KanbanColumnCustomizerModal` DEVE expor os controles de governança de etapa (auto-responsável, bloqueio de edição, etapa de revisão, ocultação automática) para todos os módulos de Kanban, carregando membros reais da loja.

### 2.3 IA Ao Vivo, Onboarding e Detecção de Proposta Enviada
- **REQ-12 (Quando):** QUANDO uma mensagem da equipe no WhatsApp contiver evidência de envio de proposta/orçamento (link `/proposta/`, `/p/`, PDF/valor comercial formalizado ou envio explícito de proposta) OU quando uma `travel_proposal` for criada/atualizada com status `sent`, o sistema DEVE registrar `proposal_sent_at`, sincronizar o estágio do lead no Kanban para proposta enviada (quando ainda em estágio inicial), e refletir esse status no contexto ao vivo da IA.
- **REQ-13 (Enquanto):** ENQUANTO a IA orquestrar respostas ao vivo (`whatsapp-ai-orchestrator.server.ts`), o sistema DEVE incorporar no contexto o estágio atual do Kanban, regras de revisão/bloqueio da etapa, múltiplos responsáveis, status real de proposta enviada (incluindo detecção por histórico de mensagens da equipe) e dossiê estruturado de demanda para compreender solicitações em qualquer nicho.

## 3. Invariantes de Segurança, Design e Compatibilidade
- Zero `!important`, zero hex literal em componentes de UI, zero classes arbitrárias com colchetes, grade de 4px, alvos móveis `>= 44px` (`h-11`), `:focus-visible:ring-2`.
- RLS e `store_id` preservados em todas as consultas e migrações; zero enfraquecimento de testes existentes (`kanban-projects-supercards-and-inbox.test.ts`, `tasks-pipefy-engine.test.ts`).
- `write_file` restrito a arquivos virgens; `edit_file` cirúrgico para arquivos existentes.

## 4. Critérios de Aceite e Evidências
- Migração SQL idempotente criada em `supabase/migrations/20271223020000_kanban_multi_assignees_and_stage_governance.sql`.
- Testes unitários e de contrato cobrindo: normalização de capa customizada/gradiente/animação/altura/posição, `evaluateCardEditPermission`, `resolveStageAutoAssignees`, `shouldHideCardInStage`, detecção de proposta enviada ao vivo, e preservação de contratos de cobertura.
- `check-bff-table-contracts.mjs`, `check-bff-column-contracts.mjs`, `design-lint.mjs --ratchet`, `tsc --noEmit` e `npm.cmd run build` com saída 0.
