# SPEC-001 (EARS) — Ondas 1–5: Turismo, Piloto Chapecó e Copilot Agêntico

- **Status:** `APROVADA_PELO_TITULAR` (2026-12-12)
- **Branch:** `feat/tourism-copilot-e2e-waves-1-5` (base `main @ 3c39ff31`)
- **Escopo:** Execução ponta a ponta das Ondas 1 a 5 no repositório Waesy com mutações cirúrgicas, expansão compatível de banco e testes multi-tenant sintéticos A × B (sem ações externas reais).

## Requisitos EARS
1. **Onda 1 (Replay SQL & RLS CI):** **WHEN** o workflow `sql-replay-rls.yml` executa sobre um container Postgres 17 descartável, **THE SYSTEM SHALL** aplicar as migrations from-zero, executar verificação de segunda passagem, auditar `SECURITY DEFINER` sem `search_path` e validar isolamento Tenant A × Tenant B via `SET ROLE`.
2. **Onda 2 (Copilot Durável & Políticas por Unidade):** **THE SYSTEM SHALL** suportar os estados duráveis `awaiting_approval` (`AWAITING_APPROVAL`) e `uncertain_outcome` (`UNCERTAIN_OUTCOME`) em `copilot_executions`, vincular aprovações a `(store_id, execution_id, actor_id, tool_name, target_ref, payload_sha256, expires_at)` e versionar regras operacionais por `(store_id, unit_id, effective_from)`.
3. **Onda 3 (Piloto Chapecó — Leitura + Rascunho):** **WHEN** um documento/texto de viagem é ingerido via `ingestTravelDocument`, **THE SYSTEM SHALL** deduplicar por `content_sha256` e pela chave composta `(store_id, unit_id, operator_code, stable_external_id, source_kind)`, preservar evidência por campo, calcular pendências determinísticas (`missing_signed_contract`, `open_document_conflicts`, `missing_payment_confirmation`, `missing_voucher_or_ticket`, `boarding_window_attention`) sem inferir pagamento/assinatura/emissão por assunto de e-mail, bloquear emissão sem contrato assinado conforme política da unidade, e expor a ferramenta `READ` `tourism_get_trip_reconciliation_brief` no Copilot canônico com `assertStoreAccess`.
4. **Onda 4 (Arte Limpa & Projeção Trello Idempotente):** **WHEN** o pacote do viajante ou arte de divulgação é gerado, **THE SYSTEM SHALL** remover localizador/PNR, QR code, CPF, passaporte, telefone e e-mail da arte pública e gerar projeção unidirecional Trello indexada por `trip_id` sem duplicar cartões.
5. **Onda 5 (Check-in Ida/Volta & Reacomodação):** **WHEN** um caso de reacomodação é registrado ou aprovado em `travel-reaccommodation.functions.ts`, **THE SYSTEM SHALL** invalidar monitores de check-in obsoletos (`invalidated_by_reaccommodation`), calcular janelas por companhia/trecho/fuso local (incluindo consulta prévia e elegibilidade LATAM auto-check-in) e impedir declaração pessoal/escolha paga não autorizada.

## Rollback
- Migrations puramente aditivas (colunas nullable, índices parciais e tabelas novas com RLS `ENABLE` + `FORCE`).
- Rollback de código via revert da branch/PR isolado sem impacto em dados existentes.
