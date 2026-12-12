import { TOKEN_HEX } from "@/lib/design-tokens";
import type {
  AppNavTabConfig,
  BrandedAppBrandKitSummaryDTO,
  BrandedAppConfigDTO,
  BrandedAppNicheFeatures,
  BrandedAppSectionDTO,
} from "@/types/branded-app";

export type WixVisualThemeId = "classic" | "bold" | "natural" | "editorial" | "techy";
export type BrandedAppThemeChoiceId = WixVisualThemeId | "brand_kit" | "custom";

export interface WixVisualThemePreset {
  id: WixVisualThemeId;
  label: string;
  fontClass: string;
  headingFont: string;
  bodyFont: string;
  primary: string;
  background: string;
  text: string;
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
  },
] as const;

export interface ResolvedBrandedAppThemeState {
  themeId: BrandedAppThemeChoiceId;
  themeColor: string;
  backgroundColor: string;
  textColor: string;
  headingFont: string;
  bodyFont: string;
  borderRadius?: string;
  surfaceStyle?: "clean" | "flat" | "elevated";
  faviconUrl?: string | null;
}

export function getWixVisualThemeById(id?: string | null): WixVisualThemePreset | null {
  if (!id) return null;
  return WIX_VISUAL_THEMES.find((t) => t.id === id) || null;
}

export function resolveVisualThemeSelection(
  choice: WixVisualThemeId | "brand_kit",
  brandKit?: BrandedAppBrandKitSummaryDTO | null,
): ResolvedBrandedAppThemeState {
  if (choice === "brand_kit") {
    return {
      themeId: "brand_kit",
      themeColor: brandKit?.primaryColor || TOKEN_HEX.neutral900,
      backgroundColor: brandKit?.backgroundColor || TOKEN_HEX.white,
      textColor: brandKit?.textColor || TOKEN_HEX.neutral900,
      headingFont: brandKit?.headingFont?.trim() || "Inter, sans-serif",
      bodyFont: brandKit?.bodyFont?.trim() || "Inter, sans-serif",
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
  };
}

export function resolveRuntimeAppThemeTokens(
  appConfig: Pick<BrandedAppConfigDTO, "theme_color" | "background_color" | "settings">,
  brandKit?: BrandedAppBrandKitSummaryDTO | null,
): ResolvedBrandedAppThemeState {
  const settings = (appConfig.settings || {}) as Record<string, any>;
  const preset = getWixVisualThemeById(settings.themeId);
  const themeColor =
    (typeof appConfig.theme_color === "string" && appConfig.theme_color.trim()) ||
    preset?.primary ||
    brandKit?.primaryColor ||
    TOKEN_HEX.neutral900;
  const backgroundColor =
    (typeof appConfig.background_color === "string" && appConfig.background_color.trim()) ||
    preset?.background ||
    brandKit?.backgroundColor ||
    TOKEN_HEX.white;
  const textColor =
    (typeof settings.textColor === "string" && settings.textColor.trim()) ||
    preset?.text ||
    brandKit?.textColor ||
    TOKEN_HEX.neutral900;
  const headingFont =
    (typeof settings.themeHeadingFont === "string" && settings.themeHeadingFont.trim()) ||
    preset?.headingFont ||
    brandKit?.headingFont?.trim() ||
    "";
  const bodyFont =
    (typeof settings.themeBodyFont === "string" && settings.themeBodyFont.trim()) ||
    preset?.bodyFont ||
    brandKit?.bodyFont?.trim() ||
    "";

  const themeId: BrandedAppThemeChoiceId =
    settings.themeId === "brand_kit"
      ? "brand_kit"
      : preset
        ? preset.id
        : "custom";

  const borderRadius =
    typeof settings.themeBorderRadius === "string" && settings.themeBorderRadius.trim()
      ? settings.themeBorderRadius.trim()
      : "0.75rem";
  const rawSurface = String(settings.themeSurfaceStyle || "clean").trim();
  const surfaceStyle: "clean" | "flat" | "elevated" =
    rawSurface === "flat" || rawSurface === "elevated" ? rawSurface : "clean";
  const faviconUrl =
    typeof settings.faviconUrl === "string" && settings.faviconUrl.trim()
      ? settings.faviconUrl.trim()
      : null;

  return {
    themeId,
    themeColor,
    backgroundColor,
    textColor,
    headingFont,
    bodyFont,
    borderRadius,
    surfaceStyle,
    faviconUrl,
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
