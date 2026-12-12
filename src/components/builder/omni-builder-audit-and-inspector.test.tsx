import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  SITE_BUILDER_BLOCKS,
  CANONICAL_BLOCK_ALIAS_MAP,
  blockSupportsDataBinding,
  getSiteBlockByIdStrict,
  getVisibleBuilderBlocks,
  getRegistryAuditMatrix,
} from "./registry";
import { UniversalBlockInspector } from "./universal-block-inspector";
import { BlockContentFields } from "./OmniEditor";
import {
  BiolinkProfileSection,
  BiolinkActionButtonsSection,
} from "@/components/commerce/dynamic-sections/biolink-sections";
import { TestimonialsSocialProof } from "./blocks/TestimonialsSocialProof";
import { TestimonialCarousel } from "@/components/commerce/dynamic-sections/testimonial-carousel";
import { TrustBadges } from "@/components/commerce/dynamic-sections/trust-badges";
import { ReputationScoreHeader } from "@/components/commerce/dynamic-sections/reputation-score-header";
import { BuilderGlobalThemePanel } from "@/components/admin/builder/builder-global-theme-panel";
import {
  OmniPageDocumentSchema,
  createEmptyOmniPage,
  addBlockToPage,
  updateBlockInPage,
} from "@/types/omni-builder";

describe("Omni-Builder Audit Matrix, Block Consolidation & Inline Inspector", () => {
  it("atribui supportsDataBinding booleano explícito para 100% dos blocos registrados", () => {
    expect(SITE_BUILDER_BLOCKS.length).toBeGreaterThanOrEqual(100);
    for (const block of SITE_BUILDER_BLOCKS) {
      expect(
        typeof block.supportsDataBinding,
        `Bloco ${block.id} deve declarar supportsDataBinding booleano explícito`,
      ).toBe("boolean");
    }

    const matrix = getRegistryAuditMatrix();
    expect(matrix.length).toBe(SITE_BUILDER_BLOCKS.length);

    // Blocos estáticos devem ter supportsDataBinding === false
    for (const staticId of [
      "biolink_profile_header",
      "biolink_action_buttons",
      "biolink_pix_card",
      "site_header",
      "site_footer",
      "hero_minimal_split",
      "rich_text",
      "faq_clean_accordion",
      "trust_badges",
      "countdown_timer",
      "location_map_card",
    ]) {
      const def = getSiteBlockByIdStrict(staticId);
      expect(def, `Bloco ${staticId} deve existir`).toBeDefined();
      expect(blockSupportsDataBinding(def)).toBe(false);
    }

    // Blocos dinâmicos devem ter supportsDataBinding === true
    for (const dynamicId of [
      "testimonials_social_proof",
      "product_grid",
      "vitrine_product_shelf",
      "cms_collection_grid",
      "event_rail",
      "reputation_score_header",
      "reputation_timeline_feed",
      "dynamic_product_carousel",
    ]) {
      const def = getSiteBlockByIdStrict(dynamicId);
      expect(def, `Bloco ${dynamicId} deve existir`).toBeDefined();
      expect(blockSupportsDataBinding(def)).toBe(true);
    }
  });

  it("oculta a aba 'Dados' para blocos estáticos e exibe para blocos dinâmicos no UniversalBlockInspector", () => {
    const bioDef = getSiteBlockByIdStrict("biolink_profile_header")!;
    const bioHtml = renderToStaticMarkup(
      <UniversalBlockInspector
        selectedBlock={{
          id: "blk_bio",
          type: "biolink_profile_header",
          config: bioDef.defaultProps,
        }}
        blockDef={bioDef}
        onUpdateConfig={vi.fn()}
        onUpdateStyling={vi.fn()}
        onUpdateBinding={vi.fn()}
      />,
    );
    expect(bioHtml).toContain("Conteúdo");
    expect(bioHtml).toContain("Aparência");
    expect(bioHtml).toContain("Layout");
    expect(bioHtml).not.toContain("<span>Dados</span>");

    const proofDef = getSiteBlockByIdStrict("testimonials_social_proof")!;
    const proofHtml = renderToStaticMarkup(
      <UniversalBlockInspector
        selectedBlock={{
          id: "blk_proof",
          type: "testimonials_social_proof",
          config: proofDef.defaultProps,
        }}
        blockDef={proofDef}
        onUpdateConfig={vi.fn()}
        onUpdateStyling={vi.fn()}
        onUpdateBinding={vi.fn()}
      />,
    );
    expect(proofHtml).toContain("<span>Dados</span>");
  });

  it("consolida blocos duplicados no Picker mantendo retrocompatibilidade para páginas salvas", () => {
    const visibleIds = new Set(getVisibleBuilderBlocks().map((b) => b.id));
    const duplicates = [
      "testimonial_carousel",
      "info_cards",
      "reputation_badges_strip",
      "before_after_slider",
      "gallery_grid",
      "split_banner",
      "product_carousel",
      "food_menu_tabs",
    ];

    for (const dupId of duplicates) {
      expect(CANONICAL_BLOCK_ALIAS_MAP[dupId]).toBeTruthy();
      expect(visibleIds.has(dupId)).toBe(false);
      expect(getSiteBlockByIdStrict(dupId)).toBeDefined();
    }

    expect(visibleIds.has("testimonials_social_proof")).toBe(true);
    expect(visibleIds.has("trust_badges")).toBe(true);
    expect(visibleIds.has("interactive_comparison_slider")).toBe(true);
    expect(visibleIds.has("media_gallery_mosaic")).toBe(true);
    expect(visibleIds.has("hero_minimal_split")).toBe(true);
  });

  it("renderiza e expõe edição inline completa para biolink_profile_header (avatar, capa, bio, selo e redes sociais)", () => {
    const profileHtml = renderToStaticMarkup(
      <BiolinkProfileSection
        avatarUrl="https://cdn.waesy.test/avatar.png"
        coverUrl="https://cdn.waesy.test/cover.jpg"
        name="Excelência Tour"
        handle="@excelenciatour"
        bio="Viagens sob medida e excursões oficiais."
        isVerified={true}
        socialLinks={{
          instagram: "@excelenciatour",
          whatsapp: "49999990000",
          tiktok: "@excelenciatour",
          youtube: "@excelenciatour",
          website: "https://excelenciatour.com.br",
        }}
      />,
    );

    expect(profileHtml).toContain("https://cdn.waesy.test/avatar.png");
    expect(profileHtml).toContain("https://cdn.waesy.test/cover.jpg");
    expect(profileHtml).toContain("Excelência Tour");
    expect(profileHtml).toContain("@excelenciatour");
    expect(profileHtml).toContain("https://instagram.com/excelenciatour");
    expect(profileHtml).toContain("https://wa.me/5549999990000");
    expect(profileHtml).toContain("https://tiktok.com/@excelenciatour");
    expect(profileHtml).toContain("https://youtube.com/@excelenciatour");
    expect(profileHtml).toContain("https://excelenciatour.com.br");

    const editorHtml = renderToStaticMarkup(
      <BlockContentFields
        selectedBlock={{
          id: "blk_bio_1",
          type: "biolink_profile_header",
          config: getSiteBlockByIdStrict("biolink_profile_header")!.defaultProps,
        }}
        onUpdateConfig={vi.fn()}
      />,
    );
    expect(editorHtml).toContain("Avatar / Logo do Perfil");
    expect(editorHtml).toContain("Capa / Banner do Perfil");
    expect(editorHtml).toContain("Nome de Exibição");
    expect(editorHtml).toContain("@handle");
    expect(editorHtml).toContain("Selo de Perfil Verificado");
    expect(editorHtml).toContain("Ícones Sociais");
    expect(editorHtml).toContain("Instagram");
    expect(editorHtml).toContain("WhatsApp");
    expect(editorHtml).toContain("TikTok");
    expect(editorHtml).toContain("YouTube");
  });

  it("sincroniza biolink_action_buttons (title/label, subtitle/sublabel, estilo, borda e imagem de fundo)", () => {
    const page = addBlockToPage(
      createEmptyOmniPage("bio", "Bio Oficial", "tourism"),
      "biolink_action_buttons",
      getSiteBlockByIdStrict("biolink_action_buttons")!.defaultProps,
    );
    const updated = updateBlockInPage(page, page.blocks[0].id, {
      links: [
        {
          id: "b1",
          label: "Fale no WhatsApp",
          sublabel: "Resposta em 2 min",
          href: "49999991111",
          actionType: "whatsapp",
          icon: "whatsapp",
          buttonStyle: "image",
          backgroundImageUrl: "https://cdn.waesy.test/btn-bg.jpg",
          borderRadius: "pill",
          borderWidth: "2",
        },
      ],
    });

    const html = renderToStaticMarkup(
      <BiolinkActionButtonsSection links={updated.blocks[0].config.links} />,
    );
    expect(html).toContain("Fale no WhatsApp");
    expect(html).toContain("Resposta em 2 min");
    expect(html).toContain("https://wa.me/5549999991111");
    expect(html).toContain("https://cdn.waesy.test/btn-bg.jpg");
    expect(html).toContain("rounded-full");

    const fieldsHtml = renderToStaticMarkup(
      <BlockContentFields
        selectedBlock={updated.blocks[0]}
        onUpdateConfig={vi.fn()}
      />,
    );
    expect(fieldsHtml).toContain("Adicionar Link");
    expect(fieldsHtml).toContain("Imagem de Fundo do Botão");
    expect(fieldsHtml).toContain("Cor do Texto do Botão");
    expect(fieldsHtml).toContain("Cor da Borda do Botão");
  });

  it("elimina aspas vazias, letra C solta e caixas 'Sem dados' em Depoimentos, Diferenciais e Reputação", () => {
    // 1. Testimonials com itens parciais ou aliases author/content
    const testimonialsHtml = renderToStaticMarkup(
      <TestimonialsSocialProof
        id="t1"
        data={{
          title: "Avaliações Reais",
          layout: "carousel",
          testimonials: [
            { id: "r1", name: "Ana Souza", comment: "Viagem incrível!", rating: 5, verified: true },
            { id: "r2", name: "", comment: "", rating: 5, verified: false },
          ],
        }}
      />,
    );
    expect(testimonialsHtml).toContain("Ana Souza");
    expect(testimonialsHtml).toContain("Viagem incrível!");
    expect(testimonialsHtml).not.toContain('>""<');

    const carouselHtml = renderToStaticMarkup(
      <TestimonialCarousel
        title="Carrossel"
        testimonials={[
          { id: "c1", name: "Ana Lima", comment: "Atendimento nota 10", rating: 5 },
          { id: "c2", author: "", content: "Entrega super rápida", rating: 5 },
          { id: "c3", author: "", content: "" },
        ]}
      />,
    );
    expect(carouselHtml).toContain("Ana Lima");
    expect(carouselHtml).toContain("Atendimento nota 10");
    expect(carouselHtml).toContain("Entrega super rápida");
    expect(carouselHtml).not.toContain('>""<');
    expect(carouselHtml).not.toContain(">C<");

    // 2. TrustBadges aceita cards (legado info_cards) e layout list
    const trustHtml = renderToStaticMarkup(
      <TrustBadges
        layout="list"
        cards={[{ icon: "award", title: "Garantia Local", description: "Suporte em 24h" }]}
      />,
    );
    expect(trustHtml).toContain("Garantia Local");
    expect(trustHtml).toContain("Suporte em 24h");

    // 3. ReputationScoreHeader modo manual sem 'Sem dados'
    const repHtml = renderToStaticMarkup(
      <ReputationScoreHeader
        content={{
          company_name: "Excelência Tour",
          reputation_score: 9.8,
          reputation_badge: "Ótimo",
          resolved_percentage: 99,
          provenance_status: "user_reported",
        }}
      />,
    );
    expect(repHtml).toContain("9.8");
    expect(repHtml).toContain("99%");
    expect(repHtml).toContain("Auto-declarado");
    expect(repHtml).not.toContain("Sem dados");
  });

  it("persiste configurações de background por seção e background global + botão Brand Kit Oficial", () => {
    const doc = createEmptyOmniPage("landing-tour", "Pacotes 2026", "tourism");
    const withBlock = addBlockToPage(
      doc,
      "testimonials_social_proof",
      getSiteBlockByIdStrict("testimonials_social_proof")!.defaultProps,
      {
        backgroundMode: "media",
        backgroundImageUrl: "https://cdn.waesy.test/sec-bg.jpg",
        backgroundVideoUrl: "https://cdn.waesy.test/hero.mp4",
        backgroundOverlayTone: "dark",
        backgroundOverlayOpacity: 45,
        backgroundBlur: "md",
        layoutVariant: "carousel",
      },
    );
    withBlock.theme = {
      ...withBlock.theme,
      backgroundMode: "gradient",
      backgroundGradient: "linear-gradient(135deg, var(--primary) 0%, var(--background) 100%)",
      backgroundImageUrl: "https://cdn.waesy.test/global-bg.jpg",
      backgroundFixed: true,
      backgroundOverlayOpacity: 20,
    };

    const parsed = OmniPageDocumentSchema.parse(withBlock);
    expect(parsed.blocks[0].styling?.backgroundMode).toBe("media");
    expect(parsed.blocks[0].styling?.backgroundVideoUrl).toBe("https://cdn.waesy.test/hero.mp4");
    expect(parsed.blocks[0].styling?.backgroundOverlayTone).toBe("dark");
    expect(parsed.blocks[0].styling?.backgroundBlur).toBe("md");
    expect(parsed.blocks[0].styling?.layoutVariant).toBe("carousel");
    expect(parsed.theme.backgroundMode).toBe("gradient");
    expect(parsed.theme.backgroundFixed).toBe(true);

    const themePanelHtml = renderToStaticMarkup(
      <BuilderGlobalThemePanel
        theme={{
          primaryColor: parsed.theme.primaryColor,
          backgroundMode: "image",
          backgroundColor: parsed.theme.backgroundColor,
          backgroundImageUrl: "https://cdn.waesy.test/global-bg.jpg",
          backgroundFixed: true,
          textColor: parsed.theme.textColor,
          headingFont: "Inter, sans-serif",
          bodyFont: "Inter, sans-serif",
          borderRadius: "xl",
          surfaceStyle: "clean",
        }}
        onChangeTheme={vi.fn()}
        onApplyBrandKit={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(themePanelHtml).toContain("Aplicar Brand Kit Oficial");
    expect(themePanelHtml).toContain("Fundo Global da Página");
    expect(themePanelHtml).toContain("Imagem Fixa ao Rolar");
    expect(themePanelHtml).toContain("Família de Títulos");
    expect(themePanelHtml).toContain("Família de Textos (Corpo)");
  });
});
