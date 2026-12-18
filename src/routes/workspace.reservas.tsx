import { createFileRoute, redirect } from "@tanstack/react-router";
import { ensureWorkspaceSession } from "@/lib/workspace-route-cache";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import { isServicesLikeNiche } from "@/lib/niches/niche-semantics";

export const Route = createFileRoute("/workspace/reservas")({
  head: () => ({ meta: [{ title: "Reservas | Workspace Waesy" }] }),
  beforeLoad: async ({ context }) => {
    const queryClient = (context as any)?.queryClient;
    const session = await ensureWorkspaceSession(queryClient).catch(() => null);
    const store = (session as any)?.store || null;
    const nicheId = resolveUnifiedNicheId(store);
    if (nicheId === "tourism") {
      throw redirect({ to: "/workspace/turismo/viagens" });
    }
    if (isServicesLikeNiche(nicheId)) {
      throw redirect({ to: "/workspace/agenda" });
    }
    throw redirect({ to: "/workspace/pdv/comandas" });
  },
  component: () => null,
});
