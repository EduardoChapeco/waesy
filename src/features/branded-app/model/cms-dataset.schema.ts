/**
 * cms-dataset.schema.ts — Contratos Zod para vincular cms_collections ao AppDocument v2 (Onda 2).
 * Zero dependências de React/DOM.
 * Projeção segura: apenas coleções públicas e itens publicados em janelas ativas no runtime público.
 */

import { z } from "zod";
import { FieldMappingEntrySchema } from "./app-data-bindings.schema";

export const CMS_FIELD_TYPE_LIST = [
  "text",
  "richtext",
  "number",
  "currency",
  "image",
  "url",
  "boolean",
  "select",
  "date",
] as const;
export type CmsFieldType = (typeof CMS_FIELD_TYPE_LIST)[number];

export const CMS_VIEW_MODE_LIST = [
  "cards_grid",
  "carousel",
  "list",
  "table",
  "calendar",
  "timeline",
  "kanban",
] as const;
export type CmsViewMode = (typeof CMS_VIEW_MODE_LIST)[number];

export const CmsFilterOperatorSchema = z.enum(["eq", "neq", "in", "gte", "lte"]);

export const CmsFilterConditionSchema = z.object({
  fieldKey: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_]+$/, "Chave de campo inválida."),
  operator: CmsFilterOperatorSchema,
  value: z.union([z.string().max(200), z.number(), z.boolean(), z.array(z.string().max(120)).max(20)]),
});

export const CmsDatasetRefSchema = z.object({
  dataset: z.literal("cmsCollections"),
  collectionId: z.string().uuid("collectionId deve ser UUID válido."),
  viewMode: z.enum(CMS_VIEW_MODE_LIST).default("cards_grid"),
  fieldMappings: z.array(FieldMappingEntrySchema).max(16).default([]),
  filters: z.array(CmsFilterConditionSchema).max(8).default([]),
  orderBy: z.enum(["sort_order", "created_at_desc", "created_at_asc", "title_asc"]).default("sort_order"),
  limit: z.number().int().min(1).max(100).default(20),
  cursor: z.string().max(200).nullable().optional(),
  cityFilter: z.string().max(80).nullable().optional(),
  allowPublicReadOnlyKanban: z.boolean().default(true),
});
export type CmsDatasetRef = z.infer<typeof CmsDatasetRefSchema>;

export const CmsCollectionFieldSchemaDTO = z.object({
  id: z.string().uuid(),
  key: z.string(),
  label: z.string(),
  field_type: z.enum(CMS_FIELD_TYPE_LIST),
  is_required: z.boolean(),
  is_primary: z.boolean(),
  options: z.array(z.unknown()).default([]),
  sort_order: z.number().int(),
});

export const CmsCollectionSummaryDTO = z.object({
  id: z.string().uuid(),
  store_id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  icon: z.string(),
  is_public: z.boolean(),
});

export const CmsCollectionItemDTO = z.object({
  id: z.string().uuid(),
  collection_id: z.string().uuid(),
  slug: z.string().nullable(),
  title: z.string(),
  data: z.record(z.unknown()),
  status: z.enum(["draft", "published", "archived"]),
  city_filter: z.string().nullable(),
  starts_at: z.string().nullable(),
  ends_at: z.string().nullable(),
  sort_order: z.number().int(),
});

export type CmsCollectionItem = z.infer<typeof CmsCollectionItemDTO>;

/**
 * Filtra itens no runtime público garantindo visibilidade segura:
 * apenas status === "published" e janela [starts_at, ends_at] ativa.
 */
export function filterPublicCmsItems(
  items: CmsCollectionItem[],
  nowMs: number = Date.now(),
  cityFilter?: string | null,
): CmsCollectionItem[] {
  const normalizedCity = cityFilter?.trim().toLowerCase() || null;
  return items.filter((item) => {
    if (item.status !== "published") return false;
    if (item.starts_at && Date.parse(item.starts_at) > nowMs) return false;
    if (item.ends_at && Date.parse(item.ends_at) < nowMs) return false;
    if (normalizedCity && item.city_filter) {
      if (item.city_filter.trim().toLowerCase() !== normalizedCity) return false;
    }
    return true;
  });
}

/**
 * Diagnostica bindings que apontam para campos removidos da coleção
 * sem destruir o documento salvo.
 */
export function validateCmsFieldMappings(
  mappings: z.infer<typeof FieldMappingEntrySchema>[],
  availableFieldKeys: string[],
): { valid: boolean; missingKeys: string[] } {
  const allowed = new Set([...availableFieldKeys, "id", "title", "slug", "status", "created_at"]);
  const missingKeys = mappings
    .map((m) => m.fieldKey)
    .filter((k) => !allowed.has(k));
  return {
    valid: missingKeys.length === 0,
    missingKeys: [...new Set(missingKeys)],
  };
}
