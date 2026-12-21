import type { CanvaTemplatePreset } from "@/lib/builder/studio-post-templates";
import { TOKEN_HEX } from "@/lib/design-tokens";
import {
  DEFAULT_SHAPE_PROPERTIES,
  DEFAULT_TEXT_PROPERTIES,
  type SlideBackground,
  type StudioAspectRatio,
  type StudioElement,
} from "@/types/studio";

export interface StudioFontOption {
  value: string;
  label: string;
  category: string;
}

export const STUDIO_FONT_FAMILIES: StudioFontOption[] = [
  { value: "Inter", label: "Inter", category: "Sans" },
  { value: "Plus Jakarta Sans", label: "Plus Jakarta Sans", category: "Sans" },
  { value: "Montserrat", label: "Montserrat", category: "Display" },
  { value: "Oswald", label: "Oswald", category: "Condensada" },
  { value: "Playfair Display", label: "Playfair Display", category: "Serif" },
  { value: "Space Grotesk", label: "Space Grotesk", category: "Tech" },
  { value: "JetBrains Mono", label: "JetBrains Mono", category: "Mono" },
];

export const STUDIO_QUICK_SWATCHES: string[] = [
  TOKEN_HEX.white,
  TOKEN_HEX.neutral100,
  TOKEN_HEX.neutral300,
  TOKEN_HEX.neutral500,
  TOKEN_HEX.neutral700,
  TOKEN_HEX.neutral900,
  TOKEN_HEX.neutral950,
  TOKEN_HEX.accentDefault,
  TOKEN_HEX.blue500,
  TOKEN_HEX.green500,
  TOKEN_HEX.amber500,
  TOKEN_HEX.red500,
];

export interface StudioGradientPreset {
  id: string;
  label: string;
  gradient: NonNullable<SlideBackground["gradient"]>;
}

export const STUDIO_GRADIENT_PRESETS: StudioGradientPreset[] = [
  {
    id: "obsidian",
    label: "Grafite",
    gradient: {
      type: "linear",
      angle: 135,
      colors: [
        { color: TOKEN_HEX.neutral900, position: 0 },
        { color: TOKEN_HEX.neutral950, position: 100 },
      ],
    },
  },
  {
    id: "cobalt",
    label: "Cobalto",
    gradient: {
      type: "linear",
      angle: 135,
      colors: [
        { color: TOKEN_HEX.blue700, position: 0 },
        { color: TOKEN_HEX.neutral950, position: 100 },
      ],
    },
  },
  {
    id: "emerald",
    label: "Esmeralda",
    gradient: {
      type: "linear",
      angle: 135,
      colors: [
        { color: TOKEN_HEX.green700, position: 0 },
        { color: TOKEN_HEX.neutral950, position: 100 },
      ],
    },
  },
  {
    id: "sunset",
    label: "Solar",
    gradient: {
      type: "linear",
      angle: 135,
      colors: [
        { color: TOKEN_HEX.red600, position: 0 },
        { color: TOKEN_HEX.amber500, position: 100 },
      ],
    },
  },
  {
    id: "brand",
    label: "Marca",
    gradient: {
      type: "linear",
      angle: 135,
      colors: [
        { color: TOKEN_HEX.accentDefault, position: 0 },
        { color: TOKEN_HEX.neutral900, position: 100 },
      ],
    },
  },
  {
    id: "paper",
    label: "Papel",
    gradient: {
      type: "linear",
      angle: 180,
      colors: [
        { color: TOKEN_HEX.white, position: 0 },
        { color: TOKEN_HEX.neutral100, position: 100 },
      ],
    },
  },
];

export const STUDIO_ASPECT_OPTIONS: Array<{ id: StudioAspectRatio; label: string; hint: string }> = [
  { id: "1:1", label: "1:1", hint: "Feed" },
  { id: "4:5", label: "4:5", hint: "Retrato" },
  { id: "9:16", label: "9:16", hint: "Stories" },
  { id: "16:9", label: "16:9", hint: "Widescreen" },
  { id: "1.91:1", label: "1.91:1", hint: "Link/OG" },
];

export function createDefaultStudioElements(): StudioElement[] {
  return [
    {
      id: "el-badge",
      type: "sticker",
      name: "Selo Superior",
      layer: 6,
      zIndex: 1,
      position: { x: 50, y: 20 },
      size: { width: 46, height: 8 },
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      properties: {
        content: "OFERTA ESPECIAL",
        backgroundColor: TOKEN_HEX.amber500,
        color: TOKEN_HEX.neutral950,
        fontSize: 13,
        borderRadius: 9999,
      },
    },
    {
      id: "el-title",
      type: "text",
      name: "Título Principal",
      layer: 7,
      zIndex: 2,
      position: { x: 50, y: 44 },
      size: { width: 84, height: 22 },
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      properties: {
        ...DEFAULT_TEXT_PROPERTIES,
        content: "SUPER OFERTA DA SEMANA",
        fontSize: 40,
        fontWeight: 900,
        color: TOKEN_HEX.white,
        lineHeight: 1.08,
        letterSpacing: -0.5,
      },
    },
    {
      id: "el-subtitle",
      type: "text",
      name: "Subtítulo",
      layer: 7,
      zIndex: 3,
      position: { x: 50, y: 62 },
      size: { width: 78, height: 12 },
      rotation: 0,
      opacity: 0.9,
      locked: false,
      visible: true,
      properties: {
        ...DEFAULT_TEXT_PROPERTIES,
        content: "Condições exclusivas para pedidos feitos hoje.",
        fontSize: 18,
        fontWeight: 500,
        color: TOKEN_HEX.neutral300,
        lineHeight: 1.3,
      },
    },
    {
      id: "el-cta",
      type: "badge",
      name: "Botão CTA",
      layer: 6,
      zIndex: 4,
      position: { x: 50, y: 80 },
      size: { width: 52, height: 10 },
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      properties: {
        ...DEFAULT_SHAPE_PROPERTIES,
        shapeType: "badge",
        fill: TOKEN_HEX.blue600,
        color: TOKEN_HEX.white,
        content: "SAIBA MAIS",
        fontSize: 14,
        borderRadius: 12,
      },
    },
  ];
}

function resolveThemeColors(themeId: CanvaTemplatePreset["themeId"]): {
  bgStart: string;
  bgEnd: string;
  ink: string;
  muted: string;
  accent: string;
  accentInk: string;
} {
  switch (themeId) {
    case "emerald":
      return {
        bgStart: TOKEN_HEX.green700,
        bgEnd: TOKEN_HEX.neutral950,
        ink: TOKEN_HEX.white,
        muted: TOKEN_HEX.green100,
        accent: TOKEN_HEX.green500,
        accentInk: TOKEN_HEX.neutral950,
      };
    case "gold":
      return {
        bgStart: TOKEN_HEX.neutral900,
        bgEnd: TOKEN_HEX.neutral950,
        ink: TOKEN_HEX.white,
        muted: TOKEN_HEX.amber100,
        accent: TOKEN_HEX.amber500,
        accentInk: TOKEN_HEX.neutral950,
      };
    case "cobalt":
      return {
        bgStart: TOKEN_HEX.blue700,
        bgEnd: TOKEN_HEX.neutral950,
        ink: TOKEN_HEX.white,
        muted: TOKEN_HEX.blue100,
        accent: TOKEN_HEX.blue500,
        accentInk: TOKEN_HEX.white,
      };
    case "terracotta":
      return {
        bgStart: TOKEN_HEX.red700,
        bgEnd: TOKEN_HEX.neutral950,
        ink: TOKEN_HEX.white,
        muted: TOKEN_HEX.amber100,
        accent: TOKEN_HEX.amber500,
        accentInk: TOKEN_HEX.neutral950,
      };
    case "paper":
      return {
        bgStart: TOKEN_HEX.white,
        bgEnd: TOKEN_HEX.neutral100,
        ink: TOKEN_HEX.neutral900,
        muted: TOKEN_HEX.neutral600,
        accent: TOKEN_HEX.neutral900,
        accentInk: TOKEN_HEX.white,
      };
    case "obsidian":
    default:
      return {
        bgStart: TOKEN_HEX.neutral900,
        bgEnd: TOKEN_HEX.neutral950,
        ink: TOKEN_HEX.white,
        muted: TOKEN_HEX.neutral300,
        accent: TOKEN_HEX.blue500,
        accentInk: TOKEN_HEX.white,
      };
  }
}

export function convertCanvaPresetToStudioCanvas(preset: CanvaTemplatePreset): {
  aspectRatio: StudioAspectRatio;
  background: SlideBackground;
  elements: StudioElement[];
} {
  const palette = resolveThemeColors(preset.themeId);
  const elements: StudioElement[] = [
    {
      id: `tpl-badge-${Date.now()}`,
      type: "sticker",
      name: "Selo",
      layer: 6,
      zIndex: 1,
      position: { x: 50, y: 14 },
      size: { width: 64, height: 7 },
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      properties: {
        content: preset.badge || preset.categoryLabel,
        backgroundColor: palette.accent,
        color: palette.accentInk,
        fontSize: 12,
        borderRadius: 9999,
      },
    },
    {
      id: `tpl-title-${Date.now()}`,
      type: "text",
      name: "Manchete",
      layer: 7,
      zIndex: 2,
      position: { x: 50, y: 34 },
      size: { width: 86, height: 22 },
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      properties: {
        ...DEFAULT_TEXT_PROPERTIES,
        content: preset.headline,
        fontSize: 32,
        fontWeight: 900,
        color: palette.ink,
        lineHeight: 1.12,
        letterSpacing: -0.5,
      },
    },
    {
      id: `tpl-sub-${Date.now()}`,
      type: "text",
      name: "Descrição",
      layer: 7,
      zIndex: 3,
      position: { x: 50, y: 55 },
      size: { width: 82, height: 14 },
      rotation: 0,
      opacity: 0.92,
      locked: false,
      visible: true,
      properties: {
        ...DEFAULT_TEXT_PROPERTIES,
        content: preset.subheadline,
        fontSize: 15,
        fontWeight: 500,
        color: palette.muted,
        lineHeight: 1.35,
      },
    },
  ];

  if (preset.offerPrice) {
    elements.push({
      id: `tpl-price-${Date.now()}`,
      type: "text",
      name: "Preço",
      layer: 7,
      zIndex: 4,
      position: { x: 50, y: 71 },
      size: { width: 80, height: 10 },
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      properties: {
        ...DEFAULT_TEXT_PROPERTIES,
        content: preset.offerPrice,
        fontFamily: "JetBrains Mono",
        fontSize: 36,
        fontWeight: 900,
        color: palette.accent,
        lineHeight: 1,
      },
    });
  }

  elements.push({
    id: `tpl-cta-${Date.now()}`,
    type: "badge",
    name: "CTA",
    layer: 6,
    zIndex: 5,
    position: { x: 50, y: 86 },
    size: { width: 60, height: 9 },
    rotation: 0,
    opacity: 1,
    locked: false,
    visible: true,
    properties: {
      ...DEFAULT_SHAPE_PROPERTIES,
      shapeType: "badge",
      fill: palette.accent,
      color: palette.accentInk,
      content: preset.ctaText || "SAIBA MAIS",
      fontSize: 13,
      borderRadius: 12,
    },
  });

  return {
    aspectRatio: preset.aspectRatio,
    background: {
      type: "gradient",
      gradient: {
        type: "linear",
        angle: 135,
        colors: [
          { color: palette.bgStart, position: 0 },
          { color: palette.bgEnd, position: 100 },
        ],
      },
    },
    elements,
  };
}
