import { z } from "zod";
import type { McpToolRegistryEntry } from "./mcp-tool-types";
import { MCP_WORKSPACE_ANALYTICS_HANDLERS } from "@/services/mcp-tools-db.server";

export const UNIVERSAL_WORKSPACE_MCP_TOOLS: Record<string, McpToolRegistryEntry> = {
  // ─── 1. VITALIDADE DE CONVERSAS & LEADS (ESQUECIDOS vs ESFRIANDO) ────────
  vitality_audit_forgotten_and_cooling: {
    name: "vitality_audit_forgotten_and_cooling",
    module: "vitality",
    description:
      "Audita conversas e leads da loja distinguindo quem parou de responder: clientes esquecidos/sem retorno da equipe versus leads esfriando/sem retorno do cliente. Exclui grupos, canais, equipe interna e encerrados.",
    tier: "store_staff",
    requiredScope: "store:chat:read",
    permission: { action: "read", resource: "customers" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      department: z.string().optional(),
      focus: z.enum(["all", "team_forgot", "client_cooling", "leads_only"]).default("all"),
      includeLeads: z.boolean().default(true),
      limit: z.number().int().min(1).max(150).default(50),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        department: { type: "string", description: "Filtro opcional de setor/fila (slug)" },
        focus: {
          type: "string",
          enum: ["all", "team_forgot", "client_cooling", "leads_only"],
          description: "all | team_forgot (equipe esqueceu) | client_cooling (cliente parou de responder) | leads_only",
        },
        includeLeads: { type: "boolean", description: "Incluir análise de leads do CRM em leads_crm" },
        limit: { type: "integer", description: "Máximo de itens detalhados por categoria (padrão 50)" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.vitality_audit_forgotten_and_cooling,
  },

  vitality_diagnose_conversations_ai: {
    name: "vitality_diagnose_conversations_ai",
    module: "vitality",
    description:
      "Lê o histórico real de mensagens das conversas selecionadas/críticas e usa IA para classificar quem parou de responder (team_forgot, client_stopped, client_asked_wait, naturally_closed), sugerir próxima ação e gravar na thread.",
    tier: "store_staff",
    requiredScope: "store:chat:write",
    permission: { action: "update", resource: "customers" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      threadIds: z.array(z.string().uuid()).max(20).optional(),
      maxThreads: z.number().int().min(1).max(20).default(10),
      useAi: z.boolean().default(true),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        threadIds: { type: "array", items: { type: "string" }, description: "IDs opcionais de conversas específicas" },
        maxThreads: { type: "integer", description: "Quantidade máxima de conversas a diagnosticar (máx 20)" },
        useAi: { type: "boolean", description: "Usar diagnóstico semântico por IA com fallback determinístico (padrão true)" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.vitality_diagnose_conversations_ai,
  },

  // ─── 2. SETORES DE ATENDIMENTO, FILAS, ATENDENTES & CONVERSAS ────────────
  attendance_get_sector_overview: {
    name: "attendance_get_sector_overview",
    module: "attendance",
    description:
      "Mede desempenho e filas de todos os setores/departamentos de atendimento (ou de um setor específico): conversas abertas, esquecidas pela equipe, leads esfriando, atendentes online e carga individual.",
    tier: "store_staff",
    requiredScope: "store:chat:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      departmentSlugOrName: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        departmentSlugOrName: { type: "string", description: "Nome ou slug opcional de um setor específico (ex: 'suporte', 'vendas', 'financeiro')" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.attendance_get_sector_overview,
  },

  attendance_get_thread_conversation: {
    name: "attendance_get_thread_conversation",
    module: "attendance",
    description:
      "Lê os metadados de uma conversa do WhatsApp/chat e suas últimas mensagens reais (excluindo notas sigilosas apenas se solicitado) junto com o diagnóstico de vitalidade.",
    tier: "store_staff",
    requiredScope: "store:chat:read",
    permission: { action: "read", resource: "customers" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      threadId: z.string().uuid(),
      limit: z.number().int().min(1).max(60).default(25),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        threadId: { type: "string", description: "UUID da conversa (chat_threads)" },
        limit: { type: "integer", description: "Quantidade de mensagens recentes (padrão 25, máx 60)" },
      },
      required: ["storeId", "threadId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.attendance_get_thread_conversation,
  },

  attendance_transfer_or_assign_thread: {
    name: "attendance_transfer_or_assign_thread",
    module: "attendance",
    description:
      "Transfere uma conversa para outro setor/departamento, atribui a um atendente ou atualiza o status da conversa (open, pending, resolved, closed).",
    tier: "store_staff",
    requiredScope: "store:chat:write",
    permission: { action: "update", resource: "customers" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      threadId: z.string().uuid(),
      departmentSlug: z.string().min(1).optional(),
      assignedToProfileId: z.string().uuid().nullable().optional(),
      status: z.enum(["open", "pending", "resolved", "closed"]).optional(),
      internalNote: z.string().max(400).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        threadId: { type: "string", description: "UUID da conversa" },
        departmentSlug: { type: "string", description: "Slug do setor destino" },
        assignedToProfileId: { type: "string", description: "UUID do atendente responsável (ou null para liberar)" },
        status: { type: "string", enum: ["open", "pending", "resolved", "closed"] },
        internalNote: { type: "string", description: "Nota interna opcional registrando o motivo da ação" },
      },
      required: ["storeId", "threadId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.attendance_transfer_or_assign_thread,
  },

  // ─── 3. CRM, PIPELINES, ESTÁGIOS & CLIENTES ──────────────────────────────
  crm_list_leads: {
    name: "crm_list_leads",
    module: "crm",
    description:
      "Lista leads e oportunidades do funil CRM da loja com estágio real (custom_fields.kanban_stage_key/pipeline_stage/status), valor estimado, temperatura/vitalidade e totais por coluna do Kanban.",
    tier: "store_staff",
    requiredScope: "store:crm:read",
    permission: { action: "read", resource: "customers" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      stage: z.string().optional(),
      search: z.string().optional(),
      vitalityFilter: z.enum(["all", "forgotten", "cooling", "cold"]).default("all"),
      includeIgnored: z.boolean().default(false),
      limit: z.number().int().min(1).max(150).default(50),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        stage: { type: "string", description: "Filtro opcional por estágio ou nome da coluna do Kanban" },
        search: { type: "string", description: "Busca por nome, telefone, título ou destino/interesse" },
        vitalityFilter: { type: "string", enum: ["all", "forgotten", "cooling", "cold"] },
        includeIgnored: { type: "boolean", description: "Incluir contatos ocultados/ignorados do funil comercial" },
        limit: { type: "integer", description: "Máximo de leads retornados (padrão 50, máx 150)" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.crm_list_leads,
  },

  crm_update_lead_stage_or_details: {
    name: "crm_update_lead_stage_or_details",
    module: "crm",
    description:
      "Move um lead para qualquer estágio do Kanban (com persistência tripla segura de status, pipeline_stage e custom_fields.kanban_stage_key) ou ignora/oculta contato não-comercial do funil.",
    tier: "store_staff",
    requiredScope: "store:crm:write",
    permission: { action: "update", resource: "customers" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      leadId: z.string().uuid(),
      targetStage: z.string().optional(),
      ignoreAsNonLead: z.boolean().optional(),
      ignoreReason: z.string().max(240).optional(),
      notesAppend: z.string().max(500).optional(),
      estimatedValueBrl: z.number().min(0).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        leadId: { type: "string", description: "UUID do lead em leads_crm" },
        targetStage: { type: "string", description: "Chave ou nome do estágio destino no Kanban" },
        ignoreAsNonLead: { type: "boolean", description: "Se true, oculta o contato do funil comercial sem apagar conversas WhatsApp" },
        ignoreReason: { type: "string", description: "Motivo da ocultação (ex: 'Equipe interna', 'Fornecedor')" },
        notesAppend: { type: "string", description: "Observação adicional salva nas notas do lead" },
        estimatedValueBrl: { type: "number", description: "Valor estimado em R$" },
      },
      required: ["storeId", "leadId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.crm_update_lead_stage_or_details,
  },

  crm_search_customers: {
    name: "crm_search_customers",
    module: "crm",
    description:
      "Pesquisa clientes cadastrados na carteira (customers_crm) por nome, telefone, e-mail ou estágio RFV, com total de pedidos e LTV.",
    tier: "store_staff",
    requiredScope: "store:crm:read",
    permission: { action: "read", resource: "customers" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      search: z.string().optional(),
      rfvStage: z.string().optional(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        search: { type: "string", description: "Nome, telefone ou e-mail do cliente" },
        rfvStage: { type: "string", description: "Segmento RFV (ex: vip, at_risk, champion)" },
        limit: { type: "integer", description: "Limite de resultados (padrão 30, máx 100)" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.crm_search_customers,
  },

  // ─── 4. SUPORTE & CHAMADOS (HELP DESK + APP CLIENTE) ────────────────────
  support_get_tickets_overview: {
    name: "support_get_tickets_overview",
    module: "support",
    description:
      "Consolida dados completos do setor de suporte: chamados internos/operacionais (operator_support_tickets) e chamados de clientes/App (store_support_tickets), incluindo status, prioridades, prazos vencidos, CSAT e listagem filtrável.",
    tier: "store_staff",
    requiredScope: "store:support:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      status: z.enum(["all", "open", "in_progress", "waiting_customer", "resolved", "closed"]).default("all"),
      priority: z.enum(["all", "low", "normal", "high", "urgent"]).default("all"),
      limit: z.number().int().min(1).max(100).default(40),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        status: { type: "string", enum: ["all", "open", "in_progress", "waiting_customer", "resolved", "closed"] },
        priority: { type: "string", enum: ["all", "low", "normal", "high", "urgent"] },
        limit: { type: "integer", description: "Máximo de chamados retornados (padrão 40)" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.support_get_tickets_overview,
  },

  support_create_or_update_ticket: {
    name: "support_create_or_update_ticket",
    module: "support",
    description: "Cria um novo chamado de suporte ou atualiza status, prioridade ou responsável de um chamado existente.",
    tier: "store_staff",
    requiredScope: "store:support:write",
    permission: { action: "update", resource: "orders" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      action: z.enum(["create", "update"]),
      ticketId: z.string().uuid().optional(),
      subject: z.string().min(3).max(160).optional(),
      category: z.string().optional(),
      priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
      status: z.enum(["open", "in_progress", "waiting_customer", "resolved", "closed"]).optional(),
      customerName: z.string().optional(),
      customerPhone: z.string().optional(),
      assignedToProfileId: z.string().uuid().nullable().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        action: { type: "string", enum: ["create", "update"] },
        ticketId: { type: "string", description: "UUID do chamado (obrigatório quando action=update)" },
        subject: { type: "string", description: "Título/Assunto do chamado (obrigatório quando action=create)" },
        category: { type: "string" },
        priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
        status: { type: "string", enum: ["open", "in_progress", "waiting_customer", "resolved", "closed"] },
        customerName: { type: "string" },
        customerPhone: { type: "string" },
        assignedToProfileId: { type: "string", nullable: true },
      },
      required: ["storeId", "action"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.support_create_or_update_ticket,
  },

  // ─── 5. VENDAS, RECEITAS, FINANCEIRO & COMISSÕES ──────────────────────────
  sales_get_performance_report: {
    name: "sales_get_performance_report",
    module: "financial",
    description:
      "Gera relatório completo de vendas, pedidos, transações financeiras (entradas vs saídas), contas a pagar pendentes e comissões no período escolhido.",
    tier: "store_staff",
    requiredScope: "store:financial:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      days: z.number().int().min(1).max(365).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        days: { type: "integer", description: "Janela em dias (padrão 30, máx 365)" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.sales_get_performance_report,
  },

  // ─── 6. TAREFAS OPERACIONAIS, PROJETOS & INBOX OMNICHANNEL ────────────────
  tasks_list_and_manage: {
    name: "tasks_list_and_manage",
    module: "tasks",
    description: "Lista, cria ou atualiza tarefas operacionais em workspace_tasks com suporte a projeto, etiquetas, capa, localização, observadores, datas e múltiplos checklists.",
    tier: "store_staff",
    requiredScope: "store:tasks:write",
    permission: { action: "update", resource: "reports" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      action: z.enum(["list", "create", "update_status"]).default("list"),
      status: z.enum(["todo", "in_progress", "review", "done", "archived"]).optional(),
      priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
      taskId: z.string().uuid().optional(),
      projectId: z.string().uuid().optional().nullable(),
      labelIds: z.array(z.string().uuid()).max(12).optional(),
      labelId: z.string().uuid().optional(),
      title: z.string().min(2).max(160).optional(),
      description: z.string().max(1000).optional(),
      startDateIso: z.string().optional(),
      dueDateIso: z.string().optional(),
      isMyDay: z.boolean().optional(),
      cardCover: z
        .object({
          type: z.enum(["color", "image"]),
          colorToken: z.string().max(40).optional(),
          imageUrl: z.string().url().optional(),
          size: z.enum(["header", "full"]).optional(),
        })
        .optional()
        .nullable(),
      location: z
        .object({
          label: z.string().max(240),
          address: z.string().max(320).optional(),
          city: z.string().max(120).optional(),
          state: z.string().max(16).optional(),
          lat: z.number().optional(),
          lng: z.number().optional(),
        })
        .optional()
        .nullable(),
      watcherIds: z.array(z.string().uuid()).max(30).optional(),
      checklists: z
        .array(
          z.object({
            groupName: z.string().min(1).max(80).default("Checklist"),
            title: z.string().min(1).max(200),
          }),
        )
        .max(30)
        .optional(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        action: { type: "string", enum: ["list", "create", "update_status"] },
        status: { type: "string", enum: ["todo", "in_progress", "review", "done", "archived"] },
        priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
        taskId: { type: "string" },
        projectId: { type: "string", description: "UUID do projeto em workspace_projects" },
        labelIds: { type: "array", items: { type: "string" } },
        labelId: { type: "string" },
        title: { type: "string" },
        description: { type: "string" },
        startDateIso: { type: "string" },
        dueDateIso: { type: "string" },
        isMyDay: { type: "boolean" },
        cardCover: { type: "object" },
        location: { type: "object" },
        watcherIds: { type: "array", items: { type: "string" } },
        checklists: { type: "array", items: { type: "object" } },
        limit: { type: "integer" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.tasks_list_and_manage,
  },

  workspace_projects_manage: {
    name: "workspace_projects_manage",
    module: "tasks",
    description: "Lista, cria, atualiza ou arquiva projetos em workspace_projects da loja autorizada.",
    tier: "store_staff",
    requiredScope: "store:tasks:write",
    permission: { action: "update", resource: "reports" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      action: z.enum(["list", "create", "update", "archive"]).default("list"),
      projectId: z.string().uuid().optional(),
      name: z.string().min(2).max(120).optional(),
      description: z.string().max(1000).optional().nullable(),
      colorToken: z.string().max(40).optional(),
      status: z.enum(["active", "paused", "completed", "archived"]).optional(),
      startDateIso: z.string().optional().nullable(),
      dueDateIso: z.string().optional().nullable(),
      memberIds: z.array(z.string().uuid()).max(30).optional(),
      linkedTravelProjectId: z.string().uuid().optional().nullable(),
      linkedCopilotProjectId: z.string().uuid().optional().nullable(),
      linkedStudioProjectId: z.string().uuid().optional().nullable(),
      limit: z.number().int().min(1).max(100).default(50),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        action: { type: "string", enum: ["list", "create", "update", "archive"] },
        projectId: { type: "string" },
        name: { type: "string" },
        description: { type: "string" },
        colorToken: { type: "string" },
        status: { type: "string", enum: ["active", "paused", "completed", "archived"] },
        startDateIso: { type: "string" },
        dueDateIso: { type: "string" },
        memberIds: { type: "array", items: { type: "string" } },
        linkedTravelProjectId: { type: "string" },
        linkedCopilotProjectId: { type: "string" },
        linkedStudioProjectId: { type: "string" },
        limit: { type: "integer" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.workspace_projects_manage,
  },

  workspace_inbox_triage: {
    name: "workspace_inbox_triage",
    module: "tasks",
    description: "Lista demandas pendentes do Inbox de Tarefas (e-mails, formulários, capturas), converte item em tarefa no Pipe ou dispensa item de forma persistente.",
    tier: "store_staff",
    requiredScope: "store:tasks:write",
    permission: { action: "update", resource: "reports" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      action: z.enum(["list", "convert_to_task", "dismiss"]).default("list"),
      sourceChannel: z.enum(["email", "form", "manual"]).optional(),
      sourceId: z.string().uuid().optional(),
      projectId: z.string().uuid().optional().nullable(),
      targetStageKey: z.string().max(60).optional(),
      dueDateIso: z.string().optional().nullable(),
      limit: z.number().int().min(1).max(50).default(25),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        action: { type: "string", enum: ["list", "convert_to_task", "dismiss"] },
        sourceChannel: { type: "string", enum: ["email", "form", "manual"] },
        sourceId: { type: "string" },
        projectId: { type: "string" },
        targetStageKey: { type: "string" },
        dueDateIso: { type: "string" },
        limit: { type: "integer" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.workspace_inbox_triage,
  },

  // ─── 7. E-MAIL CORPORATIVO ────────────────────────────────────────────────
  email_list_corporate_inbox: {
    name: "email_list_corporate_inbox",
    module: "corporate_email",
    description: "Lista e filtra e-mails corporativos da loja por pasta, categoria IA (urgent/support/commercial/financial) e não lidos.",
    tier: "store_staff",
    requiredScope: "store:email:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      folder: z.enum(["inbox", "sent", "drafts", "archive"]).default("inbox"),
      aiCategory: z.enum(["all", "urgent", "support", "commercial", "financial"]).default("all"),
      unreadOnly: z.boolean().default(false),
      limit: z.number().int().min(1).max(60).default(25),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        folder: { type: "string", enum: ["inbox", "sent", "drafts", "archive"] },
        aiCategory: { type: "string", enum: ["all", "urgent", "support", "commercial", "financial"] },
        unreadOnly: { type: "boolean" },
        limit: { type: "integer" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.email_list_corporate_inbox,
  },

  email_get_thread_digest: {
    name: "email_get_thread_digest",
    module: "corporate_email",
    description: "Lê o digest compacto (~60 tokens) e o texto delta sem citações de uma thread de e-mail para economia máxima de tokens.",
    tier: "store_staff",
    requiredScope: "store:email:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      threadId: z.string().uuid(),
      maxMessages: z.number().int().min(1).max(10).default(3),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        threadId: { type: "string", description: "UUID da thread de e-mail" },
        maxMessages: { type: "integer", description: "Máximo de mensagens recentes" },
      },
      required: ["storeId", "threadId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.email_get_thread_digest,
  },

  // ─── 8. CATÁLOGO & ESTOQUE ────────────────────────────────────────────────
  catalog_manage_products: {
    name: "catalog_manage_products",
    module: "catalog",
    description: "Consulta produtos e estoque da loja (incluindo alertas de estoque baixo) ou ajusta estoque de uma variante/produto.",
    tier: "store_staff",
    requiredScope: "store:catalog:write",
    permission: { action: "update", resource: "products" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      action: z.enum(["list", "update_stock"]).default("list"),
      search: z.string().optional(),
      lowStockOnly: z.boolean().default(false),
      productId: z.string().uuid().optional(),
      variantId: z.string().uuid().optional(),
      newStock: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        action: { type: "string", enum: ["list", "update_stock"] },
        search: { type: "string" },
        lowStockOnly: { type: "boolean" },
        productId: { type: "string", description: "UUID do produto" },
        variantId: { type: "string", description: "UUID opcional da variação em product_variants" },
        newStock: { type: "integer" },
        limit: { type: "integer" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.catalog_manage_products,
  },

  // ─── 9. AGENDA, RESERVAS & ORDENS DE SERVIÇO (SAÚDE/BELEZA/OFICINAS) ─────
  scheduling_list_appointments: {
    name: "scheduling_list_appointments",
    module: "scheduling",
    description:
      "Lista agendamentos, atendimentos agendados (booking_appointments) e ordens de serviço técnicas (service_orders) para qualquer nicho de serviços, saúde, estética ou oficina.",
    tier: "store_staff",
    requiredScope: "store:scheduling:read",
    permission: { action: "read", resource: "orders" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      status: z.string().optional(),
      limit: z.number().int().min(1).max(80).default(25),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        status: { type: "string" },
        limit: { type: "integer" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.scheduling_list_appointments,
  },

  // ─── 10. PULSO EXECUTIVO UNIVERSAL MULTI-NICHO ────────────────────────────
  workspace_get_executive_pulse: {
    name: "workspace_get_executive_pulse",
    module: "workspace",
    description:
      "Visão executiva completa da operação da loja adaptada automaticamente ao nicho ativo: Vitalidade de Conversas, Funil CRM, Suporte, Vendas/Financeiro, Tarefas, E-mails e Agenda/OS em uma única chamada.",
    tier: "store_staff",
    requiredScope: "store:analytics:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      periodDays: z.number().int().min(1).max(90).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        periodDays: { type: "integer", description: "Janela para métricas financeiras (padrão 30)" },
      },
      required: ["storeId"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.workspace_get_executive_pulse,
  },

  // ─── 11. GERADOR DE TABELAS & PLANILHAS ESTRUTURADAS ──────────────────────
  copilot_build_data_table: {
    name: "copilot_build_data_table",
    module: "workspace",
    description:
      "Formata e valida qualquer conjunto de registros reais obtidos pelas ferramentas MCP em uma tabela/planilha estruturada exportável para Excel (.xls/.csv) com totalização automática.",
    tier: "store_staff",
    requiredScope: "store:analytics:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      title: z.string().min(2).max(140),
      headers: z.array(z.string().min(1)).min(1).max(12),
      rows: z.array(z.array(z.union([z.string(), z.number()]))).max(200),
      summaryColumns: z.array(z.number().int().min(0).max(11)).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID opcional da loja autorizada" },
        title: { type: "string", description: "Título da planilha/tabela" },
        headers: { type: "array", items: { type: "string" }, description: "Cabeçalhos das colunas" },
        rows: {
          type: "array",
          items: { type: "array", items: { type: ["string", "number"] } },
          description: "Linhas reais coletadas das ferramentas MCP anteriores",
        },
        summaryColumns: {
          type: "array",
          items: { type: "integer" },
          description: "Índices base-0 das colunas numéricas que devem receber linha Total automática",
        },
      },
      required: ["title", "headers", "rows"],
    },
    handler: MCP_WORKSPACE_ANALYTICS_HANDLERS.copilot_build_data_table,
  },
};
