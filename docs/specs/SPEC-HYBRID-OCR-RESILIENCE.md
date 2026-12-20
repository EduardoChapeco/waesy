# SPEC-HYBRID-OCR-RESILIENCE — Blindagem Anti-Null e Motor Híbrido de Leitura de Documentos

## 1. Contexto e Causa Raiz
Ao importar `Orcamento (1).pdf` no modal "Importar Cotação / Orçamento da Operadora (OCR)" (`/workspace/turismo`), a IA extraiu corretamente os voos com conexões (`flights[0].legs[1]` e `flights[1].legs[1]`) e retornou `"layover_duration_after": null` na última perna de cada trecho. O normalizador (`quote-ocr-normalizer.ts`) preservou o `null` literal via spread `...l`, e `OperatorFlightItemSchema` em `travel-operator-ocr.functions.ts` declarava `layover_duration_after: z.string().optional()` sem `.nullable()`, derrubando toda a extração com `ZodError` bruto exibido no toast.

A auditoria transversal de todas as ferramentas de leitura de documento identificou 7 quebras irmãs:
- **K1**: Schemas Zod em `travel-operator-ocr.functions.ts` (`OperatorFlightItemSchema`, `OperatorTransferItemSchema`, `OperatorTourItemSchema`, `BoletoInstallmentItemSchema`, `BoletoExtractionResultSchema`, etc.) rejeitam `null` retornado por LLMs.
- **K2**: `normalizeExtractedQuoteResult` em `quote-ocr-normalizer.ts` preserva `null`s literais em `legs[]` e sub-objetos.
- **K3**: `processOperatorQuoteOcr` e `processBoletoOcr` substituem o PDF original por `embedded_jpeg` (que pode ser apenas um logo/foto do hotel) e `processBoletoOcr` não faz fallback para Visão IA quando texto rápido vem sem parcelas.
- **K4**: Densidade textual por página não é verificada em PDFs multi-página (rodapé de 45 caracteres em PDF escaneado engana `needsVisionModel: false`), e consumidores descartam o PDF nativo em favor de `embedded_jpeg`.
- **K5**: `multimodal-ocr.functions.ts`, `contracts.functions.ts`, `personal-finance.functions.ts`, `travel-issuance-guard.functions.ts`, `travel-lifecycle.functions.ts` e `travel-ai-extractor.functions.ts` não possuem fallback automático Texto Mecânico → Visão IA quando a camada texto falha ou retorna incompleta.
- **K6**: `travel-proposal.functions.ts` (`extractProposalKnowledgePdfText`) não usa a camada mecânica híbrida antes de chamar IA.
- **K7**: Frontend (`TourismPipeCardDossier.tsx`) exibe JSON técnico cru de `ZodError` no toast de erro.

## 2. Requisitos em Sintaxe EARS
- **EARS-HOCR-01**: QUANDO um provedor de IA retornar `null`, `"null"`, `"N/A"` ou números serializados em string em qualquer campo opcional de cotação, perna de voo (`legs[].layover_duration_after`, `layover_notes`, etc.), hotel, transfer, passeio, ingresso, seguro, locação, ônibus, cruzeiro, roteiro ou boleto, O SISTEMA DEVE higienizar recursivamente o payload e aceitar o valor sem lançar `ZodError`.
- **EARS-HOCR-02**: QUANDO um documento PDF for submetido a qualquer motor de OCR da plataforma, O SISTEMA DEVE executar arquitetura híbrida em camadas: (1) extração mecânica local (`pure_node` / `pdftotext` / `tesseract` + densidade textual por página) e parsers determinísticos; (2) IA estruturadora rápida sobre texto quando a camada mecânica tiver texto denso e legível; (3) fallback ou reforço automático via Visão Computacional IA multimodal (Gemini → Claude → OpenAI → OpenRouter) enviando o PDF nativo original sempre que o arquivo for imagem, PDF escaneado/baixa densidade, ou quando a camada texto falhar ou retornar dados incompletos.
- **EARS-HOCR-03**: QUANDO a camada mecânica detectar `embedded_jpeg` em um PDF, O SISTEMA DEVE preservar o `application/pdf` original como payload primário para provedores com suporte nativo a PDF (Gemini/Anthropic/OpenRouter), utilizando `embedded_jpeg` apenas como fallback secundário, impedindo que logos ou fotos ilustrativas substituam o documento inteiro.
- **EARS-HOCR-04**: QUANDO a camada texto e a camada Visão IA produzirem resultados complementares, O SISTEMA DEVE fundir ambos (`mergeHybridOcrPayloads`) preservando dados estruturados mais ricos (voos com pernas, hotéis, valores, políticas) sem sobrescrever campos válidos com placeholders ou `null`.
- **EARS-HOCR-05**: QUANDO uma falha irrecuperável ocorrer durante o OCR, O SISTEMA DEVE formatar a mensagem via `formatUserFacingOcrError` em português claro, nunca expondo JSON bruto de `ZodError` ao usuário final.

## 3. Escopo de Arquivos
- `src/lib/ai/ocr-payload-sanitizer.ts` (novo)
- `src/services/hybrid-document-ocr.server.ts` (novo)
- `src/lib/tourism/quote-ocr-normalizer.ts`
- `src/services/travel-operator-ocr.functions.ts`
- `src/services/multimodal-ocr.functions.ts`
- `src/services/contracts.functions.ts`
- `src/services/personal-finance.functions.ts`
- `src/services/travel-issuance-guard.functions.ts`
- `src/services/travel-lifecycle.functions.ts`
- `src/services/travel-ai-extractor.functions.ts`
- `src/services/travel-proposal.functions.ts`
- `src/components/tourism/crm/TourismPipeCardDossier.tsx`
- `src/services/__tests__/hybrid-ocr-resilience.test.ts` (novo)

## 4. Critérios de Aceite
- Teste de regressão reproduzindo `layover_duration_after: null` em `flights[0].legs[1]` e `flights[1].legs[1]` aprovado.
- Testes de fallback híbrido (Camada 1 Mecânica → Camada 2 IA Texto → Camada 3 IA Visão PDF nativo) aprovados.
- `npm run typecheck` e `npm run build` com Exit Code 0.
- Todos os testes OCR preexistentes mantidos verdes.
