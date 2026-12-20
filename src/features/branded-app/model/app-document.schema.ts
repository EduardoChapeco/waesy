/**
 * app-document.schema.ts — Contrato Canônico Único (SSOT) do AppDocument v2.
 * Zero dependências de React, DOM ou Editor. Compartilhado entre cliente e servidor (BFF).
 */

import { z } from "zod";
import {
  BRANDED_APP_LAYOUT_MODE_LIST,
  BRANDED_APP_SECTION_TYPE_LIST,
  BRANDED_APP_SOURCE_TYPE_LIST,
} from "@/lib/branded-app-sections-registry";
import { TOKEN_HEX } from "@/lib/design-tokens";
import {
  AccordionNodePropsSchema,
  CalendarPickerNodePropsSchema,
  CouponBoxNodePropsSchema,
  FormEmbedNodePropsSchema,
  KpiCardNodePropsSchema,
  MapSplitNodePropsSchema,
  RepeaterNodePropsSchema,
  TabsNodePropsSchema,
  TimelineNodePropsSchema,
} from "./app-data-bindings.schema";

export const APP_DOCUMENT_SCHEMA_VERSION = 2 as const;
export const APP_DOCUMENT_MAX_NODES = 400;
export const APP_DOCUMENT_MAX_DEPTH = 6;
export const APP_DOCUMENT_MAX_BYTES = 512 * 1024; // 512 KB

export const APP_VERTICAL_LIST = [
  "tourism",
  "commerce",
  "gastronomy",
  "services",
  "events",
  "real_estate",
  "editorial",
  "creator",
  "mobility",
  "general",
] as const;
export type AppVertical = (typeof APP_VERTICAL_LIST)[number];

export const APP_DATASET_LIST = [
  "products",
  "services",
  "bookingResources",
  "tourismItems",
  "events",
  "classifieds",
  "banners",
  "flyers",
  "jobs",
  "reviews",
  "posts",
  "stories",
  "hotOffers",
  "coupons",
  "giftCardProducts",
  "cmsCollections",
] as const;
export type AppDatasetKey = (typeof APP_DATASET_LIST)[number];

export const APP_SURFACE_STYLE_LIST = [
  "flat",
  "clean",
  "outlined",
  "elevated",
  "editorial",
  "dark_luxury",
] as const;
export type AppSurfaceStyle = (typeof APP_SURFACE_STYLE_LIST)[number];

export const APP_CHROME_VARIANT_LIST = [
  "compact",
  "cover_profile",
  "immersive_bleed",
  "discovery_greeting",
  "editorial_typo",
  "minimal_detail",
  // Onda 6
  "social_cover_actions",
  "search_vertical_tabs",
] as const;
export type AppChromeVariant = (typeof APP_CHROME_VARIANT_LIST)[number];

export const APP_BUTTON_SHAPE_LIST = ["square", "rounded", "pill", "underline"] as const;
export type AppButtonShape = (typeof APP_BUTTON_SHAPE_LIST)[number];

export const APP_BUTTON_VARIANT_LIST = ["filled", "outline", "ghost", "text"] as const;
export type AppButtonVariant = (typeof APP_BUTTON_VARIANT_LIST)[number];

export const APP_MEDIA_FIT_LIST = ["cover", "contain"] as const;
export type AppMediaFit = (typeof APP_MEDIA_FIT_LIST)[number];

export const APP_ORIENTATION_LIST = ["top", "bottom", "left", "right"] as const;
export type AppContentOrientation = (typeof APP_ORIENTATION_LIST)[number];

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export const SafeHexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, "Cor hexadecimal inválida (use #RGB ou #RRGGBB).");

const BLOCKED_INTERNAL_PREFIXES = [
  "/workspace",
  "/conta",
  "/mercado",
  "/checkout",
  "/admin",
  "/painel",
];

export function isSafeAppRuntimeUrl(raw: string): boolean {
  const clean = raw.trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("file:")
  ) {
    return false;
  }
  if (clean.startsWith("/")) {
    return !BLOCKED_INTERNAL_PREFIXES.some(
      (prefix) => lower === prefix || lower.startsWith(`${prefix}/`) || lower.startsWith(`${prefix}?`),
    );
  }
  try {
    const parsed = new URL(clean);
    if (!["https:", "http:", "mailto:", "tel:"].includes(parsed.protocol)) {
      return false;
    }
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      const host = parsed.hostname.toLowerCase();
      // Proteção SSRF básica contra redes privadas em URLs externas persistidas
      if (
        host === "localhost" ||
        host === "127.0.0.1" ||
        host === "0.0.0.0" ||
        host === "::1" ||
        host.startsWith("10.") ||
        host.startsWith("192.168.") ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
        host === "169.254.169.254"
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export const SafeRuntimeUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine(isSafeAppRuntimeUrl, "URL inválida, insegura ou aponta para rota global proibida.");

export const SafeAssetUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine((val) => {
    const lower = val.toLowerCase();
    if (lower.startsWith("data:") || lower.endsWith(".svg") || lower.includes(".svg?")) {
      return false;
    }
    return isSafeAppRuntimeUrl(val);
  }, "Asset URL inválida (data URI e SVG não são permitidos em store-assets).");

export const ALLOWED_ASSET_MIMES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/gif",
  "video/mp4",
  "video/webm",
] as const;

export const FocalPointSchema = z.object({
  x: z.number().min(0).max(100).default(50),
  y: z.number().min(0).max(100).default(50),
});
export type FocalPoint = z.infer<typeof FocalPointSchema>;

export const AppAssetMetaSchema = z.object({
  id: z.string().min(1).max(120),
  url: SafeAssetUrlSchema,
  mimeType: z.enum(ALLOWED_ASSET_MIMES).default("image/webp"),
  width: z.number().int().positive().max(12000).optional(),
  height: z.number().int().positive().max(12000).optional(),
  sizeBytes: z.number().int().nonnegative().max(25 * 1024 * 1024).optional(),
  alt: z.string().max(240).default(""),
  focalPoint: FocalPointSchema.optional(),
  fileName: z.string().max(200).optional(),
  isDecorative: z.boolean().default(false),
});
export type AppAssetMeta = z.infer<typeof AppAssetMetaSchema>;

export const AppButtonStyleConfigSchema = z.object({
  variant: z.enum(APP_BUTTON_VARIANT_LIST).default("filled"),
  shape: z.enum(APP_BUTTON_SHAPE_LIST).default("rounded"),
  backgroundColor: SafeHexColorSchema.optional(),
  textColor: SafeHexColorSchema.optional(),
  borderColor: SafeHexColorSchema.optional(),
  borderWidthPx: z.number().int().min(0).max(4).default(1),
  uppercase: z.boolean().default(false),
  iconPlacement: z.enum(["left", "right", "top", "only"]).default("left"),
});
export type AppButtonStyleConfig = z.infer<typeof AppButtonStyleConfigSchema>;

export const AppThemeConfigSchema = z.object({
  presetId: z.string().min(1).max(64).default("classic"),
  mode: z.enum(["light", "dark", "system"]).default("light"),
  surfaceStyle: z.enum(APP_SURFACE_STYLE_LIST).default("clean"),
  primaryColor: SafeHexColorSchema.default(TOKEN_HEX.neutral900),
  secondaryColor: SafeHexColorSchema.optional(),
  accentColor: SafeHexColorSchema.optional(),
  backgroundColor: SafeHexColorSchema.default(TOKEN_HEX.white),
  surfaceColor: SafeHexColorSchema.optional(),
  textColor: SafeHexColorSchema.default(TOKEN_HEX.neutral900),
  headingFont: z.string().max(120).default(""),
  bodyFont: z.string().max(120).default(""),
  borderRadius: z.enum(["0rem", "0.375rem", "0.75rem", "1rem", "1.5rem"]).default("0.75rem"),
  density: z.enum(["compact", "comfortable", "editorial"]).default("comfortable"),
  buttons: z
    .object({
      primary: AppButtonStyleConfigSchema.default({}),
      secondary: AppButtonStyleConfigSchema.default({ variant: "outline" }),
    })
    .default({}),
});
export type AppThemeConfig = z.infer<typeof AppThemeConfigSchema>;

export const AppActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("none") }),
  z.object({
    type: z.literal("navigate_screen"),
    screenId: z.string().min(1).max(80),
    params: z.record(z.string().max(200)).optional(),
  }),
  z.object({
    type: z.literal("navigate_detail"),
    entityKind: z.enum(["product", "tourism", "service", "event", "classified", "job", "post"]),
    entityId: z.string().min(1).max(120),
  }),
  z.object({ type: z.literal("go_back") }),
  z.object({
    type: z.literal("open_sheet"),
    sheetId: z.enum(["quoter", "checkout", "chat", "install", "auth", "search", "booking"]),
    prefill: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
  }),
  z.object({
    type: z.literal("invoke_capability"),
    capability: z.enum(["ota_quoter", "service_booking", "direct_chat", "client_portal", "share_app"]),
    payload: z.record(z.string().max(200)).optional(),
  }),
  z.object({
    type: z.literal("external_url"),
    url: SafeRuntimeUrlSchema,
    openInNewTab: z.boolean().default(true),
  }),
  z.object({
    type: z.literal("whatsapp"),
    phone: z.string().min(8).max(24),
    message: z.string().max(400).optional(),
  }),
  z.object({
    type: z.literal("tel"),
    phone: z.string().min(6).max(24),
  }),
  z.object({
    type: z.literal("mailto"),
    email: z.string().email().max(254),
    subject: z.string().max(160).optional(),
  }),
  z.object({
    type: z.literal("copy"),
    value: z.string().min(1).max(500),
    feedbackLabel: z.string().max(80).optional(),
  }),
  z.object({
    type: z.literal("share"),
    title: z.string().max(120).optional(),
    text: z.string().max(300).optional(),
  }),
  z.object({
    type: z.literal("filter_dataset"),
    dataset: z.enum(APP_DATASET_LIST),
    filterKey: z.string().min(1).max(60),
    filterValue: z.string().max(120),
  }),
  // ── Onda 1: 6 novas AppActions canônicas (13 → 19) ────────────────────────
  z.object({
    type: z.literal("open_form"),
    bindingId: z.string().min(1).max(120).optional(),
    formId: z.string().min(1).max(120).optional(),
    entityKind: z
      .enum(["product", "booking_service", "tourism_experience", "event", "classified", "cms_item"])
      .optional(),
    entityId: z.string().min(1).max(120).optional(),
  }),
  z.object({
    type: z.literal("add_to_cart"),
    productId: z.string().min(1).max(120),
    variantId: z.string().min(1).max(120).optional(),
    quantity: z.number().int().min(1).max(99).default(1),
  }),
  z.object({
    type: z.literal("open_qr_pass"),
    passRef: z.string().min(1).max(160),
  }),
  z.object({
    type: z.literal("toggle_privacy"),
    scope: z.enum(["financial", "commission", "all"]).default("financial"),
  }),
  z.object({
    type: z.literal("open_cms_item"),
    collectionId: z.string().min(1).max(120),
    itemId: z.string().min(1).max(160),
  }),
  z.object({
    type: z.literal("open_map_route"),
    entityKind: z
      .enum(["store", "product", "tourism", "event", "classified", "service"])
      .default("store"),
    entityId: z.string().min(1).max(120),
  }),
]);
export type AppAction = z.infer<typeof AppActionSchema>;

export const AppChromeConfigSchema = z.object({
  variant: z.enum(APP_CHROME_VARIANT_LIST).default("discovery_greeting"),
  showLogo: z.boolean().default(true),
  showStoreName: z.boolean().default(true),
  showLocation: z.boolean().default(true),
  showCover: z.boolean().default(false),
  showGreeting: z.boolean().default(true),
  greetingTemplate: z.string().max(80).default("Olá!"),
  headlineText: z.string().max(80).default("Pesquise"),
  taglineText: z.string().max(140).default(""),
  showSearchTrigger: z.boolean().default(false),
  searchPlaceholder: z.string().max(80).default("Buscar destinos, pacotes ou serviços"),
  showShareAction: z.boolean().default(true),
  showNotificationsAction: z.boolean().default(false),
  showCartAction: z.boolean().default(false),
  showAvatarAction: z.boolean().default(false),
  logoAssetId: z.string().max(120).nullable().optional(),
  coverAssetId: z.string().max(120).nullable().optional(),
  primaryCtaLabel: z.string().max(40).optional(),
  primaryCtaAction: AppActionSchema.optional(),
  secondaryCtaLabel: z.string().max(40).optional(),
  secondaryCtaAction: AppActionSchema.optional(),
  overlayOpacity: z.number().min(0).max(90).default(45),
});
export type AppChromeConfig = z.infer<typeof AppChromeConfigSchema>;

export const AppNavigationItemSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(32),
  accessibleName: z.string().max(64).optional(),
  icon: z.string().max(48).default("Home"),
  iconAssetId: z.string().max(120).nullable().optional(),
  screenId: z.string().min(1).max(80),
  enabled: z.boolean().default(true),
  order: z.number().int().min(0).max(50).default(0),
  showInBottomNav: z.boolean().default(true),
  showInTopTabs: z.boolean().default(false),
  showLabel: z.boolean().default(true),
  badgeSource: z
    .enum(["none", "cart", "notifications", "trips", "unread", "reservations"])
    .default("none"),
  requiresAuth: z.boolean().default(false),
});
export type AppNavigationItem = z.infer<typeof AppNavigationItemSchema>;

export const AppNavigationConfigSchema = z.object({
  mode: z.enum(["bottom", "top", "both", "none"]).default("bottom"),
  bottomStyle: z
    .enum([
      "floating_pill",
      "solid",
      "minimal",
      "chatgpt_dock",
      "instagram_bar",
      "center_fab",
      "glass_morphism",
      "pill_indicator",
      "split_island",
      "underline_modern",
      "vertical_notch",
      "compact_icons",
      // Onda 6
      "split_pill_with_fab",
    ])
    .default("floating_pill"),
  topStyle: z.enum(["underline", "pills"]).default("underline"),
  sticky: z.boolean().default(true),
  items: z.array(AppNavigationItemSchema).max(16).default([]),
});
export type AppNavigationConfig = z.infer<typeof AppNavigationConfigSchema>;

export const NodeStyleOverridesSchema = z.object({
  backgroundColor: SafeHexColorSchema.optional(),
  textColor: SafeHexColorSchema.optional(),
  borderColor: SafeHexColorSchema.optional(),
  borderWidth: z.enum(["0", "1", "2"]).optional(),
  borderRadius: z.enum(["none", "sm", "md", "lg", "xl", "2xl", "full"]).optional(),
  paddingX: z.enum(["0", "2", "3", "4", "6", "8"]).optional(),
  paddingY: z.enum(["0", "2", "3", "4", "6", "8"]).optional(),
  gap: z.enum(["1", "2", "3", "4", "6", "8"]).optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  surfaceVariant: z.enum(["inherit", "flat", "clean", "outlined", "elevated", "tinted"]).optional(),
  overlayOpacity: z.number().min(0).max(90).optional(),
  minHeightPx: z.number().int().min(44).max(640).optional(),
  fullWidth: z.boolean().optional(),
});
export type NodeStyleOverrides = z.infer<typeof NodeStyleOverridesSchema>;

export const NodeVisibilitySchema = z.object({
  visible: z.boolean().default(true),
  showOnMobile: z.boolean().default(true),
  showOnDesktop: z.boolean().default(true),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
  requiresAuth: z.boolean().default(false),
  cityFilter: z.string().max(80).nullable().optional(),
});
export type NodeVisibility = z.infer<typeof NodeVisibilitySchema>;

export const NodeDataBindingSchema = z.object({
  dataset: z.enum(APP_DATASET_LIST),
  sourceType: z.enum(BRANDED_APP_SOURCE_TYPE_LIST).default("all"),
  sourceId: z.string().max(120).nullable().optional(),
  limit: z.number().int().min(1).max(60).default(12),
  categoryFilter: z.string().max(80).optional(),
  sortBy: z.enum(["featured", "newest", "price_asc", "price_desc", "date_asc"]).default("featured"),
});
export type NodeDataBinding = z.infer<typeof NodeDataBindingSchema>;

const BaseVisualNodeSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().max(120).optional(),
  locked: z.boolean().default(false),
  style: NodeStyleOverridesSchema.optional(),
  visibility: NodeVisibilitySchema.optional(),
  childIds: z.array(z.string().min(1).max(100)).max(60).optional(),
});

// ─── P0: ButtonElement & ServiceTile (CVC / Uber / Wix Custom Image Support) ─

export const ButtonElementPropsSchema = z.object({
  label: z.string().max(80).default("Ação"),
  accessibleName: z.string().max(120).optional(),
  displayMode: z
    .enum(["text_only", "icon_only", "icon_text", "image_only", "image_text"])
    .default("text_only"),
  variant: z.enum(["inherit_primary", "inherit_secondary", "filled", "outline", "ghost", "text"]).default("inherit_primary"),
  shape: z.enum(["inherit", "square", "rounded", "pill", "underline"]).default("inherit"),
  iconName: z.string().max(48).optional(),
  imageAssetId: z.string().max(120).nullable().optional(),
  imageUrl: SafeAssetUrlSchema.nullable().optional(),
  imageFit: z.enum(APP_MEDIA_FIT_LIST).default("contain"),
  imageSizePx: z.number().int().min(16).max(128).default(24),
  focalPoint: FocalPointSchema.optional(),
  orientation: z.enum(APP_ORIENTATION_LIST).default("left"),
  badgeText: z.string().max(24).optional(),
  disabled: z.boolean().default(false),
  action: AppActionSchema.default({ type: "none" }),
});
export type ButtonElementProps = z.infer<typeof ButtonElementPropsSchema>;

export const ServiceTilePropsSchema = z.object({
  label: z.string().max(64).default("Serviço"),
  subtitle: z.string().max(120).optional(),
  accessibleName: z.string().max(120).optional(),
  presentation: z
    .enum([
      "image_text",
      "icon_text",
      "image_only",
      "thumbnail_card",
      "background_overlay",
      "text_only",
    ])
    .default("image_text"),
  iconName: z.string().max(48).optional(),
  imageAssetId: z.string().max(120).nullable().optional(),
  imageUrl: SafeAssetUrlSchema.nullable().optional(),
  imageFit: z.enum(APP_MEDIA_FIT_LIST).default("contain"),
  imageSize: z.enum(["sm", "md", "lg", "full"]).default("md"),
  aspectRatio: z.enum(["1/1", "4/3", "16/9", "3/4", "auto"]).default("1/1"),
  focalPoint: FocalPointSchema.optional(),
  orientation: z.enum(APP_ORIENTATION_LIST).default("top"),
  surfaceStyle: z.enum(["inherit", "soft_pill", "squircle", "flat", "outlined", "filled"]).default("squircle"),
  badgeText: z.string().max(24).optional(),
  disabled: z.boolean().default(false),
  action: AppActionSchema.default({ type: "none" }),
});
export type ServiceTileProps = z.infer<typeof ServiceTilePropsSchema>;

export const VisualNodeSchema = z.discriminatedUnion("type", [
  BaseVisualNodeSchema.extend({
    type: z.literal("section"),
    props: z.object({
      sectionType: z.enum(BRANDED_APP_SECTION_TYPE_LIST),
      title: z.string().max(140).nullable().optional(),
      subtitle: z.string().max(240).optional(),
      layoutMode: z.enum(BRANDED_APP_LAYOUT_MODE_LIST).default("carousel"),
      columnsMobile: z.number().int().min(1).max(5).default(2),
      columnsDesktop: z.number().int().min(1).max(6).default(4),
      binding: NodeDataBindingSchema.optional(),
      config: z.record(z.unknown()).default({}),
    }),
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("stack"),
    props: z.object({
      direction: z.enum(["vertical", "horizontal"]).default("vertical"),
      wrap: z.boolean().default(false),
      justify: z.enum(["start", "center", "end", "between"]).default("start"),
      itemsAlign: z.enum(["start", "center", "end", "stretch"]).default("stretch"),
    }),
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("grid"),
    props: z.object({
      columnsMobile: z.number().int().min(1).max(5).default(2),
      columnsDesktop: z.number().int().min(1).max(6).default(4),
    }),
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("rail"),
    props: z.object({
      snap: z.boolean().default(true),
      itemMinWidthPx: z.number().int().min(64).max(360).default(88),
      showScrollCue: z.boolean().default(true),
    }),
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("heading"),
    props: z.object({
      text: z.string().max(200).default("Título"),
      level: z.enum(["h1", "h2", "h3"]).default("h2"),
      emphasis: z.enum(["regular", "semibold", "bold", "black"]).default("bold"),
    }),
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("paragraph"),
    props: z.object({
      text: z.string().max(2000).default(""),
      muted: z.boolean().default(true),
    }),
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("image"),
    props: z.object({
      assetId: z.string().max(120).nullable().optional(),
      url: SafeAssetUrlSchema.nullable().optional(),
      alt: z.string().max(240).default(""),
      fit: z.enum(APP_MEDIA_FIT_LIST).default("cover"),
      aspectRatio: z.enum(["1/1", "4/3", "16/9", "21/9", "3/4", "auto"]).default("16/9"),
      focalPoint: FocalPointSchema.optional(),
      action: AppActionSchema.optional(),
    }),
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("button"),
    props: ButtonElementPropsSchema,
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("service_tile"),
    props: ServiceTilePropsSchema,
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("badge"),
    props: z.object({
      label: z.string().min(1).max(40),
      tone: z.enum(["neutral", "primary", "success", "warning", "danger"]).default("neutral"),
    }),
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("divider"),
    props: z.object({
      subtle: z.boolean().default(true),
    }),
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("spacer"),
    props: z.object({
      size: z.enum(["sm", "md", "lg", "xl"]).default("md"),
    }),
  }),
  // ── Onda 1: 9 novos VisualNodeTypes composicionais (12 → 21) ──────────────
  BaseVisualNodeSchema.extend({
    type: z.literal("repeater"),
    props: RepeaterNodePropsSchema,
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("tabs"),
    props: TabsNodePropsSchema,
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("accordion"),
    props: AccordionNodePropsSchema,
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("map_split"),
    props: MapSplitNodePropsSchema,
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("kpi_card"),
    props: KpiCardNodePropsSchema,
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("coupon_box"),
    props: CouponBoxNodePropsSchema,
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("timeline"),
    props: TimelineNodePropsSchema,
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("form_embed"),
    props: FormEmbedNodePropsSchema,
  }),
  BaseVisualNodeSchema.extend({
    type: z.literal("calendar_picker"),
    props: CalendarPickerNodePropsSchema,
  }),
]);
export type VisualNode = z.infer<typeof VisualNodeSchema>;
export type VisualNodeType = VisualNode["type"];

export const ScreenDefinitionSchema = z.object({
  id: z.string().min(1).max(80),
  slug: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9_-]+$/, "Slug de tela deve conter apenas a-z, 0-9, _ ou -."),
  title: z.string().min(1).max(64),
  kind: z.enum(["public", "authenticated", "role_gated", "system"]).default("public"),
  systemRole: z
    .enum(["none", "home", "explore", "detail", "quote", "my_trips", "portal", "profile", "about", "splash", "auth", "offline"])
    .default("none"),
  accessRoles: z.array(z.string().max(40)).max(10).default([]),
  showInNavigation: z.boolean().default(true),
  chromeOverride: AppChromeConfigSchema.partial().nullable().optional(),
  rootNodeIds: z.array(z.string().min(1).max(100)).max(80).default([]),
  dataRequirements: z.array(z.enum(APP_DATASET_LIST)).max(15).default([]),
});
export type ScreenDefinition = z.infer<typeof ScreenDefinitionSchema>;

export const AppDocumentSchema = z.object({
  schemaVersion: z.literal(APP_DOCUMENT_SCHEMA_VERSION),
  appId: z.string().min(1).max(120),
  templateId: z.string().max(80).nullable().default(null),
  vertical: z.enum(APP_VERTICAL_LIST).default("general"),
  locale: z.string().max(16).default("pt-BR"),
  currency: z.string().max(8).default("BRL"),
  timezone: z.string().max(64).default("America/Sao_Paulo"),
  theme: AppThemeConfigSchema,
  chrome: AppChromeConfigSchema,
  navigation: AppNavigationConfigSchema,
  assets: z.record(z.string().min(1).max(120), AppAssetMetaSchema).default({}),
  screens: z.array(ScreenDefinitionSchema).min(1).max(32),
  nodes: z.record(z.string().min(1).max(100), VisualNodeSchema).default({}),
});
export type AppDocument = z.infer<typeof AppDocumentSchema>;

export interface AppDocumentValidationIssue {
  code:
    | "SCHEMA_ERROR"
    | "MAX_NODES_EXCEEDED"
    | "MAX_DEPTH_EXCEEDED"
    | "MAX_BYTES_EXCEEDED"
    | "DUPLICATE_SCREEN_ID"
    | "DUPLICATE_SCREEN_SLUG"
    | "DANGLING_NODE_REF"
    | "DANGLING_SCREEN_REF"
    | "DANGLING_ASSET_REF"
    | "CYCLE_DETECTED"
    | "KEY_ID_MISMATCH"
    | "INVALID_SLOT_CHILD";
  path: string;
  message: string;
}

export interface AppDocumentValidationResult {
  valid: boolean;
  issues: AppDocumentValidationIssue[];
  byteSize: number;
  nodeCount: number;
  maxDepthObserved: number;
}

const CONTAINER_NODE_TYPES = new Set<VisualNodeType>([
  "section",
  "stack",
  "grid",
  "rail",
  "repeater",
  "tabs",
  "accordion",
]);

export function validateAppDocumentIntegrity(rawDoc: unknown): AppDocumentValidationResult {
  const parsed = AppDocumentSchema.safeParse(rawDoc);
  if (!parsed.success) {
    return {
      valid: false,
      issues: parsed.error.issues.map((i) => ({
        code: "SCHEMA_ERROR",
        path: i.path.join(".") || "$",
        message: i.message,
      })),
      byteSize: 0,
      nodeCount: 0,
      maxDepthObserved: 0,
    };
  }

  const doc = parsed.data;
  const issues: AppDocumentValidationIssue[] = [];

  const serialized = JSON.stringify(doc);
  const byteSize = new TextEncoder().encode(serialized).length;
  if (byteSize > APP_DOCUMENT_MAX_BYTES) {
    issues.push({
      code: "MAX_BYTES_EXCEEDED",
      path: "$",
      message: `Payload serializado (${byteSize} bytes) excede o limite de ${APP_DOCUMENT_MAX_BYTES} bytes.`,
    });
  }

  const nodeEntries = Object.entries(doc.nodes);
  const nodeCount = nodeEntries.length;
  if (nodeCount > APP_DOCUMENT_MAX_NODES) {
    issues.push({
      code: "MAX_NODES_EXCEEDED",
      path: "nodes",
      message: `Total de nós (${nodeCount}) excede o limite de ${APP_DOCUMENT_MAX_NODES}.`,
    });
  }

  // Unique screen IDs & slugs
  const screenIds = new Set<string>();
  const screenSlugs = new Set<string>();
  for (const screen of doc.screens) {
    if (screenIds.has(screen.id)) {
      issues.push({
        code: "DUPLICATE_SCREEN_ID",
        path: `screens.${screen.id}`,
        message: `ID de tela duplicado: "${screen.id}".`,
      });
    }
    screenIds.add(screen.id);
    if (screenSlugs.has(screen.slug)) {
      issues.push({
        code: "DUPLICATE_SCREEN_SLUG",
        path: `screens.${screen.id}.slug`,
        message: `Slug de tela duplicado: "${screen.slug}".`,
      });
    }
    screenSlugs.add(screen.slug);
  }

  // Validate navigation references
  for (const navItem of doc.navigation.items) {
    if (!screenIds.has(navItem.screenId)) {
      issues.push({
        code: "DANGLING_SCREEN_REF",
        path: `navigation.items.${navItem.id}.screenId`,
        message: `Item de navegação "${navItem.label}" aponta para tela inexistente "${navItem.screenId}".`,
      });
    }
    if (navItem.iconAssetId && !doc.assets[navItem.iconAssetId]) {
      issues.push({
        code: "DANGLING_ASSET_REF",
        path: `navigation.items.${navItem.id}.iconAssetId`,
        message: `Ícone de navegação referencia asset inexistente "${navItem.iconAssetId}".`,
      });
    }
  }

  // Validate chrome asset references
  if (doc.chrome.logoAssetId && !doc.assets[doc.chrome.logoAssetId]) {
    issues.push({
      code: "DANGLING_ASSET_REF",
      path: "chrome.logoAssetId",
      message: `Logo do chrome referencia asset inexistente "${doc.chrome.logoAssetId}".`,
    });
  }
  if (doc.chrome.coverAssetId && !doc.assets[doc.chrome.coverAssetId]) {
    issues.push({
      code: "DANGLING_ASSET_REF",
      path: "chrome.coverAssetId",
      message: `Capa do chrome referencia asset inexistente "${doc.chrome.coverAssetId}".`,
    });
  }

  // Validate node key === node.id, slot rules, asset refs, and action screen refs
  for (const [key, node] of nodeEntries) {
    if (key !== node.id) {
      issues.push({
        code: "KEY_ID_MISMATCH",
        path: `nodes.${key}`,
        message: `Chave "${key}" diverge de node.id "${node.id}".`,
      });
    }
    if (node.childIds && node.childIds.length > 0 && !CONTAINER_NODE_TYPES.has(node.type)) {
      issues.push({
        code: "INVALID_SLOT_CHILD",
        path: `nodes.${key}.childIds`,
        message: `Nó folha do tipo "${node.type}" não pode conter filhos.`,
      });
    }
    // Check asset & action refs on typed nodes
    if (node.type === "button" || node.type === "service_tile") {
      if (node.props.imageAssetId && !doc.assets[node.props.imageAssetId]) {
        issues.push({
          code: "DANGLING_ASSET_REF",
          path: `nodes.${key}.props.imageAssetId`,
          message: `Nó "${key}" referencia asset inexistente "${node.props.imageAssetId}".`,
        });
      }
      if (
        node.props.action.type === "navigate_screen" &&
        !screenIds.has(node.props.action.screenId)
      ) {
        issues.push({
          code: "DANGLING_SCREEN_REF",
          path: `nodes.${key}.props.action.screenId`,
          message: `Ação do nó "${key}" aponta para tela inexistente "${node.props.action.screenId}".`,
        });
      }
    } else if (node.type === "image") {
      if (node.props.assetId && !doc.assets[node.props.assetId]) {
        issues.push({
          code: "DANGLING_ASSET_REF",
          path: `nodes.${key}.props.assetId`,
          message: `Imagem "${key}" referencia asset inexistente "${node.props.assetId}".`,
        });
      }
      if (
        node.props.action?.type === "navigate_screen" &&
        !screenIds.has(node.props.action.screenId)
      ) {
        issues.push({
          code: "DANGLING_SCREEN_REF",
          path: `nodes.${key}.props.action.screenId`,
          message: `Ação da imagem "${key}" aponta para tela inexistente "${node.props.action.screenId}".`,
        });
      }
    }
  }

  // DFS for dangling node refs, cycles & depth limit
  let maxDepthObserved = 0;
  const dfs = (nodeId: string, pathPrefix: string, depth: number, stack: Set<string>) => {
    if (depth > maxDepthObserved) maxDepthObserved = depth;
    if (depth > APP_DOCUMENT_MAX_DEPTH) {
      issues.push({
        code: "MAX_DEPTH_EXCEEDED",
        path: pathPrefix,
        message: `Profundidade (${depth}) excede o máximo permitido (${APP_DOCUMENT_MAX_DEPTH}).`,
      });
      return;
    }
    const node = doc.nodes[nodeId];
    if (!node) {
      issues.push({
        code: "DANGLING_NODE_REF",
        path: pathPrefix,
        message: `Referência para nó inexistente "${nodeId}".`,
      });
      return;
    }
    if (stack.has(nodeId)) {
      issues.push({
        code: "CYCLE_DETECTED",
        path: pathPrefix,
        message: `Ciclo detectado envolvendo nó "${nodeId}".`,
      });
      return;
    }
    const children = node.childIds || [];
    if (children.length === 0) return;
    stack.add(nodeId);
    for (const childId of children) {
      dfs(childId, `${pathPrefix}.${childId}`, depth + 1, stack);
    }
    stack.delete(nodeId);
  };

  for (const screen of doc.screens) {
    for (const rootId of screen.rootNodeIds) {
      dfs(rootId, `screens.${screen.id}.${rootId}`, 1, new Set<string>());
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    byteSize,
    nodeCount,
    maxDepthObserved,
  };
}
