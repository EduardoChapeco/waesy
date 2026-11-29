import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  disconnectCustomDomain,
  getCustomDomainState,
  registerCustomDomain,
  verifyCustomDomainStatus,
  type CanonicalCustomDomainStatus,
  type CustomDomainDnsRecord,
} from "@/services/custom-domains.functions";
import {
  isRootApexDomain,
  sanitizeAndValidateCustomDomain,
} from "@/lib/custom-domain-routing";
import {
  Globe,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  RefreshCw,
  Loader2,
  AlertCircle,
  Trash2,
  ChevronDown,
} from "lucide-react";

export interface HostingDomainConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  storeSlug: string;
  storeName: string;
  storeId?: string;
  currentCustomDomain?: string | null;
  currentCustomDomainStatus?: string | null;
  onConnectCustomDomain?: (domain: string) => Promise<void>;
  onDomainStateChange?: (domain: string | null, status: CanonicalCustomDomainStatus | null) => void;
}

const STATUS_META: Record<
  CanonicalCustomDomainStatus,
  { label: string; badgeClass: string }
> = {
  pending_dns: {
    label: "Aguardando DNS",
    badgeClass: "bg-warning/10 text-warning border-warning/30",
  },
  verifying: {
    label: "Emitindo SSL",
    badgeClass: "bg-primary/10 text-primary border-primary/30",
  },
  active: {
    label: "Ativo com HTTPS",
    badgeClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  },
  error: {
    label: "Erro de Validação",
    badgeClass: "bg-destructive/10 text-destructive border-destructive/30",
  },
};

export const HostingDomainConnectContent: React.FC<
  Omit<HostingDomainConnectModalProps, "isOpen" | "onClose">
> = ({
  storeSlug,
  storeName,
  storeId,
  currentCustomDomain,
  currentCustomDomainStatus,
  onConnectCustomDomain,
  onDomainStateChange,
}) => {
  const [activeTab, setActiveTab] = useState<"custom" | "subdomain">(
    currentCustomDomain ? "custom" : "custom"
  );
  const [domainInput, setDomainInput] = useState(currentCustomDomain || "");
  const [connectedDomain, setConnectedDomain] = useState<string | null>(currentCustomDomain || null);
  const [domainStatus, setDomainStatus] = useState<CanonicalCustomDomainStatus | null>(
    (currentCustomDomainStatus as CanonicalCustomDomainStatus) || (currentCustomDomain ? "pending_dns" : null)
  );
  const [fallbackHost, setFallbackHost] = useState("proxy.waesy.com.br");
  const [dnsRecords, setDnsRecords] = useState<CustomDomainDnsRecord[]>([]);
  const [verificationErrors, setVerificationErrors] = useState<string[]>([]);
  const [isLoadingState, setIsLoadingState] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const freeUrl = `https://${storeSlug || "sua-empresa"}.waesy.com.br`;

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    setIsLoadingState(true);
    getCustomDomainState({ data: { storeId } })
      .then((state) => {
        if (!active) return;
        if (state.customDomain) {
          setConnectedDomain(state.customDomain);
          setDomainInput(state.customDomain);
        }
        if (state.status) setDomainStatus(state.status);
        if (state.fallbackHost) setFallbackHost(state.fallbackHost);
        if (Array.isArray(state.verificationRecords)) setDnsRecords(state.verificationRecords);
        if (Array.isArray(state.verificationErrors)) setVerificationErrors(state.verificationErrors);
      })
      .catch(() => {
        // Mantém estado inicial sem mascarar
      })
      .finally(() => {
        if (active) setIsLoadingState(false);
      });
    return () => {
      active = false;
    };
  }, [storeId]);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success("Copiado.");
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      toast.error("Não foi possível copiar.");
    }
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const check = sanitizeAndValidateCustomDomain(domainInput);
    if (!check.valid) {
      setFormError(check.error || "Domínio inválido.");
      return;
    }

    if (!storeId) {
      setFormError("Identificador da empresa não encontrado.");
      return;
    }

    setIsSubmitting(true);
    try {
      const state = await registerCustomDomain({
        data: { storeId, domain: check.hostname },
      });
      setConnectedDomain(state.customDomain);
      setDomainInput(state.customDomain || check.hostname);
      setDomainStatus(state.status);
      setFallbackHost(state.fallbackHost);
      setDnsRecords(state.verificationRecords);
      setVerificationErrors(state.verificationErrors || []);
      onDomainStateChange?.(state.customDomain, state.status);
      if (onConnectCustomDomain && state.customDomain) {
        await onConnectCustomDomain(state.customDomain);
      }
      toast.success("Domínio registrado. Configure o CNAME abaixo.");
    } catch (err: any) {
      const msg = err?.message || "Erro ao registrar domínio.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerify = async () => {
    if (!storeId) return;
    setIsVerifying(true);
    try {
      const state = await verifyCustomDomainStatus({ data: { storeId } });
      setDomainStatus(state.status);
      setDnsRecords(state.verificationRecords);
      setVerificationErrors(state.verificationErrors || []);
      onDomainStateChange?.(state.customDomain, state.status);
      if (state.status === "active") {
        toast.success("Domínio ativo com HTTPS.");
      } else {
        toast.info("DNS ainda em propagação.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Falha ao verificar DNS.");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleDisconnect = async () => {
    if (!storeId) return;
    setIsDisconnecting(true);
    try {
      await disconnectCustomDomain({ data: { storeId } });
      setConnectedDomain(null);
      setDomainInput("");
      setDomainStatus(null);
      setDnsRecords([]);
      setVerificationErrors([]);
      onDomainStateChange?.(null, null);
      toast.success("Domínio desconectado.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível desconectar.");
    } finally {
      setIsDisconnecting(false);
    }
  };

  const normalizedInput = domainInput.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const showApexHint = Boolean(normalizedInput && normalizedInput.includes(".") && isRootApexDomain(normalizedInput));

  const effectiveRecords: CustomDomainDnsRecord[] =
    dnsRecords.length > 0
      ? dnsRecords
      : connectedDomain
      ? [
          {
            type: "CNAME",
            name: connectedDomain.split(".").length > 2 ? connectedDomain.split(".")[0] : "@",
            value: fallbackHost,
            purpose: "routing",
          },
        ]
      : [];

  const statusMeta = domainStatus ? STATUS_META[domainStatus] : null;

  return (
    <div className="space-y-5">
      {/* Navegação Limpa: Domínio Próprio | Link Gratuito */}
      <div className="grid grid-cols-2 p-1 bg-muted/50 rounded-xl border border-border/60">
        <button
          type="button"
          onClick={() => setActiveTab("custom")}
          className={`h-11 min-h-11 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            activeTab === "custom"
              ? "bg-background text-foreground border border-border/60"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Globe className="size-4" />
          <span>Domínio Próprio</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("subdomain")}
          className={`h-11 min-h-11 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            activeTab === "subdomain"
              ? "bg-background text-foreground border border-border/60"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <ShieldCheck className="size-4" />
          <span>Link Waesy</span>
        </button>
      </div>

      {activeTab === "subdomain" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-foreground">Endereço Oficial</span>
            <Badge
              variant="outline"
              className="text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
            >
              SSL Ativo
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={freeUrl}
              className="h-11 min-h-11 text-sm font-mono bg-background border-border"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => void copyValue("free", freeUrl)}
              className="h-11 min-h-11 px-4 gap-2 text-xs font-semibold shrink-0 cursor-pointer focus-visible:ring-2"
            >
              {copiedKey === "free" ? (
                <Check className="size-4 text-emerald-500" />
              ) : (
                <Copy className="size-4" />
              )}
              <span>{copiedKey === "free" ? "Copiado" : "Copiar"}</span>
            </Button>
            <a
              href={freeUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Abrir link"
              className="h-11 min-h-11 px-4 rounded-xl border border-border bg-background hover:bg-muted text-foreground flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ExternalLink className="size-4" />
            </a>
          </div>
        </div>
      )}

      {activeTab === "custom" && (
        <div className="space-y-6">
          {/* ── PASSO 1: DOMÍNIO ── */}
          <form onSubmit={handleConnect} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="custom-domain-field" className="text-sm font-semibold text-foreground">
                1. Domínio de {storeName}
              </label>
              {isLoadingState && (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-muted-foreground" />
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <Input
                id="custom-domain-field"
                placeholder="app.suaempresa.com.br"
                value={domainInput}
                onChange={(e) => {
                  setDomainInput(e.target.value);
                  setFormError(null);
                }}
                disabled={isSubmitting}
                className="h-11 min-h-11 text-base md:text-sm font-mono bg-background border-border"
              />
              <Button
                type="submit"
                disabled={isSubmitting || !domainInput.trim()}
                className="h-11 min-h-11 px-5 text-sm font-semibold shrink-0 cursor-pointer focus-visible:ring-2"
              >
                {isSubmitting ? "Conectando..." : "Conectar Domínio"}
              </Button>
            </div>

            {showApexHint && (
              <p className="text-xs text-muted-foreground">
                Recomendamos usar um subdomínio como <code className="font-mono text-foreground">app.</code> ou <code className="font-mono text-foreground">www.</code> para apontamento CNAME.
              </p>
            )}

            {formError && (
              <p role="alert" className="text-xs text-destructive flex items-center gap-2">
                <AlertCircle className="size-3.5 shrink-0" />
                <span>{formError}</span>
              </p>
            )}
          </form>

          {/* ── PASSO 2: APONTAMENTO DNS ── */}
          {connectedDomain && (
            <div className="space-y-3 pt-4 border-t border-border/50">
              <span className="text-sm font-semibold text-foreground block">
                2. Apontamento DNS
              </span>

              <div className="rounded-xl border border-border/70 overflow-hidden">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 px-4 py-2 bg-muted/40 text-xs font-medium text-muted-foreground border-b border-border/50">
                  <span className="sm:col-span-2">Tipo</span>
                  <span className="sm:col-span-3">Nome</span>
                  <span className="sm:col-span-5">Destino</span>
                  <span className="sm:col-span-2 sm:text-right">Ação</span>
                </div>
                <div className="divide-y divide-border/40">
                  {effectiveRecords.map((rec, idx) => (
                    <div
                      key={`${rec.type}-${rec.name}-${idx}`}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 px-4 py-3 items-center text-xs"
                    >
                      <span className="sm:col-span-2 font-mono font-semibold text-foreground">
                        {rec.type}
                      </span>
                      <span className="sm:col-span-3 font-mono text-foreground truncate" title={rec.name}>
                        {rec.name}
                      </span>
                      <span className="sm:col-span-5 font-mono text-muted-foreground truncate" title={rec.value}>
                        {rec.value}
                      </span>
                      <div className="sm:col-span-2 flex justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void copyValue(`${rec.type}-${idx}`, rec.value)}
                          className="h-11 sm:h-9 px-3 text-xs font-medium gap-2 cursor-pointer focus-visible:ring-2"
                        >
                          {copiedKey === `${rec.type}-${idx}` ? (
                            <Check className="size-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                          <span>{copiedKey === `${rec.type}-${idx}` ? "Copiado" : "Copiar"}</span>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <details className="rounded-xl border border-border/60 px-4 py-3 text-xs text-muted-foreground">
                <summary className="min-h-11 sm:min-h-8 flex items-center justify-between font-medium text-foreground cursor-pointer list-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                  <span>Passo a passo (Registro.br, GoDaddy, Hostinger)</span>
                  <ChevronDown className="size-4 text-muted-foreground" />
                </summary>
                <div className="pt-3 pb-1 space-y-2 border-t border-border/40 mt-2">
                  <p><strong className="text-foreground">Registro.br:</strong> Acesse DNS → Editar Zona → Nova Entrada → Tipo CNAME com Nome e Destino acima.</p>
                  <p><strong className="text-foreground">GoDaddy:</strong> Meus Produtos → DNS → Adicionar Registro → Tipo CNAME apontando para <code className="font-mono">{fallbackHost}</code>.</p>
                  <p><strong className="text-foreground">Hostinger:</strong> Domínios → DNS / Nameservers → Gerenciar Registros DNS → Adicionar CNAME.</p>
                </div>
              </details>
            </div>
          )}

          {/* ── PASSO 3: STATUS REAL AO VIVO ── */}
          {connectedDomain && (
            <div className="space-y-3 pt-4 border-t border-border/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-foreground">
                  3. Status da Conexão
                </span>
                {statusMeta && (
                  <Badge variant="outline" className={`text-xs font-medium ${statusMeta.badgeClass}`}>
                    {statusMeta.label}
                  </Badge>
                )}
              </div>

              {verificationErrors.length > 0 && (
                <p role="alert" className="text-xs text-destructive">
                  {verificationErrors[0]}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleVerify}
                  disabled={isVerifying}
                  className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
                >
                  <RefreshCw className={`size-4 ${isVerifying ? "animate-spin motion-reduce:animate-none" : ""}`} />
                  <span>{isVerifying ? "Verificando..." : "Verificar Conexão"}</span>
                </Button>

                {domainStatus === "active" && (
                  <a
                    href={`https://${connectedDomain}`}
                    target="_blank"
                    rel="noreferrer"
                    className="h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Abrir https://{connectedDomain}</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleDisconnect}
                  disabled={isDisconnecting}
                  className="h-11 min-h-11 px-3 text-xs font-medium text-muted-foreground hover:text-destructive gap-2 ml-auto cursor-pointer focus-visible:ring-2"
                >
                  <Trash2 className="size-3.5" />
                  <span>{isDisconnecting ? "Removendo..." : "Desconectar domínio"}</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const HostingDomainConnectModal: React.FC<HostingDomainConnectModalProps> = ({
  isOpen,
  onClose,
  ...contentProps
}) => {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-(--spacing-screen-90,90vh) overflow-y-auto p-6 bg-card border border-border/80 shadow-overlay rounded-2xl z-50">
        <HostingDomainConnectContent {...contentProps} />
      </DialogContent>
    </Dialog>
  );
};
