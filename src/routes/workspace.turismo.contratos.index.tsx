import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FileText, Plus, CheckCircle2, Clock, Send, Copy, Scale, Trash2, ExternalLink, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet, type MetricCardItem } from "@/components/workspace/workspace-dashboard-sheet";
import { toast } from "sonner";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { listAgencyTravelContracts, deleteTravelContract, duplicateTravelContract, type TravelContractDTO } from "@/services/travel-contract.functions";
import { AgencyClausesEditorModal } from "@/components/tourism/contract/agency-clauses-editor-modal";
import { ContractAddendumsSheet } from "@/components/tourism/contract/contract-addendums-sheet";
import { NewTravelContractSheet } from "@/components/tourism/contract/new-travel-contract-sheet";
import { TravelContractSignersSheet } from "@/components/tourism/travel-qualification-and-signers-sheet";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import { formatMoney } from "@/lib/money";

export const Route = createFileRoute("/workspace/turismo/contratos/")({
  staleTime: 60_000,
  gcTime: 300_000,
  head: () => ({
    meta: [{ title: "Contratos Turísticos | Workspace Waesy" }],
  }),
  loader: async ({ context }) => {
    try {
      const [contracts, store] = await Promise.all([
        listAgencyTravelContracts(),
        ensureWorkspaceStoreSettings((context as any)?.queryClient),
      ]);
      return { contracts: contracts || [], store, loadError: null as string | null };
    } catch (err: any) {
      console.error("[loader:workspace.turismo.contratos.index] Unhandled error:", err);
      return { contracts: null, store: null, loadError: err?.message || "Erro ao carregar contratos." };
    }
  },
  component: WorkspaceContractsIndexPage,
});

export default function WorkspaceContractsIndexPage() {
  const { contracts: initialContracts, store } = ((Route.useLoaderData?.() as any) || {});
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isClausesModalOpen, setIsClausesModalOpen] = useState(false);
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [addendumsTarget, setAddendumsTarget] = useState<{
    id: string;
    title: string;
    status: string;
  } | null>(null);
  const [signersTarget, setSignersTarget] = useState<{
    id: string;
    title: string;
    totalValueCents: number;
  } | null>(null);

  const { data: contracts = [], refetch, isLoading } = useQuery({
    queryKey: ["agency-contracts", selectedStatus, search],
    queryFn: () =>
      listAgencyTravelContracts({
        data: {
          status: selectedStatus !== "all" ? selectedStatus : undefined,
          search: search || undefined,
        },
      }),
    initialData: initialContracts,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteTravelContract({ data: { id } }),
    onSuccess: () => {
      toast.success("Contrato excluído com sucesso!");
      queryClient.invalidateQueries({ queryKey: ["agency-contracts"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao excluir contrato."),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => duplicateTravelContract({ data: { id } }),
    onSuccess: () => {
      toast.success("Contrato duplicado com sucesso!");
      queryClient.invalidateQueries({ queryKey: ["agency-contracts"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao duplicar contrato."),
  });

  const handleCopyLink = (publicToken: string) => {
    const url = `${window.location.origin}/contrato/${publicToken}`;
    navigator.clipboard.writeText(url);
    toast.success("Link para assinatura eletrônica copiado!");
  };

  const contractsList = contracts || [];

  // Métricas do Painel Jurídico
  const totalCount = contractsList.length;
  const signedCount = contractsList.filter((c: any) => c.status === "signed").length;
  const pendingCount = contractsList.filter((c: any) => c.status !== "signed" && c.status !== "cancelled").length;
  const totalValueCents = contractsList.reduce((acc: number, c: any) => acc + (c.total_value_cents || 0), 0);

  const metricsItems: MetricCardItem[] = [
    {
      label: "Total de Contratos",
      value: `${totalCount} minutas`,
      description: "Contratos e termos cadastrados",
    },
    {
      label: "Assinados Digitalmente",
      value: `${signedCount} contratos`,
      description: "Validados com hash SHA-256 e IP",
    },
    {
      label: "Aguardando Assinatura",
      value: `${pendingCount} pendentes`,
      description: "Links ativos aguardando passageiro",
    },
    {
      label: "Volume Contratado",
      value: formatMoney(totalValueCents),
      description: "Valor formalizado em reservas",
    },
  ];

  const TABS = [
    { id: "all", label: "Todos os Contratos", icon: FileText, count: totalCount },
    { id: "signed", label: "Assinados", icon: CheckCircle2, count: signedCount },
    { id: "sent", label: "Aguardando Assinatura", icon: Clock, count: pendingCount },
  ];

  return (
    <NicheOperationalGuard
      targetNiche="tourism"
      toolTitle="Contratos Turísticos"
      toolDescription="Gestão de minutas, contratos com validade jurídica e link de assinatura digital para passageiros e contratantes de pacotes turísticos."
      store={store}
    >
      <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200">
        {/* ── 1. TOOLBAR CANÔNICA PADRÃO Waesy ── */}
        <WorkspaceCanonicalToolbar
          tabs={TABS}
          activeTab={selectedStatus}
          onTabChange={(id) => setSelectedStatus(id)}
          searchPlaceholder="Buscar por título, cliente ou destino..."
          searchValue={search}
          onSearchChange={setSearch}
          onOpenDashboard={() => setIsDashboardOpen(true)}
          dashboardLabel="Métricas"
          primaryAction={{
            label: "Novo Contrato",
            icon: Plus,
            onClick: () => setIsNewModalOpen(true),
          }}
          secondaryAction={{
            label: "Cláusulas Padrão",
            icon: Scale,
            onClick: () => setIsClausesModalOpen(true),
          }}
        />

        {/* ── 2. GRID DE CONTRATOS ── */}
        {isLoading ? (
          <div className="waesy-card-grid gap-4" aria-label="Carregando contratos">
            {Array.from({ length: 3 }).map((_, index) => (
              <Card key={index} className="rounded-lg border border-border/70 p-5 space-y-4">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-11 w-full rounded-lg" />
              </Card>
            ))}
          </div>
        ) : contractsList.length === 0 ? (
          <div className="py-16 text-center space-y-3 rounded-lg border border-dashed border-border/70 p-6 sm:p-8">
            <FileText className="size-10 mx-auto text-muted-foreground/40" />
            <h3 className="text-sm font-bold text-foreground">Nenhum contrato encontrado</h3>
            <Button
              size="sm"
              onClick={() => setIsNewModalOpen(true)}
              className="rounded-lg text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer"
            >
              <Plus className="size-4" />
              <span>Novo Contrato</span>
            </Button>
          </div>
        ) : (
          <div className="waesy-card-grid gap-4">
            {contractsList.map((c: TravelContractDTO) => {
              const isSigned = c.status === "signed";
              return (
                <Card
                  key={c.id}
                  className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4 hover:border-foreground transition-colors flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <span className="text-xs font-mono text-muted-foreground uppercase font-bold">
                          Token: {c.public_token}
                        </span>
                        <h3 className="text-sm font-bold text-foreground line-clamp-2 text-anti-truncate">
                          {c.contract_title}
                        </h3>
                      </div>
                      <span
                        className={`text-xs font-bold uppercase tracking-wider ${
                          isSigned
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-warning-strong "
                        }`}
                      >
                        {isSigned ? "Assinado" : "Pendente"}
                      </span>
                    </div>

                    <div className="space-y-1 text-xs text-muted-foreground">
                      <p>
                        <strong className="text-foreground">Contratante:</strong> {c.client_name}
                      </p>
                      <p>
                        <strong className="text-foreground">Destino:</strong> {c.destination}
                      </p>
                      {c.travel_start_date && (
                        <p>
                          <strong className="text-foreground">Período:</strong>{" "}
                          {c.travel_start_date} {c.travel_end_date ? `a ${c.travel_end_date}` : ""}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-border/50 flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">Valor:</span>
                      <span className="text-sm font-black text-foreground font-mono">
                        {formatMoney(c.total_value_cents)}
                      </span>
                    </div>

                    {isSigned && (c.signatures || []).length > 0 && (
                      <div className="p-3 rounded-xl bg-muted/30 text-xs space-y-1">
                        <p className="font-bold text-foreground flex items-center gap-1">
                          <CheckCircle2 className="size-3 text-emerald-600" />
                          <span>Assinado por {c.signatures[0].signer_name}</span>
                        </p>
                        <p className="text-xs text-muted-foreground font-mono truncate">
                          Hash: {((c.signatures[0] as any)?.signature_hash || (c.signatures[0] as any)?.hash || "").substring(0, 24)}...
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2">
                    <Button
                      asChild
                      variant="secondary"
                      size="sm"
                      className="rounded-lg text-xs font-semibold gap-2 h-11 min-h-11 px-3 flex-1 cursor-pointer"
                    >
                      <Link
                        to="/workspace/contratos/$id/editor"
                        params={{ id: c.id }}
                      >
                        <FileText className="size-4" />
                        <span>Editar no Studio</span>
                      </Link>
                    </Button>

                    <CrudActionsMenu
                      entityName="Contrato"
                      onDuplicate={() => duplicateMutation.mutate(c.id)}
                      onDelete={() => deleteMutation.mutate(c.id)}
                      deleteTitle="Excluir este contrato?"
                      deleteDescription="O documento de viagem será cancelado e removido do sistema."
                      customActions={[
                        {
                          label: "Abrir Link Público",
                          icon: ExternalLink,
                          onClick: () => window.open(`/contrato/${c.public_token}`, "_blank", "noopener,noreferrer"),
                        },
                        {
                          label: "Copiar Link Público",
                          icon: Copy,
                          onClick: () => handleCopyLink(c.public_token),
                        },
                        {
                          label: "Signatários Pagadores",
                          icon: Send,
                          onClick: () =>
                            setSignersTarget({
                              id: c.id,
                              title: c.contract_title || "Contrato de Viagem",
                              totalValueCents: Number(c.total_value_cents || 0),
                            }),
                        },
                        {
                          label: "Aditivos Contratuais",
                          icon: Plus,
                          onClick: () =>
                            setAddendumsTarget({
                              id: c.id,
                              title: c.contract_title || "Contrato de Viagem",
                              status: c.status || "draft",
                            }),
                        },
                        ...(isSigned
                          ? [
                              {
                                label: "Validar Protocolo",
                                icon: CheckCircle2,
                                onClick: () => window.open(`/verify/document/${c.public_token}`, "_blank"),
                              },
                            ]
                          : []),
                      ]}
                    />
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* ── 3. MODAIS & SHEETS CANÔNICOS ── */}
        <NewTravelContractSheet
          open={isNewModalOpen}
          onOpenChange={setIsNewModalOpen}
          storeId={store?.id || ""}
          onSuccess={refetch}
        />

        <AgencyClausesEditorModal
          open={isClausesModalOpen}
          onOpenChange={setIsClausesModalOpen}
          storeId={store?.id || ""}
        />

        {signersTarget && (
          <TravelContractSignersSheet
            open={Boolean(signersTarget)}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) setSignersTarget(null);
            }}
            contractId={signersTarget.id}
            contractTitle={signersTarget.title}
            totalValueCents={signersTarget.totalValueCents}
            onSaved={refetch}
          />
        )}

        <ContractAddendumsSheet
          open={Boolean(addendumsTarget)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setAddendumsTarget(null);
          }}
          contractId={addendumsTarget?.id ?? null}
          contractTitle={addendumsTarget?.title ?? ""}
          contractStatus={addendumsTarget?.status ?? "draft"}
          onCreated={refetch}
        />

        {/* ── 4. DASHBOARD SHEET DE MÉTRICAS JURÍDICAS ── */}
        <WorkspaceDashboardSheet
          isOpen={isDashboardOpen}
          onClose={() => setIsDashboardOpen(false)}
          title="Contratos"
          subtitle="Status de Assinatura"
          metrics={metricsItems}
        />
      </div>
    </NicheOperationalGuard>
  );
}
