import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DocumentField } from "@/components/ui/document-field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ArrowRight,
  Check,
  FileSpreadsheet,
  FileText,
  Loader2,
  ScanLine,
  User,
  UserPlus,
} from "lucide-react";
import { createCustomer, listCustomers } from "@/services/crm.functions";
import { listAgencyTravelProposals } from "@/services/travel-proposal.functions";
import {
  getAgencySalesAndCommissionConfigFn,
  type AgencyCancellationPolicyConfig,
} from "@/services/travel-pre-boarding-and-commissions.functions";
import { getNicheContractBlueprint } from "@/lib/niches/unified-field-bridge";
import { ADVANCED_CONTRACT_TEMPLATES } from "@/lib/data/advanced-contract-templates";
import { formatMoney } from "@/lib/money";
import { sanitizeCustomerEmail } from "@/lib/contact-sanitize";

interface NewTravelContractSheetProps {
  isOpen?: boolean;
  open?: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (contractId: string) => void;
  onSuccess?: (options?: any) => Promise<any> | void;
  storeId?: string;
}

export function NewTravelContractSheet({
  isOpen,
  open,
  onOpenChange,
  storeId,
}: NewTravelContractSheetProps) {
  const effectiveOpen = open !== undefined ? open : (isOpen ?? false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<"proposal" | "crm" | "ocr" | "blank">("proposal");
  const [customerSearch, setCustomerSearch] = useState("");
  const [isQuickCreateOpen, setIsQuickCreateOpen] = useState(false);
  const [quickFullName, setQuickFullName] = useState("");
  const [quickPhone, setQuickPhone] = useState("");
  const [quickEmail, setQuickEmail] = useState("");
  const [quickDocument, setQuickDocument] = useState("");
  const [quickAddress, setQuickAddress] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    () => getNicheContractBlueprint("tourism").defaultTemplateId,
  );
  const [selectedPolicyKey, setSelectedPolicyKey] = useState<string>("");

  const { data: agencyProposals = [], isLoading: isLoadingProposals } = useQuery({
    queryKey: ["agency-proposals-for-contracts"],
    queryFn: () => listAgencyTravelProposals(),
    enabled: effectiveOpen,
    staleTime: 30_000,
  });

  const { data: crmCustomers = [], isLoading: isLoadingCustomers } = useQuery({
    queryKey: ["crm-customers-search-contracts", customerSearch],
    queryFn: () =>
      listCustomers({
        data: { query: customerSearch.trim() || undefined, limit: 30 },
      }),
    enabled: effectiveOpen && activeTab === "crm",
    staleTime: 30_000,
  });

  const { data: agencyErpConfig } = useQuery({
    queryKey: ["agency-erp-sales-commission-config", storeId || "active"],
    queryFn: () => getAgencySalesAndCommissionConfigFn({ data: { storeId } }),
    enabled: effectiveOpen && activeTab === "blank",
    staleTime: 60_000,
  });

  const configuredPolicies: AgencyCancellationPolicyConfig[] =
    agencyErpConfig?.cancellationPolicies || [];

  const sortedProposals = useMemo(() => {
    return [...(agencyProposals as any[])].sort((a, b) => {
      if (a.status === "approved" && b.status !== "approved") return -1;
      if (b.status === "approved" && a.status !== "approved") return 1;
      return 0;
    });
  }, [agencyProposals]);

  const openFullStudio = (params: {
    source: "proposal" | "crm" | "blank" | "ocr";
    proposalId?: string;
    customerId?: string;
    templateId?: string;
    policyKey?: string;
  }) => {
    onOpenChange(false);
    navigate({
      to: "/workspace/contratos/novo",
      search: {
        source: params.source,
        proposalId: params.proposalId,
        customerId: params.customerId,
        niche: "tourism",
        templateId: params.templateId,
        policyKey: params.policyKey || undefined,
      },
    });
  };

  const quickCreateMutation = useMutation({
    mutationFn: (newCustomer: any) => createCustomer({ data: newCustomer }),
    onSuccess: (res: any) => {
      toast.success("Cliente cadastrado no CRM.");
      queryClient.invalidateQueries({ queryKey: ["crm-customers-search-contracts"] });
      setIsQuickCreateOpen(false);
      setQuickFullName("");
      setQuickPhone("");
      setQuickEmail("");
      setQuickDocument("");
      setQuickAddress("");
      openFullStudio({ source: "crm", customerId: res.id });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao cadastrar cliente.");
    },
  });

  return (
    <Sheet open={effectiveOpen} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg flex flex-col p-0 gap-0 overflow-hidden overscroll-contain bg-card border-l border-border pt-safe-modal"
      >
        {/* Header limpo sem badges decorativos ou subtítulo prolixo */}
        <SheetHeader className="px-6 pt-6 pb-4 border-b border-border/70">
          <SheetTitle className="text-base font-bold text-foreground pr-10">
            Novo Contrato
          </SheetTitle>

          <div className="pt-3">
            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as "proposal" | "crm" | "ocr" | "blank")}
              className="w-full"
            >
              <TabsList className="flex flex-nowrap overflow-x-auto no-scrollbar justify-start w-full h-auto min-h-11 rounded-lg bg-muted/60 p-1 gap-1 text-xs">
                <TabsTrigger
                  value="proposal"
                  className="h-11 sm:h-8 rounded-md text-xs font-semibold gap-2 data-[state=active]:bg-card data-[state=active]:text-foreground"
                >
                  <FileSpreadsheet className="size-4 text-primary" />
                  <span>De Proposta</span>
                </TabsTrigger>
                <TabsTrigger
                  value="ocr"
                  className="h-11 sm:h-8 rounded-md text-xs font-semibold gap-2 data-[state=active]:bg-card data-[state=active]:text-foreground"
                >
                  <ScanLine className="size-4 text-primary" />
                  <span>OCR Lote</span>
                </TabsTrigger>
                <TabsTrigger
                  value="crm"
                  className="h-11 sm:h-8 rounded-md text-xs font-semibold gap-2 data-[state=active]:bg-card data-[state=active]:text-foreground"
                >
                  <User className="size-4" />
                  <span>Do CRM</span>
                </TabsTrigger>
                <TabsTrigger
                  value="blank"
                  className="h-11 sm:h-8 rounded-md text-xs font-semibold gap-2 data-[state=active]:bg-card data-[state=active]:text-foreground"
                >
                  <FileText className="size-4" />
                  <span>Em Branco</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </SheetHeader>

        {/* Corpo do Seletor de Origem */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 text-xs">
          {activeTab === "ocr" && (
            <div className="space-y-4 rounded-lg bg-muted/30 p-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Gerar Contrato por Documentos (OCR)
                </p>
                <p className="text-xs text-muted-foreground">
                  Envie RG/CNH dos pagadores e viajantes, Cartão CNPJ e vouchers no Estúdio para preenchimento automático com separação entre pagador e passageiros.
                </p>
              </div>
              <Button
                type="button"
                onClick={() => openFullStudio({ source: "ocr" })}
                className="w-full h-11 min-h-11 sm:h-10 text-xs font-semibold gap-2"
              >
                <ScanLine className="size-4" />
                <span>Abrir Extrator OCR no Estúdio</span>
                <ArrowRight className="size-4" />
              </Button>
            </div>
          )}

          {/* ORIGEM 1: PROPOSTA APROVADA / STUDIO */}
          {activeTab === "proposal" && (
            <div className="space-y-3">
              {isLoadingProposals ? (
                <div className="py-12 text-center text-muted-foreground">
                  <Loader2 className="size-5 animate-spin motion-reduce:animate-none mx-auto mb-2" />
                  <p>Carregando propostas...</p>
                </div>
              ) : sortedProposals.length === 0 ? (
                <div className="py-12 text-center rounded-lg border border-dashed border-border space-y-3 px-4">
                  <FileText className="size-7 text-muted-foreground mx-auto" />
                  <p className="font-semibold text-foreground">Nenhuma proposta disponível</p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => openFullStudio({ source: "blank", templateId: selectedTemplateId })}
                    className="h-11 min-h-11 px-4 text-xs font-semibold"
                  >
                    Abrir em Branco
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-border/60 border-y border-border/60">
                  {sortedProposals.map((prop: any) => {
                    const price = prop.pricing?.total_price_cents || 0;
                    return (
                      <button
                        key={prop.id}
                        type="button"
                        onClick={() => openFullStudio({ source: "proposal", proposalId: prop.id })}
                        className="w-full py-3 px-2 flex items-center justify-between gap-3 text-left hover:bg-muted/40 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                              {prop.title || prop.destination_city}
                            </span>
                            {prop.status === "approved" && (
                              <Badge variant="outline" className="text-2xs shrink-0">
                                Aprovada
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground truncate">
                            {[prop.client_name, prop.destination_city].filter(Boolean).join(" · ")}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-semibold text-foreground tabular-nums">
                            {formatMoney(price)}
                          </span>
                          <ArrowRight className="size-4 text-muted-foreground group-hover:text-primary transition-colors" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ORIGEM 2: CLIENTE DO CRM */}
          {activeTab === "crm" && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Input
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Buscar por nome, CPF/CNPJ ou telefone..."
                    className="h-11 min-h-11 rounded-lg text-xs bg-background pr-8"
                  />
                  {isLoadingCustomers && (
                    <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 size-4 animate-spin motion-reduce:animate-none text-muted-foreground" />
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsQuickCreateOpen((prev) => !prev)}
                  className="h-11 min-h-11 px-3 text-xs font-semibold gap-1 shrink-0"
                >
                  <UserPlus className="size-4" />
                  <span>Novo</span>
                </Button>
              </div>

              {isQuickCreateOpen && (
                <div className="border-y border-border/60 py-4 space-y-3">
                  <span className="text-xs font-semibold text-foreground block">
                    Cadastrar Cliente no CRM
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-xs">Nome Completo *</Label>
                      <Input
                        placeholder="Nome completo do titular"
                        value={quickFullName}
                        onChange={(e) => setQuickFullName(e.target.value)}
                        className="h-11 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">CPF / CNPJ *</Label>
                      <DocumentField
                        mode="dynamic"
                        placeholder="000.000.000-00"
                        value={quickDocument}
                        onChange={(masked) => setQuickDocument(masked)}
                        className="h-11 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">WhatsApp *</Label>
                      <Input
                        placeholder="(49) 99999-9999"
                        value={quickPhone}
                        onChange={(e) => setQuickPhone(e.target.value)}
                        className="h-11 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">E-mail</Label>
                      <Input
                        type="email"
                        placeholder="cliente@email.com"
                        value={quickEmail}
                        onChange={(e) => setQuickEmail(e.target.value)}
                        className="h-11 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Endereço</Label>
                      <Input
                        placeholder="Rua, Número, Cidade - UF"
                        value={quickAddress}
                        onChange={(e) => setQuickAddress(e.target.value)}
                        className="h-11 text-xs"
                      />
                    </div>
                  </div>
                  <Button
                    type="button"
                    onClick={() => {
                      if (!quickFullName.trim() || !quickPhone.trim() || !quickDocument.trim()) {
                        toast.error("Informe nome, CPF e WhatsApp.");
                        return;
                      }
                      quickCreateMutation.mutate({
                        fullName: quickFullName.trim(),
                        phone: quickPhone.trim(),
                        email: quickEmail.trim() || null,
                        document: quickDocument.trim(),
                        addressLine: quickAddress.trim() || null,
                        channel: "travel_contract",
                      });
                    }}
                    disabled={quickCreateMutation.isPending}
                    className="w-full h-11 min-h-11 text-xs font-semibold gap-2"
                  >
                    {quickCreateMutation.isPending ? (
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <Check className="size-4" />
                    )}
                    <span>Salvar e Abrir no Studio</span>
                  </Button>
                </div>
              )}

              {crmCustomers.length === 0 ? (
                <div className="py-10 text-center text-muted-foreground text-xs">
                  {customerSearch.trim()
                    ? `Nenhum cliente encontrado para "${customerSearch}".`
                    : "Nenhum cliente cadastrado."}
                </div>
              ) : (
                <div className="divide-y divide-border/60 border-y border-border/60">
                  {crmCustomers.map((c: any) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => openFullStudio({ source: "crm", customerId: c.id })}
                      className="w-full py-3 px-2 flex items-center justify-between gap-3 text-left hover:bg-muted/40 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="font-semibold text-foreground group-hover:text-primary truncate">
                          {c.fullName || c.full_name || c.name}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {[c.document || c.taxId, c.phone, sanitizeCustomerEmail(c.email)]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <ArrowRight className="size-4 text-muted-foreground group-hover:text-primary shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ORIGEM 3: EM BRANCO / SOB MEDIDA NO STUDIO */}
          {activeTab === "blank" && (
            <div className="space-y-5 pt-2">
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-foreground">Modelo Base</Label>
                <Select value={selectedTemplateId} onValueChange={setSelectedTemplateId}>
                  <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg focus-visible:ring-2 focus-visible:ring-ring">
                    <SelectValue placeholder="Selecione o modelo" />
                  </SelectTrigger>
                  <SelectContent className="rounded-lg text-xs">
                    {ADVANCED_CONTRACT_TEMPLATES.map((tpl) => (
                      <SelectItem key={tpl.id} value={tpl.id}>
                        {tpl.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {configuredPolicies.length > 0 && (
                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-foreground">
                    Política de Cancelamento
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    {configuredPolicies.map((pol) => {
                      const key = pol.policyKey || pol.policyName || "";
                      const active = selectedPolicyKey === key;
                      return (
                        <button
                          key={key || pol.id}
                          type="button"
                          onClick={() => setSelectedPolicyKey(active ? "" : key)}
                          className={`h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            active
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-background text-foreground border-border hover:bg-muted"
                          }`}
                        >
                          {pol.policyName} ({pol.defaultFinePct}%)
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <Button
                type="button"
                onClick={() =>
                  openFullStudio({
                    source: "blank",
                    templateId: selectedTemplateId,
                    policyKey: selectedPolicyKey || undefined,
                  })
                }
                className="w-full h-11 min-h-11 text-xs font-semibold gap-2"
              >
                <span>Abrir no Studio</span>
                <ArrowRight className="size-4" />
              </Button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
