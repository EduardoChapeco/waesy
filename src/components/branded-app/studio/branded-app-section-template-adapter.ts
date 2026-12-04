import {
  getSiteBlockByIdStrict,
  resolveCanonicalBlockId,
} from "@/components/builder/registry";
import {
  isBrandedAppSafeOmniBlock,
  sanitizeOmniBlockPropsForBrandedApp,
} from "@/lib/branded-app-links";
import { resolveTemplateTheme } from "@/lib/builder/omni-templates";
import type { SectionTemplate } from "@/lib/builder/builder-types";
import type { NicheTemplateDefinition } from "@/lib/builder/omni-templates";
import type { StudioTemplateDefinition } from "@/lib/builder/studio-catalog";
import type { OmniBlockInstance, OmniPageDocument } from "@/types/omni-builder";
import type { BrandedAppSectionDTO } from "@/types/branded-app";

export interface BrandedAppAdapterContext {
  storeId: string;
  storeSlug?: string | null;
  tabId: string;
  sectionOrder: number;
  idPrefix?: string;
}

export type AdaptedSectionResult =
  | { ok: true; section: BrandedAppSectionDTO; canonicalBlockId: string }
  | { ok: false; reason: "unknown_block" | "blocked_global_block"; rawBlockId: string };

function cloneRecord(raw: unknown): Record<string, any> {
  if (!raw || typeof raw !== "object") return {};
  try {
    return structuredClone(raw as Record<string, any>);
  } catch {
    return JSON.parse(JSON.stringify(raw));
  }
}

export function convertBlockTypeToBrandedAppSection(
  rawBlockType: string,
  ctx: BrandedAppAdapterContext,
  overrideProps?: Record<string, any>,
  overrideTitle?: string | null,
): AdaptedSectionResult {
  const canonicalId = resolveCanonicalBlockId(String(rawBlockType || "").trim());
  const blockDef = getSiteBlockByIdStrict(canonicalId);
  if (!blockDef) {
    return { ok: false, reason: "unknown_block", rawBlockId: rawBlockType };
  }

  const mergedProps = {
    ...cloneRecord(blockDef.defaultProps),
    ...cloneRecord(overrideProps),
  };

  if (!isBrandedAppSafeOmniBlock(blockDef.id, mergedProps)) {
    return { ok: false, reason: "blocked_global_block", rawBlockId: blockDef.id };
  }

  const safeProps = sanitizeOmniBlockPropsForBrandedApp(mergedProps, ctx.storeSlug);
  const safeStyling = cloneRecord(blockDef.defaultStyling);
  const safeBinding = blockDef.dataRequirements
    ? cloneRecord(blockDef.dataRequirements)
    : undefined;

  const prefix = ctx.idPrefix || "omni-sec";
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  return {
    ok: true,
    canonicalBlockId: blockDef.id,
    section: {
      id: `${prefix}-${uniqueSuffix}`,
      store_id: ctx.storeId,
      section_type: "omni_block",
      section_order: ctx.sectionOrder,
      title: (overrideTitle || "").trim() || blockDef.name,
      is_active: true,
      layout_mode: "grid",
      source_type: "omni",
      source_id: blockDef.id,
      tab_id: ctx.tabId || "home",
      items_limit: 12,
      config: {
        omni_block_id: blockDef.id,
        omni_props: safeProps,
        omni_styling: safeStyling,
        ...(safeBinding ? { omni_data_binding: safeBinding } : {}),
      },
    },
  };
}

export function convertSectionTemplateToBrandedAppSection(
  template: SectionTemplate,
  ctx: BrandedAppAdapterContext,
): AdaptedSectionResult {
  const compositionNode = Array.isArray(template.nodes)
    ? template.nodes.find((n) => n.node_type === "composition" && n.block_type)
    : undefined;

  const rawType =
    compositionNode?.block_type ||
    (template as any).type ||
    (template as any).blocks?.[0]?.type ||
    template.id;

  const nodeContent =
    compositionNode?.content && typeof compositionNode.content === "object"
      ? (compositionNode.content as Record<string, any>)
      : undefined;

  return convertBlockTypeToBrandedAppSection(
    String(rawType || ""),
    { ...ctx, idPrefix: ctx.idPrefix || "tpl-sec" },
    nodeContent,
    template.name,
  );
}

export function convertOmniBlockInstanceToBrandedAppSection(
  block: Omit<OmniBlockInstance, "id"> & { id?: string },
  ctx: BrandedAppAdapterContext,
  fallbackTitle?: string | null,
): AdaptedSectionResult {
  const canonicalId = resolveCanonicalBlockId(String(block.type || "").trim());
  const blockDef = getSiteBlockByIdStrict(canonicalId);
  if (!blockDef) {
    return { ok: false, reason: "unknown_block", rawBlockId: block.type };
  }

  const rawConfig = {
    ...cloneRecord(blockDef.defaultProps),
    ...cloneRecord(block.config),
  };

  if (!isBrandedAppSafeOmniBlock(blockDef.id, rawConfig)) {
    return { ok: false, reason: "blocked_global_block", rawBlockId: blockDef.id };
  }

  const safeProps = sanitizeOmniBlockPropsForBrandedApp(rawConfig, ctx.storeSlug);
  const safeStyling = {
    ...cloneRecord(blockDef.defaultStyling),
    ...cloneRecord(block.styling),
  };
  const safeBinding =
    block.dataBinding || blockDef.dataRequirements
      ? cloneRecord(block.dataBinding || blockDef.dataRequirements)
      : undefined;

  const prefix = ctx.idPrefix || "omni-blk";
  const uniqueSuffix = `${Date.now()}-${ctx.sectionOrder}-${Math.random().toString(36).slice(2, 6)}`;

  return {
    ok: true,
    canonicalBlockId: blockDef.id,
    section: {
      id: `${prefix}-${uniqueSuffix}`,
      store_id: ctx.storeId,
      section_type: "omni_block",
      section_order: ctx.sectionOrder,
      title: blockDef.name || fallbackTitle || "Bloco Omni",
      is_active: block.isHidden !== true,
      layout_mode: "grid",
      source_type: "omni",
      source_id: blockDef.id,
      tab_id: ctx.tabId || "home",
      items_limit: 12,
      config: {
        omni_block_id: blockDef.id,
        omni_props: safeProps,
        omni_styling: safeStyling,
        ...(safeBinding ? { omni_data_binding: safeBinding } : {}),
        ...(block.sectionAnchorId ? { omni_anchor_id: block.sectionAnchorId } : {}),
        ...(block.activeSubstate ? { omni_substate: block.activeSubstate } : {}),
      },
    },
  };
}

export interface ConvertedStudioTemplateBundle {
  sections: BrandedAppSectionDTO[];
  skippedCount: number;
  theme: OmniPageDocument["theme"];
}

export function convertStudioTemplateToBrandedAppSections(
  template: StudioTemplateDefinition | NicheTemplateDefinition,
  ctx: Omit<BrandedAppAdapterContext, "sectionOrder">,
): ConvertedStudioTemplateBundle {
  const sections: BrandedAppSectionDTO[] = [];
  let skippedCount = 0;

  for (let i = 0; i < (template.blocks || []).length; i++) {
    const blk = template.blocks[i];
    const adapted = convertOmniBlockInstanceToBrandedAppSection(
      blk,
      {
        ...ctx,
        sectionOrder: sections.length,
        idPrefix: `studio-${template.id.slice(0, 12)}`,
      },
      template.name,
    );
    if (adapted.ok) {
      sections.push(adapted.section);
    } else {
      skippedCount += 1;
    }
  }

  const resolvedTheme =
    ("theme" in template && template.theme) ||
    resolveTemplateTheme(template.id, template.niche);

  return {
    sections,
    skippedCount,
    theme: resolvedTheme,
  };
}
