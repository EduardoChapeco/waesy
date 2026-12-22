/**
 * entity-form-bindings.functions.ts — BFF Server Functions para Vínculos Polimórficos de Formulários
 *
 * Liga `lead_forms` reais a `products`, `booking_services`, `tourism_experiences`,
 * `events`, `classifieds` e `cms_collection_items` com Zero-Trust Multi-Tenant,
 * validação Zod e gate autoritativo server-side (`evaluateEntityFormGate`).
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";
import {
  EntityFormBindingSchema,
  evaluateEntityFormGate,
} from "@/features/branded-app/model/entity-form-binding.schema";
import {
  EntityKindForAppSchema,
  FormPlacementForAppSchema,
  type EntityKindForApp,
} from "@/features/branded-app/model/app-data-bindings.schema";
import type { LeadFormDTO, LeadFormFieldDTO } from "./lead-forms.functions";

const STAFF_ROLES = ["owner", "admin", "manager", "seller", "support"];

export interface EntityFormBindingDTO {
  id: string;
  store_id: string;
  entity_kind: EntityKindForApp;
  entity_id: string;
  entity_title?: string | null;
  form_id: string;
  form_title?: string | null;
  form_slug?: string | null;
  placement: z.infer<typeof FormPlacementForAppSchema>;
  button_label: string | null;
  is_required_before_action: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface PublicEntityFormBindingDTO extends EntityFormBindingDTO {
  form: LeadFormDTO;
  fields: LeadFormFieldDTO[];
}

export interface BindableEntityOptionDTO {
  id: string;
  title: string;
  entity_kind: EntityKindForApp;
  subtitle?: string | null;
}

async function resolveEntityTitleMap(
  db: ReturnType<typeof getServerClient>,
  storeId: string,
  rows: Array<{ entity_kind: string; entity_id: string }>,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const byKind = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!r.entity_kind || !r.entity_id) continue;
    const set = byKind.get(r.entity_kind) || new Set<string>();
    set.add(r.entity_id);
    byKind.set(r.entity_kind, set);
  }

  const tableByKind: Record<string, { table: string; titleCol: string }> = {
    product: { table: "products", titleCol: "title" },
    booking_service: { table: "booking_services", titleCol: "title" },
    tourism_experience: { table: "tourism_experiences", titleCol: "title" },
    event: { table: "events", titleCol: "title" },
    classified: { table: "classifieds", titleCol: "title" },
    cms_item: { table: "cms_collection_items", titleCol: "title" },
  };

  await Promise.all(
    Array.from(byKind.entries()).map(async ([kind, idSet]) => {
      const spec = tableByKind[kind];
      if (!spec || idSet.size === 0) return;
      const { data } = await db
        .from(spec.table)
        .select(`id, ${spec.titleCol}`)
        .eq("store_id", storeId)
        .in("id", Array.from(idSet));
      for (const item of data || []) {
        map.set(`${kind}:${(item as any).id}`, String((item as any)[spec.titleCol] || "Item"));
      }
    }),
  );

  return map;
}

export const listStoreEntityFormBindingsFn = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }): Promise<EntityFormBindingDTO[]> => {
    const identity = await getServerIdentity();
    const storeId = data?.storeId || identity.store_id;
    if (!storeId) return [];
    assertStoreAccess(identity, STAFF_ROLES, storeId);

    const db = getServerClient();
    const { data: rows, error } = await db
      .from("entity_form_bindings")
      .select("*, lead_forms(id, title, slug)")
      .eq("store_id", storeId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });

    if (error || !rows) return [];

    const titleMap = await resolveEntityTitleMap(db, storeId, rows as any[]);
    return rows.map((row: any) => ({
      id: row.id,
      store_id: row.store_id,
      entity_kind: row.entity_kind,
      entity_id: row.entity_id,
      entity_title: titleMap.get(`${row.entity_kind}:${row.entity_id}`) || null,
      form_id: row.form_id,
      form_title: row.lead_forms?.title || null,
      form_slug: row.lead_forms?.slug || null,
      placement: row.placement,
      button_label: row.button_label || null,
      is_required_before_action: Boolean(row.is_required_before_action),
      is_active: row.is_active !== false,
      sort_order: Number(row.sort_order || 0),
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  });

export const listBindableStoreEntitiesFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      entityKind: EntityKindForAppSchema,
    }),
  )
  .handler(async ({ data }): Promise<BindableEntityOptionDTO[]> => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) return [];
    assertStoreAccess(identity, STAFF_ROLES, storeId);

    const db = getServerClient();
    const kind = data.entityKind;

    if (kind === "product") {
      const { data: rows } = await db
        .from("products")
        .select("id, title, slug")
        .eq("store_id", storeId)
        .order("created_at", { ascending: false })
        .limit(80);
      return (rows || []).map((r: any) => ({
        id: r.id,
        title: r.title,
        entity_kind: kind,
        subtitle: r.slug ? `/${r.slug}` : null,
      }));
    }
    if (kind === "booking_service") {
      const { data: rows } = await db
        .from("booking_services")
        .select("id, title, category")
        .eq("store_id", storeId)
        .order("title", { ascending: true })
        .limit(80);
      return (rows || []).map((r: any) => ({
        id: r.id,
        title: r.title,
        entity_kind: kind,
        subtitle: r.category || null,
      }));
    }
    if (kind === "tourism_experience") {
      const { data: rows } = await db
        .from("tourism_experiences")
        .select("id, title, destination")
        .eq("store_id", storeId)
        .order("created_at", { ascending: false })
        .limit(80);
      return (rows || []).map((r: any) => ({
        id: r.id,
        title: r.title,
        entity_kind: kind,
        subtitle: r.destination || null,
      }));
    }
    if (kind === "event") {
      const { data: rows } = await db
        .from("events")
        .select("id, title, location")
        .eq("store_id", storeId)
        .is("deleted_at", null)
        .order("event_date", { ascending: false })
        .limit(80);
      return (rows || []).map((r: any) => ({
        id: r.id,
        title: r.title,
        entity_kind: kind,
        subtitle: r.location || null,
      }));
    }
    if (kind === "classified") {
      const { data: rows } = await db
        .from("classifieds")
        .select("id, title, category")
        .eq("store_id", storeId)
        .order("created_at", { ascending: false })
        .limit(80);
      return (rows || []).map((r: any) => ({
        id: r.id,
        title: r.title,
        entity_kind: kind,
        subtitle: r.category || null,
      }));
    }
    const { data: rows } = await db
      .from("cms_collection_items")
      .select("id, title, slug")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(80);
    return (rows || []).map((r: any) => ({
      id: r.id,
      title: r.title,
      entity_kind: "cms_item",
      subtitle: r.slug || null,
    }));
  });

const UpsertEntityFormBindingInputSchema = z.object({
  id: z.string().uuid().optional(),
  storeId: z.string().uuid().optional(),
  entity_kind: EntityKindForAppSchema,
  entity_id: z.string().uuid(),
  form_id: z.string().uuid(),
  placement: FormPlacementForAppSchema,
  button_label: z.string().trim().max(48).nullable().optional(),
  is_required_before_action: z.boolean().default(false),
  is_active: z.boolean().default(true),
  sort_order: z.number().int().min(0).max(100).default(0),
});

export const upsertEntityFormBindingFn = createServerFn({ method: "POST" })
  .validator(UpsertEntityFormBindingInputSchema)
  .handler(async ({ data }): Promise<EntityFormBindingDTO> => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) throw new Error("Loja ativa não identificada.");
    assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);

    const parsed = EntityFormBindingSchema.parse({
      id: data.id,
      store_id: storeId,
      entity_kind: data.entity_kind,
      entity_id: data.entity_id,
      form_id: data.form_id,
      placement: data.placement,
      button_label: data.button_label || null,
      is_required_before_action: data.is_required_before_action,
      is_active: data.is_active,
      sort_order: data.sort_order,
    });

    const db = getServerClient();
    const payload = {
      store_id: storeId,
      entity_kind: parsed.entity_kind,
      entity_id: parsed.entity_id,
      form_id: parsed.form_id,
      placement: parsed.placement,
      button_label: parsed.button_label || null,
      is_required_before_action: parsed.is_required_before_action,
      is_active: parsed.is_active,
      sort_order: parsed.sort_order,
      updated_at: new Date().toISOString(),
    };

    const res = parsed.id
      ? await db
          .from("entity_form_bindings")
          .update(payload)
          .eq("id", parsed.id)
          .eq("store_id", storeId)
          .select("*, lead_forms(id, title, slug)")
          .single()
      : await db
          .from("entity_form_bindings")
          .upsert(payload, {
            onConflict: "store_id,entity_kind,entity_id,form_id,placement",
          })
          .select("*, lead_forms(id, title, slug)")
          .single();

    if (res.error || !res.data) {
      throw new Error(res.error?.message || "Falha ao salvar vínculo do formulário.");
    }

    const row: any = res.data;
    return {
      id: row.id,
      store_id: row.store_id,
      entity_kind: row.entity_kind,
      entity_id: row.entity_id,
      form_id: row.form_id,
      form_title: row.lead_forms?.title || null,
      form_slug: row.lead_forms?.slug || null,
      placement: row.placement,
      button_label: row.button_label || null,
      is_required_before_action: Boolean(row.is_required_before_action),
      is_active: row.is_active !== false,
      sort_order: Number(row.sort_order || 0),
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  });

export const deleteEntityFormBindingFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
      storeId: z.string().uuid().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) throw new Error("Loja ativa não identificada.");
    assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);

    const db = getServerClient();
    const { error } = await db
      .from("entity_form_bindings")
      .delete()
      .eq("id", data.id)
      .eq("store_id", storeId);

    if (error) throw new Error(error.message || "Falha ao remover vínculo.");
    return { success: true, id: data.id };
  });

async function isEntityPubliclyVisible(
  db: ReturnType<typeof getServerClient>,
  entityKind: z.infer<typeof EntityKindForAppSchema>,
  entityId: string,
  storeId?: string,
): Promise<boolean> {
  const specs: Record<
    z.infer<typeof EntityKindForAppSchema>,
    { table: string; statuses: string[] }
  > = {
    product: { table: "products", statuses: ["published", "active"] },
    booking_service: { table: "booking_services", statuses: ["active", "published"] },
    tourism_experience: { table: "tourism_experiences", statuses: ["active", "published"] },
    event: { table: "events", statuses: ["published", "active"] },
    classified: { table: "classifieds", statuses: ["active", "published"] },
    cms_item: { table: "cms_collection_items", statuses: ["published"] },
  };
  const spec = specs[entityKind];
  if (!spec) return false;

  let q = db
    .from(spec.table)
    .select("id")
    .eq("id", entityId)
    .in("status", spec.statuses);
  if (storeId) {
    q = q.eq("store_id", storeId);
  }
  const { data: row, error } = await q.maybeSingle();
  return !error && Boolean(row?.id);
}

export const getPublicEntityFormBindingsFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      entityKind: EntityKindForAppSchema,
      entityId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }): Promise<PublicEntityFormBindingDTO[]> => {
    const db = getServerClient();

    // Anti-enumeração: só expõe vínculos de entidades efetivamente publicadas/ativas
    const isPublished = await isEntityPubliclyVisible(db, data.entityKind, data.entityId, data.storeId);
    if (!isPublished) {
      return [];
    }

    let q = db
      .from("entity_form_bindings")
      .select(
        `
        id,
        store_id,
        entity_kind,
        entity_id,
        form_id,
        placement,
        button_label,
        is_required_before_action,
        is_active,
        sort_order,
        created_at,
        updated_at,
        lead_forms!inner (
          id,
          store_id,
          title,
          slug,
          description,
          niche_id,
          theme_color,
          cover_image_url,
          background_image_url,
          headline,
          subheadline,
          submit_button_text,
          after_submit_action,
          whatsapp_target_phone,
          whatsapp_message_template,
          success_message,
          redirect_url,
          trigger_mode,
          quick_signup_enabled,
          status,
          views_count,
          submissions_count,
          created_at,
          updated_at,
          fields:lead_form_fields (*)
        )
      `,
      )
      .eq("entity_kind", data.entityKind)
      .eq("entity_id", data.entityId)
      .eq("is_active", true)
      .eq("lead_forms.status", "active")
      .order("sort_order", { ascending: true });

    if (data.storeId) {
      q = q.eq("store_id", data.storeId);
    }

    const { data: rows, error } = await q;
    if (error || !rows) return [];

    return rows.map((row: any) => {
      const form = row.lead_forms as LeadFormDTO;
      const fields = Array.isArray((form as any)?.fields)
        ? [...(form as any).fields].sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0))
        : [];
      return {
        id: row.id,
        store_id: row.store_id,
        entity_kind: row.entity_kind,
        entity_id: row.entity_id,
        form_id: row.form_id,
        form_title: form.title,
        form_slug: form.slug,
        placement: row.placement,
        button_label: row.button_label || null,
        is_required_before_action: Boolean(row.is_required_before_action),
        is_active: true,
        sort_order: Number(row.sort_order || 0),
        created_at: row.created_at,
        updated_at: row.updated_at,
        form: { ...form, fields },
        fields,
      };
    });
  });

export const verifyEntityFormGateServerFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      entityKind: EntityKindForAppSchema,
      entityId: z.string().uuid(),
      submissionIds: z.array(z.string().uuid()).max(20).default([]),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const { data: requiredRows, error } = await db
      .from("entity_form_bindings")
      .select("id, form_id")
      .eq("store_id", data.storeId)
      .eq("entity_kind", data.entityKind)
      .eq("entity_id", data.entityId)
      .eq("is_active", true)
      .eq("is_required_before_action", true);

    // Fail-closed: erro de consulta nunca libera gate obrigatório
    if (error) {
      throw new Error("Não foi possível verificar os formulários obrigatórios. Tente novamente.");
    }

    if (!requiredRows || requiredRows.length === 0) {
      return { allowed: true, missingBindingIds: [] as string[] };
    }

    const requiredBindingIds = requiredRows.map((r: any) => String(r.id));
    if (data.submissionIds.length === 0) {
      return evaluateEntityFormGate(requiredBindingIds, []);
    }

    const { data: validSubmissions, error: subErr } = await db
      .from("lead_form_submissions")
      .select("id, form_id, entity_form_binding_id, is_flagged_spam")
      .eq("store_id", data.storeId)
      .in("id", data.submissionIds);

    if (subErr) {
      throw new Error("Não foi possível validar as submissões do formulário obrigatório.");
    }

    const cleanSubs = (validSubmissions || []).filter((s: any) => s.is_flagged_spam !== true);
    const satisfiedBindingIds = requiredRows
      .filter((r: any) => {
        const bindingId = String(r.id);
        const formId = String(r.form_id);
        return cleanSubs.some(
          (s: any) =>
            (s.entity_form_binding_id && String(s.entity_form_binding_id) === bindingId) ||
            (!s.entity_form_binding_id && String(s.form_id) === formId),
        );
      })
      .map((r: any) => String(r.id));

    return evaluateEntityFormGate(requiredBindingIds, satisfiedBindingIds);
  });
