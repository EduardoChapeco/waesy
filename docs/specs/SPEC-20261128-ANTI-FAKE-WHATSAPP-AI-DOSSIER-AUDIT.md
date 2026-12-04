# SPEC-20261128-ANTI-FAKE-WHATSAPP-AI-DOSSIER-AUDIT

## 1. Contexto e Escopo
Auditoria forense completa de 4 frentes (`TourismPipeCardDossier`, Omnichannel/WhatsApp IA, CRM Turismo/OCR e varredura global de módulos/fakes) disparada após `Auto-preencher Ficha do WhatsApp com IA` retornar sucesso falso (`"Campos extraídos do histórico do WhatsApp!"`) sem WhatsApp conectado e sem validação de módulo ativo.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (SSOT de Conexão Real do WhatsApp):** WHEN qualquer operação ler ou enviar mensagens via WhatsApp integrado (`whatsapp_channel_instances`), o sistema SHALL validar `is_active = true`, `status = 'connected'`, `public_config.session_revoked !== true` e ausência de estado diagnóstico degradado (`session_revoked`, `disconnected`, `gateway_unreachable`, `tunnel_unavailable`). Instâncias `draft`, `pending`, `disconnected`, `degraded`, `error` ou `revoked` SHALL ser rejeitadas.
- **REQ-02 (Gating Real de Módulos nos BFFs):** WHEN qualquer BFF executar funções de WhatsApp/Atendimento (`module_omnichannel_whatsapp`) ou IA/Copilot (`module_ai_copilot_voice`), o servidor SHALL verificar entitlement ativo da loja (`requireStoreModuleAccess`), bloqueando lojas sem o módulo habilitado ou com módulo explicitamente desativado (`settings.disabled_modules`) ou assinatura bloqueada (`past_due`/`cancelled`).
- **REQ-03 (Proibição de Sucesso Fake no Auto-preenchimento do WhatsApp):** WHEN `autoFillLeadDossierFromChatAi` for invocado, o BFF SHALL exigir (1) módulo `module_omnichannel_whatsapp` ativo, (2) módulo `module_ai_copilot_voice` ativo, (3) instância WhatsApp realmente conectada na loja, (4) conversa WhatsApp real vinculada ao lead e (5) histórico real com mensagens. Se qualquer pré-requisito falhar ou zero campos novos forem extraídos do histórico, SHALL retornar erro/aviso honesto — jamais `toast.success` ecoando dados já presentes na ficha.
- **REQ-04 (Honestidade em Copiloto SDR, Turismo IA, Áudio e Envios WhatsApp):** WHEN `buildMultiNicheCopilotContextAndReply`, `generateTourismAiCopilotReply`, `generateSmartContextualAiReply`, `dispatchDocumentViaStoreWhatsApp`, `sendAiVoiceNoteToWhatsApp`, `_sendChatMessage`, `_openOrCreateWhatsAppThreadForLead`, `toolDispatchWhatsAppApproval`, `triggerWorkflowExecution`, `hot-offers` ou `dispatchRadarOpportunityViaWhatsAppFn` operarem, SHALL rejeitar instâncias desconectadas, nunca mascarar falhas de envio/IA/TTS como sucesso, nunca gravar na tabela depreciada `whatsapp_outbox_queue` e sinalizar honestamente quando houve fallback determinístico.
- **REQ-05 (Persistência Real no Dossiê do Lead — Zero Perda no Reload):** WHEN o usuário criar/editar/excluir checklists, enviar/remover anexos (ou salvar documento do Studio), criar/alternar lembretes (`follow_up_at`), salvar inspirações/anamnese/plano financeiro ou salvar viajantes em `TourismPipeCardDossier`, o sistema SHALL persistir de fato no Supabase (`updateLeadDetails` + `saveLeadTravelerDossiers`), preservando os demais campos do lead em saves parciais (sem zerar destino/datas/pax), unificando o schema de viajantes (`document_cpf`/`document_rg`/`visas`/`vaccines`) e exibindo `toast.success` somente após confirmação real do servidor.
- **REQ-06 (Erradicação de Provas Forenses e Scores Fabricados — `AGENTS.md` B.33):** O dossiê e seus BFFs SHALL jamais fabricar provas forenses LGPD no cliente (IP hardcoded `177.136.241.112`, geolocalização fixa ou SHA-256 vazio), jamais presumir `lgpd_consent = true` por default, exigir autenticação e verificação de erro SQL em `legal-telemetry.functions.ts` e `crm.functions.ts` (`addCustomerClinicalRecord`, `saveTravelerPreferences`, `grantCustomerStoreCredit`), e remover scores/vistos sintéticos (`70/100`, `100 pts`, visto `Estados Unidos B1/B2`, `covid_doses_count: 2`, split 45/40/15%, banner WA fake em `QuickCustomerProfileModal`).
- **REQ-07 (Erradicação Global de Fakes de IA/OCR/KYC):** `processOperatorQuoteOcr`, `parseTravelMediaAI`, `parseUniversalDocumentOCR`, `extractContractDataFromOcr`, `verifyTravelerDocumentMatch`, `parseTravelIntentFromTextAI`, `submitAndClassifyHotelReview`, `SeoGeoOptimizationPanel`, `BuilderWixStudioPanels` e `whatsapp-leads-inbox` SHALL propagar falhas reais de IA/OCR sem fabricar `"Destino a Definir"`, sem auto-aprovar KYC 100% comparando texto digitado consigo mesmo, sem atribuir nota `5.0` falsa em erro e sem usar `setTimeout` simulando IA.

## 3. Arquivos no Escopo
- `src/lib/whatsapp/whatsapp-connection-ssot.server.ts` (novo)
- `src/lib/auth-guards.server.ts`
- `src/services/whatsapp-messaging.functions.ts`
- `src/services/omnichannel-ai-copilot.server.ts`
- `src/services/chat/customer-tasks-and-portal.functions.ts`
- `src/services/chat.functions.ts`
- `src/services/chat-quick-actions.functions.ts`
- `src/services/whatsapp-voice-ai.functions.ts`
- `src/services/whatsapp-outbox.worker.ts`
- `src/services/whatsapp-corporate-travel-tools.server.ts`
- `src/services/automation.functions.ts`
- `src/services/hot-offers.functions.ts`
- `src/services/opportunity-radar.functions.ts`
- `src/services/legal-telemetry.functions.ts`
- `src/services/crm.functions.ts`
- `src/services/travel-operator-ocr.functions.ts`
- `src/services/travel-ai-extractor.functions.ts`
- `src/services/travel-intent-ai.functions.ts`
- `src/services/multimodal-ocr.functions.ts`
- `src/services/contracts.functions.ts`
- `src/services/travel-issuance-guard.functions.ts`
- `src/services/travel-reviews.functions.ts`
- `src/lib/travel/travel-intent-parser.ts`
- `src/components/tourism/crm/TourismPipeCardDossier.tsx`
- `src/components/tourism/crm/anamnese-doc-editor.tsx`
- `src/components/tourism/crm/lead-reminders-manager.tsx`
- `src/components/tourism/shared/travel-intent-ai-importer.tsx`
- `src/components/tourism/promotional-flyer/travel-ai-importer-banner.tsx`
- `src/components/documents/UniversalDocumentStudio.tsx`
- `src/components/documents/multimodal-ocr-uploader.tsx`
- `src/components/contracts/contract-workspace-studio.tsx`
- `src/components/crm/QuickCustomerProfileModal.tsx`
- `src/components/crm/LeadInspirationMoodboard.tsx`
- `src/components/atendimento/AtendimentoChatWorkspace.tsx`
- `src/components/seo/SeoGeoOptimizationPanel.tsx`
- `src/components/admin/builder/BuilderWixStudioPanels.tsx`
- `src/components/workspace/crm/whatsapp-leads-inbox.tsx`
- `src/routes/workspace.turismo.index.tsx`
- `src/routes/workspace.comercial.tsx`
- `src/services/__tests__/anti-fake-whatsapp-ai-and-module-gates.test.ts` (novo)
- `docs/design/DECISIONS.md` (`DEC-588`)
