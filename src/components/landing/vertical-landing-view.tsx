import { Link } from "@tanstack/react-router";
import type { VerticalLandingPageDTO } from "@/lib/vertical-landing-types";
import type { VerticalSubsystemDescriptor } from "@/lib/vertical-subsystems";
import { VerticalLandingHero, buildVerticalAuthHref } from "./vertical-landing-hero";
import { VerticalLandingSections } from "./vertical-landing-sections";
import { VerticalLandingPlans } from "./vertical-landing-plans";
import { VerticalPillarShowcase } from "./vertical-product-preview";
import { FaqCleanAccordion } from "@/components/builder/blocks/FaqCleanAccordion";
import { LandingConversionBanner } from "@/components/builder/blocks/LandingConversionBanner";

export interface VerticalLandingViewProps {
  landing: VerticalLandingPageDTO;
  subsystem: VerticalSubsystemDescriptor | null;
}

export function VerticalLandingView({ landing, subsystem }: VerticalLandingViewProps) {
  const signupHref = buildVerticalAuthHref(landing, { aba: "cadastro" });
  const loginHref = buildVerticalAuthHref(landing, { aba: "login" });
  const faqs = landing.faq_items || [];

  return (
    <div className="space-y-0">
      <VerticalLandingHero landing={landing} subsystem={subsystem} />

      <VerticalPillarShowcase
        verticalId={landing.slug}
        brandName={landing.display_name}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-14">
        <VerticalLandingSections
          sections={landing.sections || []}
          defaultSignupHref={signupHref}
        />

        <VerticalLandingPlans landing={landing} />
      </div>

      {faqs.length > 0 && (
        <FaqCleanAccordion
          id="faq"
          data={{
            title: `Dúvidas sobre o ${landing.display_name}`,
            subtitle: "Perguntas frequentes sobre implantação, operação e planos.",
            variant: "soft_cards",
            items: faqs.map((faq, idx) => ({
              id: `${landing.slug}-faq-${idx}`,
              question: faq.question,
              answer: faq.answer,
            })),
          }}
        />
      )}

      <LandingConversionBanner
        id="cta-final"
        data={{
          variant: "brand_notch",
          title: `Comece sua operação no ${landing.display_name}`,
          subtitle: "Crie sua empresa agora ou acesse sua conta existente neste portal.",
          primaryCtaLabel: "Criar Acesso",
          primaryCtaHref: signupHref,
          secondaryCtaLabel: "Já tenho conta",
          secondaryCtaHref: loginHref,
        }}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>Waesy — Sistemas Verticais</span>
        <div className="flex flex-wrap items-center gap-4">
          <Link to="/sistemas" className="hover:text-foreground underline-offset-4 hover:underline">
            Todos os Sistemas
          </Link>
          <Link to="/explorer" className="hover:text-foreground underline-offset-4 hover:underline">
            Explorar Cidade
          </Link>
          <Link to="/" className="hover:text-foreground underline-offset-4 hover:underline">
            Waesy Hub
          </Link>
        </div>
      </div>
    </div>
  );
}
