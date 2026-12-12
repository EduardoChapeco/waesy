import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BuilderViewportProvider } from "@/design-system/vitrine/viewport-context";
import { CANONICAL_BUILDER_BLOCK_IDS } from "@/types/omni-builder";
import { getSiteBlockByIdStrict } from "@/components/builder/registry";
import { getTemplateById } from "@/lib/builder/omni-templates";
import { LandingHeroImmersive } from "./LandingHeroImmersive";
import { LandingSplitHighlightStack } from "./LandingSplitHighlightStack";
import { LandingWaveDualCards } from "./LandingWaveDualCards";
import { LandingProcessTimeline } from "./LandingProcessTimeline";
import { LandingPlatformTabsShowcase } from "./LandingPlatformTabsShowcase";
import { LandingIntroCarouselSplit } from "./LandingIntroCarouselSplit";
import { LandingChecklistIllustration } from "./LandingChecklistIllustration";
import { LandingConversionBanner } from "./LandingConversionBanner";
import { LandingInlineStatement } from "./LandingInlineStatement";
import { LandingAlertModal } from "./LandingAlertModal";
import { VerticalLandingSections } from "@/components/landing/vertical-landing-sections";

describe("Blocos Canônicos de Landing (ML + Weasy Clean, Bidirecionais & Zero Hardcode)", () => {
  it("registra todos os 10 novos blocos no Omni-Builder e resolve os 2 templates clonáveis", () => {
    const newIds = [
      "landing_hero_immersive",
      "landing_split_highlight_stack",
      "landing_wave_dual_cards",
      "landing_process_timeline",
      "landing_platform_tabs",
      "landing_intro_carousel",
      "landing_checklist_illustration",
      "landing_conversion_banner",
      "landing_inline_statement",
      "landing_alert_modal",
    ] as const;

    for (const id of newIds) {
      expect(CANONICAL_BUILDER_BLOCK_IDS).toContain(id);
      const def = getSiteBlockByIdStrict(id);
      expect(def).toBeDefined();
      expect(def?.id).toBe(id);
    }

    expect(getTemplateById("template_landing_ml_partner")?.blocks.length).toBeGreaterThanOrEqual(6);
    expect(getTemplateById("template_landing_weasy_saas")?.blocks.length).toBeGreaterThanOrEqual(6);
  });

  it("renderiza em modo Desktop e Mobile sem injetar imagens falsas quando mídia é nula", () => {
    for (const mode of ["desktop", "mobile"] as const) {
      const html = renderToStaticMarkup(
        <BuilderViewportProvider viewport={mode}>
          <LandingHeroImmersive
            data={{
              variant: "full_bleed_wave",
              brandName: "Waesy Teste",
              title: "Título Real",
              subtitle: "Subtítulo Real",
              logoUrl: null,
              desktopImageUrl: null,
              mobileImageUrl: null,
              primaryCtaLabel: "Começar",
              primaryCtaHref: "#contato",
            }}
          />
          <LandingSplitHighlightStack
            data={{
              title: "Como funciona",
              highlightTitle: "Cresça agora",
              items: [{ title: "Passo 1", description: "Detalhe", imageUrl: null }],
            }}
          />
          <LandingWaveDualCards
            data={{
              title: "Opções",
              cards: [
                { title: "Loja", description: "Física", imageUrl: null },
                { title: "Delivery", description: "Online", imageUrl: null },
              ],
            }}
          />
          <LandingProcessTimeline
            data={{
              title: "Processo",
              steps: [
                { title: "Etapa 1", description: "Inicio", imageUrl: null },
                { title: "Etapa 2", description: "Fim", imageUrl: null },
              ],
            }}
          />
          <LandingPlatformTabsShowcase
            data={{
              title: "Plataforma",
              tabs: [{ label: "Aba 1", title: "Título Aba", highlights: ["Item A"] }],
            }}
          />
          <LandingIntroCarouselSplit
            data={{
              title: "Carrossel",
              slides: [{ title: "Slide 1", description: "Desc 1", imageUrl: null }],
            }}
          />
          <LandingChecklistIllustration
            data={{
              title: "Requisitos",
              items: [{ title: "CNPJ ativo", imageUrl: null }],
              illustrationUrl: null,
            }}
          />
          <LandingConversionBanner
            data={{
              title: "Pronto?",
              primaryCtaLabel: "Ir",
              primaryCtaHref: "#contato",
            }}
          />
          <LandingInlineStatement
            data={{
              segments: [{ text: "Para vender mais", imageUrl: "" }],
              ctaLabel: "Conhecer",
              ctaHref: "#contato",
            }}
          />
          <LandingAlertModal
            isEditing
            data={{
              enabled: true,
              title: "Aviso Importante",
              items: [{ title: "Canal oficial", imageUrl: "" }],
            }}
          />
        </BuilderViewportProvider>,
      );

      expect(html).toContain("Título Real");
      expect(html).toContain("Como funciona");
      expect(html).toContain("Waesy Teste");
      expect(html).not.toContain("unsplash.com");
      expect(html).not.toContain("pexels.com");
      expect(html).not.toContain("<img");
    }
  });

  it("roteia seções CMS de VerticalLandingSections para os novos layouts canônicos", () => {
    const html = renderToStaticMarkup(
      <BuilderViewportProvider viewport="desktop">
        <VerticalLandingSections
          defaultSignupHref="/painel"
          sections={[
            {
              id: "s1",
              landing_slug: "turis",
              section_type: "feature_split",
              layout_variant: "bento",
              title: "Como funciona o Turis",
              body: "Operação completa",
              items_json: [{ title: "Roteiros", description: "Dia a dia" }],
              sort_order: 1,
              is_active: true,
            },
            {
              id: "s2",
              landing_slug: "turis",
              section_type: "workflow_steps",
              layout_variant: "banner_wide",
              title: "Etapas",
              items_json: [{ title: "Cadastro", description: "Rápido" }],
              sort_order: 2,
              is_active: true,
            },
          ]}
        />
      </BuilderViewportProvider>,
    );

    expect(html).toContain("Como funciona o Turis");
    expect(html).toContain("Operação completa");
    expect(html).toContain("Etapas");
  });
});
