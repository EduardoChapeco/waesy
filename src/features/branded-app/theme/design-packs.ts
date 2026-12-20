/**
 * design-packs.ts — 10 Design Packs Canônicos Multi-Estilo (Onda 4).
 * Reutiliza 100% do theme-engine.ts (zero cálculo duplicado de contraste ou tokens).
 * O editor permanece neutro/minimalista; os packs atuam exclusivamente dentro de <AppThemeScope>.
 * Zero marcas de terceiros em labels ou descrições.
 */

import { TOKEN_HEX } from "@/lib/design-tokens";
import {
  AppThemeConfigSchema,
  type AppChromeVariant,
  type AppSurfaceStyle,
  type AppThemeConfig,
} from "../model/app-document.schema";
import { resolveAppThemeTokens, type ResolvedAppTheme } from "./theme-engine";

export const DESIGN_PACK_ID_LIST = [
  "minimal_editorial",
  "corporate_saas",
  "dark_luxury",
  "playful_sticker",
  "retro_gaming",
  "organic_wellness",
  "quick_commerce",
  "streetwear_bold",
  "social_discovery",
  "brutalist_mono",
] as const;
export type DesignPackId = (typeof DESIGN_PACK_ID_LIST)[number];

export const ROUNDNESS_LEVEL_LIST = ["none", "subtle", "rounded", "pill"] as const;
export type RoundnessLevel = (typeof ROUNDNESS_LEVEL_LIST)[number];

export const BUTTON_VISUAL_STYLE_LIST = [
  "solid",
  "transparent",
  "outline",
  "soft_gradient",
  "contrast_border",
] as const;
export type ButtonVisualStyle = (typeof BUTTON_VISUAL_STYLE_LIST)[number];

export const BLOCK_COLOR_MODE_LIST = ["inherit", "light", "dark", "tinted"] as const;
export type BlockColorMode = (typeof BLOCK_COLOR_MODE_LIST)[number];

export const ENTRANCE_ANIMATION_LIST = [
  "none",
  "fade",
  "shutters",
  "fold",
  "blur",
  "turn",
  "expand",
  "shrink",
  "tilt",
  "reveal",
  "shape",
  "glide",
] as const;
export type EntranceAnimationId = (typeof ENTRANCE_ANIMATION_LIST)[number];

export interface DesignPackDefinition {
  id: DesignPackId;
  label: string;
  description: string;
  recommendedFor: string[];
  mode: "light" | "dark";
  surfaceStyle: AppSurfaceStyle;
  defaultHeaderVariant: AppChromeVariant;
  primaryColor: string;
  backgroundColor: string;
  textColor: string;
  headingFont: string;
  bodyFont: string;
  borderRadius: AppThemeConfig["borderRadius"];
  density: AppThemeConfig["density"];
  defaultRoundness: RoundnessLevel;
  defaultButtonStyle: ButtonVisualStyle;
  defaultAnimation: EntranceAnimationId;
}

export const DESIGN_PACKS: readonly DesignPackDefinition[] = [
  {
    id: "minimal_editorial",
    label: "Editorial Minimalista",
    description: "Superfícies claras, filetes finos e tipografia refinada.",
    recommendedFor: ["tourism", "commerce", "editorial", "creator"],
    mode: "light",
    surfaceStyle: "editorial",
    defaultHeaderVariant: "editorial_typo",
    primaryColor: TOKEN_HEX.neutral900,
    backgroundColor: TOKEN_HEX.neutral50,
    textColor: TOKEN_HEX.neutral950,
    headingFont: "Playfair Display, Georgia, serif",
    bodyFont: "Plus Jakarta Sans, Inter, sans-serif",
    borderRadius: "0.75rem",
    density: "editorial",
    defaultRoundness: "subtle",
    defaultButtonStyle: "solid",
    defaultAnimation: "fade",
  },
  {
    id: "corporate_saas",
    label: "Corporativo Técnico",
    description: "Alto contraste, grade limpa e números tabulares.",
    recommendedFor: ["services", "tourism", "general"],
    mode: "light",
    surfaceStyle: "clean",
    defaultHeaderVariant: "compact",
    primaryColor: TOKEN_HEX.blue700,
    backgroundColor: TOKEN_HEX.white,
    textColor: TOKEN_HEX.neutral950,
    headingFont: "Inter, system-ui, sans-serif",
    bodyFont: "Inter, system-ui, sans-serif",
    borderRadius: "0.75rem",
    density: "comfortable",
    defaultRoundness: "rounded",
    defaultButtonStyle: "solid",
    defaultAnimation: "none",
  },
  {
    id: "dark_luxury",
    label: "Obsidiana Premium",
    description: "Tema escuro sofisticado com destaque âmbar.",
    recommendedFor: ["tourism", "gastronomy", "commerce", "services"],
    mode: "dark",
    surfaceStyle: "dark_luxury",
    defaultHeaderVariant: "immersive_bleed",
    primaryColor: TOKEN_HEX.amber500,
    backgroundColor: TOKEN_HEX.neutral950,
    textColor: TOKEN_HEX.neutral50,
    headingFont: "Playfair Display, Georgia, serif",
    bodyFont: "Plus Jakarta Sans, Inter, sans-serif",
    borderRadius: "1rem",
    density: "editorial",
    defaultRoundness: "rounded",
    defaultButtonStyle: "solid",
    defaultAnimation: "fade",
  },
  {
    id: "playful_sticker",
    label: "Criativo Ilustrado",
    description: "Bordas marcadas, formas arredondadas e energia vibrante.",
    recommendedFor: ["creator", "events", "commerce", "general"],
    mode: "light",
    surfaceStyle: "outlined",
    defaultHeaderVariant: "cover_profile",
    primaryColor: TOKEN_HEX.neutral950,
    backgroundColor: TOKEN_HEX.white,
    textColor: TOKEN_HEX.neutral950,
    headingFont: "Outfit, Inter, sans-serif",
    bodyFont: "DM Sans, Inter, sans-serif",
    borderRadius: "1.5rem",
    density: "comfortable",
    defaultRoundness: "pill",
    defaultButtonStyle: "contrast_border",
    defaultAnimation: "expand",
  },
  {
    id: "retro_gaming",
    label: "Arcade Contrastante",
    description: "Blocos geométricos escuros com acentos de alta visibilidade.",
    recommendedFor: ["creator", "events", "commerce"],
    mode: "dark",
    surfaceStyle: "elevated",
    defaultHeaderVariant: "immersive_bleed",
    primaryColor: TOKEN_HEX.accentDefault,
    backgroundColor: TOKEN_HEX.neutral950,
    textColor: TOKEN_HEX.white,
    headingFont: "Space Grotesk, Inter, sans-serif",
    bodyFont: "JetBrains Mono, monospace",
    borderRadius: "0.375rem",
    density: "compact",
    defaultRoundness: "subtle",
    defaultButtonStyle: "contrast_border",
    defaultAnimation: "glide",
  },
  {
    id: "organic_wellness",
    label: "Orgânico & Bem-Estar",
    description: "Tons naturais suaves, foco em calma e leitura confortável.",
    recommendedFor: ["services", "gastronomy", "tourism", "general"],
    mode: "light",
    surfaceStyle: "flat",
    defaultHeaderVariant: "cover_profile",
    primaryColor: TOKEN_HEX.green700,
    backgroundColor: TOKEN_HEX.neutral50,
    textColor: TOKEN_HEX.neutral900,
    headingFont: "DM Sans, Inter, sans-serif",
    bodyFont: "DM Sans, Inter, sans-serif",
    borderRadius: "1rem",
    density: "comfortable",
    defaultRoundness: "rounded",
    defaultButtonStyle: "solid",
    defaultAnimation: "fade",
  },
  {
    id: "quick_commerce",
    label: "Comércio Rápido",
    description: "Cards compactos, foco em oferta, busca e compra ágil.",
    recommendedFor: ["gastronomy", "commerce", "mobility"],
    mode: "light",
    surfaceStyle: "clean",
    defaultHeaderVariant: "discovery_greeting",
    primaryColor: TOKEN_HEX.red600,
    backgroundColor: TOKEN_HEX.white,
    textColor: TOKEN_HEX.neutral950,
    headingFont: "Outfit, Inter, sans-serif",
    bodyFont: "Plus Jakarta Sans, Inter, sans-serif",
    borderRadius: "1rem",
    density: "compact",
    defaultRoundness: "rounded",
    defaultButtonStyle: "solid",
    defaultAnimation: "none",
  },
  {
    id: "streetwear_bold",
    label: "Urbano & Impacto",
    description: "Títulos fortes, banners cheios e contraste marcante.",
    recommendedFor: ["commerce", "services", "events"],
    mode: "dark",
    surfaceStyle: "elevated",
    defaultHeaderVariant: "immersive_bleed",
    primaryColor: TOKEN_HEX.amber500,
    backgroundColor: TOKEN_HEX.neutral950,
    textColor: TOKEN_HEX.white,
    headingFont: "Montserrat, Inter, sans-serif",
    bodyFont: "Inter, sans-serif",
    borderRadius: "0.375rem",
    density: "comfortable",
    defaultRoundness: "subtle",
    defaultButtonStyle: "solid",
    defaultAnimation: "reveal",
  },
  {
    id: "social_discovery",
    label: "Descoberta Social",
    description: "Trilhos leves por canal com cartões limpos e badges.",
    recommendedFor: ["real_estate", "commerce", "creator", "general"],
    mode: "light",
    surfaceStyle: "clean",
    defaultHeaderVariant: "discovery_greeting",
    primaryColor: TOKEN_HEX.blue600,
    backgroundColor: TOKEN_HEX.white,
    textColor: TOKEN_HEX.neutral950,
    headingFont: "Plus Jakarta Sans, Inter, sans-serif",
    bodyFont: "Inter, sans-serif",
    borderRadius: "1rem",
    density: "comfortable",
    defaultRoundness: "pill",
    defaultButtonStyle: "solid",
    defaultAnimation: "glide",
  },
  {
    id: "brutalist_mono",
    label: "Monocromático Direto",
    description: "Preto e branco puro com bordas nítidas e zero ruído.",
    recommendedFor: ["events", "editorial", "services", "mobility"],
    mode: "light",
    surfaceStyle: "outlined",
    defaultHeaderVariant: "compact",
    primaryColor: TOKEN_HEX.neutral950,
    backgroundColor: TOKEN_HEX.white,
    textColor: TOKEN_HEX.neutral950,
    headingFont: "Montserrat, Inter, sans-serif",
    bodyFont: "Inter, sans-serif",
    borderRadius: "0rem",
    density: "compact",
    defaultRoundness: "none",
    defaultButtonStyle: "outline",
    defaultAnimation: "none",
  },
] as const;

export function getDesignPackById(id?: string | null): DesignPackDefinition | null {
  if (!id) return null;
  return DESIGN_PACKS.find((p) => p.id === id) || null;
}

export function resolveDesignPackTheme(id: DesignPackId): ResolvedAppTheme {
  const pack = getDesignPackById(id) || DESIGN_PACKS[0];
  const cfg = AppThemeConfigSchema.parse({
    presetId: pack.id,
    mode: pack.mode,
    surfaceStyle: pack.surfaceStyle,
    primaryColor: pack.primaryColor,
    backgroundColor: pack.backgroundColor,
    textColor: pack.textColor,
    headingFont: pack.headingFont,
    bodyFont: pack.bodyFont,
    borderRadius: pack.borderRadius,
    density: pack.density,
  });
  return resolveAppThemeTokens(cfg);
}
