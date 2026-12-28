import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyField } from "@/components/ui/currency-field";
import { Input } from "@/components/ui/input";
import { DocumentField } from "@/components/ui/document-field";
import {
  computeVoucherPartiesCompleteness,
  type ReconcilableContractor,
} from "@/lib/travel/voucher-parties-reconciler";
import { updateTripContractors } from "@/services/travel-lifecycle.functions";

interface TripContractorsPanelProps {
  tripId: string;
  initialContractors: ReconcilableContractor[];
  onSaved: () => Promise<void> | void;
}

export function TripContractorsPanel({
  tripId,
  initialContractors,
  onSaved,
}: TripContractorsPanelProps) {
  const [contractors, setContractors] = useState<ReconcilableContractor[]>(initialContractors);
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    setContractors(initialContractors);
    setIsDirty(false);
  }, [initialContractors]);

  const completeness = useMemo(
    () =>
      computeVoucherPartiesCompleteness({
        contractors,
        passengers: [],
      }),
    [contractors],
  );

  const handleSave = async (enrichFromCrmAndPassengers: boolean) => {
    const validRows = contractors.filter((c) => c.name && c.name.trim().length > 0);
    setIsSaving(true);
    try {
      const res = await updateTripContractors({
        data: {
          tripId,
          contractors: validRows.map((c) => ({
            name: c.name.trim(),
            cpf: c.cpf || null,
            rg: c.rg || null,
            birth_date: c.birth_date || null,
            phone: c.phone || null,
            email: c.email || null,
            address: c.address || null,
            payment_share_cents: c.payment_share_cents ? Math.max(0, Math.round(c.payment_share_cents)) : null,
            payment_method: c.payment_method || null,
            is_also_passenger: Boolean(c.is_also_passenger),
            crm_customer_id: c.crm_customer_id || null,
            enrichment_sources: Array.isArray(c.enrichment_sources) ? c.enrichment_sources : null,
            linked_passenger_names: Array.isArray(c.linked_passenger_names) ? c.linked_passenger_names : null,
          })),
          enrichFromCrmAndPassengers,
        },
      });
      if (res.success) {
        setContractors(res.contractors || []);
        setIsDirty(false);
        toast.success(
          enrichFromCrmAndPassengers
            ? "Contratantes enriquecidos com viajantes/CRM e salvos na reserva."
            : "Contratantes salvos na reserva.",
        );
        await onSaved();
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar contratantes da viagem.");
    } finally {
      setIsSaving(false);
    }
  };

  const updateRow = (idx: number, patch: Partial<ReconcilableContractor>) => {
    setContractors((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
    setIsDirty(true);
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Users className="size-4 text-primary shrink-0" />
              <span>Contratantes</span>
              <Badge variant="secondary" className="text-xs font-mono tabular-nums">
                {contractors.length}
              </Badge>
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
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {contractors.length > 0 && (
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => handleSave(true)}
              className="rounded-lg text-xs font-semibold gap-2 h-11 px-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isSaving ? (
                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
              ) : (
                <RefreshCw className="size-3.5" />
              )}
              <span>Sincronizar CRM</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={isSaving}
            onClick={() => {
              setContractors((prev) => [
                ...prev,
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
              ]);
              setIsDirty(true);
            }}
            className="rounded-lg text-xs font-semibold gap-2 h-11 px-3 cursor-pointer"
          >
            <Plus className="size-3.5" />
            <span>Adicionar Contratante</span>
          </Button>
          {isDirty && (
            <Button
              type="button"
              disabled={isSaving}
              onClick={() => handleSave(false)}
              className="rounded-lg text-xs font-semibold gap-2 h-11 px-4 cursor-pointer"
            >
              {isSaving ? (
                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
              ) : (
                <Save className="size-3.5" />
              )}
              <span>Salvar Alterações</span>
            </Button>
          )}
        </div>
      </div>

      {contractors.length === 0 ? (
        <div className="p-4 rounded-xl bg-muted/30 text-xs text-muted-foreground">
          Nenhum contratante registrado separadamente nesta reserva.
        </div>
      ) : (
        <div className="space-y-3">
          {contractors.map((c, idx) => {
            const itemStats = completeness.items[idx];
            return (
              <div
                key={idx}
                className="p-4 rounded-xl bg-card border border-border space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="size-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <span className="text-xs font-bold text-foreground">
                      {c.name || `Contratante ${idx + 1}`}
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
                  </div>
                  <button
                    type="button"
                    aria-label={`Remover contratante ${c.name || idx + 1}`}
                    onClick={() => {
                      setContractors((prev) => prev.filter((_, i) => i !== idx));
                      setIsDirty(true);
                    }}
                    className="size-11 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Nome Completo
                    </label>
                    <Input
                      value={c.name || ""}
                      onChange={(e) => updateRow(idx, { name: e.target.value })}
                      className="text-xs h-11 sm:h-9"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      CPF / CNPJ
                    </label>
                    <DocumentField
                      mode="dynamic"
                      value={c.cpf || ""}
                      onChange={(masked) => updateRow(idx, { cpf: masked })}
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
                      onChange={(e) => updateRow(idx, { phone: e.target.value })}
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
                      onChange={(e) => updateRow(idx, { email: e.target.value })}
                      placeholder="email@cliente.com"
                      className="text-xs h-11 sm:h-9"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      RG
                    </label>
                    <Input
                      value={c.rg || ""}
                      onChange={(e) => updateRow(idx, { rg: e.target.value })}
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
                      onChange={(e) => updateRow(idx, { birth_date: e.target.value })}
                      className="text-xs h-11 sm:h-9"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Endereço
                    </label>
                    <Input
                      value={c.address || ""}
                      onChange={(e) => updateRow(idx, { address: e.target.value })}
                      placeholder="Rua, número, cidade - UF"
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
                      onChange={(cents) => updateRow(idx, { payment_share_cents: cents ?? 0 })}
                      className="text-xs h-11 sm:h-9"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
