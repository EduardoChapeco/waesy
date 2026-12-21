import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyField } from "@/components/ui/currency-field";
import { Input } from "@/components/ui/input";
import {
  computeVoucherPartiesCompleteness,
  findUniquePersonMatchIndex,
  formatCpfCnpj,
  reconcileVoucherParties,
} from "@/lib/travel/voucher-parties-reconciler";
import type { StoreFinancialAccountDTO } from "@/services/financial-accounts.functions";
import type { OperatorParsedVoucherDTO } from "@/services/travel-lifecycle.functions";

interface VoucherPartiesReviewSectionProps {
  parsedData: OperatorParsedVoucherDTO;
  onChange: (next: OperatorParsedVoucherDTO) => void;
  financialAccounts: StoreFinancialAccountDTO[];
  unallocatedCents: number;
  onNavigateToFinancial: () => void;
  checkDocumentValidity: (
    expiryDate?: string | null,
    travelStart?: string | null,
  ) => { status: string; label: string; tone: string };
}

const SOURCE_LABELS: Record<string, string> = {
  passenger: "Viajante",
  crm: "CRM",
  document_text: "Texto PDF",
  payment_split: "Rateio",
  receipt: "Recibo",
  client: "Titular",
};

export function VoucherPartiesReviewSection({
  parsedData,
  onChange,
  financialAccounts,
  unallocatedCents,
  onNavigateToFinancial,
  checkDocumentValidity,
}: VoucherPartiesReviewSectionProps) {
  const [expandedContractors, setExpandedContractors] = useState<Record<number, boolean>>({});

  const completeness = useMemo(
    () => computeVoucherPartiesCompleteness(parsedData),
    [parsedData],
  );

  const contractors = parsedData.contractors || [];
  const passengers = parsedData.passengers || [];
  const paymentSplits = parsedData.financial_details?.payment_splits || [];

  const handleSyncAllParties = () => {
    const beforeMissing = completeness.items.reduce(
      (acc, item) => acc + item.missingCoreFields.length + item.missingOptionalFields.length,
      0,
    );
    const { reconciled, completeness: nextStats } = reconcileVoucherParties(parsedData);
    const afterMissing = nextStats.items.reduce(
      (acc, item) => acc + item.missingCoreFields.length + item.missingOptionalFields.length,
      0,
    );
    onChange(reconciled);
    const filledCount = Math.max(0, beforeMissing - afterMissing);
    if (filledCount > 0) {
      toast.success(`${filledCount} campo(s) de contratantes preenchido(s) a partir dos viajantes e rateios.`);
    } else {
      toast.info("Contratantes e passageiros já estão sincronizados.");
    }
  };

  const updateContractorField = (
    cIdx: number,
    patch: Partial<NonNullable<OperatorParsedVoucherDTO["contractors"]>[number]>,
  ) => {
    const nextContractors = contractors.map((item, idx) =>
      idx === cIdx ? { ...item, ...patch } : item,
    );
    const updatedContractor = nextContractors[cIdx];

    // Propagação ao vivo para o passageiro correspondente se o campo no passageiro estiver vazio
    let nextPassengers = passengers;
    const matchedPaxIdx = findUniquePersonMatchIndex(updatedContractor, passengers);
    if (matchedPaxIdx >= 0) {
      const pax = passengers[matchedPaxIdx];
      const paxPatch: Partial<typeof pax> = {};
      if (patch.cpf && !pax.cpf) {
        paxPatch.cpf = patch.cpf;
        if (!pax.document) {
          paxPatch.document = patch.cpf;
          paxPatch.document_type = pax.document_type || "cpf";
        }
      }
      if (patch.rg && !pax.rg) paxPatch.rg = patch.rg;
      if (patch.birth_date && !pax.birth_date) paxPatch.birth_date = patch.birth_date;
      if (patch.phone && !pax.phone) paxPatch.phone = patch.phone;
      if (patch.email && !pax.email) paxPatch.email = patch.email;
      if (patch.address && !pax.address) paxPatch.address = patch.address;

      if (Object.keys(paxPatch).length > 0) {
        nextPassengers = passengers.map((p, idx) =>
          idx === matchedPaxIdx ? { ...p, ...paxPatch } : p,
        );
      }
    }

    // Atualiza payer_document em payment_splits correspondente se CPF mudou
    let nextFinancialDetails = parsedData.financial_details;
    if (patch.cpf && paymentSplits.length > 0) {
      const updatedSplits = paymentSplits.map((sp) => {
        const matchIdx = findUniquePersonMatchIndex(
          { name: sp.payer_name, cpf: sp.payer_document },
          [updatedContractor],
        );
        if (matchIdx === 0 && !sp.payer_document) {
          return { ...sp, payer_document: patch.cpf };
        }
        return sp;
      });
      nextFinancialDetails = {
        ...parsedData.financial_details,
        payment_splits: updatedSplits,
      };
    }

    onChange({
      ...parsedData,
      contractors: nextContractors,
      passengers: nextPassengers,
      financial_details: nextFinancialDetails,
    });
  };

  const updatePassengerField = (
    pIdx: number,
    patch: Partial<OperatorParsedVoucherDTO["passengers"][number]>,
  ) => {
    const nextPassengers = passengers.map((item, idx) =>
      idx === pIdx ? { ...item, ...patch } : item,
    );
    const updatedPax = nextPassengers[pIdx];

    // Propagação ao vivo para o contratante correspondente se o campo no contratante estiver vazio
    let nextContractors = contractors;
    const matchedContractorIdx = findUniquePersonMatchIndex(updatedPax, contractors);
    if (matchedContractorIdx >= 0) {
      const c = contractors[matchedContractorIdx];
      const contractorPatch: Partial<typeof c> = {};
      const candidateCpf =
        patch.cpf ||
        (updatedPax.document_type === "cpf" && patch.document
          ? formatCpfCnpj(patch.document, { strictMod11: false }) || patch.document
          : null);
      if (candidateCpf && !c.cpf) contractorPatch.cpf = candidateCpf;
      if (updatedPax.document_type === "rg" && patch.document && !c.rg) {
        contractorPatch.rg = patch.document;
      }
      if (patch.birth_date && !c.birth_date) contractorPatch.birth_date = patch.birth_date;
      if (patch.phone && !c.phone) contractorPatch.phone = patch.phone;
      if (patch.email && !c.email) contractorPatch.email = patch.email;

      if (Object.keys(contractorPatch).length > 0) {
        nextContractors = contractors.map((item, idx) =>
          idx === matchedContractorIdx
            ? { ...item, ...contractorPatch, is_also_passenger: true }
            : item,
        );
      }
    }

    onChange({
      ...parsedData,
      passengers: nextPassengers,
      contractors: nextContractors,
    });
  };

  const handleLinkContractorPayment = (cIdx: number) => {
    const c = contractors[cIdx];
    if (!c) return;
    const alreadyLinked = paymentSplits.some(
      (sp) => findUniquePersonMatchIndex({ name: sp.payer_name, cpf: sp.payer_document }, [c]) === 0,
    );
    if (alreadyLinked) {
      onNavigateToFinancial();
      toast.info("Este contratante já está vinculado ao rateio financeiro.");
      return;
    }

    const defaultAcc = financialAccounts.find((a) => a.is_default) || financialAccounts[0];
    const suggestedAmount =
      c.payment_share_cents && c.payment_share_cents > 0
        ? c.payment_share_cents
        : unallocatedCents > 0
          ? unallocatedCents
          : 0;

    onChange({
      ...parsedData,
      financial_details: {
        ...parsedData.financial_details,
        payment_splits: [
          ...paymentSplits,
          {
            payer_name: c.name || "Contratante",
            payer_document: c.cpf || null,
            pax_group_label: c.name || "Pagador",
            passenger_names: c.linked_passenger_names || (c.is_also_passenger ? [c.name] : []),
            financial_account_id: defaultAcc?.id || null,
            payment_method: defaultAcc?.settlement_channel || "pix",
            custody_holder: defaultAcc?.custody_holder || "agency",
            amount_cents: suggestedAmount,
            installments_count: 1,
            status: "paid",
            receipt_reference: c.payment_method || null,
          },
        ],
      },
    });
    onNavigateToFinancial();
    toast.success("Contratante vinculado ao rateio financeiro.");
  };

  const handlePromotePassengerToContractor = (pIdx: number) => {
    const pax = passengers[pIdx];
    if (!pax?.name) return;
    const existingIdx = findUniquePersonMatchIndex(pax, contractors);
    if (existingIdx >= 0) {
      toast.info("Este passageiro já consta na lista de contratantes.");
      return;
    }
    const derivedCpf =
      pax.cpf ||
      (pax.document_type === "cpf" ? pax.document : formatCpfCnpj(pax.document, { strictMod11: true })) ||
      "";
    const derivedRg = pax.rg || (pax.document_type === "rg" ? pax.document : "") || "";

    onChange({
      ...parsedData,
      contractors: [
        ...contractors,
        {
          name: pax.name,
          cpf: derivedCpf,
          rg: derivedRg,
          birth_date: pax.birth_date || "",
          phone: pax.phone || "",
          email: pax.email || "",
          address: pax.address || "",
          payment_share_cents: 0,
          payment_method: "",
          is_also_passenger: true,
          enrichment_sources: ["passenger"],
        },
      ],
    });
    toast.success(`${pax.name} adicionado aos contratantes com os dados do passageiro.`);
  };

  return (
    <div className="space-y-6">
      {/* ── SEÇÃO 1: CONTRATANTES / PAGADORES (SEM CONTAINERITIS DL-31) ── */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">
                Contratantes e Pagadores ({contractors.length})
              </h3>
              {contractors.length > 0 && (
                <Badge
                  variant="outline"
                  className={
                    completeness.completeContractors === completeness.totalContractors
                      ? "bg-success/10 text-success border-success/30 text-xs"
                      : "bg-warning/10 text-warning-strong border-warning/30 text-xs"
                  }
                >
                  {completeness.completeContractors}/{completeness.totalContractors} completos
                </Badge>
              )}
              {contractors.length > 0 && (
                <Badge variant="secondary" className="text-xs">
                  CPF: {completeness.contractorsWithCpf}/{completeness.totalContractors}
                </Badge>
              )}
              {contractors.length > 0 && (
                <Badge variant="secondary" className="text-xs">
                  Telefone: {completeness.contractorsWithPhone}/{completeness.totalContractors}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Cruzamento automático com passageiros, recibos, rateios e cadastro CRM da agência.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {contractors.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSyncAllParties}
                className="text-xs h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 gap-2 cursor-pointer"
              >
                <RefreshCw className="size-3.5" />
                Sincronizar Dados
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                onChange({
                  ...parsedData,
                  contractors: [
                    ...contractors,
                    {
                      name: "",
                      cpf: "",
                      rg: "",
                      birth_date: "",
                      phone: "",
                      email: "",
                      address: "",
                      payment_share_cents: 0,
                      payment_method: "",
                    },
                  ],
                })
              }
              className="text-xs h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 gap-2 cursor-pointer"
            >
              <Plus className="size-3.5" />
              Adicionar Contratante
            </Button>
          </div>
        </div>

        {contractors.length === 0 ? (
          <div className="p-4 rounded-xl bg-muted/30 text-xs text-muted-foreground">
            Nenhum contratante separado identificado. Adicione manualmente ou promova um passageiro abaixo.
          </div>
        ) : (
          <div className="space-y-3">
            {contractors.map((c, cIdx) => {
              const itemStats = completeness.items[cIdx];
              const hasExtraFilled = Boolean(
                c.rg || c.birth_date || c.address || (c.payment_share_cents && c.payment_share_cents > 0) || c.payment_method,
              );
              const isExpanded = expandedContractors[cIdx] ?? hasExtraFilled;
              const isPaymentLinked = paymentSplits.some(
                (sp) => findUniquePersonMatchIndex({ name: sp.payer_name, cpf: sp.payer_document }, [c]) === 0,
              );
              const nonOcrSources = (c.enrichment_sources || []).filter((s) => s !== "ocr");

              return (
                <div
                  key={cIdx}
                  className="p-4 rounded-xl bg-card border border-border space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="size-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                        {cIdx + 1}
                      </span>
                      <span className="text-xs font-bold text-foreground">
                        {c.name || `Contratante ${cIdx + 1}`}
                      </span>
                      {c.is_also_passenger && (
                        <Badge variant="secondary" className="text-xs gap-1">
                          <UserCheck className="size-3" />
                          Viajante
                        </Badge>
                      )}
                      {itemStats?.isComplete ? (
                        <Badge
                          variant="outline"
                          className="bg-success/10 text-success border-success/30 text-xs gap-1"
                        >
                          <Check className="size-3" />
                          Completo
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="bg-warning/10 text-warning-strong border-warning/30 text-xs gap-1"
                        >
                          <AlertTriangle className="size-3" />
                          Falta:{" "}
                          {(itemStats?.missingCoreFields || [])
                            .map((f) => (f === "cpf" ? "CPF" : "Telefone"))
                            .join(", ")}
                        </Badge>
                      )}
                      {nonOcrSources.map((src) => (
                        <Badge key={src} variant="outline" className="text-xs text-muted-foreground">
                          Via {SOURCE_LABELS[src] || src}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant={isPaymentLinked ? "secondary" : "outline"}
                        size="sm"
                        onClick={() => handleLinkContractorPayment(cIdx)}
                        className="text-xs h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 gap-2 cursor-pointer"
                      >
                        <CreditCard className="size-3.5" />
                        {isPaymentLinked ? "Ver Pagamento" : "Vincular Pagamento"}
                      </Button>
                      <button
                        type="button"
                        aria-label={isExpanded ? "Ocultar detalhes do contratante" : "Expandir detalhes do contratante"}
                        onClick={() =>
                          setExpandedContractors((prev) => ({
                            ...prev,
                            [cIdx]: !isExpanded,
                          }))
                        }
                        className="size-11 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/60 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remover contratante ${c.name || cIdx + 1}`}
                        onClick={() => {
                          const next = contractors.filter((_, idx) => idx !== cIdx);
                          onChange({ ...parsedData, contractors: next });
                        }}
                        className="size-11 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>

                  {/* Linha Principal: Nome, CPF, Telefone, E-mail */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground block mb-1">
                        Nome Completo
                      </label>
                      <Input
                        value={c.name || ""}
                        onChange={(e) => updateContractorField(cIdx, { name: e.target.value })}
                        placeholder="Nome do contratante"
                        className="text-xs h-11 sm:h-9"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground block mb-1">
                        CPF / CNPJ
                      </label>
                      <Input
                        value={c.cpf || ""}
                        onChange={(e) => updateContractorField(cIdx, { cpf: e.target.value })}
                        placeholder="000.000.000-00"
                        className="text-xs h-11 sm:h-9 font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground block mb-1">
                        Telefone / WhatsApp
                      </label>
                      <Input
                        value={c.phone || ""}
                        onChange={(e) => updateContractorField(cIdx, { phone: e.target.value })}
                        placeholder="(00) 90000-0000"
                        className="text-xs h-11 sm:h-9"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground block mb-1">
                        E-mail
                      </label>
                      <Input
                        type="email"
                        value={c.email || ""}
                        onChange={(e) => updateContractorField(cIdx, { email: e.target.value })}
                        placeholder="email@cliente.com"
                        className="text-xs h-11 sm:h-9"
                      />
                    </div>
                  </div>

                  {/* Detalhes Expansíveis: RG, Nascimento, Endereço, Cota, Forma de Pagamento */}
                  {isExpanded && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-border/50">
                      <div>
                        <label className="text-xs font-semibold text-muted-foreground block mb-1">
                          RG
                        </label>
                        <Input
                          value={c.rg || ""}
                          onChange={(e) => updateContractorField(cIdx, { rg: e.target.value })}
                          placeholder="Número do RG"
                          className="text-xs h-11 sm:h-9 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-muted-foreground block mb-1">
                          Nascimento
                        </label>
                        <Input
                          type="date"
                          value={c.birth_date || ""}
                          onChange={(e) => updateContractorField(cIdx, { birth_date: e.target.value })}
                          className="text-xs h-11 sm:h-9"
                        />
                      </div>
                      <div className="lg:col-span-2">
                        <label className="text-xs font-semibold text-muted-foreground block mb-1">
                          Endereço Completo
                        </label>
                        <Input
                          value={c.address || ""}
                          onChange={(e) => updateContractorField(cIdx, { address: e.target.value })}
                          placeholder="Rua, número, bairro, cidade - UF"
                          className="text-xs h-11 sm:h-9"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-muted-foreground block mb-1">
                          Cota / Valor (R$)
                        </label>
                        <CurrencyField
                          compact
                          value={c.payment_share_cents ?? 0}
                          onChange={(cents) =>
                            updateContractorField(cIdx, { payment_share_cents: cents ?? 0 })
                          }
                          className="text-xs h-11 sm:h-9"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── SEÇÃO 2: PASSAGEIROS DA VIAGEM ── */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-primary" />
            <h3 className="text-sm font-bold text-foreground">
              Passageiros da Viagem ({passengers.length})
            </h3>
            <Badge variant="secondary" className="text-xs">
              Com Doc: {completeness.passengersWithDocument}/{completeness.totalPassengers}
            </Badge>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              onChange({
                ...parsedData,
                passengers: [
                  ...passengers,
                  {
                    name: "",
                    document_type: "cpf",
                    document: "",
                    cpf: "",
                    document_expiry: "",
                    birth_date: "",
                    nationality: "Brasileira",
                    phone: "",
                    email: "",
                    seat: "",
                    is_lead: false,
                  },
                ],
              })
            }
            className="text-xs h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 gap-2 cursor-pointer"
          >
            <Plus className="size-3.5" />
            Adicionar Passageiro
          </Button>
        </div>

        <div className="space-y-3">
          {passengers.map((pax, index) => {
            const validity = checkDocumentValidity(
              pax.document_expiry,
              parsedData.travel_start_date,
            );
            const isContractor = findUniquePersonMatchIndex(pax, contractors) >= 0;

            return (
              <div
                key={index}
                className="p-4 rounded-xl bg-card border border-border space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="size-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                      {index + 1}
                    </span>
                    <span className="text-xs font-bold text-foreground">
                      {pax.name || `Passageiro ${index + 1}`}
                    </span>
                    {(pax.traveler_role === "titular" || pax.is_lead) && (
                      <Badge variant="secondary" className="text-xs">
                        Titular
                      </Badge>
                    )}
                    {pax.traveler_role === "crianca" && (
                      <Badge variant="outline" className="text-xs">
                        Criança
                      </Badge>
                    )}
                    {pax.traveler_role === "bebe" && (
                      <Badge variant="outline" className="text-xs">
                        Bebê
                      </Badge>
                    )}
                    {pax.traveler_role === "pet" && (
                      <Badge variant="outline" className="text-xs">
                        Pet
                      </Badge>
                    )}
                    {pax.room_number && (
                      <Badge variant="outline" className="text-xs">
                        {pax.room_number}
                      </Badge>
                    )}
                    {isContractor && (
                      <Badge variant="outline" className="text-xs text-primary border-primary/30 bg-primary/5">
                        Contratante
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {validity.status === "warning" && (
                      <Badge className="bg-warning/10 text-warning-strong border-warning/30 text-xs gap-1">
                        <AlertTriangle className="size-3" /> {validity.label}
                      </Badge>
                    )}
                    {validity.status === "expired" && (
                      <Badge className="bg-destructive/10 text-destructive border-destructive/30 text-xs gap-1">
                        <AlertCircle className="size-3" /> {validity.label}
                      </Badge>
                    )}
                    {validity.status === "ok" && (
                      <Badge className="bg-success/10 text-success border-success/30 text-xs gap-1">
                        <Check className="size-3" /> {validity.label}
                      </Badge>
                    )}
                    {!isContractor && pax.name && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handlePromotePassengerToContractor(index)}
                        className="text-xs h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 text-primary cursor-pointer"
                      >
                        + Contratante
                      </Button>
                    )}
                    <button
                      type="button"
                      aria-label={`Remover passageiro ${pax.name || index + 1}`}
                      onClick={() =>
                        onChange({
                          ...parsedData,
                          passengers: passengers.filter((_, i) => i !== index),
                        })
                      }
                      className="size-11 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Nome Completo
                    </label>
                    <Input
                      value={pax.name || ""}
                      onChange={(e) => updatePassengerField(index, { name: e.target.value })}
                      className="text-xs h-11 sm:h-9"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Tipo de Documento
                    </label>
                    <select
                      value={pax.document_type || ""}
                      onChange={(e) =>
                        updatePassengerField(index, { document_type: e.target.value || null })
                      }
                      className="w-full text-xs h-11 sm:h-9 px-3 rounded-md border border-input bg-background text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">Não informado no voucher</option>
                      <option value="passport">Passaporte</option>
                      <option value="rg">RG</option>
                      <option value="cnh">CNH</option>
                      <option value="cpf">CPF</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Número do Documento
                    </label>
                    <Input
                      value={pax.document || ""}
                      onChange={(e) => updatePassengerField(index, { document: e.target.value })}
                      placeholder="Somente se constar no doc"
                      className="text-xs h-11 sm:h-9 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Bilhete Aéreo (ETK)
                    </label>
                    <Input
                      value={pax.ticket_number || ""}
                      onChange={(e) => updatePassengerField(index, { ticket_number: e.target.value })}
                      placeholder="Ex: 9572315171486"
                      className="text-xs h-11 sm:h-9 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Telefone
                    </label>
                    <Input
                      value={pax.phone || ""}
                      onChange={(e) => updatePassengerField(index, { phone: e.target.value })}
                      placeholder="(00) 90000-0000"
                      className="text-xs h-11 sm:h-9"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Idade / Categoria
                    </label>
                    <Input
                      value={[pax.age != null ? `${pax.age} anos` : null, pax.age_category]
                        .filter(Boolean)
                        .join(" · ")}
                      onChange={(e) => updatePassengerField(index, { age_category: e.target.value })}
                      placeholder="Ex: 39 anos · Adulto"
                      className="text-xs h-11 sm:h-9"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Validade do Documento
                    </label>
                    <Input
                      type="date"
                      value={pax.document_expiry || ""}
                      onChange={(e) => updatePassengerField(index, { document_expiry: e.target.value })}
                      className="text-xs h-11 sm:h-9"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Data de Nascimento
                    </label>
                    <Input
                      type="date"
                      value={pax.birth_date || ""}
                      onChange={(e) => updatePassengerField(index, { birth_date: e.target.value })}
                      className="text-xs h-11 sm:h-9"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      {pax.document_type === "passport" ? "CPF Complementar" : "Assento Marcado"}
                    </label>
                    {pax.document_type === "passport" ? (
                      <Input
                        value={pax.cpf || ""}
                        onChange={(e) => updatePassengerField(index, { cpf: e.target.value })}
                        placeholder="000.000.000-00"
                        className="text-xs h-11 sm:h-9 font-mono"
                      />
                    ) : (
                      <Input
                        value={pax.seat || ""}
                        onChange={(e) => updatePassengerField(index, { seat: e.target.value })}
                        placeholder="Ex: 14B"
                        className="text-xs h-11 sm:h-9 uppercase font-mono"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-border/60">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Papel no Grupo
                    </label>
                    <select
                      value={pax.traveler_role || (pax.is_lead ? "titular" : "acompanhante")}
                      onChange={(e) => {
                        const role = e.target.value as "titular" | "acompanhante" | "crianca" | "bebe" | "pet";
                        updatePassengerField(index, {
                          traveler_role: role,
                          is_lead: role === "titular",
                        });
                      }}
                      className="w-full text-xs h-11 sm:h-9 px-3 rounded-md border border-input bg-background text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="titular">Titular do Quarto</option>
                      <option value="acompanhante">Acompanhante</option>
                      <option value="crianca">Criança</option>
                      <option value="bebe">Bebê</option>
                      <option value="pet">Pet</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Quarto / UH
                    </label>
                    <Input
                      value={pax.room_number || ""}
                      onChange={(e) => updatePassengerField(index, { room_number: e.target.value as any })}
                      placeholder="Ex: Quarto 1"
                      className="text-xs h-11 sm:h-9"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Família / Núcleo
                    </label>
                    <Input
                      value={pax.family_group || ""}
                      onChange={(e) => updatePassengerField(index, { family_group: e.target.value })}
                      placeholder="Ex: Família Silva"
                      className="text-xs h-11 sm:h-9"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Responsável (Criança/Pet)
                    </label>
                    <Input
                      list={`guardians-${index}`}
                      value={pax.guardian_name || ""}
                      onChange={(e) => updatePassengerField(index, { guardian_name: e.target.value })}
                      placeholder="Nome do titular responsável"
                      className="text-xs h-11 sm:h-9"
                    />
                    <datalist id={`guardians-${index}`}>
                      {passengers
                        .filter((other, otherIdx) => otherIdx !== index && other.name && other.traveler_role !== "crianca" && other.traveler_role !== "bebe" && other.traveler_role !== "pet")
                        .map((other, optIdx) => (
                          <option key={optIdx} value={other.name} />
                        ))}
                    </datalist>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
