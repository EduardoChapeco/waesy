import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

function DefaultRoutePendingSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Carregando"
      className="w-full p-4 sm:p-6 space-y-4"
    >
      <div className="h-10 w-64 rounded-lg bg-muted animate-pulse motion-reduce:animate-none" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-28 rounded-xl bg-muted/80 animate-pulse motion-reduce:animate-none" />
        <div className="h-28 rounded-xl bg-muted/80 animate-pulse motion-reduce:animate-none" />
        <div className="h-28 rounded-xl bg-muted/80 animate-pulse motion-reduce:animate-none" />
      </div>
      <div className="h-64 rounded-xl bg-muted/60 animate-pulse motion-reduce:animate-none" />
    </div>
  );
}

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000, // 1 minuto de frescor padrão (SPEC-20261104)
        gcTime: 1000 * 60 * 10, // 10 minutos de cache garbage collection
        refetchOnWindowFocus: false, // Previne tempestade de requests ao alternar abas
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadDelay: 50,
    defaultPreloadStaleTime: 60_000,
    defaultStaleTime: 60_000,
    defaultPendingMs: 120,
    defaultPendingMinMs: 150,
    defaultPendingComponent: DefaultRoutePendingSkeleton,
    trailingSlash: "never",
  });

  return router;
};
