import { createFileRoute, Link } from "@tanstack/react-router";
import { BarChart3, ArrowLeft } from "lucide-react";
import {
  CONTEXTUAL_METRICS_MODULES,
  type ContextualMetricsModule,
} from "@/services/contextual-metrics.functions";
import {
  CONTEXTUAL_MODULE_LABELS,
  ContextualMetricsDashboard,
} from "@/components/workspace/metrics/ContextualMetricsDashboard";
import { Button } from "@/components/ui/button";

const MODULE_PRIMARY_ROUTES: Record<ContextualMetricsModule, string> = {
  projetos: "/workspace/projetos",
  tarefas: "/workspace/tarefas",
  pedidos: "/workspace/pedidos",
  clientes: "/workspace/clientes",
  comercial: "/workspace/crm",
  suporte: "/workspace/suporte",
  turismo: "/workspace/turismo",
  financeiro: "/workspace/financeiro",
  agenda: "/workspace/agenda",
  estoque: "/workspace/estoque",
};

export const Route = createFileRoute("/workspace/metricas")({
  validateSearch: (search: Record<string, unknown>) => {
    const rawMod = String(search.module || "projetos").toLowerCase();
    const module = (CONTEXTUAL_METRICS_MODULES as readonly string[]).includes(rawMod)
      ? (rawMod as ContextualMetricsModule)
      : "projetos";
    const projectId =
      typeof search.projectId === "string" && search.projectId.length > 0
        ? search.projectId
        : undefined;
    return { module, projectId };
  },
  component: WorkspaceContextualMetricsPage,
});

function WorkspaceContextualMetricsPage() {
  const { module, projectId } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <div className="px-0 sm:px-4 py-4 sm:py-6 space-y-6 max-w-7xl mx-auto pb-32 pb-safe">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <BarChart3 className="size-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground truncate">
              Métricas do Workspace
            </h1>
            <p className="text-xs text-muted-foreground">
              Dashboard contextual completo por módulo.
            </p>
          </div>
        </div>
        <Button
          asChild
          variant="outline"
          size="sm"
          className="h-11 sm:h-9 rounded-xl gap-2 text-xs font-semibold"
        >
          <Link to={MODULE_PRIMARY_ROUTES[module] as any}>
            <ArrowLeft className="size-4" />
            <span>Ir para {CONTEXTUAL_MODULE_LABELS[module]}</span>
          </Link>
        </Button>
      </div>

      {/* Seletor Horizontal de Módulos */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-waesy">
        {CONTEXTUAL_METRICS_MODULES.map((mod) => {
          const isActive = mod === module;
          return (
            <button
              key={mod}
              type="button"
              onClick={() => navigate({ search: { module: mod, projectId: undefined } })}
              className={`px-3.5 h-11 sm:h-9 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              {CONTEXTUAL_MODULE_LABELS[mod]}
            </button>
          );
        })}
      </div>

      {/* Dashboard Contextual */}
      <ContextualMetricsDashboard
        module={module}
        projectId={projectId}
        showFullPageLink={false}
      />
    </div>
  );
}
