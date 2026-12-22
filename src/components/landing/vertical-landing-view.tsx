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

      <VerticalLandingSections
        sections={landing.sections || []}
        defaultSignupHref={signupHref}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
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

      <footer className="max-w-7xl mx-auto px-4 sm:px-6 py-6 border-t border-border/40 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>Waesy — Sistemas Verticais</span>
        <nav aria-label="Links institucionais e legais" className="flex flex-wrap items-center gap-4">
          <Link to="/privacidade" className="min-h-11 inline-flex items-center px-1 rounded-md hover:text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Privacidade &amp; LGPD
          </Link>
          <Link to="/termos" className="min-h-11 inline-flex items-center px-1 rounded-md hover:text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Termos de Uso
          </Link>
          <Link to="/sistemas" className="min-h-11 inline-flex items-center px-1 rounded-md hover:text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Todos os Sistemas
          </Link>
          <Link to="/explorer" className="min-h-11 inline-flex items-center px-1 rounded-md hover:text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Explorar Cidade
          </Link>
          <Link to="/" className="min-h-11 inline-flex items-center px-1 rounded-md hover:text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Waesy Hub
          </Link>
        </nav>
      </footer>
    </div>
  );
}
