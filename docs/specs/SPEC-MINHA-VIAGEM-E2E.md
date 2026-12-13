# SPEC-MINHA-VIAGEM-E2E — Refatoração End-to-End de Reservas, Portal Minha Viagem e App do Cliente

## 1. Diagnóstico do Estado Atual (Mapeamento Forense)

### 1.1 Rotas & Superfícies Mapeadas
| Superfície | Arquivo | Papel | Gaps / Quebras Identificadas |
| :--- | :--- | :--- | :--- |
| Hub de Reservas (Redirect) | `src/routes/workspace.reservas.tsx` | Redireciona para `/workspace/pdv/comandas` | Reservas de turismo operam em `/workspace/turismo/viagens/$id` |
| Lista de Viagens (Workspace) | `src/routes/workspace.turismo.viagens.index.tsx` | Listagem e CS Onboarding | Sem atalho direto de link público com token |
| Dossiê da Viagem (Workspace) | `src/routes/workspace.turismo.viagens.$id.tsx` | Gestão completa da reserva/viagem | Upload de capa gigantesco (`aspectPreset="free"`); link `/viajante/viagem/$id` sem token mágico; sem painel unificado de Vistos/OCR/Embarques |
| Portal do Viajante (Link Direto) | `src/routes/viajante.viagem.$id.tsx` | Página enviada ao cliente | Bloqueia cliente sem login (`AUTH_REQUIRED`/`FORBIDDEN`); falta aba de Voucher Rápido, Vistos + OCR, Embarque ao Vivo e Tickets/Chat |
| Minhas Viagens (Conta Civil) | `src/routes/_store.conta.viagens.tsx` | Lista viagens do usuário logado | Aponta para `/viajante/viagem/$id` |
| App da Agência (Branded App) | `src/components/branded-app/app-client-portal-tab.tsx` | Aba Portal do Cliente no `/app/$slug` | Card sem capa; `getClientStorePortalSummaryFn` não busca por CPF/passageiro e não traz vistos/embarques/tickets |
| Modal Minha Viagem (App) | `src/components/turismo/traveler-reaccommodation-and-curation.tsx` | `AppTravelerFullTripDialog` | Falta Voucher Rápido, Vistos/Documentos + OCR, Embarque ao Vivo e Chat/Tickets embutidos |
| Embarques (Kanban) | `src/routes/workspace.turismo.embarques.tsx` | Gestão de pré-embarque e checklist | `travel_departures_kanban` não vincula nem sincroniza de volta com `/viajante/viagem/$id` e `/app/$slug` |
| Vistos Consulares | `src/routes/workspace.turismo.vistos.tsx` | Gestão de processos de visto | Não sincroniza status/anexos/OCR com o dossiê da viagem nem aparece no app do cliente |
| Helpdesk / Tickets | `src/services/support-tickets.functions.ts` | Tri-pane de atendimento | Tickets não aparecem em linha do tempo interativa dentro de `/viajante/viagem/$id` |

## 2. Requisitos em Sintaxe EARS

- **REQ-01 (Link Funcional com Token Seguro):** Quando a agência gerar ou compartilhar o link de `/viajante/viagem/$id`, o sistema DEVE incluir `?token=<public_token>` persistido em `portal_content.public_token`, permitindo acesso direto do viajante sem barreira `AUTH_REQUIRED` quando o token for válido, mantendo validação de identidade para acessos sem token.
- **REQ-02 (Upload de Capa Compacto):** Na aba Portal do Viajante de `workspace.turismo.viagens.$id.tsx`, o componente `ImageUpload` DEVE usar `variant="banner"` e `aspectPreset="cover"` dentro de contêiner limitado (`max-w-xl`), eliminando o campo vertical gigante.
- **REQ-03 (Motor de Requisitos, Vistos & OCR End-to-End):** O sistema DEVE identificar automaticamente requisitos regulatórios do destino (vistos, ETAs, vacinas, passaporte), permitir ativar/desativar cada item para o app do cliente, atualizar status (`pendente`, `em_analise`, `visto_emitido` / `concluido`), vincular arquivo/anexo e executar OCR de documento (`extractIdentityDocumentOcr`) tanto no Workspace quanto no Portal do Cliente.
- **REQ-04 (Sincronização Bidirecional com Embarques):** O dossiê do viajante (`/viajante/viagem/$id` e `AppTravelerFullTripDialog`) DEVE exibir o estágio atual do cartão em `travel_departures_kanban` e os itens de `boarding_checklist_items`, permitindo marcar/acompanhar o progresso em tempo real.
- **REQ-05 (Sincronização com Suporte/Tickets & Chat):** O Portal Minha Viagem e o App do Cliente DEVEM exibir uma aba dedicada de Tickets & Chat com a Equipe, listando chamados vinculados (`tourism_incident_tickets` / `support_tickets`) e permitindo envio de novas mensagens e anexos diretamente para a equipe.
- **REQ-06 (Aba Voucher Rápido):** O Portal Minha Viagem e o `AppTravelerFullTripDialog` DEVEM possuir uma aba dedicada "Voucher Rápido" com QR Code offline, localizador PNR copiável, dados de check-in do hotel e abertura imediata do voucher oficial.

## 3. Critérios de Aceite & Gates
- Zero erros em `npm run typecheck` e `npm run build`.
- Conformidade total com `AGENTS.md` (zero cores literais, zero `!important`, alvos táteis `h-11 min-h-11`, `:focus-visible`).
- Aprovação em `node scripts/design-lint.mjs --ratchet`.
