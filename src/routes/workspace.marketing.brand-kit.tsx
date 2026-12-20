import { createFileRoute, Link } from "@tanstack/react-router";
import { Building2, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getStoreSettings } from "@/services/store.functions";
import { getStoreBrandKit } from "@/services/brand-kit.functions";
import { BrandKitManagerPanel } from "@/components/settings/brand-kit-manager-panel";

export const Route = createFileRoute("/workspace/marketing/brand-kit")({
  head: () => ({
    meta: [{ title: "Identidade Visual | Workspace Waesy" }],
  }),
  loader: async () => {
    try {
      const [store, brandKit] = await Promise.all([
        getStoreSettings().catch(() => null),
        getStoreBrandKit().catch(() => null),
      ]);
      return { store, brandKit };
    } catch (err) {
      console.error("[loader:workspace.marketing.brand-kit] Unhandled loader error:", err);
      return { store: null, brandKit: null };
    }
  },
  component: BrandKitPage,
});

export function BrandKitPage() {
  const { brandKit: initialBrandKit, store } = ((Route.useLoaderData?.() as any) || {});

  return (
    <div className="w-full space-y-4">
      <div className="rounded-xl border border-border/60 bg-card px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Building2 className="size-4 text-primary shrink-0" />
          <span>
            A Identidade Visual e o Tom de Voz da Marca agora também ficam centralizados em Dados da Empresa.
          </span>
        </div>
        <Button asChild variant="outline" size="sm" className="h-11 min-h-11 px-4 rounded-lg text-xs gap-2 shrink-0">
          <Link to="/workspace/configuracoes" search={{ tab: "marca" }}>
            <span>Abrir em Dados da Empresa</span>
            <ArrowUpRight className="size-3.5" />
          </Link>
        </Button>
      </div>

      <BrandKitManagerPanel
        store={store}
        initialBrandKit={initialBrandKit}
        coverSectionTitle="Capa Oficial da Empresa (Cards, Feeds e Vitrines)"
      />
    </div>
  );
}
