/**
 * workspace.mining.tsx — Hub de Mineração, Crawlers e Feeds RSS
 * Painel operacional e telemetria de dados públicos, indicadores e enriquecimento cadastral.
 */

import { createFileRoute, Link } from "@tanstack/react-router";
import { MiningDashboard } from "@/components/mining/mining-dashboard";
import { getMiningStatsFn } from "@/services/mining.functions";
import { getUserSession } from "@/services/auth.functions";
import {
  checkSessionVerticalAccess,
  type VerticalAccessCheckResult,
} from "@/lib/architecture/vertical-entitlement";
import { Button } from "@/components/ui/button";
import { RouteErrorFallback } from "@/components/state/route-error-fallback";

export const Route = createFileRoute("/workspace/mining")({
  head: () => ({
    meta: [{ title: "Hub de Mineração | Workspace Waesy" }],
  }),
  loader: async () => {
    try {
      const session = await getUserSession().catch(() => null);
      const effectiveUserId = session?.id || session?.user?.id || null;
      const activeStoreId = session?.store_id || session?.memberships?.[0]?.store_id || null;
      const verticalAccess = checkSessionVerticalAccess(session, {
        pathname: "/workspace/mining",
      });
      if (effectiveUserId && activeStoreId && !verticalAccess.allowed) {
        return { stats: undefined, verticalAccessDenied: verticalAccess };
      }
      const stats = await getMiningStatsFn();
      return { stats, verticalAccessDenied: null };
    } catch (err: any) {
      console.error("[loader:workspace.mining] Erro ao carregar estatísticas:", err);
      return { stats: undefined, verticalAccessDenied: null };
    }
  },
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      error={error}
      reset={reset}
      title="Falha ao carregar"
      description="Não foi possível carregar os dados."
    />
  ),
  component: WorkspaceMiningPage,
});

function WorkspaceMiningPage() {
  const { stats, verticalAccessDenied } = Route.useLoaderData() as {
    stats: any;
    verticalAccessDenied?: VerticalAccessCheckResult | null;
  };

  if (verticalAccessDenied) {
    return (
      <div className="min-h-96 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 sm:p-8 text-center space-y-4">
          <h2 className="text-lg font-bold text-foreground">
            Plano não ativo em {verticalAccessDenied.targetLabel}
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {verticalAccessDenied.reason}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
            <Button asChild className="w-full sm:w-auto h-11 min-h-11 px-5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/workspace/configuracoes/planos">Ativar Waesy Pro</Link>
            </Button>
            <Button asChild variant="outline" className="w-full sm:w-auto h-11 min-h-11 px-4 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/workspace">Ir para meu Painel</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-0 sm:px-4 md:px-0 py-4 sm:py-6">
      <MiningDashboard initialStats={stats} />
    </div>
  );
}
