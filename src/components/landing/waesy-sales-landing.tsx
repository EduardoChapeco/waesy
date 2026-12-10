import { ExternalLink } from "lucide-react";
import { WaesySalesTabs } from "./waesy-sales-tabs";
import { VerticalLandingSections } from "./vertical-landing-sections";
import { VerticalPillarShowcase, VerticalProductPreview } from "./vertical-product-preview";
import { resolveSubsystemHref, type VerticalSubsystemDescriptor } from "@/lib/vertical-subsystems";
import type { VerticalLandingPageDTO } from "@/lib/vertical-landing-types";
import { LandingConversionBanner } from "@/components/builder/blocks/LandingConversionBanner";
import { FaqCleanAccordion } from "@/components/builder/blocks/FaqCleanAccordion";
import { LandingHeroImmersive } from "@/components/builder/blocks/LandingHeroImmersive";

export interface WaesySalesLandingProps {
  subsystems: VerticalSubsystemDescriptor[];
  rootLanding?: VerticalLandingPageDTO | null;
  marketplaceProducts?: any[];
  places?: any[];
  classifieds?: any[];
  news?: any[];
}

export function WaesySalesLanding({
  subsystems,
  rootLanding,
  marketplaceProducts = [],
  places = [],
  classifieds = [],
  news = [],
}: WaesySalesLandingProps) {
  const currentHost = typeof window !== "undefined" ? window.location.hostname : "";
  const hubApps = subsystems.filter((s) => s.isActive && s.showInHub && s.id !== "waesy");
  const proSub = subsystems.find((s) => s.id === "pro");
  const proHref = proSub ? resolveSubsystemHref(proSub, currentHost) : { href: "/painel", external: false };
  const heroTitle = rootLanding?.hero_title || "Sistema Modular para Empresas e Cidades";
  const heroSubtitle =
    rootLanding?.hero_subtitle ||
    "Opere com o Waesy Pro All-in-One ou utilize nossos subsistemas especializados de forma independente — todos conectados no Hub Waesy com a mesma segurança e identidade.";
  const heroBadge = rootLanding?.badge_label || "Ecossistema Modular Waesy";
  const heroDesktopMedia = rootLanding?.hero_image_desktop_url || null;
  const heroMobileMedia = rootLanding?.hero_image_mobile_url || heroDesktopMedia;
  const heroVideoMedia = rootLanding?.hero_video_url || null;

  return (
    <div className="space-y-0">
      <div className="space-y-6 pb-6">
        <LandingHeroImmersive
          data={{
            variant: "rounded_card",
            logoUrl: rootLanding?.logo_url || "",
            brandName: rootLanding?.display_name || "Waesy",
            badgeText: heroBadge,
            title: heroTitle,
            subtitle: heroSubtitle,
            desktopImageUrl: heroDesktopMedia || "",
            mobileImageUrl: heroMobileMedia || "",
            videoUrl: heroVideoMedia || "",
            primaryCtaLabel: rootLanding?.hero_cta_label || "Começar no Waesy Pro",
            primaryCtaHref: proHref.href,
            secondaryCtaLabel: "Ver Sistemas",
            secondaryCtaHref: "/sistemas",
          }}
          fallbackVisual={<VerticalProductPreview verticalId="pro" brandName="Waesy Pro" />}
        />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground mr-2">Apps do Hub:</span>
          {hubApps.slice(0, 8).map((app) => {
            const target = resolveSubsystemHref(app, currentHost);
            return (
              <a
                key={app.id}
                href={target.href}
                target={target.external ? "_blank" : undefined}
                rel={target.external ? "noopener noreferrer" : undefined}
                className="inline-flex h-11 min-h-11 items-center gap-1 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>{app.shortName}</span>
                {target.external && <ExternalLink className="size-3 text-muted-foreground" />}
              </a>
            );
          })}
        </div>
      </div>

      <VerticalPillarShowcase verticalId="pro" brandName="Waesy Pro" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-12">
        <WaesySalesTabs
          subsystems={subsystems}
          marketplaceProducts={marketplaceProducts}
          places={places}
          classifieds={classifieds}
          news={news}
          currentHost={currentHost}
        />

        {rootLanding?.sections && rootLanding.sections.length > 0 && (
          <VerticalLandingSections
            sections={rootLanding.sections}
            defaultSignupHref="/painel?vertical=pro&aba=cadastro"
          />
        )}
      </div>

      {rootLanding?.faq_items && rootLanding.faq_items.length > 0 && (
        <FaqCleanAccordion
          id="waesy-faq"
          data={{
            title: "Perguntas Frequentes",
            subtitle: "Entenda como os sistemas e o Hub Waesy funcionam juntos.",
            variant: "soft_cards",
            items: rootLanding.faq_items.map((faq, idx) => ({
              id: `waesy-faq-${idx}`,
              question: faq.question,
              answer: faq.answer,
            })),
          }}
        />
      )}

      <LandingConversionBanner
        id="waesy-cta-final"
        data={{
          variant: "centered_pill",
          badgeText: heroBadge,
          title: "Tudo pronto para escalar sua operação?",
          subtitle: "Comece com o Waesy Pro ou escolha uma vertical dedicada no seu domínio.",
          primaryCtaLabel: rootLanding?.hero_cta_label || "Começar no Waesy Pro",
          primaryCtaHref: proHref.href,
          secondaryCtaLabel: "Explorar Cidade",
          secondaryCtaHref: "/explorer",
        }}
      />
    </div>
  );
}
