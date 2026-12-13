import React from "react";
import { Loader2, ScanLine, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CONTRACT_SIGNER_ROLE_GROUPS, type StudioSignerDraft } from "@/lib/contracts/signer-roles";
import { formatPhone, maskCpfProgressive } from "@/lib/document-validator";
import { cn } from "@/lib/utils";

interface ContractSignersListCardProps {
  signers: StudioSignerDraft[];
  selectedSignerIdx: number;
  isLocked: boolean;
  isProcessingOcr: number | null;
  onSelectSigner: (idx: number) => void;
  onUpdateSigner: (idx: number, patch: Partial<StudioSignerDraft>) => void;
  onRemoveSigner: (idx: number) => void;
  onSignerOcr: (idx: number, file?: File) => void;
}

export function ContractSignersListCard({
  signers,
  selectedSignerIdx,
  isLocked,
  isProcessingOcr,
  onSelectSigner,
  onUpdateSigner,
  onRemoveSigner,
  onSignerOcr,
}: ContractSignersListCardProps) {
  return (
    <div className="space-y-3">
      {signers.map((signer, idx) => {
        const isSelected = idx === selectedSignerIdx;
        return (
          <div
            key={idx}
            data-signer-selected={isSelected ? "true" : "false"}
            className={cn(
              "rounded-lg p-3 space-y-3 transition-colors border",
              isSelected
                ? "border-primary/50 bg-primary/5"
                : "border-border/60 bg-muted/20",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectSigner(idx)}
                className="flex items-center gap-2 min-w-0 flex-1 text-left min-h-11 sm:min-h-8 rounded-md px-1 -ml-1 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <span
                  className="size-3 rounded-full shrink-0 waesy-dyn-bg"
                  style={{ "--dyn-bg": signer.colorCode } as React.CSSProperties}
                />
                <span className="text-xs font-semibold text-foreground truncate">
                  {signer.name || `Signatário ${idx + 1}`}
                </span>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                {!isLocked && (
                  <label className="inline-flex items-center gap-1 px-2 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer">
                    {isProcessingOcr === idx ? (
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
                        onSignerOcr(idx, e.target.files?.[0]);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                )}
                {!isLocked && signers.length > 1 && (
                  <button
                    type="button"
                    aria-label="Remover signatário"
                    onClick={() => onRemoveSigner(idx)}
                    className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <Input
                disabled={isLocked}
                placeholder="Nome completo"
                value={signer.name}
                onChange={(e) => onUpdateSigner(idx, { name: e.target.value })}
                className="h-11 sm:h-9 text-xs bg-background"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  disabled={isLocked}
                  placeholder="WhatsApp (DDD)"
                  value={signer.phone}
                  onChange={(e) => onUpdateSigner(idx, { phone: formatPhone(e.target.value) })}
                  className="h-11 sm:h-9 text-xs bg-background"
                />
                <Input
                  disabled={isLocked}
                  placeholder="E-mail"
                  value={signer.email}
                  onChange={(e) => onUpdateSigner(idx, { email: e.target.value })}
                  className="h-11 sm:h-9 text-xs bg-background"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  disabled={isLocked}
                  placeholder="CPF (opc.)"
                  value={signer.cpf}
                  onChange={(e) => onUpdateSigner(idx, { cpf: maskCpfProgressive(e.target.value) })}
                  className="h-11 sm:h-9 text-xs bg-background"
                />
                <Select
                  disabled={isLocked}
                  value={signer.dispatchChannel}
                  onValueChange={(v: any) => onUpdateSigner(idx, { dispatchChannel: v })}
                >
                  <SelectTrigger className="h-11 sm:h-9 text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="email">E-mail</SelectItem>
                    <SelectItem value="direct_link">Link Direto</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <Select
                  disabled={isLocked}
                  value={signer.role}
                  onValueChange={(v: any) => onUpdateSigner(idx, { role: v })}
                >
                  <SelectTrigger className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {CONTRACT_SIGNER_ROLE_GROUPS.map((grp) => (
                      <SelectGroup key={grp.group}>
                        <SelectLabel className="text-2xs font-semibold text-muted-foreground">
                          {grp.group}
                        </SelectLabel>
                        {grp.options.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  disabled={isLocked}
                  value={
                    signer.requireFacialBiometrics
                      ? "biometric_3d"
                      : signer.authLevel === "advanced"
                        ? "advanced"
                        : "basic"
                  }
                  onValueChange={(v: "basic" | "advanced" | "biometric_3d") => {
                    if (v === "biometric_3d") {
                      onUpdateSigner(idx, {
                        authLevel: "advanced",
                        requireFacialBiometrics: true,
                      });
                    } else if (v === "advanced") {
                      onUpdateSigner(idx, {
                        authLevel: "advanced",
                        requireFacialBiometrics: false,
                      });
                    } else {
                      onUpdateSigner(idx, {
                        authLevel: "basic",
                        requireFacialBiometrics: false,
                      });
                    }
                  }}
                >
                  <SelectTrigger className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs bg-background">
                    <SelectValue placeholder="Metodologia de Verificação" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="basic">Verificação Simples (Link + IP + GPS)</SelectItem>
                    <SelectItem value="advanced">Avançada (OTP WhatsApp/E-mail + GPS)</SelectItem>
                    <SelectItem value="biometric_3d">Facial 3D + Mini-Vídeo Selado + OTP</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
