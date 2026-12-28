#!/usr/bin/env node
/**
 * Idempotent SHA-256 Seed Script for SimsCanvas Template DNA Pack (102 templates / 15 families).
 * Source: C:\Users\aline\Documents\Codex\2026-05-04\ewu-criei-um-projeto-no-google\templates\
 *
 * Usage:
 *   node scripts/seed-simscanvas-dna-to-supabase.mjs --dry-run
 *   node scripts/seed-simscanvas-dna-to-supabase.mjs --write
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const DEFAULT_PACK_PATH =
  "C:/Users/aline/Documents/Codex/2026-05-04/ewu-criei-um-projeto-no-google/templates/simscanvas-template-dna-pack.json";

const args = new Set(process.argv.slice(2));
const shouldWrite = args.has("--write");
const packPath = process.env.SIMSCANVAS_PACK_PATH || DEFAULT_PACK_PATH;

if (!existsSync(packPath)) {
  console.error(`[seed-simscanvas-dna] Arquivo não encontrado: ${packPath}`);
  process.exit(1);
}

const rawJson = readFileSync(packPath, "utf8");
const packHash = createHash("sha256").update(rawJson).digest("hex");
const pack = JSON.parse(rawJson);
const families = Array.isArray(pack.template_families) ? pack.template_families : [];

/** Generates a clean default 0-100% normalized layer blueprint for inventory variants without explicit layers. */
function buildDefaultLayersForFamily(family, variant) {
  if (Array.isArray(variant.layers) && variant.layers.length > 0) {
    return variant.layers;
  }
  const fields = Array.isArray(family.fields_dictionary) ? family.fields_dictionary : [];
  const hasImage = fields.some((f) => f.includes("image") || f.includes("photo"));
  const layers = [
    { id: "bg", type: "shape", x: 0, y: 0, w: 100, h: 100, zIndex: 0, tone: "surface" },
  ];
  if (hasImage) {
    layers.push({
      id: "hero_media",
      type: "image",
      fieldKey: fields.find((f) => f.includes("image") || f.includes("photo")) || "background_image",
      x: 0,
      y: 0,
      w: 100,
      h: 62,
      zIndex: 1,
      objectFit: "cover",
      focalX: 50,
      focalY: 50,
      zoom: 1,
    });
  }
  layers.push(
    {
      id: "badge",
      type: "badge",
      fieldKey: "category",
      x: 6,
      y: 6,
      w: 38,
      h: 8,
      zIndex: 3,
      text: variant.tags?.[0]?.toUpperCase() || "DESTAQUE",
      tone: "primary",
      sizeToken: "xs",
      weight: "semibold",
      align: "center",
      maskShape: "pill",
    },
    {
      id: "headline",
      type: "text",
      fieldKey: "headline",
      x: 6,
      y: hasImage ? 66 : 24,
      w: 88,
      h: 18,
      zIndex: 4,
      text: variant.primary_text_structure || variant.name,
      tone: "foreground",
      sizeToken: "xl",
      weight: "bold",
      align: "left",
    },
    {
      id: "cta",
      type: "cta",
      fieldKey: "cta",
      x: 6,
      y: 86,
      w: 44,
      h: 9,
      zIndex: 5,
      text: "Saiba mais",
      tone: "primary",
      sizeToken: "xs",
      weight: "semibold",
      align: "center",
      maskShape: "rounded",
    },
  );
  return layers;
}

const totalVariants = families.reduce(
  (sum, fam) => sum + (Array.isArray(fam.variants) ? fam.variants.length : 0),
  0,
);

console.log(
  JSON.stringify(
    {
      mode: shouldWrite ? "write" : "dry-run",
      packPath,
      packHash: packHash.slice(0, 16),
      familiesCount: families.length,
      totalVariants,
    },
    null,
    2,
  ),
);

if (!shouldWrite) {
  console.log("[seed-simscanvas-dna] Dry-run concluído. Use --write com SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY para gravar.");
  process.exit(0);
}

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  console.error("[seed-simscanvas-dna] Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey);

for (let i = 0; i < families.length; i++) {
  const fam = families[i];
  const nicheTags = Array.from(
    new Set((fam.variants || []).flatMap((v) => v.tags || []).slice(0, 16)),
  );
  const { data: savedFam, error: famErr } = await supabase
    .from("studio_template_families")
    .upsert(
      {
        family_key: fam.family_id,
        name: fam.family_id.replace(/^F\d+_/, "").replace(/_/g, " "),
        description: fam.description || null,
        niche_tags: nicheTags,
        style_dna: fam.style_dna || {},
        fields_dictionary: fam.fields_dictionary || [],
        visible_posts_count: fam.visible_posts_count || (fam.variants?.length ?? 0),
        source_pack_hash: packHash,
        is_active: true,
        sort_order: (i + 1) * 10,
      },
      { onConflict: "family_key" },
    )
    .select("id")
    .single();

  if (famErr) {
    console.error(`[seed-simscanvas-dna] Erro na família ${fam.family_id}:`, famErr.message);
    process.exit(1);
  }

  for (const variant of fam.variants || []) {
    const layers = buildDefaultLayersForFamily(fam, variant);
    const vHash = createHash("sha256")
      .update(JSON.stringify({ variant, layers }))
      .digest("hex");

    const { error: varErr } = await supabase.from("studio_template_variants").upsert(
      {
        family_id: savedFam.id,
        store_id: null,
        variant_key: variant.variant_id,
        name: variant.name,
        primary_text_structure: variant.primary_text_structure || null,
        aspect_ratio: "1:1",
        tags: variant.tags || [],
        layers_json: layers,
        default_copy_json: {
          headline: variant.primary_text_structure || variant.name,
          category: variant.tags?.[0]?.toUpperCase() || "DESTAQUE",
          cta: "Saiba mais",
        },
        content_hash: vHash,
        is_public: true,
        is_active: true,
      },
      { onConflict: "family_id,variant_key" },
    );

    if (varErr) {
      console.error(`[seed-simscanvas-dna] Erro na variante ${variant.variant_id}:`, varErr.message);
      process.exit(1);
    }
  }
}

console.log(`[seed-simscanvas-dna] Sucesso: ${families.length} famílias e ${totalVariants} variantes sincronizadas.`);
