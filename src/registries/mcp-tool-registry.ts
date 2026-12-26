import { z } from "zod";
import type { PermissionAction, PermissionResource } from "./permission-registry";
import { getNicheManifest, NicheId } from "@/lib/niches/niche-manifest";
import { canTransition, getAllowedTransitions, getStatusMeta, StateMachineEntity } from "@/lib/state-machines";
import { publishDomainEvent, DomainEventName } from "@/services/domain-events.functions";
import { calculateBasePriceQuote, CouponRule } from "@/lib/ad-engine/pricing-engine";
import { getNichePackage } from "@/lib/ad-engine/niche-packages";
import { _listStockLedger } from "@/services/canonical-stock-ledger.functions";
import { executeSimLabBatchSimulation } from "@/services/simlab.functions";
import { executeOrchestrateMarketingPost } from "@/services/squad-content.functions";
import { executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import { captureAndAnalyzeCompetitorLogic } from "@/services/market-radar.functions";
import {
  executeDiscoverAccessibleAdAccounts,
  executeSyncExternalAdCampaignMetrics,
  executeDiagnoseAdAccountsHealthMcp,
  executeIngestAdConversionEventMcp,
} from "@/services/ads.functions";
import type { WorkspaceVfsFileEntry } from "@/types/chat";
import {
  vfsListFiles,
  vfsPatchFile,
  vfsReadFile,
  vfsWriteFile,
  type WorkspaceVfsMap,
} from "@/lib/ai/workspace-vfs";
import { executeSafeComputeSandbox } from "@/lib/ai/safe-compute-sandbox";
import { UNIVERSAL_WORKSPACE_MCP_TOOLS } from "./mcp-workspace-analytics-tools";
import { MCP_TENANT_EXPANSION_TOOLS } from "./mcp-tenant-expansion-tools";
import { MCP_REGISTRY_DB_HANDLERS } from "@/services/mcp-tools-db.server";
export type {
  McpToolAccessTier,
  McpModuleType,
  McpExecutionContext,
  McpToolRegistryEntry,
} from "./mcp-tool-types";
import type { McpModuleType, McpToolRegistryEntry } from "./mcp-tool-types";

/**
 * Single Source of Truth (SSOT) Registry of all MCP Tools in the Waesy Platform.
 * Tools are registered declaratively here and derived automatically by:
 * - /api/webmcp.json
 * - /api/openapi.json
 * - executeMcpToolCall in mcp-server.functions.ts
 */
export const MCP_TOOL_REGISTRY: Record<string, McpToolRegistryEntry> = {
  // ─── 1. CATÁLOGO & PRODUTOS ───────────────────────────────────────────────
  search_catalog_products: {
    name: "search_catalog_products",
    module: "catalog",
    description: "Busca produtos, estoques e preços públicos atualizados no marketplace local Waesy.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "products" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      query: z.string().min(1, "Termo de busca obrigatório"),
      storeId: z.string().uuid().optional(),
      locationId: z.string().uuid().optional(),
      maxPrice: z.number().positive().optional(),
      limit: z.number().int().min(1).max(50).default(10),
    }),
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Termo de busca ou código EAN" },
        storeId: { type: "string", description: "UUID opcional da loja" },
        locationId: { type: "string", description: "UUID opcional da unidade/filial (aplica overrides e disponibilidade)" },
        maxPrice: { type: "number", description: "Preço máximo em reais (BRL)" },
        limit: { type: "number", description: "Limite de resultados (máx 50)" },
      },
      required: ["query"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.search_catalog_products,
  },

  query_master_catalog: {
    name: "query_master_catalog",
    module: "catalog",
    description: "Consulta o catálogo mestre global por nome de produto ou código de barras EAN-13.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "products" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      query: z.string().min(1),
      limit: z.number().int().min(1).max(50).default(10),
    }),
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Nome do produto ou código de barras EAN" },
        limit: { type: "number", description: "Quantidade máxima de resultados (padrão: 10, máx: 50)" },
      },
      required: ["query"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.query_master_catalog,
  },

  catalog_get_product_details: {
    name: "catalog_get_product_details",
    module: "catalog",
    description: "Recupera detalhes cadastrais completos, atributos técnicos, variantes e estoque de um produto específico.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "products" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      productId: z.string().min(1, "UUID ou slug do produto obrigatório"),
      storeId: z.string().uuid().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        productId: { type: "string", description: "UUID ou slug único do produto" },
        storeId: { type: "string", description: "UUID da loja (opcional)" },
      },
      required: ["productId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.catalog_get_product_details,
  },

  catalog_list_categories: {
    name: "catalog_list_categories",
    module: "catalog",
    description: "Lista as categorias de produtos cadastradas na loja autorizada ou no catálogo geral.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "categories" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja (opcional para filtro local)" },
      },
      required: [],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.catalog_list_categories,
  },

  update_product_stock: {
    name: "update_product_stock",
    module: "catalog",
    description: "Atualiza o estoque disponível de um produto pertencente exclusivamente à loja autorizada.",
    tier: "store_staff",
    requiredScope: "store:catalog:write",
    permission: { action: "update", resource: "products" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid("UUID de loja obrigatório"),
      productId: z.string().uuid("UUID do produto obrigatório"),
      stockQuantity: z.number().int().min(0, "Estoque deve ser não-negativo"),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        productId: { type: "string", description: "UUID do produto" },
        stockQuantity: { type: "integer", description: "Nova quantidade física em estoque (não-negativo)" },
      },
      required: ["storeId", "productId", "stockQuantity"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.update_product_stock,
  },

  // ─── 2. DIRETÓRIO COMERCIAL ───────────────────────────────────────────────
  get_store_directory_info: {
    name: "get_store_directory_info",
    module: "directory",
    description: "Retorna informações institucionais, reputação e canais oficiais de atendimento de uma empresa no Diretório.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      slugOrId: z.string().min(1, "Slug ou ID obrigatório"),
    }),
    inputSchema: {
      type: "object",
      properties: {
        slugOrId: { type: "string", description: "Slug ou UUID da empresa" },
      },
      required: ["slugOrId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.get_store_directory_info,
  },

  directory_list_featured_stores: {
    name: "directory_list_featured_stores",
    module: "directory",
    description: "Lista empresas em destaque no Diretório comercial por cidade ou nicho de atuação.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      city: z.string().optional(),
      state: z.string().length(2).optional(),
      category: z.string().optional(),
      limit: z.number().int().min(1).max(30).default(10),
    }),
    inputSchema: {
      type: "object",
      properties: {
        city: { type: "string", description: "Nome da cidade brasileira" },
        state: { type: "string", description: "Sigla UF de 2 letras (ex: SC, SP)" },
        category: { type: "string", description: "Categoria de negócio ou nicho" },
        limit: { type: "number", description: "Limite de resultados (máx 30)" },
      },
      required: [],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.directory_list_featured_stores,
  },

  // ─── 3. LOGÍSTICA & FRETE & WMS ───────────────────────────────────────────
  check_delivery_coverage: {
    name: "check_delivery_coverage",
    module: "logistics",
    description: "Valida se um CEP brasileiro é atendido pela malha de entrega e estima prazos e tarifas base.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "orders" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      cep: z.string().min(8).max(9),
      storeId: z.string().uuid().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        cep: { type: "string", description: "CEP de entrega no formato 8 dígitos" },
        storeId: { type: "string", description: "UUID opcional da loja emissora" },
      },
      required: ["cep"],
    },
    handler: async (ctx, args) => {
      const cleanCep = String(args.cep).replace(/\D/g, "");
      if (cleanCep.length !== 8) {
        throw new Error(`CEP inválido: ${args.cep}. Formato esperado: 8 dígitos numéricos.`);
      }

      // 1. Consulta real de CEP via ViaCEP (sem inventar localidade ou preços fixos)
      let cepInfo: {
        city?: string;
        state?: string;
        neighborhood?: string;
        street?: string;
        found: boolean;
      } = { found: false };
      try {
        const viaRes = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`, {
          signal: AbortSignal.timeout(4500),
          headers: { Accept: "application/json" },
        });
        if (viaRes.ok) {
          const viaJson: any = await viaRes.json();
          if (viaJson && !viaJson.erro) {
            cepInfo = {
              found: true,
              city: viaJson.localidade || undefined,
              state: viaJson.uf || undefined,
              neighborhood: viaJson.bairro || undefined,
              street: viaJson.logradouro || undefined,
            };
          }
        }
      } catch {
        // ViaCEP indisponível — segue para consulta em banco sem fabricar dados
      }

      if (!cepInfo.found) {
        return {
          cep: cleanCep,
          eligible: false,
          source: "viacep",
          message: "CEP não localizado na base oficial dos Correios/ViaCEP. Verifique os 8 dígitos informados.",
          options: [],
        };
      }

      // 2. Consulta real de cobertura da loja emissora (quando storeId fornecido)
      const targetStoreId = args.storeId || ctx.storeId;
      let storeInfo: any = null;
      if (targetStoreId) {
        const { data: st } = await ctx.supabase
          .from("stores")
          .select("id, name, city, state, settings")
          .eq("id", targetStoreId)
          .maybeSingle();
        storeInfo = st || null;
      }

      const norm = (v?: string | null) =>
        String(v || "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .trim();

      const sameCity =
        Boolean(storeInfo?.city && cepInfo.city) &&
        norm(storeInfo.city) === norm(cepInfo.city) &&
        (!storeInfo?.state || !cepInfo.state || norm(storeInfo.state) === norm(cepInfo.state));

      const options: Array<Record<string, unknown>> = [];
      if (storeInfo) {
        const storeSettings = (storeInfo.settings || {}) as Record<string, any>;
        if (sameCity && storeSettings.delivery_enabled !== false) {
          const feeCents = Number(storeSettings.delivery_fee_cents ?? 0);
          options.push({
            modal: "Entrega Local / MotoLink",
            available: true,
            sameCity: true,
            configuredFeeBrl: feeCents > 0 ? Number((feeCents / 100).toFixed(2)) : null,
            pricingNote:
              feeCents > 0
                ? `Taxa configurada pela loja (${storeInfo.name}).`
                : "Tarifa calculada por distância (piso Waesy Go R$ 2,00/km moto).",
          });
        } else {
          options.push({
            modal: "Envio Intermunicipal / Transportadora",
            available: true,
            sameCity: false,
            configuredFeeBrl: null,
            pricingNote: "Prazo e frete dependem do peso/dimensões do carrinho e tabela da transportadora.",
          });
        }
      }

      return {
        cep: cleanCep,
        eligible: true,
        source: "viacep_and_store_db",
        destination: {
          city: cepInfo.city || null,
          state: cepInfo.state || null,
          neighborhood: cepInfo.neighborhood || null,
          street: cepInfo.street || null,
        },
        store: storeInfo
          ? { id: storeInfo.id, name: storeInfo.name, city: storeInfo.city, state: storeInfo.state }
          : null,
        options,
      };
    },
  },

  wms_list_pending_orders: {
    name: "wms_list_pending_orders",
    module: "logistics",
    description: "Consulta pedidos pagos ou em processamento da loja autorizada prontos para expedição e picking WMS.",
    tier: "store_staff",
    requiredScope: "store:orders:read",
    permission: { action: "read", resource: "orders" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        limit: { type: "integer", description: "Limite de pedidos a retornar (máx 50)" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.wms_list_pending_orders,
  },

  logistics_track_shipment: {
    name: "logistics_track_shipment",
    module: "logistics",
    description: "Consulta o rastreamento em tempo real de uma entrega ou despacho por código de rastreio ou UUID do pedido.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "orders" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      trackingCodeOrOrderId: z.string().min(1, "Código de rastreio ou UUID obrigatório"),
      storeId: z.string().uuid().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        trackingCodeOrOrderId: { type: "string", description: "Código de rastreamento ou UUID do pedido" },
        storeId: { type: "string", description: "UUID da loja (opcional)" },
      },
      required: ["trackingCodeOrOrderId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.logistics_track_shipment,
  },

  // ─── 4. PEDIDOS & CHECKOUT ────────────────────────────────────────────────
  orders_get_order_details: {
    name: "orders_get_order_details",
    module: "orders",
    description: "Recupera os dados completos de um pedido: itens, valores, cliente, forma de pagamento e status atual.",
    tier: "store_staff",
    requiredScope: "store:orders:read",
    permission: { action: "read", resource: "orders" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      orderId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        orderId: { type: "string", description: "UUID do pedido a consultar" },
      },
      required: ["storeId", "orderId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.orders_get_order_details,
  },

  orders_update_order_status: {
    name: "orders_update_order_status",
    module: "orders",
    description: "Atualiza o status operacional de um pedido (ex: preparing, ready_for_pickup, dispatched, completed, cancelled).",
    tier: "store_staff",
    requiredScope: "store:orders:write",
    permission: { action: "update", resource: "orders" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      orderId: z.string().uuid(),
      newStatus: z.enum(["confirmed", "preparing", "ready_for_pickup", "dispatched", "completed", "cancelled"]),
      note: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        orderId: { type: "string", description: "UUID do pedido" },
        newStatus: {
          type: "string",
          enum: ["confirmed", "preparing", "ready_for_pickup", "dispatched", "completed", "cancelled"],
          description: "Novo status operacional do pedido",
        },
        note: { type: "string", description: "Observação opcional para registro no histórico" },
      },
      required: ["storeId", "orderId", "newStatus"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.orders_update_order_status,
  },

  // ─── 5. AGENDAMENTO & SERVIÇOS ───────────────────────────────────────────
  scheduling_list_available_slots: {
    name: "scheduling_list_available_slots",
    module: "scheduling",
    description: "Consulta horários disponíveis para agendamento de serviços em um determinado dia ou profissional.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "products" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      serviceId: z.string().uuid().optional(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de data deve ser YYYY-MM-DD"),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja ou prestador" },
        serviceId: { type: "string", description: "UUID do serviço desejado (opcional)" },
        date: { type: "string", description: "Data no formato AAAA-MM-DD" },
      },
      required: ["storeId", "date"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.scheduling_list_available_slots,
  },

  // ─── 6. TURISMO & VIAGENS ─────────────────────────────────────────────────
  tourism_get_trip_manifest: {
    name: "tourism_get_trip_manifest",
    module: "tourism",
    description: "Retorna o manifesto oficial de uma viagem turística: passageiros cadastrados, localizadores, vouchers e rota.",
    tier: "store_staff",
    requiredScope: "store:tourism:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      tripId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da agência ou loja emissora" },
        tripId: { type: "string", description: "UUID da viagem turística" },
      },
      required: ["storeId", "tripId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.tourism_get_trip_manifest,
  },

  tourism_get_trip_reconciliation_brief: {
    name: "tourism_get_trip_reconciliation_brief",
    module: "tourism",
    description:
      "Consulta somente leitura da ficha reconciliada de uma viagem: documentos ingeridos, conflitos abertos, status do contrato, pendências determinísticas de emissão/embarque e próximo passo recomendado (zero efeito externo).",
    tier: "store_staff",
    requiredScope: "store:tourism:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      tripId: z.string().uuid(),
      unitId: z.string().trim().min(1).max(80).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da agência/loja autorizada" },
        tripId: { type: "string", description: "UUID da viagem turística" },
        unitId: { type: "string", description: "Identificador opcional da unidade/filial (ex.: chapeco, smo)" },
      },
      required: ["storeId", "tripId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.tourism_get_trip_reconciliation_brief,
  },

  tourism_prepare_traveler_pack_art: {
    name: "tourism_prepare_traveler_pack_art",
    module: "tourism",
    description:
      "Gera rascunho sanitizado de arte compartilhável da viagem removendo localizador/PNR, QR code, CPF, passaporte, telefone e e-mail (zero efeito externo).",
    tier: "store_staff",
    requiredScope: "store:tourism:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      tripId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da agência/loja autorizada" },
        tripId: { type: "string", description: "UUID da viagem turística" },
      },
      required: ["storeId", "tripId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.tourism_prepare_traveler_pack_art,
  },

  tourism_project_trello_boarding_card: {
    name: "tourism_project_trello_boarding_card",
    module: "tourism",
    description:
      "Calcula projeção operacional unidirecional e idempotente (dry-run) de um cartão de embarque Trello a partir da ficha soberana do Waesy sem duplicar cartões nem executar escrita externa.",
    tier: "store_staff",
    requiredScope: "store:tourism:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      tripId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da agência/loja autorizada" },
        tripId: { type: "string", description: "UUID da viagem turística" },
      },
      required: ["storeId", "tripId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.tourism_project_trello_boarding_card,
  },

  tourism_evaluate_flight_checkin: {
    name: "tourism_evaluate_flight_checkin",
    module: "tourism",
    description:
      "Avalia janela de check-in ida/volta por companhia e trecho (incluindo consulta prévia e elegibilidade LATAM auto-check-in) sem executar check-in nem escolha paga.",
    tier: "store_staff",
    requiredScope: "store:tourism:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      airlineCode: z.string().trim().min(2).max(3),
      departureAtUtc: z.string().datetime(),
      isInternational: z.boolean().default(false),
      alreadyCheckedInByAirline: z.boolean().default(false),
      passengerDataConfirmedForLatamAuto: z.boolean().default(false),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da agência/loja autorizada" },
        airlineCode: { type: "string", description: "Código IATA da companhia aérea (ex.: LA, G3, AD)" },
        departureAtUtc: { type: "string", description: "Data/hora UTC de partida do trecho (ISO 8601)" },
        isInternational: { type: "boolean", description: "Se o trecho é internacional" },
        alreadyCheckedInByAirline: { type: "boolean", description: "Se consulta prévia indicou check-in já realizado" },
        passengerDataConfirmedForLatamAuto: { type: "boolean", description: "Se dados do passageiro foram confirmados para LATAM auto check-in" },
      },
      required: ["storeId", "airlineCode", "departureAtUtc"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.tourism_evaluate_flight_checkin,
  },

  tourism_list_proposals: {
    name: "tourism_list_proposals",
    module: "tourism",
    description: "Lista propostas e roteiros de viagens emitidos para clientes com status de aprovação e valores.",
    tier: "store_staff",
    requiredScope: "store:tourism:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      limit: z.number().int().min(1).max(30).default(15),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da agência emissora" },
        limit: { type: "number", description: "Limite de propostas a retornar (máx 30)" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.tourism_list_proposals,
  },

  tourism_convert_proposal_to_trip: {
    name: "tourism_convert_proposal_to_trip",
    module: "tourism",
    description: "Converte uma proposta aprovada em viagem confirmada, gerando vouchers, contrato digital e cartão no Kanban de Embarques.",
    tier: "store_staff",
    requiredScope: "store:tourism:write",
    permission: { action: "create", resource: "orders" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      proposalId: z.string().min(1, "ID ou token da proposta obrigatório"),
      leadPassengerName: z.string().optional(),
      leadPassengerDocument: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da agência" },
        proposalId: { type: "string", description: "UUID ou public_token da proposta a ser convertida" },
        leadPassengerName: { type: "string", description: "Nome completo do passageiro principal (opcional)" },
        leadPassengerDocument: { type: "string", description: "CPF ou passaporte do passageiro principal (opcional)" },
      },
      required: ["storeId", "proposalId"],
    },
    handler: async (_ctx, args) => {
      const { convertProposalToTrip } = await import("@/services/travel-lifecycle.functions");
      const res = await convertProposalToTrip({
        data: {
          proposalId: args.proposalId,
          storeId: args.storeId,
          leadPassenger: args.leadPassengerName ? {
            name: args.leadPassengerName,
            document: args.leadPassengerDocument,
          } : undefined,
        },
      });
      return res;
    },
  },

  tourism_list_departures_kanban: {
    name: "tourism_list_departures_kanban",
    module: "tourism",
    description: "Lista cartões do Kanban de Embarques operacionais da agência, organizados por estágio e data de saída.",
    tier: "store_staff",
    requiredScope: "store:tourism:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      stage: z.string().optional(),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da agência" },
        stage: { type: "string", description: "Filtro opcional por estágio (booked, docs_pending, vouchers_ready, checkin_open, in_transit, completed)" },
        limit: { type: "integer", description: "Limite de cartões a retornar (máx 50)" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.tourism_list_departures_kanban,
  },

  // ─── 7. PROPOSTAS COMERCIAIS & ORÇAMENTOS ─────────────────────────────────
  proposals_list_store_proposals: {
    name: "proposals_list_store_proposals",
    module: "proposals",
    description: "Lista propostas comerciais e orçamentos ativos emitidos pela loja com status de aceitação.",
    tier: "store_staff",
    requiredScope: "store:proposals:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      status: z.enum(["draft", "sent", "viewed", "accepted", "rejected", "expired"]).optional(),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja emissora" },
        status: {
          type: "string",
          enum: ["draft", "sent", "viewed", "accepted", "rejected", "expired"],
          description: "Filtro opcional por status da proposta",
        },
        limit: { type: "integer", description: "Limite de propostas (máx 50)" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.proposals_list_store_proposals,
  },

  // ─── 8. CONTRATOS DIGITAIS ───────────────────────────────────────────────
  contracts_get_contract_status: {
    name: "contracts_get_contract_status",
    module: "contracts",
    description: "Verifica a integridade e o status de assinatura de um contrato digital (rascunho, selado, em assinatura, concluído ou cancelado).",
    tier: "store_staff",
    requiredScope: "store:contracts:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      contractIdOrToken: z.string().min(1),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja emissora" },
        contractIdOrToken: { type: "string", description: "UUID do contrato ou código de verificação" },
      },
      required: ["storeId", "contractIdOrToken"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.contracts_get_contract_status,
  },

  // ─── 9. FINANCEIRO & CAIXA ───────────────────────────────────────────────
  pos_get_cash_status: {
    name: "pos_get_cash_status",
    module: "financial",
    description: "Retorna o status atual do caixa da loja, saldo inicial e esperado do turno aberto.",
    tier: "store_staff",
    requiredScope: "store:pos:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.pos_get_cash_status,
  },

  financial_get_cash_flow_summary: {
    name: "financial_get_cash_flow_summary",
    module: "financial",
    description: "Retorna o consolidado financeiro da loja: receitas brutas, saldo disponível para repasse e total de vendas por método.",
    tier: "store_staff",
    requiredScope: "store:finance:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      days: z.number().int().min(1).max(90).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        days: { type: "integer", description: "Período em dias corridos (máx 90, padrão 30)" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.financial_get_cash_flow_summary,
  },

  // ─── 10. RH & EQUIPE ──────────────────────────────────────────────────────
  hr_list_team_members: {
    name: "hr_list_team_members",
    module: "hr",
    description: "Lista os membros ativos da equipe de trabalho da loja e seus respectivos papéis de acesso no sistema.",
    tier: "store_staff",
    requiredScope: "store:staff:read",
    permission: { action: "read", resource: "staff" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.hr_list_team_members,
  },

  // ─── 11. MARKETING & IA SIMULADA ──────────────────────────────────────────
  simlab_run_survey: {
    name: "simlab_run_survey",
    module: "simulation",
    description: "Executa a exploração qualitativa persistida do SimLab; não estima vendas nem usa amostra representativa.",
    tier: "store_staff",
    requiredScope: "store:analytics:read",
    permission: { action: "read", resource: "reports" },
    idempotent: false,
    rateLimitBucket: "webmcp_batch_dispatch",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      experimentId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        experimentId: { type: "string", description: "UUID do experimento SimLab" },
        storeId: { type: "string", description: "UUID da loja (validado contra sessão)" },
      },
      required: ["experimentId", "storeId"],
    },
    handler: async (ctx, args) => {
      return executeSimLabBatchSimulation({ experimentId: args.experimentId, storeId: args.storeId });
    },
  },

  generate_marketing_post: {
    name: "generate_marketing_post",
    module: "marketing",
    description: "Gera e salva um rascunho de marketing com IA; exige revisão humana e não inclui score de validação SimLab.",
    tier: "store_staff",
    requiredScope: "store:marketing:write",
    permission: { action: "create", resource: "content" },
    idempotent: false,
    rateLimitBucket: "webmcp_batch_dispatch",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      companyName: z.string().min(1),
      theme: z.string().min(1),
      targetSin: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja" },
        companyName: { type: "string", description: "Nome da marca ou empresa" },
        theme: { type: "string", description: "Tema ou promoção central do post" },
        targetSin: { type: "string", description: "Lente criativa opcional; não é método preditivo" },
      },
      required: ["storeId", "companyName", "theme"],
    },
    handler: async (ctx, args) => {
      return executeOrchestrateMarketingPost({
        storeId: args.storeId,
        companyName: args.companyName,
        theme: args.theme,
        targetSin: args.targetSin,
      });
    },
  },

  generate_ad_campaign_proposal: {
    name: "generate_ad_campaign_proposal",
    module: "marketing",
    description: "Processa comandos em linguagem natural e gera uma proposta de campanha de tráfego pago (Meta Ads, Google, Local).",
    tier: "store_staff",
    requiredScope: "store:marketing:write",
    permission: { action: "create", resource: "content" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      naturalLanguagePrompt: z.string().min(1),
      targetPlatform: z.enum(["meta_ads", "google_ads", "omnichannel_local"]).optional(),
      dailyBudgetCents: z.number().int().positive().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja emissora" },
        naturalLanguagePrompt: { type: "string", description: "Comando de voz ou texto do usuário" },
        targetPlatform: {
          type: "string",
          enum: ["meta_ads", "google_ads", "omnichannel_local"],
          description: "Canal de mídia pretendido",
        },
        dailyBudgetCents: { type: "number", description: "Orçamento diário em centavos BRL (opcional)" },
      },
      required: ["storeId", "naturalLanguagePrompt"],
    },
    handler: async (ctx, args) => {
      const aiResult = await executeUnifiedAiCall({
        systemPrompt: `Converta o pedido em um rascunho de proposta de campanha em português. Não publique nem altere contas de anúncios. Não invente segmentação, alcance, impressões, CPM, conversões, ROI ou benchmark. Se orçamento, localização, histórico ou objetivo estiver ausente, retorne-o em unknowns. Retorne JSON: {"campaign_name":"...","objective":"...","audience_hypotheses":["..."],"channel_approach":"...","creative_angles":["..."],"measurement_plan":["..."],"unknowns":["..."],"requires_human_review":true}`,
        userPrompt: JSON.stringify({
          request: args.naturalLanguagePrompt,
          channel: args.targetPlatform || null,
          daily_budget_brl: args.dailyBudgetCents == null ? null : args.dailyBudgetCents / 100,
        }),
        responseFormat: "json_object",
        temperature: 0.3,
        feature: "mcp_campaign_proposal_draft",
        storeId: args.storeId,
      });
      let parsed: any = aiResult.parsedJson;
      if (!parsed && aiResult.content) {
        try { parsed = JSON.parse(aiResult.content); } catch { throw new Error("A IA retornou proposta inválida; nenhuma estimativa de fallback foi criada."); }
      }
      const proposal = z.object({
        campaign_name: z.string().trim().min(1).max(160),
        objective: z.string().trim().min(1).max(1000),
        audience_hypotheses: z.array(z.string().trim().min(1).max(300)).max(10),
        channel_approach: z.string().trim().min(1).max(1500),
        creative_angles: z.array(z.string().trim().min(1).max(300)).max(10),
        measurement_plan: z.array(z.string().trim().min(1).max(300)).max(10),
        unknowns: z.array(z.string().trim().min(1).max(300)).max(20),
        requires_human_review: z.literal(true),
      }).strict().parse(parsed);
      return {
        record_kind: "llm_generated_campaign_proposal_draft",
        proposal,
        provenance: { provider: aiResult.provider, model: aiResult.model, generated_at: new Date().toISOString() },
        performance_estimates: null,
      };
    },
  },

  analyze_competitor_dna: {
    name: "analyze_competitor_dna",
    module: "marketing",
    description: "Captura a página de um concorrente já cadastrado e gera um rascunho qualitativo com fonte e proveniência; não calcula score de posicionamento ou desempenho.",
    tier: "store_staff",
    requiredScope: "store:analytics:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      competitorId: z.string().uuid(),
      sourceUrl: z.string().url().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja" },
        competitorId: { type: "string", description: "UUID de um concorrente já cadastrado neste workspace" },
        sourceUrl: { type: "string", description: "URL HTTPS pública opcional para a captura desta análise" },
      },
      required: ["storeId", "competitorId"],
    },
    handler: async (ctx, args) => {
      const snapshot = await captureAndAnalyzeCompetitorLogic({
        competitorId: args.competitorId,
        storeId: ctx.storeId || args.storeId,
        sourceUrl: args.sourceUrl,
      });
      return {
        record_kind: "competitor_ai_draft",
        competitorId: snapshot.competitor_id,
        sourceUrl: snapshot.source_url,
        analysisStatus: snapshot.analysis_status,
        extractedDna: snapshot.extracted_dna,
        marketingHooks: snapshot.marketing_hooks,
        pricingSignals: snapshot.pricing_signals,
        sourceEvidence: snapshot.source_evidence,
        provenance: { provider: snapshot.ai_provider, model: snapshot.ai_model, capturedAt: snapshot.captured_at },
      };
    },
  },

  ads_mcp_list_accessible_accounts: {
    name: "ads_mcp_list_accessible_accounts",
    module: "marketing",
    description: "Lista todas as contas acessíveis de Google Ads (customers:listAccessibleCustomers) ou Meta Ads (me/adaccounts) e Pixels da loja via OAuth 2.0.",
    tier: "store_staff",
    requiredScope: "store:marketing:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      platform: z.enum(["meta_ads", "google_ads"]),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        platform: { type: "string", enum: ["meta_ads", "google_ads"], description: "Plataforma de anúncios a inspecionar" },
      },
      required: ["storeId", "platform"],
    },
    handler: async (ctx, args) => {
      return executeDiscoverAccessibleAdAccounts(ctx.supabase, ctx.storeId || args.storeId, args.platform);
    },
  },

  ads_mcp_sync_insights_and_gaql: {
    name: "ads_mcp_sync_insights_and_gaql",
    module: "marketing",
    description: "Executa consultas GAQL no Google Ads (googleAds:searchStream) e Meta Graph Insights para sincronizar gasto real, cliques, impressões e conversões.",
    tier: "store_staff",
    requiredScope: "store:marketing:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      platform: z.enum(["meta_ads", "google_ads", "all"]).default("all"),
      datePreset: z.enum(["LAST_7_DAYS", "LAST_30_DAYS", "THIS_MONTH"]).default("LAST_30_DAYS"),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        platform: { type: "string", enum: ["meta_ads", "google_ads", "all"], description: "Canal a sincronizar" },
        datePreset: { type: "string", enum: ["LAST_7_DAYS", "LAST_30_DAYS", "THIS_MONTH"], description: "Janela temporal da consulta" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      return executeSyncExternalAdCampaignMetrics(
        ctx.supabase,
        ctx.storeId || args.storeId,
        args.platform || "all",
        args.datePreset || "LAST_30_DAYS"
      );
    },
  },

  ads_mcp_diagnose_account_health: {
    name: "ads_mcp_diagnose_account_health",
    module: "marketing",
    description: "Executa a Skill de Diagnóstico Autônomo de Contas Google Ads e Meta Ads: detecta queda de conversão, verba travada, fadiga criativa e perda de impressão.",
    tier: "store_staff",
    requiredScope: "store:marketing:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      question: z.string().optional(),
      syncLiveFirst: z.boolean().default(true),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        question: { type: "string", description: "Pergunta específica do gestor em português (opcional)" },
        syncLiveFirst: { type: "boolean", description: "Se verdadeiro, sincroniza GAQL/Insights antes de diagnosticar" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      return executeDiagnoseAdAccountsHealthMcp(
        ctx.supabase,
        ctx.storeId || args.storeId,
        args.question,
        args.syncLiveFirst ?? true
      );
    },
  },

  ads_get_group_funnel_ltv_metrics: {
    name: "ads_get_group_funnel_ltv_metrics",
    module: "marketing",
    description:
      "Retorna Unit Economics completos cruzando gasto diario Meta Ads, entradas e saidas de grupos WhatsApp, vendas assistidas por vendedor, churn D1/D7/D30, CAC, LTV 30/90/365d e ROAS real.",
    tier: "store_staff",
    requiredScope: "store:marketing:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      windowDays: z.number().int().min(7).max(365).default(90),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        windowDays: { type: "number", description: "Janela em dias (7 a 365, padrao 90)" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const { executeComputeStoreMetaDualPlaneDashboard } = await import("@/services/meta-dual-plane.functions");
      return executeComputeStoreMetaDualPlaneDashboard(
        ctx.supabase,
        ctx.storeId || args.storeId,
        ctx.identity?.id || null,
        args.windowDays ?? 90,
      );
    },
  },

  ads_detect_acquisition_anomalies: {
    name: "ads_detect_acquisition_anomalies",
    module: "marketing",
    description:
      "Avalia anomalias de aquisicao (alta de CPG >30%, churn de grupo em 24h >20%, fadiga de frequencia >3.5 ou ROAS abaixo de 1.0) e devolve recomendacoes acionaveis.",
    tier: "store_staff",
    requiredScope: "store:marketing:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      windowDays: z.number().int().min(7).max(90).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        windowDays: { type: "number", description: "Janela em dias para avaliacao (padrao 30)" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const { executeComputeStoreMetaDualPlaneDashboard } = await import("@/services/meta-dual-plane.functions");
      const dash = await executeComputeStoreMetaDualPlaneDashboard(
        ctx.supabase,
        ctx.storeId || args.storeId,
        ctx.identity?.id || null,
        args.windowDays ?? 30,
      );
      return {
        storeId: dash.storeId,
        windowDays: dash.windowDays,
        anomaliesCount: dash.unitEconomics.anomalies.length,
        anomalies: dash.unitEconomics.anomalies,
      };
    },
  },

  ads_sync_retention_custom_audience: {
    name: "ads_sync_retention_custom_audience",
    module: "marketing",
    description:
      "Sincroniza Publico Personalizado (telefones SHA-256) na Meta Marketing API: exclusao de churn 24h, retidos 14+ dias, compradores de alto LTV ou membros ativos de grupos.",
    tier: "store_staff",
    requiredScope: "store:marketing:write",
    permission: { action: "update", resource: "marketing" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      audienceType: z.enum([
        "churn_d1_exclusion",
        "retained_d14_seed",
        "buyers_high_ltv_seed",
        "group_active_members",
      ]),
      dryRun: z.boolean().default(true),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        audienceType: {
          type: "string",
          enum: ["churn_d1_exclusion", "retained_d14_seed", "buyers_high_ltv_seed", "group_active_members"],
          description: "Segmento de retencao/churn a sincronizar",
        },
        dryRun: { type: "boolean", description: "Se true, apenas simula contagem sem alterar a conta Meta" },
      },
      required: ["storeId", "audienceType"],
    },
    handler: async (ctx, args) => {
      const { executeSyncRetentionCustomAudience } = await import("@/services/meta-dual-plane.functions");
      return executeSyncRetentionCustomAudience(ctx.supabase, {
        storeId: ctx.storeId || args.storeId,
        audienceType: args.audienceType,
        dryRun: args.dryRun ?? true,
      });
    },
  },

  ads_mcp_ingest_conversion_event: {
    name: "ads_mcp_ingest_conversion_event",
    module: "marketing",
    description: "Envia eventos de conversão server-side com hash SHA-256 para Google Ads Data Manager API e Meta Conversions API (CAPI).",
    tier: "store_staff",
    requiredScope: "store:marketing:write",
    permission: { action: "create", resource: "reports" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      eventName: z.enum(["Purchase", "Lead", "InitiateCheckout"]).default("Purchase"),
      orderId: z.string().optional(),
      valueCents: z.number().int().nonnegative(),
      currency: z.string().default("BRL"),
      customerEmail: z.string().email().optional(),
      customerPhone: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        eventName: { type: "string", enum: ["Purchase", "Lead", "InitiateCheckout"], description: "Nome do evento de conversão" },
        orderId: { type: "string", description: "ID do pedido ou transação para desduplicação" },
        valueCents: { type: "integer", description: "Valor da conversão em centavos" },
        currency: { type: "string", description: "Moeda ISO (ex: BRL)" },
        customerEmail: { type: "string", description: "E-mail do comprador para hash SHA-256" },
        customerPhone: { type: "string", description: "Telefone do comprador para hash SHA-256" },
      },
      required: ["storeId", "valueCents"],
    },
    handler: async (ctx, args) => {
      return executeIngestAdConversionEventMcp(ctx.supabase, ctx.storeId || args.storeId, {
        eventName: args.eventName || "Purchase",
        orderId: args.orderId,
        valueCents: args.valueCents,
        currency: args.currency || "BRL",
        customerEmail: args.customerEmail,
        customerPhone: args.customerPhone,
      });
    },
  },

  // ─── 12. FISCAL & TRIBUTÁRIO ──────────────────────────────────────────────
  fiscal_get_invoice_status: {
    name: "fiscal_get_invoice_status",
    module: "fiscal",
    description: "Retorna a lista das últimas notas fiscais (NF-e/NFC-e) emitidas com chaves de acesso e links DANFE.",
    tier: "store_staff",
    requiredScope: "store:fiscal:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        limit: { type: "integer", description: "Quantidade máxima de notas a consultar (máx 50)" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.fiscal_get_invoice_status,
  },

  // ─── 13. INTEGRAÇÕES & MARKETPLACES ───────────────────────────────────────
  marketplaces_get_sync_health: {
    name: "marketplaces_get_sync_health",
    module: "integrations",
    description: "Diagnóstico em tempo real da saúde de sincronização de estoque e pedidos externos (Meli, iFood, Shopee, Amazon).",
    tier: "store_staff",
    requiredScope: "store:integrations:read",
    permission: { action: "read", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.marketplaces_get_sync_health,
  },

  // ─── 14. ATENDIMENTO & CHAT & RMA ─────────────────────────────────────────
  support_list_active_threads: {
    name: "support_list_active_threads",
    module: "support",
    description: "Lista conversas de atendimento em aberto na loja aguardando resposta de operador ou IA.",
    tier: "store_staff",
    requiredScope: "store:support:read",
    permission: { action: "read", resource: "customers" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      status: z.enum(["open", "closed", "archived"]).default("open"),
      limit: z.number().int().min(1).max(30).default(15),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        status: { type: "string", enum: ["open", "closed", "archived"], description: "Status das threads" },
        limit: { type: "integer", description: "Limite de conversas (máx 30)" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.support_list_active_threads,
  },

  support_get_rma_case_status: {
    name: "support_get_rma_case_status",
    module: "support",
    description: "Consulta o status, diagnóstico de perícia por IA e fotos de um chamado de troca ou devolução (RMA).",
    tier: "store_staff",
    requiredScope: "store:support:read",
    permission: { action: "read", resource: "orders" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      rmaId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        rmaId: { type: "string", description: "UUID do chamado de troca/devolução" },
      },
      required: ["storeId", "rmaId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.support_get_rma_case_status,
  },

  // ─── 16. GOVERNANÇA, EVENTOS DE DOMÍNIO & MÁQUINAS DE ESTADO (P62-P65) ─────
  publish_domain_event: {
    name: "publish_domain_event",
    module: "governance",
    description: "Publica um evento de domínio canônico (lead, cotação, proposta, reserva, contrato, embarque, financeiro, ticket) no barramento do Waesy.",
    tier: "store_staff",
    requiredScope: "events:write",
    permission: { action: "create", resource: "settings" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      eventName: z.string().min(3),
      entityType: z.string().min(2),
      entityId: z.string().min(1),
      title: z.string().min(2),
      description: z.string().optional(),
      customerId: z.string().optional().nullable(),
      metadata: z.record(z.any()).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        eventName: { type: "string", description: "Nome do evento (ex: lead.stage_changed, proposal.sent, contract.signed)" },
        entityType: { type: "string", description: "Tipo da entidade (lead, proposal, order, contract, etc)" },
        entityId: { type: "string", description: "Identificador único da entidade" },
        title: { type: "string", description: "Título legível do evento para exibição na timeline" },
        description: { type: "string", description: "Descrição detalhada opcional" },
        customerId: { type: "string", description: "UUID do cliente associado, se houver" },
        metadata: { type: "object", description: "Metadados adicionais do evento" },
      },
      required: ["eventName", "entityType", "entityId", "title"],
    },
    handler: async (ctx, args) => {
      const storeId = ctx.storeId || ctx.identity?.store_id;
      if (!storeId) throw new Error("Contexto de organização/loja obrigatório para emissão de eventos de domínio.");

      const event = await publishDomainEvent({
        eventName: args.eventName as DomainEventName,
        entityType: args.entityType,
        entityId: args.entityId,
        storeId,
        customerId: args.customerId,
        title: args.title,
        description: args.description,
        metadata: args.metadata,
      });

      return {
        success: true,
        eventId: event?.id || "recorded",
        eventName: args.eventName,
        entityId: args.entityId,
        timestamp: new Date().toISOString(),
      };
    },
  },

  get_entity_unified_timeline: {
    name: "get_entity_unified_timeline",
    module: "governance",
    description: "Recupera a linha do tempo unificada com todos os eventos de ciclo de vida de uma entidade (Lead, Cliente, Reserva, Viagem, Ordem).",
    tier: "store_staff",
    requiredScope: "events:read",
    permission: { action: "read", resource: "customers" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      entityType: z.string().min(2),
      entityId: z.string().min(1),
      limit: z.number().int().min(1).max(100).default(50),
    }),
    inputSchema: {
      type: "object",
      properties: {
        entityType: { type: "string", description: "Tipo da entidade (lead, customer, order, proposal, etc)" },
        entityId: { type: "string", description: "ID único da entidade" },
        limit: { type: "number", description: "Limite de eventos (padrão 50)" },
      },
      required: ["entityType", "entityId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.get_entity_unified_timeline,
  },

  get_niche_manifest: {
    name: "get_niche_manifest",
    module: "governance",
    description: "Obtém as configurações, módulos ativos, estágios de CRM/pedidos e nomenclaturas de qualquer nicho comercial.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      nicheId: z.string().min(2),
    }),
    inputSchema: {
      type: "object",
      properties: {
        nicheId: { type: "string", description: "ID do nicho (tourism, gastronomy, retail, services, real_estate, healthcare, automotive, events, creator, generic)" },
      },
      required: ["nicheId"],
    },
    handler: async (_ctx, args) => {
      const manifest = getNicheManifest(args.nicheId as NicheId);
      return {
        id: manifest.id,
        label: manifest.label,
        description: manifest.description,
        activeModules: manifest.activeModules,
        nomenclature: manifest.nomenclature,
        crmStages: manifest.defaultStages.crm,
        orderStages: manifest.defaultStages.orders,
        reservationStages: manifest.defaultStages.reservations || [],
        flags: manifest.flags,
      };
    },
  },

  validate_state_transition: {
    name: "validate_state_transition",
    module: "governance",
    description: "Valida se uma transição de status é permitida para uma entidade e lista as próximas transições válidas.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      entity: z.enum(["lead", "proposal", "trip", "departure", "contract", "order", "financial", "ticket"]),
      currentStatus: z.string(),
      targetStatus: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        entity: { type: "string", enum: ["lead", "proposal", "trip", "departure", "contract", "order", "financial", "ticket"] },
        currentStatus: { type: "string", description: "Status atual da entidade" },
        targetStatus: { type: "string", description: "Status desejado (opcional para testar transição específica)" },
      },
      required: ["entity", "currentStatus"],
    },
    handler: async (_ctx, args) => {
      const allowed = getAllowedTransitions(args.entity as StateMachineEntity, args.currentStatus);
      const isAllowed = args.targetStatus ? canTransition(args.entity as StateMachineEntity, args.currentStatus, args.targetStatus) : undefined;
      const currentMeta = getStatusMeta(args.entity as StateMachineEntity, args.currentStatus);

      return {
        entity: args.entity,
        currentStatus: args.currentStatus,
        currentStatusLabel: currentMeta.label,
        allowedTransitions: allowed.map((status) => ({
          status,
          ...getStatusMeta(args.entity as StateMachineEntity, status),
        })),
        isTargetAllowed: isAllowed,
      };
    },
  },

  // ─── CRM & CLIENTES ───────────────────────────────────────────────────────
  crm_create_lead: {
    name: "crm_create_lead",
    module: "crm",
    description: "Cria um novo lead comercial no funil de vendas (CRM) com contato, interesse, tags e valor estimado.",
    tier: "store_staff",
    requiredScope: "store:crm:write",
    permission: { action: "create", resource: "orders" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      name: z.string().min(2, "Nome é obrigatório"),
      phone: z.string().optional(),
      email: z.string().email().optional(),
      destination: z.string().optional(),
      estimatedBudget: z.number().optional(),
      notes: z.string().optional(),
      tags: z.array(z.string()).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja/agência" },
        name: { type: "string", description: "Nome do lead/cliente potencial" },
        phone: { type: "string", description: "WhatsApp ou telefone com DDD" },
        email: { type: "string", description: "E-mail de contato" },
        destination: { type: "string", description: "Destino ou interesse de compra" },
        estimatedBudget: { type: "number", description: "Valor estimado em reais" },
        notes: { type: "string", description: "Observações ou histórico da interação" },
        tags: { type: "array", items: { type: "string" }, description: "Tags semânticas" },
      },
      required: ["storeId", "name"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.crm_create_lead,
  },

  crm_get_customer_360: {
    name: "crm_get_customer_360",
    module: "crm",
    description: "Retorna a ficha 360° consolidada do cliente: cadastro, LTV histórico, viagens realizadas, propostas e timeline.",
    tier: "store_staff",
    requiredScope: "store:crm:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      customerId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja/agência" },
        customerId: { type: "string", description: "UUID do cliente" },
      },
      required: ["storeId", "customerId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.crm_get_customer_360,
  },

  // ─── 27. MOTOR CANÔNICO UNIFICADO DE ANÚNCIOS (F42) ──────────────────────
  search_unified_listings: {
    name: "search_unified_listings",
    module: "catalog",
    description: "Busca na View Canônica Unificada de anúncios (Classificados e Catálogo de Lojas) por nicho, cidade ou preço.",
    tier: "public",
    requiredScope: "public:read",
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      query: z.string().optional(),
      niche: z.string().optional(),
      origin: z.enum(["classified", "workspace"]).optional(),
      maxPriceCents: z.number().int().positive().optional(),
      limit: z.number().int().min(1).max(50).default(12),
    }),
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Termo de busca no título ou descrição" },
        niche: { type: "string", description: "Identificador do nicho (turismo, varejo, servico, etc.)" },
        origin: { type: "string", enum: ["classified", "workspace"] },
        maxPriceCents: { type: "number", description: "Preço máximo em centavos" },
        limit: { type: "number", default: 12 },
      },
    },
    handler: MCP_REGISTRY_DB_HANDLERS.search_unified_listings,
  },

  transact_unified_listing: {
    name: "transact_unified_listing",
    module: "orders",
    description: "Inicia atomicamente uma transação (compra, reserva turística ou solicitação de serviço) a partir de um anúncio canônico.",
    tier: "public",
    requiredScope: "public:write",
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      listingId: z.string().uuid("ID do anúncio inválido"),
      origin: z.enum(["classified", "workspace"]),
      transactionType: z.enum(["purchase", "booking", "quote", "service_order"]),
      quantity: z.number().int().min(1).default(1),
      notes: z.string().max(500).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        listingId: { type: "string", description: "UUID do anúncio na View Canônica" },
        origin: { type: "string", enum: ["classified", "workspace"] },
        transactionType: { type: "string", enum: ["purchase", "booking", "quote", "service_order"] },
        quantity: { type: "number", default: 1 },
        notes: { type: "string" },
      },
      required: ["listingId", "origin", "transactionType"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.transact_unified_listing,
  },

  calculate_canonical_offer_price: {
    name: "calculate_canonical_offer_price",
    module: "orders",
    description: "Calcula a cotação transparente de preço de uma oferta aplicando regras de cupom, margem e arquétipo sem cálculos no cliente (G47, G54).",
    tier: "public",
    requiredScope: "orders:read",
    idempotent: true,
    rateLimitBucket: "public_pricing_eval",
    inputZodSchema: z.object({
      archetypeId: z.string(),
      nicheId: z.string(),
      listPriceCents: z.number().int().nonnegative(),
      salePriceCents: z.number().int().nonnegative().optional(),
      couponCode: z.string().optional(),
      couponDiscountPercent: z.number().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        archetypeId: { type: "string" },
        nicheId: { type: "string" },
        listPriceCents: { type: "integer" },
        salePriceCents: { type: "integer" },
        couponCode: { type: "string" },
        couponDiscountPercent: { type: "number" },
      },
      required: ["archetypeId", "nicheId", "listPriceCents"],
    },
    handler: async (_ctx, args) => {
      let coupon: CouponRule | undefined;
      if (args.couponCode && args.couponDiscountPercent) {
        coupon = {
          code: args.couponCode,
          type: "percentage",
          value: args.couponDiscountPercent,
        };
      }

      const quote = calculateBasePriceQuote(
        {
          archetypeId: args.archetypeId as any,
          nicheId: args.nicheId as any,
          listPriceCents: args.listPriceCents,
          salePriceCents: args.salePriceCents,
        },
        coupon
      );

      return {
        listPriceBrl: quote.listPriceCents / 100,
        finalPriceBrl: quote.finalPriceCents / 100,
        discountBrl: quote.discountCents / 100,
        discountPercent: quote.discountPercent,
        isPromotional: quote.isPromotional,
      };
    },
  },

  get_niche_package_spec: {
    name: "get_niche_package_spec",
    module: "catalog",
    description: "Inspeciona o pacote canônico de um nicho específico com terminologias, arquétipos habilitados e regras regulatórias (G10, G18).",
    tier: "public",
    requiredScope: "catalog:read",
    idempotent: true,
    rateLimitBucket: "public_niche_spec",
    inputZodSchema: z.object({
      nicheId: z.string(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        nicheId: { type: "string" },
      },
      required: ["nicheId"],
    },
    handler: async (_ctx, args) => {
      const pkg = getNichePackage(args.nicheId);
      return {
        id: pkg.id,
        name: pkg.name,
        description: pkg.description,
        defaultArchetype: pkg.defaultArchetype,
        terminology: pkg.terminology,
        regulatoryBody: pkg.fiscalAndRegulatory.regulatoryBody,
        mandatoryDisclaimers: pkg.fiscalAndRegulatory.mandatoryLegalDisclaimers,
        sectionsCount: pkg.detailSections.length,
      };
    },
  },

  inspect_stock_ledger: {
    name: "inspect_stock_ledger",
    module: "catalog",
    description: "Consulta o histórico imutável do ledger de movimentações de estoque para uma variante da loja (G39, G41).",
    tier: "store_staff",
    requiredScope: "inventory:read",
    idempotent: true,
    rateLimitBucket: "store_stock_audit",
    inputZodSchema: z.object({
      variantId: z.string().uuid(),
      storeId: z.string().uuid(),
      limit: z.number().int().positive().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        variantId: { type: "string", format: "uuid" },
        storeId: { type: "string", format: "uuid" },
        limit: { type: "integer" },
      },
      required: ["variantId", "storeId"],
    },
    handler: async (_ctx, args) => {
      const ledgerHistory = await _listStockLedger(args.variantId, args.storeId, args.limit || 20);
      return {
        variantId: args.variantId,
        movementsCount: ledgerHistory.length,
        movements: ledgerHistory,
      };
    },
  },

  search_hotels_and_resorts: {
    name: "search_hotels_and_resorts",
    module: "tourism",
    description: "Busca hotéis, resorts e pousadas catalogados com filtros geográficos, estrelas e comodidades.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "products" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      query: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      minStars: z.number().int().min(1).max(5).optional(),
      limit: z.number().int().min(1).max(50).default(10),
    }),
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Nome ou palavra-chave da acomodação" },
        city: { type: "string", description: "Nome do município" },
        state: { type: "string", description: "UF do estado (ex: PE, AL, BA, SC)" },
        minStars: { type: "integer", description: "Classificação mínima por estrelas (1 a 5)" },
        limit: { type: "integer", default: 10 },
      },
    },
    handler: MCP_REGISTRY_DB_HANDLERS.search_hotels_and_resorts,
  },

  search_public_tenders: {
    name: "search_public_tenders",
    module: "governance",
    description: "Consulta editais e licitações públicas municipais (PNCP) auditadas com score de risco e resumo de IA.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "orders" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      query: z.string().optional(),
      city: z.string().optional(),
      uf: z.string().optional(),
      limit: z.number().int().min(1).max(50).default(10),
    }),
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Termo de busca no título ou objeto da licitação" },
        city: { type: "string", description: "Município da contratação" },
        uf: { type: "string", description: "Sigla do estado (ex: SC, PR, RS)" },
        limit: { type: "integer", default: 10 },
      },
    },
    handler: MCP_REGISTRY_DB_HANDLERS.search_public_tenders,
  },

  search_news_articles: {
    name: "search_news_articles",
    module: "marketing",
    description: "Busca notícias jornalísticas apuradas com lead 5W1H e metadados de credibilidade.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "marketing" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      query: z.string().optional(),
      category: z.string().optional(),
      limit: z.number().int().min(1).max(50).default(10),
    }),
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Termo de busca no título ou conteúdo da notícia" },
        category: { type: "string", description: "Categoria jornalística (ex: cidade, economia, politica)" },
        limit: { type: "integer", default: 10 },
      },
    },
    handler: MCP_REGISTRY_DB_HANDLERS.search_news_articles,
  },

  // ── 9. META ADS & TELEMETRIA CLOSED-LOOP ─────────────────────────────────────
  meta_ads_diagnose_tracking: {
    name: "meta_ads_diagnose_tracking",
    module: "marketing",
    description: "Audita a integridade do Meta Pixel, token CAPI server-side e eventos de conversão da loja.",
    tier: "store_staff",
    requiredScope: "marketing:read",
    permission: { action: "read", resource: "marketing" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      storeId: z.string().uuid("Store ID válido é obrigatório"),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja a auditar" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.meta_ads_diagnose_tracking,
  },

  meta_ads_enrich_ad_metadata: {
    name: "meta_ads_enrich_ad_metadata",
    module: "marketing",
    description: "Resolve e enriquece metadados completos de Campanha, Conjunto e Anúncio (CTWA / Leadgen) via tabelas locais ou Meta Graph API.",
    tier: "store_staff",
    requiredScope: "marketing:read",
    permission: { action: "read", resource: "marketing" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      storeId: z.string().uuid("Store ID válido é obrigatório"),
      adId: z.string().min(2).max(120).optional(),
      campaignId: z.string().min(2).max(120).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja" },
        adId: { type: "string", description: "ID externo do anúncio Meta" },
        campaignId: { type: "string", description: "ID externo da campanha Meta" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const { resolveAndEnrichMetaAdMetadata, formatReadableCampaignDetail } = await import(
        "@/services/meta-ad-enrichment.server"
      );
      const enriched = await resolveAndEnrichMetaAdMetadata(ctx.supabase, {
        storeId: args.storeId,
        adId: args.adId || null,
        campaignId: args.campaignId || null,
      });
      return {
        enriched,
        readableDetail: enriched
          ? formatReadableCampaignDetail({
              campaignName: enriched.campaignName,
              adsetName: enriched.adsetName,
              adName: enriched.adName,
              adHeadline: enriched.adHeadline,
              adId: enriched.adId,
            })
          : null,
      };
    },
  },

  crm_sync_qualified_lead_conversion: {
    name: "crm_sync_qualified_lead_conversion",
    module: "crm",
    description: "Sincroniza um lead qualificado do CRM retroalimentando a IA da Meta e Google Ads via CAPI.",
    tier: "store_staff",
    requiredScope: "crm:write",
    permission: { action: "update", resource: "customers" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      leadId: z.string().uuid(),
      stage: z.enum(["qualified", "proposal", "negotiation", "won", "converted", "lost"]),
      estimatedValueBrl: z.number().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja" },
        leadId: { type: "string", description: "UUID da oportunidade no CRM" },
        stage: { type: "string", description: "Novo estágio do lead (ex: qualified, won)" },
        estimatedValueBrl: { type: "number", description: "Valor comercial estimado em Reais (BRL)" },
      },
      required: ["storeId", "leadId", "stage"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.crm_sync_qualified_lead_conversion,
  },

  meta_ads_discover_accounts_and_pixels: {
    name: "meta_ads_discover_accounts_and_pixels",
    module: "marketing",
    description: "Descobre todas as contas de anúncio, Pixels e Páginas Meta acessíveis pelo token OAuth sem limite de accounts[0].",
    tier: "store_staff",
    requiredScope: "marketing:read",
    permission: { action: "read", resource: "marketing" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      storeId: z.string().uuid("Store ID válido é obrigatório"),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      if (!ctx.storeId || ctx.storeId !== args.storeId) {
        throw new Error("Tenant do contexto não corresponde à loja solicitada.");
      }
      const { executeDiscoverAccessibleAdAccounts } = await import("@/services/ads.functions");
      return executeDiscoverAccessibleAdAccounts(ctx.supabase, args.storeId, "meta_ads");
    },
  },

  meta_ads_get_closed_loop_roas: {
    name: "meta_ads_get_closed_loop_roas",
    module: "marketing",
    description: "Retorna métricas fechadas de ROAS, CPL, CPA, entregas CAPI por Pixel/Fonte e campanhas ativas Meta Ads.",
    tier: "store_staff",
    requiredScope: "marketing:read",
    permission: { action: "read", resource: "marketing" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      storeId: z.string().uuid("Store ID válido é obrigatório"),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.meta_ads_get_closed_loop_roas,
  },

  // ── 10. SIMLABS 4.0 & MINERAÇÃO DE DADOS ──────────────────────────────────
  simlab_run_batch_simulation: {
    name: "simlab_run_batch_simulation",
    module: "simulation",
    description:
      "Executa simulação de mercado SimLabs 4.0 em lote com personas sintéticas para validar oferta, preço ou campanha.",
    tier: "store_staff",
    requiredScope: "marketing:write",
    permission: { action: "create", resource: "marketing" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      title: z.string().min(2).max(160),
      objective: z.string().min(5).max(1200),
      municipalityFilter: z.string().max(120).optional(),
      sampleSize: z.number().int().min(3).max(30).default(10),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja" },
        title: { type: "string", description: "Título do experimento SimLab" },
        objective: { type: "string", description: "Oferta, preço ou hipótese a testar" },
        municipalityFilter: { type: "string", description: "Cidade/UF alvo opcional" },
        sampleSize: { type: "number", description: "Quantidade de personas (3 a 30)" },
      },
      required: ["storeId", "title", "objective"],
    },
    handler: async (ctx, args) => {
      const targetStoreId = ctx.storeId || args.storeId;
      const { executeCreateSimLabExperiment, executeSimLabBatchSimulation } = await import(
        "@/services/simlab.functions"
      );
      const { experiment } = await executeCreateSimLabExperiment({
        storeId: targetStoreId,
        title: args.title,
        objective: args.objective,
        municipalityFilter: args.municipalityFilter || "Nacional",
        stimulusPayload: {
          title: args.title,
          description: args.objective,
          municipality_filter: args.municipalityFilter || "Nacional",
        },
        sampleSize: Math.min(Math.max(Number(args.sampleSize) || 10, 3), 30),
      });
      const batchResult = await executeSimLabBatchSimulation({
        experimentId: experiment.id,
        storeId: targetStoreId,
      });
      return {
        experimentId: experiment.id,
        title: experiment.title,
        responsesCount: batchResult.responsesCount,
        synthesis: batchResult.synthesis,
        sampleReactions: batchResult.responses.slice(0, 6).map((r) => ({
          archetypeCode: r.archetype_code,
          displayName: r.archetype?.display_name || "Perfil sintético",
          reaction: r.verbatim_reaction,
          objection: r.primary_barrier_objection || null,
        })),
      };
    },
  },

  simlab_generate_seven_sins_copy: {
    name: "simlab_generate_seven_sins_copy",
    module: "simulation",
    description:
      "Gera copy persuasiva sob um dos 7 gatilhos psicológicos (Seven Sins) vinculada a um produto real da loja.",
    tier: "store_staff",
    requiredScope: "marketing:write",
    permission: { action: "create", resource: "marketing" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      sin: z.enum(["orgulho", "ganancia", "luxuria", "inveja", "gula", "ira", "preguica"]),
      productId: z.string().uuid().optional(),
      productNameFallback: z.string().min(2).max(160).optional(),
      targetChannel: z
        .enum(["whatsapp", "instagram_ad", "push_notification", "storefront_banner"])
        .default("instagram_ad"),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja" },
        sin: { type: "string", description: "Gatilho: orgulho, ganancia, luxuria, inveja, gula, ira, preguica" },
        productId: { type: "string", description: "UUID opcional do produto" },
        productNameFallback: { type: "string", description: "Nome do produto se sem UUID" },
        targetChannel: { type: "string", description: "Canal: whatsapp, instagram_ad, push_notification, storefront_banner" },
      },
      required: ["storeId", "sin"],
    },
    handler: async (ctx, args) => {
      const targetStoreId = ctx.storeId || args.storeId;
      const { generateSevenSinCopyLogic } = await import("@/services/seven-sins-simlab.functions");
      return generateSevenSinCopyLogic({
        storeId: targetStoreId,
        sin: args.sin,
        productId: args.productId,
        productNameFallback: args.productNameFallback,
        targetChannel: args.targetChannel || "instagram_ad",
      });
    },
  },

  mining_scrape_url: {
    name: "mining_scrape_url",
    module: "mining",
    description:
      "Extrai conteúdo limpo em Markdown/HTML de uma URL pública externa validada contra SSRF usando React Mining.",
    tier: "store_staff",
    requiredScope: "marketing:read",
    permission: { action: "read", resource: "marketing" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      url: z.string().url(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja solicitante" },
        url: { type: "string", description: "URL pública HTTP/HTTPS a extrair" },
      },
      required: ["storeId", "url"],
    },
    handler: async (_ctx, args) => {
      const { assertSafeUrl } = await import("@/services/onboarding-pipeline.server");
      const safe = assertSafeUrl(args.url);
      const { scrapeUrlWithReact } = await import("@/services/mining/react-mining-adapter");
      const res = await scrapeUrlWithReact(safe.toString());
      return {
        url: safe.toString(),
        success: res.success,
        provider: res.provider,
        quality: res.react.quality,
        iterations: res.react.iterations,
        markdownExcerpt: String(res.markdown || "").slice(0, 6000),
        error: res.error || null,
      };
    },
  },

  mining_query_mined_catalog: {
    name: "mining_query_mined_catalog",
    module: "mining",
    description:
      "Consulta dados já minerados na base regional (notícias, vagas de emprego, eventos ou empresas indexadas).",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "content" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      source: z.enum(["news", "jobs", "events", "places"]).default("places"),
      query: z.string().max(120).optional(),
      city: z.string().max(120).optional(),
      limit: z.number().int().min(1).max(20).default(10),
    }),
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string", description: "Fonte: news, jobs, events, places" },
        query: { type: "string", description: "Termo de busca opcional" },
        city: { type: "string", description: "Cidade opcional" },
        limit: { type: "number", description: "Limite de itens (1 a 20)" },
      },
      required: [],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.mining_query_mined_catalog,
  },

  mining_run_local_places_harvest: {
    name: "mining_run_local_places_harvest",
    module: "mining",
    description:
      "Executa mineração sob demanda de empresas locais ou licitações PNCP para uma cidade e persiste no banco.",
    tier: "store_staff",
    requiredScope: "marketing:write",
    permission: { action: "create", resource: "marketing" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      mode: z.enum(["places", "pncp"]).default("places"),
      city: z.string().min(2).max(120),
      state: z.string().length(2).optional(),
      categories: z.array(z.string().min(2)).max(4).optional(),
      query: z.string().max(120).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja solicitante" },
        mode: { type: "string", description: "places ou pncp" },
        city: { type: "string", description: "Cidade alvo" },
        state: { type: "string", description: "UF (2 letras)" },
        categories: { type: "array", description: "Categorias (até 4) para places" },
        query: { type: "string", description: "Termo opcional para PNCP" },
      },
      required: ["storeId", "city"],
    },
    handler: async (_ctx, args) => {
      if (args.mode === "pncp") {
        const { harvestAndPersistPncpTenders } = await import("@/services/mining/pncp-harvester");
        return harvestAndPersistPncpTenders({
          municipio: args.city,
          uf: args.state,
          query: args.query,
        });
      }
      const { harvestLocalPlaces } = await import("@/services/mining/places-harvester");
      return harvestLocalPlaces({
        city: args.city,
        state: args.state,
        categories: args.categories?.slice(0, 3),
      });
    },
  },
  copilot_autonomous_prospecting: {
    name: "copilot_autonomous_prospecting",
    module: "mining",
    description:
      "Executa mineração e prospecção autônoma B2B/territorial (leads por cidade, CNPJ na Receita Federal, processos CNJ ou pesquisa de mercado) com geração automática de planilha/dossiê.",
    tier: "store_staff",
    requiredScope: "marketing:write",
    permission: { action: "create", resource: "marketing" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      prompt: z.string().min(4).max(1500),
      city: z.string().max(120).optional(),
      state: z.string().length(2).optional(),
      storeId: z.string().uuid().optional(),
      threadId: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Pedido detalhado de prospecção, CNPJ ou CNJ" },
        city: { type: "string", description: "Cidade alvo para recorte geográfico" },
        state: { type: "string", description: "UF (2 letras)" },
        storeId: { type: "string", description: "UUID da loja" },
      },
      required: ["prompt"],
    },
    handler: async (ctx, args) => {
      const { executeAutonomousCopilotTask } = await import(
        "@/services/autonomous-copilot-orchestrator"
      );
      return executeAutonomousCopilotTask(args.prompt, {
        threadId: args.threadId,
        storeId: args.storeId || ctx.storeId,
        activeCity: args.city,
        activeState: args.state,
      });
    },
  },
  squad_orchestrator_run: {
    name: "squad_orchestrator_run",
    module: "marketing",
    description:
      "Aciona um squad multi-agente com handoff supervisionado (sales_squad para qualificação SDR e proposta; publishing_squad para campanha e revisão editorial; finance_squad para OCR e conciliação).",
    tier: "store_staff",
    requiredScope: "marketing:write",
    permission: { action: "create", resource: "marketing" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      squadSlug: z.enum(["sales_squad", "publishing_squad", "finance_squad"]).default("sales_squad"),
      prompt: z.string().min(4).max(4000),
      city: z.string().max(120).optional(),
      storeId: z.string().uuid().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        squadSlug: {
          type: "string",
          description: "sales_squad, publishing_squad ou finance_squad",
        },
        prompt: { type: "string", description: "Briefing e objetivo da missão multi-agente" },
        city: { type: "string", description: "Cidade de contexto" },
        storeId: { type: "string", description: "UUID da loja" },
      },
      required: ["prompt"],
    },
    handler: async (ctx, args) => {
      const { runSquadGraphExecution } = await import(
        "@/services/ai-agent-squad-orchestrator.functions"
      );
      return runSquadGraphExecution(
        args.squadSlug || "sales_squad",
        {
          prompt: args.prompt,
          context: {
            city: args.city,
            storeId: args.storeId || ctx.storeId,
          },
        },
        {
          userId: ctx.identity?.id || undefined,
          storeId: args.storeId || ctx.storeId,
        },
      );
    },
  },
  connector_github_ops: {
    name: "connector_github_ops",
    module: "integrations",
    description:
      "Lista repositórios, lê arquivo ou envia arquivos para repositório no GitHub usando token cifrado em Conectores.",
    tier: "public",
    requiredScope: "integrations:write",
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      action: z.string(),
      repoName: z.string().optional(),
      filePath: z.string().optional(),
      files: z.record(z.string()).optional(),
      isPrivate: z.boolean().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", description: "list_repos | get_file | push_files" },
        repoName: { type: "string", description: "Nome ou owner/repo" },
        filePath: { type: "string", description: "Caminho do arquivo (get_file)" },
        files: { type: "object", description: "Mapa path -> conteúdo (push_files)" },
        isPrivate: { type: "boolean", description: "Repositório privado ao criar (default true)" },
      },
      required: ["action"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.connector_github_ops,
  },
  connector_vercel_deploy: {
    name: "connector_vercel_deploy",
    module: "integrations",
    description:
      "Publica arquivos HTML/web diretamente na Vercel via API v13 usando o token cifrado do usuário.",
    tier: "public",
    requiredScope: "integrations:write",
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      projectName: z.string(),
      files: z.record(z.string()),
      target: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        projectName: { type: "string", description: "Slug minúsculo do projeto na Vercel" },
        files: { type: "object", description: "Mapa path -> conteúdo" },
        target: { type: "string", description: "production | preview" },
      },
      required: ["projectName", "files"],
    },
    handler: async (ctx, args) => {
      if (!ctx.identity?.id) {
        throw new Error("Autenticação obrigatória para publicar na Vercel.");
      }
      const { runDeployFilesToVercelForUser } = await import("@/services/copilot-deploy.functions");
      return runDeployFilesToVercelForUser(ctx.identity.id, {
        projectName: String(args.projectName)
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, "-")
          .slice(0, 64),
        target: args.target === "preview" ? "preview" : "production",
        files: (args.files && typeof args.files === "object" ? args.files : {}) as Record<string, string>,
      });
    },
  },
  connector_notion_ops: {
    name: "connector_notion_ops",
    module: "integrations",
    description: "Pesquisa páginas/bancos no Notion conectado pelo usuário via API oficial Notion.",
    tier: "public",
    requiredScope: "integrations:read",
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      query: z.string(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Termo de busca no Notion" },
      },
      required: ["query"],
    },
    handler: async (ctx, args) => {
      if (!ctx.identity?.id) {
        throw new Error("Autenticação obrigatória para consultar o Notion.");
      }
      const { getDecryptedConnectorCredentialsForUser, extractConnectorToken } = await import(
        "@/services/ai-connectors-secrets.server"
      );
      const record = await getDecryptedConnectorCredentialsForUser(ctx.identity.id, "notion");
      const token = record ? extractConnectorToken(record.credentials) : "";
      if (!token) {
        throw new Error("Conector Notion não conectado ou sem Internal Integration Token.");
      }
      const res = await fetch("https://api.notion.com/v1/search", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Notion-Version": "2022-06-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: String(args.query || ""), page_size: 8 }),
      });
      if (!res.ok) throw new Error(`Notion HTTP ${res.status}`);
      const json = (await res.json()) as { results?: Array<{ id: string; object: string; url?: string }> };
      return {
        results: (json.results || []).map((item) => ({
          id: item.id,
          object: item.object,
          url: item.url || null,
        })),
      };
    },
  },
  connector_slack_post: {
    name: "connector_slack_post",
    module: "integrations",
    description: "Lista canais ou envia mensagem para canal Slack usando Bot Token cifrado do usuário.",
    tier: "public",
    requiredScope: "integrations:write",
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_authenticated",
    inputZodSchema: z.object({
      action: z.string(),
      channel: z.string().optional(),
      text: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", description: "list_channels | post_message" },
        channel: { type: "string", description: "ID do canal Slack" },
        text: { type: "string", description: "Conteúdo da mensagem" },
      },
      required: ["action"],
    },
    handler: async (ctx, args) => {
      if (!ctx.identity?.id) {
        throw new Error("Autenticação obrigatória para operar o conector Slack.");
      }
      const { getDecryptedConnectorCredentialsForUser, extractConnectorToken } = await import(
        "@/services/ai-connectors-secrets.server"
      );
      const record = await getDecryptedConnectorCredentialsForUser(ctx.identity.id, "slack");
      const token = record ? extractConnectorToken(record.credentials) : "";
      if (!token) {
        throw new Error("Conector Slack não conectado ou sem Bot Token.");
      }
      if (args.action === "post_message" && args.channel && args.text) {
        const res = await fetch("https://slack.com/api/chat.postMessage", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ channel: String(args.channel), text: String(args.text) }),
        });
        const json = (await res.json()) as { ok?: boolean; error?: string; ts?: string };
        if (!res.ok || !json?.ok) throw new Error(json?.error || `Slack HTTP ${res.status}`);
        return { posted: true, channel: args.channel, ts: json.ts };
      }
      const listRes = await fetch("https://slack.com/api/conversations.list?limit=15&types=public_channel", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const listJson = (await listRes.json()) as {
        ok?: boolean;
        error?: string;
        channels?: Array<{ id: string; name: string }>;
      };
      if (!listRes.ok || !listJson?.ok) throw new Error(listJson?.error || `Slack HTTP ${listRes.status}`);
      return {
        channels: (listJson.channels || []).map((c) => ({ id: c.id, name: c.name })),
      };
    },
  },

  // ─── WORKSPACE VFS & COMPUTE SANDBOX ──────────────────────────────────────
  workspace_vfs_write: {
    name: "workspace_vfs_write",
    module: "workspace",
    description: "Cria, atualiza ou aplica patch cirúrgico em arquivo do Workspace Virtual (VFS) da tarefa atual com diff rastreável.",
    tier: "public",
    requiredScope: "workspace:write",
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      path: z.string().min(1).max(180),
      mode: z.enum(["write", "patch"]).default("write"),
      content: z.string().max(200_000).optional(),
      search: z.string().max(50_000).optional(),
      replace: z.string().max(200_000).optional(),
      language: z.string().max(32).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Caminho relativo no VFS, ex: relatorio.md, dados.csv, script.py, index.html" },
        mode: { type: "string", enum: ["write", "patch"] },
        content: { type: "string", description: "Conteúdo completo quando mode=write" },
        search: { type: "string", description: "Trecho exato a substituir quando mode=patch" },
        replace: { type: "string", description: "Novo trecho quando mode=patch" },
        language: { type: "string" },
      },
      required: ["path"],
    },
    handler: async (ctx, args) => {
      const vfs: WorkspaceVfsMap = ctx.vfsFiles || {};
      const mutation =
        args.mode === "patch"
          ? vfsPatchFile(vfs, args.path, String(args.search || ""), String(args.replace ?? ""))
          : vfsWriteFile(vfs, args.path, String(args.content ?? ""), args.language);
      await ctx.onVfsMutation?.(mutation.file, mutation.originalContent);
      return {
        path: mutation.file.path,
        version: mutation.file.version,
        sizeBytes: mutation.file.sizeBytes,
        language: mutation.file.language,
        diffPreview: mutation.diffPreview,
        _summary: `Arquivo "${mutation.file.path}" salvo (v${mutation.file.version}, ${mutation.file.sizeBytes} bytes).`,
      };
    },
  },

  workspace_vfs_read: {
    name: "workspace_vfs_read",
    module: "workspace",
    description: "Lista ou lê conteúdo de arquivos criados no Workspace Virtual (VFS) da execução atual.",
    tier: "public",
    requiredScope: "workspace:read",
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      path: z.string().max(180).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Se omitido, lista todos os arquivos do workspace da tarefa." },
      },
    },
    handler: async (ctx, args) => {
      const vfs: WorkspaceVfsMap = ctx.vfsFiles || {};
      if (!args.path) {
        const files = vfsListFiles(vfs);
        return {
          files,
          count: files.length,
          _summary: `${files.length} arquivo(s) no Workspace VFS.`,
        };
      }
      const entry = vfsReadFile(vfs, args.path);
      if (!entry) {
        return {
          found: false,
          path: args.path,
          _summary: `Arquivo "${args.path}" não encontrado no VFS.`,
        };
      }
      return {
        found: true,
        ...entry,
        content: entry.content.slice(0, 12_000),
        _summary: `Arquivo "${entry.path}" (${entry.sizeBytes} bytes, v${entry.version}).`,
      };
    },
  },

  sandbox_compute: {
    name: "sandbox_compute",
    module: "workspace",
    description: "Executa cálculos matemáticos exatos (AST seguro), estatísticas, agrupamentos, filtros em CSV/JSON do VFS ou script em Sandbox VM remota configurada.",
    tier: "public",
    requiredScope: "workspace:compute",
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      operation: z.enum(["evaluate_expression", "dataset_stats", "group_aggregate", "filter_sort", "remote_exec"]),
      expression: z.string().max(600).optional(),
      variables: z.record(z.number()).optional(),
      vfsPath: z.string().max(180).optional(),
      records: z.array(z.record(z.any())).max(1000).optional(),
      csvText: z.string().max(100_000).optional(),
      numericField: z.string().max(80).optional(),
      groupByField: z.string().max(80).optional(),
      filterField: z.string().max(80).optional(),
      filterEquals: z.string().max(120).optional(),
      sortByField: z.string().max(80).optional(),
      sortOrder: z.enum(["asc", "desc"]).optional(),
      limit: z.number().int().min(1).max(200).optional(),
      language: z.enum(["python", "javascript", "bash"]).optional(),
      code: z.string().max(50_000).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        operation: { type: "string", enum: ["evaluate_expression", "dataset_stats", "group_aggregate", "filter_sort", "remote_exec"] },
        expression: { type: "string", description: "Ex: (1250 * 0.15) + 89.9" },
        vfsPath: { type: "string", description: "Arquivo CSV ou JSON no VFS para analisar" },
        numericField: { type: "string" },
        groupByField: { type: "string" },
        code: { type: "string" },
      },
      required: ["operation"],
    },
    handler: async (ctx, args) => {
      if (args.operation === "remote_exec" && !ctx.identity?.id) {
        throw new Error("Execução em VM Sandbox remota exige sessão autenticada.");
      }
      const res = await executeSafeComputeSandbox(args, ctx.vfsFiles, ctx.signal);
      return {
        ...res,
        _summary: res.success
          ? `[${res.runtime}] ${res.stdout.slice(0, 240)}`
          : `[${res.runtime} ERR] ${res.stderr || "Falha na computação"}`,
      };
    },
  },

  // ─── MÓDULO NATIVO: E-MAIL CORPORATIVO WAESY (8 TOOLS ZERO-TRUST + HITL) ──
  email_list_threads: {
    name: "email_list_threads",
    module: "corporate_email",
    description: "Lista threads da caixa de E-mail Corporativo da loja (inbox, urgentes, não lidos, PNR ou busca textual).",
    tier: "store_staff",
    requiredScope: "store:email:read",
    permission: { action: "read", resource: "chat" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      folder: z.enum(["inbox", "sent", "drafts", "archive", "spam", "trash", "all"]).default("inbox"),
      category: z.enum(["all", "urgent", "support", "commercial", "financial", "ads", "spam", "general"]).default("all"),
      onlyUnread: z.boolean().optional(),
      onlyUrgent: z.boolean().optional(),
      search: z.string().max(120).optional(),
      limit: z.number().int().min(1).max(50).default(15),
    }),
    inputSchema: {
      type: "object",
      properties: {
        folder: { type: "string", enum: ["inbox", "sent", "drafts", "archive", "spam", "trash", "all"] },
        category: { type: "string", enum: ["all", "urgent", "support", "commercial", "financial", "ads", "spam", "general"] },
        onlyUnread: { type: "boolean" },
        onlyUrgent: { type: "boolean" },
        search: { type: "string" },
        limit: { type: "number" },
      },
    },
    handler: async (ctx, args) => {
      const { handleEmailListThreads } = await import("@/services/mcp-tools-email.server");
      return handleEmailListThreads(ctx, args);
    },
  },

  email_read_thread: {
    name: "email_read_thread",
    module: "corporate_email",
    description: "Lê uma thread de e-mail corporativo com firewall anti-prompt-injection e metadados vinculados.",
    tier: "store_staff",
    requiredScope: "store:email:read",
    permission: { action: "read", resource: "chat" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      threadId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: { threadId: { type: "string" } },
      required: ["threadId"],
    },
    handler: async (ctx, args) => {
      const { handleEmailReadThread } = await import("@/services/mcp-tools-email.server");
      return handleEmailReadThread(ctx, args);
    },
  },

  email_triage_inbox_ai: {
    name: "email_triage_inbox_ai",
    module: "corporate_email",
    description: "Executa triagem IA real em lote nos e-mails da caixa de entrada sem resumo, classificando categoria, urgência e PNR.",
    tier: "store_staff",
    requiredScope: "store:email:write",
    permission: { action: "update", resource: "chat" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      limit: z.number().int().min(1).max(15).default(5),
    }),
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number" } },
    },
    handler: async (ctx, args) => {
      const { handleEmailTriageInboxAi } = await import("@/services/mcp-tools-email.server");
      return handleEmailTriageInboxAi(ctx, args);
    },
  },

  email_draft_reply_ai: {
    name: "email_draft_reply_ai",
    module: "corporate_email",
    description: "Gera e salva rascunho de resposta IA contextualizado para uma thread de e-mail corporativo (não envia automaticamente).",
    tier: "store_staff",
    requiredScope: "store:email:write",
    permission: { action: "create", resource: "chat" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      threadId: z.string().uuid(),
      instruction: z.string().max(1000).optional(),
      tone: z.string().max(40).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        threadId: { type: "string" },
        instruction: { type: "string" },
        tone: { type: "string" },
      },
      required: ["threadId"],
    },
    handler: async (ctx, args) => {
      const { handleEmailDraftReplyAi } = await import("@/services/mcp-tools-email.server");
      return handleEmailDraftReplyAi(ctx, args);
    },
  },

  email_send_corporate: {
    name: "email_send_corporate",
    module: "corporate_email",
    description: "Prepara ou dispara e-mail corporativo real via Resend/Waesy Mail. Exige aprovação humana explícita (HITL) antes do disparo externo.",
    tier: "store_staff",
    requiredScope: "store:email:send",
    permission: { action: "create", resource: "chat" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      toEmails: z.array(z.string().email()).min(1).max(10),
      subject: z.string().min(1).max(240),
      bodyText: z.string().min(1).max(20000),
      replyToThreadId: z.string().uuid().optional(),
      approvedExecution: z.boolean().optional().default(false),
      approvalId: z.string().uuid().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        toEmails: { type: "array", items: { type: "string" } },
        subject: { type: "string" },
        bodyText: { type: "string" },
        replyToThreadId: { type: "string" },
        approvedExecution: { type: "boolean" },
      },
      required: ["toEmails", "subject", "bodyText"],
    },
    handler: async (ctx, args) => {
      const { handleEmailSendCorporate } = await import("@/services/mcp-tools-email.server");
      return handleEmailSendCorporate(ctx, args);
    },
  },

  email_create_lead_or_ticket: {
    name: "email_create_lead_or_ticket",
    module: "corporate_email",
    description: "Converte uma thread de e-mail corporativo em Lead no CRM ou Ticket de Suporte vinculado.",
    tier: "store_staff",
    requiredScope: "store:email:write",
    permission: { action: "create", resource: "chat" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      threadId: z.string().uuid(),
      target: z.enum(["lead", "ticket"]),
    }),
    inputSchema: {
      type: "object",
      properties: {
        threadId: { type: "string" },
        target: { type: "string", enum: ["lead", "ticket"] },
      },
      required: ["threadId", "target"],
    },
    handler: async (ctx, args) => {
      const { handleEmailCreateLeadOrTicket } = await import("@/services/mcp-tools-email.server");
      return handleEmailCreateLeadOrTicket(ctx, args);
    },
  },

  email_forward_to_whatsapp: {
    name: "email_forward_to_whatsapp",
    module: "corporate_email",
    description: "Encaminha resumo sanitizado de e-mail corporativo como nota interna em uma conversa WhatsApp/Atendimento (com confirmação HITL).",
    tier: "store_staff",
    requiredScope: "store:email:write",
    permission: { action: "create", resource: "chat" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      threadId: z.string().uuid(),
      chatThreadId: z.string().uuid().optional(),
      approvedExecution: z.boolean().optional().default(false),
    }),
    inputSchema: {
      type: "object",
      properties: {
        threadId: { type: "string" },
        chatThreadId: { type: "string" },
        approvedExecution: { type: "boolean" },
      },
      required: ["threadId"],
    },
    handler: async (ctx, args) => {
      const { handleEmailForwardToWhatsApp } = await import("@/services/mcp-tools-email.server");
      return handleEmailForwardToWhatsApp(ctx, args);
    },
  },

  email_get_mailbox_health: {
    name: "email_get_mailbox_health",
    module: "corporate_email",
    description: "Verifica saúde da caixa de e-mail corporativo da loja (aliases ativos, status Resend, não lidos, urgentes e outbox).",
    tier: "store_staff",
    requiredScope: "store:email:read",
    permission: { action: "read", resource: "chat" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {},
    },
    handler: async (ctx, args) => {
      const { handleEmailGetMailboxHealth } = await import("@/services/mcp-tools-email.server");
      return handleEmailGetMailboxHealth(ctx, args);
    },
  },

  // ─── MÓDULO NATIVO: OMNI-BUILDER AST CIRÚRGICO (4 TOOLS ZERO-TRUST) ──────
  omnibuilder_list_documents: {
    name: "omnibuilder_list_documents",
    module: "builder",
    description: "Lista páginas e landing pages reais do Omni-Builder pertencentes à loja autorizada.",
    tier: "store_staff",
    requiredScope: "store:builder:read",
    permission: { action: "read", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number" } },
    },
    handler: async (ctx, args) => {
      const { handleOmniBuilderListDocuments } = await import("@/services/mcp-tools-builder.server");
      return handleOmniBuilderListDocuments(ctx, args);
    },
  },

  omnibuilder_inspect_document: {
    name: "omnibuilder_inspect_document",
    module: "builder",
    description: "Inspeciona a árvore de blocos (AST), IDs e estado de publicação de um documento do Omni-Builder.",
    tier: "store_staff",
    requiredScope: "store:builder:read",
    permission: { action: "read", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      documentId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: { documentId: { type: "string" } },
      required: ["documentId"],
    },
    handler: async (ctx, args) => {
      const { handleOmniBuilderInspectDocument } = await import("@/services/mcp-tools-builder.server");
      return handleOmniBuilderInspectDocument(ctx, args);
    },
  },

  omnibuilder_generate_page_draft: {
    name: "omnibuilder_generate_page_draft",
    module: "builder",
    description: "Gera um rascunho completo de página no Omni-Builder usando o AI Squad LLM real enriquecido com dados da loja (requer revisão humana antes de publicar).",
    tier: "store_staff",
    requiredScope: "store:builder:write",
    permission: { action: "create", resource: "settings" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      title: z.string().min(2).max(160),
      prompt: z.string().min(5).max(2000),
      slug: z.string().min(2).max(80).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        prompt: { type: "string" },
        slug: { type: "string" },
      },
      required: ["title", "prompt"],
    },
    handler: async (ctx, args) => {
      const { handleOmniBuilderGeneratePageDraft } = await import("@/services/mcp-tools-builder.server");
      return handleOmniBuilderGeneratePageDraft(ctx, args);
    },
  },

  omnibuilder_patch_block: {
    name: "omnibuilder_patch_block",
    module: "builder",
    description: "Aplica um patch cirúrgico em um bloco específico do Omni-Builder sem reescrever o restante da página.",
    tier: "store_staff",
    requiredScope: "store:builder:write",
    permission: { action: "update", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      documentId: z.string().uuid(),
      blockId: z.string().min(1).max(120),
      patch: z.object({
        title: z.string().max(160).optional(),
        subtitle: z.string().max(320).optional(),
        description: z.string().max(600).optional(),
        cta_text: z.string().max(60).optional(),
        cta_link: z.string().max(300).optional(),
        is_visible: z.boolean().optional(),
      }),
    }),
    inputSchema: {
      type: "object",
      properties: {
        documentId: { type: "string" },
        blockId: { type: "string" },
        patch: { type: "object" },
      },
      required: ["documentId", "blockId", "patch"],
    },
    handler: async (ctx, args) => {
      const { handleOmniBuilderPatchBlock } = await import("@/services/mcp-tools-builder.server");
      return handleOmniBuilderPatchBlock(ctx, args);
    },
  },

  // ─── CONECTORES EXTERNOS OAUTH 2.1: GOOGLE WORKSPACE & MICROSOFT 365 ─────
  connector_google_calendar_ops: {
    name: "connector_google_calendar_ops",
    module: "integrations",
    description: "Lista ou cria eventos no Google Calendar do usuário autenticado via OAuth 2.1 real no cofre ai_connectors.",
    tier: "store_staff",
    requiredScope: "connectors:google:write",
    permission: { action: "read", resource: "settings" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      action: z.enum(["list_events", "create_event"]),
      maxResults: z.number().int().min(1).max(25).optional(),
      timeMin: z.string().optional(),
      summary: z.string().max(180).optional(),
      description: z.string().max(1000).optional(),
      startIso: z.string().optional(),
      endIso: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list_events", "create_event"] },
        summary: { type: "string" },
        startIso: { type: "string" },
        endIso: { type: "string" },
      },
      required: ["action"],
    },
    handler: async (ctx, args) => {
      const { handleGoogleCalendarOps } = await import("@/services/mcp-tools-connectors.server");
      return handleGoogleCalendarOps(ctx, args);
    },
  },

  connector_google_drive_search: {
    name: "connector_google_drive_search",
    module: "integrations",
    description: "Pesquisa arquivos no Google Drive do usuário autenticado via OAuth 2.1 real.",
    tier: "store_staff",
    requiredScope: "connectors:google:read",
    permission: { action: "read", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      query: z.string().min(1).max(120),
      limit: z.number().int().min(1).max(25).default(10),
    }),
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" }, limit: { type: "number" } },
      required: ["query"],
    },
    handler: async (ctx, args) => {
      const { handleGoogleDriveSearch } = await import("@/services/mcp-tools-connectors.server");
      return handleGoogleDriveSearch(ctx, args);
    },
  },

  connector_microsoft_drive_search: {
    name: "connector_microsoft_drive_search",
    module: "integrations",
    description: "Pesquisa arquivos no Microsoft OneDrive via Microsoft Graph com OAuth 2.1 real.",
    tier: "store_staff",
    requiredScope: "connectors:microsoft:read",
    permission: { action: "read", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      query: z.string().min(1).max(120),
      limit: z.number().int().min(1).max(25).default(10),
    }),
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" }, limit: { type: "number" } },
      required: ["query"],
    },
    handler: async (ctx, args) => {
      const { handleMicrosoftDriveSearch } = await import("@/services/mcp-tools-connectors.server");
      return handleMicrosoftDriveSearch(ctx, args);
    },
  },

  tourism_duplicate_itinerary: {
    name: "tourism_duplicate_itinerary",
    module: "tourism",
    description: "Duplica uma proposta ou roteiro turístico existente na agência, adaptando título, cliente e datas para cotação rápida.",
    tier: "store_staff",
    requiredScope: "store:tourism:write",
    permission: { action: "create", resource: "orders" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      sourceProposalId: z.string().uuid(),
      newTitle: z.string().trim().min(3).max(160),
      newClientName: z.string().trim().min(2).max(140).optional(),
      travelStartDate: z.string().optional(),
      travelEndDate: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da agência" },
        sourceProposalId: { type: "string", description: "UUID da proposta de origem a duplicar" },
        newTitle: { type: "string", description: "Novo título da proposta duplicada" },
        newClientName: { type: "string", description: "Nome do novo cliente" },
        travelStartDate: { type: "string", description: "Data de início (YYYY-MM-DD)" },
        travelEndDate: { type: "string", description: "Data de fim (YYYY-MM-DD)" },
      },
      required: ["storeId", "sourceProposalId", "newTitle"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.tourism_duplicate_itinerary,
  },

  workspace_configure_ai_agent: {
    name: "workspace_configure_ai_agent",
    module: "workspace",
    description: "Configura o modo do motor de IA WhatsApp da loja (disabled, assisted, sandbox, autonomous), humanização e skills ativas.",
    tier: "store_staff",
    requiredScope: "store:workspace:write",
    permission: { action: "update", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      mode: z.enum(["disabled", "assisted", "sandbox", "autonomous"]),
      enabledAgents: z.array(z.string()).optional(),
      humanizeChunks: z.boolean().optional().default(true),
      voiceRepliesEnabled: z.boolean().optional().default(false),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja" },
        mode: { type: "string", enum: ["disabled", "assisted", "sandbox", "autonomous"] },
        enabledAgents: { type: "array", items: { type: "string" } },
        humanizeChunks: { type: "boolean" },
        voiceRepliesEnabled: { type: "boolean" },
      },
      required: ["storeId", "mode"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.workspace_configure_ai_agent,
  },

  list_store_units_and_availability: {
    name: "list_store_units_and_availability",
    module: "workspace",
    description: "Lista todas as unidades/filiais ativas da loja com endereço, status operacional, horários, pedido mínimo e configuração de auto-aceite.",
    tier: "public",
    requiredScope: "public:read",
    permission: { action: "read", resource: "settings" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja matriz" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.list_store_units_and_availability,
  },

  orders_extend_prep_sla: {
    name: "orders_extend_prep_sla",
    module: "orders",
    description: "Estende o SLA de tempo de preparo de um pedido ativo em minutos extras, registrando trilha em order_events.",
    tier: "store_staff",
    requiredScope: "store:orders:write",
    permission: { action: "update", resource: "orders" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      orderId: z.string().uuid(),
      extraMinutes: z.number().int().min(5).max(120),
      reason: z.string().max(240).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja" },
        orderId: { type: "string", description: "UUID do pedido" },
        extraMinutes: { type: "number", description: "Minutos adicionais de preparo (5 a 120)" },
        reason: { type: "string", description: "Justificativa opcional" },
      },
      required: ["storeId", "orderId", "extraMinutes"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.orders_extend_prep_sla,
  },

  franchise_get_network_health: {
    name: "franchise_get_network_health",
    module: "workspace",
    description: "Retorna KPIs agregados Zero-Trust da rede franqueadora (unidades online, faturamento, royalties, SLA e ruptura sem expor PII).",
    tier: "store_staff",
    requiredScope: "store:workspace:read",
    permission: { action: "read", resource: "analytics" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      periodDays: z.number().int().min(1).max(365).optional().default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja franqueadora" },
        periodDays: { type: "number", description: "Janela em dias (padrão 30)" },
      },
      required: ["storeId"],
    },
    handler: MCP_REGISTRY_DB_HANDLERS.franchise_get_network_health,
  },

  tourism_rank_flights: {
    name: "tourism_rank_flights",
    module: "tourism",
    description:
      "Ranqueia opções de voos de forma determinística (0-100) sem custo de tokens usando perfis balanced/budget/executive/family/senior.",
    tier: "public",
    requiredScope: "tourism:read",
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      profile: z.enum(["balanced", "budget", "executive", "family", "senior"]).optional(),
      avoidHubs: z.array(z.string().length(3)).optional(),
      requireCheckedBag: z.boolean().optional(),
      preferDirect: z.boolean().optional(),
      options: z
        .array(
          z.object({
            id: z.string().min(1),
            priceCents: z.number().min(0),
            totalDurationMinutes: z.number().min(1),
            stopsCount: z.number().int().min(0),
            connectionAirports: z.array(z.string()).optional(),
            minLayoverMinutes: z.number().nullable().optional(),
            departureHour: z.number().int().min(0).max(23).nullable().optional(),
            arrivalHour: z.number().int().min(0).max(23).nullable().optional(),
            checkedBagIncluded: z.boolean().optional(),
            carryOnIncluded: z.boolean().optional(),
            refundable: z.boolean().optional(),
            policyCompliant: z.boolean().optional(),
            airlineCode: z.string().optional(),
          }),
        )
        .max(100),
    }),
    inputSchema: {
      type: "object",
      properties: {
        profile: { type: "string", enum: ["balanced", "budget", "executive", "family", "senior"] },
        avoidHubs: { type: "array", items: { type: "string" } },
        requireCheckedBag: { type: "boolean" },
        preferDirect: { type: "boolean" },
        options: { type: "array", items: { type: "object" } },
      },
      required: ["options"],
    },
    handler: async (_ctx, args) => {
      const { rankFlights } = await import("@/lib/tourism/flight-scorer");
      return rankFlights(args.options, {
        profile: args.profile ?? "balanced",
        avoidHubs: args.avoidHubs,
        requireCheckedBag: args.requireCheckedBag,
        preferDirect: args.preferDirect,
      });
    },
  },

  tourism_calculate_flight_carbon: {
    name: "tourism_calculate_flight_carbon",
    module: "tourism",
    description:
      "Calcula pegada de carbono (kg CO2e), distância Haversine e estimativa de compensação ESG corporativa para trechos aéreos IATA.",
    tier: "public",
    requiredScope: "tourism:read",
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_public",
    inputZodSchema: z.object({
      originIata: z.string().length(3),
      destinationIata: z.string().length(3),
      cabinClass: z.enum(["economy", "premium_economy", "business", "first"]).optional(),
      passengersCount: z.number().int().min(1).max(500).optional(),
      roundTrip: z.boolean().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        originIata: { type: "string", description: "Código IATA de origem (ex: GRU)" },
        destinationIata: { type: "string", description: "Código IATA de destino (ex: LIS)" },
        cabinClass: { type: "string", enum: ["economy", "premium_economy", "business", "first"] },
        passengersCount: { type: "number" },
        roundTrip: { type: "boolean" },
      },
      required: ["originIata", "destinationIata"],
    },
    handler: async (_ctx, args) => {
      const { calculateTripCarbonSummary } = await import(
        "@/lib/tourism/esg-carbon-calculator"
      );
      const baseLeg = {
        originIata: String(args.originIata),
        destinationIata: String(args.destinationIata),
        cabin: args.cabinClass ?? "economy",
        passengers: args.passengersCount ?? 1,
      };
      const legs = args.roundTrip
        ? [
            baseLeg,
            {
              ...baseLeg,
              originIata: baseLeg.destinationIata,
              destinationIata: baseLeg.originIata,
            },
          ]
        : [baseLeg];
      return calculateTripCarbonSummary(legs);
    },
  },

  ...UNIVERSAL_WORKSPACE_MCP_TOOLS,
  ...MCP_TENANT_EXPANSION_TOOLS,
};

/**
 * Helper to retrieve tool by name
 */
export function getMcpToolByName(name: string): McpToolRegistryEntry | undefined {
  return MCP_TOOL_REGISTRY[name];
}

/**
 * Helper to list all tools derived from the registry
 */
export function getAllMcpTools(): McpToolRegistryEntry[] {
  return Object.values(MCP_TOOL_REGISTRY);
}

/**
 * Filter tools by module
 */
export function getMcpToolsByModule(module: McpModuleType): McpToolRegistryEntry[] {
  return Object.values(MCP_TOOL_REGISTRY).filter((t) => t.module === module);
}
