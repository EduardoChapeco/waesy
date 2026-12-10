import type { VerticalLandingPageDTO } from "@/lib/vertical-landing-types";
import type { VerticalSubsystemDescriptor } from "@/lib/vertical-subsystems";
import { VerticalProductPreview } from "./vertical-product-preview";
import { LandingHeroImmersive } from "@/components/builder/blocks/LandingHeroImmersive";

export interface VerticalLandingHeroProps {
  landing: VerticalLandingPageDTO;
  subsystem: VerticalSubsystemDescriptor | null;
}

export function buildVerticalAuthHref(
  landing: VerticalLandingPageDTO,
  opts?: { aba?: "login" | "cadastro"; sku?: string; billing?: "monthly" | "annual" },
): string {
  const params = new URLSearchParams();
  params.set("vertical", landing.slug);
  if (landing.niche_id) params.set("niche", landing.niche_id);
  const resolvedSku = opts?.sku || landing.vertical_sku;
  if (resolvedSku) params.set("sku", resolvedSku);
  if (opts?.billing) params.set("billing", opts.billing);
  if (opts?.aba) params.set("aba", opts.aba);
  return `/painel?${params.toString()}`;
}

export function VerticalLandingHero({ landing, subsystem }: VerticalLandingHeroProps) {
  const isPublicApp = subsystem?.category === "public_app";
  const signupHref = buildVerticalAuthHref(landing, { aba: "cadastro" });
  const loginHref = buildVerticalAuthHref(landing, { aba: "login" });
  const desktopMedia = landing.hero_image_desktop_url || landing.login_split_image_url || null;
  const mobileMedia = landing.hero_image_mobile_url || desktopMedia;
  const primaryHref = isPublicApp && subsystem?.targetPath ? subsystem.targetPath : signupHref;

  return (
    <div className="space-y-0">
      <LandingHeroImmersive
        data={{
          variant: "full_bleed_wave",
          logoUrl: landing.logo_url || "",
          brandName: landing.display_name,
          badgeText: landing.badge_label || subsystem?.shortName || landing.display_name,
          title: landing.hero_title,
          subtitle: landing.hero_subtitle,
          desktopImageUrl: desktopMedia || "",
          mobileImageUrl: mobileMedia || "",
          videoUrl: landing.hero_video_url || "",
          primaryCtaLabel: landing.hero_cta_label,
          primaryCtaHref: primaryHref,
          secondaryCtaLabel: landing.hero_cta_secondary_label || "Entrar",
          secondaryCtaHref: loginHref,
          topActionLabel: "Ver Planos",
          topActionHref: "#planos",
        }}
        fallbackVisual={
          <VerticalProductPreview
            verticalId={landing.slug}
            brandName={landing.display_name}
          />
        }
      />
      {landing.metrics_items.length > 0 && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
          <div className="border-y border-border/60 py-6 grid grid-cols-1 sm:grid-cols-3 gap-6">
            {landing.metrics_items.map((metric, idx) => (
              <div key={idx} className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">{metric.label}</p>
                <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-foreground">
                  {metric.value}
                </p>
                {metric.detail && <p className="text-xs text-muted-foreground">{metric.detail}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
