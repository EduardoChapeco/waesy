import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ExternalLink, Loader2, ShieldCheck, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { collectClientAttribution, type ClientAttributionSnapshot } from "@/lib/attribution-collector";
import {
  registerPublicGroupClickSession,
  resolvePublicGroupCampaignInvite,
} from "@/services/whatsapp-groups.functions";

export const Route = createFileRoute("/g/$slug")({
  head: () => ({ meta: [{ title: "Entrar no Grupo — Waesy" }] }),
  loader: async ({ params }) => {
    try {
      const info = await resolvePublicGroupCampaignInvite({
        data: { slug: params.slug, incrementRedirect: false },
      });
      return { info, slug: params.slug };
    } catch {
      return { info: { found: false as const }, slug: params.slug };
    }
  },
  component: PublicGroupInvitePage,
});

function PublicGroupInvitePage() {
  const { info, slug } = Route.useLoaderData() as {
    info:
      | { found: false }
      | {
          found: true;
          slug: string;
          title: string;
          description: string | null;
          activeGroupId?: string | null;
          activeGroupName: string;
          memberCount: number;
          overflowThreshold: number;
          maxCapacity: number;
          inviteUrl: string | null;
          rotated: boolean;
          requiresPhonePreCapture?: boolean;
        };
    slug: string;
  };
  const [joining, setJoining] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [attribution, setAttribution] = useState<ClientAttributionSnapshot | null>(null);

  useEffect(() => {
    setAttribution(collectClientAttribution());
  }, []);

  const handleJoinGroup = async () => {
    const cleanDigits = phoneInput.replace(/\D/g, "");
    if (info.found && info.requiresPhonePreCapture && cleanDigits.length < 10) {
      setPhoneError("Informe seu WhatsApp com DDD para liberar o acesso.");
      return;
    }
    setPhoneError(null);
    setJoining(true);
    try {
      const attr = attribution || collectClientAttribution();
      const res = await registerPublicGroupClickSession({
        data: {
          slug,
          phone: cleanDigits.length >= 10 ? phoneInput.trim() : null,
          fbp: attr.fbp || null,
          fbc: attr.fbc || null,
          fbclid: attr.fbclid || null,
          ctwaClid: attr.ctwaClid || null,
          utmSource: attr.utmSource || null,
          utmMedium: attr.utmMedium || null,
          utmCampaign: attr.utmCampaign || null,
          utmContent: attr.utmContent || null,
          utmTerm: attr.utmTerm || null,
          campaignId: attr.campaignId || null,
          adsetId: attr.adsetId || null,
          adId: attr.adId || null,
          deviceId: attr.deviceId || null,
          landingUrl: attr.landingUrl || null,
        },
      });
      if (res.found && res.inviteUrl && typeof window !== "undefined") {
        window.location.href = res.inviteUrl;
        return;
      }
      if (info.found && info.inviteUrl && typeof window !== "undefined") {
        window.location.href = info.inviteUrl;
      }
    } finally {
      setJoining(false);
    }
  };

  if (!info.found) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-border/60 bg-card p-6 text-center space-y-4">
          <div className="size-12 rounded-xl bg-muted mx-auto flex items-center justify-center text-muted-foreground">
            <Users className="size-6" />
          </div>
          <h1 className="text-lg font-semibold text-foreground">Convite indisponível</h1>
          <p className="text-sm text-muted-foreground">
            Este link de grupo foi desativado ou não existe.
          </p>
          <Button asChild className="h-11 min-h-11 w-full">
            <Link to="/">Voltar ao Início</Link>
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-border/60 bg-card p-6 space-y-6">
        <div className="flex items-start justify-between gap-3">
          <div className="size-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Users className="size-6" />
          </div>
          <Badge variant="outline" className="text-xs font-medium text-success border-success/30 bg-success/10 gap-2">
            <ShieldCheck className="size-4" />
            <span>Grupo Ativo</span>
          </Badge>
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-semibold text-foreground tracking-tight">
            {info.title}
          </h1>
          {info.description && (
            <p className="text-sm text-muted-foreground leading-relaxed">
              {info.description}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-border/60 bg-muted/30 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Grupo atual disponível</span>
            <span className="font-semibold text-foreground">{info.activeGroupName}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Ocupação atual</span>
            <span className="font-mono text-foreground">
              {info.memberCount} / {info.maxCapacity}
            </span>
          </div>
        </div>

        {info.inviteUrl ? (
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="group-whatsapp-phone" className="text-xs font-medium text-foreground">
                {info.requiresPhonePreCapture ? "Seu WhatsApp" : "Seu WhatsApp (opcional)"}
              </Label>
              <Input
                id="group-whatsapp-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="(49) 99999-9999"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  if (phoneError) setPhoneError(null);
                }}
                className="h-11 min-h-11 text-base sm:text-sm focus-visible:ring-2 focus-visible:ring-primary"
              />
              {phoneError && (
                <p className="text-xs text-destructive" role="alert">
                  {phoneError}
                </p>
              )}
            </div>
            <Button
              type="button"
              onClick={handleJoinGroup}
              disabled={joining}
              className="h-11 min-h-11 w-full text-sm font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-primary"
            >
              {joining ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none motion-reduce:transition-none" />
              ) : (
                <ArrowRight className="size-4" />
              )}
              <span>Entrar no Grupo</span>
              <ExternalLink className="size-4" />
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border border-border/60 bg-muted/40 p-4 text-center text-xs text-muted-foreground">
            O link do WhatsApp está sendo provisionado pelo administrador. Tente novamente em instantes.
          </div>
        )}
      </div>
    </main>
  );
}
