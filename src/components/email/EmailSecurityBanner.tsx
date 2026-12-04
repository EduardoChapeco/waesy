import React from "react";
import { AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface EmailSecurityBannerProps {
  threatLevel?: string | null;
  securityScore?: number | null;
  flags?: string[] | null;
  promptInjectionDetected?: boolean;
  isQuarantined?: boolean;
}

const FLAG_LABELS: Record<string, string> = {
  spf_fail: "Falha SPF",
  dkim_fail: "Falha DKIM",
  dmarc_fail: "Falha DMARC",
  punycode_homograph_domain: "Domínio Punycode suspeito",
  display_name_domain_spoofing: "Spoofing no nome do remetente",
  deceptive_phishing_links: "Links enganosos detectados",
  prompt_injection_detected: "Prompt Injection bloqueado",
  hidden_html_text_detected: "Texto HTML oculto",
  embedded_code_or_prompt_in_media: "Código oculto em imagem/mídia",
  png_trailing_payload_after_iend: "Payload oculto pós-EOF (PNG)",
  jpeg_trailing_payload_after_eoi: "Payload oculto pós-EOF (JPEG)",
  svg_script_risk: "SVG bloqueado",
  svg_sniffed_in_binary: "SVG disfarçado em anexo",
  executable_or_html_magic_bytes: "Executável/HTML mascarado",
  blocked_file_type: "Extensão bloqueada",
  tracking_pixels_stripped: "Pixels de rastreamento removidos",
};

export function EmailSecurityBanner({
  threatLevel,
  securityScore,
  flags,
  promptInjectionDetected,
  isQuarantined,
}: EmailSecurityBannerProps) {
  const safeFlags = Array.isArray(flags) ? flags : [];
  const level = threatLevel || "none";
  const hasRealRisk =
    isQuarantined ||
    promptInjectionDetected ||
    level === "medium" ||
    level === "high" ||
    level === "critical";

  if (!hasRealRisk) return null;

  const isCritical = level === "critical" || level === "high" || isQuarantined;

  return (
    <div
      role="alert"
      className={cn(
        "rounded-xl border p-3 space-y-2",
        isCritical
          ? "border-destructive/35 bg-destructive/10 text-destructive"
          : "border-warning/35 bg-warning/10 text-warning-strong",
      )}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          {isCritical ? (
            <ShieldAlert className="size-4 shrink-0" />
          ) : (
            <AlertTriangle className="size-4 shrink-0" />
          )}
          <span className="text-xs font-semibold">
            {isQuarantined
              ? "Mensagem em Quarentena de Segurança"
              : "Alerta de Segurança Detectado"}
          </span>
        </div>
        {typeof securityScore === "number" && (
          <Badge variant="outline" className="text-xs font-mono">
            Score {securityScore}/100
          </Badge>
        )}
      </div>

      {safeFlags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {safeFlags.map((flag) => (
            <Badge key={flag} variant="outline" className="text-xs bg-background/80">
              {FLAG_LABELS[flag] || flag}
            </Badge>
          ))}
        </div>
      )}

      {promptInjectionDetected && (
        <p className="text-xs leading-relaxed">
          Instruções maliciosas direcionadas à IA foram isoladas pelo firewall. Respostas automáticas foram bloqueadas.
        </p>
      )}
    </div>
  );
}

export function EmailSecurityBadgeCompact({
  threatLevel,
  isQuarantined,
}: {
  threatLevel?: string | null;
  isQuarantined?: boolean;
}) {
  if (isQuarantined || threatLevel === "critical" || threatLevel === "high") {
    return (
      <Badge variant="destructive" className="text-xs gap-1">
        <ShieldAlert className="size-3" />
        <span>Risco</span>
      </Badge>
    );
  }
  if (threatLevel === "medium") {
    return (
      <Badge variant="outline" className="text-xs border-warning/40 text-warning-strong gap-1">
        <AlertTriangle className="size-3" />
        <span>Atenção</span>
      </Badge>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="Verificado">
      <ShieldCheck className="size-3.5 text-primary" />
    </span>
  );
}
