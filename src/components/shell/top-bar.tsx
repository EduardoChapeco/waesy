import React from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { DEFAULT_BRAND_NAME } from "@/lib/brand";
import { LocationMasterPill } from "@/components/location/location-master-pill";
import { UtilityCluster } from "@/components/shell/utility-cluster";
import { MagnifyingGlass, List, Plus } from "@phosphor-icons/react";
import { drawerStore } from "@/lib/drawer-store";
import { openQuickCreateModal } from "@/components/shell/GlobalQuickCreateModal";
import { openWhatsAppUnifiedSearch } from "@/components/shell/WhatsAppUnifiedSearchModal";
import { WaesyHubLauncher } from "@/components/shell/waesy-hub-launcher";

export interface TopBarProps {
  session?: any;
  brandSettings?: {
    logo_url?: string | null;
    favicon_url?: string | null;
    show_logo?: boolean;
    show_name?: boolean;
    platform_name?: string;
  } | null;
}

/**
 * TopBar Canônica Waesy — Padrão Apple HIG & Silêncio Visual
 * - Desktop: Logo + Localização + Busca Inteligente com ⌘K + Cluster de Utilidades
 * - Mobile: Logo + Localização Ergonômica + Botão de Busca Direto (Touch Target 44px) + Cluster
 * - Zero vazamento de breakpoints: chips mobile redundantes erradicados (a navegação mobile pertence à MobileNav)
 */
export function TopBar({ session, brandSettings }: TopBarProps) {
  const location = useLocation();

  const platformDisplayName =
    brandSettings?.platform_name &&
    !["Waesy", "waesy", "WAESY"].includes(brandSettings.platform_name)
      ? brandSettings.platform_name
      : DEFAULT_BRAND_NAME;

  return (
    <header className="sticky top-0 z-30 w-full bg-background select-none border-b border-border pt-safe">
      <div className="px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 h-14 sm:h-16 w-full">
        {/* Lado Esquerdo: Logo + Selo Beta Silencioso + Localização */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
          {/* Botão Hambúrguer SuperApp Mobile (iFood / Noor / 99Pay Parity) */}
          <button
            type="button"
            onClick={() => drawerStore.openSuperApp()}
            aria-label="Abrir catálogo do SuperApp"
            title="Catálogo Waesy"
            className="waesy-compact-only size-11 min-h-11 min-w-11 -ml-1 rounded-lg items-center justify-center text-foreground hover:bg-muted active:bg-accent active:scale-95 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <List className="size-6" weight="bold" />
          </button>

          {/* Botão + Contextual de Criação Rápida (Desktop/Tablet — no mobile o MobileNav centraliza a criação) */}
          <button
            type="button"
            onClick={() => openQuickCreateModal(location.pathname)}
            aria-label="Criar"
            title="Criar"
            className="waesy-rail-flex size-11 min-h-11 min-w-11 rounded-lg items-center justify-center text-foreground hover:bg-muted active:bg-accent active:scale-95 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-5" weight="bold" />
          </button>
          <Link
            to="/"
            className="flex items-center gap-2 min-h-11 rounded-lg px-1 hover:opacity-90 transition-opacity shrink-0 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Ir para a página inicial"
          >
            {brandSettings?.show_logo !== false && brandSettings?.logo_url ? (
              <img
                src={brandSettings.logo_url}
                alt={platformDisplayName}
                className="h-6 sm:h-7 max-w-25 object-contain"
              />
            ) : null}
            {(brandSettings?.show_name !== false || !brandSettings?.logo_url) && (
              <span className="font-display font-semibold text-lg sm:text-xl tracking-tight text-foreground leading-none truncate max-w-28 sm:max-w-none">
                {platformDisplayName}
              </span>
            )}
          </Link>

          {/* Location Master Pill — exibido a partir de telas sm para garantir 100% de largura nativa sem transbordamento no mobile */}
          <LocationMasterPill className="hidden sm:flex max-w-36 sm:max-w-52" />
        </div>

        {/* Centro (Medium/Expanded >= 600px): Busca Global Inteligente Silenciosa */}
        <div className="waesy-rail-flex flex-1 max-w-xl mx-4">
          <Link
            to="/buscar"
            className="w-full flex items-center justify-between px-4 h-11 min-h-11 rounded-lg bg-muted hover:bg-accent text-muted-foreground hover:text-foreground text-xs font-normal transition-colors group border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex items-center gap-3 min-w-0">
              <MagnifyingGlass
                size={16}
                weight="bold"
                className="text-muted-foreground group-hover:text-foreground transition-colors shrink-0"
              />
              <span className="truncate">Buscar lugares, classificados, vagas ou serviços...</span>
            </div>
            <kbd className="hidden xl:inline-flex items-center gap-1 px-2 py-1 text-2xs font-mono font-medium text-muted-foreground bg-background rounded-md border border-border shrink-0">
              ⌘K
            </kbd>
          </Link>
        </div>

        {/* Lado Direito: Ação de Busca Rápida Mobile + UtilityCluster */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0 ml-auto">
          {/* Ação de Busca Rápida Mobile (Abre WhatsAppUnifiedSearchModal) */}
          <button
            type="button"
            onClick={() => openWhatsAppUnifiedSearch()}
            className="waesy-compact-only items-center justify-center size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Buscar"
            title="Buscar"
          >
            <MagnifyingGlass size={20} weight="bold" />
          </button>

          {/* Hub Waesy de Aplicativos Verticais */}
          <WaesyHubLauncher compact={true} />

          <UtilityCluster session={session} embedded={true} />
        </div>
      </div>
    </header>
  );
}
