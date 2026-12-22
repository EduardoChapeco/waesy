/**
 * AppChromeHeader.tsx — 6 Variantes Estruturais Reais de Cabeçalho do App Oficial (Onda 3).
 * Cada variante possui anatomia e hierarquia própria (CVC, Wix Cover/Profile, Immersive,
 * Editorial, Compact e Minimal Detail). Clicável em modo Construtor via data-app-chrome="header".
 */

import React from "react";
import {
  ArrowLeft,
  Bell,
  MagnifyingGlass,
  MapPin,
  ShareNetwork,
  ShoppingBag,
  UserCircle,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import type {
  AppAction,
  AppAssetMeta,
  AppChromeConfig,
} from "../../model/app-document.schema";
import { resolveAssetUrlFromMap } from "../primitives/AppPrimitives";

export interface AppChromeHeaderProps {
  chrome: AppChromeConfig;
  storeName: string;
  storeCity?: string | null;
  fallbackLogoUrl?: string | null;
  fallbackCoverUrl?: string | null;
  customerFirstName?: string | null;
  cartCount?: number;
  assets: Record<string, AppAssetMeta>;
  isSelected?: boolean;
  builderMode?: boolean;
  onAction?: (action: AppAction) => void;
  onShare?: () => void;
  onOpenCart?: () => void;
  onOpenSearch?: () => void;
  onGoBack?: () => void;
}

export function AppChromeHeader({
  chrome,
  storeName,
  storeCity,
  fallbackLogoUrl,
  fallbackCoverUrl,
  customerFirstName,
  cartCount = 0,
  assets,
  isSelected = false,
  builderMode = false,
  onAction,
  onShare,
  onOpenCart,
  onOpenSearch,
  onGoBack,
}: AppChromeHeaderProps) {
  const logoResolved = resolveAssetUrlFromMap(chrome.logoAssetId, fallbackLogoUrl, assets);
  const coverResolved = resolveAssetUrlFromMap(chrome.coverAssetId, fallbackCoverUrl, assets);

  const greetingText = customerFirstName
    ? chrome.greetingTemplate.replace(/\{nome\}/gi, customerFirstName)
    : chrome.greetingTemplate.replace(/,?\s*\{nome\}/gi, "");

  const selectionClass = isSelected ? "ring-2 ring-primary ring-inset" : "";

  const renderUtilityActions = (onDarkSurface = false, includeSearchIcon = false) => (
    <div className="flex items-center gap-2 shrink-0">
      {includeSearchIcon && chrome.showSearchTrigger && (
        <button
          type="button"
          aria-label="Buscar no aplicativo"
          onClick={() => !builderMode && onOpenSearch?.()}
          className={cn(
            "size-11 min-h-11 min-w-11 rounded-full flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            onDarkSurface
              ? "bg-background/25 text-background hover:bg-background/35"
              : "bg-muted/70 text-foreground hover:bg-muted",
          )}
        >
          <MagnifyingGlass className="size-5" weight="bold" aria-hidden="true" />
        </button>
      )}
      {chrome.showNotificationsAction && (
        <button
          type="button"
          aria-label="Notificações"
          onClick={() => !builderMode && onAction?.({ type: "open_sheet", sheetId: "auth" })}
          className={cn(
            "size-11 min-h-11 min-w-11 rounded-full flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            onDarkSurface
              ? "bg-background/25 text-background hover:bg-background/35"
              : "bg-muted/70 text-foreground hover:bg-muted",
          )}
        >
          <Bell className="size-5" weight="bold" aria-hidden="true" />
        </button>
      )}
      {chrome.showShareAction && (
        <button
          type="button"
          aria-label="Compartilhar aplicativo"
          onClick={() => !builderMode && onShare?.()}
          className={cn(
            "size-11 min-h-11 min-w-11 rounded-full flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            onDarkSurface
              ? "bg-background/25 text-background hover:bg-background/35"
              : "bg-muted/70 text-foreground hover:bg-muted",
          )}
        >
          <ShareNetwork className="size-5" weight="bold" aria-hidden="true" />
        </button>
      )}
      {chrome.showCartAction && (
        <button
          type="button"
          aria-label={`Abrir sacola (${cartCount} itens)`}
          onClick={() => !builderMode && onOpenCart?.()}
          className={cn(
            "relative size-11 min-h-11 min-w-11 rounded-full flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            onDarkSurface
              ? "bg-background/25 text-background hover:bg-background/35"
              : "bg-muted/70 text-foreground hover:bg-muted",
          )}
        >
          <ShoppingBag className="size-5" weight="bold" aria-hidden="true" />
          {cartCount > 0 && (
            <span className="absolute top-1 right-1 min-w-5 h-5 px-1 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center">
              {cartCount}
            </span>
          )}
        </button>
      )}
      {chrome.showAvatarAction && (
        <button
          type="button"
          aria-label="Minha conta"
          onClick={() => !builderMode && onAction?.({ type: "open_sheet", sheetId: "auth" })}
          className={cn(
            "size-11 min-h-11 min-w-11 rounded-full flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            onDarkSurface
              ? "bg-background/25 text-background hover:bg-background/35"
              : "bg-muted/70 text-foreground hover:bg-muted",
          )}
        >
          <UserCircle className="size-5" weight="bold" aria-hidden="true" />
        </button>
      )}
    </div>
  );

  // 1. Minimal Detail (Telas de detalhe / cotação / comprovante)
  if (chrome.variant === "minimal_detail") {
    return (
      <header
        data-app-chrome="header"
        data-chrome-variant="minimal_detail"
        className={cn(
          "sticky top-0 z-20 bg-background/95 border-b border-border px-4 py-2 flex items-center justify-between gap-3",
          selectionClass,
        )}
      >
        <button
          type="button"
          aria-label="Voltar"
          onClick={() => !builderMode && onGoBack?.()}
          className="size-11 min-h-11 min-w-11 rounded-full flex items-center justify-center hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-5 text-foreground" weight="bold" aria-hidden="true" />
        </button>
        <h1 className="text-base font-bold text-foreground truncate text-center flex-1">
          {chrome.headlineText || storeName}
        </h1>
        {renderUtilityActions(false, true)}
      </header>
    );
  }

  // 2. Discovery Greeting (Padrão CVC: saudação leve + título Pesquise + busca opcional, zero caixas!)
  if (chrome.variant === "discovery_greeting") {
    return (
      <header
        data-app-chrome="header"
        data-chrome-variant="discovery_greeting"
        className={cn("bg-background px-4 pt-5 pb-3 space-y-3", selectionClass)}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            {chrome.showGreeting && (
              <p className="text-sm italic text-muted-foreground leading-snug">
                {greetingText}
              </p>
            )}
            <h1 className="text-2xl font-black tracking-tight text-foreground leading-tight break-words">
              {chrome.headlineText || "Pesquise"}
            </h1>
            {chrome.showLocation && storeCity && (
              <p className="text-xs text-muted-foreground flex items-center gap-1 pt-1">
                <MapPin className="size-3.5 text-primary shrink-0" weight="fill" aria-hidden="true" />
                <span className="truncate">{storeCity}</span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {chrome.showLogo && logoResolved.url && (
              <img
                src={logoResolved.url}
                alt={storeName}
                className="size-11 rounded-full object-cover border border-border shrink-0"
              />
            )}
            {renderUtilityActions(false)}
          </div>
        </div>

        {chrome.showSearchTrigger && (
          <button
            type="button"
            onClick={() => !builderMode && onOpenSearch?.()}
            className="w-full h-11 min-h-11 px-4 rounded-full bg-muted/70 border border-border/60 flex items-center gap-3 text-sm text-muted-foreground hover:bg-muted cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MagnifyingGlass className="size-4 shrink-0" weight="bold" aria-hidden="true" />
            <span className="truncate">{chrome.searchPlaceholder}</span>
          </button>
        )}
      </header>
    );
  }

  // 3. Cover Profile (Padrão Wix: capa full-bleed + logo quadrado sobrepondo a emenda + sheet branco + CTA)
  if (chrome.variant === "cover_profile") {
    return (
      <header
        data-app-chrome="header"
        data-chrome-variant="cover_profile"
        className={cn("bg-background", selectionClass)}
      >
        <div className="relative w-full aspect-16/9 max-h-52 bg-muted overflow-hidden">
          {coverResolved.url ? (
            <img
              src={coverResolved.url}
              alt={`Capa ${storeName}`}
              className="size-full object-cover"
            />
          ) : (
            <div className="size-full bg-primary/15" />
          )}
          <div
            aria-hidden="true"
            style={{ opacity: (chrome.overlayOpacity ?? 30) / 100 }}
            className="absolute inset-0 bg-foreground"
          />
          <div className="absolute top-3 inset-x-4 flex items-center justify-between gap-2 z-10">
            <div />
            {renderUtilityActions(true)}
          </div>
        </div>

        {/* Corpo conectado à capa com logo sobreposto (sem card solto) */}
        <div className="relative -mt-5 rounded-t-3xl bg-background px-4 pt-3 pb-4 border-b border-border/60 space-y-3">
          <div className="flex items-end justify-between gap-3">
            {chrome.showLogo && (
              <div className="-mt-10 size-16 rounded-2xl border-2 border-background bg-card overflow-hidden flex items-center justify-center shrink-0">
                {logoResolved.url ? (
                  <img
                    src={logoResolved.url}
                    alt={storeName}
                    className="size-full object-cover"
                  />
                ) : (
                  <span className="text-lg font-black text-primary">
                    {storeName.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 ml-auto">
              {chrome.secondaryCtaLabel && (
                <button
                  type="button"
                  onClick={() =>
                    !builderMode && chrome.secondaryCtaAction && onAction?.(chrome.secondaryCtaAction)
                  }
                  className="h-11 min-h-11 px-4 rounded-full border border-border bg-background text-foreground text-xs font-bold cursor-pointer hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {chrome.secondaryCtaLabel}
                </button>
              )}
              {chrome.primaryCtaLabel && (
                <button
                  type="button"
                  onClick={() =>
                    !builderMode &&
                    onAction?.(
                      chrome.primaryCtaAction || { type: "open_sheet", sheetId: "search" },
                    )
                  }
                  className="h-11 min-h-11 px-5 rounded-full bg-primary text-primary-foreground text-xs font-bold cursor-pointer hover:opacity-95 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {chrome.primaryCtaLabel}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            {chrome.showGreeting && greetingText && (
              <p className="text-xs italic text-muted-foreground leading-snug">
                {greetingText}
              </p>
            )}
            {chrome.showStoreName && (
              <h1 className="text-xl font-extrabold tracking-tight text-foreground break-words">
                {chrome.headlineText || storeName}
              </h1>
            )}
            {chrome.taglineText && (
              <p className="text-sm text-muted-foreground leading-snug break-words">
                {chrome.taglineText}
              </p>
            )}
          </div>

          {chrome.showSearchTrigger && (
            <button
              type="button"
              onClick={() => !builderMode && onOpenSearch?.()}
              className="w-full h-11 min-h-11 px-4 rounded-full bg-muted/70 border border-border/60 flex items-center gap-3 text-sm text-muted-foreground hover:bg-muted cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MagnifyingGlass className="size-4 shrink-0" weight="bold" aria-hidden="true" />
              <span className="truncate">{chrome.searchPlaceholder}</span>
            </button>
          )}
        </div>
      </header>
    );
  }

  // 4. Immersive Bleed (Capa cheia com scrim e tipografia sobre a foto)
  if (chrome.variant === "immersive_bleed") {
    return (
      <header
        data-app-chrome="header"
        data-chrome-variant="immersive_bleed"
        className={cn("relative w-full min-h-56 overflow-hidden bg-foreground", selectionClass)}
      >
        {coverResolved.url && (
          <img
            src={coverResolved.url}
            alt={`Capa ${storeName}`}
            className="absolute inset-0 size-full object-cover"
          />
        )}
        <div
          aria-hidden="true"
          style={{ opacity: Math.max(0.35, (chrome.overlayOpacity ?? 50) / 100) }}
          className="absolute inset-0 bg-foreground"
        />
        <div className="relative z-10 p-4 min-h-56 flex flex-col justify-between gap-6 text-background">
          <div className="flex items-center justify-between gap-2">
            {chrome.showLogo && logoResolved.url ? (
              <img
                src={logoResolved.url}
                alt={storeName}
                className="size-11 rounded-xl object-cover border border-background/30"
              />
            ) : (
              <span className="text-sm font-bold tracking-wide uppercase">{storeName}</span>
            )}
            {renderUtilityActions(true)}
          </div>

          <div className="space-y-2 pb-2">
            {chrome.showGreeting && greetingText && (
              <p className="text-xs italic opacity-90 leading-snug">{greetingText}</p>
            )}
            {chrome.showStoreName && (
              <h1 className="text-2xl font-black tracking-tight leading-tight break-words">
                {chrome.headlineText || storeName}
              </h1>
            )}
            {chrome.taglineText && (
              <p className="text-sm opacity-90 max-w-md leading-snug break-words">
                {chrome.taglineText}
              </p>
            )}
            {chrome.primaryCtaLabel && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() =>
                    !builderMode &&
                    onAction?.(
                      chrome.primaryCtaAction || { type: "open_sheet", sheetId: "search" },
                    )
                  }
                  className="h-11 min-h-11 px-5 rounded-full bg-primary text-primary-foreground text-sm font-bold cursor-pointer hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {chrome.primaryCtaLabel}
                </button>
              </div>
            )}
            {chrome.showSearchTrigger && (
              <button
                type="button"
                onClick={() => !builderMode && onOpenSearch?.()}
                className="w-full h-11 min-h-11 mt-2 px-4 rounded-full bg-background/90 text-foreground flex items-center gap-3 text-sm hover:bg-background cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MagnifyingGlass className="size-4 shrink-0" weight="bold" aria-hidden="true" />
                <span className="truncate">{chrome.searchPlaceholder}</span>
              </button>
            )}
          </div>
        </div>
      </header>
    );
  }

  // 5. Editorial Typo (Cabeçalho tipográfico centrado, estilo revista/boutique)
  if (chrome.variant === "editorial_typo") {
    return (
      <header
        data-app-chrome="header"
        data-chrome-variant="editorial_typo"
        className={cn(
          "bg-background px-4 py-5 border-b border-border text-center space-y-2",
          selectionClass,
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="w-11" />
          {chrome.showLogo && logoResolved.url ? (
            <img
              src={logoResolved.url}
              alt={storeName}
              className="size-12 rounded-full object-cover mx-auto border border-border"
            />
          ) : (
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              {storeCity || "Edição Oficial"}
            </span>
          )}
          {renderUtilityActions(false, true)}
        </div>
        {chrome.showGreeting && greetingText && (
          <p className="text-xs italic text-muted-foreground leading-snug">{greetingText}</p>
        )}
        {chrome.showStoreName && (
          <h1 className="text-2xl font-serif font-bold tracking-tight text-foreground break-words">
            {chrome.headlineText || storeName}
          </h1>
        )}
        {chrome.taglineText && (
          <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed break-words">
            {chrome.taglineText}
          </p>
        )}
        {chrome.primaryCtaLabel && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() =>
                !builderMode &&
                onAction?.(chrome.primaryCtaAction || { type: "open_sheet", sheetId: "search" })
              }
              className="h-11 min-h-11 px-5 rounded-full bg-primary text-primary-foreground text-xs font-bold cursor-pointer hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {chrome.primaryCtaLabel}
            </button>
          </div>
        )}
      </header>
    );
  }

  // 6. Compact (Padrão limpo sticky: logo + nome + ações)
  return (
    <header
      data-app-chrome="header"
      data-chrome-variant="compact"
      className={cn(
        "sticky top-0 z-20 bg-background/95 border-b border-border px-4 py-2 flex items-center justify-between gap-3",
        selectionClass,
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        {chrome.showLogo && (
          <div className="size-10 rounded-xl border border-border bg-muted overflow-hidden flex items-center justify-center shrink-0">
            {logoResolved.url ? (
              <img src={logoResolved.url} alt={storeName} className="size-full object-cover" />
            ) : (
              <span className="text-xs font-black text-primary">
                {storeName.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>
        )}
        <div className="min-w-0">
          {chrome.showStoreName && (
            <h1 className="text-sm font-extrabold text-foreground truncate">
              {chrome.headlineText || storeName}
            </h1>
          )}
          {chrome.showLocation && storeCity && (
            <p className="text-xs text-muted-foreground truncate">{storeCity}</p>
          )}
        </div>
      </div>
      {renderUtilityActions(false, true)}
    </header>
  );
}
