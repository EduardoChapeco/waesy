import { z } from "zod";
import type { PermissionAction, PermissionResource } from "./permission-registry";
import type { WorkspaceVfsFileEntry } from "@/types/chat";
import type { WorkspaceVfsMap } from "@/lib/ai/workspace-vfs";

export type McpToolAccessTier = "public" | "store_staff" | "admin_only";

export type McpModuleType =
  | "catalog"
  | "directory"
  | "logistics"
  | "orders"
  | "scheduling"
  | "tourism"
  | "proposals"
  | "contracts"
  | "financial"
  | "hr"
  | "marketing"
  | "fiscal"
  | "integrations"
  | "support"
  | "simulation"
  | "mining"
  | "governance"
  | "crm"
  | "workspace"
  | "vitality"
  | "attendance"
  | "tasks"
  | "email"
  | "corporate_email"
  | "builder"
  | "editorial_studio"
  | "forms"
  | "sponsors"
  | "affiliates";

export interface McpExecutionContext {
  supabase: any;
  storeId?: string;
  identity?: {
    id?: string | null;
    role?: string;
    store_id?: string | null;
    [key: string]: any;
  } | null;
  authToken?: string;
  signal?: AbortSignal;
  vfsFiles?: WorkspaceVfsMap;
  onVfsMutation?: (file: WorkspaceVfsFileEntry, originalContent: string) => Promise<void> | void;
}

export interface McpToolRegistryEntry<TInput = any, TOutput = any> {
  name: string;
  module: McpModuleType;
  description: string;
  tier: McpToolAccessTier;
  requiredScope: string;
  permission?: {
    action: PermissionAction;
    resource: PermissionResource;
  };
  idempotent: boolean;
  rateLimitBucket: string;
  inputZodSchema: z.ZodType<TInput>;
  inputSchema: Record<string, any>;
  outputSchema?: Record<string, any>;
  handler: (ctx: McpExecutionContext, args: TInput) => Promise<TOutput>;
}
