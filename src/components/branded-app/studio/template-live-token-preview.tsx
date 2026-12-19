import type React from "react";
import {
  Plane,
  Scissors,
  UtensilsCrossed,
  Ticket,
  ShoppingBag,
  Wrench,
  Building2,
  LayoutGrid,
  Calendar,
  MapPin,
  Search,
  Clock,
  ShieldCheck,
  QrCode,
  Tag,
} from "lucide-react";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";
import type { BrandedAppTemplateId } from "@/types/branded-app";

export type BrandedAppVerticalPresetId =
  | "tourism_cvc"
  | "wowbook_salons"
  | "delivery_ifood"
  | "events_sympla"
  | "ecommerce_retail"
  | "auto_workshop"
  | "real_estate"
  | "news_portal"
  | "digital_magazine"
  | "standard_catalog";

export interface BrandedAppVerticalPreset {
  id: BrandedAppVerticalPresetId;
  baseTemplateId: BrandedAppTemplateId;
  studioTemplateId: string;
  label: string;
  tag: string;
  accentHex: string;
  surfaceHex: string;
  textHex: string;
  headingFont: string;
  bodyFont: string;
  sectionsSummary: string[];
}

export const BRANDED_APP_VERTICAL_PRESETS: readonly BrandedAppVerticalPreset[] = [
  {
    id: "tourism_cvc",
    baseTemplateId: "tourism_cvc",
    studioTemplateId: "template_tourism",
    label: "Turismo & Viagens",
    tag: "Turismo / OTA",
    accentHex: TOKEN_HEX.blue600,
    surfaceHex: TOKEN_HEX.white,
    textHex: TOKEN_HEX.neutral900,
    headingFont: "Plus Jakarta Sans, sans-serif",
    bodyFont: "Inter, sans-serif",
    sectionsSummary: ["Dock Viagens", "Buscador OTA", "Pacotes"],
  },
  {
    id: "wowbook_salons",
    baseTemplateId: "services_agenda",
    studioTemplateId: "template_saas_beauty_belasis",
    label: "WowBook / Salões",
    tag: "Beleza & Agenda",
    accentHex: TOKEN_HEX.neutral900,
    surfaceHex: TOKEN_HEX.neutral50,
    textHex: TOKEN_HEX.neutral950,
    headingFont: "Playfair Display, serif",
    bodyFont: "Plus Jakarta Sans, sans-serif",
    sectionsSummary: ["Agenda", "Especialistas", "Antes & Depois"],
  },
  {
    id: "delivery_ifood",
    baseTemplateId: "delivery_ifood",
    studioTemplateId: "template_ifood_delivery_showcase",
    label: "Delivery & Cardápio",
    tag: "Gastronomia",
    accentHex: TOKEN_HEX.red600,
    surfaceHex: TOKEN_HEX.white,
    textHex: TOKEN_HEX.neutral900,
    headingFont: "Montserrat, sans-serif",
    bodyFont: "Inter, sans-serif",
    sectionsSummary: ["Cupons", "Encartes", "Cardápio"],
  },
  {
    id: "events_sympla",
    baseTemplateId: "events_sympla",
    studioTemplateId: "template_waesy_super_vitrine",
    label: "Eventos & Ingressos",
    tag: "Ingressos QR",
    accentHex: TOKEN_HEX.accentDefault,
    surfaceHex: TOKEN_HEX.white,
    textHex: TOKEN_HEX.neutral950,
    headingFont: "Space Grotesk, sans-serif",
    bodyFont: "Inter, sans-serif",
    sectionsSummary: ["Agenda", "Lotes QR", "Dúvidas"],
  },
  {
    id: "ecommerce_retail",
    baseTemplateId: "ecommerce_retail",
    studioTemplateId: "template_waesy_super_vitrine",
    label: "Loja & Varejo",
    tag: "E-commerce",
    accentHex: TOKEN_HEX.neutral900,
    surfaceHex: TOKEN_HEX.white,
    textHex: TOKEN_HEX.neutral900,
    headingFont: "Inter, sans-serif",
    bodyFont: "Inter, sans-serif",
    sectionsSummary: ["Ofertas", "Cupons", "Catálogo"],
  },
  {
    id: "auto_workshop",
    baseTemplateId: "services_agenda",
    studioTemplateId: "template_services_wellness",
    label: "Oficina & Auto",
    tag: "Manutenção",
    accentHex: TOKEN_HEX.amber600,
    surfaceHex: TOKEN_HEX.neutral50,
    textHex: TOKEN_HEX.neutral950,
    headingFont: "Space Grotesk, sans-serif",
    bodyFont: "Inter, sans-serif",
    sectionsSummary: ["Serviços", "Orçamento", "Garantias"],
  },
  {
    id: "real_estate",
    baseTemplateId: "standard_catalog",
    studioTemplateId: "template_real_estate",
    label: "Imobiliária",
    tag: "Imóveis & Visitas",
    accentHex: TOKEN_HEX.green700,
    surfaceHex: TOKEN_HEX.neutral50,
    textHex: TOKEN_HEX.neutral900,
    headingFont: "Georgia, serif",
    bodyFont: "Inter, sans-serif",
    sectionsSummary: ["Imóveis", "Estrutura", "Visitas"],
  },
  {
    id: "news_portal",
    baseTemplateId: "news_portal",
    studioTemplateId: "template_editorial_news",
    label: "Portal de Notícias",
    tag: "Jornal & Redação",
    accentHex: TOKEN_HEX.neutral900,
    surfaceHex: TOKEN_HEX.white,
    textHex: TOKEN_HEX.neutral900,
    headingFont: "Georgia, serif",
    bodyFont: "Inter, sans-serif",
    sectionsSummary: ["Breaking", "Feed", "Revista"],
  },
  {
    id: "digital_magazine",
    baseTemplateId: "digital_magazine",
    studioTemplateId: "template_editorial_news",
    label: "Revista Digital",
    tag: "Edição Mensal",
    accentHex: TOKEN_HEX.amber700,
    surfaceHex: TOKEN_HEX.neutral50,
    textHex: TOKEN_HEX.neutral900,
    headingFont: "Georgia, serif",
    bodyFont: "Georgia, serif",
    sectionsSummary: ["Capa", "Sumário", "Edições"],
  },
  {
    id: "standard_catalog",
    baseTemplateId: "standard_catalog",
    studioTemplateId: "template_waesy_super_vitrine",
    label: "Catálogo Digital",
    tag: "Universal",
    accentHex: TOKEN_HEX.neutral800,
    surfaceHex: TOKEN_HEX.white,
    textHex: TOKEN_HEX.neutral900,
    headingFont: "Inter, sans-serif",
    bodyFont: "Inter, sans-serif",
    sectionsSummary: ["Banners", "Destaques", "Catálogo"],
  },
] as const;

export function getVerticalPresetById(
  id?: string | null,
): BrandedAppVerticalPreset {
  if (id === "services_agenda") {
    return (
      BRANDED_APP_VERTICAL_PRESETS.find((p) => p.id === "wowbook_salons") ||
      BRANDED_APP_VERTICAL_PRESETS[0]
    );
  }
  return (
    BRANDED_APP_VERTICAL_PRESETS.find((p) => p.id === id) ||
    BRANDED_APP_VERTICAL_PRESETS.find((p) => p.baseTemplateId === id) ||
    BRANDED_APP_VERTICAL_PRESETS[BRANDED_APP_VERTICAL_PRESETS.length - 1]
  );
}

export interface TemplateLiveTokenPreviewProps {
  id: BrandedAppVerticalPresetId | BrandedAppTemplateId;
  selected: boolean;
  accentColor?: string | null;
  surfaceColor?: string | null;
  appName?: string | null;
}

function resolveVerticalIcon(id: BrandedAppVerticalPresetId) {
  switch (id) {
    case "tourism_cvc":
      return Plane;
    case "wowbook_salons":
      return Scissors;
    case "delivery_ifood":
      return UtensilsCrossed;
    case "events_sympla":
      return Ticket;
    case "ecommerce_retail":
      return ShoppingBag;
    case "auto_workshop":
      return Wrench;
    case "real_estate":
      return Building2;
    default:
      return LayoutGrid;
  }
}

export function TemplateLiveTokenPreview({
  id,
  selected,
  accentColor,
  surfaceColor,
  appName,
}: TemplateLiveTokenPreviewProps) {
  const preset = getVerticalPresetById(id);
  const Icon = resolveVerticalIcon(preset.id);
  const activeAccent =
    selected && accentColor && /^#[0-9a-f]{6}$/i.test(accentColor.trim())
      ? accentColor.trim()
      : preset.accentHex;
  const activeSurface =
    selected && surfaceColor && /^#[0-9a-f]{6}$/i.test(surfaceColor.trim())
      ? surfaceColor.trim()
      : preset.surfaceHex;
  const displayBrand = (appName || "").trim() || preset.label;

  return (
    <div
      aria-hidden="true"
      data-preview-preset={preset.id}
      style={
        {
          "--dyn-bg": activeSurface,
          "--dyn-bdr": activeAccent,
        } as React.CSSProperties
      }
      className={cn(
        "rounded-lg overflow-hidden border waesy-dyn-bg transition-colors",
        selected ? "waesy-dyn-bdr" : "border-border/80",
      )}
    >
      {/* Top App Header Bar */}
      <div className="px-2 py-2 border-b border-border/60 bg-card flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 min-w-0">
          <span
            style={{ "--dyn-bg": activeAccent } as React.CSSProperties}
            className="size-5 rounded-md waesy-dyn-bg text-primary-foreground flex items-center justify-center shrink-0"
          >
            <Icon className="size-3" />
          </span>
          <span className="text-2xs font-bold text-foreground truncate">
            {displayBrand}
          </span>
        </div>
        <span className="text-2xs font-mono text-muted-foreground shrink-0">
          {preset.tag}
        </span>
      </div>

      {/* Real Miniature Content By Vertical (Zero Abstract Sketch Bars) */}
      <div className="p-2 space-y-2 bg-muted/20">
        {preset.id === "tourism_cvc" && (
          <>
            <div className="flex items-center gap-1 overflow-hidden">
              {["Voos", "Hotéis", "Pacotes"].map((tab, idx) => (
                <span
                  key={tab}
                  style={
                    idx === 0
                      ? ({ "--dyn-bg": activeAccent } as React.CSSProperties)
                      : undefined
                  }
                  className={cn(
                    "px-2 py-1 rounded-full text-2xs font-semibold shrink-0",
                    idx === 0
                      ? "waesy-dyn-bg text-primary-foreground"
                      : "bg-card text-muted-foreground border border-border/60",
                  )}
                >
                  {tab}
                </span>
              ))}
            </div>
            <div className="rounded-md bg-card px-2 py-1 border border-border/60 flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground truncate">
                <Search className="size-3 shrink-0" />
                <span>Destino · Datas</span>
              </span>
              <span
                style={{ "--dyn-bg": activeAccent } as React.CSSProperties}
                className="px-2 py-1 rounded text-2xs font-bold waesy-dyn-bg text-primary-foreground shrink-0"
              >
                Cotar
              </span>
            </div>
          </>
        )}

        {preset.id === "wowbook_salons" && (
          <>
            <div className="flex items-center justify-between gap-1 text-2xs">
              <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                <Calendar className="size-3 text-primary" />
                <span>Agenda Hoje</span>
              </span>
              <span className="text-muted-foreground">3 vagas</span>
            </div>
            <div className="flex items-center gap-1">
              {["10:00", "14:30", "16:00"].map((slot, idx) => (
                <span
                  key={slot}
                  style={
                    idx === 0
                      ? ({ "--dyn-bg": activeAccent } as React.CSSProperties)
                      : undefined
                  }
                  className={cn(
                    "flex-1 py-1 rounded text-center text-2xs font-mono font-semibold",
                    idx === 0
                      ? "waesy-dyn-bg text-primary-foreground"
                      : "bg-card text-foreground border border-border/60",
                  )}
                >
                  {slot}
                </span>
              ))}
            </div>
          </>
        )}

        {preset.id === "delivery_ifood" && (
          <>
            <div className="flex items-center gap-1">
              <span
                style={{ "--dyn-bg": activeAccent } as React.CSSProperties}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-2xs font-bold waesy-dyn-bg text-primary-foreground"
              >
                <Tag className="size-3" />
                <span>Cupom</span>
              </span>
              <span className="px-2 py-1 rounded-full bg-card border border-border/60 text-2xs text-muted-foreground">
                Cardápio
              </span>
            </div>
            <div className="rounded-md bg-card px-2 py-1 border border-border/60 flex items-center justify-between gap-1">
              <span className="text-2xs font-semibold text-foreground truncate">
                Combo Especial
              </span>
              <span className="text-2xs font-mono font-bold text-primary shrink-0">
                Pedir
              </span>
            </div>
          </>
        )}

        {preset.id === "events_sympla" && (
          <>
            <div
              style={{ "--dyn-bg": activeAccent } as React.CSSProperties}
              className="rounded-md px-2 py-2 waesy-dyn-bg text-primary-foreground flex items-center justify-between gap-1"
            >
              <span className="text-2xs font-bold truncate">Lote Oficial</span>
              <QrCode className="size-3.5 shrink-0" />
            </div>
            <div className="flex items-center justify-between text-2xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Calendar className="size-3" />
                <span>Agenda</span>
              </span>
              <span className="font-semibold text-foreground">Ingresso QR</span>
            </div>
          </>
        )}

        {preset.id === "ecommerce_retail" && (
          <>
            <div className="grid grid-cols-2 gap-1">
              <div className="rounded-md bg-card px-2 py-1 border border-border/60">
                <span className="text-2xs font-semibold text-foreground block truncate">
                  Ofertas
                </span>
                <span className="text-2xs font-mono text-primary">Vitrine</span>
              </div>
              <div className="rounded-md bg-card px-2 py-1 border border-border/60">
                <span className="text-2xs font-semibold text-foreground block truncate">
                  Coleções
                </span>
                <span className="text-2xs font-mono text-muted-foreground">Sacola</span>
              </div>
            </div>
          </>
        )}

        {preset.id === "auto_workshop" && (
          <>
            <div className="rounded-md bg-card px-2 py-1 border border-border/60 flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 text-2xs font-semibold text-foreground truncate">
                <Clock className="size-3 text-primary shrink-0" />
                <span>Revisão &amp; Diagnóstico</span>
              </span>
              <ShieldCheck className="size-3.5 text-primary shrink-0" />
            </div>
            <div className="flex items-center gap-1">
              {preset.sectionsSummary.slice(0, 2).map((chip) => (
                <span
                  key={chip}
                  className="px-2 py-1 rounded bg-card border border-border/60 text-2xs text-muted-foreground"
                >
                  {chip}
                </span>
              ))}
            </div>
          </>
        )}

        {preset.id === "real_estate" && (
          <>
            <div className="rounded-md bg-card px-2 py-1 border border-border/60 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 text-2xs font-semibold text-foreground truncate">
                  <MapPin className="size-3 text-primary shrink-0" />
                  <span>Portfólio de Imóveis</span>
                </span>
              </div>
              <div className="flex items-center justify-between text-2xs text-muted-foreground">
                <span>Venda · Locação</span>
                <span className="font-semibold text-primary">Visitar</span>
              </div>
            </div>
          </>
        )}

        {preset.id === "standard_catalog" && (
          <div className="grid grid-cols-2 gap-1">
            {["Destaques", "Catálogo"].map((item) => (
              <div
                key={item}
                className="rounded-md bg-card px-2 py-2 border border-border/60 text-2xs font-semibold text-foreground truncate"
              >
                {item}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
