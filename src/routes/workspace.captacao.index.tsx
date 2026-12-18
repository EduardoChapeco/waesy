import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, Coins, Lock, Plus, TrendingUp, Building, Users, ShieldCheck, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { ErrorState } from "@/components/state/states";
import { formatMoney } from "@/lib/money";
import { getClientActiveTenant } from "@/lib/context-auth";
import { listStoreBusinessClassifieds, listStoreAllNdaSignatures } from "@/services/classifieds.functions";
import { WorkspaceClassifiedEditorDialog } from "@/components/workspace/workspace-classified-editor-dialog";

export const Route = createFileRoute("/workspace/captacao/")({
  head: () => ({ meta: [{ title: "Captação de Investimento | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const [businesses, ndas] = await Promise.all([
        listStoreBusinessClassifieds().catch(() => []),
        listStoreAllNdaSignatures().catch(() => []),
      ]);
      return { businesses: businesses || [], ndas: ndas || [] };
    } catch (err) {
      console.warn("[workspace.captacao] Loader fallback:", err);
      return { businesses: [], ndas: [] };
    }
  },
  component: WorkspaceCaptacaoHubPage,
});

function WorkspaceCaptacaoHubPage() {
  const loaderData = Route.useLoaderData();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const activeStoreId = typeof window !== "undefined" ? getClientActiveTenant() || undefined : undefined;
  const [activeTab, setActiveTab] = useState<"oportunidades" | "dashboard">("oportunidades");
  const [searchQuery, setSearchQuery] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any | null>(null);

  const openNewBusiness = () => {
    setEditingItem(null);
    setEditorOpen(true);
  };

  const { data: businesses = loaderData.businesses, isLoading: isBusinessesLoading, isError: businessesError } = useQuery({
    queryKey: ["workspace", "business-classifieds"],
    queryFn: () => listStoreBusinessClassifieds(),
    initialData: loaderData.businesses,
  });

  const { data: ndas = loaderData.ndas, isError: ndasError } = useQuery({
    queryKey: ["workspace", "nda-signatures"],
    queryFn: () => listStoreAllNdaSignatures(),
    initialData: loaderData.ndas,
  });

  if (businessesError && ndasError && businesses.length === 0 && ndas.length === 0) {
    return <ErrorState title="Não foi possível carregar a captação" description="Os dados reais de empresas e NDAs estão temporariamente indisponíveis." />;
  }
  // Métricas agregadas reais (Zero Mocks)
  const totalValuationCents = businesses.reduce((acc: number, b: any) => {
    const val = b.attributes?.valuation_cents || b.price_cents || 0;
    return acc + Number(val);
  }, 0);

  const totalRevenueMonthlyCents = businesses.reduce((acc: number, b: any) => {
    return acc + Number(b.attributes?.monthly_revenue_cents || 0);
  }, 0);

  const filteredBusinesses = useMemo(() => {
    if (!searchQuery.trim()) return businesses;
    const q = searchQuery.toLowerCase();
    return businesses.filter((b: any) => {
      const title = String(b.title || "").toLowerCase();
      const seg = String(b.attributes?.business_segment || "").toLowerCase();
      const point = String(b.attributes?.commercial_point_type || "").toLowerCase();
      return title.includes(q) || seg.includes(q) || point.includes(q);
    });
  }, [businesses, searchQuery]);

  return (
    <div className="w-full space-y-6 pb-20 animate-in fade-in duration-200">
      {/* ── TOOLBAR CANÔNICA ── */}
      <WorkspaceCanonicalToolbar
        title="Investimento"
        tabs={[
          { id: "oportunidades", label: "Oportunidades", count: businesses.length },
          { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
        ]}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as "oportunidades" | "dashboard")}
        searchPlaceholder="Buscar empresa, segmento ou ponto..."
        searchValue={activeTab === "oportunidades" ? searchQuery : undefined}
        onSearchChange={activeTab === "oportunidades" ? setSearchQuery : undefined}
        secondaryAction={{
          label: `NDAs Assinados (${ndas.length})`,
          icon: Lock,
          onClick: () => void navigate({ to: "/workspace/captacao/ndas" }),
        }}
        primaryAction={{
          label: "Novo Anúncio",
          icon: Plus,
          onClick: openNewBusiness,
        }}
      />

      {activeTab === "dashboard" ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-card rounded-lg border border-border/70 p-4 sm:p-5 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium">Total em Valuation</span>
              <Coins className="size-4 text-primary" />
            </div>
            <strong className="text-base sm:text-xl font-bold font-mono text-foreground">
              {formatMoney(totalValuationCents)}
            </strong>
            <span className="text-xs text-muted-foreground">Soma de ativos e participações</span>
          </div>

          <div className="bg-card rounded-lg border border-border/70 p-4 sm:p-5 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium">Oportunidades Ativas</span>
              <Briefcase className="size-4 text-emerald-500" />
            </div>
            <strong className="text-base sm:text-xl font-bold font-mono text-foreground">
              {businesses.length}
            </strong>
            <span className="text-xs text-muted-foreground">Empresas e pontos listados</span>
          </div>

          <div className="bg-card rounded-lg border border-border/70 p-4 sm:p-5 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium">NDAs Assinados</span>
              <Lock className="size-4 text-warning-strong" />
            </div>
            <strong className="text-base sm:text-xl font-bold font-mono text-foreground">
              {ndas.length}
            </strong>
            <span className="text-xs text-muted-foreground">Investidores com acesso liberado</span>
          </div>

          <div className="bg-card rounded-lg border border-border/70 p-4 sm:p-5 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium">Faturamento Mensal</span>
              <TrendingUp className="size-4 text-primary" />
            </div>
            <strong className="text-base sm:text-xl font-bold font-mono text-foreground">
              {formatMoney(totalRevenueMonthlyCents)}
            </strong>
            <span className="text-xs text-muted-foreground">Receita recorrente combinada</span>
          </div>
        </div>
      ) : (
      /* ── LISTA DAS EMPRESAS E PONTOS COMERCIAIS ── */
      <div className="bg-card rounded-lg border border-border/70 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border/40 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building className="size-4 text-primary" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
              Oportunidades em Carteira
            </h2>
          </div>
          <Badge variant="outline" className="text-xs font-mono">
            {filteredBusinesses.length} {filteredBusinesses.length === 1 ? "registro" : "registros"}
          </Badge>
        </div>

        {isBusinessesLoading && businesses.length === 0 ? (
          <div className="p-12 text-center text-xs text-muted-foreground">
            Carregando oportunidades em carteira...
          </div>
        ) : filteredBusinesses.length === 0 ? (
          <div className="p-8 sm:p-12 text-center space-y-3">
            <Briefcase className="size-10 text-muted-foreground/30 mx-auto" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-foreground">Nenhuma oportunidade anunciada ainda</h3>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Publique sua empresa, franquia ou ponto comercial com proteção de sigilo por termo NDA e conecte-se a investidores qualificados.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openNewBusiness}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-3.5 mr-2" />
              <span>Anunciar Empresa / Ponto</span>
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border/40">
            {filteredBusinesses.map((item: any) => {
              const attrs = item.attributes || {};
              const valuation = attrs.valuation_cents || item.price_cents || 0;
              const revenue = attrs.monthly_revenue_cents;
              const profit = attrs.net_profit_cents;
              const requiresNda = Boolean(attrs.requires_nda || attrs.is_confidential);
              const img = (Array.isArray(item.images) && item.images[0]) || (Array.isArray(item.media) && item.media[0]) || null;

              return (
                <div
                  key={item.id}
                  className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-muted/20 transition-colors"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="size-14 sm:size-16 rounded-lg bg-muted/40 border border-border/50 overflow-hidden shrink-0 flex items-center justify-center">
                      {img ? (
                        <img src={img} alt={item.title} className="size-full object-cover" />
                      ) : (
                        <Briefcase className="size-6 text-muted-foreground/40" />
                      )}
                    </div>

                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-foreground truncate">{item.title}</span>
                        {requiresNda && (
                          <Badge variant="outline" className="text-xs font-medium border-warning/30 text-warning-strong bg-warning/10">
                            <Lock className="size-2.5 mr-1" />
                            NDA Ativo
                          </Badge>
                        )}
                        {attrs.advisor_supported && (
                          <Badge variant="outline" className="text-xs font-medium border-primary/30 text-primary bg-primary/10">
                            <ShieldCheck className="size-2.5 mr-1" />
                            Assessorada
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                        {attrs.business_segment && <span>{attrs.business_segment}</span>}
                        {attrs.commercial_point_type && (
                          <span className="flex items-center gap-1">
                            • <Building className="size-3" />
                            {attrs.commercial_point_type}
                          </span>
                        )}
                        {attrs.area_sqm && <span>• {attrs.area_sqm} m²</span>}
                        {attrs.foundation_year && <span>• Desde {attrs.foundation_year}</span>}
                      </div>

                      <div className="flex items-center gap-3 pt-1 text-xs font-mono flex-wrap">
                        <span className="text-foreground font-bold">
                          Valuation: {formatMoney(valuation)}
                        </span>
                        {revenue && (
                          <span className="text-muted-foreground">
                            Fat: {formatMoney(revenue)}/mês
                          </span>
                        )}
                        {profit && (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            Lucro: {formatMoney(profit)}/mês
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Ações Rápidas */}
                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                    <Button asChild variant="outline" size="sm" className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <Link to="/workspace/captacao/ndas">
                        <Users className="size-3.5 mr-2 text-warning-strong" />
                        <span>Ver Assinaturas</span>
                      </Link>
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setEditingItem(item);
                        setEditorOpen(true);
                      }}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>Editar</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      <WorkspaceClassifiedEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        mode="negocio"
        storeId={activeStoreId}
        editItem={editingItem}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ["workspace", "business-classifieds"] });
        }}
      />
    </div>
  );
}
