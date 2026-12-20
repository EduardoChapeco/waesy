import {
  BRANDED_APP_VERTICAL_PRESETS,
  TemplateLiveTokenPreview,
  type BrandedAppVerticalPresetId,
} from "@/components/branded-app/studio/template-live-token-preview";
import type { BrandedAppTemplateId } from "@/types/branded-app";

export interface BrandedAppTemplateOption {
  id: BrandedAppTemplateId;
  label: string;
  tag: string;
}

export const BRANDED_APP_TEMPLATE_OPTIONS: BrandedAppTemplateOption[] = [
  {
    id: "tourism_cvc",
    label: "Turismo & Viagens",
    tag: "Turismo / OTA",
  },
  {
    id: "delivery_ifood",
    label: "Delivery & Cardápio",
    tag: "Delivery",
  },
  {
    id: "events_sympla",
    label: "Eventos & Ingressos",
    tag: "Ingressos",
  },
  {
    id: "services_agenda",
    label: "Serviços & Agenda",
    tag: "WowBook",
  },
  {
    id: "ecommerce_retail",
    label: "Loja & Varejo",
    tag: "E-commerce",
  },
  {
    id: "news_portal",
    label: "Portal de Notícias",
    tag: "Jornal / Waesy News",
  },
  {
    id: "digital_magazine",
    label: "Revista Digital",
    tag: "Edição Mensal",
  },
  {
    id: "standard_catalog",
    label: "Catálogo Digital",
    tag: "Universal",
  },
];

export { BRANDED_APP_VERTICAL_PRESETS, TemplateLiveTokenPreview };
export type { BrandedAppVerticalPresetId };

export function TemplateWireframePreview({
  id,
  selected,
  accentColor,
  surfaceColor,
  appName,
}: {
  id: BrandedAppTemplateId | BrandedAppVerticalPresetId;
  selected: boolean;
  accentColor?: string | null;
  surfaceColor?: string | null;
  appName?: string | null;
}) {
  return (
    <TemplateLiveTokenPreview
      id={id}
      selected={selected}
      accentColor={accentColor}
      surfaceColor={surfaceColor}
      appName={appName}
    />
  );
}
