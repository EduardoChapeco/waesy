import {
  sanitizePublicPayload,
  WAESY_API_VERSION,
  WAESY_CANONICAL_ORIGIN,
  WAESY_SUNSET_DATE,
} from "@/lib/agentic/agentic-readiness-engine";

export type WaesyRestRouteDomain =
  | "Public Discovery & WebMCP"
  | "Catalog Feeds (Google/Meta)"
  | "Extensions & Ingestion v1"
  | "AI Endpoints"
  | "Transactional Webhooks"
  | "OAuth Callbacks"
  | "Security Telemetry"
  | "Internal & Cron (Protected)";

export type HttpMethodLower = "get" | "post" | "put" | "patch" | "delete";

export interface OpenApiParameterSpec {
  name: string;
  in: "query" | "path" | "header";
  required: boolean;
  description: string;
  schema: Record<string, unknown>;
}

export interface OpenApiOperationSpec {
  operationId: string;
  summary: string;
  description: string;
  tags: string[];
  parameters?: OpenApiParameterSpec[];
  requestBody?: {
    required: boolean;
    content: Record<string, { schema: Record<string, unknown> }>;
  };
  security?: Array<Record<string, string[]>>;
  responses: Record<
    string,
    {
      description: string;
      content?: Record<string, { schema: Record<string, unknown> }>;
    }
  >;
}

export interface WaesyRestRouteEntry {
  sourceFile: string;
  path: string;
  domain: WaesyRestRouteDomain;
  visibility: "public" | "authenticated" | "webhook" | "internal_cron";
  operations: Partial<Record<HttpMethodLower, OpenApiOperationSpec>>;
}

export interface OpenApiCoverageStats {
  totalApiRoutesCount: number;
  documentedPathsCount: number;
  documentedOperationsCount: number;
  typedResponseOperationsCount: number;
  restSchemaCoveragePct: number;
  domainCounts: Record<WaesyRestRouteDomain, number>;
}

function jsonResponse(description: string, schemaRef: string) {
  return {
    description,
    content: {
      "application/json": {
        schema: { $ref: schemaRef },
      },
    },
  };
}

function textResponse(description: string, mediaType: string, descSchema: string) {
  return {
    description,
    content: {
      [mediaType]: {
        schema: {
          type: "string",
          description: descSchema,
        },
      },
    },
  };
}

function jsonErrorResponses(codes: Array<"400" | "401" | "403" | "404" | "413" | "429" | "500">) {
  const descriptions: Record<string, string> = {
    "400": "Parâmetros inválidos ou payload malformado",
    "401": "Credencial ausente, expirada ou inválida",
    "403": "Acesso negado pela fronteira multi-tenant Zero-Trust",
    "404": "Recurso não encontrado",
    "413": "Tamanho máximo do corpo da requisição excedido",
    "429": "Limite de requisições excedido (Rate Limit)",
    "500": "Erro interno ao processar requisição",
  };
  const out: Record<string, { description: string; content: Record<string, { schema: Record<string, unknown> }> }> = {};
  for (const code of codes) {
    out[code] = jsonResponse(descriptions[code], "#/components/schemas/ErrorResponse");
  }
  return out;
}

const JSON_OBJECT_BODY = (description: string) => ({
  required: true,
  content: {
    "application/json": {
      schema: {
        type: "object",
        description,
        additionalProperties: true,
      },
    },
  },
});

const STORE_QUERY_PARAM: OpenApiParameterSpec = {
  name: "store",
  in: "query",
  required: false,
  description: "UUID ou slug público do estabelecimento (alternativo a storeId)",
  schema: { type: "string" },
};

const STORE_ID_QUERY_PARAM: OpenApiParameterSpec = {
  name: "storeId",
  in: "query",
  required: false,
  description: "UUID canônico do estabelecimento",
  schema: { type: "string", format: "uuid" },
};

const META_HUB_VERIFY_PARAMS: OpenApiParameterSpec[] = [
  {
    name: "hub.mode",
    in: "query",
    required: true,
    description: "Modo de verificação enviado pela plataforma Meta (subscribe)",
    schema: { type: "string", enum: ["subscribe"] },
  },
  {
    name: "hub.verify_token",
    in: "query",
    required: true,
    description: "Credencial de verificação configurada na integração",
    schema: { type: "string" },
  },
  {
    name: "hub.challenge",
    in: "query",
    required: true,
    description: "Desafio opaco ecoado na confirmação",
    schema: { type: "string" },
  },
];

const OAUTH_CALLBACK_PARAMS: OpenApiParameterSpec[] = [
  {
    name: "code",
    in: "query",
    required: false,
    description: "Código de autorização OAuth 2.0 retornado pelo provedor",
    schema: { type: "string" },
  },
  {
    name: "state",
    in: "query",
    required: false,
    description: "Estado assinado para validação CSRF e vínculo de contexto",
    schema: { type: "string" },
  },
  {
    name: "error",
    in: "query",
    required: false,
    description: "Código de erro retornado pelo provedor em caso de recusa",
    schema: { type: "string" },
  },
  {
    name: "error_description",
    in: "query",
    required: false,
    description: "Descrição legível da falha de autorização OAuth",
    schema: { type: "string" },
  },
];

/**
 * Catálogo completo e tipado de todas as 43 rotas REST/MCP/Webhook ativas em `src/routes/api.*.ts`.
 * Módulo puro (zero dependências de banco ou secrets).
 */
export const WAESY_REST_ROUTE_CATALOG: WaesyRestRouteEntry[] = [
  // ─── 1. Public Discovery & WebMCP (5 rotas) ───────────────────────────────
  {
    sourceFile: "api.v1.public.discovery.ts",
    path: "/api/v1/public/discovery",
    domain: "Public Discovery & WebMCP",
    visibility: "public",
    operations: {
      get: {
        tags: ["Public Discovery", "Business Directory"],
        summary: "Descoberta Pública do Ecossistema Waesy (REST v1)",
        description:
          "Retorna verticais ativas, cidade em foco, links canônicos de documentação e catálogo público de ferramentas WebMCP.",
        operationId: "getPublicEcosystemDiscovery",
        parameters: [
          {
            name: "city",
            in: "query",
            required: false,
            description: "Filtrar descoberta por município (ex: Chapecó)",
            schema: { type: "string", example: "Chapecó" },
          },
          {
            name: "q",
            in: "query",
            required: false,
            description: "Termo opcional para filtrar verticais ou capacidades",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": jsonResponse(
            "Snapshot público de descoberta retornado com sucesso",
            "#/components/schemas/PublicDiscoveryResponse",
          ),
          ...jsonErrorResponses(["429"]),
        },
      },
    },
  },
  {
    sourceFile: "api.openapi[.]json.ts",
    path: "/api/openapi.json",
    domain: "Public Discovery & WebMCP",
    visibility: "public",
    operations: {
      get: {
        tags: ["Public Discovery"],
        summary: "Especificação OpenAPI 3.1.0 da Plataforma",
        description:
          "Retorna o documento OpenAPI 3.1 completo cobrindo todas as rotas REST, WebMCP, feeds, ingestão, webhooks e rotinas protegidas.",
        operationId: "getOpenApiSpecification",
        responses: {
          "200": jsonResponse(
            "Documento OpenAPI 3.1.0 válido",
            "#/components/schemas/OpenApiDocumentSummary",
          ),
        },
      },
    },
  },
  {
    sourceFile: "api.webmcp[.]json.ts",
    path: "/api/webmcp.json",
    domain: "Public Discovery & WebMCP",
    visibility: "public",
    operations: {
      get: {
        tags: ["WebMCP"],
        summary: "Manifesto do Protocolo WebMCP",
        description:
          "Retorna a lista derivada de ferramentas, recursos e prompts do ecossistema Waesy com esquemas JSON e requisitos de autorização.",
        operationId: "getWebMcpManifest",
        responses: {
          "200": jsonResponse(
            "Manifesto WebMCP válido",
            "#/components/schemas/WebMcpManifestResponse",
          ),
        },
      },
    },
  },
  {
    sourceFile: "api.mcp.v1.tools.call.ts",
    path: "/api/mcp/v1/tools/call",
    domain: "Public Discovery & WebMCP",
    visibility: "public",
    operations: {
      get: {
        tags: ["WebMCP"],
        summary: "Handshake e SSE do Servidor MCP",
        description:
          "Retorna capacidades do servidor Model Context Protocol ou abre stream SSE quando Accept inclui text/event-stream.",
        operationId: "getMcpServerHandshake",
        responses: {
          "200": {
            description: "Metadados de handshake MCP ou stream SSE",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/McpServerHandshakeResponse" },
              },
              "text/event-stream": {
                schema: {
                  type: "string",
                  description: "Stream Server-Sent Events do protocolo MCP",
                },
              },
            },
          },
        },
      },
      post: {
        tags: ["WebMCP"],
        summary: "Despachar JSON-RPC 2.0 MCP ou Ferramenta Direta",
        description:
          "Executa initialize, ping, tools/list, tools/call, resources/list, resources/read, prompts/list, prompts/get ou invocação REST direta sob validação Zod e isolamento multi-tenant.",
        operationId: "callWebMcpTool",
        security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }, {}],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/McpToolCallRequest" },
            },
          },
        },
        responses: {
          "200": jsonResponse(
            "Chamada MCP executada com sucesso",
            "#/components/schemas/McpToolCallResult",
          ),
          ...jsonErrorResponses(["400", "401", "403", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.pwa.manifest[.]json.ts",
    path: "/api/pwa/manifest.json",
    domain: "Public Discovery & WebMCP",
    visibility: "public",
    operations: {
      get: {
        tags: ["Public Discovery"],
        summary: "Manifesto Web App PWA Dinâmico",
        description:
          "Gera o manifest.json PWA canônico da plataforma ou white-label de um estabelecimento/workspace específico.",
        operationId: "getPwaManifest",
        parameters: [
          STORE_ID_QUERY_PARAM,
          {
            name: "slug",
            in: "query",
            required: false,
            description: "Slug público do estabelecimento",
            schema: { type: "string" },
          },
          {
            name: "mode",
            in: "query",
            required: false,
            description: "Modo opcional do manifesto (ex: workspace)",
            schema: { type: "string", enum: ["store", "workspace"] },
          },
        ],
        responses: {
          "200": {
            description: "Manifesto PWA compatível com W3C Web App Manifest",
            content: {
              "application/manifest+json": {
                schema: { $ref: "#/components/schemas/PwaManifestResponse" },
              },
            },
          },
          ...jsonErrorResponses(["500"]),
        },
      },
    },
  },

  // ─── 2. Catalog Feeds (Google/Meta) (2 rotas) ─────────────────────────────
  {
    sourceFile: "api.feed.xml.ts",
    path: "/api/feed/xml",
    domain: "Catalog Feeds (Google/Meta)",
    visibility: "public",
    operations: {
      get: {
        tags: ["Catalog Feeds"],
        summary: "Feed RSS 2.0 XML para Google Merchant Center",
        description:
          "Gera catálogo dinâmico RSS 2.0 com namespace g: (GTIN, preço, disponibilidade e link canônico) por estabelecimento.",
        operationId: "getGoogleShoppingFeed",
        parameters: [STORE_QUERY_PARAM, STORE_ID_QUERY_PARAM],
        responses: {
          "200": textResponse(
            "Documento XML RSS 2.0 em conformidade com Google Merchant",
            "application/xml",
            "Feed XML RSS 2.0 do catálogo público",
          ),
          ...jsonErrorResponses(["400", "404", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.feed.meta[.]csv.ts",
    path: "/api/feed/meta.csv",
    domain: "Catalog Feeds (Google/Meta)",
    visibility: "public",
    operations: {
      get: {
        tags: ["Catalog Feeds"],
        summary: "Feed CSV para Meta Commerce Manager (DPA)",
        description:
          "Exporta catálogo público em CSV compatível com anúncios dinâmicos (DPA) no Instagram e Facebook.",
        operationId: "getMetaCatalogFeed",
        parameters: [STORE_QUERY_PARAM, STORE_ID_QUERY_PARAM],
        responses: {
          "200": textResponse(
            "Feed CSV formatado com cabeçalhos Meta Commerce",
            "text/csv",
            "CSV com colunas id, title, description, availability, condition, price, link, image_link, brand, item_group_id",
          ),
          ...jsonErrorResponses(["400", "404", "500"]),
        },
      },
    },
  },

  // ─── 3. Extensions & Ingestion v1 (5 rotas) ───────────────────────────────
  {
    sourceFile: "api.v1.extensions.download.ts",
    path: "/api/v1/extensions/download",
    domain: "Extensions & Ingestion v1",
    visibility: "authenticated",
    operations: {
      get: {
        tags: ["Extensions & Ingestion"],
        summary: "Download Autorizado de Pacote de Extensão (.zip)",
        description:
          "Empacota e entrega arquivo ZIP da extensão homologada somente para sessões com autorização ativa para o módulo.",
        operationId: "downloadAuthorizedExtension",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "type",
            in: "query",
            required: true,
            description: "Identificador do pacote de extensão homologado",
            schema: {
              type: "string",
              enum: ["infotravel_extension", "whatsapp_extension", "infotravel_miner", "waesy_copilot_extension"],
            },
          },
        ],
        responses: {
          "200": {
            description: "Arquivo ZIP da extensão empacotado",
            content: {
              "application/zip": {
                schema: { type: "string", format: "binary" },
              },
            },
          },
          ...jsonErrorResponses(["400", "403", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.v1.ingest.whoami.ts",
    path: "/api/v1/ingest/whoami",
    domain: "Extensions & Ingestion v1",
    visibility: "authenticated",
    operations: {
      get: {
        tags: ["Extensions & Ingestion"],
        summary: "Verificar Credencial e Escopos de Ingestão",
        description:
          "Valida o Bearer token de ingestão da extensão e retorna o estabelecimento vinculado e escopos concedidos.",
        operationId: "getIngestIdentityWhoami",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": jsonResponse(
            "Identidade e escopos de ingestão verificados",
            "#/components/schemas/IngestWhoamiResponse",
          ),
          ...jsonErrorResponses(["401", "403"]),
        },
      },
    },
  },
  {
    sourceFile: "api.v1.ingest.infotravel-quotes.ts",
    path: "/api/v1/ingest/infotravel-quotes",
    domain: "Extensions & Ingestion v1",
    visibility: "authenticated",
    operations: {
      post: {
        tags: ["Extensions & Ingestion"],
        summary: "Ingerir Captura de Cotação de Turismo",
        description:
          "Recebe captura estruturada de cotação turística associando estritamente o identificador do estabelecimento à credencial autenticada.",
        operationId: "ingestInfotravelQuotes",
        security: [{ BearerAuth: [] }],
        requestBody: JSON_OBJECT_BODY("Payload estruturado de captura de cotação de viagem"),
        responses: {
          "200": jsonResponse(
            "Cotação capturada e registrada com sucesso",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "403", "413", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.v1.ingest.infotravel-reservations.ts",
    path: "/api/v1/ingest/infotravel-reservations",
    domain: "Extensions & Ingestion v1",
    visibility: "authenticated",
    operations: {
      post: {
        tags: ["Extensions & Ingestion"],
        summary: "Ingerir Lote de Reservas de Operadora",
        description:
          "Concilia lote de reservas turísticas capturadas sob token de ingestão ou sessão autenticada do workspace.",
        operationId: "ingestInfotravelReservations",
        security: [{ BearerAuth: [] }],
        requestBody: JSON_OBJECT_BODY("Lote validado de reservas e localizadores da operadora"),
        responses: {
          "200": jsonResponse(
            "Lote de reservas conciliado com sucesso",
            "#/components/schemas/IngestBatchResultResponse",
          ),
          ...jsonErrorResponses(["400", "401", "403", "413", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.v1.ingest.whatsapp-contacts.ts",
    path: "/api/v1/ingest/whatsapp-contacts",
    domain: "Extensions & Ingestion v1",
    visibility: "authenticated",
    operations: {
      post: {
        tags: ["Extensions & Ingestion"],
        summary: "Ingerir Contatos Capturados de Atendimento",
        description:
          "Recebe lote idempotente de contatos autorizados com suporte a dry-run e isolamento estrito por estabelecimento.",
        operationId: "ingestWhatsappContacts",
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  idempotency_key: { type: "string" },
                  dry_run: { type: "boolean" },
                  items: { type: "array", items: { type: "object", additionalProperties: true } },
                },
                required: ["idempotency_key", "items"],
              },
            },
          },
        },
        responses: {
          "200": jsonResponse(
            "Lote de contatos processado com idempotência",
            "#/components/schemas/IngestBatchResultResponse",
          ),
          ...jsonErrorResponses(["400", "401", "403", "413", "500"]),
        },
      },
    },
  },

  // ─── 4. AI Endpoints (3 rotas) ────────────────────────────────────────────
  {
    sourceFile: "api.ai.stream.ts",
    path: "/api/ai/stream",
    domain: "AI Endpoints",
    visibility: "authenticated",
    operations: {
      post: {
        tags: ["AI Endpoints"],
        summary: "Stream SSE de Execução do Copilot & Gateway IA",
        description:
          "Executa pipeline multimodal (chat, resumo, extração, geração de texto, imagem, código ou copilot) com resposta em Server-Sent Events.",
        operationId: "streamAiExecution",
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  task: {
                    type: "string",
                    enum: [
                      "chat",
                      "resumo",
                      "classificacao",
                      "extracao",
                      "geracao_texto",
                      "imagem",
                      "video",
                      "embedding",
                      "ocr",
                      "codigo",
                    ],
                  },
                  prompt: { type: "string" },
                  message: { type: "string" },
                  copilotMode: { type: "boolean" },
                  threadId: { type: "string", format: "uuid" },
                  storeId: { type: "string", format: "uuid" },
                },
              },
            },
          },
        },
        responses: {
          "200": textResponse(
            "Stream SSE de eventos de execução do modelo",
            "text/event-stream",
            "Eventos Server-Sent Events (delta, blocks, done, error)",
          ),
          ...jsonErrorResponses(["400", "401", "403", "429", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.ai.transcribe.ts",
    path: "/api/ai/transcribe",
    domain: "AI Endpoints",
    visibility: "authenticated",
    operations: {
      post: {
        tags: ["AI Endpoints"],
        summary: "Transcrição de Áudio via Gateway IA",
        description:
          "Recebe áudio multiparte ou binário (até 15 MB) e executa transcrição automática para usuários autenticados.",
        operationId: "transcribeAiAudio",
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                properties: {
                  file: { type: "string", format: "binary", description: "Arquivo de áudio" },
                  language: { type: "string", example: "pt" },
                },
              },
            },
          },
        },
        responses: {
          "200": jsonResponse(
            "Transcrição concluída com sucesso",
            "#/components/schemas/AiTranscribeResponse",
          ),
          ...jsonErrorResponses(["400", "401", "413", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.ai.jobs.process.ts",
    path: "/api/ai/jobs/process",
    domain: "AI Endpoints",
    visibility: "authenticated",
    operations: {
      post: {
        tags: ["AI Endpoints"],
        summary: "Processar Fila de Jobs de Mídia IA",
        description:
          "Processa jobs assíncronos de geração de mídia e armazena o resultado de forma isolada por estabelecimento.",
        operationId: "processAiMediaJobs",
        security: [{ BearerAuth: [] }, { WorkerTokenAuth: [] }],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  jobId: { type: "string", format: "uuid" },
                  maxJobs: { type: "integer", minimum: 1, maximum: 5 },
                },
              },
            },
          },
        },
        responses: {
          "200": jsonResponse(
            "Jobs de mídia processados",
            "#/components/schemas/WorkerExecutionResponse",
          ),
          ...jsonErrorResponses(["400", "401", "500"]),
        },
      },
    },
  },

  // ─── 5. Transactional Webhooks (11 rotas) ─────────────────────────────────
  {
    sourceFile: "api.webhooks.payments.ts",
    path: "/api/webhooks/payments",
    domain: "Transactional Webhooks",
    visibility: "webhook",
    operations: {
      post: {
        tags: ["Transactional Webhooks"],
        summary: "Webhook de Liquidação de Pagamentos (Cartão/Gateway)",
        description:
          "Recebe notificações assinadas (HMAC SHA-256) de gateways homologados e executa liquidação transacional idempotente.",
        operationId: "inboundPaymentsWebhook",
        requestBody: JSON_OBJECT_BODY("Notificação assinada de pagamento do gateway"),
        responses: {
          "200": jsonResponse(
            "Evento de pagamento conciliado com sucesso",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.webhooks.pix.ts",
    path: "/api/webhooks/pix",
    domain: "Transactional Webhooks",
    visibility: "webhook",
    operations: {
      post: {
        tags: ["Transactional Webhooks"],
        summary: "Webhook Inbox de Liquidação PIX",
        description:
          "Recepção atômica e idempotente de confirmações de pagamento PIX emitidas por provedores homologados.",
        operationId: "inboundPixWebhook",
        requestBody: JSON_OBJECT_BODY("Notificação de liquidação instantânea PIX"),
        responses: {
          "200": jsonResponse(
            "Evento PIX processado ou confirmado",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.webhooks.shipment.ts",
    path: "/api/webhooks/shipment",
    domain: "Transactional Webhooks",
    visibility: "webhook",
    operations: {
      post: {
        tags: ["Transactional Webhooks", "Logistics"],
        summary: "Webhook de Atualização de Rastreio Logístico",
        description:
          "Processa atualizações de status de entrega e etiquetas emitidas por transportadoras integradas.",
        operationId: "inboundShipmentWebhook",
        requestBody: JSON_OBJECT_BODY("Evento de rastreamento logístico"),
        responses: {
          "200": jsonResponse(
            "Rastreamento atualizado com sucesso",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.webhooks.marketplaces.ts",
    path: "/api/webhooks/marketplaces",
    domain: "Transactional Webhooks",
    visibility: "webhook",
    operations: {
      get: {
        tags: ["Transactional Webhooks"],
        summary: "Verificação de Endpoint Webhook de Marketplaces",
        description:
          "Responde a probes de verificação de disponibilidade exigidos por provedores de marketplace.",
        operationId: "verifyMarketplaceWebhook",
        parameters: [
          {
            name: "platform",
            in: "query",
            required: false,
            description: "Identificador da plataforma externa",
            schema: { type: "string" },
          },
          STORE_ID_QUERY_PARAM,
        ],
        responses: {
          "200": jsonResponse(
            "Endpoint de webhook ativo e verificado",
            "#/components/schemas/WebhookAckResponse",
          ),
        },
      },
      post: {
        tags: ["Transactional Webhooks"],
        summary: "Webhook Inbox de Marketplaces Externos",
        description:
          "Recebe eventos transacionais de marketplaces externos com verificação de assinatura e conciliação idempotente.",
        operationId: "inboundMarketplaceWebhook",
        parameters: [
          {
            name: "platform",
            in: "query",
            required: false,
            description: "Identificador do marketplace externo",
            schema: { type: "string", example: "mercadolivre" },
          },
          STORE_ID_QUERY_PARAM,
        ],
        requestBody: JSON_OBJECT_BODY("Payload de evento do marketplace externo"),
        responses: {
          "200": jsonResponse(
            "Webhook recebido e conciliado com sucesso",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.webhooks.email-inbound.ts",
    path: "/api/webhooks/email-inbound",
    domain: "Transactional Webhooks",
    visibility: "webhook",
    operations: {
      post: {
        tags: ["Transactional Webhooks"],
        summary: "Webhook de Recebimento de E-mail Corporativo",
        description:
          "Recebe mensagens de entrada assinadas via Svix HMAC ou credencial interna e roteia para a caixa corporativa do tenant.",
        operationId: "inboundCorporateEmailWebhook",
        requestBody: JSON_OBJECT_BODY("Envelope de mensagem de e-mail recebida"),
        responses: {
          "200": jsonResponse(
            "Mensagem recebida e roteada com sucesso",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.webhooks.instagram.ts",
    path: "/api/webhooks/instagram",
    domain: "Transactional Webhooks",
    visibility: "webhook",
    operations: {
      get: {
        tags: ["Transactional Webhooks"],
        summary: "Desafio de Verificação Webhook Instagram",
        description: "Valida assinatura de webhook do canal Instagram Graph API.",
        operationId: "verifyInstagramWebhook",
        parameters: META_HUB_VERIFY_PARAMS,
        responses: {
          "200": textResponse("Desafio aceito", "text/plain", "Valor de hub.challenge"),
          ...jsonErrorResponses(["403"]),
        },
      },
      post: {
        tags: ["Transactional Webhooks"],
        summary: "Webhook de Mensagens e Eventos Instagram",
        description:
          "Recebe mensagens diretas e interações assinadas (X-Hub-Signature-256) para atendimento omnichannel.",
        operationId: "inboundInstagramWebhook",
        requestBody: JSON_OBJECT_BODY("Evento assinado da Graph API do Instagram"),
        responses: {
          "200": jsonResponse(
            "Evento Instagram processado",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.webhooks.messenger.ts",
    path: "/api/webhooks/messenger",
    domain: "Transactional Webhooks",
    visibility: "webhook",
    operations: {
      get: {
        tags: ["Transactional Webhooks"],
        summary: "Desafio de Verificação Webhook Messenger",
        description: "Valida inscrição de webhook do canal Facebook Messenger.",
        operationId: "verifyMessengerWebhook",
        parameters: META_HUB_VERIFY_PARAMS,
        responses: {
          "200": textResponse("Desafio aceito", "text/plain", "Valor de hub.challenge"),
          ...jsonErrorResponses(["403"]),
        },
      },
      post: {
        tags: ["Transactional Webhooks"],
        summary: "Webhook de Mensagens Messenger",
        description:
          "Processa mensagens recebidas do Messenger com validação de assinatura SHA-256 e vínculo multi-tenant.",
        operationId: "inboundMessengerWebhook",
        requestBody: JSON_OBJECT_BODY("Evento assinado da plataforma Messenger"),
        responses: {
          "200": jsonResponse(
            "Evento Messenger processado",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.webhooks.meta-ads.ts",
    path: "/api/webhooks/meta-ads",
    domain: "Transactional Webhooks",
    visibility: "webhook",
    operations: {
      get: {
        tags: ["Transactional Webhooks"],
        summary: "Desafio de Verificação Webhook Meta Ads Leads",
        description: "Confirma inscrição de webhook de Leadgen para Meta Ads.",
        operationId: "verifyMetaAdsWebhook",
        parameters: [...META_HUB_VERIFY_PARAMS, STORE_ID_QUERY_PARAM],
        responses: {
          "200": textResponse("Desafio aceito", "text/plain", "Valor de hub.challenge"),
          ...jsonErrorResponses(["403"]),
        },
      },
      post: {
        tags: ["Transactional Webhooks"],
        summary: "Webhook de Captação de Leads Meta Ads",
        description:
          "Recebe eventos Leadgen assinados (X-Hub-Signature-256) e registra novos leads no CRM da loja.",
        operationId: "inboundMetaAdsWebhook",
        requestBody: JSON_OBJECT_BODY("Evento Leadgen assinado da Meta Marketing API"),
        responses: {
          "200": jsonResponse(
            "Lead Meta Ads registrado",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.webhooks.whatsapp.ts",
    path: "/api/webhooks/whatsapp",
    domain: "Transactional Webhooks",
    visibility: "webhook",
    operations: {
      get: {
        tags: ["Transactional Webhooks"],
        summary: "Desafio de Verificação Webhook WhatsApp Cloud API",
        description: "Valida assinatura de webhook oficial do WhatsApp Business Cloud API.",
        operationId: "verifyWhatsappCloudWebhook",
        parameters: META_HUB_VERIFY_PARAMS,
        responses: {
          "200": textResponse("Desafio aceito", "text/plain", "Valor de hub.challenge"),
          ...jsonErrorResponses(["403"]),
        },
      },
      post: {
        tags: ["Transactional Webhooks"],
        summary: "Webhook de Mensagens WhatsApp Cloud API",
        description:
          "Recebe mensagens, status de entrega, reações e atribuição de anúncios via WhatsApp Cloud API com verificação HMAC.",
        operationId: "inboundWhatsappCloudWebhook",
        requestBody: JSON_OBJECT_BODY("Evento assinado da WhatsApp Business Cloud API"),
        responses: {
          "200": jsonResponse(
            "Evento WhatsApp processado",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "413", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.webhooks.whatsapp.evolution.$instance.ts",
    path: "/api/webhooks/whatsapp/evolution/{instance}",
    domain: "Transactional Webhooks",
    visibility: "webhook",
    operations: {
      get: {
        tags: ["Transactional Webhooks"],
        summary: "Verificação de Instância Webhook Evolution",
        description: "Endpoint de verificação de conectividade por instância Evolution.",
        operationId: "verifyWhatsappEvolutionWebhook",
        parameters: [
          {
            name: "instance",
            in: "path",
            required: true,
            description: "Identificador da instância de mensageria",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": jsonResponse(
            "Instância pronta para recepção de eventos",
            "#/components/schemas/WebhookAckResponse",
          ),
        },
      },
      post: {
        tags: ["Transactional Webhooks"],
        summary: "Webhook de Eventos por Instância Evolution",
        description:
          "Recebe eventos de mensagens e estado de conexão autenticados por instância isolada.",
        operationId: "inboundWhatsappEvolutionWebhook",
        parameters: [
          {
            name: "instance",
            in: "path",
            required: true,
            description: "Identificador da instância de mensageria",
            schema: { type: "string" },
          },
        ],
        requestBody: JSON_OBJECT_BODY("Evento da instância de mensageria Evolution"),
        responses: {
          "200": jsonResponse(
            "Evento da instância processado",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.webhooks.whatsapp.wasender.$instance.ts",
    path: "/api/webhooks/whatsapp/wasender/{instance}",
    domain: "Transactional Webhooks",
    visibility: "webhook",
    operations: {
      post: {
        tags: ["Transactional Webhooks"],
        summary: "Webhook de Eventos por Instância WaSender",
        description:
          "Recebe eventos de atendimento por instância WaSender com validação de assinatura e isolamento por estabelecimento.",
        operationId: "inboundWhatsappWasenderWebhook",
        parameters: [
          {
            name: "instance",
            in: "path",
            required: true,
            description: "Identificador da instância WaSender",
            schema: { type: "string" },
          },
        ],
        requestBody: JSON_OBJECT_BODY("Payload de evento WaSender"),
        responses: {
          "200": jsonResponse(
            "Evento WaSender processado",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "401", "500"]),
        },
      },
    },
  },

  // ─── 6. OAuth Callbacks (7 rotas) ─────────────────────────────────────────
  {
    sourceFile: "api.auth.callback.ts",
    path: "/api/auth/callback",
    domain: "OAuth Callbacks",
    visibility: "public",
    operations: {
      get: {
        tags: ["OAuth Callbacks"],
        summary: "Callback de Sessão OAuth da Plataforma",
        description:
          "Troca o código PKCE/OAuth por sessão autenticada e redireciona para o destino seguro solicitado.",
        operationId: "authSessionCallback",
        parameters: [
          {
            name: "code",
            in: "query",
            required: true,
            description: "Código OAuth retornado pelo provedor de identidade",
            schema: { type: "string" },
          },
          {
            name: "next",
            in: "query",
            required: false,
            description: "Caminho relativo de destino após autenticação",
            schema: { type: "string", default: "/" },
          },
        ],
        responses: {
          "302": { description: "Redirecionamento autenticado para a rota de destino" },
          ...jsonErrorResponses(["400"]),
        },
      },
    },
  },
  {
    sourceFile: "api.auth.confirm.ts",
    path: "/api/auth/confirm",
    domain: "OAuth Callbacks",
    visibility: "public",
    operations: {
      get: {
        tags: ["OAuth Callbacks"],
        summary: "Confirmação de Verificação por E-mail / OTP",
        description: "Valida verificação de cadastro ou recuperação de acesso e redireciona o usuário.",
        operationId: "confirmEmailVerification",
        parameters: [
          {
            name: "token_hash",
            in: "query",
            required: true,
            description: "Hash de verificação OTP recebido por e-mail",
            schema: { type: "string" },
          },
          {
            name: "type",
            in: "query",
            required: true,
            description: "Tipo de confirmação de identidade",
            schema: { type: "string" },
          },
          {
            name: "next",
            in: "query",
            required: false,
            description: "Caminho relativo pós-confirmação",
            schema: { type: "string" },
          },
        ],
        responses: {
          "302": { description: "Redirecionamento após verificação de identidade" },
          ...jsonErrorResponses(["400"]),
        },
      },
    },
  },
  {
    sourceFile: "api.auth.ads.callback.ts",
    path: "/api/auth/ads/callback",
    domain: "OAuth Callbacks",
    visibility: "authenticated",
    operations: {
      get: {
        tags: ["OAuth Callbacks"],
        summary: "OAuth 2.0 Callback de Contas de Anúncios",
        description:
          "Finaliza conexão OAuth de contas de mídia paga (Meta/Google Ads) para o estabelecimento autorizado.",
        operationId: "adsAuthCallback",
        parameters: OAUTH_CALLBACK_PARAMS,
        responses: {
          "302": { description: "Redirecionamento para o painel de anúncios do Workspace" },
          ...jsonErrorResponses(["400", "401"]),
        },
      },
    },
  },
  {
    sourceFile: "api.auth.govbr.callback.ts",
    path: "/api/auth/govbr/callback",
    domain: "OAuth Callbacks",
    visibility: "authenticated",
    operations: {
      get: {
        tags: ["OAuth Callbacks"],
        summary: "OAuth 2.0 Callback Gov.br (Assinatura/Identidade)",
        description:
          "Recebe retorno OAuth Gov.br para verificação de identidade ou fluxo de assinatura eletrônica.",
        operationId: "govbrAuthCallback",
        parameters: OAUTH_CALLBACK_PARAMS,
        responses: {
          "302": { description: "Redirecionamento pós-autorização Gov.br" },
          ...jsonErrorResponses(["400", "401"]),
        },
      },
    },
  },
  {
    sourceFile: "api.auth.linkedin.callback.ts",
    path: "/api/auth/linkedin/callback",
    domain: "OAuth Callbacks",
    visibility: "authenticated",
    operations: {
      get: {
        tags: ["OAuth Callbacks"],
        summary: "OAuth 2.0 Callback LinkedIn",
        description: "Finaliza autenticação OAuth de integração profissional LinkedIn.",
        operationId: "linkedinAuthCallback",
        parameters: OAUTH_CALLBACK_PARAMS,
        responses: {
          "302": { description: "Redirecionamento para configurações de integração" },
          ...jsonErrorResponses(["400", "401"]),
        },
      },
    },
  },
  {
    sourceFile: "api.auth.marketplace.callback.ts",
    path: "/api/auth/marketplace/callback",
    domain: "OAuth Callbacks",
    visibility: "authenticated",
    operations: {
      get: {
        tags: ["OAuth Callbacks"],
        summary: "OAuth 2.0 Callback de Marketplaces",
        description:
          "Recebe autorização OAuth de marketplaces externos e armazena credenciais cifradas para o estabelecimento.",
        operationId: "marketplaceAuthCallback",
        parameters: [
          ...OAUTH_CALLBACK_PARAMS,
          {
            name: "shop_id",
            in: "query",
            required: false,
            description: "Identificador externo da loja no marketplace",
            schema: { type: "string" },
          },
          {
            name: "platform",
            in: "query",
            required: false,
            description: "Provedor de marketplace (ex: mercadolivre, shopee)",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": jsonResponse(
            "Confirmação de callback OAuth processado",
            "#/components/schemas/WebhookAckResponse",
          ),
          "302": { description: "Redirecionamento para o Workspace de Integrações" },
          ...jsonErrorResponses(["400", "401"]),
        },
      },
    },
  },
  {
    sourceFile: "api.auth.mcp.callback.ts",
    path: "/api/auth/mcp/callback",
    domain: "OAuth Callbacks",
    visibility: "authenticated",
    operations: {
      get: {
        tags: ["OAuth Callbacks", "WebMCP"],
        summary: "OAuth 2.0 Callback de Conectores MCP",
        description:
          "Finaliza consentimento OAuth para conectores externos vinculados ao ecossistema MCP.",
        operationId: "mcpConnectorAuthCallback",
        parameters: OAUTH_CALLBACK_PARAMS,
        responses: {
          "302": { description: "Redirecionamento para o painel de conectores MCP" },
          ...jsonErrorResponses(["400", "401"]),
        },
      },
    },
  },

  // ─── 7. Security Telemetry (1 rota) ───────────────────────────────────────
  {
    sourceFile: "api.security-telemetry.ts",
    path: "/api/security-telemetry",
    domain: "Security Telemetry",
    visibility: "public",
    operations: {
      post: {
        tags: ["Security Telemetry"],
        summary: "Telemetria de Sentinela de Segurança",
        description:
          "Recebe beacons assíncronos reportando anomalias client-side ou tentativas de abuso.",
        operationId: "reportSecurityTelemetry",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  eventType: { type: "string" },
                  severity: { type: "string", enum: ["low", "medium", "high", "critical"] },
                  pathname: { type: "string" },
                },
                required: ["eventType"],
              },
            },
          },
        },
        responses: {
          "200": jsonResponse(
            "Beacon de telemetria registrado",
            "#/components/schemas/WebhookAckResponse",
          ),
          ...jsonErrorResponses(["400", "429"]),
        },
      },
    },
  },

  // ─── 8. Internal & Cron (Protected) (9 rotas) ─────────────────────────────
  {
    sourceFile: "api.cron.ai-jobs.ts",
    path: "/api/cron/ai-jobs",
    domain: "Internal & Cron (Protected)",
    visibility: "internal_cron",
    operations: {
      get: {
        tags: ["Internal & Cron"],
        summary: "Disparar Cron de Jobs de Mídia IA (GET)",
        description: "Executa lote agendado de jobs de IA mediante credencial de worker/cron.",
        operationId: "runCronAiJobsGet",
        security: [{ WorkerTokenAuth: [] }],
        responses: {
          "200": jsonResponse("Ciclo de jobs IA executado", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
      post: {
        tags: ["Internal & Cron"],
        summary: "Disparar Cron de Jobs de Mídia IA (POST)",
        description: "Executa lote agendado de jobs de IA via POST autenticado por worker.",
        operationId: "runCronAiJobsPost",
        security: [{ WorkerTokenAuth: [] }],
        responses: {
          "200": jsonResponse("Ciclo de jobs IA executado", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.cron.ai-scheduled-tasks.ts",
    path: "/api/cron/ai-scheduled-tasks",
    domain: "Internal & Cron (Protected)",
    visibility: "internal_cron",
    operations: {
      get: {
        tags: ["Internal & Cron"],
        summary: "Executar Tarefas Agendadas de Agentes IA (GET)",
        description: "Dispara rotinas periódicas de agentes autônomos configuradas nos workspaces.",
        operationId: "runCronAiScheduledTasksGet",
        security: [{ WorkerTokenAuth: [] }],
        responses: {
          "200": jsonResponse("Tarefas agendadas executadas", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
      post: {
        tags: ["Internal & Cron"],
        summary: "Executar Tarefas Agendadas de Agentes IA (POST)",
        description: "Dispara rotinas periódicas de agentes autônomos via POST autenticado.",
        operationId: "runCronAiScheduledTasksPost",
        security: [{ WorkerTokenAuth: [] }],
        responses: {
          "200": jsonResponse("Tarefas agendadas executadas", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.cron.ai-tasks.ts",
    path: "/api/cron/ai-tasks",
    domain: "Internal & Cron (Protected)",
    visibility: "internal_cron",
    operations: {
      get: {
        tags: ["Internal & Cron"],
        summary: "Processar Fila de Tarefas Assíncronas IA (GET)",
        description: "Executa tarefas pendentes de automação inteligente sob autenticação de cron.",
        operationId: "runCronAiTasksGet",
        security: [{ WorkerTokenAuth: [] }],
        responses: {
          "200": jsonResponse("Tarefas de IA processadas", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
      post: {
        tags: ["Internal & Cron"],
        summary: "Processar Fila de Tarefas Assíncronas IA (POST)",
        description: "Executa tarefas pendentes de automação inteligente via POST autenticado.",
        operationId: "runCronAiTasksPost",
        security: [{ WorkerTokenAuth: [] }],
        responses: {
          "200": jsonResponse("Tarefas de IA processadas", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.cron.email-automations.ts",
    path: "/api/cron/email-automations",
    domain: "Internal & Cron (Protected)",
    visibility: "internal_cron",
    operations: {
      get: {
        tags: ["Internal & Cron"],
        summary: "Executar Automações Agendadas de E-mail (GET)",
        description: "Processa disparos e cadências de e-mail autorizadas sob credencial de cron.",
        operationId: "runCronEmailAutomationsGet",
        security: [{ WorkerTokenAuth: [] }],
        responses: {
          "200": jsonResponse("Automações de e-mail executadas", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
      post: {
        tags: ["Internal & Cron"],
        summary: "Executar Automações Agendadas de E-mail (POST)",
        description: "Processa disparos e cadências de e-mail via POST autenticado por worker.",
        operationId: "runCronEmailAutomationsPost",
        security: [{ WorkerTokenAuth: [] }],
        responses: {
          "200": jsonResponse("Automações de e-mail executadas", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.cron.meta-ads-sync.ts",
    path: "/api/cron/meta-ads-sync",
    domain: "Internal & Cron (Protected)",
    visibility: "internal_cron",
    operations: {
      post: {
        tags: ["Internal & Cron"],
        summary: "Sincronizar Métricas de Campanhas Meta Ads",
        description:
          "Sincroniza métricas e diagnósticos de contas Meta Ads sob token administrativo de cron.",
        operationId: "runCronMetaAdsSync",
        security: [{ WorkerTokenAuth: [] }],
        parameters: [STORE_ID_QUERY_PARAM],
        responses: {
          "200": jsonResponse("Métricas Meta Ads sincronizadas", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.cron.mining-worker.ts",
    path: "/api/cron/mining-worker",
    domain: "Internal & Cron (Protected)",
    visibility: "internal_cron",
    operations: {
      post: {
        tags: ["Internal & Cron"],
        summary: "Cron de Curadoria e Enriquecimento Regional",
        description:
          "Executa lote agendado de coleta jornalística e enriquecimento cadastral público.",
        operationId: "runCronMiningWorker",
        security: [{ WorkerTokenAuth: [] }],
        responses: {
          "200": jsonResponse("Ciclo de curadoria executado", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.cron.whatsapp-sync.ts",
    path: "/api/cron/whatsapp-sync",
    domain: "Internal & Cron (Protected)",
    visibility: "internal_cron",
    operations: {
      get: {
        tags: ["Internal & Cron"],
        summary: "Sincronização Agendada de Canais WhatsApp (GET)",
        description: "Verifica saúde e sincronização de filas WhatsApp sob credencial de cron.",
        operationId: "runCronWhatsappSyncGet",
        security: [{ WorkerTokenAuth: [] }],
        responses: {
          "200": jsonResponse("Sincronização WhatsApp concluída", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
      post: {
        tags: ["Internal & Cron"],
        summary: "Sincronização Agendada de Canais WhatsApp (POST)",
        description: "Executa sincronização de filas WhatsApp via POST autenticado.",
        operationId: "runCronWhatsappSyncPost",
        security: [{ WorkerTokenAuth: [] }],
        responses: {
          "200": jsonResponse("Sincronização WhatsApp concluída", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.mining.worker.ts",
    path: "/api/mining/worker",
    domain: "Internal & Cron (Protected)",
    visibility: "internal_cron",
    operations: {
      get: {
        tags: ["Internal & Cron"],
        summary: "Consultar ou Executar Worker de Curadoria (GET)",
        description:
          "Permite consultar estado ou disparar execução delimitada da fila de curadoria sob autenticação de worker.",
        operationId: "runMiningWorkerGet",
        security: [{ WorkerTokenAuth: [] }],
        parameters: [
          {
            name: "mode",
            in: "query",
            required: false,
            description: "Modo operacional do worker (status, harvest, queue)",
            schema: { type: "string" },
          },
          {
            name: "limit",
            in: "query",
            required: false,
            description: "Quantidade máxima de itens no lote (máx 10)",
            schema: { type: "integer", minimum: 1, maximum: 10 },
          },
          {
            name: "city",
            in: "query",
            required: false,
            description: "Filtro opcional de município",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": jsonResponse("Resultado da execução do worker", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
      post: {
        tags: ["Internal & Cron"],
        summary: "Executar Worker de Curadoria e Coleta (POST)",
        description:
          "Processa fila de curadoria, coleta RSS regional ou enriquecimento público sob token interno.",
        operationId: "runMiningWorkerPost",
        security: [{ WorkerTokenAuth: [] }],
        requestBody: JSON_OBJECT_BODY("Parâmetros opcionais de lote de curadoria"),
        responses: {
          "200": jsonResponse("Lote de curadoria processado", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
    },
  },
  {
    sourceFile: "api.internal.whatsapp-outbox-worker.ts",
    path: "/api/internal/whatsapp-outbox-worker",
    domain: "Internal & Cron (Protected)",
    visibility: "internal_cron",
    operations: {
      post: {
        tags: ["Internal & Cron"],
        summary: "Worker Interno de Fila de Saída WhatsApp",
        description:
          "Processa mensagens pendentes na fila de saída com lease idempotente sob autenticação estrita de worker.",
        operationId: "runInternalWhatsappOutboxWorker",
        security: [{ WorkerTokenAuth: [] }],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  batch_size: { type: "integer", minimum: 1, maximum: 100 },
                  lease_seconds: { type: "integer", minimum: 30, maximum: 900 },
                },
              },
            },
          },
        },
        responses: {
          "200": jsonResponse("Lote de saída WhatsApp processado", "#/components/schemas/WorkerExecutionResponse"),
          ...jsonErrorResponses(["401", "500"]),
        },
      },
    },
  },
];

export function computeOpenApiCoverageStats(): OpenApiCoverageStats {
  const domainCounts: Record<WaesyRestRouteDomain, number> = {
    "Public Discovery & WebMCP": 0,
    "Catalog Feeds (Google/Meta)": 0,
    "Extensions & Ingestion v1": 0,
    "AI Endpoints": 0,
    "Transactional Webhooks": 0,
    "OAuth Callbacks": 0,
    "Security Telemetry": 0,
    "Internal & Cron (Protected)": 0,
  };

  let documentedPathsCount = 0;
  let documentedOperationsCount = 0;
  let typedResponseOperationsCount = 0;
  const seenOpIds = new Set<string>();

  for (const route of WAESY_REST_ROUTE_CATALOG) {
    domainCounts[route.domain] = (domainCounts[route.domain] || 0) + 1;
    const ops = Object.values(route.operations).filter(Boolean) as OpenApiOperationSpec[];
    if (ops.length > 0) documentedPathsCount += 1;

    for (const op of ops) {
      documentedOperationsCount += 1;
      if (op.operationId && !seenOpIds.has(op.operationId)) {
        seenOpIds.add(op.operationId);
      }
      const resEntries = Object.values(op.responses || {});
      const hasTypedResponse =
        resEntries.length > 0 &&
        resEntries.every((r) => Boolean(r.description) && (Boolean(r.content) || Boolean(op.responses["302"])));
      if (hasTypedResponse) {
        typedResponseOperationsCount += 1;
      }
    }
  }

  const totalApiRoutesCount = WAESY_REST_ROUTE_CATALOG.length;
  const restSchemaCoveragePct =
    documentedOperationsCount > 0
      ? Math.round((typedResponseOperationsCount / documentedOperationsCount) * 100)
      : 0;

  return {
    totalApiRoutesCount,
    documentedPathsCount,
    documentedOperationsCount,
    typedResponseOperationsCount,
    restSchemaCoveragePct,
    domainCounts,
  };
}

export function buildOpenApiDocument(origin: string, toolsCount: number) {
  const stats = computeOpenApiCoverageStats();
  const safeOrigin = origin && origin.startsWith("http") ? origin : WAESY_CANONICAL_ORIGIN;

  const paths: Record<string, Record<string, OpenApiOperationSpec>> = {};
  for (const route of WAESY_REST_ROUTE_CATALOG) {
    const pathOps: Record<string, OpenApiOperationSpec> = {};
    for (const [method, op] of Object.entries(route.operations)) {
      if (op) {
        pathOps[method] = op;
      }
    }
    paths[route.path] = pathOps;
  }

  const rawDocument = {
    openapi: "3.1.0",
    info: {
      title: "Waesy Universal Commerce, Local Marketplace & AI Protocol API",
      version: WAESY_API_VERSION,
      description:
        `Especificação OpenAPI 3.1 canônica da plataforma Waesy (${WAESY_CANONICAL_ORIGIN}). Cobre ${stats.documentedPathsCount} rotas REST e ${stats.documentedOperationsCount} operações distribuídas em descoberta pública, feeds de catálogo (Google/Meta), ingestão & extensões v1, endpoints de IA, webhooks transacionais, callbacks OAuth, telemetria e rotinas internas protegidas, além de ${toolsCount} ferramentas WebMCP via Streamable HTTP JSON-RPC 2.0 sob isolamento multi-tenant Zero-Trust.`,
      contact: {
        name: "Waesy Engineering & Developer Relations",
        url: `${WAESY_CANONICAL_ORIGIN}/developers`,
        email: "contato@waesy.com.br",
      },
      license: {
        name: "Waesy Platform API Terms & Deprecation Policy",
        url: `${WAESY_CANONICAL_ORIGIN}/developers#deprecation-policy`,
      },
      "x-deprecation-policy": {
        versioningStrategy: "URL path versioning (/api/v1/*, /api/mcp/v1/*) and X-API-Version response header.",
        deprecationHeader: "Deprecation",
        sunsetHeader: "Sunset",
        minimumNoticeDays: 180,
        policyUrl: `${WAESY_CANONICAL_ORIGIN}/developers#deprecation-policy`,
        currentSunsetHorizon: WAESY_SUNSET_DATE,
      },
      "x-rate-limit-policy": {
        publicTierLimitPerMinute: 120,
        staffTierLimitPerMinute: 600,
        headers: ["RateLimit-Limit", "RateLimit-Remaining", "RateLimit-Reset", "RateLimit-Policy", "Retry-After"],
      },
      "x-catalog-coverage": stats,
    },
    externalDocs: {
      description: "Waesy Developer Portal, Technical Docs & CLI (@waesy/cli)",
      url: `${WAESY_CANONICAL_ORIGIN}/docs`,
    },
    servers: [
      {
        url: WAESY_CANONICAL_ORIGIN,
        description: "Servidor Canônico de Produção Waesy",
      },
      {
        url: safeOrigin,
        description: "Servidor Ativo da Plataforma Waesy",
      },
    ],
    tags: [
      { name: "Public Discovery", description: "Endpoints REST públicos e sanitizados para agentes de IA e descoberta" },
      { name: "WebMCP", description: "Protocolo Model Context (Streamable HTTP JSON-RPC 2.0) para Agentes de IA" },
      { name: "Business Directory", description: "Perfis verificados de empresas locais e cobertura regional" },
      { name: "Catalog Feeds", description: "Sindicação pública de catálogos para Google Merchant e Meta Commerce" },
      { name: "Extensions & Ingestion", description: "Extensões homologadas e ingestão autenticada v1" },
      { name: "AI Endpoints", description: "Streaming SSE, transcrição de áudio e processamento de mídia IA" },
      { name: "Transactional Webhooks", description: "Recepção assinada e idempotente de eventos de pagamento, PIX, logística e canais" },
      { name: "Logistics", description: "Cotações, rastreamento e atualização de entregas" },
      { name: "OAuth Callbacks", description: "Retornos OAuth 2.0 e confirmação de identidade" },
      { name: "Security Telemetry", description: "Sentinela client-side e sinalização de anomalias" },
      { name: "Internal & Cron", description: "Workers e rotinas agendadas protegidas por credencial de servidor" },
    ],
    paths,
    components: {
      securitySchemes: {
        BearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: "Credencial Bearer JWT de sessão ou token de ingestão escopado.",
        },
        ApiKeyAuth: {
          type: "apiKey",
          in: "header",
          name: "X-API-Key",
          description: "Chave de integração restrita por escopo emitida no Workspace.",
        },
        WorkerTokenAuth: {
          type: "http",
          scheme: "bearer",
          description: "Credencial interna exclusiva de workers e rotinas agendadas.",
        },
      },
      schemas: {
        OpenApiDocumentSummary: {
          type: "object",
          properties: {
            openapi: { type: "string", example: "3.1.0" },
            info: { type: "object", additionalProperties: true },
            paths: { type: "object", additionalProperties: true },
            components: { type: "object", additionalProperties: true },
          },
          required: ["openapi", "info", "paths"],
        },
        PublicDiscoveryResponse: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["ok"] },
            platform: { type: "string", example: "Waesy Local Marketplace & AI Ecosystem" },
            version: { type: "string", example: WAESY_API_VERSION },
            canonicalOrigin: { type: "string", example: WAESY_CANONICAL_ORIGIN },
            activeCity: { type: "string" },
            capabilities: {
              type: "object",
              properties: {
                markdownNegotiation: { type: "boolean" },
                mcpStreamableHttp: { type: "boolean" },
                openApiVersion: { type: "string" },
                publicToolsCount: { type: "integer" },
                totalToolsCount: { type: "integer" },
              },
            },
            pillars: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  name: { type: "string" },
                  url: { type: "string" },
                  description: { type: "string" },
                },
              },
            },
            links: {
              type: "object",
              additionalProperties: { type: "string" },
            },
          },
          required: ["status", "platform", "version", "canonicalOrigin", "pillars", "links"],
        },
        WebMcpManifestResponse: {
          type: "object",
          properties: {
            name: { type: "string" },
            version: { type: "string" },
            protocol: { type: "string" },
            executionEndpoint: { type: "string" },
            toolsCount: { type: "integer" },
            tools: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  module: { type: "string" },
                  description: { type: "string" },
                  tier: { type: "string" },
                  parameters: { type: "object" },
                },
              },
            },
          },
          required: ["name", "version", "protocol", "executionEndpoint", "tools"],
        },
        McpServerHandshakeResponse: {
          type: "object",
          properties: {
            jsonrpc: { type: "string", example: "2.0" },
            name: { type: "string", example: "Waesy MCP Server" },
            version: { type: "string", example: WAESY_API_VERSION },
            protocolVersion: { type: "string", example: "2025-03-26" },
            transport: { type: "string", example: "streamable-http" },
            endpoint: { type: "string", example: "/api/mcp/v1/tools/call" },
            toolsCount: { type: "integer" },
          },
          required: ["name", "version", "protocolVersion", "transport", "endpoint"],
        },
        PwaManifestResponse: {
          type: "object",
          properties: {
            name: { type: "string" },
            short_name: { type: "string" },
            start_url: { type: "string" },
            scope: { type: "string" },
            display: { type: "string" },
            icons: { type: "array", items: { type: "object", additionalProperties: true } },
          },
          required: ["name", "short_name", "start_url", "display"],
        },
        IngestWhoamiResponse: {
          type: "object",
          properties: {
            entitlement: { type: "boolean" },
            store: { type: "string" },
            scopes: { type: "array", items: { type: "string" } },
          },
          required: ["entitlement"],
        },
        IngestBatchResultResponse: {
          type: "object",
          properties: {
            success: { type: "boolean" },
            processedCount: { type: "integer" },
            skippedCount: { type: "integer" },
          },
          required: ["success"],
        },
        AiTranscribeResponse: {
          type: "object",
          properties: {
            text: { type: "string" },
            provider: { type: "string" },
            model: { type: "string" },
          },
          required: ["text"],
        },
        WorkerExecutionResponse: {
          type: "object",
          properties: {
            success: { type: "boolean" },
            processed: { type: "integer" },
            durationMs: { type: "number" },
          },
        },
        WebhookAckResponse: {
          type: "object",
          properties: {
            status: { type: "string", example: "ok" },
            received: { type: "boolean", example: true },
            timestamp: { type: "string", format: "date-time" },
          },
          required: ["status", "received"],
        },
        McpToolCallRequest: {
          type: "object",
          properties: {
            jsonrpc: { type: "string", example: "2.0" },
            id: { type: ["string", "integer"] },
            method: {
              type: "string",
              description: "Método JSON-RPC 2.0 (initialize, tools/list, tools/call, resources/list, prompts/list)",
            },
            params: { type: "object", additionalProperties: true },
            tool: {
              type: "string",
              description: "Nome da ferramenta MCP no modo REST direto",
              example: "search_catalog_products",
            },
            arguments: {
              type: "object",
              description: "Parâmetros validados conforme o schema da ferramenta",
              additionalProperties: true,
            },
            storeId: {
              type: "string",
              format: "uuid",
              description: "UUID do estabelecimento (obrigatório em operações de Tier 2)",
            },
          },
        },
        McpToolCallResult: {
          type: "object",
          properties: {
            tool: { type: "string" },
            status: { type: "string", enum: ["success", "error"] },
            content: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  type: { type: "string", enum: ["text", "json"] },
                  text: { type: "string" },
                  data: { type: "object" },
                },
              },
            },
            executionMetrics: {
              type: "object",
              properties: {
                durationMs: { type: "number" },
                tier: { type: "string" },
                tenantValidated: { type: "boolean" },
              },
            },
          },
          required: ["tool", "status", "content"],
        },
        ErrorResponse: {
          type: "object",
          properties: {
            ok: { type: "boolean", example: false },
            status: { type: "string", example: "error" },
            message: { type: "string" },
            error: {
              type: "object",
              properties: {
                code: { type: "string" },
                message: { type: "string" },
                hint: { type: "string" },
                docs_url: { type: "string" },
                http_status: { type: "integer" },
              },
            },
            details: { type: "array", items: { type: "object" } },
          },
        },
      },
    },
  };

  return sanitizePublicPayload(rawDocument);
}
