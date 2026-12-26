import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect, useCallback } from "react";
import {
  Download,
  ExternalLink,
  Key,
  Copy,
  Check,
  RefreshCw,
  CheckCircle2,
  Clock,
  Lock,
  AlertCircle,
  Plane,
  FolderOpen,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ExtensionWebStoreModal } from "@/components/extensions/ExtensionWebStoreModal";
import { ExtensionSsoBridge } from "@/components/extensions/ExtensionSsoBridge";
import {
  getExtensionAccessStatusFn,
  type ExtensionPackageType,
  type ExtensionAccessStatusDTO,
} from "@/services/extensions-distributor.functions";
import {
  getIngestStatusFn,
  issueIngestTokenFn,
  type IngestStatusDTO,
} from "@/services/whatsapp-group-ingest.functions";

export const Route = createFileRoute("/workspace/extensoes")({
  head: () => ({ meta: [{ title: "Central de Extensões | Workspace" }] }),
  component: WorkspaceExtensionsHubPage,
});

interface ExtensionHubItem {
  type: ExtensionPackageType;
  title: string;
  subtitle: string;
  version: string;
  folderHint: string;
  filename: string;
  featureKey: "infotravel_sync" | "whatsapp_group_ingest";
}

const EXTENSION_ITEMS: ExtensionHubItem[] = [
  {
    type: "infotravel_extension",
    title: "Waesy Sync Infotravel (Extensão Chrome)",
    subtitle: "Extensão Chrome (contém manifest.json): extrai reservas, passageiros, voos, hotéis, boletos e cotações em qualquer portal Infotravel.",
    version: "v2.3.0",
    folderHint: "tools/infotravel-extension",
    filename: "waesy-sync-infotravel-v2.2.zip",
    featureKey: "infotravel_sync",
  },
  {
    type: "infotravel_miner",
    title: "Waesy Miner e Coletor Local (Script Node.js)",
    subtitle: "Não é extensão Chrome (não usa manifest.json). Execute via arquivos .bat/Node.js no computador para mineração Playwright e coletor porta 3333.",
    version: "v2.3.0",
    folderHint: "tools/infotravel-miner",
    filename: "waesy-miner-infotravel-scripts.zip",
    featureKey: "infotravel_sync",
  },
  {
    type: "whatsapp_extension",
    title: "Waesy Ingest WhatsApp Web (Extensão Chrome)",
    subtitle: "Extensão Chrome (contém manifest.json): captura contatos de grupos do WhatsApp Web com rolagem virtualizada e deduplicação E.164.",
    version: "v2.2.0",
    folderHint: "tools/whatsapp-extension",
    filename: "waesy-ingest-whatsapp-v2.2.zip",
    featureKey: "whatsapp_group_ingest",
  },
  {
    type: "waesy_copilot_extension",
    title: "Waesy Copilot Sidepanel (Extensão Chrome MV3)",
    subtitle: "Sidepanel nativo do Chrome: WhatsApp Web, Gmail, links oficiais de check-in e Flight Scorer determinístico com SSO por token escopado.",
    version: "v1.0.0",
    folderHint: "tools/waesy-copilot-extension",
    filename: "waesy-copilot-sidepanel-v1.0.zip",
    featureKey: "infotravel_sync",
  },
];

function WorkspaceExtensionsHubPage() {
  const [statuses, setStatuses] = useState<Partial<Record<ExtensionPackageType, ExtensionAccessStatusDTO>>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [downloadingType, setDownloadingType] = useState<ExtensionPackageType | null>(null);
  const [activeModalType, setActiveModalType] = useState<ExtensionPackageType | null>(null);

  const [tokenStatus, setTokenStatus] = useState<IngestStatusDTO | null>(null);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [isIssuingToken, setIsIssuingToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"url" | "token" | null>(null);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [infoExt, infoMiner, waExt, copilotExt, tok] = await Promise.all([
        getExtensionAccessStatusFn({ data: { type: "infotravel_extension" } }),
        getExtensionAccessStatusFn({ data: { type: "infotravel_miner" } }),
        getExtensionAccessStatusFn({ data: { type: "whatsapp_extension" } }),
        getExtensionAccessStatusFn({ data: { type: "waesy_copilot_extension" } }),
        getIngestStatusFn({ data: { featureKey: "infotravel_sync" } }).catch(() => null),
      ]);
      setStatuses({
        infotravel_extension: infoExt,
        infotravel_miner: infoMiner,
        whatsapp_extension: waExt,
        waesy_copilot_extension: copilotExt,
      });
      setTokenStatus(tok);
    } catch (err: any) {
      setLoadError(err?.message || "Falha ao consultar permissões das extensões.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleDownload = async (type: ExtensionPackageType) => {
    setDownloadingType(type);
    try {
      const res = await fetch(`/api/v1/extensions/download?type=${type}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 403 || err?.can_request) {
          setActiveModalType(type);
          toast.info("Solicite a liberação na vitrine da extensão.");
        } else {
          toast.error(err?.error || "Não foi possível baixar o pacote.");
        }
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition") || "";
      const fallbackName = EXTENSION_ITEMS.find((i) => i.type === type)?.filename || `${type}.zip`;
      const match = disposition.match(/filename="?([^"]+)"?/);
      const filename = match?.[1] || fallbackName;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Pacote "${filename}" baixado.`);
    } catch (err: any) {
      toast.error(err?.message || "Erro de rede ao baixar extensão.");
    } finally {
      setDownloadingType(null);
    }
  };

  const handleIssueToken = async (featureKey: "infotravel_sync" | "whatsapp_group_ingest") => {
    setIsIssuingToken(true);
    try {
      const res = await issueIngestTokenFn({
        data: {
          label: featureKey === "infotravel_sync" ? "Waesy Sync (Infotravel)" : "Waesy Ingest (WhatsApp)",
          featureKey,
        },
      });
      setIssuedToken(res.token);
      toast.success("Token gerado. Copie e cole na aba Conexão Waesy da extensão.");
      const updated = await getIngestStatusFn({ data: { featureKey } }).catch(() => null);
      if (updated) setTokenStatus(updated);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível gerar o token.");
    } finally {
      setIsIssuingToken(false);
    }
  };

  const handleCopy = (val: string, kind: "url" | "token") => {
    navigator.clipboard.writeText(val);
    setCopiedKey(kind);
    setTimeout(() => setCopiedKey(null), 2000);
    toast.success("Copiado.");
  };

  const serverOrigin = typeof window !== "undefined" ? window.location.origin : "https://waesy.com.br";

  return (
    <div className="px-0 sm:px-6 lg:px-8 py-4 sm:py-6 w-full space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight text-foreground">Central de Extensões</h1>
          <p className="text-sm text-muted-foreground">
            Baixe as extensões oficiais, gere tokens Bearer e acompanhe viagens sincronizadas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/workspace/turismo/fornecedores"
            className="inline-flex items-center justify-center h-11 min-h-11 px-4 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:bg-muted transition-colors gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <FolderOpen className="size-4" />
            <span>Viagens Importadas</span>
          </Link>
          <Link
            to="/workspace/turismo/viagens"
            className="inline-flex items-center justify-center h-11 min-h-11 px-4 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:bg-muted transition-colors gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plane className="size-4" />
            <span>Roteiros</span>
          </Link>
        </div>
      </header>

      {loadError ? (
        <div className="p-6 rounded-xl border border-destructive/40 bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-foreground">
            <AlertCircle className="size-5 text-destructive shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={loadAll}
            className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="size-4" />
            <span>Tentar Novamente</span>
          </Button>
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="p-5 rounded-xl border border-border bg-card space-y-4">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          ))}
        </div>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {EXTENSION_ITEMS.map((item, idx) => {
            const st = statuses[item.type];
            const isAuthorized = Boolean(st?.authorized);
            const isPending = st?.status === "pending";
            const isDownloading = downloadingType === item.type;

            return (
              <article
                key={item.type}
                className="p-5 rounded-xl border border-border bg-card flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h2 className="text-base font-bold text-foreground leading-tight">{item.title}</h2>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground font-mono">
                        <span>{item.version}</span>
                        <span>·</span>
                        <span>{item.folderHint}</span>
                        <Badge variant="secondary" className="text-xs font-sans">
                          {item.type === "infotravel_miner" ? "Script Local Node.js" : "Extensão Chrome"}
                        </Badge>
                      </div>
                    </div>

                    {isAuthorized ? (
                      <Badge variant="outline" className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 className="size-3.5" />
                        <span>Autorizado</span>
                      </Badge>
                    ) : isPending ? (
                      <Badge variant="outline" className="gap-1 shrink-0">
                        <Clock className="size-3.5" />
                        <span>Em Análise</span>
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="gap-1 text-muted-foreground shrink-0">
                        <Lock className="size-3.5" />
                        <span>Sob Demanda</span>
                      </Badge>
                    )}
                  </div>

                  <p className="text-sm text-muted-foreground leading-relaxed">{item.subtitle}</p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-3 border-t border-border/60">
                  {isAuthorized ? (
                    <Button
                      type="button"
                      variant={idx === 0 ? "default" : "outline"}
                      disabled={isDownloading}
                      onClick={() => handleDownload(item.type)}
                      className="flex-1 h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {isDownloading ? (
                        <RefreshCw className="size-4 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <Download className="size-4" />
                      )}
                      <span>{isDownloading ? "Empacotando..." : "Baixar (.zip)"}</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setActiveModalType(item.type)}
                      className="flex-1 h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Lock className="size-4" />
                      <span>{isPending ? "Ver Solicitação" : "Solicitar Liberação"}</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setActiveModalType(item.type)}
                    className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ExternalLink className="size-4" />
                    <span>Guia de Instalação</span>
                  </Button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      <section className="border-t border-border pt-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Key className="size-4 text-primary shrink-0" />
              <h2 className="text-base font-bold text-foreground">Credencial de Conexão Bearer</h2>
            </div>
            <p className="text-xs text-muted-foreground">
              No Chrome, abra a extensão instalada → aba <strong className="text-foreground">Conexão Waesy</strong> → cole a URL e o Token gerado.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isIssuingToken}
              onClick={() => handleIssueToken("infotravel_sync")}
              className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Key className="size-4" />
              <span>{isIssuingToken ? "Gerando..." : "Gerar Token Infotravel"}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isIssuingToken}
              onClick={() => handleIssueToken("whatsapp_group_ingest")}
              className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Key className="size-4" />
              <span>Gerar Token WhatsApp</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">URL do Servidor Waesy</span>
            <div className="flex gap-2">
              <Input readOnly value={serverOrigin} className="h-11 font-mono text-xs bg-muted/40" />
              <Button
                type="button"
                variant="outline"
                onClick={() => handleCopy(serverOrigin, "url")}
                aria-label="Copiar URL do Servidor"
                className="h-11 min-h-11 w-11 px-0 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {copiedKey === "url" ? <Check className="size-4 text-emerald-500" /> : <Copy className="size-4" />}
              </Button>
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">
              {issuedToken ? "Token Gerado (Copie Agora)" : "Status dos Tokens"}
            </span>
            {issuedToken ? (
              <div className="flex gap-2">
                <Input readOnly value={issuedToken} className="h-11 font-mono text-xs bg-muted/40 font-semibold" />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleCopy(issuedToken, "token")}
                  aria-label="Copiar Token"
                  className="h-11 min-h-11 w-11 px-0 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {copiedKey === "token" ? <Check className="size-4 text-emerald-500" /> : <Copy className="size-4" />}
                </Button>
              </div>
            ) : (
              <div className="h-11 rounded-md border border-border bg-muted/30 px-3 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {isLoading
                    ? "Verificando tokens..."
                    : tokenStatus?.hasActiveToken
                      ? `${tokenStatus.activeTokenCount} token(s) ativo(s)`
                      : "Nenhum token ativo"}
                </span>
                {tokenStatus?.lastUsedAt && (
                  <span className="tabular-nums">
                    {new Date(tokenStatus.lastUsedAt).toLocaleDateString("pt-BR")}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      <ExtensionSsoBridge storeId={statuses.waesy_copilot_extension?.storeId ?? null} />

      {activeModalType && (
        <ExtensionWebStoreModal
          isOpen={Boolean(activeModalType)}
          onClose={() => {
            setActiveModalType(null);
            void loadAll();
          }}
          extensionType={activeModalType}
          onDownloadDirect={(t) => handleDownload(t)}
        />
      )}
    </div>
  );
}
