import { createFileRoute, useRouter } from "@tanstack/react-router";
import { CheckCircle, XCircle, Clock } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/state/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listReviews, updateReviewStatus } from "@/services/cms.functions";
import { formatDate } from "@/lib/datetime";

export const Route = createFileRoute("/workspace/cms/avaliacoes")({
  head: () => ({ meta: [{ title: "Avaliações | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const res = await listReviews();
      return {
        reviews: Array.isArray(res) ? res : [],
        loadError: null as string | null,
      };
    } catch (err: any) {
      console.error("[loader:workspace.cms.avaliacoes]", err);
      return {
        reviews: [] as any[],
        loadError: err?.message || "Não foi possível carregar as avaliações.",
      };
    }
  },
  component: CmsAvaliacoesPage,
});

function CmsAvaliacoesPage() {
  const router = useRouter();
  const loaderData = Route.useLoaderData() as any;
  const reviews = Array.isArray(loaderData) ? loaderData : loaderData?.reviews || [];
  const loadError = !Array.isArray(loaderData) ? loaderData?.loadError : null;
  const safeReviews = Array.isArray(reviews) ? reviews : [];

  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [search, setSearch] = useState("");

  const counts = useMemo(() => {
    const pending = safeReviews.filter((r: any) => r.status === "pending").length;
    const approved = safeReviews.filter((r: any) => r.status === "approved").length;
    const rejected = safeReviews.filter((r: any) => r.status === "rejected").length;
    return {
      all: safeReviews.length,
      pending,
      approved,
      rejected,
    };
  }, [safeReviews]);

  const filteredReviews = useMemo(() => {
    const q = search.trim().toLowerCase();
    return safeReviews.filter((r: any) => {
      const matchesStatus = filterStatus === "all" ? true : r.status === filterStatus;
      const matchesQuery =
        !q ||
        (r.products?.title || "").toLowerCase().includes(q) ||
        (r.comment || "").toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [safeReviews, filterStatus, search]);

  if (loadError) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <ErrorState
          title="Erro ao carregar avaliações"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  const handleUpdateStatus = async (id: string, status: "approved" | "rejected" | "pending") => {
    try {
      await updateReviewStatus({ data: { id, status } });
      toast.success(
        `Avaliação ${status === "approved" ? "aprovada" : status === "rejected" ? "rejeitada" : "recolocada como pendente"}.`,
      );
      router.invalidate();
    } catch (error: any) {
      toast.error(error.message || "Erro ao atualizar status");
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "approved":
        return <Badge className="bg-success/10 text-success border-success/20">Aprovada</Badge>;
      case "rejected":
        return (
          <Badge variant="destructive" className="bg-destructive/10 text-destructive border-destructive/20">
            Rejeitada
          </Badge>
        );
      case "pending":
        return (
          <Badge variant="outline" className="text-warning border-warning/50 bg-warning/10">
            Pendente
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200">
      <WorkspaceCanonicalToolbar
        title="Avaliações"
        tabs={[
          { id: "all", label: "Todas", count: counts.all },
          { id: "pending", label: "Pendentes", icon: Clock, count: counts.pending },
          { id: "approved", label: "Aprovadas", icon: CheckCircle, count: counts.approved },
          { id: "rejected", label: "Rejeitadas", icon: XCircle, count: counts.rejected },
        ]}
        activeTab={filterStatus}
        onTabChange={setFilterStatus}
        searchPlaceholder="Buscar por produto ou comentário..."
        searchValue={search}
        onSearchChange={setSearch}
      />

      {filteredReviews.length === 0 ? (
        <EmptyState title="Nenhuma avaliação encontrada" />
      ) : (
        <div className="rounded-lg border border-border/60 bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Data</TableHead>
                <TableHead>Produto</TableHead>
                <TableHead>Nota</TableHead>
                <TableHead>Comentário</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredReviews.map((review: any) => (
                <TableRow key={review.id}>
                  <TableCell className="text-muted-foreground whitespace-nowrap text-xs">
                    {formatDate(review.created_at)}
                  </TableCell>
                  <TableCell className="font-medium text-sm">
                    {review.products?.title || "Produto desconhecido"}
                  </TableCell>
                  <TableCell>
                    <div className="inline-flex items-center font-mono font-bold text-xs px-2 py-1 rounded-md bg-muted text-foreground">
                      {review.rating ?? "—"} / 5
                    </div>
                  </TableCell>
                  <TableCell className="max-w-75 truncate text-xs">
                    {review.comment || <span className="text-muted-foreground italic">Sem comentário</span>}
                  </TableCell>
                  <TableCell>{getStatusBadge(review.status)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {review.status !== "approved" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-success border-success/20 hover:bg-success/10 rounded-lg text-xs h-8 min-h-11 sm:min-h-0"
                          onClick={() => handleUpdateStatus(review.id, "approved")}
                        >
                          <CheckCircle className="size-3.5 mr-1" />
                          Aprovar
                        </Button>
                      )}
                      {review.status !== "rejected" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-destructive border-destructive/20 hover:bg-destructive/10 rounded-lg text-xs h-8 min-h-11 sm:min-h-0"
                          onClick={() => handleUpdateStatus(review.id, "rejected")}
                        >
                          <XCircle className="size-3.5 mr-1" />
                          Rejeitar
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
