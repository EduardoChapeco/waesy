/**
 * schemas.ts — Contratos Zod e tipos canônicos do Waesy Forms 2.0
 * Retrocompatível com lead_forms, lead_form_fields e lead_form_submissions.
 */

import { z } from "zod";

export const DisplayModeSchema = z.enum(["single_page", "step_wizard", "conversational"]);
export type DisplayMode = z.infer<typeof DisplayModeSchema>;

export const SubmissionIntentModeSchema = z.enum(["more_volume", "higher_intent"]);
export type SubmissionIntentMode = z.infer<typeof SubmissionIntentModeSchema>;

export const VisibilityOperatorSchema = z.enum([
  "eq",
  "neq",
  "contains",
  "not_contains",
  "gt",
  "lt",
  "is_empty",
  "not_empty",
]);
export type VisibilityOperator = z.infer<typeof VisibilityOperatorSchema>;

export const VisibilityRuleSchema = z.object({
  field_key: z.string().min(1),
  operator: VisibilityOperatorSchema,
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional(),
});
export type VisibilityRule = z.infer<typeof VisibilityRuleSchema>;

export const FormSectionConfigSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  media_url: z.string().optional().nullable(),
  media_type: z.enum(["image", "video"]).optional().nullable(),
  step_index: z.number().int().min(1).default(1),
  cta_label: z.string().optional().nullable(),
  visibility_rules: z.array(VisibilityRuleSchema).default([]),
});
export type FormSectionConfig = z.infer<typeof FormSectionConfigSchema>;

export const RoutingConfigSchema = z.object({
  crm_enabled: z.boolean().default(true),
  crm_stage_id: z.string().optional().nullable(),
  crm_tags: z.array(z.string()).default([]),
  task_inbox_enabled: z.boolean().default(false),
  task_column_id: z.string().optional().nullable(),
  task_priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  onboarding_enabled: z.boolean().default(false),
  onboarding_flow_key: z.string().optional().nullable(),
  response_list_name: z.string().optional().nullable(),
  webhook_url: z.string().optional().nullable(),
});
export type RoutingConfig = z.infer<typeof RoutingConfigSchema>;

export const ConsentConfigSchema = z.object({
  enabled: z.boolean().default(false),
  text: z.string().default("Autorizo o uso dos meus dados para retorno comercial conforme a LGPD."),
  privacy_url: z.string().optional().nullable(),
  version: z.string().default("v1"),
  required: z.boolean().default(true),
});
export type ConsentConfig = z.infer<typeof ConsentConfigSchema>;

export const MetaSyncConfigSchema = z.object({
  meta_form_id: z.string().optional().nullable(),
  capi_event_name: z
    .enum(["Lead", "CompleteRegistration", "Schedule", "SubmitApplication"])
    .default("Lead"),
  auto_tag: z.string().optional().nullable(),
  prefill_enabled: z.boolean().default(true),
});
export type MetaSyncConfig = z.infer<typeof MetaSyncConfigSchema>;

export const CompoundConfigSchema = z.object({
  max_files: z.number().int().min(1).max(10).optional(),
  accepted_media: z.array(z.enum(["image", "video", "pdf"])).optional(),
  rating_max: z.number().int().min(3).max(10).optional(),
  subfields: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        type: z.enum(["text", "number", "date", "phone", "email"]).default("text"),
      }),
    )
    .optional(),
});
export type CompoundConfig = z.infer<typeof CompoundConfigSchema>;

export const DEFAULT_ROUTING_CONFIG: RoutingConfig = {
  crm_enabled: true,
  crm_stage_id: null,
  crm_tags: [],
  task_inbox_enabled: false,
  task_column_id: "todo",
  task_priority: "medium",
  onboarding_enabled: false,
  onboarding_flow_key: null,
  response_list_name: null,
  webhook_url: null,
};

export const DEFAULT_CONSENT_CONFIG: ConsentConfig = {
  enabled: false,
  text: "Autorizo o uso dos meus dados para retorno comercial conforme a LGPD.",
  privacy_url: null,
  version: "v1",
  required: true,
};

export const DEFAULT_META_SYNC_CONFIG: MetaSyncConfig = {
  meta_form_id: null,
  capi_event_name: "Lead",
  auto_tag: null,
  prefill_enabled: true,
};
