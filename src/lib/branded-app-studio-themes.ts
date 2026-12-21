import { TOKEN_HEX } from "@/lib/design-tokens";
import {
  computeRelativeLuminance,
  pickAccessibleForeground,
  resolveAppThemeTokens,
  type ResolvedAppTheme,
} from "@/features/branded-app/theme/theme-engine";
import {
  AppThemeConfigSchema,
  type AppChromeVariant,
  type AppSurfaceStyle,
  type AppThemeConfig,
} from "@/features/branded-app/model/app-document.schema";
import { getDesignPackById } from "@/features/branded-app/theme/design-packs";
import type {
  AppBottomNavStyle,
  AppHeaderStyle,
  AppNavTabConfig,
  BrandedAppBrandKitSummaryDTO,
  BrandedAppConfigDTO,
  BrandedAppNicheFeatures,
  BrandedAppSectionDTO,
} from "@/types/branded-app";

export type WixVisualThemeId = "classic" | "bold" | "natural" | "editorial" | "techy";
export type CuratedPaletteThemeId =
  | "midnight_luxury"
  | "oceanic_travel"
  | "sand_boutique"
  | "espresso_gastro";
export type BrandedAppThemeChoiceId =
  | WixVisualThemeId
  | CuratedPaletteThemeId
  | "brand_kit"
  | "custom";

export interface WixVisualThemePreset {
  id: WixVisualThemeId;
  label: string;
  fontClass: string;
  headingFont: string;
  bodyFont: string;
  primary: string;
  background: string;
  text: string;
  surfaceStyle?: "clean" | "flat" | "elevated";
  borderRadius?: string;
}

export interface CuratedAppPalettePreset {
  id: CuratedPaletteThemeId;
  label: string;
  tagline: string;
  fontClass: string;
  headingFont: string;
  bodyFont: string;
  primary: string;
  background: string;
  text: string;
  surfaceStyle: "clean" | "flat" | "elevated";
  borderRadius: string;
  headerStyle: AppHeaderStyle;
  bottomNavStyle: AppBottomNavStyle;
}

export const WIX_VISUAL_THEMES: readonly WixVisualThemePreset[] = [
  {
    id: "classic",
    label: "Classic",
    fontClass: "font-serif font-semibold",
    headingFont: "Georgia, serif",
    bodyFont: "Inter, sans-serif",
    primary: TOKEN_HEX.neutral900,
    background: TOKEN_HEX.white,
    text: TOKEN_HEX.neutral900,
    surfaceStyle: "clean",
    borderRadius: "0.75rem",
  },
  {
    id: "bold",
    label: "Bold",
    fontClass: "font-sans font-black tracking-tight",
    headingFont: "Montserrat, sans-serif",
    bodyFont: "Inter, sans-serif",
    primary: TOKEN_HEX.blue600,
    background: TOKEN_HEX.neutral50,
    text: TOKEN_HEX.neutral950,
    surfaceStyle: "elevated",
    borderRadius: "1rem",
  },
  {
    id: "natural",
    label: "Natural",
    fontClass: "font-sans font-medium",
    headingFont: "DM Sans, sans-serif",
    bodyFont: "DM Sans, sans-serif",
    primary: TOKEN_HEX.green700,
    background: TOKEN_HEX.neutral50,
    text: TOKEN_HEX.neutral900,
    surfaceStyle: "flat",
    borderRadius: "1rem",
  },
  {
    id: "editorial",
    label: "Editorial",
    fontClass: "font-serif italic",
    headingFont: "Playfair Display, serif",
    bodyFont: "Lora, serif",
    primary: TOKEN_HEX.amber600,
    background: TOKEN_HEX.white,
    text: TOKEN_HEX.neutral900,
    surfaceStyle: "clean",
    borderRadius: "0.5rem",
  },
  {
    id: "techy",
    label: "Techy",
    fontClass: "font-mono font-semibold",
    headingFont: "Space Grotesk, sans-serif",
    bodyFont: "JetBrains Mono, monospace",
    primary: TOKEN_HEX.accentDefault,
    background: TOKEN_HEX.neutral100,
    text: TOKEN_HEX.neutral950,
    surfaceStyle: "elevated",
    borderRadius: "0.75rem",
  },
] as const;

export const CURATED_APP_PALETTES: readonly CuratedAppPalettePreset[] = [
  {
    id: "midnight_luxury",
    label: "Midnight Obsidian",
    tagline: "Dark premium com alto contraste",
    fontClass: "font-serif font-semibold",
    headingFont: "Playfair Display, serif",
    bodyFont: "Plus Jakarta Sans, sans-serif",
    primary: TOKEN_HEX.amber500,
    background: TOKEN_HEX.neutral950,
    text: TOKEN_HEX.neutral50,
    surfaceStyle: "elevated",
    borderRadius: "1rem",
    headerStyle: "immersive",
    bottomNavStyle: "floating_pill",
  },
  {
    id: "oceanic_travel",
    label: "Oceanic Travel",
    tagline: "Turismo editorial e conversão",
    fontClass: "font-sans font-bold",
    headingFont: "Plus Jakarta Sans, sans-serif",
    bodyFont: "Inter, sans-serif",
    primary: TOKEN_HEX.blue700,
    background: TOKEN_HEX.white,
    text: TOKEN_HEX.neutral950,
    surfaceStyle: "elevated",
    borderRadius: "1rem",
    headerStyle: "immersive",
    bottomNavStyle: "floating_pill",
  },
  {
    id: "sand_boutique",
    label: "Boutique Clean",
    tagline: "Moda, estética e clínicas",
    fontClass: "font-serif italic",
    headingFont: "Cormorant Garamond, serif",
    bodyFont: "DM Sans, sans-serif",
    primary: TOKEN_HEX.neutral900,
    background: TOKEN_HEX.neutral50,
    text: TOKEN_HEX.neutral900,
    surfaceStyle: "flat",
    borderRadius: "0.5rem",
    headerStyle: "editorial",
    bottomNavStyle: "minimal",
  },
  {
    id: "espresso_gastro",
    label: "Gastro Express",
    tagline: "Delivery, restaurantes e ofertas",
    fontClass: "font-sans font-extrabold",
    headingFont: "Outfit, sans-serif",
    bodyFont: "Plus Jakarta Sans, sans-serif",
    primary: TOKEN_HEX.red600,
    background: TOKEN_HEX.white,
    text: TOKEN_HEX.neutral950,
    surfaceStyle: "clean",
    borderRadius: "1rem",
    headerStyle: "superapp",
    bottomNavStyle: "solid",
  },
] as const;

export const APP_HEADER_STYLE_OPTIONS: ReadonlyArray<{
  id: AppHeaderStyle;
  label: string;
  description: string;
}> = [
  {
    id: "discovery_greeting",
    label: "Descoberta & Saudação",
    description: "Saudação leve + título protagonista sem caixas extras",
  },
  {
    id: "cover_profile",
    label: "Capa & Logo Sobreposto",
    description: "Capa cheia com logo sobreposto na emenda e CTA pílula",
  },
  {
    id: "immersive_bleed",
    label: "Imersivo Full-Bleed",
    description: "Capa de destaque com scrim de contraste e identidade protagonista",
  },
  {
    id: "editorial_typo",
    label: "Editorial Tipográfico",
    description: "Marca centralizada limpa com assinatura tipográfica refinada",
  },
  {
    id: "compact",
    label: "Compacto",
    description: "Barra superior objetiva com logo, cidade e ações rápidas",
  },
  {
    id: "minimal_detail",
    label: "Minimalista (Detalhe)",
    description: "Cabeçalho limpo para telas de fluxo, cotação e detalhe",
  },
];

export const APP_SURFACE_STYLE_OPTIONS: ReadonlyArray<{
  id: AppSurfaceStyle;
  label: string;
  description: string;
}> = [
  { id: "flat", label: "Flat", description: "Sem caixas supérfluas, foco em imagem e espaço" },
  { id: "clean", label: "Clean", description: "Separadores discretos e superfícies leves" },
  { id: "outlined", label: "Outlined", description: "Bordas funcionais nítidas" },
  { id: "elevated", label: "Elevated", description: "Camadas elevadas com profundidade suave" },
  { id: "editorial", label: "Editorial", description: "Linhas tipográficas estilo revista" },
  { id: "dark_luxury", label: "Dark Luxury", description: "Modo escuro de alto contraste" },
];

export function normalizeAppHeaderStyleToChromeVariant(style?: AppHeaderStyle | string | null): AppChromeVariant {
  switch (style) {
    case "superapp":
    case "discovery_greeting":
      return "discovery_greeting";
    case "cover_profile":
      return "cover_profile";
    case "immersive":
    case "immersive_bleed":
      return "immersive_bleed";
    case "editorial":
    case "editorial_typo":
      return "editorial_typo";
    case "minimal_detail":
      return "minimal_detail";
    case "classic":
    case "compact":
    default:
      return "compact";
  }
}

export const APP_BOTTOM_NAV_STYLE_OPTIONS: ReadonlyArray<{
  id: AppBottomNavStyle;
  label: string;
  description: string;
}> = [
  {
    id: "floating_pill",
    label: "Dock Flutuante",
    description: "Pílula elevada estilo iOS/Android moderno",
  },
  {
    id: "solid",
    label: "Barra Nativa",
    description: "Barra fixa de ponta a ponta com indicador superior",
  },
  {
    id: "minimal",
    label: "Minimalista",
    description: "Ícones limpos com ponto ativo discreto",
  },
  {
    id: "chatgpt_dock",
    label: "Cápsula Minimal (Estilo Chat)",
    description: "Dock compacto em cápsula de alto contraste com foco central",
  },
  {
    id: "instagram_bar",
    label: "Barra Social (Estilo Feed)",
    description: "Borda fina superior, ícones limpos e destaque no item ativo",
  },
  {
    id: "center_fab",
    label: "Ação Central Elevada",
    description: "Botão principal central circular destacado acima da barra",
  },
  {
    id: "glass_morphism",
    label: "Vidro Translúcido",
    description: "Superfície translúcida flutuante com desfoque suave",
  },
  {
    id: "pill_indicator",
    label: "Pílula no Item Ativo",
    description: "Fundo arredondado destacando a aba selecionada",
  },
  {
    id: "split_island",
    label: "Ilha Dividida",
    description: "Grupo principal separado com último atalho em ilha própria",
  },
  {
    id: "underline_modern",
    label: "Linha Inferior",
    description: "Barra limpa com sublinhado fino abaixo da aba ativa",
  },
  {
    id: "vertical_notch",
    label: "Anel de Destaque",
    description: "Ícone ativo destacado dentro de anel circular suave",
  },
  {
    id: "compact_icons",
    label: "Somente Ícones",
    description: "Visual ultra-limpo focado em ícones sem rótulos",
  },
];

export interface ResolvedBrandedAppThemeState {
  themeId: BrandedAppThemeChoiceId;
  themeColor: string;
  backgroundColor: string;
  textColor: string;
  headingFont: string;
  bodyFont: string;
  borderRadius?: string;
  surfaceStyle?: AppSurfaceStyle;
  themeMode?: "light" | "dark" | "system";
  headerStyle?: AppHeaderStyle;
  bottomNavStyle?: AppBottomNavStyle;
  isDarkSurface?: boolean;
  faviconUrl?: string | null;
  appThemeConfig?: AppThemeConfig;
  contrastAudit?: ResolvedAppTheme["contrastAudit"];
}

export function getRelativeLuminance(hex: string): number {
  return computeRelativeLuminance(hex);
}

export function isDarkHexColor(hex: string): boolean {
  return computeRelativeLuminance(hex) < 0.32;
}

export function getContrastingForegroundHex(bgHex: string): string {
  return pickAccessibleForeground(bgHex);
}

export function getWixVisualThemeById(id?: string | null): WixVisualThemePreset | null {
  if (!id) return null;
  return WIX_VISUAL_THEMES.find((t) => t.id === id) || null;
}

export function getCuratedPaletteById(id?: string | null): CuratedAppPalettePreset | null {
  if (!id) return null;
  return CURATED_APP_PALETTES.find((t) => t.id === id) || null;
}

export function resolveVisualThemeSelection(
  choice: WixVisualThemeId | CuratedPaletteThemeId | "brand_kit",
  brandKit?: BrandedAppBrandKitSummaryDTO | null,
): ResolvedBrandedAppThemeState {
  if (choice === "brand_kit") {
    const bg = brandKit?.backgroundColor || TOKEN_HEX.white;
    return {
      themeId: "brand_kit",
      themeColor: brandKit?.primaryColor || TOKEN_HEX.neutral900,
      backgroundColor: bg,
      textColor: brandKit?.textColor || getContrastingForegroundHex(bg),
      headingFont: brandKit?.headingFont?.trim() || "Inter, sans-serif",
      bodyFont: brandKit?.bodyFont?.trim() || "Inter, sans-serif",
      isDarkSurface: isDarkHexColor(bg),
    };
  }

  const curated = getCuratedPaletteById(choice);
  if (curated) {
    return {
      themeId: curated.id,
      themeColor: curated.primary,
      backgroundColor: curated.background,
      textColor: curated.text,
      headingFont: curated.headingFont,
      bodyFont: curated.bodyFont,
      surfaceStyle: curated.surfaceStyle,
      borderRadius: curated.borderRadius,
      headerStyle: curated.headerStyle,
      bottomNavStyle: curated.bottomNavStyle,
      isDarkSurface: isDarkHexColor(curated.background),
    };
  }

  const preset = getWixVisualThemeById(choice) || WIX_VISUAL_THEMES[0];
  return {
    themeId: preset.id,
    themeColor: preset.primary,
    backgroundColor: preset.background,
    textColor: preset.text,
    headingFont: preset.headingFont,
    bodyFont: preset.bodyFont,
    surfaceStyle: preset.surfaceStyle || "clean",
    borderRadius: preset.borderRadius || "0.75rem",
    isDarkSurface: isDarkHexColor(preset.background),
  };
}

export function resolveRuntimeAppThemeTokens(
  appConfig: Pick<BrandedAppConfigDTO, "theme_color" | "background_color" | "settings">,
  brandKit?: BrandedAppBrandKitSummaryDTO | null,
): ResolvedBrandedAppThemeState {
  const settings = (appConfig.settings || {}) as Record<string, any>;
  const designPack = getDesignPackById(settings.designPackId || settings.themeId);
  const wixPreset = getWixVisualThemeById(settings.themeId);
  const curatedPreset = getCuratedPaletteById(settings.themeId);
  const preset = curatedPreset || wixPreset;

  const themeColor =
    (typeof appConfig.theme_color === "string" && appConfig.theme_color.trim()) ||
    designPack?.primaryColor ||
    preset?.primary ||
    brandKit?.primaryColor ||
    TOKEN_HEX.neutral900;
  const backgroundColor =
    (typeof appConfig.background_color === "string" && appConfig.background_color.trim()) ||
    designPack?.backgroundColor ||
    preset?.background ||
    brandKit?.backgroundColor ||
    TOKEN_HEX.white;
  const isDarkSurface = isDarkHexColor(backgroundColor);
  const textColor =
    (typeof settings.textColor === "string" && settings.textColor.trim()) ||
    designPack?.textColor ||
    preset?.text ||
    brandKit?.textColor ||
    getContrastingForegroundHex(backgroundColor);
  const headingFont =
    (typeof settings.themeHeadingFont === "string" && settings.themeHeadingFont.trim()) ||
    designPack?.headingFont ||
    preset?.headingFont ||
    brandKit?.headingFont?.trim() ||
    "";
  const bodyFont =
    (typeof settings.themeBodyFont === "string" && settings.themeBodyFont.trim()) ||
    designPack?.bodyFont ||
    preset?.bodyFont ||
    brandKit?.bodyFont?.trim() ||
    "";

  const themeId: BrandedAppThemeChoiceId =
    settings.themeId === "brand_kit"
      ? "brand_kit"
      : curatedPreset
        ? curatedPreset.id
        : wixPreset
          ? wixPreset.id
          : "custom";

  const borderRadius =
    typeof settings.themeBorderRadius === "string" && settings.themeBorderRadius.trim()
      ? settings.themeBorderRadius.trim()
      : designPack?.borderRadius || preset?.borderRadius || "0.75rem";
  const rawSurface = String(
    settings.themeSurfaceStyle || designPack?.surfaceStyle || preset?.surfaceStyle || "clean",
  ).trim();
  const surfaceStyle: AppSurfaceStyle =
    rawSurface === "flat" ||
    rawSurface === "clean" ||
    rawSurface === "outlined" ||
    rawSurface === "elevated" ||
    rawSurface === "editorial" ||
    rawSurface === "dark_luxury"
      ? rawSurface
      : "clean";

  const themeMode: "light" | "dark" | "system" =
    settings.themeMode === "dark" || settings.themeMode === "system"
      ? settings.themeMode
      : isDarkSurface || surfaceStyle === "dark_luxury"
        ? "dark"
        : "light";

  const rawHeaderStyle = String(
    settings.headerStyle || curatedPreset?.headerStyle || "discovery_greeting",
  ).trim();
  const headerStyle: AppHeaderStyle =
    rawHeaderStyle === "superapp" ||
    rawHeaderStyle === "editorial" ||
    rawHeaderStyle === "classic" ||
    rawHeaderStyle === "immersive" ||
    rawHeaderStyle === "discovery_greeting" ||
    rawHeaderStyle === "cover_profile" ||
    rawHeaderStyle === "immersive_bleed" ||
    rawHeaderStyle === "editorial_typo" ||
    rawHeaderStyle === "compact" ||
    rawHeaderStyle === "minimal_detail"
      ? rawHeaderStyle
      : "discovery_greeting";

  const rawBottomNavStyle = String(
    settings.bottomNavStyle || curatedPreset?.bottomNavStyle || "floating_pill",
  ).trim();
  const bottomNavStyle: AppBottomNavStyle = APP_BOTTOM_NAV_STYLE_OPTIONS.some(
    (opt) => opt.id === rawBottomNavStyle,
  )
    ? (rawBottomNavStyle as AppBottomNavStyle)
    : "floating_pill";

  const faviconUrl =
    typeof settings.faviconUrl === "string" && settings.faviconUrl.trim()
      ? settings.faviconUrl.trim()
      : null;

  const allowedRadius =
    borderRadius === "0rem" ||
    borderRadius === "0.375rem" ||
    borderRadius === "0.75rem" ||
    borderRadius === "1rem" ||
    borderRadius === "1.5rem"
      ? borderRadius
      : "0.75rem";

  const appThemeConfig = AppThemeConfigSchema.parse({
    presetId: themeId,
    mode: themeMode,
    surfaceStyle,
    primaryColor: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(themeColor)
      ? themeColor
      : TOKEN_HEX.neutral900,
    backgroundColor: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(backgroundColor)
      ? backgroundColor
      : TOKEN_HEX.white,
    textColor: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(textColor)
      ? textColor
      : TOKEN_HEX.neutral900,
    headingFont,
    bodyFont,
    borderRadius: allowedRadius,
    density: "comfortable",
    buttons:
      settings.globalButtons && typeof settings.globalButtons === "object"
        ? settings.globalButtons
        : undefined,
  });

  const resolvedEngine = resolveAppThemeTokens(appThemeConfig);

  return {
    themeId,
    themeColor,
    backgroundColor: resolvedEngine.cssVars["--background"] || backgroundColor,
    textColor: resolvedEngine.cssVars["--foreground"] || textColor,
    headingFont,
    bodyFont,
    borderRadius,
    surfaceStyle,
    themeMode,
    headerStyle,
    bottomNavStyle,
    isDarkSurface: resolvedEngine.mode === "dark",
    faviconUrl,
    appThemeConfig,
    contrastAudit: resolvedEngine.contrastAudit,
  };
}

/**
 * Delega 100% ao Theme Engine canônico (src/features/branded-app/theme/theme-engine.ts).
 * Zero cálculo duplicado de contraste ou CSS variables.
 */
export function computeBrandedAppCssVars(
  theme: ResolvedBrandedAppThemeState,
): Record<string, string> {
  const cfg =
    theme.appThemeConfig ||
    AppThemeConfigSchema.parse({
      presetId: theme.themeId || "classic",
      mode: theme.themeMode || (theme.isDarkSurface ? "dark" : "light"),
      surfaceStyle: theme.surfaceStyle || "clean",
      primaryColor: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(theme.themeColor)
        ? theme.themeColor
        : TOKEN_HEX.neutral900,
      backgroundColor: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(theme.backgroundColor)
        ? theme.backgroundColor
        : TOKEN_HEX.white,
      textColor: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(theme.textColor)
        ? theme.textColor
        : TOKEN_HEX.neutral900,
      headingFont: theme.headingFont || "",
      bodyFont: theme.bodyFont || "",
    });
  const resolved = resolveAppThemeTokens(cfg);
  return {
    ...resolved.cssVars,
    "--brand-bg": resolved.cssVars["--background"],
    "--brand-fg": resolved.cssVars["--foreground"],
    ...(theme.headingFont ? { "--brand-heading-font": theme.headingFont } : {}),
    ...(theme.bodyFont ? { "--brand-body-font": theme.bodyFont } : {}),
    ...(theme.borderRadius ? { "--radius-master": theme.borderRadius } : {}),
  };
}

export function isTourismOtaEnabled(features?: BrandedAppNicheFeatures | null): boolean {
  if (!features) return true;
  if (features.enableOtaSearch === false) return false;
  if (features.enableApiQuoter === false) return false;
  return true;
}

export function applyTourismOtaToggleState(params: {
  storeId: string;
  enabled: boolean;
  nicheFeatures: BrandedAppNicheFeatures;
  sections: BrandedAppSectionDTO[];
  navigationTabs: AppNavTabConfig[];
}): {
  nicheFeatures: BrandedAppNicheFeatures;
  sections: BrandedAppSectionDTO[];
  navigationTabs: AppNavTabConfig[];
} {
  const { storeId, enabled, nicheFeatures, sections, navigationTabs } = params;

  const nextFeatures: BrandedAppNicheFeatures = {
    ...nicheFeatures,
    enableOtaSearch: enabled,
    enableApiQuoter: enabled,
  };

  const hasQuoterSection = sections.some((s) => s.section_type === "travel_api_quoter");
  let nextSections: BrandedAppSectionDTO[];

  if (hasQuoterSection) {
    nextSections = sections.map((s) =>
      s.section_type === "travel_api_quoter" ? { ...s, is_active: enabled } : s,
    );
  } else if (enabled) {
    const dockIdx = sections.findIndex((s) => s.section_type === "tourism_cvc_dock");
    const insertAt = dockIdx >= 0 ? dockIdx + 1 : 0;
    const newSection: BrandedAppSectionDTO = {
      id: `ota-quoter-${storeId.slice(0, 8)}`,
      store_id: storeId,
      section_type: "travel_api_quoter",
      section_order: insertAt,
      title: "Buscador de Viagens OTA",
      is_active: true,
      layout_mode: "list",
      source_type: "api_quoter",
      source_id: null,
      tab_id: "home",
      city_filter: null,
      items_limit: 12,
      config: {},
    };
    const copy = [...sections];
    copy.splice(insertAt, 0, newSection);
    nextSections = copy.map((s, idx) => ({ ...s, section_order: idx }));
  } else {
    nextSections = sections;
  }

  const nextTabs = navigationTabs.map((tab) =>
    tab.kind === "quoter" ? { ...tab, enabled } : tab,
  );

  return {
    nicheFeatures: nextFeatures,
    sections: nextSections,
    navigationTabs: nextTabs,
  };
}
