/**
 * app-data-bindings.schema.ts — Contratos Zod puros para nós composicionais (Onda 1).
 * Zero dependências de React, DOM ou Editor.
 * Nenhuma prop aceita JSX, HTML arbitrário ou SQL livre.
 */

import { z } from "zod";

export const EntityKindForAppSchema = z.enum([
  "product",
  "booking_service",
  "tourism_experience",
  "event",
  "classified",
  "cms_item",
]);
export type EntityKindForApp = z.infer<typeof EntityKindForAppSchema>;

export const FormPlacementForAppSchema = z.enum([
  "inline",
  "drawer",
  "sticky_cta",
  "post_checkout",
  "scroll_trigger",
  "exit_intent",
]);
export type FormPlacementForApp = z.infer<typeof FormPlacementForAppSchema>;

export const FieldMappingEntrySchema = z.object({
  slot: z.enum([
    "title",
    "subtitle",
    "description",
    "media",
    "price",
    "badge",
    "date",
    "category",
    "status",
    "location",
    "ctaLabel",
  ]),
  fieldKey: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9_.-]+$/, "Chave de campo inválida."),
});
export type FieldMappingEntry = z.infer<typeof FieldMappingEntrySchema>;

export const RepeaterNodePropsSchema = z.object({
  datasetRef: z.string().trim().min(1).max(80),
  sourceId: z.string().max(120).nullable().optional(),
  layout: z.enum(["grid", "list", "carousel", "bento"]).default("grid"),
  columnsMobile: z.number().int().min(1).max(4).default(2),
  columnsDesktop: z.number().int().min(1).max(6).default(4),
  limit: z.number().int().min(1).max(60).default(12),
  fieldMappings: z.array(FieldMappingEntrySchema).max(16).default([]),
  emptyLabel: z.string().max(120).default("Nenhum item disponível."),
  stableKeyField: z.string().max(60).default("id"),
});
export type RepeaterNodeProps = z.infer<typeof RepeaterNodePropsSchema>;

export const TabPanelDefinitionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(48),
  iconName: z.string().max(48).optional(),
  childNodeIds: z.array(z.string().min(1).max(100)).max(40).default([]),
});

export const TabsNodePropsSchema = z.object({
  style: z.enum(["underline", "pills", "segmented"]).default("underline"),
  initialTabId: z.string().max(64).optional(),
  tabs: z.array(TabPanelDefinitionSchema).min(1).max(12),
});
export type TabsNodeProps = z.infer<typeof TabsNodePropsSchema>;

export const AccordionItemDefinitionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(140),
  body: z.string().max(2000).default(""),
  childNodeIds: z.array(z.string().min(1).max(100)).max(20).default([]),
});

export const AccordionNodePropsSchema = z.object({
  allowMultiple: z.boolean().default(false),
  defaultOpenIds: z.array(z.string().max(64)).max(12).default([]),
  variant: z.enum(["accordion", "list", "numbered"]).default("accordion"),
  items: z.array(AccordionItemDefinitionSchema).min(1).max(30),
});
export type AccordionNodeProps = z.infer<typeof AccordionNodePropsSchema>;

export const MapSplitNodePropsSchema = z.object({
  datasetRef: z.string().trim().min(1).max(80),
  sourceId: z.string().max(120).nullable().optional(),
  defaultView: z.enum(["split", "map", "list"]).default("split"),
  showPricePins: z.boolean().default(true),
  allowListFallback: z.boolean().default(true),
  routeLabel: z.string().max(48).default("Como chegar"),
});
export type MapSplitNodeProps = z.infer<typeof MapSplitNodePropsSchema>;

export const KpiCardNodePropsSchema = z.object({
  metricKey: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9_.-]+$/, "Chave de métrica inválida."),
  label: z.string().trim().min(1).max(80),
  unit: z.enum(["currency", "number", "percent", "duration"]).default("number"),
  period: z.enum(["today", "7d", "30d", "month", "all"]).default("month"),
  privacySensitive: z.boolean().default(false),
  tone: z.enum(["neutral", "primary", "dark", "success"]).default("neutral"),
});
export type KpiCardNodeProps = z.infer<typeof KpiCardNodePropsSchema>;

export const CouponBoxNodePropsSchema = z.object({
  couponId: z.string().max(120).nullable().optional(),
  title: z.string().max(80).default("Cupom"),
  copyButtonLabel: z.string().max(40).default("Copiar código"),
  hideWhenExpired: z.boolean().default(true),
});
export type CouponBoxNodeProps = z.infer<typeof CouponBoxNodePropsSchema>;

export const TimelineNodePropsSchema = z.object({
  datasetRef: z.string().trim().min(1).max(80),
  sourceId: z.string().max(120).nullable().optional(),
  orientation: z.enum(["vertical", "horizontal"]).default("vertical"),
  dateField: z.string().max(60).default("date"),
  titleField: z.string().max(60).default("title"),
  subtitleField: z.string().max(60).optional(),
  limit: z.number().int().min(1).max(50).default(20),
});
export type TimelineNodeProps = z.infer<typeof TimelineNodePropsSchema>;

export const FormEmbedNodePropsSchema = z.object({
  bindingId: z.string().max(120).nullable().optional(),
  formId: z.string().max(120).nullable().optional(),
  placement: FormPlacementForAppSchema.default("inline"),
  submitLabel: z.string().max(48).optional(),
  isRequiredBeforeAction: z.boolean().default(false),
});
export type FormEmbedNodeProps = z.infer<typeof FormEmbedNodePropsSchema>;

export const CalendarPickerNodePropsSchema = z.object({
  sourceRef: z.string().trim().min(1).max(80),
  sourceId: z.string().max(120).nullable().optional(),
  viewMode: z.enum(["monthly", "weekly", "list"]).default("monthly"),
  weekStartsOn: z.enum(["sunday", "monday"]).default("monday"),
  timezone: z.string().max(64).default("America/Sao_Paulo"),
  showCapacity: z.boolean().default(true),
});
export type CalendarPickerNodeProps = z.infer<typeof CalendarPickerNodePropsSchema>;
