import { useState } from "react";
import { Building2, Loader2, Plus, RefreshCw, ScanLine, Trash2, User, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createEmptyPassenger,
  createEmptyPayer,
  type ContractPassengerDraft,
  type ContractPayerDraft,
} from "@/lib/contracts/contract-parties-model";
import { formatPhone, maskCpfProgressive } from "@/lib/document-validator";
import { readFileAsDataUrl } from "@/lib/media-utils";
import { extractContractDataFromOcr } from "@/services/contracts.functions";

interface ContractPayersAndTravelersPanelProps {
  payers: ContractPayerDraft[];
  passengers: ContractPassengerDraft[];
  isLocked: boolean;
  onChangePayers: (next: ContractPayerDraft[]) => void;
  onChangePassengers: (next: ContractPassengerDraft[]) => void;
  onSyncAndRecompile: () => void;
}

export function ContractPayersAndTravelersPanel({
  payers,
  passengers,
  isLocked,
  onChangePayers,
  onChangePassengers,
  onSyncAndRecompile,
}: ContractPayersAndTravelersPanelProps) {
  const [ocrLoadingKey, setOcrLoadingKey] = useState<string | null>(null);

  const updatePayer = (idx: number, patch: Partial<ContractPayerDraft>) => {
    onChangePayers(payers.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const updatePassenger = (idx: number, patch: Partial<ContractPassengerDraft>) => {
    onChangePassengers(passengers.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleQuickOcr = async (
    target: { kind: "payer" | "passenger"; idx: number },
    file: File | undefined,
  ) => {
    if (!file || isLocked) return;
    if (file.size > 9 * 1024 * 1024) {
      toast.error("O documento deve ter no máximo 9 MB.");
      return;
    }
    const key = `${target.kind}:${target.idx}`;
    setOcrLoadingKey(key);
    try {
      const base64 = (await readFileAsDataUrl(file)).split(",")[1] || "";
      const mimeType =
        file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");
      const extracted = await extractContractDataFromOcr({
        data: { base64, mimeType },
      });

      if (target.kind === "payer") {
        const current = payers[target.idx];
        if (!current) return;
        const cleanDigits = String(extracted.document || "").replace(/\D+/g, "");
        const isCnpj = cleanDigits.length === 14;
        updatePayer(target.idx, {
          personType: isCnpj ? "pj" : current.personType,
          name: extracted.name || current.name,
          legalName: isCnpj ? extracted.name || current.legalName : current.legalName,
          document: extracted.document || current.document,
          birthDate: extracted.birthDate || current.birthDate,
          address: extracted.address || current.address,
        });
      } else {
        const current = passengers[target.idx];
        if (!current) return;
        updatePassenger(target.idx, {
          name: extracted.name || current.name,
          document: extracted.document || current.document,
          birthDate: extracted.birthDate || current.birthDate,
        });
      }
      toast.success("Documento lido via OCR e preenchido.");
    } catch (err: any) {
      toast.error(err?.message || "Falha na leitura OCR do documento.");
    } finally {
      setOcrLoadingKey(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Seção 1: Contratantes / Pagadores (PF ou PJ) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
            <User className="size-3.5 text-primary" />
            Contratantes / Pagadores ({payers.length})
          </span>
          {!isLocked && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChangePayers([...payers, createEmptyPayer("pf")])}
              className="h-11 sm:h-8 px-2 text-xs gap-1"
            >
              <Plus className="size-3.5" />
              Pagador
            </Button>
          )}
        </div>

        {payers.map((payer, idx) => (
          <div key={payer.id} className="rounded-lg bg-muted/30 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Select
                disabled={isLocked}
                value={payer.personType}
                onValueChange={(val: "pf" | "pj") => updatePayer(idx, { personType: val })}
              >
                <SelectTrigger className="h-11 sm:h-8 text-xs bg-background w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pf">Pessoa Física (PF)</SelectItem>
                  <SelectItem value="pj">Empresa (PJ / CNPJ)</SelectItem>
                </SelectContent>
              </Select>

              <div className="flex items-center gap-1">
                {!isLocked && (
                  <label className="inline-flex items-center gap-1 px-2 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer">
                    {ocrLoadingKey === `payer:${idx}` ? (
                      <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <ScanLine className="size-3.5" />
                    )}
                    <span>OCR</span>
                    <input
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      className="sr-only"
                      onChange={(e) => {
                        handleQuickOcr({ kind: "payer", idx }, e.target.files?.[0]);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                )}
                {!isLocked && payers.length > 1 && (
                  <button
                    type="button"
                    aria-label="Remover pagador"
                    onClick={() => onChangePayers(payers.filter((_, i) => i !== idx))}
                    className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            {payer.personType === "pj" ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-medium text-foreground">
                  <Building2 className="size-3.5 text-primary" />
                  Dados da Empresa Contratante
                </div>
                <Input
                  disabled={isLocked}
                  placeholder="Razão Social"
                  value={payer.legalName}
                  onChange={(e) =>
                    updatePayer(idx, {
                      legalName: e.target.value,
                      name: payer.name || e.target.value,
                    })
                  }
                  className="h-11 sm:h-9 text-xs bg-background"
                />
                <Input
                  disabled={isLocked}
                  placeholder="CNPJ"
                  value={payer.document}
                  onChange={(e) => updatePayer(idx, { document: e.target.value })}
                  className="h-11 sm:h-9 text-xs bg-background"
                />
                <Input
                  disabled={isLocked}
                  placeholder="Nome do Representante Legal"
                  value={payer.legalRepresentativeName}
                  onChange={(e) => updatePayer(idx, { legalRepresentativeName: e.target.value })}
                  className="h-11 sm:h-9 text-xs bg-background"
                />
                <Input
                  disabled={isLocked}
                  placeholder="CPF do Representante"
                  value={payer.legalRepresentativeCpf}
                  onChange={(e) =>
                    updatePayer(idx, { legalRepresentativeCpf: maskCpfProgressive(e.target.value) })
                  }
                  className="h-11 sm:h-9 text-xs bg-background"
                />
              </div>
            ) : (
              <div className="space-y-2">
                <Input
                  disabled={isLocked}
                  placeholder="Nome completo do pagador"
                  value={payer.name}
                  onChange={(e) => updatePayer(idx, { name: e.target.value })}
                  className="h-11 sm:h-9 text-xs bg-background"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    disabled={isLocked}
                    placeholder="CPF"
                    value={payer.document}
                    onChange={(e) =>
                      updatePayer(idx, { document: maskCpfProgressive(e.target.value) })
                    }
                    className="h-11 sm:h-9 text-xs bg-background"
                  />
                  <Input
                    disabled={isLocked}
                    placeholder="Nascimento (DD/MM/AAAA)"
                    value={payer.birthDate}
                    onChange={(e) => updatePayer(idx, { birthDate: e.target.value })}
                    className="h-11 sm:h-9 text-xs bg-background"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                disabled={isLocked}
                placeholder="WhatsApp"
                value={payer.phone}
                onChange={(e) => updatePayer(idx, { phone: formatPhone(e.target.value) })}
                className="h-11 sm:h-9 text-xs bg-background"
              />
              <Input
                disabled={isLocked}
                placeholder="E-mail"
                value={payer.email}
                onChange={(e) => updatePayer(idx, { email: e.target.value })}
                className="h-11 sm:h-9 text-xs bg-background"
              />
            </div>

            <Input
              disabled={isLocked}
              placeholder="Endereço completo"
              value={payer.address}
              onChange={(e) => updatePayer(idx, { address: e.target.value })}
              className="h-11 sm:h-9 text-xs bg-background"
            />

            {payer.personType === "pf" && (
              <div className="flex items-center gap-2 pt-1">
                <Checkbox
                  id={`payer-traveler-${payer.id}`}
                  disabled={isLocked}
                  checked={payer.isAlsoTraveler}
                  onCheckedChange={(checked) =>
                    updatePayer(idx, { isAlsoTraveler: Boolean(checked) })
                  }
                />
                <Label
                  htmlFor={`payer-traveler-${payer.id}`}
                  className="text-xs text-muted-foreground cursor-pointer"
                >
                  Este pagador também é viajante
                </Label>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Seção 2: Múltiplos Viajantes / Passageiros */}
      <div className="space-y-3 pt-2 border-t border-border/60">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
            <Users className="size-3.5 text-primary" />
            Viajantes / Passageiros ({passengers.length})
          </span>
          {!isLocked && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChangePassengers([...passengers, createEmptyPassenger()])}
              className="h-11 sm:h-8 px-2 text-xs gap-1"
            >
              <Plus className="size-3.5" />
              Viajante
            </Button>
          )}
        </div>

        {passengers.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Nenhum viajante adicionado além do pagador. Clique em &quot;+ Viajante&quot; para listar os passageiros.
          </p>
        ) : (
          <div className="space-y-2">
            {passengers.map((pax, idx) => (
              <div key={pax.id} className="rounded-lg bg-muted/30 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    Viajante {idx + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    {!isLocked && (
                      <label className="inline-flex items-center gap-1 px-2 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer">
                        {ocrLoadingKey === `passenger:${idx}` ? (
                          <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <ScanLine className="size-3.5" />
                        )}
                        <span>RG/CNH</span>
                        <input
                          type="file"
                          accept="image/*,application/pdf,.pdf"
                          className="sr-only"
                          onChange={(e) => {
                            handleQuickOcr({ kind: "passenger", idx }, e.target.files?.[0]);
                            e.currentTarget.value = "";
                          }}
                        />
                      </label>
                    )}
                    {!isLocked && (
                      <button
                        type="button"
                        aria-label="Remover viajante"
                        onClick={() =>
                          onChangePassengers(passengers.filter((_, i) => i !== idx))
                        }
                        className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <Input
                  disabled={isLocked}
                  placeholder="Nome completo do viajante"
                  value={pax.name}
                  onChange={(e) => updatePassenger(idx, { name: e.target.value })}
                  className="h-11 sm:h-9 text-xs bg-background"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    disabled={isLocked}
                    placeholder="CPF / RG / Passaporte"
                    value={pax.document}
                    onChange={(e) => updatePassenger(idx, { document: e.target.value })}
                    className="h-11 sm:h-9 text-xs bg-background"
                  />
                  <Input
                    disabled={isLocked}
                    placeholder="Nascimento (DD/MM/AAAA)"
                    value={pax.birthDate}
                    onChange={(e) => updatePassenger(idx, { birthDate: e.target.value })}
                    className="h-11 sm:h-9 text-xs bg-background"
                  />
                </div>

                <Input
                  disabled={isLocked}
                  placeholder="Ponto de embarque (opcional)"
                  value={pax.boardingPoint}
                  onChange={(e) => updatePassenger(idx, { boardingPoint: e.target.value })}
                  className="h-11 sm:h-9 text-xs bg-background"
                />

                <div className="flex items-center gap-2 pt-1">
                  <Checkbox
                    id={`pax-sign-${pax.id}`}
                    disabled={isLocked}
                    checked={pax.signContract}
                    onCheckedChange={(checked) =>
                      updatePassenger(idx, { signContract: Boolean(checked) })
                    }
                  />
                  <Label
                    htmlFor={`pax-sign-${pax.id}`}
                    className="text-xs text-muted-foreground cursor-pointer"
                  >
                    Incluir este viajante como signatário
                  </Label>
                </div>
              </div>
            ))}
          </div>
        )}

        {!isLocked && (
          <Button
            type="button"
            variant="secondary"
            onClick={onSyncAndRecompile}
            className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold gap-2"
          >
            <RefreshCw className="size-3.5" />
            Sincronizar Signatários e Atualizar Minuta
          </Button>
        )}
      </div>
    </div>
  );
}
