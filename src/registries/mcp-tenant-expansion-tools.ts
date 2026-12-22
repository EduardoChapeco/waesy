/**
 * mcp-tenant-expansion-tools.ts — Expansão Modular de Tools Tenant-Scoped
 *
 * Cobre os módulos novos do ecossistema Waesy (estritamente isolados por `ctx.storeId`):
 * - editorial_studio (posts, agendamentos, matriz de formatos e substratos de impressão)
 * - forms (Waesy Forms v2: formulários e submissões)
 * - sponsors (patrocinadores e campanhas)
 * - affiliates (afiliados e comissões)
 * - tasks (projetos e tarefas Kanban)
 * - builder / branded_app (configuração e status do App Oficial)
 */

import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { EDITORIAL_FORMAT_SPECS, PRINT_SUBSTRATES } from "@/lib/editorial/editorial-domain";
import type { McpToolRegistryEntry } from "./mcp-tool-types";

export const MCP_TENANT_EXPANSION_TOOLS: Record<string, McpToolRegistryEntry> = {
  editorial_list_posts: {
    name: "editorial_list_posts",
    module: "editorial_studio",
    description: "Lista publicações do Calendário Editorial da loja (rascunhos, aprovação, agendadas e publicadas).",
    tier: "store_staff",
    requiredScope: "editorial:read",
    idempotent: true,
    rateLimitBucket: "editorial_read",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      stage: z.enum(["idea", "in_production", "pending_approval", "scheduled", "published"]).optional(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string" },
        stage: { type: "string", enum: ["idea", "in_production", "pending_approval", "scheduled", "published"] },
        limit: { type: "number", default: 30 },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const supabase = getServerClient();
      let q = (supabase.from("editorial_calendar_posts") as any)
        .select("id, title, content, type, channels, editorial_stage, status, scheduled_for, created_at")
        .eq("store_id", ctx.storeId)
        .order("scheduled_for", { ascending: false })
        .limit(args.limit);
      if (args.stage) q = q.eq("editorial_stage", args.stage);
      const { data } = await q;
      return { storeId: ctx.storeId, posts: data || [] };
    },
  },

  editorial_get_format_specs: {
    name: "editorial_get_format_specs",
    module: "editorial_studio",
    description: "Retorna a matriz canônica de formatos digitais (IG/WA/App/Google/E-mail) e substratos físicos de impressão/adesivo.",
    tier: "store_staff",
    requiredScope: "editorial:read",
    idempotent: true,
    rateLimitBucket: "editorial_read",
    inputZodSchema: z.object({ storeId: z.string().uuid() }),
    inputSchema: { type: "object", properties: { storeId: { type: "string" } }, required: ["storeId"] },
    handler: async () => ({
      formats: EDITORIAL_FORMAT_SPECS,
      printSubstrates: PRINT_SUBSTRATES,
    }),
  },

  editorial_create_draft_post: {
    name: "editorial_create_draft_post",
    module: "editorial_studio",
    description: "Cria um novo rascunho de publicação no Calendário Editorial da loja (etapa in_production).",
    tier: "store_staff",
    requiredScope: "editorial:write",
    idempotent: false,
    rateLimitBucket: "editorial_write",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      title: z.string().trim().min(2).max(140),
      content: z.string().trim().max(4000).default(""),
      type: z.enum(["story", "flyer", "product_drop", "ad_campaign"]).default("story"),
      channels: z
        .array(
          z.enum([
            "instagram_feed",
            "instagram_reels",
            "instagram_stories",
            "whatsapp_campaign",
            "whatsapp_status",
            "app_vitrine",
            "google_business",
            "email_marketing",
          ]),
        )
        .min(1)
        .default(["instagram_feed"]),
      scheduledFor: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string" },
        title: { type: "string" },
        content: { type: "string" },
        type: { type: "string", enum: ["story", "flyer", "product_drop", "ad_campaign"] },
        channels: { type: "array", items: { type: "string" } },
        scheduledFor: { type: "string" },
      },
      required: ["storeId", "title"],
    },
    handler: async (ctx, args) => {
      const supabase = getServerClient();
      const scheduledIso = args.scheduledFor || new Date(Date.now() + 86_400_000).toISOString();
      const { data, error } = await (supabase.from("editorial_calendar_posts") as any)
        .insert({
          store_id: ctx.storeId,
          title: args.title,
          content: args.content,
          type: args.type,
          channels: args.channels,
          editorial_stage: "in_production",
          status: "draft",
          scheduled_for: scheduledIso,
        })
        .select("id, title, editorial_stage, status, scheduled_for")
        .single();
      if (error) throw new Error(`Falha ao criar rascunho editorial: ${error.message}`);
      return { created: true, post: data };
    },
  },

  forms_list_forms: {
    name: "forms_list_forms",
    module: "forms",
    description: "Lista formulários de captação (Waesy Forms v2) configurados na loja.",
    tier: "store_staff",
    requiredScope: "forms:read",
    idempotent: true,
    rateLimitBucket: "forms_read",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: { storeId: { type: "string" }, limit: { type: "number", default: 30 } },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const supabase = getServerClient();
      const { data } = await (supabase.from("lead_forms") as any)
        .select("id, title, slug, is_active, created_at, updated_at")
        .eq("store_id", ctx.storeId)
        .order("updated_at", { ascending: false })
        .limit(args.limit);
      return { storeId: ctx.storeId, forms: data || [] };
    },
  },

  forms_list_submissions: {
    name: "forms_list_submissions",
    module: "forms",
    description: "Lista submissões recentes de leads recebidas nos formulários da loja.",
    tier: "store_staff",
    requiredScope: "forms:read",
    idempotent: true,
    rateLimitBucket: "forms_read",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      formId: z.string().uuid().optional(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string" },
        formId: { type: "string" },
        limit: { type: "number", default: 30 },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const supabase = getServerClient();
      let q = (supabase.from("lead_form_submissions") as any)
        .select("id, form_id, crm_status, utm_source, created_at")
        .eq("store_id", ctx.storeId)
        .order("created_at", { ascending: false })
        .limit(args.limit);
      if (args.formId) q = q.eq("form_id", args.formId);
      const { data } = await q;
      return { storeId: ctx.storeId, submissions: data || [] };
    },
  },

  sponsors_list_campaigns: {
    name: "sponsors_list_campaigns",
    module: "sponsors",
    description: "Lista patrocinadores, cotas e campanhas ativas do Superpainel de Patrocinadores da loja.",
    tier: "store_staff",
    requiredScope: "sponsors:read",
    idempotent: true,
    rateLimitBucket: "sponsors_read",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: { storeId: { type: "string" }, limit: { type: "number", default: 30 } },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const supabase = getServerClient();
      const { data } = await (supabase.from("sponsors") as any)
        .select("id, name, active, tier, created_at")
        .eq("store_id", ctx.storeId)
        .order("created_at", { ascending: false })
        .limit(args.limit);
      return { storeId: ctx.storeId, sponsors: data || [] };
    },
  },

  affiliates_list_overview: {
    name: "affiliates_list_overview",
    module: "affiliates",
    description: "Lista afiliados vinculados à loja e resumo de comissões no ledger.",
    tier: "store_staff",
    requiredScope: "affiliates:read",
    idempotent: true,
    rateLimitBucket: "affiliates_read",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: { storeId: { type: "string" }, limit: { type: "number", default: 30 } },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const supabase = getServerClient();
      const { data } = await (supabase.from("affiliate_commission_ledger") as any)
        .select("id, affiliate_user_id, order_id, total_commission_cents, affiliate_share_cents, status, created_at")
        .eq("store_id", ctx.storeId)
        .order("created_at", { ascending: false })
        .limit(args.limit);
      return { storeId: ctx.storeId, commissions: data || [] };
    },
  },

  tasks_list_workspace_cards: {
    name: "tasks_list_workspace_cards",
    module: "tasks",
    description: "Lista tarefas e super cards do Kanban/Projetos da loja filtráveis por status.",
    tier: "store_staff",
    requiredScope: "tasks:read",
    idempotent: true,
    rateLimitBucket: "tasks_read",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      status: z.string().max(40).optional(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string" },
        status: { type: "string" },
        limit: { type: "number", default: 30 },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const supabase = getServerClient();
      let q = (supabase.from("workspace_tasks") as any)
        .select("id, title, status, priority, due_date, project_id, created_at")
        .eq("store_id", ctx.storeId)
        .order("created_at", { ascending: false })
        .limit(args.limit);
      if (args.status) q = q.eq("status", args.status);
      const { data } = await q;
      return { storeId: ctx.storeId, tasks: data || [] };
    },
  },

  tasks_create_workspace_card: {
    name: "tasks_create_workspace_card",
    module: "tasks",
    description: "Cria uma nova tarefa no quadro Kanban da loja.",
    tier: "store_staff",
    requiredScope: "tasks:write",
    idempotent: false,
    rateLimitBucket: "tasks_write",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      title: z.string().trim().min(2).max(160),
      description: z.string().trim().max(2000).optional(),
      priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
      dueDate: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string" },
        title: { type: "string" },
        description: { type: "string" },
        priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
        dueDate: { type: "string" },
      },
      required: ["storeId", "title"],
    },
    handler: async (ctx, args) => {
      const supabase = getServerClient();
      const { data, error } = await (supabase.from("workspace_tasks") as any)
        .insert({
          store_id: ctx.storeId,
          title: args.title,
          description: args.description || null,
          priority: args.priority,
          status: "todo",
          due_date: args.dueDate || null,
        })
        .select("id, title, status, priority, due_date")
        .single();
      if (error) throw new Error(`Falha ao criar tarefa: ${error.message}`);
      return { created: true, task: data };
    },
  },

  branded_app_get_status: {
    name: "branded_app_get_status",
    module: "builder",
    description: "Inspeciona status de publicação, domínio e seções ativas do App Oficial da loja.",
    tier: "store_staff",
    requiredScope: "builder:read",
    idempotent: true,
    rateLimitBucket: "builder_read",
    inputZodSchema: z.object({ storeId: z.string().uuid() }),
    inputSchema: { type: "object", properties: { storeId: { type: "string" } }, required: ["storeId"] },
    handler: async (ctx) => {
      const supabase = getServerClient();
      const [storeRes, pwaRes] = await Promise.all([
        supabase
          .from("stores")
          .select("id, name, slug, custom_domain, updated_at")
          .eq("id", ctx.storeId)
          .maybeSingle(),
        (supabase.from("store_pwa_configs") as any)
          .select("id, settings, updated_at")
          .eq("store_id", ctx.storeId)
          .maybeSingle(),
      ]);
      return { storeId: ctx.storeId, store: storeRes.data || null, pwaConfig: pwaRes.data || null };
    },
  },
};
