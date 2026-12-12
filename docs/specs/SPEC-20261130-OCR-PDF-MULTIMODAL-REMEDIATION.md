# SPEC-20261130: Remediação End-to-End de OCR, Leitura de PDFs e Visão Multimodal

**Status:** Aprovado para Execução (Solicitação direta end-to-end do usuário)  
**Data:** 2026-11-30  
**Runtime Alvo:** Cloudflare Pages / Workers (`compatibility_flags = ["nodejs_compat"]`) + Browser React  

---

## 1. Mapa End-to-End Existente (Engines, Gateways e Consumidores)

### 1.1 Engines de Extração Mecânica e Parsing de Documentos
| Módulo | Arquivo | Papel |
| :--- | :--- | :--- |
| Extrator Mecânico Server | `src/services/mechanical-document-extractor.server.ts` | Extrai texto de PDF (`extractPdfTextPureNode`), imagens embutidas (`extractFirstEmbeddedJpegFromPdf`) e tenta binários locais (`pdfinfo`, `pdftotext`, `tesseract`). |
| Parser Contratual | `src/lib/contracts/document-file-parser.ts` | Processa `.docx`, `.md`, `.txt`, `.pdf` e imagens no cliente para o Studio de Contratos. |
| Normalizador de Cotações B2B | `src/lib/tourism/quote-ocr-normalizer.ts` | Pós-processamento determinístico de cotações (centavos, voos, hotéis, transfers combinados). |

### 1.2 Gateways & Orquestradores de IA Multimodal
| Módulo | Arquivo | Papel |
| :--- | :--- | :--- |
| Orquestrador Unificado | `src/services/api-orchestrator.functions.ts` | `executeUnifiedAiCall()` — pool multi-provedor (`gemini`, `anthropic`, `openai`, `openrouter`, `groq`) com BYOK, `api_key_pools`, quarentena e telemetria. |
| Gateway Core (Porta Única) | `src/services/ai-core-gateway.functions.ts` | `executeAiCoreGateway()` e `executeAiCoreGatewayStream()` — roteamento por `AITaskType`, circuit breaker, cache e streaming SSE. |
| Registro de Provedores | `src/lib/ai/provider-registry.ts` | Definições de modelos padrão e fallback para `ai-pool.ts`. |

### 1.3 Features Consumidoras End-to-End
| Feature | BFF / Server Function | UI / Rota / Canal |
| :--- | :--- | :--- |
| Copilot Principal (Workspace & Vitrine) | `src/services/ai-conversations.functions.ts` (`uploadCopilotMultimodalAttachment`, `resolveCopilotAttachments`) + `src/services/copilot-react-orchestrator.ts` | `src/components/chat/ai-chat-shell.tsx`, `chat-composer.tsx`, `/api/ai/stream` |
| Copilot Drawer Global | `executeCopilotDrawerMessage` / `executeGuestCopilotMessage` | `src/components/chat/waesy-copilot-drawer.tsx` |
| Base de Conhecimento de Projetos Copilot | `src/services/copilot-projects.functions.ts` (`uploadCopilotProjectContextFile`) | `src/components/chat/copilot-project-knowledge-panel.tsx` |
| Squad Financeiro (OCR & Conciliação) | `src/services/ai-agent-squad-orchestrator.functions.ts` (`finance_squad`) | Copilot `/squad finance_squad` |
| Gerador de Contratos (Upload Minuta + OCR Signatário) | `src/services/contracts.functions.ts` (`extractContractDataFromOcr`) | `src/components/contracts/contract-workspace-studio.tsx`, `ContractSignersListCard.tsx` |
| Scanner Universal 9:16 (Multi-Nicho) | `src/services/multimodal-ocr.functions.ts` (`parseUniversalDocumentOCR`) | `src/components/documents/multimodal-ocr-uploader.tsx`, `workspace.turismo.vouchers.index.tsx`, `workspace.turismo.reacomodacao.tsx` |
| Importador de Vouchers de Operadora | `src/services/travel-lifecycle.functions.ts` (`parseOperatorVoucherAI`) | `src/components/tourism/vouchers/operator-voucher-import-sheet.tsx`, `travel-canonical-pipeline.functions.ts` |
| OCR de Cotações B2B & Carnês/Boletos | `src/services/travel-operator-ocr.functions.ts` (`processOperatorQuoteOcr`, `processBoletoOcr`) | `TourismPipeCardDossier.tsx`, `unified-proposal-workspace.tsx`, `workspace.turismo.cotacoes.tsx`, `workspace.turismo.documentos-ocr.tsx`, `workspace.turismo.viagens.$id.tsx` |
| Extrator de Flyers / Prints de Viagem | `src/services/travel-ai-extractor.functions.ts` (`parseTravelMediaAI`) | `src/components/tourism/promotional-flyer/travel-ai-importer-banner.tsx` |
| Guarda Antifraude / KYC Embarque | `src/services/travel-issuance-guard.functions.ts` (`verifyTravelerDocumentMatch`) | Fluxo de validação documental de viajantes |
| WhatsApp Mídia & Despesas Corporativas | `src/services/whatsapp-media-intelligence.server.ts`, `src/services/whatsapp-corporate-travel-tools.server.ts` | Webhook WhatsApp / Atendimento |

---

## 2. Diagnóstico Raiz das Falhas de Leitura de PDF e OCR

1. **Binários inexistentes em produção (Cloudflare Workers):** `mechanical-document-extractor.server.ts` tenta executar `pdfinfo`, `pdftotext` e `tesseract` via `child_process.execFile`. Em Cloudflare Pages/Workers (`wrangler.toml`) isso falha invariavelmente.
2. **Parser PDF Pure-Node incompleto:** `extractPdfTextPureNode` não decodifica `/ObjStm` (Object Streams do PDF 1.5+), filtros em array (`/Filter [/FlateDecode]`), `/ASCII85Decode`, janelas de dicionário de stream > 240 bytes ou fontes com CMap complexo; e `extractFirstEmbeddedJpegFromPdf` extrai apenas a **primeira** página JPEG, descartando páginas 2..N de PDFs escaneados.
3. **OpenAI & OpenRouter rejeitam `application/pdf` em `image_url` (HTTP 400):** `api-orchestrator.functions.ts` (linhas 1334 e 1718) e `ai-core-gateway.functions.ts` (linha 526) enviam PDFs em base64 dentro de `{ type: "image_url", image_url: { url: "data:application/pdf;base64,..." } }`. Ambos provedores exigem `{ type: "file", file: { filename, file_data } }` (e OpenRouter suporta `plugins: [{ id: "file-parser" }]`).
4. **Timeouts agressivos e quarentena indevida de chaves saudáveis:** `executeUnifiedAiCall` usa `8000ms` (OpenAI/Anthropic) e `12000ms` (OpenRouter), abortando OCRs reais; além disso, `markKeyError` coloca chaves saudáveis em cooldown por erros HTTP 400 de payload/MIME/modelo!
5. **Modelos desatualizados/404:** `gemini-1.5-flash`, `google/gemini-flash-1.5` e `claude-3-5-sonnet-20241022` retornam 404/obsolescência nos provedores.
6. **`ai-core-gateway.functions.ts` ignora `images` e roteia visão para Groq:**
   - `CANONICAL_TASK_ROUTES.chat` coloca `groq` (text-only) em primeiro lugar mesmo quando `request.images` está presente; Groq responde `200 OK` sem ver o arquivo e nunca cai no Gemini.
   - `callProviderLowLevel` descarta `options.images` para `openai`, `openrouter` e `anthropic`.
   - `buildProviderStreamRequest` envia PDFs como `type: "image"` para Anthropic (exige `type: "document"`) e como `image_url` para OpenAI/OpenRouter.
7. **Copilot com bucket privado `copilot-uploads`:** Migration `20270623000000` tornou `copilot-uploads` privado (`public = false`), mas `uploadCopilotMultimodalAttachment` retorna `getPublicUrl()` e `resolveCopilotAttachments` faz `fetch()` anônimo, falhando com HTTP 400/404. Além disso, PDFs sem texto extraível não são encaminhados como `application/pdf` multimodal e `copilot-react-orchestrator.ts` trunca anexos em 3.500 chars e ignora `notes`.
8. **Copilot Drawer & Project Knowledge quebrados para PDF/Imagem:** `waesy-copilot-drawer.tsx` não envia `attachments` para `executeCopilotDrawerMessage` (e o schema limita `message` a 2000 chars); `CopilotProjectKnowledgePanel` usa regex ingênua no browser em vez de extração/OCR server-side.
9. **Gerador de Contratos sem extração de PDF & sem OCR de PDF no signatário:** `parseUploadedContractDocument` retorna `markdown: ""` e texto placeholder para todo PDF, e `ContractSignersListCard` restringe `accept="image/*"` bloqueando CNH Digital em PDF.
10. **WhatsApp Expense Tool (`toolIngestWhatsAppExpenseReceipt`) quebrado:** Passa URL HTTP direto no campo `base64` e lê propriedades inexistentes na raiz de `UniversalOcrResult`.
11. **Vouchers (`workspace.turismo.vouchers.index.tsx`):** Inconsistência de campos `checkIn`/`checkInDate` e `checkOut`/`checkOutDate` ao salvar voucher extraído via Scanner 9:16.

---

## 3. Requisitos EARS & Melhorias

- **EARS-OCR-01 (Gateway Multimodal Unificado):** QUANDO `executeUnifiedAiCall` ou `executeAiCoreGateway`/`executeAiCoreGatewayStream` receber `images` ou `fileBase64` (incluindo `application/pdf`), O SISTEMA DEVERÁ filtrar provedores `text-only` (Groq/DeepSeek), formatar PDFs conforme o contrato nativo de cada provedor (`inlineData` no Gemini, `type: "document"` no Anthropic, `type: "file"` no OpenAI/OpenRouter), aplicar timeout mínimo de 35s para visão/OCR e nunca colocar chaves saudáveis em quarentena por erro HTTP 400 de payload/MIME.
- **EARS-OCR-02 (Extrator Pure-JS Cloudflare-Ready):** QUANDO `extractDocumentMechanically` processar um PDF em ambiente sem binários locais, O SISTEMA DEVERÁ decodificar streams `FlateDecode`, `ASCII85Decode`, filtros em array, `/ObjStm` (Object Streams) e `ToUnicode` CMap em memória pura JS, contar páginas com precisão sem depender de `pdfinfo` e extrair múltiplas páginas JPEG embutidas (`extractAllEmbeddedJpegsFromPdf`, até 5 páginas) antes de recorrer ao PDF nativo multimodal.
- **EARS-OCR-03 (Copilot End-to-End):** QUANDO o usuário anexar PDF ou imagem no Copilot Principal, no Copilot Drawer ou na Base de Conhecimento do Projeto, O SISTEMA DEVERÁ gerar URL assinada e baixar anexos do bucket privado diretamente via Storage client no servidor, extrair texto completo (até 18.000 chars no contexto), encaminhar PDFs escaneados/imagens para modelos multimodais e expor erros/limites de forma transparente.
- **EARS-OCR-04 (Gerador de Contratos):** QUANDO o usuário enviar PDF ou imagem de contrato no `ContractWorkspaceStudio` ou CNH/RG em PDF no `ContractSignersListCard`, O SISTEMA DEVERÁ extrair o conteúdo real (via extração mecânica + fallback OCR Markdown) para preenchimento do editor e leitura cadastral do signatário.
- **EARS-OCR-05 (Vouchers, Turismo & WhatsApp):** QUANDO documentos PDF/imagem forem processados por `parseOperatorVoucherAI`, `processOperatorQuoteOcr`, `processBoletoOcr`, `parseTravelMediaAI`, `parseUniversalDocumentOCR`, `extractMediaAndChatToLeadAndKnowledge` e `toolIngestWhatsAppExpenseReceipt`, O SISTEMA DEVERÁ suportar múltiplas páginas JPEG ou PDF nativo, normalizar os campos de saída de forma consistente e reportar diagnósticos reais de falha quando aplicável.

---

## 4. Escopo Autorizado de Arquivos

- `src/services/api-orchestrator.functions.ts`
- `src/services/ai-core-gateway.functions.ts`
- `src/services/mechanical-document-extractor.server.ts`
- `src/services/ai-conversations.functions.ts`
- `src/services/copilot-react-orchestrator.ts`
- `src/services/copilot-projects.functions.ts`
- `src/services/ai-agent-squad-orchestrator.functions.ts`
- `src/components/chat/waesy-copilot-drawer.tsx`
- `src/components/chat/copilot-project-knowledge-panel.tsx`
- `src/components/chat/chat-composer.tsx`
- `src/hooks/use-copilot-session.ts`
- `src/services/contracts.functions.ts`
- `src/components/contracts/contract-workspace-studio.tsx`
- `src/components/contracts/ContractSignersListCard.tsx`
- `src/services/multimodal-ocr.functions.ts`
- `src/services/travel-operator-ocr.functions.ts`
- `src/services/travel-ai-extractor.functions.ts`
- `src/services/travel-lifecycle.functions.ts`
- `src/routes/workspace.turismo.vouchers.index.tsx`
- `src/components/tourism/vouchers/voucher-creation-sheet.tsx`
- `src/services/whatsapp-corporate-travel-tools.server.ts`
- `src/services/whatsapp-media-intelligence.server.ts`
- `src/lib/ai/multimodal-payload.ts`
- `src/routes/api.ai.jobs.process.ts`
- `src/services/browser-automation-runner.ts`
- `src/routes/api.ai.stream.ts`
- `src/services/ai-pool.ts`
- `src/lib/ai/provider-registry.ts`
- `src/services/travel-issuance-guard.functions.ts`
- `src/components/tourism/checkout/TravelerVerificationFlow.tsx`
- `src/components/documents/multimodal-ocr-uploader.tsx`
- `src/services/multimodal-onboarding.functions.ts`
- `src/services/personal-finance.functions.ts`
- `src/routes/_store.conta.financas.tsx`
- `src/services/travel-canonical-pipeline.functions.ts`
- `src/lib/travel-operator-sync.ts`
- `src/routes/workspace.turismo.cotacoes.tsx`
- `src/routes/workspace.turismo.viagens.$id.tsx`
- Testes novos e existentes em `src/services/*.test.ts` e `src/lib/contracts/document-file-parser.test.ts`

---

## 5. Critérios de Aceite & Evidência

1. Testes unitários reproduzindo cada falha (Groq text-only recebendo imagem no `chat`, OpenRouter/OpenAI recebendo PDF como `image_url`, `/ObjStm` e multi-JPEG no extrator pure-JS, bucket privado `copilot-uploads`, contrato PDF + CNH-e PDF, `toolIngestWhatsAppExpenseReceipt` com URL + schema real) e passando após correção.
2. `npm run typecheck` com Exit Code 0 (adiado a pedido explícito do usuário enquanto outros agentes trabalham em paralelo).
3. `npm run build` com Exit Code 0 (adiado a pedido explícito do usuário).
4. `npm run lint:design` sem novas violações P0/P1.
5. Registro em `docs/design/DECISIONS.md` (`DEC-597`).

---

## 6. Remediações Complementares de Auditoria E2E (Conectividade, Storage, Onboarding & Financeiro)

1. **Storage Privado (`copilot-uploads`):** Corrigido retorno de URL em `api.ai.jobs.process.ts`, `ai-core-gateway.functions.ts` (`persistGeneratedMediaToStorage`) e `browser-automation-runner.ts`, usando URL assinada (`createSignedUrl`) para `copilot-uploads` ou bucket público `store-assets`.
2. **Legacy Pool & SSE Stream (`ai-pool.ts`, `provider-registry.ts`, `api.ai.stream.ts`):** Corrigido `identity?.storeId` → `identity?.store_id`, modelos atualizados para versões ativas (`gemini-2.5-flash`, `claude-sonnet-4-20250514`, `anthropic/claude-sonnet-4`) e repasse de `images` + `message` até 16.000 chars em `/api/ai/stream`.
3. **Onboarding Visual Multimodal (`multimodal-onboarding.functions.ts`):** `extractMenuWithRealAI` deixou de enviar URLs apenas como texto; agora resolve mídias via Storage SDK/HTTP + `extractDocumentMechanically` e envia `images` reais + `mechanicalText` em `executeUnifiedAiCall`.
4. **Financeiro Pessoal (`personal-finance.functions.ts`, `_store.conta.financas.tsx`):** `analyzeReceiptWithAI` agora aceita PDF e imagens (base64 inline ou URL com fallback de bucket privado + extração mecânica de PDF), e foi conectado na interface de `Novo Lançamento` em `_store.conta.financas.tsx`.
5. **KYC Embarque (`travel-issuance-guard.functions.ts`, `TravelerVerificationFlow.tsx`):** Suporte completo a CNH Digital PDF + imagens, Data URLs no schema Zod, download de Storage privado, extração mecânica PDF e parsing resiliente via `extractJsonFromAiText`.
6. **Turismo Canonical Pipeline, Cotações & Boletos (`travel-canonical-pipeline.functions.ts`, `travel-operator-sync.ts`, `workspace.turismo.cotacoes.tsx`, `workspace.turismo.viagens.$id.tsx`):**
   - `ingestTravelDocument` com `sourceKind = "payment_receipt"` roteado para `processBoletoOcr` com fallback em `parseOperatorVoucherAI`;
   - Pré-carregamento integral de `ocrImportedLead` dentro de `<UnifiedProposalWorkspace>` ao importar PDF em `/workspace/turismo/cotacoes`;
   - Correção do bug assíncrono em `#boleto-ocr-file` (`/workspace/turismo/viagens/$id`) onde `setIsOcrBoletoLoading(false)` disparava antes do término de `processBoletoOcr` e erros dentro de `reader.onload` ficavam sem captura.
