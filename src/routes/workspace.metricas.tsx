import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import {
  CONTEXTUAL_METRICS_MODULES,
  type ContextualMetricsModule,
} from "@/services/contextual-metrics.functions";
import {
  CONTEXTUAL_MODULE_LABELS,
  ContextualMetricsDashboard,
} from "@/components/workspace/metrics/ContextualMetricsDashboard";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";

const MODULE_PRIMARY_ROUTES = {
  projetos: "/workspace/projetos",
  tarefas: "/workspace/tarefas",
  pedidos: "/workspace/pedidos",
  clientes: "/workspace/clientes",
  comercial: "/workspace/comercial",
  suporte: "/workspace/suporte",
  turismo: "/workspace/turismo",
  financeiro: "/workspace/financeiro",
  agenda: "/workspace/agenda",
  estoque: "/workspace/estoque",
} as const satisfies Record<ContextualMetricsModule, string>;

const ALLOWED_DAYS = [7, 30, 90, 3650] as const;

export const Route = createFileRoute("/workspace/metricas")({
  head: () => ({ meta: [{ title: "Métricas | Workspace Waesy" }] }),
  validateSearch: (search: Record<string, unknown>) => {
    const rawMod = String(search.module || "projetos").toLowerCase();
    const module: ContextualMetricsModule = (CONTEXTUAL_METRICS_MODULES as readonly string[]).includes(rawMod)
      ? (rawMod as ContextualMetricsModule)
      : "projetos";
    const projectId =
      typeof search.projectId === "string" && search.projectId.length > 0
        ? search.projectId
        : undefined;
    const parsedDays = Number(search.days);
    const days = (ALLOWED_DAYS as readonly number[]).includes(parsedDays) ? parsedDays : 30;
    return { module, projectId, days };
  },
  component: WorkspaceContextualMetricsPage,
});

function WorkspaceContextualMetricsPage() {
  const { module: rawModule, projectId, days } = Route.useSearch();
  const module: ContextualMetricsModule = rawModule;
  const navigate = Route.useNavigate();

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-32 pb-safe">
      <WorkspaceCanonicalToolbar
        title="Métricas"
        tabs={CONTEXTUAL_METRICS_MODULES.map((mod) => ({
          id: mod,
          label: CONTEXTUAL_MODULE_LABELS[mod],
        }))}
        activeTab={module}
        onTabChange={(nextMod) =>
          navigate({
            search: {
              module: nextMod as ContextualMetricsModule,
              projectId: undefined,
              days,
            },
          })
        }
        secondaryActions={[
          {
            label: `Ir para ${CONTEXTUAL_MODULE_LABELS[module]}`,
            icon: ArrowUpRight,
            onClick: () => void navigate({ to: MODULE_PRIMARY_ROUTES[module] }),
          },
        ]}
      />

      <ContextualMetricsDashboard
        module={module}
        projectId={projectId}
        periodDays={days}
        onPeriodChange={(nextDays: number) =>
          navigate({
            search: {
              module,
              projectId,
              days: nextDays,
            },
          })
        }
        showFullPageLink={false}
      />
    </div>
  );
}
