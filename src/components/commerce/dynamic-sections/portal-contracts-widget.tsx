import { useState } from "react";
import { FileText, CheckCircle2, Clock, Download, PenTool, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { EmptyState } from "@/components/state/states";
import { cn } from "@/lib/utils";

export interface PortalContractItem {
 id: string;
 title: string;
 category: string;
 signed_at?: string | null;
 status: "signed" | "pending_signature" | "expired";
 pdf_url?: string;
 sha256_hash?: string;
 total_value_cents?: number;
}

interface PortalContractsWidgetProps {
 content?: {
 title?: string;
 subtitle?: string;
 contracts?: PortalContractItem[];
 };
 design_tokens?: any;
}

export function resolveSafeContractPdfUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === "#") return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function PortalContractsWidget({ content, design_tokens }: PortalContractsWidgetProps) {
  const [contractsList] = useState<PortalContractItem[]>(
    content?.contracts || [],
  );

  const handleOpenSigningFlow = (ct: PortalContractItem) => {
    if (!ct?.id) {
      toast.error("Contrato inválido para assinatura.");
      return;
    }
    window.location.assign(`/contrato/${encodeURIComponent(ct.id)}`);
  };

  const handleDownloadPdf = (ct: PortalContractItem) => {
    const safeUrl = resolveSafeContractPdfUrl(ct.pdf_url);
    if (safeUrl) {
      window.open(safeUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (ct.id) {
      window.location.assign(`/contrato/${encodeURIComponent(ct.id)}`);
      return;
    }
    toast.error("Via em PDF ainda não disponível para este contrato.");
  };

 return (
 <div className={cn("w-full max-w-5xl mx-auto py-8 px-4", design_tokens?.className)}>
 <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
 <div>
 <div className="flex items-center gap-2">
 <FileText className="w-6 h-6 text-primary" />
 <h2 className="text-xl font-bold tracking-tight text-foreground">
 {content?.title || "Contratos"}
 </h2>
 </div>
 <p className="text-sm text-muted-foreground mt-1">
 {content?.subtitle || "Minutas, termos assinados e vias em PDF."}
 </p>
 </div>
 <Badge variant="outline" className="w-fit text-xs px-3 py-1 flex items-center gap-2 border-border text-foreground bg-muted">
 <Shield className="w-3.5 h-3.5" />
 Conformidade MP 2.200-2
 </Badge>
 </div>

      {contractsList.length === 0 ? (
        <EmptyState
          title="Nenhum contrato disponível"
          description="Contratos e termos emitidos pela empresa para você aparecerão aqui."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {contractsList.map((ct) => (
 <div
 key={ct.id}
 className="p-5 rounded-lg border border-border bg-card transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
 >
 <div className="space-y-2 flex-1">
 <div className="flex items-center gap-3 flex-wrap">
 <span className="font-semibold text-base text-foreground">{ct.title}</span>
 {ct.status === "signed" ? (
 <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-xs flex items-center gap-1">
 <CheckCircle2 className="w-3 h-3" /> Assinado
 </Badge>
 ) : (
 <Badge variant="outline" className="bg-warning/10 text-warning-strong  border-warning/20 text-xs flex items-center gap-1">
 <Clock className="w-3 h-3" /> Assinatura Pendente
 </Badge>
 )}
 <Badge variant="secondary" className="text-2xs font-normal">
 {ct.category}
 </Badge>
 </div>
 <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1">
 {ct.total_value_cents && (
 <span>Valor: <strong>R$ {(ct.total_value_cents / 100).toFixed(2).replace(".", ",")}</strong></span>
 )}
 {ct.signed_at && (
 <span>Assinado em: {new Date(ct.signed_at).toLocaleDateString("pt-BR")}</span>
 )}
 <span className="font-mono text-2xs text-muted-foreground/80 truncate max-w-65" title={ct.sha256_hash}>
 Hash: {ct.sha256_hash?.slice(0, 16)}...
 </span>
 </div>
 </div>

 <div className="flex items-center gap-2 w-full md:w-auto">
  {ct.status === "pending_signature" ? (
  <Button
  size="sm"
  className="min-h-11 flex-1 md:flex-none gap-2 bg-primary text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring"
  onClick={() => handleOpenSigningFlow(ct)}
  >
  <PenTool className="w-4 h-4" />
  Assinar Contrato
  </Button>
  ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-11 flex-1 md:flex-none gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => handleDownloadPdf(ct)}
                >
                  <Download className="w-4 h-4" />
                  Baixar Via PDF
                </Button>
  )}
  </div>
  </div>
  ))}
  </div>
  )}
  </div>
  );
}
