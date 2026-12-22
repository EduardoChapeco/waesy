import { createFileRoute, useRouter, Link, useLoaderData } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { getNicheSemantics, isPhysicalLogisticsNiche, isTourismNiche } from "@/lib/niches/niche-semantics";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Save, CheckCircle2, Trash2, Key, BarChart, BarChart3, Calendar, MessageCircle, MapPin, Layers, ShieldCheck, Store, FileText, Truck, RefreshCw, ExternalLink, AlertCircle, Check, Zap, CreditCard, Globe2, Terminal, Bot, Cpu, Plane, Mail, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { listTeamMembers } from "@/services/admin-team.functions";
import {
  getCorporateEmailHostingOverview,
  saveCorporateEmailHostingConfig,
  createCorporateEmailMailbox,
  assignCorporateEmailMailbox,
  deleteCorporateEmailMailbox,
} from "@/services/chat.functions";

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { ErrorState } from "@/components/state/states";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordField } from "@/components/ui/password-field";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent } from "@/components/ui/tabs";

import { listIntegrationSettings, saveIntegrationCredential, deleteIntegrationCredential, testWhatsAppCloudConnection, testMelhorEnvioConnection, testErpConnection, testPaymentGatewayConnection } from "@/services/integrations.functions";
import { saveSecretKey, deleteSecretKey, listConfiguredSecrets, testSecretKeyConnection } from "@/services/secret-vault.functions";
import { listMarketplaceConnectors, type MarketplaceConnectorDTO } from "@/services/marketplace-hub.functions";
import { getGmbStatus, connectGmb, syncGmbStoreProfile, type GmbLocationDTO } from "@/services/gmb.functions";
import { getWorkspaceLinkedInStatus, getLinkedInAuthRedirectUrl, disconnectLinkedInCompanyPage } from "@/services/linkedin-integrations.functions";
import { getExternalAdsOAuthUrl } from "@/services/ads.functions";
import { Linkedin, Loader2 } from "lucide-react";
import { listWorkspaceWhatsAppInstances, saveWorkspaceWhatsAppInstance, toggleWorkspaceWhatsAppInstance, type WhatsAppChannelInstanceDTO } from "@/services/whatsapp-channel-instances.functions";
import { WhatsAppQrConnectModal } from "@/components/chat/whatsapp-qr-connect-modal";
import { WhatsAppTeamSectorsDrawer } from "@/components/chat/whatsapp-team-sectors-drawer";
import { QrCode, KeyRound } from "lucide-react";
import { testCurrentInfotravelConnection } from "@/services/infotravel";
import {
  TRAVEL_GDS_PROVIDER_CATALOG,
  listTravelGdsIntegrationsFn,
  type TravelGdsIntegrationStatusItem,
} from "@/services/travel-gds-workbench.functions";
import { TravelGdsConnectorsPanel } from "@/components/settings/travel-gds-connectors-panel";
import { MarketingByokVaultPanel } from "@/components/marketing/MarketingByokVaultPanel";
import { WorkspaceMcpOAuthPanel } from "@/components/settings/WorkspaceMcpOAuthPanel";
import { ChatGptMcpPanel } from "@/components/settings/chatgpt-mcp-panel";
import { CommercialPoliciesPanel } from "@/components/commercial/commercial-governance-drawer";

export const Route = createFileRoute("/workspace/configuracoes/integracoes")({
  head: () => ({ meta: [{ title: "Integrações | Workspace Waesy" }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    tab: typeof search.tab === "string" && search.tab.trim().length > 0 ? search.tab.trim() : undefined,
  }),
  loader: async () => {
    try {
      const [integrations, secrets, marketplaceConnectors, gmbStatus, linkedInStatus, whatsappInstances, travelGdsData] = await Promise.all([
        listIntegrationSettings(),
        listConfiguredSecrets(),
        listMarketplaceConnectors(),
        getGmbStatus(),
        getWorkspaceLinkedInStatus(),
        listWorkspaceWhatsAppInstances(),
        listTravelGdsIntegrationsFn().catch(() => ({ storeId: "", items: [], isAnyApiConfigured: false })),
      ]);
      return {
        integrations: integrations || [],
        secrets: secrets || [],
        marketplaceConnectors: marketplaceConnectors || [],
        gmbStatus: gmbStatus || null,
        linkedInStatus: linkedInStatus || null,
        whatsappInstances: whatsappInstances || [],
        travelGdsItems: travelGdsData?.items || [],
        loadError: null as string | null,
      };
    } catch (err: any) {
      console.error("[loader:workspace.configuracoes.integracoes] Erro no loader:", err);
      return {
        integrations: [],
        secrets: [],
        marketplaceConnectors: [],
        gmbStatus: null,
        linkedInStatus: null,
        whatsappInstances: [],
        travelGdsItems: [],
        loadError: err?.message || "Não foi possível carregar o Hub de Integrações.",
      };
    }
  },
  component: UnifiedIntegrationsHubPage,
});

// ============================================================
// COMPONENTE: CARD DE INTEGRAÇÃO COM TESTE ATIVO DE CONEXÃO
// ============================================================

interface IntegrationCardProps {
  provider: string;
  title: string;
  description: string;
  icon: any;
  fields: Array<{
    key: string;
    label: string;
    type?: string;
    placeholder?: string;
    required?: boolean;
  }>;
  existingSetting?: any;
  onSave: (provider: string, formData: Record<string, string>, isActive: boolean) => Promise<void>;
  onDelete?: (provider: string) => Promise<void>;
  onTestConnection?: (
    formData: Record<string, string>,
    hasSavedCredentials: boolean,
  ) => Promise<{ success: boolean; message: string; details?: any }>;
}

function IntegrationCard({
  provider,
  title,
  description,
  icon: Icon,
  fields,
  existingSetting,
  onSave,
  onDelete,
  onTestConnection,
}: IntegrationCardProps) {
  const [isActive, setIsActive] = useState(existingSetting?.is_active ?? false);
  const [formData, setFormData] = useState<Record<string, string>>(() => {
    const meta = existingSetting?.public_metadata;
    if (!meta || typeof meta !== "object") return {};
    return Object.fromEntries(
      Object.entries(meta)
        .filter(([_, v]) => v !== null && v !== undefined)
        .map(([k, v]) => [k, String(v)]),
    );
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setIsSaving(true);
    try {
      await onSave(provider, formData, isActive);
      toast.success(isActive ? `${title} configurado com sucesso!` : `${title} desativado com sucesso.`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar credenciais.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRunTest = async () => {
    if (!onTestConnection) return;
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await onTestConnection(formData, Boolean(existingSetting?.is_active));
      setTestResult(res);
      if (res.success) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } catch (err: any) {
      const msg = err?.message || "Erro inesperado ao testar conexão.";
      setTestResult({ success: false, message: msg });
      toast.error(msg);
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <Card className="bg-card rounded-lg border border-border shadow-none flex flex-col justify-between">
      <div>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-muted border border-border rounded-lg text-primary shrink-0">
                <Icon className="size-5" />
              </div>
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  {title}
                  {existingSetting?.is_active ? (
                    <Badge variant="outline" className="text-xs border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                      Ativo
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs text-muted-foreground">
                      Não Configurado
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription className="text-xs mt-1">{description}</CardDescription>
              </div>
            </div>
            <Switch checked={isActive} onCheckedChange={(checked) => setIsActive(checked)} />
          </div>
        </CardHeader>

        {!isActive && existingSetting?.is_active && (
          <CardFooter className="flex items-center justify-between pt-3 pb-3 border-t border-border/50 gap-2">
            <span className="text-xs text-muted-foreground">Desativação pendente de salvamento.</span>
            <Button
              type="button"
              size="sm"
              disabled={isSaving}
              onClick={() => handleSave()}
              className="h-9 px-3 text-xs rounded-lg font-bold min-h-11 sm:min-h-0 focus-visible:ring-2"
            >
              <Save className="size-3.5 mr-2" />
              {isSaving ? "Salvando..." : "Confirmar Desativação"}
            </Button>
          </CardFooter>
        )}

        {isActive && (
          <form onSubmit={handleSave}>
            <CardContent className="space-y-4 pt-2">
              {testResult && (
                <div
                  className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${
                    testResult.success
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
                      : "bg-destructive/10 text-destructive border-destructive/20"
                  }`}
                >
                  {testResult.success ? (
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                  ) : (
                    <AlertCircle className="size-4 shrink-0 text-destructive" />
                  )}
                  <span>{testResult.message}</span>
                </div>
              )}

              {fields.map((field) => (
                <div key={field.key} className="space-y-2">
                  <Label htmlFor={`${provider}-${field.key}`} className="text-xs font-semibold">
                    {field.label}
                  </Label>
                  <Input
                    id={`${provider}-${field.key}`}
                    type={field.type || "text"}
                    placeholder={field.placeholder}
                    required={field.required ?? !existingSetting?.is_active}
                    value={formData[field.key] || ""}
                    onChange={(e) => setFormData({ ...formData, [field.key]: e.target.value })}
                    className="rounded-lg border-border/70 text-xs h-9"
                  />
                </div>
              ))}
            </CardContent>

            <CardFooter className="flex items-center justify-between pt-3 pb-3 border-t border-border/50 gap-2">
              <div>
                {existingSetting && onDelete && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onDelete(provider)}
                    className="h-8 px-3 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 rounded-lg min-h-11 sm:min-h-0"
                  >
                    <Trash2 className="size-3.5 mr-2" />
                    Remover
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {onTestConnection && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRunTest}
                    disabled={isTesting}
                    className="h-8 px-3 text-xs rounded-lg font-medium cursor-pointer min-h-11 sm:min-h-0"
                  >
                    <RefreshCw className={`size-3.5 mr-2 ${isTesting ? "animate-spin motion-reduce:animate-none" : ""}`} />
                    {isTesting ? "Testando..." : "Testar Conexão"}
                  </Button>
                )}

                <Button type="submit" size="sm" disabled={isSaving} className="h-8 px-3 text-xs rounded-lg font-bold cursor-pointer min-h-11 sm:min-h-0">
                  <Save className="size-3.5 mr-2" />
                  {isSaving ? "Salvando..." : "Salvar"}
                </Button>
              </div>
            </CardFooter>
          </form>
        )}
      </div>
    </Card>
  );
}

// ============================================================
// COMPONENTE: CARD DO COFRE DE IA (BYOK / SECRET VAULT)
// ============================================================

interface SecretVaultCardProps {
  provider: "gemini" | "openai" | "groq" | "openrouter" | "anthropic" | "firecrawl" | "steel";
  title: string;
  description: string;
  icon: any;
  modelsLabel: string;
  existingSecret?: any;
  onSave: (provider: string, secretKey: string) => Promise<void>;
  onTestConnection?: (provider: string, secretKey: string) => Promise<{ success: boolean; message: string }>;
  onDelete?: (id: string) => Promise<void>;
}

function SecretVaultCard({
  provider,
  title,
  description,
  icon: Icon,
  modelsLabel,
  existingSecret,
  onSave,
  onTestConnection,
  onDelete,
}: SecretVaultCardProps) {
  const [isActive, setIsActive] = useState(!!existingSecret);
  const [secretKey, setSecretKey] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretKey.trim()) {
      toast.error("Insira a chave da API.");
      return;
    }
    setIsSaving(true);
    try {
      await onSave(provider, secretKey);
      setSecretKey("");
      setIsActive(true);
      setTestResult(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRunTest = async () => {
    if (!onTestConnection) return;
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await onTestConnection(provider, secretKey);
      setTestResult(res);
      if (res.success) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } catch (err: any) {
      const msg = err?.message || "Erro inesperado ao testar conexão.";
      setTestResult({ success: false, message: msg });
      toast.error(msg);
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <Card className="bg-card rounded-lg border border-border/70 shadow-none flex flex-col justify-between">
      <div>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-muted border border-border rounded-lg text-primary shrink-0">
                <Icon className="size-5" />
              </div>
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  {title}
                  {existingSecret ? (
                    <Badge variant="default" className="text-xs">
                      Chave Ativa
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs text-muted-foreground">
                      Pool Plataforma
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription className="text-xs mt-1">{description}</CardDescription>
              </div>
            </div>
            <Switch checked={isActive} onCheckedChange={(checked) => setIsActive(checked)} />
          </div>
        </CardHeader>

        <CardContent className="space-y-3 pt-1">
          <div className="text-xs text-muted-foreground bg-muted p-3 rounded-lg border border-border flex items-center justify-between">
            <span>Modelos Suportados:</span>
            <span className="font-semibold text-foreground">{modelsLabel}</span>
          </div>

          {existingSecret && (
            <div className="bg-muted text-foreground p-3 rounded-lg text-xs flex items-center justify-between border border-border">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-4 shrink-0 text-primary" />
                <span className="font-medium">Chave Pessoal Salva:</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold">{existingSecret.masked_suffix}</span>
                {onDelete && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => onDelete(existingSecret.id)}
                    className="size-6 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
                    title="Remover Chave"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
          )}

          {testResult && (
            <div
              className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${
                testResult.success
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
                  : "bg-destructive/10 text-destructive border-destructive/20"
              }`}
            >
              {testResult.success ? (
                <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
              ) : (
                <AlertCircle className="size-4 shrink-0 text-destructive" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}

          {isActive && (
            <form onSubmit={handleSave} className="space-y-3 pt-1">
              <div className="space-y-2">
                <Label htmlFor={`${provider}-key`} className="text-xs font-semibold">
                  {existingSecret ? "Sobrescrever Chave da API" : "Chave da API (API Key)"}
                </Label>
                <PasswordField
                  id={`${provider}-key`}
                  placeholder={
                    provider === "gemini"
                      ? "AIzaSy..."
                      : provider === "firecrawl"
                      ? "fc-..."
                      : provider === "steel"
                      ? "steel-..."
                      : "sk-..."
                  }
                  required={!existingSecret}
                  value={secretKey}
                  onChange={(e) => setSecretKey(e.target.value)}
                  className="rounded-lg border-border/70 text-xs h-9 font-mono"
                />
                <p className="text-xs text-muted-foreground">
                  Sua chave é encriptada no Secret Vault. Prioridade máxima em carrosséis, contratos e mineração.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                {onTestConnection && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRunTest}
                    disabled={isTesting || (!secretKey.trim() && !existingSecret)}
                    className="h-8 px-3 text-xs rounded-lg font-medium cursor-pointer min-h-11 sm:min-h-0"
                  >
                    <RefreshCw className={`size-3.5 mr-2 ${isTesting ? "animate-spin motion-reduce:animate-none" : ""}`} />
                    {isTesting ? "Testando..." : "Testar Conexão"}
                  </Button>
                )}
                <Button type="submit" size="sm" disabled={isSaving} className="h-8 px-3 text-xs rounded-lg font-bold cursor-pointer min-h-11 sm:min-h-0">
                  <Save className="size-3.5 mr-2" />
                  {isSaving ? "Salvando..." : "Salvar no Cofre"}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </div>
    </Card>
  );
}

function WhatsAppInstancesPanel({
  initialInstances,
  onChanged,
}: {
  initialInstances: WhatsAppChannelInstanceDTO[];
  onChanged: () => void;
}) {
  const [instances, setInstances] = useState(initialInstances || []);
  const [saving, setSaving] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [sectorsDrawerOpen, setSectorsDrawerOpen] = useState(false);
  const [form, setForm] = useState({
    displayName: "WhatsApp principal",
    provider: "meta_cloud_api" as "meta_cloud_api" | "evolution_api" | "wasender_api" | "render_bridge" | "custom_webhook",
    instanceKey: "principal",
    phoneNumberId: "",
    businessAccountId: "",
    displayPhoneNumber: "",
    externalInstanceId: "",
    accessToken: "",
    appSecret: "",
    verifyToken: "",
  });
  const refresh = async () => { const next = await listWorkspaceWhatsAppInstances(); setInstances(next); onChanged(); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const official = form.provider === "meta_cloud_api";
      await saveWorkspaceWhatsAppInstance({ data: {
        displayName: form.displayName,
        provider: form.provider,
        connectionMode: official ? "official" : "unofficial",
        instanceKey: form.instanceKey,
        isActive: false,
        isDefault: instances.length === 0,
        phoneNumberId: official ? form.phoneNumberId || undefined : undefined,
        businessAccountId: official ? form.businessAccountId || undefined : undefined,
        displayPhoneNumber: form.displayPhoneNumber || undefined,
        externalInstanceId: official ? undefined : form.externalInstanceId || undefined,
        publicConfig: {}, capabilities: {},
        secretPayload: { ...(form.accessToken ? { access_token: form.accessToken } : {}), ...(form.appSecret ? { app_secret: form.appSecret } : {}), ...(form.verifyToken ? { webhook_verify_token: form.verifyToken } : {}) },
      }});
      toast.success("Instância criada como pendente; valide antes de ativar.");
      await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Erro ao salvar instância WhatsApp."); }
    finally { setSaving(false); }
  };
  return <Card className="lg:col-span-2 border-primary/20">
    <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"><div><CardTitle className="text-sm flex items-center gap-2"><MessageCircle className="size-4 text-primary" /> Instâncias WhatsApp e canais</CardTitle><CardDescription className="text-xs">Cada número tem credenciais, status e auditoria próprios. Meta oficial e conectores não oficiais permanecem separados.</CardDescription></div><div className="flex flex-wrap items-center gap-2"><Button type="button" size="sm" onClick={() => setQrModalOpen(true)} className="h-11 min-h-11 text-xs font-bold gap-2"><QrCode className="size-4" />Conectar via QR Code</Button><Button type="button" size="sm" variant="outline" onClick={() => setSectorsDrawerOpen(true)} className="h-11 min-h-11 text-xs gap-2"><Layers className="size-4" />Setores & Permissões</Button></div></CardHeader>
    <CardContent className="space-y-5">
      <div className="grid gap-3">{instances.map((instance) => <div key={instance.id} className="rounded-lg border border-border/70 p-3 flex flex-col md:flex-row md:items-center justify-between gap-3"><div className="min-w-0"><div className="flex items-center gap-2"><span className="font-semibold text-sm truncate">{instance.display_name}</span><Badge variant={instance.is_active ? "default" : "secondary"}>{instance.status}</Badge><Badge variant="outline">{instance.connection_mode === "official" ? "Oficial" : "Não oficial"}</Badge></div><p className="text-2xs text-muted-foreground mt-1">{instance.provider} · {instance.display_phone_number || instance.phone_number_id || instance.external_instance_id || "identificador pendente"} · {instance.instance_key}</p></div><Button type="button" size="sm" variant={instance.is_active ? "outline" : "default"} disabled={saving} onClick={async () => { try { await toggleWorkspaceWhatsAppInstance({ data: { id: instance.id, active: !instance.is_active } }); await refresh(); } catch (error) { toast.error(error instanceof Error ? error.message : "Erro ao alterar instância."); } }} className="h-8 text-xs shrink-0 min-h-11 sm:min-h-0">{instance.is_active ? "Desativar" : "Ativar"}</Button></div>)}{instances.length === 0 && <p className="text-xs text-muted-foreground border border-dashed rounded-lg p-4">Nenhuma instância cadastrada.</p>}</div>
      <form onSubmit={save} className="grid md:grid-cols-2 gap-3 border-t border-border/60 pt-4">
        <div className="md:col-span-2"><Label className="text-xs">Nome da instância</Label><Input className="h-9 text-xs" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></div>
        <div><Label className="text-xs">Provedor</Label><select className="w-full h-9 rounded-md border bg-background px-2 text-xs" value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value as typeof form.provider })}><option value="meta_cloud_api">Meta Cloud API (oficial)</option><option value="evolution_api">Evolution API</option><option value="wasender_api">WaSenderAPI</option><option value="render_bridge">Render bridge</option><option value="custom_webhook">Webhook customizado</option></select></div>
        <div><Label className="text-xs">Chave interna</Label><Input className="h-9 text-xs font-mono" value={form.instanceKey} onChange={(e) => setForm({ ...form, instanceKey: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "-") })} /></div>
        <div><Label className="text-xs">Phone Number ID / Instance ID</Label><Input className="h-9 text-xs" value={form.provider === "meta_cloud_api" ? form.phoneNumberId : form.externalInstanceId} onChange={(e) => setForm({ ...form, ...(form.provider === "meta_cloud_api" ? { phoneNumberId: e.target.value } : { externalInstanceId: e.target.value }) })} /></div>
        <div><Label className="text-xs">Telefone exibido</Label><Input className="h-9 text-xs" value={form.displayPhoneNumber} onChange={(e) => setForm({ ...form, displayPhoneNumber: e.target.value })} /></div>
        {form.provider === "meta_cloud_api" && <><div><Label className="text-xs">WABA ID</Label><Input className="h-9 text-xs" value={form.businessAccountId} onChange={(e) => setForm({ ...form, businessAccountId: e.target.value })} /></div><div><Label className="text-xs">Access Token</Label><PasswordField className="h-9 text-xs" value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} /></div><div><Label className="text-xs">App Secret</Label><PasswordField className="h-9 text-xs" value={form.appSecret} onChange={(e) => setForm({ ...form, appSecret: e.target.value })} /></div><div><Label className="text-xs">Verify Token</Label><PasswordField className="h-9 text-xs" value={form.verifyToken} onChange={(e) => setForm({ ...form, verifyToken: e.target.value })} /></div></>}
        <div className="md:col-span-2 flex justify-end"><Button type="submit" disabled={saving} size="sm" className="h-8 text-xs min-h-11 sm:min-h-0">{saving ? "Salvando..." : "Cadastrar instância pendente"}</Button></div>
      </form>
      {/* drawer-hook */}
    </CardContent>
    <WhatsAppQrConnectModal open={qrModalOpen} onOpenChange={setQrModalOpen} instances={instances} onInstancesUpdated={refresh} />
    <WhatsAppTeamSectorsDrawer open={sectorsDrawerOpen} onOpenChange={setSectorsDrawerOpen} companyId="" instanceId={instances[0]?.id} />
  </Card>;
}

const EMAIL_SECTORS_CATALOG = [
  { id: "geral", label: "Geral / Triagem" },
  { id: "vendas", label: "Comercial & Cotações" },
  { id: "operadora", label: "Operadoras, PNR & Cia Aérea" },
  { id: "financeiro", label: "Financeiro, Faturas & Boletos" },
  { id: "suporte", label: "Pós-Venda & SAC" },
  { id: "logistica", label: "Logística & Embarque" },
];

function CorporateEmailHostingPanel() {
  const workspaceLoaderData = useLoaderData({ strict: false }) as
    | { session?: { id?: string; store?: any; onboardingData?: { store?: any } }; onboardingData?: { store?: any } }
    | undefined;
  const activeStore =
    workspaceLoaderData?.session?.store ??
    workspaceLoaderData?.onboardingData?.store ??
    workspaceLoaderData?.session?.onboardingData?.store ??
    null;
  const isTourism = isTourismNiche(getNicheSemantics(activeStore));
  const filteredEmailSectors = useMemo(
    () => EMAIL_SECTORS_CATALOG.filter((s) => isTourism || (s.id !== "operadora" && s.id !== "logistica")),
    [isTourism],
  );
  const queryClient = useQueryClient();
  const { data: overview, isLoading } = useQuery({
    queryKey: ["corporate-email-hosting-overview"],
    queryFn: () => getCorporateEmailHostingOverview({ data: {} }),
  });
  const { data: teamMembers = [] } = useQuery({
    queryKey: ["workspace-team-members-email"],
    queryFn: () => listTeamMembers(),
  });

  const [showServerConfig, setShowServerConfig] = useState(false);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [configForm, setConfigForm] = useState({
    provider: "cloudwebly_cpanel" as "cloudwebly_cpanel" | "custom_cpanel" | "custom_imap_smtp" | "imap_smtp",
    planStatus: "active" as "active" | "trial" | "external",
    primaryDomain: "",
    cpanelHost: "",
    cpanelPort: 2083,
    cpanelUsername: "",
    cpanelApiToken: "",
    imapHost: "",
    imapPort: 993,
    smtpHost: "",
    smtpPort: 465,
    autoLinkByCustomerEmail: true,
    autoLinkByPnrAndTicket: true,
  });

  useEffect(() => {
    if (overview?.hostingConfig) {
      const cfg = overview.hostingConfig;
      setConfigForm((prev) => ({
        ...prev,
        provider: cfg.provider || "cloudwebly_cpanel",
        planStatus: cfg.planStatus || "active",
        primaryDomain: cfg.primaryDomain || "",
        cpanelHost: cfg.cpanelHost || "",
        cpanelPort: cfg.cpanelPort || 2083,
        cpanelUsername: cfg.cpanelUsername || "",
        imapHost: cfg.imapHost || "",
        imapPort: cfg.imapPort || 993,
        smtpHost: cfg.smtpHost || "",
        smtpPort: cfg.smtpPort || 465,
        autoLinkByCustomerEmail: cfg.autoLinkByCustomerEmail ?? true,
        autoLinkByPnrAndTicket: cfg.autoLinkByPnrAndTicket ?? true,
      }));
    }
  }, [overview?.hostingConfig]);

  const [newMailboxForm, setNewMailboxForm] = useState({
    localPart: "",
    displayName: "",
    password: "",
    quotaMb: "1024",
    departmentSlug: "geral",
    assignedProfileId: "",
  });
  const [isCreatingMailbox, setIsCreatingMailbox] = useState(false);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configForm.primaryDomain.trim()) {
      toast.error("Informe o domínio principal (ex: suaempresa.com.br).");
      return;
    }
    setIsSavingConfig(true);
    try {
      await saveCorporateEmailHostingConfig({
        data: {
          provider: configForm.provider,
          planStatus: configForm.planStatus,
          primaryDomain: configForm.primaryDomain.trim(),
          cpanelHost: configForm.cpanelHost.trim() || undefined,
          cpanelPort: Number(configForm.cpanelPort) || 2083,
          cpanelUsername: configForm.cpanelUsername.trim() || undefined,
          cpanelApiToken: configForm.cpanelApiToken.trim() || undefined,
          imapHost: configForm.imapHost.trim() || undefined,
          imapPort: Number(configForm.imapPort) || 993,
          smtpHost: configForm.smtpHost.trim() || undefined,
          smtpPort: Number(configForm.smtpPort) || 465,
          autoLinkByCustomerEmail: configForm.autoLinkByCustomerEmail,
          autoLinkByPnrAndTicket: configForm.autoLinkByPnrAndTicket,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["corporate-email-hosting-overview"] });
      setShowServerConfig(false);
      toast.success("Hospedagem e servidor de e-mail Cloudwebly / cPanel salvos!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar configuração de hospedagem.");
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleCreateMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMailboxForm.localPart.trim()) {
      toast.error("Informe o prefixo da caixa de e-mail (ex: atendimento, financeiro, reservas).");
      return;
    }
    const domain = (configForm.primaryDomain || overview?.hostingConfig?.primaryDomain || "seudominio.com.br").trim();
    const selectedMember = (teamMembers || []).find(
      (m: any) => String(m.id || m.user_id) === newMailboxForm.assignedProfileId,
    );
    setIsCreatingMailbox(true);
    try {
      const res: any = await createCorporateEmailMailbox({
        data: {
          localPart: newMailboxForm.localPart.trim(),
          domain,
          password: newMailboxForm.password || undefined,
          displayName: newMailboxForm.displayName.trim() || newMailboxForm.localPart.trim(),
          quotaMb: Number(newMailboxForm.quotaMb) || 1024,
          departmentSlug: newMailboxForm.departmentSlug,
          assignedProfileId: newMailboxForm.assignedProfileId || null,
          assignedProfileName: selectedMember?.full_name || selectedMember?.name || null,
          autoAssignTicket: true,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["corporate-email-hosting-overview"] });
      setNewMailboxForm({
        localPart: "",
        displayName: "",
        password: "",
        quotaMb: "1024",
        departmentSlug: "geral",
        assignedProfileId: "",
      });
      toast.success(
        res?.cpanelProvisioned
          ? "Caixa de e-mail criada no cPanel/Cloudwebly e vinculada ao setor!"
          : "Caixa de e-mail corporativa registrada e vinculada ao atendimento!",
      );
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar caixa de e-mail.");
    } finally {
      setIsCreatingMailbox(false);
    }
  };

  const handleUpdateAssignment = async (
    mailboxId: string,
    departmentSlug: string,
    assignedProfileId: string | null,
  ) => {
    const selectedMember = (teamMembers || []).find(
      (m: any) => String(m.id || m.user_id) === String(assignedProfileId || ""),
    );
    try {
      await assignCorporateEmailMailbox({
        data: {
          mailboxId,
          departmentSlug,
          assignedProfileId: assignedProfileId || null,
          assignedProfileName: selectedMember?.full_name || selectedMember?.name || null,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["corporate-email-hosting-overview"] });
      toast.success("Vínculo de setor e colaborador atualizado!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao vincular caixa de e-mail.");
    }
  };

  const handleDeleteMailbox = async (mailboxId: string, email: string) => {
    try {
      await deleteCorporateEmailMailbox({
        data: { mailboxId, deleteOnCpanel: true },
      });
      await queryClient.invalidateQueries({ queryKey: ["corporate-email-hosting-overview"] });
      toast.success(`Caixa ${email} removida com sucesso.`);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao remover caixa de e-mail.");
    }
  };

  const activeDomain =
    configForm.primaryDomain || overview?.hostingConfig?.primaryDomain || "suaempresa.com.br";
  const mailboxes = overview?.mailboxes || [];

  return (
    <Card className="lg:col-span-2 border-primary/30 bg-card">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border/60 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Mail className="size-4 text-primary" />
              <span>E-mail Corporativo & Hospedagem Cloudwebly / cPanel</span>
            </CardTitle>
            <Badge variant="outline" className="text-2xs bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
              Plano Hospedagem Ativo
            </Badge>
            <Badge variant="secondary" className="text-2xs font-mono">
              @{activeDomain}
            </Badge>
          </div>
          <CardDescription className="text-xs">
            Crie contas de e-mail próprias (@{activeDomain}) via API cPanel/Cloudwebly, exclua caixas, vincule a usuários e setores igual ao WhatsApp e rastreie e-mails vinculados ao cliente, PNR, Cia Aérea e Tickets no Atendimento Integrado.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowServerConfig((v) => !v)}
            className="gap-1"
          >
            <Globe2 className="size-3.5 text-primary" />
            <span>{showServerConfig ? "Ocultar Servidor cPanel" : "Configurar Cloudwebly / cPanel"}</span>
          </Button>
          <Button asChild size="sm" className="gap-1">
            <Link to="/workspace/atendimento/chat" target="_blank" rel="noopener noreferrer">
              <MessageCircle className="size-3.5" />
              <span>Abrir Chat</span>
            </Link>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-4">
        {/* PAINEL RECOLHÍVEL: CONEXÃO CLOUDWEBLY / CPANEL UAPI & IMAP/SMTP */}
        {showServerConfig && (
          <form
            onSubmit={handleSaveConfig}
            className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-2">
                <Terminal className="size-3.5" />
                <span>Conexão Direta Cloudwebly / cPanel UAPI + SMTP/IMAP</span>
              </span>
              <span className="text-2xs text-muted-foreground">
                Provisionamento automático via UAPI Email::add_pop / delete_pop
              </span>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-2xs font-semibold">Provedor de Hospedagem</Label>
                <select
                  value={configForm.provider}
                  onChange={(e) => setConfigForm((p) => ({ ...p, provider: e.target.value as any }))}
                  className="w-full h-9 rounded-md border border-border/80 bg-background px-2 text-xs font-semibold"
                >
                  <option value="cloudwebly_cpanel">Cloudwebly (cPanel Integrado)</option>
                  <option value="custom_cpanel">cPanel / WHM Dedicado</option>
                  <option value="custom_imap_smtp">IMAP / SMTP Externo</option>
                </select>
              </div>
              <div>
                <Label className="text-2xs font-semibold">Domínio Principal do Site/E-mail</Label>
                <Input
                  value={configForm.primaryDomain}
                  onChange={(e) => setConfigForm((p) => ({ ...p, primaryDomain: e.target.value }))}
                  placeholder="Ex: excelenciatour.com.br"
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div>
                <Label className="text-2xs font-semibold">Host do Servidor cPanel (Porta 2083)</Label>
                <Input
                  value={configForm.cpanelHost}
                  onChange={(e) => setConfigForm((p) => ({ ...p, cpanelHost: e.target.value }))}
                  placeholder="Ex: br1.cloudwebly.com"
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div>
                <Label className="text-2xs font-semibold">Usuário cPanel</Label>
                <Input
                  value={configForm.cpanelUsername}
                  onChange={(e) => setConfigForm((p) => ({ ...p, cpanelUsername: e.target.value }))}
                  placeholder="Ex: excelenc"
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div>
                <Label className="text-2xs font-semibold">cPanel API Token (UAPI)</Label>
                <PasswordField
                  value={configForm.cpanelApiToken}
                  onChange={(e) => setConfigForm((p) => ({ ...p, cpanelApiToken: e.target.value }))}
                  placeholder="Token gerado em Manage API Tokens no cPanel"
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div>
                <Label className="text-2xs font-semibold">Host SMTP / IMAP</Label>
                <Input
                  value={configForm.smtpHost}
                  onChange={(e) =>
                    setConfigForm((p) => ({ ...p, smtpHost: e.target.value, imapHost: e.target.value }))
                  }
                  placeholder="Ex: mail.excelenciatour.com.br"
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={configForm.autoLinkByCustomerEmail}
                    onChange={(e) =>
                      setConfigForm((p) => ({ ...p, autoLinkByCustomerEmail: e.target.checked }))
                    }
                    className="rounded border-border"
                  />
                  <span>Vincular automaticamente pelo e-mail/nome do cliente</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={configForm.autoLinkByPnrAndTicket}
                    onChange={(e) =>
                      setConfigForm((p) => ({ ...p, autoLinkByPnrAndTicket: e.target.checked }))
                    }
                    className="rounded border-border"
                  />
                  <span>Correlacionar tags [CID], [TRD], [PNR] e Localizador Cia Aérea</span>
                </label>
              </div>

              <Button
                type="submit"
                size="sm"
                disabled={isSavingConfig}
              >
                {isSavingConfig ? "Salvando..." : "Salvar Conexão Cloudwebly / cPanel"}
              </Button>
            </div>
          </form>
        )}

        {/* LISTA DE CAIXAS DE E-MAIL ATIVAS & VINCULAÇÃO A SETORES E USUÁRIOS */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Caixas de E-mail Corporativas Ativas ({mailboxes.length})
            </span>
            <span className="text-2xs text-muted-foreground">
              Roteamento automático por Setor e Atendente Responsável (igual ao WhatsApp)
            </span>
          </div>

          {isLoading ? (
            <div className="p-4 text-center text-xs text-muted-foreground">
              Carregando caixas de e-mail...
            </div>
          ) : mailboxes.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              Nenhuma caixa de e-mail criada ainda. Crie abaixo sua primeira conta @{activeDomain} (ex: atendimento@{activeDomain}, operadora@{activeDomain}, financeiro@{activeDomain}).
            </div>
          ) : (
            <div className="grid gap-2">
              {mailboxes.map((mb: any) => (
                <div
                  key={mb.id}
                  className="rounded-lg border border-border/80 bg-muted/15 p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-xs text-foreground">
                        {mb.email}
                      </span>
                      <Badge variant="secondary" className="text-2xs">
                        Ativo
                      </Badge>
                      <Badge variant="outline" className="text-2xs font-mono">
                        {mb.quotaMb || 1024} MB
                      </Badge>
                      <Badge
                        variant="outline"
                        className="text-2xs bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30"
                      >
                        Auto-Link Cliente / PNR / Ticket
                      </Badge>
                    </div>
                    <p className="text-2xs text-muted-foreground">
                      Exibição: <strong>{mb.displayName}</strong> • Mensagens enviadas pelo Painel de Atendimento deste setor usam esta caixa e vinculam respostas automaticamente ao cliente.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="flex items-center gap-1">
                      <span className="text-2xs font-semibold text-muted-foreground">Setor:</span>
                      <select
                        value={mb.departmentSlug || "geral"}
                        onChange={(e) =>
                          handleUpdateAssignment(mb.id, e.target.value, mb.assignedProfileId)
                        }
                        aria-label={`Setor da caixa ${mb.email}`}
                        className="px-2 py-1 rounded-md border border-border/80 bg-background text-2xs font-semibold text-foreground"
                      >
                        {EMAIL_SECTORS_CATALOG.map((sec) => (
                          <option key={sec.id} value={sec.id}>
                            {sec.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-2xs font-semibold text-muted-foreground">Usuário:</span>
                      <select
                        value={mb.assignedProfileId || ""}
                        onChange={(e) =>
                          handleUpdateAssignment(
                            mb.id,
                            mb.departmentSlug || "geral",
                            e.target.value || null,
                          )
                        }
                        aria-label={`Usuário responsável pela caixa ${mb.email}`}
                        className="px-2 py-1 rounded-md border border-border/80 bg-background text-2xs font-semibold text-foreground"
                      >
                        <option value="">Equipe do Setor (Compartilhado)</option>
                        {(teamMembers || []).map((m: any) => (
                          <option key={m.id || m.user_id} value={String(m.id || m.user_id)}>
                            {m.full_name || m.name || m.email || "Colaborador"}
                          </option>
                        ))}
                      </select>
                    </div>

                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => handleDeleteMailbox(mb.id, mb.email)}
                      title="Apagar caixa de e-mail"
                    >
                      <Trash2 className="size-3" />
                      <span>Apagar</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* FORMULÁRIO: CRIAR NOVA CONTA DE E-MAIL PRÓPRIA E VINCULAR A SETOR/USUÁRIO */}
        <form
          onSubmit={handleCreateMailbox}
          className="rounded-xl border border-border/70 bg-muted/20 p-3 space-y-3"
        >
          <span className="text-xs font-bold text-foreground flex items-center gap-1">
            <Plus className="size-3.5 text-primary" />
            <span>Criar Nova Conta de E-mail Própria (@{activeDomain})</span>
          </span>

          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <div>
              <Label className="text-2xs font-semibold">Endereço (Prefixo)</Label>
              <div className="flex items-center">
                <Input
                  value={newMailboxForm.localPart}
                  onChange={(e) =>
                    setNewMailboxForm((p) => ({
                      ...p,
                      localPart: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ""),
                    }))
                  }
                  placeholder="ex: operadora"
                  className="h-9 text-xs font-mono rounded-r-none"
                />
                <span className="h-9 px-2 inline-flex items-center rounded-r-md border border-l-0 border-border bg-muted text-2xs font-mono text-muted-foreground truncate max-w-32">
                  @{activeDomain}
                </span>
              </div>
            </div>

            <div>
              <Label className="text-2xs font-semibold">Nome de Exibição</Label>
              <Input
                value={newMailboxForm.displayName}
                onChange={(e) => setNewMailboxForm((p) => ({ ...p, displayName: e.target.value }))}
                placeholder="Ex: Operações & Emissão PNR"
                className="h-9 text-xs"
              />
            </div>

            <div>
              <Label className="text-2xs font-semibold">Senha da Caixa (cPanel)</Label>
              <PasswordField
                value={newMailboxForm.password}
                onChange={(e) => setNewMailboxForm((p) => ({ ...p, password: e.target.value }))}
                placeholder="Senha forte para IMAP/Webmail"
                className="h-9 text-xs"
              />
            </div>

            <div>
              <Label className="text-2xs font-semibold">Vincular ao Setor / Fila</Label>
              <select
                value={newMailboxForm.departmentSlug}
                onChange={(e) =>
                  setNewMailboxForm((p) => ({ ...p, departmentSlug: e.target.value }))
                }
                className="w-full h-9 rounded-md border border-border/80 bg-background px-2 text-xs font-semibold"
              >
                {EMAIL_SECTORS_CATALOG.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label className="text-2xs font-semibold">Vincular a Usuário (Opcional)</Label>
              <select
                value={newMailboxForm.assignedProfileId}
                onChange={(e) =>
                  setNewMailboxForm((p) => ({ ...p, assignedProfileId: e.target.value }))
                }
                className="w-full h-9 rounded-md border border-border/80 bg-background px-2 text-xs font-semibold"
              >
                <option value="">Compartilhado no Setor</option>
                {(teamMembers || []).map((m: any) => (
                  <option key={m.id || m.user_id} value={String(m.id || m.user_id)}>
                    {m.full_name || m.name || m.email || "Colaborador"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-2xs text-muted-foreground">
              Ao criar, a caixa fica disponível no Perfil do Cliente do Chat para envio e acompanhamento de e-mails vinculados ao cliente, PNR ou Ticket.
            </span>
            <Button
              type="submit"
              size="sm"
              disabled={isCreatingMailbox}
              className="shrink-0 gap-1"
            >
              <Plus className="size-3.5" />
              <span>{isCreatingMailbox ? "Criando..." : "Criar Caixa de E-mail"}</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ============================================================
// PÁGINA CENTRAL DE INTEGRAÇÕES UNIFICADA
// ============================================================

function UnifiedIntegrationsHubPage() {
  const {
    integrations: settings = [],
    secrets = [],
    marketplaceConnectors = [],
    gmbStatus = null,
    linkedInStatus = null,
    whatsappInstances = [],
    travelGdsItems = [],
    loadError = null,
  } = (Route.useLoaderData?.() as any) || {};

  const [isConnectingLinkedIn, setIsConnectingLinkedIn] = useState(false);
  const [isDisconnectingLinkedIn, setIsDisconnectingLinkedIn] = useState(false);

  const handleConnectLinkedIn = async () => {
    setIsConnectingLinkedIn(true);
    try {
      const res = await getLinkedInAuthRedirectUrl({
        data: {
          returnTo: "/workspace/configuracoes/integracoes",
          mode: "company",
        },
      });
      if (res?.authUrl) {
        window.location.href = res.authUrl;
      }
    } catch (err: any) {
      toast.error(err.message || "Erro ao conectar LinkedIn Company Page.");
    } finally {
      setIsConnectingLinkedIn(false);
    }
  };

  const handleDisconnectLinkedIn = async () => {
    setIsDisconnectingLinkedIn(true);
    try {
      await disconnectLinkedInCompanyPage();
      toast.success("Página do LinkedIn desconectada com sucesso.");
      router.invalidate();
    } catch (err: any) {
      toast.error(err.message || "Erro ao desconectar.");
    } finally {
      setIsDisconnectingLinkedIn(false);
    }
  };

  const router = useRouter();
  const searchParams = Route.useSearch();
  const [activeTab, setActiveTab] = useState(() => searchParams.tab || "payments_gateways");

  useEffect(() => {
    if (searchParams.tab) {
      setActiveTab(searchParams.tab);
    }
  }, [searchParams.tab]);

  const [gmb, setGmb] = useState<GmbLocationDTO | null>(gmbStatus);
  const [isSyncingGmb, setIsSyncingGmb] = useState(false);
  const [gmbLocationIdInput, setGmbLocationIdInput] = useState(gmbStatus?.locationId || "");
  const [gmbLocationNameInput, setGmbLocationNameInput] = useState(gmbStatus?.locationName || "");

  const handleSyncGmb = async () => {
    setIsSyncingGmb(true);
    try {
      const res = await syncGmbStoreProfile();
      toast.success(res.message || "Dados do Google Meu Negócio sincronizados com sucesso!");
      const updated = await getGmbStatus();
      setGmb(updated);
      router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao sincronizar com Google Meu Negócio.");
    } finally {
      setIsSyncingGmb(false);
    }
  };

  const handleConnectGmb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gmbLocationIdInput.trim() || !gmbLocationNameInput.trim()) {
      toast.error("Informe o ID e o Nome da Empresa no Google.");
      return;
    }
    setIsSyncingGmb(true);
    try {
      const res = await connectGmb({
        data: {
          locationId: gmbLocationIdInput.trim(),
          locationName: gmbLocationNameInput.trim(),
        },
      });
      toast.success(res.message);
      const updated = await getGmbStatus();
      setGmb(updated);
      router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao conectar Google Meu Negócio.");
    } finally {
      setIsSyncingGmb(false);
    }
  };

  // Handlers para Secret Vault (IA BYOK)
  const handleSaveSecret = async (provider: string, secretKey: string) => {
    try {
      const sanitized = secretKey.trim().replace(/^[\(\[\{"'`\s]+|[\)\]\}"'`\s,;]+$/g, "").replace(/^bearer\s+/i, "");
      await saveSecretKey({
        data: {
          provider: provider as any,
          label: `Chave ${provider.toUpperCase()} Pessoal`,
          secretKey: sanitized,
          scope: "personal",
          dailyBudgetCents: 10000,
        },
      });
      toast.success(`Chave ${provider.toUpperCase()} salva com segurança no Cofre!`);
      router.invalidate();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao salvar credencial no cofre.");
    }
  };

  const handleTestSecret = async (provider: string, secretKey: string) => {
    const sanitized = secretKey ? secretKey.trim().replace(/^[\(\[\{"'`\s]+|[\)\]\}"'`\s,;]+$/g, "").replace(/^bearer\s+/i, "") : undefined;
    return await testSecretKeyConnection({
      data: {
        provider: provider as any,
        secretKey: sanitized || undefined,
      },
    });
  };

  const handleDeleteSecret = async (id: string) => {
    try {
      await deleteSecretKey({ data: { id } });
      toast.success("Chave removida do cofre com sucesso!");
      router.invalidate();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao remover chave do cofre.");
    }
  };

  // Handlers para Credenciais de Integração
  const handleSaveIntegration = async (
    provider: string,
    tokenPayload: Record<string, string>,
    isActive: boolean,
  ) => {
    const cleanPayload = Object.fromEntries(
      Object.entries(tokenPayload).filter(([_, v]) => v && v.trim() !== ""),
    );
    await saveIntegrationCredential({ data: { provider, tokenPayload: cleanPayload, isActive } });
    router.invalidate();
  };

  const handleDeleteIntegration = async (provider: string) => {
    try {
      await deleteIntegrationCredential({ data: { provider } });
      toast.success("Integração removida com sucesso.");
      router.invalidate();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao remover integração.");
    }
  };

  const handleTestInfotravel = async () => {
    const result = await testCurrentInfotravelConnection();
    return result.success
      ? { success: true, message: "Conexão com o conector InfoTravel estabelecida." }
      : { success: false, message: "Não foi possível validar a conexão InfoTravel. Confira a credencial e os caminhos configurados." };
  };

  // Handlers de Teste Ativo de Conexão
  const handleTestWhatsApp = async (data: Record<string, string>, hasSaved: boolean) => {
    const phoneNumberId = data.phone_number_id || "";
    const accessToken = data.access_token || "";
    if ((!phoneNumberId || !accessToken) && !hasSaved) {
      return { success: false, message: "Preencha o Phone Number ID e o Access Token para realizar o teste de conexão." };
    }
    return await testWhatsAppCloudConnection({
      data: {
        phoneNumberId,
        accessToken,
      },
    });
  };

  const handleTestMelhorEnvio = async (data: Record<string, string>, hasSaved: boolean) => {
    const apiToken = data.api_token || "";
    if (!apiToken && !hasSaved) {
      return { success: false, message: "Preencha o Token de Acesso (API Token) para realizar o teste de conexão." };
    }
    return await testMelhorEnvioConnection({
      data: {
        apiToken,
        environment: (data.environment as any) || "production",
      },
    });
  };

  const handleTestBling = async (data: Record<string, string>, hasSaved: boolean) => {
    const apiKey = data.api_key || "";
    if (!apiKey && !hasSaved) {
      return { success: false, message: "Preencha a Chave de API / Token OAuth do Bling v3 para testar." };
    }
    return await testErpConnection({
      data: {
        provider: "bling",
        apiKey,
      },
    });
  };

  const handleTestTiny = async (data: Record<string, string>, hasSaved: boolean) => {
    const apiKey = data.api_key || "";
    if (!apiKey && !hasSaved) {
      return { success: false, message: "Preencha o Token de API do Tiny ERP para testar." };
    }
    return await testErpConnection({
      data: {
        provider: "tiny",
        apiKey,
      },
    });
  };

  const handleTestAsaas = async (data: Record<string, string>, hasSaved: boolean) => {
    const apiKey = data.api_key || "";
    if (!apiKey && !hasSaved) {
      return { success: false, message: "Preencha a Chave de API (Access Token) do Asaas para testar." };
    }
    return await testPaymentGatewayConnection({
      data: {
        provider: "asaas",
        apiKey,
        environment: (data.environment as any) || "production",
      },
    });
  };

  const handleTestMercadoPago = async (data: Record<string, string>, hasSaved: boolean) => {
    const apiKey = data.access_token || "";
    if (!apiKey && !hasSaved) {
      return { success: false, message: "Preencha o Access Token de Produção do Mercado Pago para testar." };
    }
    return await testPaymentGatewayConnection({
      data: {
        provider: "mercadopago",
        apiKey,
      },
    });
  };

  const handleTestStripe = async (data: Record<string, string>, hasSaved: boolean) => {
    const apiKey = data.secret_key || "";
    if (!apiKey && !hasSaved) {
      return { success: false, message: "Preencha a Secret Key (sk_...) da Stripe para testar." };
    }
    return await testPaymentGatewayConnection({
      data: {
        provider: "stripe",
        apiKey,
      },
    });
  };

  const handleTestPagarMe = async (data: Record<string, string>, hasSaved: boolean) => {
    const apiKey = data.api_key || "";
    if (!apiKey && !hasSaved) {
      return { success: false, message: "Preencha a Chave de API do Pagar.me v5 para testar." };
    }
    return await testPaymentGatewayConnection({
      data: {
        provider: "pagar_me",
        apiKey,
      },
    });
  };

  const handleTestPayPal = async (data: Record<string, string>, hasSaved: boolean) => {
    const clientId = data.client_id || "";
    if (!clientId && !hasSaved) {
      return { success: false, message: "Preencha o Client ID do PayPal para testar." };
    }
    return await testPaymentGatewayConnection({
      data: {
        provider: "paypal",
        apiKey: clientId,
        secretKey: data.client_secret,
        environment: (data.environment as any) || "production",
      },
    });
  };

  if (loadError) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <ErrorState
          title="Erro ao carregar Hub de Integrações"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  const workspaceLoaderData = useLoaderData({ strict: false }) as
    | { session?: { id?: string; store?: any; onboardingData?: { store?: any } }; onboardingData?: { store?: any } }
    | undefined;
  const activeStore =
    workspaceLoaderData?.session?.store ??
    workspaceLoaderData?.onboardingData?.store ??
    workspaceLoaderData?.session?.onboardingData?.store ??
    null;
  const semantics = getNicheSemantics(activeStore);
  const showTourismGds = isTourismNiche(semantics);
  const showCommerceMarketplaces = isPhysicalLogisticsNiche(semantics);

  const visibleTabs = [
    { id: "payments_gateways", label: "Pagamentos", icon: CreditCard },
    ...(showTourismGds ? [{ id: "travel_gds", label: "GDS Turismo", icon: Plane }] : []),
    { id: "ai_vault", label: "Cofre IA", icon: Bot },
    { id: "mcp_oauth", label: "MCP & OAuth", icon: ShieldCheck },
    ...(showCommerceMarketplaces ? [{ id: "marketplaces", label: "Marketplaces", icon: Store }] : []),
    { id: "erp_fiscal", label: "Fiscal", icon: FileText },
    ...(showCommerceMarketplaces ? [{ id: "logistics", label: "Logística", icon: Truck }] : []),
    { id: "messaging", label: "Mensageria & WhatsApp", icon: MessageCircle },
    { id: "email_hosting", label: "E-mail & Cloudwebly", icon: Mail },
    { id: "growth_pixels", label: "Pixels", icon: BarChart },
    { id: "maps", label: "Mapas", icon: MapPin },
    { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
  ];

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200">
      <WorkspaceCanonicalToolbar
        title="Integrações"
        tabs={visibleTabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        primaryAction={
          showCommerceMarketplaces
            ? {
                label: "Marketplaces",
                icon: Store,
                variant: "outline",
                onClick: () => router.navigate({ to: "/workspace/integracoes/marketplaces" }),
              }
            : undefined
        }
      />

      {/* TABS NAVEGAÇÃO DO HUB */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-6">

        <TabsContent value="dashboard" className="space-y-6 outline-none">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4 rounded-lg border-border bg-card space-y-1">
              <span className="text-xs font-semibold text-muted-foreground">Integrações Ativas</span>
              <p className="text-2xl font-bold text-success-strong tabular-nums">
                {settings.filter((i: any) => i.is_active).length}
              </p>
              <p className="text-xs text-muted-foreground">Provedores conectados</p>
            </Card>
            <Card className="p-4 rounded-lg border-border bg-card space-y-1">
              <span className="text-xs font-semibold text-muted-foreground">Chaves no Cofre IA</span>
              <p className="text-2xl font-bold text-primary">{secrets.length}</p>
              <p className="text-xs text-muted-foreground">Credenciais cifradas</p>
            </Card>
            <Card className="p-4 rounded-lg border-border bg-card space-y-1">
              <span className="text-xs font-semibold text-muted-foreground">Instâncias WhatsApp</span>
              <p className="text-2xl font-bold text-foreground">{whatsappInstances.length}</p>
              <p className="text-xs text-muted-foreground">Canais configurados</p>
            </Card>
            <Card className="p-4 rounded-lg border-border bg-card space-y-1">
              <span className="text-xs font-semibold text-muted-foreground">Conectores GDS</span>
              <p className="text-2xl font-bold text-foreground">{travelGdsItems.length}</p>
              <p className="text-xs text-muted-foreground">Provedores de turismo</p>
            </Card>
          </div>

          <CommercialPoliciesPanel
            title="Controle de Sincronizações de API"
            description="Ative ou desative cada sincronização automática e defina se edições manuais são preservadas contra sobrescritas."
            sections={["sincronizacao"]}
            defaultTab="sincronizacao"
          />
        </TabsContent>

        {/* GDS InfoTravel & Wooba: credenciais cifradas AES-256-GCM */}
        <TabsContent value="travel_gds" className="space-y-6 outline-none">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 border-b border-border/60">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-foreground">Extensões Chrome e Minerador Local</h3>
              <p className="text-xs text-muted-foreground">
                Baixe a extensão Waesy Sync (Infotravel), o minerador Playwright ou a extensão WhatsApp.
              </p>
            </div>
            <a
              href="/workspace/extensoes"
              className="inline-flex items-center justify-center h-11 min-h-11 px-4 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
            >
              Abrir Central de Extensões
            </a>
          </div>
          <TravelGdsConnectorsPanel
            initialItems={travelGdsItems as TravelGdsIntegrationStatusItem[]}
            onRefresh={() => router.invalidate()}
          />
          <details className="border-t border-border/60 pt-4 group">
            <summary className="list-none cursor-pointer flex items-center justify-between py-2 text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md">
              <span>Rotas Customizadas Edge InfoTravel (Avançado)</span>
              <span className="text-2xs uppercase tracking-wide">Opcional</span>
            </summary>
            <div className="pt-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
              <IntegrationCard
                provider="infotravel"
                title="Rotas Edge InfoTravel"
                description="Sobrescrita opcional de endpoints HTTP para operadoras com rotas não-padrão."
                icon={Plane}
                existingSetting={settings.find((s: any) => s.provider === "infotravel")}
                onSave={handleSaveIntegration}
                onDelete={handleDeleteIntegration}
                onTestConnection={handleTestInfotravel}
                fields={[
                  { key: "base_url", label: "Base URL do endpoint InfoTravel", placeholder: "https://api.provider.com", required: true },
                  { key: "auth", label: "Autenticação (infotravel_v1 | bearer | api_key)", placeholder: "infotravel_v1", required: true },
                  { key: "api_key", label: "API Key", type: "password", placeholder: "Chave privada do provider", required: false },
                  { key: "token", label: "Bearer Token", type: "password", placeholder: "Token privado do provider", required: false },
                  { key: "username", label: "Usuário", placeholder: "Usuário da integração", required: false },
                  { key: "password", label: "Senha", type: "password", placeholder: "Senha da integração", required: false },
                  { key: "api_key_header", label: "Header da API Key", placeholder: "x-api-key", required: false },
                  { key: "search_hotels_path", label: "Path — hotéis", placeholder: "/api/v1/avail/hotel", required: false },
                  { key: "search_flights_path", label: "Path — voos", placeholder: "/api/v1/avail/flight", required: false },
                  { key: "search_transfers_path", label: "Path — transfers", placeholder: "/api/v1/avail/transfer", required: false },
                  { key: "search_activities_path", label: "Path — atividades", placeholder: "/api/v1/avail/activity", required: false },
                  { key: "import_booking_path", label: "Path — importar reserva", placeholder: "/api/v1/booking/{id}", required: false },
                  { key: "create_booking_path", label: "Path — criar reserva", placeholder: "/api/v1/booking", required: false },
                  { key: "run_periodic_sync_path", label: "Path — sincronizar", placeholder: "/api/v1/booking/search", required: false },
                  { key: "test_connection_path", label: "Path — testar conexão", placeholder: "/api/v1/company", required: false },
                ]}
              />
            </div>
          </details>
        </TabsContent>

        {/* 0. ABA GATEWAYS & MEIOS DE PAGAMENTO */}
        <TabsContent value="payments_gateways" className="space-y-4 outline-none">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 px-4 py-3">
            <p className="text-xs text-muted-foreground">
              Defina quais meios de pagamento (PIX, Cartão, Boleto, Dinheiro) ficam ativos no Checkout, App, PDV e Agendamento.
            </p>
            <Button
              asChild
              type="button"
              variant="outline"
              size="sm"
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0"
            >
              <Link to="/workspace/configuracoes" search={{ tab: "checkout" } as any}>
                <CreditCard className="size-4" />
                <span>Configurar Meios & Canais</span>
              </Link>
            </Button>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <IntegrationCard
              provider="asaas"
              title="Asaas"
              description="Conta digital PJ e gateway para recebimento imediato de PIX dinâmico, carnês e liquidação D+0."
              icon={CreditCard}
              existingSetting={settings.find((s: any) => s.provider === "asaas")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              onTestConnection={handleTestAsaas}
              fields={[
                {
                  key: "api_key",
                  label: "Chave de API / Access Token ($aact_...)",
                  type: "password",
                  placeholder: "Insira seu token de API Asaas",
                },
                {
                  key: "webhook_token",
                  label: "Token de Autenticação do Webhook (Opcional)",
                  type: "password",
                  placeholder: "Token para validação de notificações de pagamento",
                },
                {
                  key: "environment",
                  label: "Ambiente (production | sandbox)",
                  placeholder: "production",
                },
              ]}
            />

            <IntegrationCard
              provider="mercadopago"
              title="Mercado Pago"
              description="Gateway para checkout transparente, PIX com QR Code instantâneo e parcelamento no cartão em até 12x."
              icon={CreditCard}
              existingSetting={settings.find((s: any) => s.provider === "mercadopago")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              onTestConnection={handleTestMercadoPago}
              fields={[
                {
                  key: "access_token",
                  label: "Access Token de Produção (APP_USR-...)",
                  type: "password",
                  placeholder: "Insira seu Access Token",
                },
                {
                  key: "public_key",
                  label: "Public Key (APP_USR-...)",
                  placeholder: "Insira sua chave pública",
                },
              ]}
            />

            <IntegrationCard
              provider="stripe"
              title="Stripe"
              description="Processamento de pagamentos globais, cartões de crédito internacionais, Apple Pay e Google Pay."
              icon={CreditCard}
              existingSetting={settings.find((s: any) => s.provider === "stripe")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              onTestConnection={handleTestStripe}
              fields={[
                {
                  key: "secret_key",
                  label: "Secret Key (sk_live_...)",
                  type: "password",
                  placeholder: "sk_live_...",
                },
                {
                  key: "publishable_key",
                  label: "Publishable Key (pk_live_...)",
                  placeholder: "pk_live_...",
                },
              ]}
            />

            <IntegrationCard
              provider="pagar_me"
              title="Pagar.me (Stone Co.)"
              description="Gateway de pagamento de alta conversão para vendas online com divisão automática e antifraude integrado."
              icon={CreditCard}
              existingSetting={settings.find((s: any) => s.provider === "pagar_me")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              onTestConnection={handleTestPagarMe}
              fields={[
                {
                  key: "api_key",
                  label: "Secret Key v5 (sk_...)",
                  type: "password",
                  placeholder: "Chave secreta da Stone / Pagar.me",
                },
                {
                  key: "encryption_key",
                  label: "Encryption Key (ek_...)",
                  placeholder: "Chave de criptografia pública",
                },
              ]}
            />

            <IntegrationCard
              provider="paypal"
              title="PayPal"
              description="Checkout internacional aceito em mais de 200 países, proteção ao comprador e liquidação multimoeda."
              icon={CreditCard}
              existingSetting={settings.find((s: any) => s.provider === "paypal")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              onTestConnection={handleTestPayPal}
              fields={[
                {
                  key: "client_id",
                  label: "Client ID",
                  placeholder: "Insira seu Client ID do PayPal Developer",
                },
                {
                  key: "client_secret",
                  label: "Client Secret",
                  type: "password",
                  placeholder: "Insira sua Secret Key do PayPal",
                },
                {
                  key: "environment",
                  label: "Ambiente (production | sandbox)",
                  placeholder: "production",
                },
              ]}
            />

            <IntegrationCard
              provider="pix_direto"
              title="Chave PIX Direta"
              description="Recebimento direto na conta bancária do lojista sem intermediários. Requer conferência manual do comprovante."
              icon={CreditCard}
              existingSetting={settings.find((s: any) => s.provider === "pix_direto")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                {
                  key: "pix_key",
                  label: "Chave PIX (CPF, CNPJ, E-mail ou Telefone)",
                  placeholder: "Ex: financeiro@sualoja.com.br",
                },
                {
                  key: "key_type",
                  label: "Tipo da Chave (cpf | cnpj | email | phone | random)",
                  placeholder: "email",
                },
                {
                  key: "beneficiary_name",
                  label: "Nome Completo do Titular da Conta",
                  placeholder: "Ex: Minha Empresa LTDA",
                },
                {
                  key: "bank_name",
                  label: "Instituição Bancária",
                  placeholder: "Ex: Nubank, Banco do Brasil, Itaú",
                },
              ]}
            />
          </div>
        </TabsContent>

        {/* 1. ABA COFRE DE IA & BYOK */}
        <TabsContent value="ai_vault" className="space-y-4 outline-none">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
            <Badge variant="outline" className="text-xs border-border bg-muted text-foreground">
              Pool de IA Ativo
            </Badge>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm" className="h-11 min-h-11 px-3 text-xs rounded-lg font-medium cursor-pointer gap-2 border-border text-foreground hover:bg-muted">
                <Link to="/workspace/configuracoes" search={{ tab: "conhecimento" }}>
                  <FileText className="size-4 text-primary" />
                  Base de Conhecimento da Empresa
                  <ExternalLink className="size-3 text-muted-foreground" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="h-11 min-h-11 px-3 text-xs rounded-lg font-medium cursor-pointer gap-2 border-border text-foreground hover:bg-muted">
                <Link to="/workspace/configuracoes/ai">
                  <Key className="size-4 text-primary" />
                  Chaves de IA
                  <ExternalLink className="size-3 text-muted-foreground" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="h-11 min-h-11 px-3 text-xs rounded-lg font-medium cursor-pointer gap-2 border-border text-foreground hover:bg-muted">
                <Link to="/workspace/configuracoes/inteligencia-artificial">
                  <Bot className="size-4 text-primary" />
                  Agentes de IA
                  <ExternalLink className="size-3 text-muted-foreground" />
                </Link>
              </Button>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <SecretVaultCard
              provider="gemini"
              title="Google Gemini AI"
              description="Modelos Gemini 2.5 Flash e 1.5 Pro. Usado na síntese do Studio Escamas, OCR de contratos e curadoria."
              icon={Layers}
              modelsLabel="gemini-2.5-flash, gemini-2.5-pro"
              existingSecret={secrets.find((s: any) => s.provider === "gemini" && s.is_active)}
              onSave={handleSaveSecret}
              onTestConnection={handleTestSecret}
              onDelete={handleDeleteSecret}
            />

            <SecretVaultCard
              provider="openai"
              title="OpenAI ChatGPT"
              description="Modelos GPT-4o e GPT-4o-mini. Alternativa de alta precisão para análise jurídica e redação publicitária."
              icon={Layers}
              modelsLabel="gpt-4o, gpt-4o-mini"
              existingSecret={secrets.find((s: any) => s.provider === "openai" && s.is_active)}
              onSave={handleSaveSecret}
              onTestConnection={handleTestSecret}
              onDelete={handleDeleteSecret}
            />

            <SecretVaultCard
              provider="groq"
              title="Groq Cloud LPU"
              description="Inferência ultra-rápida de modelos abertos com baixa latência para atendimento conversacional."
              icon={Zap}
              modelsLabel="llama-3.3-70b-versatile, llama-3.1-8b-instant"
              existingSecret={secrets.find((s: any) => s.provider === "groq" && s.is_active)}
              onSave={handleSaveSecret}
              onTestConnection={handleTestSecret}
              onDelete={handleDeleteSecret}
            />

            <SecretVaultCard
              provider="openrouter"
              title="OpenRouter Universal"
              description="Gateway unificado para centenas de modelos abertos e proprietários com roteamento de fallback dinâmico."
              icon={Layers}
              modelsLabel="meta-llama, claude, mistral, deepseek"
              existingSecret={secrets.find((s: any) => s.provider === "openrouter" && s.is_active)}
              onSave={handleSaveSecret}
              onTestConnection={handleTestSecret}
              onDelete={handleDeleteSecret}
            />

            <SecretVaultCard
              provider="anthropic"
              title="Anthropic Claude"
              description="Modelos Claude 3.5 Sonnet para redação de contratos complexos e raciocínio analítico avançado."
              icon={Bot}
              modelsLabel="claude-3-5-sonnet, claude-3-haiku"
              existingSecret={secrets.find((s: any) => s.provider === "anthropic" && s.is_active)}
              onSave={handleSaveSecret}
              onTestConnection={handleTestSecret}
              onDelete={handleDeleteSecret}
            />

            <SecretVaultCard
              provider="firecrawl"
              title="Firecrawl (Deep Web Scraping)"
              description="Importador inteligente de páginas e produtos por link. Usado no importador de catálogo e radar de mercado."
              icon={Globe2}
              modelsLabel="Scrape API, Crawl v1, Clean Markdown"
              existingSecret={secrets.find((s: any) => s.provider === "firecrawl" && s.is_active)}
              onSave={handleSaveSecret}
              onTestConnection={handleTestSecret}
              onDelete={handleDeleteSecret}
            />

            <SecretVaultCard
              provider="steel"
              title="Steel.dev (Browser Automation)"
              description="Navegador headless em nuvem para automação de sessões, captura de screenshots e auditoria de concorrência."
              icon={Terminal}
              modelsLabel="Headless Chromium, Session API"
              existingSecret={secrets.find((s: any) => s.provider === "steel" && s.is_active)}
              onSave={handleSaveSecret}
              onTestConnection={handleTestSecret}
              onDelete={handleDeleteSecret}
            />
          </div>
        </TabsContent>

        {/* 2. ABA MARKETPLACES */}
        <TabsContent value="marketplaces" className="space-y-4 outline-none">
          <div className="flex items-center justify-between gap-4 pb-1">
            <h4 className="text-sm font-semibold text-foreground">Canais Integrados</h4>
            <Button asChild size="sm" variant="outline" className="h-8 rounded-lg text-xs font-semibold gap-2 cursor-pointer min-h-11 sm:min-h-0">
              <Link to="/workspace/integracoes/marketplaces">
                Gerenciar Conexões
                <ExternalLink className="size-3 text-muted-foreground" />
              </Link>
            </Button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { id: "ifood", name: "iFood Merchant", desc: "Delivery gastronômico e mercado local", color: "bg-red-500/10 text-red-600 border-red-500/30" },
              { id: "99food", name: "99Food", desc: "Integração para restaurantes parceiros", color: "bg-warning/10 text-warning-strong border-warning/30" },
              { id: "tridelivery", name: "TriDelivery", desc: "Pedidos e cardápio integrados no TriDelivery", color: "bg-warning/10 text-warning-strong border-warning/30" },
              { id: "amoofertas", name: "Amo Ofertas", desc: "Pedidos e vitrine regional Amo Ofertas", color: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30" },
              { id: "amodelivery", name: "Amo Delivery", desc: "Integração direta de pedidos Amo Delivery", color: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30" },
              { id: "rappi", name: "Rappi", desc: "Entregas sob demanda e conveniência", color: "bg-rose-500/10 text-rose-600 border-rose-500/30" },
              { id: "aiqfome", name: "aiqfome", desc: "App de delivery de restaurantes e cidades do interior", color: "bg-purple-500/10 text-purple-600 border-purple-500/30" },
              { id: "mercadolivre", name: "Mercado Livre", desc: "Maior e-commerce da América Latina", color: "bg-warning/10 text-warning-strong border-warning/30" },
              { id: "shopee", name: "Shopee", desc: "Vendas ágeis e frete com cupons", color: "bg-orange-500/10 text-orange-600 border-orange-500/30" },
              { id: "magalu", name: "Magazine Luiza", desc: "Marketplace integrado ao ecossistema Magalu", color: "bg-blue-500/10 text-blue-600 border-blue-500/30" },
              { id: "amazon", name: "Amazon Brasil", desc: "Catálogo unificado e alcance nacional", color: "bg-warning/10 text-warning-strong border-warning/30" },
            ].map((mkt) => {
              const conn = marketplaceConnectors.find((c: MarketplaceConnectorDTO) => c.platform === mkt.id);
              const isConnected = conn && conn.status === "connected";

              return (
                <div key={mkt.id} className="p-4 rounded-lg bg-card border border-border/70 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <h5 className="font-bold text-sm text-foreground">{mkt.name}</h5>
                      {isConnected ? (
                        <Badge variant="outline" className="text-xs bg-emerald-600 hover:bg-emerald-600">
                          Conectado
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs text-muted-foreground">
                          Desconectado
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{mkt.desc}</p>
                  </div>

                  <div className="pt-2 border-t border-border/50 flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">
                      {conn?.last_sync_at
                        ? `Último sync: ${new Date(conn.last_sync_at).toLocaleDateString("pt-BR")}`
                        : "Sem sincronização"}
                    </span>
                    <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs font-semibold text-primary min-h-11 sm:min-h-0">
                      <Link to="/workspace/integracoes/marketplaces">
                        Configurar
                      </Link>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </TabsContent>

        {/* 3. ABA ERPS & EMISSÃO FISCAL */}
        <TabsContent value="erp_fiscal" className="space-y-4 outline-none">
          <div className="grid lg:grid-cols-2 gap-6">
            <IntegrationCard
              provider="bling_erp"
              title="Bling ERP (v3)"
              description="Integração de pedidos, estoque e emissão de notas fiscais via API oficial v3 do Bling."
              icon={FileText}
              existingSetting={settings.find((s: any) => s.provider === "bling_erp")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              onTestConnection={handleTestBling}
              fields={[
                {
                  key: "api_key",
                  label: "Chave de API / Token OAuth2 (Bling v3)",
                  type: "password",
                  placeholder: "Insira o token gerado no painel do Bling",
                },
              ]}
            />

            <IntegrationCard
              provider="tiny_erp"
              title="Tiny ERP (v2)"
              description="Sincronização de catálogo, notas fiscais e controle de expedição via Tiny ERP."
              icon={FileText}
              existingSetting={settings.find((s: any) => s.provider === "tiny_erp")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              onTestConnection={handleTestTiny}
              fields={[
                {
                  key: "api_key",
                  label: "Token de API do Tiny",
                  type: "password",
                  placeholder: "Insira o token de API do Tiny ERP",
                },
              ]}
            />

            <IntegrationCard
              provider="focus_nfe"
              title="Focus NFe"
              description="Emissão autônoma de NF-e (modelo 55), NFC-e (modelo 65) e NFS-e para prestadores de serviço."
              icon={ShieldCheck}
              existingSetting={settings.find((s: any) => s.provider === "focus_nfe")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                {
                  key: "api_token",
                  label: "Token de Produção Focus NFe",
                  type: "password",
                  placeholder: "Insira o token de produção",
                },
                {
                  key: "environment",
                  label: "Ambiente (production | homologation)",
                  placeholder: "production",
                },
              ]}
            />

            <IntegrationCard
              provider="nuvem_fiscal"
              title="Nuvem Fiscal"
              description="Mensageria fiscal em nuvem, autorização de CTe e validação de certificados digitais A1."
              icon={ShieldCheck}
              existingSetting={settings.find((s: any) => s.provider === "nuvem_fiscal")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                {
                  key: "client_id",
                  label: "Client ID Nuvem Fiscal",
                  placeholder: "Ex: nf_client_...",
                },
                {
                  key: "client_secret",
                  label: "Client Secret",
                  type: "password",
                  placeholder: "Chave secreta",
                },
              ]}
            />
          </div>
        </TabsContent>

        {/* 4. ABA LOGÍSTICA & FRETE */}
        <TabsContent value="logistics" className="space-y-4 outline-none">
          <div className="grid lg:grid-cols-2 gap-6">
            <IntegrationCard
              provider="melhor_envio"
              title="Melhor Envio"
              description="Cotação de frete em tempo real (Jadlog, Latam Cargo, Buslog, Correios) e geração de etiquetas."
              icon={Key}
              existingSetting={settings.find((s: any) => s.provider === "melhor_envio")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              onTestConnection={handleTestMelhorEnvio}
              fields={[
                {
                  key: "api_token",
                  label: "Token de Acesso (API Token)",
                  type: "password",
                  placeholder: "Bearer eyJhbGciOiJIUzI1Ni...",
                },
                {
                  key: "environment",
                  label: "Ambiente (production | sandbox)",
                  placeholder: "production",
                },
              ]}
            />

            <IntegrationCard
              provider="correios"
              title="Correios WebServices (CWS)"
              description="Contrato corporativo dos Correios para SEDEX, PAC e Logística Reversa via Sigep Web."
              icon={Truck}
              existingSetting={settings.find((s: any) => s.provider === "correios")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                {
                  key: "cartao_postagem",
                  label: "Número do Cartão de Postagem",
                  placeholder: "Ex: 0071234567",
                },
                {
                  key: "usuario_cws",
                  label: "Usuário do Portal Correios",
                  placeholder: "usuario.cws",
                },
                {
                  key: "codigo_acesso",
                  label: "Código de Acesso / Chave de API",
                  type: "password",
                  placeholder: "Chave gerada no Meu Correios",
                },
              ]}
            />

            <IntegrationCard
              provider="motolink"
              title="MotoLink Express (Entrega Local)"
              description="Despacho autônomo com tarifas dinâmicas de chuva, raio de cobertura urbana e entregadores locais."
              icon={Truck}
              existingSetting={settings.find((s: any) => s.provider === "motolink")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                {
                  key: "max_delivery_radius_km",
                  label: "Raio Máximo de Entrega (km)",
                  placeholder: "Ex: 15",
                },
                {
                  key: "base_dispatch_fee_cents",
                  label: "Taxa Base de Saída do Entregador (em centavos)",
                  placeholder: "Ex: 700 (para R$ 7,00)",
                },
                {
                  key: "auto_dispatch_on_order_accept",
                  label: "Despacho Automático ao Aceitar Pedido (true/false)",
                  placeholder: "true",
                },
              ]}
            />
          </div>
        </TabsContent>

        {/* 5. ABA MENSAGERIA & AGENDA */}
        <TabsContent value="messaging" className="space-y-4 outline-none">
          <div className="grid lg:grid-cols-2 gap-6">
            <WhatsAppInstancesPanel initialInstances={whatsappInstances} onChanged={() => router.invalidate()} />
            <CorporateEmailHostingPanel />
            <IntegrationCard
              provider="whatsapp_cloud_api"
              title="WhatsApp Cloud API (Oficial Meta)"
              description="Disparo automatizado de status de pedidos, agendamentos, vouchers de turismo e propostas diretas."
              icon={MessageCircle}
              existingSetting={settings.find((s: any) => s.provider === "whatsapp_cloud_api")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              onTestConnection={handleTestWhatsApp}
              fields={[
                {
                  key: "phone_number_id",
                  label: "Phone Number ID (Meta Graph)",
                  placeholder: "Ex: 10492837492847",
                },
                {
                  key: "business_account_id",
                  label: "WhatsApp Business Account ID (WABA)",
                  placeholder: "Ex: 10928374829104",
                },
                {
                  key: "access_token",
                  label: "Permanent System User Access Token",
                  type: "password",
                  placeholder: "EAA...",
                },
              ]}
            />

            <IntegrationCard
              provider="govbr_signature"
              title="Assinatura Eletrônica GOV.BR"
              description="Validação de identidade com conta Gov.br (Prata/Ouro) com presunção legal (Lei nº 14.063/2020)."
              icon={ShieldCheck}
              existingSetting={settings.find((s: any) => s.provider === "govbr_signature")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                {
                  key: "client_id",
                  label: "Client ID (Portal Gov.br)",
                  placeholder: "Ex: waesy-signature-app",
                },
                {
                  key: "client_secret",
                  label: "Client Secret (OAuth2)",
                  type: "password",
                  placeholder: "Chave secreta fornecida pelo Gov.br",
                },
                {
                  key: "environment",
                  label: "Ambiente (production | staging)",
                  placeholder: "production",
                },
                {
                  key: "redirect_uri",
                  label: "URL de Retorno Autorizada",
                  placeholder: "https://waesy.com/api/auth/govbr/callback",
                },
              ]}
            />

            <IntegrationCard
              provider="google_calendar_sync"
              title="Sincronização com Google Agenda"
              description="Sincronização bidirecional de agendamentos de serviços, consultas e eventos comunitários."
              icon={Calendar}
              existingSetting={settings.find((s: any) => s.provider === "google_calendar_sync")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                {
                  key: "calendar_id",
                  label: "Google Calendar ID",
                  placeholder: "seu-email@gmail.com ou calendar-id@group.calendar.google.com",
                },
                {
                  key: "service_account_credentials",
                  label: "Service Account JSON / API Key",
                  type: "password",
                  placeholder: '{"type": "service_account", ...}',
                },
              ]}
            />
          </div>
        </TabsContent>

        {/* 5B. ABA E-MAIL CORPORATIVO & HOSPEDAGEM CLOUDWEBLY / CPANEL */}
        <TabsContent value="email_hosting" className="space-y-4 outline-none">
          <div className="grid lg:grid-cols-2 gap-6">
            <CorporateEmailHostingPanel />
          </div>
        </TabsContent>

        {/* 6. ABA PIXELS & GROWTH */}
        <TabsContent value="growth_pixels" className="space-y-4 outline-none">
          <MarketingByokVaultPanel onSaved={() => router.invalidate()} />
          <div className="grid lg:grid-cols-2 gap-6">
            {/* Google Ads & Meta Ads MCP 1-Click OAuth 2.0 Card */}
            <Card className="bg-card rounded-lg border border-border/70 shadow-none flex flex-col justify-between lg:col-span-2">
              <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-3 bg-muted border border-border rounded-lg text-foreground shrink-0">
                      <Zap className="size-5" />
                    </div>
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        Meta Ads e Google Ads
                        <Badge variant="secondary" className="text-xs">
                          OAuth 2.0
                        </Badge>
                      </CardTitle>
                      <CardDescription className="text-xs mt-1">
                        Conexão rápida em 1 clique com descoberta automática de contas, pixels e métricas de gasto real.
                      </CardDescription>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        try {
                          const res = await getExternalAdsOAuthUrl({
                            data: {
                              platform: "meta_ads",
                              returnTo: "/workspace/marketing/anuncios",
                              originUrl: typeof window !== "undefined" ? window.location.origin : undefined,
                            },
                          });
                          if (res?.configured && res.authUrl) {
                            window.location.href = res.authUrl;
                            return;
                          }
                          toast.info(res?.message || "Abra o painel de Anúncios para vincular sua conta Meta Ads.");
                        } catch (err: any) {
                          toast.error(err?.message || "Erro ao iniciar login Meta Ads.");
                        }
                      }}
                      className="h-11 min-h-11 rounded-lg text-xs font-bold px-4 focus-visible:ring-2"
                    >
                      Conectar Meta Ads
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        try {
                          const res = await getExternalAdsOAuthUrl({
                            data: {
                              platform: "google_ads",
                              returnTo: "/workspace/marketing/anuncios",
                              originUrl: typeof window !== "undefined" ? window.location.origin : undefined,
                            },
                          });
                          if (res?.configured && res.authUrl) {
                            window.location.href = res.authUrl;
                            return;
                          }
                          toast.info(res?.message || "Abra o painel de Anúncios para vincular sua conta Google Ads.");
                        } catch (err: any) {
                          toast.error(err?.message || "Erro ao iniciar login Google Ads.");
                        }
                      }}
                      className="h-11 min-h-11 rounded-lg text-xs font-bold px-4 focus-visible:ring-2"
                    >
                      Conectar Google Ads
                    </Button>
                    <Button asChild size="sm" variant="outline" className="h-11 min-h-11 rounded-lg text-xs font-semibold px-4 focus-visible:ring-2">
                      <Link to="/workspace/marketing/anuncios" search={{ tab: undefined }}>
                        Abrir Painel de Anúncios
                      </Link>
                    </Button>
                  </div>
                </div>
              </CardHeader>
            </Card>

            {/* LinkedIn Company Page Integration Card */}
            <Card className="bg-card rounded-lg border border-border shadow-none flex flex-col justify-between">
              <div>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="p-3 bg-muted border border-border rounded-lg text-foreground shrink-0">
                        <Linkedin className="size-5 fill-current" />
                      </div>
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          LinkedIn Company Page
                          {linkedInStatus?.isConnected ? (
                            <Badge variant="outline" className="text-xs bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
                              Conectado Ativo
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs text-muted-foreground">
                              Não Conectado
                            </Badge>
                          )}
                        </CardTitle>
                      </div>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 pt-1">
                  <div className="text-xs text-muted-foreground bg-muted/40 p-3 rounded-lg border border-border/50 flex items-center justify-between">
                    <span>Status da Sindicação:</span>
                    <span className="font-semibold text-foreground">
                      {linkedInStatus?.isPro ? "Plano PRO Ativo (Habilitado)" : "Requer Plano PRO"}
                    </span>
                  </div>

                  {linkedInStatus?.isConnected ? (
                    <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/20 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 className="size-4 text-emerald-600" />
                          <span>Página Vinculada com Sucesso</span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isDisconnectingLinkedIn}
                          onClick={handleDisconnectLinkedIn}
                          className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer min-h-11 sm:min-h-0"
                        >
                          Desconectar
                        </Button>
                      </div>
                      <p className="text-muted-foreground text-xs">
                        <strong>Empresa:</strong> {linkedInStatus.companyName || "LinkedIn Organization"} ({linkedInStatus.companyId || "N/A"})
                      </p>
                      {linkedInStatus.lastSyncedAt && (
                        <p className="text-muted-foreground text-xs">
                          Última sincronização: {new Date(linkedInStatus.lastSyncedAt).toLocaleString("pt-BR")}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3 pt-1">
                      <p className="text-xs text-muted-foreground">
                        Autorize o Waesy a publicar oportunidades de emprego diretamente na timeline e página de carreiras da sua empresa no LinkedIn.
                      </p>
                      <Button
                        type="button"
                        onClick={handleConnectLinkedIn}
                        disabled={isConnectingLinkedIn}
                        className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isConnectingLinkedIn ? (
                          <>
                            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                            <span>Conectando...</span>
                          </>
                        ) : (
                          <>
                            <Linkedin className="size-4 fill-current" />
                            <span>Conectar LinkedIn Company Page</span>
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </div>
            </Card>

            <IntegrationCard
              provider="meta_pixel"
              title="Meta Pixel"
              description="Rastreamento de visualizações de produto, adições ao carrinho e conversões no Facebook e Instagram Ads."
              icon={BarChart}
              existingSetting={settings.find((s: any) => s.provider === "meta_pixel")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                { key: "pixel_id", label: "ID do Pixel da Meta", placeholder: "Ex: 123456789012345" },
                {
                  key: "access_token",
                  label: "API de Conversões (Token de Acesso)",
                  type: "password",
                  placeholder: "EAAB...",
                },
              ]}
            />

            <IntegrationCard
              provider="google_analytics"
              title="Google Analytics 4 (GA4)"
              description="Métricas de navegação em tempo real, funis de conversão e eventos de comércio eletrônico aprimorado."
              icon={BarChart}
              existingSetting={settings.find((s: any) => s.provider === "google_analytics")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                {
                  key: "measurement_id",
                  label: "ID de Métrica do GA4 (Measurement ID)",
                  placeholder: "Ex: G-XXXXXXXXXX",
                },
              ]}
            />

            <IntegrationCard
              provider="google_merchant_center"
              title="Google Merchant Center"
              description="Habilita o catálogo de produtos no Google Shopping via feed XML (/api/feed/xml)."
              icon={BarChart}
              existingSetting={settings.find((s: any) => s.provider === "google_merchant_center")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                {
                  key: "merchant_id",
                  label: "Merchant ID (Apenas Referência)",
                  placeholder: "Ex: 123456789",
                },
              ]}
            />

            <IntegrationCard
              provider="tiktok_pixel"
              title="TikTok Pixel"
              description="Rastreamento de conversões para campanhas de vídeo patrocinadas no TikTok Ads Manager."
              icon={BarChart}
              existingSetting={settings.find((s: any) => s.provider === "tiktok_pixel")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                {
                  key: "pixel_id",
                  label: "TikTok Pixel ID",
                  placeholder: "Ex: C1234567890ABCDEF",
                },
              ]}
            />
          </div>
        </TabsContent>

        {/* 7. ABA MAPAS & ROTAS */}
        <TabsContent value="maps" className="space-y-4 outline-none">
          <div className="grid lg:grid-cols-2 gap-6">
            <IntegrationCard
              provider="map_service"
              title="Provedor de Mapas"
              description="Serviço de renderização de rotas de entrega MotoLink, localização de lojas e turismo local."
              icon={MapPin}
              existingSetting={settings.find((s: any) => s.provider === "map_service")}
              onSave={handleSaveIntegration}
              onDelete={handleDeleteIntegration}
              fields={[
                {
                  key: "provider",
                  label: "Provedor (open_street_map | mapbox | google_maps)",
                  placeholder: "open_street_map",
                },
                {
                  key: "api_key",
                  label: "Chave de API / Access Token (opcional para OSM)",
                  type: "password",
                  placeholder: "pk.eyJ1...",
                },
                {
                  key: "custom_tile_url",
                  label: "URL de Tiles Customizada (opcional)",
                  placeholder: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
                },
              ]}
            />
          </div>
        </TabsContent>

        {/* 8. ABA MCP & OAUTH (ISOLADO POR LOJA) */}
        <TabsContent value="mcp_oauth" className="space-y-4 outline-none">
          {activeStore?.id && workspaceLoaderData?.session?.id && (
            <ChatGptMcpPanel
              key={activeStore.id + workspaceLoaderData.session.id}
              storeId={activeStore.id}
              userId={workspaceLoaderData.session.id}
            />
          )}
          <WorkspaceMcpOAuthPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
