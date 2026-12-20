import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60000 });
import {
  BLOCK_DATA_BINDING_MATRIX,
  CANONICAL_BLOCK_ALIAS_MAP,
  SITE_BUILDER_BLOCKS,
  blockSupportsDataBinding,
  getRegistryAuditMatrix,
  getSiteBlockByIdStrict,
  getVisibleBuilderBlocks,
} from "./registry";
import {
  OmniBlockStylingSchema,
  OmniPageDocumentSchema,
  addBlockToPage,
  createEmptyOmniPage,
  updateBlockInPage,
} from "@/types/omni-builder";
import { TrustBadges } from "@/components/commerce/dynamic-sections/trust-badges";
import { ReputationBadgesStrip } from "@/components/commerce/dynamic-sections/reputation-badges-strip";
import { InfoCards } from "@/components/commerce/dynamic-sections/info-cards";
import { TestimonialCarousel } from "@/components/commerce/dynamic-sections/testimonial-carousel";
import { GalleryGrid } from "@/components/commerce/dynamic-sections/gallery-grid";
import { MosaicBanners } from "@/components/commerce/dynamic-sections/mosaic-banners";
import { HeroInteractiveCarousel } from "./blocks/HeroInteractiveCarousel";
import {
  BiolinkActionButtonsSection,
  BiolinkProfileSection,
} from "@/components/commerce/dynamic-sections/biolink-sections";
import { TestimonialsSocialProof } from "./blocks/TestimonialsSocialProof";
import { MediaGalleryMosaic } from "./blocks/MediaGalleryMosaic";
import { OmniPageRenderer } from "./OmniPageRenderer";
import { UniversalBlockInspector } from "./universal-block-inspector";
import { BlockContentFields } from "./OmniEditor";
import {
  blockHasMediaControls,
  getBlockMediaScopeProps,
  resolveVerifiedStoreSeals,
} from "@/lib/builder/media-styling-utils";
import { resolveBlockBoundData } from "@/lib/builder/block-data-resolver";

describe("Auditoria 100% do Registry Omni-Builder (Zero Aba Conteúdo Vazia)", () => {
  it("garante que 100% dos blocos registrados possuem defaultProps editáveis não vazios e supportsDataBinding explícito", () => {
    const matrix = getRegistryAuditMatrix();
    expect(matrix.length).toBeGreaterThanOrEqual(100);
    expect(matrix.length).toBe(SITE_BUILDER_BLOCKS.length);

    const blocksWithoutDefaultProps = matrix.filter((row) => row.defaultPropsKeys.length === 0);
    expect(blocksWithoutDefaultProps).toEqual([]);

    for (const block of SITE_BUILDER_BLOCKS) {
      expect(typeof block.supportsDataBinding).toBe("boolean");
      expect(block.id in BLOCK_DATA_BINDING_MATRIX).toBe(true);
    }
  });

  it("renderiza aba Conteúdo não-vazia no UniversalBlockInspector para 100% dos blocos registrados", () => {
    for (const block of SITE_BUILDER_BLOCKS) {
      const html = renderToStaticMarkup(
        <UniversalBlockInspector
          selectedBlock={{
            id: `blk-${block.id}`,
            type: block.id,
            config: { ...((block.defaultProps || {}) as Record<string, any>) },
            styling: {},
          }}
          blockDef={block}
          onUpdateConfig={vi.fn()}
          onUpdateStyling={vi.fn()}
          onUpdateBinding={vi.fn()}
        />,
      );
      expect(html.length, `Aba Conteúdo vazia no bloco ${block.id}`).toBeGreaterThan(200);
      expect(html).toContain("Conteúdo");
      expect(html).toContain("Layout");
      expect(html).toContain("Aparência");
      if (block.supportsDataBinding) {
        expect(html).toContain("Dados");
      } else {
        expect(html).not.toContain(">Dados<");
      }
    }
  });

  it("oculta blocos duplicados no Picker preservando resolução retroativa por alias", () => {
    const visibleIds = new Set(getVisibleBuilderBlocks().map((b) => b.id));
    for (const [legacyId, canonicalId] of Object.entries(CANONICAL_BLOCK_ALIAS_MAP)) {
      expect(visibleIds.has(legacyId)).toBe(false);
      expect(getSiteBlockByIdStrict(canonicalId)).toBeDefined();
    }

    expect(visibleIds.has("trust_badges")).toBe(true);
    expect(visibleIds.has("testimonials_social_proof")).toBe(true);
    expect(visibleIds.has("testimonial_carousel")).toBe(false);
    expect(visibleIds.has("reputation_badges_strip")).toBe(false);
    expect(visibleIds.has("info_cards")).toBe(false);
  });

  it("habilita aba Dados exclusivamente em blocos dinâmicos (supportsDataBinding)", () => {
    expect(blockSupportsDataBinding(getSiteBlockByIdStrict("trust_badges"))).toBe(false);
    expect(blockSupportsDataBinding(getSiteBlockByIdStrict("biolink_profile_header"))).toBe(false);
    expect(blockSupportsDataBinding(getSiteBlockByIdStrict("biolink_action_buttons"))).toBe(false);
    expect(blockSupportsDataBinding(getSiteBlockByIdStrict("faq_clean_accordion"))).toBe(false);
    expect(blockSupportsDataBinding(getSiteBlockByIdStrict("testimonials_social_proof"))).toBe(true);
    expect(blockSupportsDataBinding(getSiteBlockByIdStrict("product_grid"))).toBe(true);
    expect(blockSupportsDataBinding(getSiteBlockByIdStrict("vitrine_product_shelf"))).toBe(true);
    expect(blockSupportsDataBinding(getSiteBlockByIdStrict("careers_job_grid"))).toBe(true);
  });

  it("valida e persiste todos os novos campos avançados de mídia no OmniBlockStylingSchema e OmniPageDocumentSchema", () => {
    const parsedStyling = OmniBlockStylingSchema.parse({
      layoutVariant: "marquee",
      gridColumns: 5,
      mediaShape: "squircle",
      mediaObjectFit: "contain",
      mediaOpacity: 70,
      mediaMonochrome: true,
      mediaSize: "lg",
      itemBorder: false,
      itemBorderWidth: "2",
      itemBorderColor: "var(--primary)",
      itemBackgroundMode: "transparent",
    });

    expect(parsedStyling.layoutVariant).toBe("marquee");
    expect(parsedStyling.gridColumns).toBe(5);
    expect(parsedStyling.mediaShape).toBe("squircle");
    expect(parsedStyling.mediaObjectFit).toBe("contain");
    expect(parsedStyling.mediaOpacity).toBe(70);
    expect(parsedStyling.mediaMonochrome).toBe(true);
    expect(parsedStyling.mediaSize).toBe("lg");
    expect(parsedStyling.itemBorder).toBe(false);
    expect(parsedStyling.itemBackgroundMode).toBe("transparent");

    let doc = createEmptyOmniPage("selos-e-biolink", "Página Teste");
    doc = addBlockToPage(
      doc,
      "trust_badges",
      {
        title: "Certificações",
        layout: "marquee",
        desktopColumns: 5,
        showVerifiedCnpj: true,
        showVerifiedWaesy: true,
        badges: [
          {
            id: "cadastur",
            title: "Cadastur",
            alt: "Cadastur Oficial",
            imageUrl: "https://cdn.waesy.test/cadastur.png",
            href: "https://cadastur.turismo.gov.br",
          },
        ],
      },
      parsedStyling,
    );
    const blkId = doc.blocks[0].id;
    doc = updateBlockInPage(doc, blkId, { desktopColumns: 6 }, { mediaShape: "circle" });
    const validated = OmniPageDocumentSchema.parse(doc);
    expect(validated.blocks[0].styling?.mediaShape).toBe("circle");
    expect(validated.blocks[0].styling?.mediaMonochrome).toBe(true);
    expect(validated.blocks[0].config.badges[0].imageUrl).toBe("https://cdn.waesy.test/cadastur.png");
  });
});

describe("Faixa de Selos, Logos & Parceiros (Upload Real, Mídia Avançada & Anti-Fake B.33)", () => {
  it("renderiza logos enviados com link clicável e aplica recorte, fit, borda, transparência, opacidade e monocromático", () => {
    const html = renderToStaticMarkup(
      <TrustBadges
        title="Certificações Oficiais"
        layout="grid"
        desktopColumns={5}
        badges={[
          {
            id: "cadastur",
            title: "Cadastur",
            alt: "Selo Cadastur Oficial",
            imageUrl: "https://cdn.waesy.test/cadastur.png",
            href: "https://cadastur.turismo.gov.br",
            description: "Registro ministerial ativo",
          },
        ]}
        design_tokens={{
          mediaShape: "circle",
          mediaObjectFit: "contain",
          mediaOpacity: 60,
          mediaMonochrome: true,
          mediaSize: "lg",
          itemBorder: false,
          itemBackgroundMode: "transparent",
          gridColumns: 5,
        }}
      />,
    );

    expect(html).toContain("https://cdn.waesy.test/cadastur.png");
    expect(html).toContain("Selo Cadastur Oficial");
    expect(html).toContain("object-contain");
    expect(html).toContain("grayscale");
    expect(html).toContain("hover:grayscale-0");
    expect(html).toContain("opacity:0.6");
    expect(html).toContain("rounded-full");
    expect(html).toContain("size-24");
    expect(html).toContain("https://cadastur.turismo.gov.br");
    expect(html).toContain("noopener noreferrer");
    expect(html).toContain("bg-transparent");
    expect(html).toContain("border-0");
    expect(html).toContain("lg:grid-cols-5");
  });

  it("suporta variante Marquee contínua duplicando logos para rolagem infinita", () => {
    const html = renderToStaticMarkup(
      <TrustBadges
        layout="marquee"
        badges={[
          {
            id: "iata",
            title: "IATA",
            imageUrl: "https://cdn.waesy.test/iata.png",
          },
        ]}
      />,
    );

    expect(html).toContain("waesy-marquee-track");
    expect((html.match(/iata\.png/g) || []).length).toBe(2);
  });

  it("nunca inventa selos verificados quando a loja não está auditada no banco (Invariante B.33)", () => {
    expect(
      resolveVerifiedStoreSeals(
        { id: "s1", is_verified: false, cnpj_verified: false },
        { showVerifiedCnpj: true, showVerifiedWaesy: true },
      ),
    ).toEqual([]);

    const unverifiedHtml = renderToStaticMarkup(
      <TrustBadges
        badges={[]}
        showVerifiedCnpj={true}
        showVerifiedWaesy={true}
        storeData={{ id: "s1", is_verified: false, cnpj_verified: false }}
      />,
    );

    expect(unverifiedHtml).not.toContain("CNPJ Verificado");
    expect(unverifiedHtml).not.toContain("Empresa Verificada Waesy");

    const verifiedHtml = renderToStaticMarkup(
      <TrustBadges
        badges={[]}
        showVerifiedCnpj={true}
        showVerifiedWaesy={true}
        storeData={{ id: "s1", is_verified: true, cnpj_verified: true }}
      />,
    );

    expect(verifiedHtml).toContain("CNPJ Verificado");
    expect(verifiedHtml).toContain("Empresa Verificada Waesy");
  });

  it("ReputationBadgesStrip aceita logos enviados e bloqueia declarações não verificadas", () => {
    const unverifiedHtml = renderToStaticMarkup(
      <ReputationBadgesStrip
        content={{
          badges: [
            {
              title: "Selo Inventado",
              desc: "Sem prova",
              provenance_status: "user_reported",
            },
          ],
        }}
      />,
    );
    expect(unverifiedHtml).not.toContain("Selo Inventado");

    const logoHtml = renderToStaticMarkup(
      <ReputationBadgesStrip
        content={{
          badges: [
            {
              id: "cadastur-logo",
              title: "Parceiro Oficial",
              imageUrl: "https://cdn.waesy.test/parceiro.png",
            },
          ],
        }}
      />,
    );
    expect(logoHtml).toContain("https://cdn.waesy.test/parceiro.png");
    expect(logoHtml).toContain("Parceiro Oficial");
  });

  it("renderiza editor inline de Selos/Logos com + Adicionar Logo/Selo, upload, reordenação e switches auditados", () => {
    const def = getSiteBlockByIdStrict("trust_badges")!;
    const html = renderToStaticMarkup(
      <BlockContentFields
        selectedBlock={{
          id: "blk-trust",
          type: "trust_badges",
          config: { ...(def.defaultProps as Record<string, any>) },
          styling: {},
        }}
        onUpdateConfig={vi.fn()}
      />,
    );

    expect(html).toContain("Adicionar Logo/Selo");
    expect(html).toContain("CNPJ Verificado");
    expect(html).toContain("Empresa Verificada Waesy");
    expect(html).toContain("Marquee Contínuo");
    expect(html).toContain("Colunas na Grade (Desktop)");
    expect(html).toContain("Mover item 1 para cima");
  });
});

describe("Perfil BioLink, Botões & Links, Depoimentos e Galeria com Controles de Mídia", () => {
  it("Perfil BioLink persiste e renderiza recorte de avatar (Redondo, Squircle e Quadrado), capa, bio e redes", () => {
    const squircleHtml = renderToStaticMarkup(
      <BiolinkProfileSection
        name="Excelência Tour"
        handle="@excelenciatour"
        bio={"Agência oficial.\nRoteiros completos."}
        avatarUrl="https://cdn.waesy.test/logo.png"
        avatarShape="squircle"
        avatarObjectFit="contain"
        coverUrl="https://cdn.waesy.test/cover.jpg"
        isVerified={true}
        socialLinks={{
          instagram: "@excelenciatour",
          whatsapp: "49999998888",
          website: "excelenciatour.com.br",
        }}
      />,
    );

    expect(squircleHtml).toContain('data-avatar-shape="squircle"');
    expect(squircleHtml).toContain("rounded-2xl");
    expect(squircleHtml).toContain("object-contain");
    expect(squircleHtml).toContain("https://cdn.waesy.test/cover.jpg");
    expect(squircleHtml).toContain("https://instagram.com/excelenciatour");
    expect(squircleHtml).toContain("https://wa.me/5549999998888");
    expect(squircleHtml).toContain("https://excelenciatour.com.br");

    const squareHtml = renderToStaticMarkup(
      <BiolinkProfileSection
        name="Excelência Tour"
        avatarUrl="https://cdn.waesy.test/logo.png"
        avatarShape="square"
      />,
    );
    expect(squareHtml).toContain('data-avatar-shape="square"');
    expect(squareHtml).toContain("rounded-none");

    const editorHtml = renderToStaticMarkup(
      <BlockContentFields
        selectedBlock={{
          id: "blk-bio",
          type: "biolink_profile_header",
          config: { ...(getSiteBlockByIdStrict("biolink_profile_header")!.defaultProps as Record<string, any>) },
          styling: {},
        }}
        onUpdateConfig={vi.fn()}
      />,
    );
    expect(editorHtml).toContain("Formato do Avatar");
    expect(editorHtml).toContain("Redondo");
    expect(editorHtml).toContain("Cantos Suaves");
    expect(editorHtml).toContain("Quadrado");
    expect(editorHtml).toContain("Enquadramento do Avatar");
  });

  it("Botões & Links renderiza imagem de fundo, estilo, fonte, cor, borda e formato reto/pill/squircle", () => {
    const html = renderToStaticMarkup(
      <BiolinkActionButtonsSection
        links={[
          {
            id: "btn-1",
            title: "Ver Pacotes 2027",
            subtitle: "Saídas garantidas",
            url: "https://waesy.test/pacotes",
            icon: "sparkles",
            buttonStyle: "image",
            backgroundImageUrl: "https://cdn.waesy.test/btn-bg.jpg",
            fontFamily: "'Space Grotesk', sans-serif",
            textColor: "var(--primary-foreground)",
            borderColor: "var(--primary)",
            borderWidth: "2",
            borderRadius: "square",
          },
        ]}
        design_tokens={{ mediaObjectFit: "contain" }}
      />,
    );

    expect(html).toContain("Ver Pacotes 2027");
    expect(html).toContain("rounded-none");
    expect(html).toContain("btn-bg.jpg");
    expect(html).toContain("background-size:contain");
    expect(html).toContain("border-width:2px");

    const editorHtml = renderToStaticMarkup(
      <BlockContentFields
        selectedBlock={{
          id: "blk-btn",
          type: "biolink_action_buttons",
          config: { ...(getSiteBlockByIdStrict("biolink_action_buttons")!.defaultProps as Record<string, any>) },
          styling: {},
        }}
        onUpdateConfig={vi.fn()}
      />,
    );
    expect(editorHtml).toContain("Reto (Quadrado)");
    expect(editorHtml).toContain("Imagem de Fundo do Botão");
  });

  it("Depoimentos suporta Marquee, formato do avatar, monocromático, borda/fundo e avaliações reais", () => {
    const html = renderToStaticMarkup(
      <TestimonialsSocialProof
        id="dep-1"
        data={{
          title: "Clientes Reais",
          layout: "marquee",
          avatarShape: "squircle",
          testimonials: [
            {
              id: "r1",
              name: "Ana Clara",
              role: "Chapecó - SC",
              avatarUrl: "https://cdn.waesy.test/ana.jpg",
              rating: 5,
              comment: "Viagem impecável do início ao fim.",
              verified: true,
            },
          ],
        }}
        styling={{
          mediaMonochrome: true,
          mediaOpacity: 85,
          itemBorder: false,
          itemBackgroundMode: "transparent",
        }}
      />,
    );

    expect(html).toContain("waesy-marquee-track");
    expect(html).toContain("rounded-2xl");
    expect(html).toContain("grayscale");
    expect(html).toContain("opacity:0.85");
    expect(html).toContain("bg-transparent");
    expect(html).toContain("border-0");
  });

  it("MediaGalleryMosaic aplica recorte 16:9, contain, opacidade, monocromático e marquee", () => {
    const html = renderToStaticMarkup(
      <MediaGalleryMosaic
        id="gal-1"
        data={{
          title: "Galeria",
          layout: "mosaic",
          items: [
            {
              id: "g1",
              imageUrl: "https://cdn.waesy.test/foto1.jpg",
              title: "Foto 1",
            },
          ],
        }}
        styling={{
          layoutVariant: "marquee",
          mediaShape: "landscape",
          mediaObjectFit: "contain",
          mediaOpacity: 75,
          mediaMonochrome: true,
        }}
      />,
    );

    expect(html).toContain("waesy-marquee-track");
    expect(html).toContain("aspect-video");
    expect(html).toContain("object-contain");
    expect(html).toContain("grayscale");
    expect(html).toContain("opacity:0.75");
  });

  it("identifica corretamente blocos elegíveis para controles avançados de mídia", () => {
    expect(blockHasMediaControls("trust_badges")).toBe(true);
    expect(blockHasMediaControls("biolink_profile_header")).toBe(true);
    expect(blockHasMediaControls("biolink_action_buttons")).toBe(true);
    expect(blockHasMediaControls("testimonials_social_proof")).toBe(true);
    expect(blockHasMediaControls("media_gallery_mosaic")).toBe(true);
    expect(blockHasMediaControls("rich_text", { title: "Sobre", content: "Texto" })).toBe(false);
  });
});

describe("Fechamento Ponta-a-Ponta: Reviews Reais, Escopo Universal de Mídia, Aliases e BG Global Vídeo/Blur", () => {
  it("resolveBlockBoundData + OmniPageRenderer injetam avaliações reais da loja quando entity='reviews' e respeitam modo manual", () => {
    const sampleReviews = [
      {
        id: "rev-db-1",
        name: "Carlos Eduardo",
        role: "Cliente Verificado",
        comment: "Excelente suporte no embarque.",
        rating: 5,
        verified: true,
      },
    ];

    const dynamicBlock = {
      id: "blk-dep-dyn",
      type: "testimonials_social_proof",
      config: { title: "Avaliações Reais", dataSource: "store_reviews", testimonials: [] },
      dataBinding: { entity: "reviews" as const, limit: 6, sort: "recent" as const },
    };

    const resolved = resolveBlockBoundData(dynamicBlock, { reviews: sampleReviews });
    expect(resolved.reviews).toHaveLength(1);
    expect(resolved.reviews?.[0].name).toBe("Carlos Eduardo");

    const doc = {
      ...createEmptyOmniPage("depoimentos", "Depoimentos"),
      blocks: [dynamicBlock],
    };
    const dynHtml = renderToStaticMarkup(
      <OmniPageRenderer document={doc} reviews={sampleReviews} />,
    );
    expect(dynHtml).toContain("Carlos Eduardo");
    expect(dynHtml).toContain("Excelente suporte no embarque.");

    const manualDoc = {
      ...createEmptyOmniPage("depoimentos-manual", "Depoimentos Manual"),
      blocks: [
        {
          id: "blk-dep-man",
          type: "testimonials_social_proof",
          config: {
            title: "Manuais",
            dataSource: "manual",
            testimonials: [
              { id: "m1", name: "Juliana Manual", comment: "Relato manual autorizado.", rating: 5, verified: true },
            ],
          },
        },
      ],
    };
    const manHtml = renderToStaticMarkup(
      <OmniPageRenderer document={manualDoc} reviews={sampleReviews} />,
    );
    expect(manHtml).toContain("Juliana Manual");
    expect(manHtml).not.toContain("Carlos Eduardo");
  });

  it("OmniPageRenderer renderiza Background Global com Vídeo + Overlay + Blur e aplica escopo universal de mídia", () => {
    const scope = getBlockMediaScopeProps({
      mediaShape: "squircle",
      mediaObjectFit: "contain",
      mediaMonochrome: true,
      mediaOpacity: 70,
    });
    expect(scope.hasMediaScope).toBe(true);
    expect(scope.dataAttrs["data-media-shape"]).toBe("squircle");
    expect(scope.dataAttrs["data-media-fit"]).toBe("contain");
    expect(scope.dataAttrs["data-media-mono"]).toBe("true");
    expect(scope.dataAttrs["data-media-opacity"]).toBe("true");

    const doc = {
      ...createEmptyOmniPage("global-media", "Global Media"),
      theme: {
        ...createEmptyOmniPage("global-media", "Global Media").theme,
        backgroundMode: "media" as const,
        backgroundVideoUrl: "https://cdn.waesy.test/bg-loop.mp4",
        backgroundOverlayTone: "dark" as const,
        backgroundOverlayOpacity: 40,
        backgroundBlur: "md" as const,
      },
      blocks: [
        {
          id: "blk-hero",
          type: "hero_minimal_split",
          config: {
            title: "Hero com Mídia",
            subtitle: "Teste",
            imageUrl: "https://cdn.waesy.test/hero.jpg",
            primaryCta: { label: "Ver", href: "#ver" },
          },
          styling: {
            mediaShape: "landscape" as const,
            mediaObjectFit: "contain" as const,
            mediaMonochrome: true,
            mediaOpacity: 80,
          },
        },
      ],
    };

    const html = renderToStaticMarkup(<OmniPageRenderer document={doc} />);
    expect(html).toContain("https://cdn.waesy.test/bg-loop.mp4");
    expect(html).toContain('data-global-bg-overlay="true"');
    expect(html).toContain("backdrop-blur-md");
    expect(html).toContain("waesy-block-media-scope");
    expect(html).toContain('data-media-shape="landscape"');
    expect(html).toContain('data-media-mono="true"');
  });

  it("resolveVerifiedStoreSeals valida coluna soberana verified_badge_url + cnpj e rejeita ausência", () => {
    expect(
      resolveVerifiedStoreSeals(
        { id: "s1", cnpj: "12.345.678/0001-90", verified_badge_url: "" },
        { showVerifiedCnpj: true, showVerifiedWaesy: true },
      ),
    ).toEqual([]);

    const verified = resolveVerifiedStoreSeals(
      {
        id: "s1",
        cnpj: "12.345.678/0001-90",
        verified_badge_url: "https://cdn.waesy.test/verified-badge.svg",
      },
      { showVerifiedCnpj: true, showVerifiedWaesy: true },
    );
    expect(verified.map((s) => s.title)).toEqual([
      "CNPJ Verificado",
      "Empresa Verificada Waesy",
    ]);
  });

  it("aliases InfoCards e TestimonialCarousel mantêm paridade completa com Marquee, mediaGap e controles de mídia", () => {
    const infoHtml = renderToStaticMarkup(
      <InfoCards
        content={{
          layout: "marquee",
          cards: [{ id: "c1", title: "Parceiro IATA", imageUrl: "https://cdn.waesy.test/iata.png" }],
        }}
        design_tokens={{ mediaGap: "lg", mediaMonochrome: true, itemBorder: false }}
      />,
    );
    expect(infoHtml).toContain("waesy-marquee-track");
    expect(infoHtml).toContain("gap-6");
    expect(infoHtml).toContain("grayscale");
    expect(infoHtml).toContain("border-0");

    const carouselHtml = renderToStaticMarkup(
      <TestimonialCarousel
        layout="marquee"
        avatarShape="squircle"
        testimonials={[
          {
            id: "tc1",
            name: "Mariana",
            comment: "Ótimo atendimento.",
            avatarUrl: "https://cdn.waesy.test/m.jpg",
            rating: 5,
          },
        ]}
        design_tokens={{ mediaGap: "sm", mediaMonochrome: true, itemBackgroundMode: "transparent" }}
      />,
    );
    expect(carouselHtml).toContain("waesy-marquee-track");
    expect(carouselHtml).toContain("gap-2");
    expect(carouselHtml).toContain("rounded-2xl");
    expect(carouselHtml).toContain("grayscale");
    expect(carouselHtml).toContain("bg-transparent");

    const galleryHtml = renderToStaticMarkup(
      <GalleryGrid
        content={{
          title: "Galeria Legada",
          images: [{ url: "https://cdn.waesy.test/g1.jpg", alt: "Foto G1" }],
        }}
        design_tokens={{
          layoutVariant: "marquee",
          mediaShape: "landscape",
          mediaObjectFit: "contain",
          mediaMonochrome: true,
          mediaGap: "lg",
        }}
      />,
    );
    expect(galleryHtml).toContain("waesy-marquee-track");
    expect(galleryHtml).toContain("aspect-video");
    expect(galleryHtml).toContain("object-contain");
    expect(galleryHtml).toContain("grayscale");
    expect(galleryHtml).toContain("gap-6");

    const mosaicHtml = renderToStaticMarkup(
      <MosaicBanners
        content={{
          banners: [{ title: "Campanha", image_url: "https://cdn.waesy.test/b1.jpg" }],
        }}
        design_tokens={{
          layoutVariant: "marquee",
          mediaShape: "squircle",
          mediaObjectFit: "contain",
          mediaMonochrome: true,
        }}
      />,
    );
    expect(mosaicHtml).toContain("waesy-marquee-track");
    expect(mosaicHtml).toContain("rounded-2xl");
    expect(mosaicHtml).toContain("object-contain");
    expect(mosaicHtml).toContain("grayscale");

    const heroCarouselHtml = renderToStaticMarkup(
      <HeroInteractiveCarousel
        id="hc-1"
        data={{
          autoPlay: false,
          intervalSeconds: 5,
          slides: [
            {
              id: "s1",
              title: "Slide 1",
              subtitle: "Sub",
              imageUrl: "https://cdn.waesy.test/slide.jpg",
              primaryCta: { label: "Ver", href: "#ver" },
            },
          ],
        }}
        styling={{
          mediaShape: "squircle",
          mediaObjectFit: "contain",
          mediaOpacity: 75,
          mediaMonochrome: true,
          itemBorder: false,
          itemBackgroundMode: "transparent",
        }}
      />,
    );
    expect(heroCarouselHtml).toContain("rounded-2xl");
    expect(heroCarouselHtml).toContain("object-contain");
    expect(heroCarouselHtml).toContain("opacity:0.75");
    expect(heroCarouselHtml).toContain("grayscale");
    expect(heroCarouselHtml).toContain("bg-transparent");
    expect(heroCarouselHtml).toContain("border-0");
  });
});
