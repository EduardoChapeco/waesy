import { useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { exportContractJudicialPackage } from "@/services/contract-judicial-package.functions";
import { cn } from "@/lib/utils";

export interface ContractJudicialExportButtonProps {
  contractId: string;
  storeId?: string;
  variant?: "default" | "outline" | "secondary" | "ghost";
  label?: string;
  showLabel?: boolean;
  className?: string;
}

function base64ToBlob(base64: string, contentType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: contentType });
}

export function ContractJudicialExportButton({
  contractId,
  storeId,
  variant = "outline",
  label = "Pacote Jurídico ZIP",
  showLabel = true,
  className,
}: ContractJudicialExportButtonProps) {
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const baseOrigin =
        typeof window !== "undefined" ? window.location.origin : undefined;

      const result = await exportContractJudicialPackage({
        data: {
          contractId,
          storeId,
          baseOrigin,
        },
      });

      if (!result?.base64) {
        throw new Error("O pacote jurídico foi retornado vazio.");
      }

      const blob = base64ToBlob(
        result.base64,
        result.contentType || "application/zip",
      );
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename || `pacote-juridico-${contractId.slice(0, 8)}.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      toast.success("Pacote jurídico ZIP baixado com sucesso.");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Não foi possível exportar o pacote jurídico.";
      toast.error(msg);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Button
      type="button"
      variant={variant}
      disabled={isExporting}
      onClick={() => void handleExport()}
      aria-label={label}
      title={label}
      className={cn(
        "h-11 min-h-11 gap-2 rounded-lg text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        showLabel ? "px-3" : "w-11 min-w-11 px-0",
        className,
      )}
    >
      {isExporting ? (
        <Loader2
          className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : (
        <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
      )}
      {showLabel && <span>{isExporting ? "Gerando ZIP..." : label}</span>}
    </Button>
  );
}
