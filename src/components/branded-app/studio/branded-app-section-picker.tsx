/**
 * branded-app-section-picker.tsx — Catálogo Visual com Miniaturas de Seções Nativas do App Próprio.
 * Zero acoplamento com OmniEditor / BuilderAddPanel3Col.
 */

import { useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import { SectionThumbnailPreview } from "@/components/branded-app/studio/section-thumbnail-preview";
import {
  BRANDED_APP_SECTION_CATEGORIES,
  getAllBrandedAppSections,
  type BrandedAppSectionMeta,
} from "@/lib/branded-app-sections-registry";
import { cn } from "@/lib/utils";
import type { BrandedAppSectionCategory, BrandedAppSectionType } from "@/types/branded-app";

export interface BrandedAppSectionPickerProps {
  onSelectSectionType: (type: BrandedAppSectionType) => void;
  onClose?: () => void;
  storeNiche?: string | null;
}

const EXCLUSIVE_SECTION_NICHES: Partial<Record<BrandedAppSectionType, string[]>> = {
  delivery_menu: ["gastronomy", "market_perishables"],
  food_menu_tabs: ["gastronomy"],
  food_menu_streamlined: ["gastronomy"],
  chef_special_banner: ["gastronomy"],
  table_order_comanda: ["gastronomy"],
  table_booking_card: ["gastronomy"],
  restaurant_hours_delivery: ["gastronomy"],
  tourism_cvc_dock: ["tourism"],
  travel_api_quoter: ["tourism"],
  corporate_travel_cta: ["tourism"],
  tourism_destinations_carousel: ["tourism"],
  tourism_quote_hero: ["tourism"],
  tourism_services_grid: ["tourism"],
  travel_hotel_slider: ["tourism"],
  travel_itinerary_timeline: ["tourism"],
  travel_package_hero: ["tourism"],
  customer_travel_portal: ["tourism"],
  featured_services: ["services", "beauty_salon", "barbershop", "aesthetics_clinic", "healthcare", "dental", "psychology", "vet_petshop", "education", "law_firm", "accounting", "automotive"],
  booking_calendar: ["services", "beauty_salon", "barbershop", "aesthetics_clinic", "healthcare", "dental", "psychology", "vet_petshop", "education", "law_firm", "accounting", "automotive", "real_estate"],
  service_pricing_table: ["services", "beauty_salon", "barbershop", "aesthetics_clinic", "healthcare", "dental", "psychology", "vet_petshop", "education", "law_firm", "accounting", "automotive"],
  specialist_team_grid: ["services", "beauty_salon", "barbershop", "aesthetics_clinic", "healthcare", "dental", "psychology", "vet_petshop", "education", "law_firm", "accounting"],
  shop_the_look_hotspots: ["retail", "fashion"],
  size_guide_table: ["retail", "fashion"],
  property_features_grid: ["real_estate", "rental"],
  classifieds_rail: ["real_estate", "automotive", "vehicles"],
  events_rail: ["events"],
  news_feed: ["news", "creator"],
  magazine_issues_rail: ["news", "creator"],
  magazine_next_issue_promo: ["news", "creator"],
  magazine_subscription_cta: ["news", "creator"],
};

function isSectionAllowedForNiche(sectionId: BrandedAppSectionType, storeNiche?: string | null): boolean {
  const allowed = EXCLUSIVE_SECTION_NICHES[sectionId];
  if (!allowed) return true;
  const norm = String(storeNiche || "").trim().toLowerCase();
  if (!norm || norm === "generic" || norm === "all") return true;
  return allowed.includes(norm);
}

export function BrandedAppSectionPicker({
  onSelectSectionType,
  onClose,
  storeNiche,
}: BrandedAppSectionPickerProps) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<BrandedAppSectionCategory | "all">("all");

  const allSections = useMemo<BrandedAppSectionMeta[]>(
    () => getAllBrandedAppSections(),
    [],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSections.filter((sec) => {
      if (!q && !isSectionAllowedForNiche(sec.id, storeNiche)) return false;
      if (category !== "all" && sec.category !== category) return false;
      if (!q) return true;
      const hay = `${sec.label} ${sec.description} ${sec.id} ${sec.category}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allSections, category, search, storeNiche]);

  return (
    <div
      data-testid="branded-app-section-picker"
      className="space-y-3 pb-4 border-b border-border/60"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-extrabold text-foreground">
          Biblioteca Visual de Seções ({filtered.length})
        </h3>
        {onClose && (
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            aria-label="Fechar catálogo de seções"
            className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </Button>
        )}
      </div>

      <div className="relative">
        <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar seção (hero, bento, preços, agenda, mapa...)"
          aria-label="Buscar seção do aplicativo"
          className="h-11 min-h-11 pl-9 rounded-xl text-xs bg-background"
        />
      </div>

      <div className="flex items-center gap-1 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className={cn(
            "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            category === "all"
              ? "border-primary bg-primary/10 text-primary"
              : "border-border bg-background text-muted-foreground hover:text-foreground",
          )}
        >
          Todas
        </button>
        {BRANDED_APP_SECTION_CATEGORIES.map((cat) => {
          const isActive = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {cat.shortLabel}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Nenhuma seção encontrada"
          description="Ajuste o filtro ou termo de busca para explorar todas as seções nativas."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-96 overflow-y-auto pr-1">
          {filtered.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => onSelectSectionType(sec.id)}
              className="group rounded-xl border border-border bg-background hover:border-primary/60 p-3 text-left flex flex-col justify-between gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <SectionThumbnailPreview type={sec.id} />
              <div className="space-y-1 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-foreground truncate">
                    {sec.label}
                  </span>
                  <Plus className="size-3.5 text-primary shrink-0" />
                </div>
                <p className="text-2xs text-muted-foreground line-clamp-2 leading-relaxed">
                  {sec.description}
                </p>
                <Badge variant="outline" className="text-2xs">
                  {sec.isEditorial ? "Editorial" : "Dados Reais"}
                </Badge>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
