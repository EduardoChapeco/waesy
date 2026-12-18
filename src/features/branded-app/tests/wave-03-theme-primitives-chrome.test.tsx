import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AppThemeConfigSchema,
  type AppChromeConfig,
  type AppAssetMeta,
} from "../model/app-document.schema";
import {
  computeContrastRatio,
  resolveAppThemeTokens,
} from "../theme/theme-engine";
import { AppThemeScope, useAppThemeScope } from "../theme/AppThemeScope";
import {
  AppServiceDock,
  ButtonElementView,
  ServiceTileView,
} from "../runtime/primitives/AppPrimitives";
import { AppChromeHeader } from "../runtime/chrome/AppChromeHeader";

function PortalProbe() {
  const scope = useAppThemeScope();
  return <span data-testid="portal-probe">{scope?.resolved.cssVars["--primary"]}</span>;
}

describe("Onda 3 — Theme Engine (Root + Portais), Primitives P0 (CVC Tiles) e 6 Variantes de Chrome", () => {
  it("REQ-W3-01, REQ-W3-02 & REQ-W3-03: resolve CSS vars semânticas para light/dark/surfaceStyle, audita contraste WCAG AA e expõe escopo para Portais", () => {
    const lightTheme = AppThemeConfigSchema.parse({
      presetId: "turismo",
      mode: "light",
      surfaceStyle: "flat",
      primaryColor: "#0055FF",
      backgroundColor: "#FFFFFF",
      textColor: "#0F172A",
    });
    const resolvedLight = resolveAppThemeTokens(lightTheme);
    expect(resolvedLight.cssVars["--primary"].toUpperCase()).toBe("#0055FF");
    expect(resolvedLight.cssVars["--primary-foreground"].toUpperCase()).toBe("#FFFFFF");
    expect(resolvedLight.contrastAudit.passedAA).toBe(true);
    expect(resolvedLight.dataAttributes["data-surface-style"]).toBe("flat");

    // Dark luxury deriva background escuro real (nunca card claro acidental)
    const darkLuxury = AppThemeConfigSchema.parse({
      presetId: "luxo",
      mode: "dark",
      surfaceStyle: "dark_luxury",
      primaryColor: "#D4AF37",
      backgroundColor: "#FFFFFF",
      textColor: "#0F172A",
    });
    const resolvedDark = resolveAppThemeTokens(darkLuxury);
    expect(resolvedDark.mode).toBe("dark");
    expect(resolvedDark.cssVars["--background"]).not.toBe("#FFFFFF");
    expect(resolvedDark.cssVars["--card"]).not.toBe("#FFFFFF");
    expect(
      computeContrastRatio(resolvedDark.cssVars["--foreground"], resolvedDark.cssVars["--background"]),
    ).toBeGreaterThanOrEqual(4.5);

    // Contraste baixo reporta issue explícito sem alterar silenciosamente primaryColor
    const lowContrastTheme = AppThemeConfigSchema.parse({
      primaryColor: "#FACC15",
      backgroundColor: "#FFFFFF",
      textColor: "#0F172A",
    });
    const resolvedLow = resolveAppThemeTokens(lowContrastTheme);
    expect(resolvedLow.cssVars["--primary"]).toBe("#FACC15");
    expect(resolvedLow.contrastAudit.passedAA).toBe(false);
    expect(resolvedLow.contrastAudit.issues.some((i) => i.pair === "primary_on_background")).toBe(true);

    // AppThemeScope SSR renderiza portal-root dentro do container com CSS vars do tenant
    const html = renderToStaticMarkup(
      <AppThemeScope theme={lightTheme}>
        <PortalProbe />
      </AppThemeScope>,
    );
    expect(html).toContain('data-builder-canvas-isolated="true"');
    expect(html).toContain('data-surface-style="flat"');
    expect(html).toContain('data-app-portal-root="true"');
    expect(html).toContain("--primary:#0055FF");
    expect(html).toContain("#0055FF</span>");
  });

  it("REQ-W3-04 (P0 CVC): renderiza 5 ServiceTiles independentes com imagens próprias distintas, focalPoint e aria-label acessível", () => {
    const assets: Record<string, AppAssetMeta> = {
      a_pacotes: { id: "a_pacotes", url: "https://cdn.waesy.com.br/pacotes.png", mimeType: "image/png", alt: "Pacotes", isDecorative: false },
      a_passagens: { id: "a_passagens", url: "https://cdn.waesy.com.br/passagens.png", mimeType: "image/png", alt: "Passagens", isDecorative: false },
      a_hoteis: { id: "a_hoteis", url: "https://cdn.waesy.com.br/hoteis.png", mimeType: "image/png", alt: "Hotéis", isDecorative: false },
      a_cruzeiros: { id: "a_cruzeiros", url: "https://cdn.waesy.com.br/cruzeiros.png", mimeType: "image/png", alt: "Cruzeiros", isDecorative: false },
      a_circuitos: { id: "a_circuitos", url: "https://cdn.waesy.com.br/circuitos.png", mimeType: "image/png", alt: "Circuitos", isDecorative: false },
    };
    const items = [
      { id: "t1", label: "Pacotes", assetId: "a_pacotes", screenId: "explore_pacotes" },
      { id: "t2", label: "Passagens", assetId: "a_passagens", screenId: "explore_passagens" },
      { id: "t3", label: "Hotéis", assetId: "a_hoteis", screenId: "explore_hoteis" },
      { id: "t4", label: "Cruzeiros", assetId: "a_cruzeiros", screenId: "explore_cruzeiros" },
      { id: "t5", label: "Circuitos", assetId: "a_circuitos", screenId: "explore_circuitos" },
    ];

    const dockHtml = renderToStaticMarkup(
      <AppServiceDock layout="rail">
        {items.map((it) => (
          <ServiceTileView
            key={it.id}
            nodeId={it.id}
            assets={assets}
            props={{
              label: it.label,
              presentation: "image_text",
              imageAssetId: it.assetId,
              imageFit: "contain",
              imageSize: "md",
              aspectRatio: "1/1",
              orientation: "top",
              surfaceStyle: "squircle",
              disabled: false,
              action: { type: "navigate_screen", screenId: it.screenId },
            }}
          />
        ))}
      </AppServiceDock>,
    );

    const imgSrcs = [...dockHtml.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]);
    expect(imgSrcs).toHaveLength(5);
    expect(new Set(imgSrcs).size).toBe(5);
    expect(dockHtml).toContain("Pacotes");
    expect(dockHtml).toContain("Passagens");
    expect(dockHtml).toContain("Hotéis");
    expect(dockHtml).toContain("Cruzeiros");
    expect(dockHtml).toContain("Circuitos");

    // ButtonElement image-only tem aria-label acessível e zero aninhamento interativo
    const btnHtml = renderToStaticMarkup(
      <ButtonElementView
        nodeId="btn_custom"
        assets={assets}
        props={{
          label: "Falar agora",
          accessibleName: "Abrir atendimento",
          displayMode: "image_only",
          variant: "filled",
          shape: "pill",
          imageAssetId: "a_pacotes",
          imageFit: "contain",
          imageSizePx: 28,
          orientation: "left",
          disabled: false,
          action: { type: "open_sheet", sheetId: "chat" },
        }}
      />,
    );
    expect(btnHtml).toContain('aria-label="Abrir atendimento"');
    expect(btnHtml).toContain("https://cdn.waesy.com.br/pacotes.png");
    expect(btnHtml.match(/<button/g)?.length).toBe(1);
    expect(btnHtml).not.toContain("<a ");
  });

  it("REQ-W3-05: todas as 6 variantes estruturais de AppChromeHeader renderizam anatomias distintas e data-app-chrome=header", () => {
    const variants: AppChromeConfig["variant"][] = [
      "compact",
      "cover_profile",
      "immersive_bleed",
      "discovery_greeting",
      "editorial_typo",
      "minimal_detail",
    ];
    const htmlOutputs = new Set<string>();
    for (const variant of variants) {
      const html = renderToStaticMarkup(
        <AppChromeHeader
          storeName="Excelência Tour"
          storeCity="São Miguel do Oeste, SC"
          fallbackCoverUrl="https://cdn.waesy.com.br/cover.webp"
          fallbackLogoUrl="https://cdn.waesy.com.br/logo.png"
          assets={{}}
          chrome={{
            variant,
            showLogo: true,
            showStoreName: true,
            showLocation: true,
            showCover: true,
            showGreeting: true,
            greetingTemplate: "Olá, {nome}!",
            headlineText: variant === "discovery_greeting" ? "Pesquise" : "Excelência Tour",
            taglineText: "Viagens sob medida",
            showSearchTrigger: variant === "discovery_greeting",
            searchPlaceholder: "Buscar destino",
            showShareAction: true,
            showNotificationsAction: false,
            showCartAction: false,
            showAvatarAction: false,
            primaryCtaLabel: "Cotar Agora",
            overlayOpacity: 45,
          }}
        />,
      );
      expect(html).toContain('data-app-chrome="header"');
      expect(html).toContain(`data-chrome-variant="${variant}"`);
      htmlOutputs.add(html);
    }
    // Cada uma das 6 variantes gera uma anatomia HTML distinta
    expect(htmlOutputs.size).toBe(6);
  });
});
