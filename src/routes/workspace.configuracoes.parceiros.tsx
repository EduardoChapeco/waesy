import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link2, Share2, Users, Loader2, FileSpreadsheet, FileText, ShieldCheck, Plus, Trash2, Building2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { EmptyState, ErrorState } from "@/components/state/states";
import { getAffiliateLink, getMyCommissionProfile } from "@/services/affiliates.functions";
import { listStoreAccountants, inviteAccountantToStore, revokeAccountantAccess } from "@/services/b2b-partners.functions";
import { toast } from "sonner";
import { formatMoney } from "@/lib/money";

export const Route = createFileRoute("/workspace/configuracoes/parceiros")({
  head: () => ({ meta: [{ title: "Parceiros | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const [profile, accountants] = await Promise.all([
        getMyCommissionProfile().catch(() => null),
        listStoreAccountants().catch(() => []),
      ]);
      return { initialProfile: profile, initialAccountants: accountants };
    } catch (err) {
      console.error("[loader:workspace.configuracoes.parceiros] Unhandled error:", err);
      return { initialProfile: null, initialAccountants: [] };
    }
  },
  component: ConfigParceirosPage,
});

function ConfigParceirosPage() {
  const { initialProfile, initialAccountants } = ((Route.useLoaderData?.() as any) || {});
  const [baseUrl] = useState(() => (typeof window !== "undefined" ? window.location.origin : ""));
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<"contabilidade" | "afiliado">("contabilidade");
  const [search, setSearch] = useState("");

  // Affiliate Profile
  const {
    data: profile,
    isLoading: isLoadingProfile,
    isError: isErrorProfile,
    error: errorProfile,
    refetch: refetchProfile,
  } = useQuery({
    queryKey: ["my-commission-profile"],
    queryFn: () => getMyCommissionProfile(),
    initialData: initialProfile,
    staleTime: 60_000,
  });

  // B2B Accountants
  const {
    data: accountants = [],
    isLoading: isLoadingAccountants,
    isError: isErrorAccountants,
    error: errorAccountants,
    refetch: refetchAccountants,
  } = useQuery({
    queryKey: ["store-accountants"],
    queryFn: () => listStoreAccountants(),
    initialData: initialAccountants,
    staleTime: 30_000,
  });

  // Modal State for Inviting Accountant
  const [isAccountantModalOpen, setIsAccountantModalOpen] = useState(false);
  const [accountantEmail, setAccountantEmail] = useState("");
  const [accountantCrc, setAccountantCrc] = useState("");
  const [permDre, setPermDre] = useState(true);
  const [permInvoices, setPermInvoices] = useState(true);
  const [permSettlement, setPermSettlement] = useState(true);
  const [permXml, setPermXml] = useState(true);

  const generateLink = useMutation({
    mutationFn: () => getAffiliateLink({ data: { baseUrl } }),
    onSuccess: async (data) => {
      await navigator.clipboard.writeText(data.link);
      toast.success("Link de indicação copiado para a área de transferência!");
      queryClient.invalidateQueries({ queryKey: ["my-commission-profile"] });
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Erro ao gerar link de afiliação");
    },
  });

  const inviteMutation = useMutation({
    mutationFn: async () => {
      if (!accountantEmail.trim() || !accountantEmail.includes("@")) {
        throw new Error("Informe um e-mail válido para o escritório contábil.");
      }
      return inviteAccountantToStore({
        data: {
          accountant_email: accountantEmail.trim(),
          accountant_crc: accountantCrc.trim() || undefined,
          permissions: {
            view_dre: permDre,
            view_invoices: permInvoices,
            view_settlement: permSettlement,
            download_xml: permXml,
          },
        },
      });
    },
    onSuccess: () => {
      toast.success("Convite contábil enviado e registrado com sucesso!");
      queryClient.invalidateQueries({ queryKey: ["store-accountants"] });
      setIsAccountantModalOpen(false);
      setAccountantEmail("");
      setAccountantCrc("");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao convidar escritório contábil.");
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (accessId: string) => {
      return revokeAccountantAccess({ data: { accessId } });
    },
    onSuccess: () => {
      toast.success("Acesso contábil revogado com sucesso.");
      queryClient.invalidateQueries({ queryKey: ["store-accountants"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao revogar acesso.");
    },
  });

  if (isLoadingProfile && isLoadingAccountants) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-6 animate-spin motion-reduce:animate-none text-muted-foreground" />
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filteredAccountants = q
    ? (accountants || []).filter((acc: any) =>
        [acc.accountant_profile?.full_name, acc.accountant_email, acc.accountant_crc].some((v) =>
          String(v || "").toLowerCase().includes(q),
        ),
      )
    : accountants || [];

  return (
    <div className="flex flex-col gap-6 w-full pb-20">
      <WorkspaceCanonicalToolbar
        title="Parceiros"
        tabs={[
          { id: "contabilidade", label: "Contabilidade B2B", icon: Building2, count: accountants.length },
          { id: "afiliado", label: "Afiliado & Comissões", icon: Link2 },
        ]}
        activeTab={activeTab}
        onTabChange={(tabId) => setActiveTab(tabId as "contabilidade" | "afiliado")}
        searchValue={activeTab === "contabilidade" ? search : undefined}
        onSearchChange={activeTab === "contabilidade" ? setSearch : undefined}
        searchPlaceholder="Buscar contador por nome, e-mail ou CRC..."
        primaryAction={{
          label: "Convidar Contador",
          icon: Plus,
          onClick: () => setIsAccountantModalOpen(true),
        }}
      />

      {/* ── 1. Meu Perfil de Parceiro & Afiliado ── */}
      {activeTab === "afiliado" && (
        isErrorProfile ? (
          <ErrorState
            title="Não foi possível carregar o perfil de afiliado"
            description={(errorProfile as any)?.message || "Verifique sua conexão e tente novamente."}
            onRetry={() => void refetchProfile()}
          />
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-surface-paper rounded-lg p-5 flex flex-col items-start gap-4 border border-border/70 shadow-xs">
            <div className="size-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Link2 className="size-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Link de Indicação</h2>
              <p className="text-xs text-muted-foreground mt-1 mb-4 leading-relaxed">
                Todas as contratações realizadas através deste link geram comissões registradas no balanço.
              </p>
              <div className="flex gap-2">
                <Button
                  variant="default"
                  onClick={() => generateLink.mutate()}
                  disabled={generateLink.isPending}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
                >
                  {generateLink.isPending ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Share2 className="size-4" />
                  )}
                  Copiar Link Mágico
                </Button>
              </div>
            </div>
          </div>

          <div className="bg-surface-paper rounded-lg p-5 flex flex-col items-start gap-4 border border-border/70 shadow-xs">
            <div className="size-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Users className="size-5 text-primary" />
            </div>
            <div className="w-full">
              <h2 className="font-semibold text-foreground">Minhas Comissões de Afiliado</h2>
              <div className="mt-4 space-y-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Taxa Base:</span>
                  <span className="font-mono font-medium">{profile?.commissionRate ?? 0}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Pendente:</span>
                  <span className="font-mono font-medium text-warning-strong">
                    {formatMoney(profile?.pendingCents ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-border/40">
                  <span className="text-foreground font-semibold">Total Recebido:</span>
                  <span className="font-mono font-bold text-emerald-500">
                    {formatMoney(profile?.paidCents ?? 0)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
        )
      )}

      {/* ── 2. Acesso Contábil & Fiscal B2B ── */}
      {activeTab === "contabilidade" && (
      <div className="space-y-4">
        {isErrorAccountants ? (
          <ErrorState
            title="Não foi possível carregar os escritórios contábeis"
            description={(errorAccountants as any)?.message || "Verifique sua conexão e tente novamente."}
            onRetry={() => void refetchAccountants()}
          />
        ) : filteredAccountants.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="Nenhum escritório contábil vinculado"
            description="Ao convidar seu contador, ele poderá acessar um painel dedicado com resumo do faturamento, exportação de XMLs e extrato de liquidações sem ter acesso a configurações restritas da sua empresa."
            actionLabel={!q ? "Convidar Contador Agora" : undefined}
            onAction={!q ? () => setIsAccountantModalOpen(true) : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredAccountants.map((acc: any) => {
              const perms = acc.permissions || {};
              return (
                <div
                  key={acc.id}
                  className="bg-surface-paper rounded-lg p-5 border border-border/80 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-foreground">
                        {acc.accountant_profile?.full_name || acc.accountant_email}
                      </h4>
                      <p className="text-xs text-muted-foreground font-mono">{acc.accountant_email}</p>
                      {acc.accountant_crc && (
                        <span className="text-xs font-mono text-primary font-bold block mt-1">
                          CRC: {acc.accountant_crc}
                        </span>
                      )}
                    </div>
                    <Badge variant="outline" className="text-xs text-emerald-500 border-emerald-500/30 bg-emerald-500/10">
                      Ativo
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {perms.view_dre && (
                      <Badge variant="secondary" className="text-xs">
                        Ver DRE
                      </Badge>
                    )}
                    {perms.download_xml && (
                      <Badge variant="secondary" className="text-xs">
                        Baixar XMLs
                      </Badge>
                    )}
                    {perms.view_invoices && (
                      <Badge variant="secondary" className="text-xs">
                        Ver Notas
                      </Badge>
                    )}
                    {perms.view_settlement && (
                      <Badge variant="secondary" className="text-xs">
                        Liquidações
                      </Badge>
                    )}
                  </div>

                  <div className="pt-2 border-t border-border/40 flex justify-end">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        revokeMutation.mutate(acc.id);
                      }}
                      className="text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg text-xs gap-2 h-8 px-3 min-h-11 sm:min-h-0"
                    >
                      <Trash2 className="size-3.5" />
                      Revogar Acesso
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* ── Dialog Convidar Escritório Contábil ── */}
      <Dialog open={isAccountantModalOpen} onOpenChange={setIsAccountantModalOpen}>
        <DialogContent className="rounded-lg max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Convidar Escritório Contábil</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-2">
              <Label htmlFor="acc-email" className="text-xs font-semibold">
                E-mail do Contador / Escritório *
              </Label>
              <Input
                id="acc-email"
                type="email"
                value={accountantEmail}
                onChange={(e) => setAccountantEmail(e.target.value)}
                placeholder="contato@escritoriocontabil.com.br"
                className="rounded-lg text-xs"
                autoFocus
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="acc-crc" className="text-xs font-semibold">
                Registro CRC (Opcional)
              </Label>
              <Input
                id="acc-crc"
                value={accountantCrc}
                onChange={(e) => setAccountantCrc(e.target.value)}
                placeholder="Ex: CRC-SC 12345/O"
                className="rounded-lg text-xs font-mono uppercase"
              />
            </div>

            <div className="space-y-2 border-t border-border/60 pt-3">
              <Label className="text-xs font-semibold block mb-1">Permissões de Acesso Contábil</Label>
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={permDre}
                    onChange={(e) => setPermDre(e.target.checked)}
                    className="size-4 rounded accent-primary cursor-pointer"
                  />
                  <span>Visualizar DRE e Faturamento Consolidado</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={permXml}
                    onChange={(e) => setPermXml(e.target.checked)}
                    className="size-4 rounded accent-primary cursor-pointer"
                  />
                  <span>Download de Lotes XML de Notas Fiscais e Vendas</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={permSettlement}
                    onChange={(e) => setPermSettlement(e.target.checked)}
                    className="size-4 rounded accent-primary cursor-pointer"
                  />
                  <span>Extrato de Liquidações Financeiras (Pix, Cartão, Boleto)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={permInvoices}
                    onChange={(e) => setPermInvoices(e.target.checked)}
                    className="size-4 rounded accent-primary cursor-pointer"
                  />
                  <span>Visualizar Faturas e Cobranças Emitidas</span>
                </label>
              </div>
            </div>
          </div>

          <DialogFooter className="border-t border-border/60 pt-3 flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAccountantModalOpen(false)}
              className="rounded-lg text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => inviteMutation.mutate()}
              disabled={inviteMutation.isPending}
              className="rounded-lg text-xs font-bold px-4"
            >
              {inviteMutation.isPending ? "Convidando..." : "Enviar Convite"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
