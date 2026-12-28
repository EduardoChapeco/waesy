/**
 * studio-template-dna.functions.ts — BFF for SimsCanvas 102+ Template DNA Engine.
 * Zero bloat in Cloudflare Worker bundle: templates live in Postgres and load on demand.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";

export const listStudioTemplateDnaFamilies = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        nicheTag: z.string().max(64).optional(),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const supabase = getServerClient();
    let query = supabase
      .from("studio_template_families")
      .select(
        "id, family_key, name, description, niche_tags, style_dna, fields_dictionary, visible_posts_count, sort_order",
      )
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (data?.nicheTag) {
      query = query.contains("niche_tags", [data.nicheTag]);
    }

    const { data: rows, error } = await query;
    if (error) {
      throw new Error(`Falha ao listar famílias Template DNA: ${error.message}`);
    }
    return rows ?? [];
  });

export const listStudioTemplateDnaVariants = createServerFn({ method: "GET" })
  .validator(
    z.object({
      familyId: z.string().uuid().optional(),
      aspectRatio: z
        .enum(["1:1", "4:5", "9:16", "16:9", "a4_portrait", "a4_landscape"])
        .optional(),
      tag: z.string().max(64).optional(),
      limit: z.number().int().min(1).max(200).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    const targetStoreId = identity.store_id;

    const supabase = getServerClient();
    let query = supabase
      .from("studio_template_variants")
      .select(
        "id, family_id, store_id, variant_key, name, primary_text_structure, aspect_ratio, tags, layers_json, default_copy_json, preview_url, is_public",
      )
      .eq("is_active", true)
      .limit(data.limit ?? 120);

    if (targetStoreId) {
      query = query.or(`is_public.eq.true,store_id.eq.${targetStoreId}`);
    } else {
      query = query.eq("is_public", true);
    }

    if (data.familyId) query = query.eq("family_id", data.familyId);
    if (data.aspectRatio) query = query.eq("aspect_ratio", data.aspectRatio);
    if (data.tag) query = query.contains("tags", [data.tag]);

    const { data: rows, error } = await query;
    if (error) {
      throw new Error(`Falha ao listar variantes Template DNA: ${error.message}`);
    }
    return rows ?? [];
  });

export const saveStoreCustomTemplateVariant = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      familyId: z.string().uuid(),
      variantKey: z.string().min(2).max(120),
      name: z.string().min(2).max(180),
      aspectRatio: z.enum(["1:1", "4:5", "9:16", "16:9", "a4_portrait", "a4_landscape"]),
      layersJson: z.array(z.record(z.unknown())).max(150),
      defaultCopyJson: z.record(z.unknown()).optional(),
      tags: z.array(z.string().max(40)).max(20).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para salvar template personalizado.");
    }

    const supabase = getServerClient();
    const { data: saved, error } = await supabase
      .from("studio_template_variants")
      .upsert(
        {
          family_id: data.familyId,
          store_id: targetStoreId,
          variant_key: `${targetStoreId.slice(0, 8)}_${data.variantKey.trim()}`,
          name: data.name.trim(),
          aspect_ratio: data.aspectRatio,
          layers_json: data.layersJson,
          default_copy_json: data.defaultCopyJson ?? {},
          tags: data.tags ?? [],
          is_public: false,
          is_active: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "family_id,variant_key" },
      )
      .select("*")
      .single();

    if (error) {
      throw new Error(`Falha ao salvar template personalizado: ${error.message}`);
    }
    return saved;
  });
