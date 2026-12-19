/**
 * studio-editor.schema.ts — Contratos puros da Onda 13 (Studio Minimalista, Breakpoints, Concorrência).
 */

import { z } from "zod";
import {
  BLOCK_COLOR_MODE_LIST,
  BUTTON_VISUAL_STYLE_LIST,
  DESIGN_PACK_ID_LIST,
  ENTRANCE_ANIMATION_LIST,
  ROUNDNESS_LEVEL_LIST,
} from "../theme/design-packs";

export const SectionStyleOverrideSchema = z.object({
  designPackId: z.enum(DESIGN_PACK_ID_LIST).optional(),
  roundness: z.enum(ROUNDNESS_LEVEL_LIST).optional(),
  buttonStyle: z.enum(BUTTON_VISUAL_STYLE_LIST).optional(),
  colorMode: z.enum(BLOCK_COLOR_MODE_LIST).optional(),
  animation: z.enum(ENTRANCE_ANIMATION_LIST).optional(),
  animationDurationMs: z.number().int().min(0).max(1200).default(240),
  desktopDisplay: z.enum(["centered_app", "widescreen"]).default("centered_app"),
});
export type SectionStyleOverride = z.infer<typeof SectionStyleOverrideSchema>;

export const ResponsiveTypographySchema = z.object({
  pageTitlePx: z.number().int().min(16).max(48).optional(),
  subtitlePx: z.number().int().min(12).max(24).optional(),
  pricePx: z.number().int().min(20).max(80).optional(),
  benefitsPx: z.number().int().min(12).max(20).optional(),
});

export const ResponsiveStyleSchema = z.object({
  mobile: ResponsiveTypographySchema.optional(),
  desktop: ResponsiveTypographySchema.optional(),
});

export const MobileToolsConfigSchema = z.object({
  quickActionBarEnabled: z.boolean().default(false),
  backToTopEnabled: z.boolean().default(false),
  welcomeScreenEnabled: z.boolean().default(false),
  browserThemeColorSync: z.boolean().default(true),
});
export type MobileToolsConfig = z.infer<typeof MobileToolsConfigSchema>;

export const EditorOperationSchema = z.object({
  opId: z.string().min(1).max(64),
  baseRevision: z.number().int().nonnegative(),
  kind: z.enum([
    "add_node",
    "remove_node",
    "reorder_node",
    "duplicate_node",
    "toggle_visibility",
    "update_style",
    "update_theme",
    "update_navigation",
  ]),
  targetId: z.string().min(1).max(120),
});

export function validateOptimisticRevision(
  expectedBaseRevision: number,
  currentServerRevision: number,
): { ok: boolean; conflict: boolean } {
  if (expectedBaseRevision !== currentServerRevision) {
    return { ok: false, conflict: true };
  }
  return { ok: true, conflict: false };
}
