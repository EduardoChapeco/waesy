import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Compass, Loader2, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  configureContractSigners,
  getLeadQualification,
  listContractSigners,
  upsertLeadQualification,
} from "@/services/travel-continuous-flow.functions";
import { formatMoney } from "@/lib/money";

export function TravelLeadQualificationSheet({
  open,
  onOpenChange,
  leadId,
  leadName,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leadId: string;
  leadName?: string;
  onSaved?: () => void;
}) {
  const [nicheCategory, setNicheCategory] = useState<"pacote_completo" | "somente_aereo" | "cruzeiro" | "eurotrip" | "locacao_carro" | "seguro_viagem" | "hospedagem" | "outro">("pacote_completo");
  const [originCity, setOriginCity] = useState("");
  const [destinationsText, setDestinationsText] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [paxAdults, setPaxAdults] = useState(2);
  const [paxChildren, setPaxChildren] = useState(0);
  const [hotelStarsMin, setHotelStarsMin] = useState(4);
  const [budgetReais, setBudgetReais] = useState("");
  const [qualificationScore, setQualificationScore] = useState(70);
  const [specialNotes, setSpecialNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: existing, isLoading } = useQuery({
    queryKey: ["travel-lead-qualification", leadId],
    queryFn: () => getLeadQualification({ data: { leadId } }),
    enabled: open && Boolean(leadId),
  });

  useEffect(() => {
    if (!existing) return;
    setNicheCategory((existing.niche_category as any) || "pacote_completo");
    setOriginCity(existing.origin_city || "");
    setDestinationsText(Array.isArray(existing.destination_cities) ? existing.destination_cities.join(", ") : "");
    setDepartureDate(existing.preferred_departure_date || "");
    setReturnDate(existing.preferred_return_date || "");
    setPaxAdults(Number(existing.pax_adults || 2));
    setPaxChildren(Number(existing.pax_children || 0));
    setHotelStarsMin(Number(existing.hotel_stars_min || 4));
    setBudgetReais(existing.budget_max_cents ? String(Math.round(existing.budget_max_cents / 100)) : "");
    setQualificationScore(Number(existing.qualification_score ?? 70));
    setSpecialNotes(existing.special_notes || "");
  }, [existing]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadId) return;
    setSaving(true);
    try {
      const destList = destinationsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await upsertLeadQualification({
        data: {
          leadId,
          nicheCategory,
          originCity: originCity.trim() || null,
          destinationCities: destList,
          preferredDepartureDate: /^\d{4}-\d{2}-\d{2}$/.test(departureDate) ? departureDate : null,
          preferredReturnDate: /^\d{4}-\d{2}-\d{2}$/.test(returnDate) ? returnDate : null,
          paxAdults: Math.max(1, paxAdults),
          paxChildren: Math.max(0, paxChildren),
          hotelStarsMin: Math.min(5, Math.max(1, hotelStarsMin)),
          budgetMaxCents: budgetReais.trim() ? Math.max(0, Math.round(Number(budgetReais) * 100)) : null,
          qualificationScore: Math.min(100, Math.max(0, qualificationScore)),
          specialNotes: specialNotes.trim() || null,
        },
      });
      if (res.syncWarning) {
        toast.warning(res.syncWarning);
      } else {
        toast.success("Qualificação estruturada salva e sincronizada com o radar.");
      }
      onSaved?.();
      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar qualificação.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg p-6 overflow-y-auto space-y-5">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <Compass className="size-4 text-primary" />
            <span>Qualificação Turística</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            {leadName || "Lead"} · Alimenta automaticamente o Radar de Oportunidades e o funil CRM.
          </SheetDescription>
        </SheetHeader>

        {isLoading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            <span>Carregando qualificação...</span>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Categoria</Label>
              <Select value={nicheCategory} onValueChange={(v) => setNicheCategory(v as any)}>
                <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pacote_completo">Pacote Completo</SelectItem>
                  <SelectItem value="somente_aereo">Somente Aéreo</SelectItem>
                  <SelectItem value="hospedagem">Hospedagem / Resort</SelectItem>
                  <SelectItem value="cruzeiro">Cruzeiro</SelectItem>
                  <SelectItem value="eurotrip">Eurotrip / Roteiro</SelectItem>
                  <SelectItem value="seguro_viagem">Seguro Viagem</SelectItem>
                  <SelectItem value="locacao_carro">Locação de Carro</SelectItem>
                  <SelectItem value="outro">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Origem</Label>
                <Input value={originCity} onChange={(e) => setOriginCity(e.target.value)} placeholder="Ex: Chapecó / GRU" className="h-11 text-xs rounded-lg" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Destinos (separados por vírgula)</Label>
                <Input value={destinationsText} onChange={(e) => setDestinationsText(e.target.value)} placeholder="Maceió, Cancun..." className="h-11 text-xs rounded-lg" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Ida Preferencial</Label>
                <Input type="date" value={departureDate} onChange={(e) => setDepartureDate(e.target.value)} className="h-11 text-xs rounded-lg" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Volta Preferencial</Label>
                <Input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} className="h-11 text-xs rounded-lg" />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Adultos</Label>
                <Input type="number" min={1} max={50} value={paxAdults} onChange={(e) => setPaxAdults(Number(e.target.value) || 1)} className="h-11 text-xs font-mono rounded-lg" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Crianças</Label>
                <Input type="number" min={0} max={50} value={paxChildren} onChange={(e) => setPaxChildren(Number(e.target.value) || 0)} className="h-11 text-xs font-mono rounded-lg" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Estrelas Mín.</Label>
                <Input type="number" min={1} max={5} value={hotelStarsMin} onChange={(e) => setHotelStarsMin(Number(e.target.value) || 3)} className="h-11 text-xs font-mono rounded-lg" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Score (0–100)</Label>
                <Input type="number" min={0} max={100} value={qualificationScore} onChange={(e) => setQualificationScore(Number(e.target.value) || 0)} className="h-11 text-xs font-mono rounded-lg" />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Orçamento Máximo (R$)</Label>
              <Input type="number" min={0} value={budgetReais} onChange={(e) => setBudgetReais(e.target.value)} placeholder="Ex: 12000" className="h-11 text-xs font-mono rounded-lg" />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Restrições e Notas</Label>
              <Textarea value={specialNotes} onChange={(e) => setSpecialNotes(e.target.value)} rows={3} placeholder="Preferências de voo, hotel, datas flexíveis..." className="text-xs rounded-lg" />
            </div>

            <Button type="submit" disabled={saving} className="w-full h-11 min-h-11 text-xs font-semibold rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" /> : null}
              Salvar Qualificação
            </Button>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

interface SignerDraft {
  signerRole: "primary_contractor" | "payer" | "legal_guardian" | "witness";
  fullName: string;
  cpfCnpj: string;
  email: string;
  whatsapp: string;
  sharePercentage: number;
  paymentMethod: "pix" | "card" | "boleto" | "cash" | "transfer" | "other";
}

export function TravelContractSignersSheet({
  open,
  onOpenChange,
  contractId,
  contractTitle,
  totalValueCents,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contractId: string;
  contractTitle?: string;
  totalValueCents: number;
  onSaved?: () => void;
}) {
  const [signers, setSigners] = useState<SignerDraft[]>([]);
  const [saving, setSaving] = useState(false);

  const { data: existingSigners = [], isLoading, refetch } = useQuery({
    queryKey: ["travel-contract-signers", contractId],
    queryFn: () => listContractSigners({ data: { contractId } }),
    enabled: open && Boolean(contractId),
  });

  useEffect(() => {
    if (!open) return;
    if (existingSigners.length > 0) {
      setSigners(
        existingSigners.map((s: any) => ({
          signerRole:
            s.signer_role === "payer" ||
            s.signer_role === "legal_guardian" ||
            s.signer_role === "witness" ||
            s.signer_role === "primary_contractor"
              ? s.signer_role
              : "primary_contractor",
          fullName: s.full_name || "",
          cpfCnpj: s.cpf_cnpj || "",
          email: s.email || "",
          whatsapp: s.whatsapp || "",
          sharePercentage: Number(s.share_percentage || 100),
          paymentMethod: s.payment_method || "pix",
        })),
      );
    } else {
      setSigners([
        {
          signerRole: "primary_contractor",
          fullName: "",
          cpfCnpj: "",
          email: "",
          whatsapp: "",
          sharePercentage: 100,
          paymentMethod: "pix",
        },
      ]);
    }
  }, [open, existingSigners]);

  const totalPct = signers.reduce((sum, s) => sum + Number(s.sharePercentage || 0), 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractId || signers.length === 0) return;
    if (Math.abs(totalPct - 100) > 0.01) {
      toast.error(`As cotas devem somar 100% (atual: ${totalPct.toFixed(1)}%).`);
      return;
    }
    setSaving(true);
    try {
      let remaining = Math.max(0, Math.round(totalValueCents));
      const payloadSigners = signers.map((s, idx) => {
        const isLast = idx === signers.length - 1;
        const shareAmountCents = isLast
          ? remaining
          : Math.round((totalValueCents * s.sharePercentage) / 100);
        remaining -= shareAmountCents;
        return {
          signerRole: s.signerRole,
          fullName: s.fullName.trim(),
          cpfCnpj: s.cpfCnpj.trim(),
          email: s.email.trim() || null,
          whatsapp: s.whatsapp.trim() || null,
          sharePercentage: s.sharePercentage,
          shareAmountCents: Math.max(0, shareAmountCents),
          paymentMethod: s.paymentMethod,
        };
      });
      await configureContractSigners({ data: { contractId, signers: payloadSigners } });
      toast.success(`${payloadSigners.length} signatário(s) pagador(es) salvos.`);
      await refetch();
      onSaved?.();
      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar signatários.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl p-6 overflow-y-auto space-y-5">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <Users className="size-4 text-primary" />
            <span>Múltiplos Signatários Pagadores</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            {contractTitle || "Contrato"} · Total {formatMoney(totalValueCents)} · Soma atual: {totalPct.toFixed(1)}%
          </SheetDescription>
        </SheetHeader>

        {isLoading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            <span>Carregando signatários...</span>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            {signers.length === 0 ? (
              <EmptyState title="Nenhum signatário" description="Adicione ao menos um pagador titular." />
            ) : (
              <div className="divide-y divide-border/60 border-t border-b border-border/60">
                {signers.map((signer, idx) => (
                  <div key={idx} className="py-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="text-xs">
                        Pagador #{idx + 1}
                      </Badge>
                      {signers.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => setSigners((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`Remover pagador ${idx + 1}`}
                          className="size-11 min-h-11 min-w-11 text-destructive cursor-pointer"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        value={signer.fullName}
                        onChange={(e) =>
                          setSigners((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, fullName: e.target.value } : row)),
                          )
                        }
                        placeholder="Nome completo"
                        className="h-11 text-xs rounded-lg"
                      />
                      <Input
                        value={signer.cpfCnpj}
                        onChange={(e) =>
                          setSigners((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, cpfCnpj: e.target.value } : row)),
                          )
                        }
                        placeholder="CPF ou CNPJ"
                        className="h-11 text-xs font-mono rounded-lg"
                      />
                      <Input
                        value={signer.email}
                        onChange={(e) =>
                          setSigners((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, email: e.target.value } : row)),
                          )
                        }
                        placeholder="E-mail (opcional)"
                        className="h-11 text-xs rounded-lg"
                      />
                      <Input
                        type="number"
                        min={1}
                        max={100}
                        step={0.5}
                        value={signer.sharePercentage}
                        onChange={(e) =>
                          setSigners((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, sharePercentage: Number(e.target.value) || 0 } : row,
                            ),
                          )
                        }
                        placeholder="% da cota"
                        className="h-11 text-xs font-mono rounded-lg"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setSigners((prev) => [
                    ...prev,
                    {
                      signerRole: "payer",
                      fullName: "",
                      cpfCnpj: "",
                      email: "",
                      whatsapp: "",
                      sharePercentage: Math.max(0, 100 - totalPct),
                      paymentMethod: "pix",
                    },
                  ])
                }
                className="h-11 min-h-11 px-4 text-xs font-semibold gap-1 rounded-lg cursor-pointer"
              >
                <Plus className="size-4" />
                <span>Adicionar Pagador</span>
              </Button>
              <Button
                type="submit"
                variant="secondary"
                disabled={saving || signers.length === 0}
                className="flex-1 h-11 min-h-11 text-xs font-semibold rounded-lg cursor-pointer"
              >
                {saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" /> : null}
                Salvar Signatários
              </Button>
            </div>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
