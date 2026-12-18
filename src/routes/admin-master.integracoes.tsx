import { createFileRoute, useRouter } from "@tanstack/react-router";
import { getPublicApiGovernanceSettings, savePublicApiGovernanceSettings, lookupCep, lookupCnpj, parseAddressWithAI, pingPublicApis, type PublicApiGovernanceDTO, type ApiPingResult, type ResolvedAddressDTO, type CnpjCompanyDTO, DEFAULT_PUBLIC_API_GOVERNANCE } from "@/services/public-apis.functions";
import { formatCep, formatCnpj, formatPhone } from "@/lib/document-validator";
import { MapLibreCanvas } from "@/components/mobility/maplibre-canvas";
import { Check, Compass, Navigation, Search, Cpu, Building2, Globe2 } from "lucide-react";
import { useEffect, useState } from "react";
import { getRealtimeChannel } from "@/services/realtime-channel";
import { toast } from "sonner";
import { confirmActionToast } from "@/lib/ui/confirm-action";
import { Plug, MapPin, CreditCard, Mail, Truck, Sliders, Eye, EyeOff, CheckCircle2, AlertCircle, Clock, ShieldCheck, RefreshCw, Save, Radio, Layers, Plus, Trash2, Terminal, Activity, Zap, Linkedin, Copy, ExternalLink, Lock, Plane, Database } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { getLinkedInMasterCredentials, saveLinkedInMasterCredentials, type LinkedInMasterCredentialsDTO } from "@/services/linkedin-integrations.functions";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getPlatformApiIntegrations, updatePlatformApiIntegrations, type PlatformApiIntegrationsDTO } from "@/services/master.functions";
import { listApiKeyPools, saveApiKeyToPool, batchSaveApiKeysToPool, resetProviderPoolCooldowns, toggleApiKeyStatus, deleteApiKeyFromPool, testPoolKeyConnection, listMasterPrompts, saveMasterPrompt, type ApiKeyPoolDTO, type MasterPromptDTO, type ApiProvider } from "@/services/api-orchestrator.functions";
import { GmapsScraperPanel } from "@/components/admin/gmaps-scraper-panel";
import { WebAgentPanel } from "@/components/admin/web-agent-panel";
import { InfotravelIntegrationPanel } from "@/components/admin/infotravel-integration-panel";
import {
  listMasterWhatsAppInstances,
  toggleMasterWhatsAppInstance,
  deleteMasterWhatsAppInstance,
  type WhatsAppChannelInstanceDTO,
} from "@/services/whatsapp-channel-instances.functions";
import { WaesyCloudIntegrationPanel } from "@/components/admin/waesy-cloud-integration-panel";
import { getWaesyCloudStatus, type WaesyCloudStatusDTO } from "@/services/waesy-cloud.functions";
import { WhatsAppQrConnectModal } from "@/components/chat/whatsapp-qr-connect-modal";
import { QrCode, Smartphone } from "lucide-react";

export const Route = createFileRoute("/admin-master/integracoes")({
 head: () => ({ meta: [{ title: "Integrações e Chaves de IA | Waesy Master" }] }),
 loader: async () => {
 try {
 const [integrations, pools, prompts, linkedInCreds, whatsappInstances, waesyCloudStatus] = await Promise.all([
 getPlatformApiIntegrations().catch(() => ({
 mapbox_token: "",
 stripe_public_key: "",
 stripe_secret_key: "",
 asaas_api_key: "",
 resend_api_key: "",
 sendgrid_api_key: "",
 twilio_account_sid: "",
 twilio_auth_token: "",
 melhor_envio_token: "",
 google_maps_api_key: "",
 openai_api_key: "",
 webhook_secret: "",
 active_services: {
 maps: "active" as const,
 payments: "unconfigured" as const,
 email: "unconfigured" as const,
 sms: "unconfigured" as const,
 logistics: "unconfigured" as const,
 },
 })),
 listApiKeyPools().catch(() => []),
 listMasterPrompts().catch(() => []),
        getLinkedInMasterCredentials().catch(() => ({
          clientId: "",
          clientSecretMasked: "",
          redirectUri: "https://waesy.com.br/api/auth/linkedin/callback",
          defaultCompanyId: "",
          scopes: ["openid", "profile", "email", "w_member_social", "w_organization_social"],
          isActive: true,
          hasSecretConfigured: false,
        })),
        listMasterWhatsAppInstances().catch(() => []),
        getWaesyCloudStatus().catch(() => null),
 ]);

 const gov = await getPublicApiGovernanceSettings().catch(() => DEFAULT_PUBLIC_API_GOVERNANCE);
      return { integrations, pools, prompts, gov: gov || DEFAULT_PUBLIC_API_GOVERNANCE, linkedInCreds, whatsappInstances, waesyCloudStatus };
 } catch {
 return {
 integrations: {
 mapbox_token: "",
 stripe_public_key: "",
 stripe_secret_key: "",
 asaas_api_key: "",
 resend_api_key: "",
 sendgrid_api_key: "",
 twilio_account_sid: "",
 twilio_auth_token: "",
 melhor_envio_token: "",
 google_maps_api_key: "",
 openai_api_key: "",
 webhook_secret: "",
 },
 pools: [],
 prompts: [],
        linkedInCreds: {
          clientId: "",
          clientSecretMasked: "",
          redirectUri: "https://waesy.com.br/api/auth/linkedin/callback",
          defaultCompanyId: "",
          scopes: ["openid", "profile", "email", "w_member_social", "w_organization_social"],
          isActive: true,
          hasSecretConfigured: false,
        },
        whatsappInstances: [],
        waesyCloudStatus: null,
      };
 }
 },
 component: AdminMasterIntegracoesPage,
});

type TabType = "database" | "pools" | "prompts" | "maps" | "payments" | "comms" | "logistics" | "webhooks" | "linkedin" | "gmaps" | "webagent" | "infotravel";

function MasterWhatsAppInstancesPanel({ instances, onChanged }: { instances: WhatsAppChannelInstanceDTO[]; onChanged: () => void }) {
 const [busyId, setBusyId] = useState<string | null>(null);
 const [isQrModalOpen, setIsQrModalOpen] = useState(false);
 const [instanceToDelete, setInstanceToDelete] = useState<WhatsAppChannelInstanceDTO | null>(null);
 const [isDeleting, setIsDeleting] = useState(false);

 useEffect(() => {
  let debounceTimer: number | null = null;
  const scheduleRefresh = () => {
   if (debounceTimer !== null) window.clearTimeout(debounceTimer);
   debounceTimer = window.setTimeout(() => {
    debounceTimer = null;
    onChanged();
   }, 600);
  };
  const { channel, unsubscribe } = getRealtimeChannel("admin-master-whatsapp-live");
  channel
   ?.on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_channel_live_state" }, scheduleRefresh)
   .subscribe();
  return () => {
   if (debounceTimer !== null) window.clearTimeout(debounceTimer);
   unsubscribe();
  };
 }, [onChanged]);

 const handleConfirmDelete = async () => {
  if (!instanceToDelete) return;
  setIsDeleting(true);
  try {
   const res = await deleteMasterWhatsAppInstance({
    data: { id: instanceToDelete.id, storeId: instanceToDelete.store_id },
   });
   toast.success(
    res?.gatewayCleanupOk
     ? "Conexão WhatsApp excluída definitivamente."
     : "Registro removido localmente (gateway externo indisponível no momento).",
   );
   setInstanceToDelete(null);
   onChanged();
  } catch (error) {
   toast.error(error instanceof Error ? error.message : "Erro ao excluir instância WhatsApp.");
  } finally {
   setIsDeleting(false);
  }
 };

 return (
  <div className="space-y-6">
   <div className="p-6 rounded-lg bg-card border border-border space-y-4">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
     <div className="space-y-1">
      <div className="flex items-center gap-2">
       <Smartphone className="size-4 text-success" />
       <h3 className="text-sm font-bold text-foreground">WhatsApp Oficial Global</h3>
       <Badge variant="outline" className="text-3xs font-mono border-border text-foreground bg-muted">
        Evolution e Meta Cloud
       </Badge>
      </div>
      <p className="text-xs text-muted-foreground max-w-2xl">
       Canal oficial para corridas Waesy Go, cotações aéreas e validação em <code>profiles.phone_verified_at</code>.
      </p>
     </div>
     <Button
      type="button"
      onClick={() => setIsQrModalOpen(true)}
      className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
     >
      <QrCode className="size-4" />
      <span>Parear WhatsApp via QR</span>
     </Button>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
     <div className="p-3 rounded-lg bg-muted border border-border space-y-1">
      <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">Validação Civil</span>
      <p className="text-xs font-semibold text-foreground">Auto-Verificação</p>
      <p className="text-2xs text-muted-foreground">Marca o WhatsApp como verificado ao enviar mensagem ao número global.</p>
     </div>
     <div className="p-3 rounded-lg bg-muted border border-border space-y-1">
      <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">Waesy Go</span>
      <p className="text-xs font-semibold text-foreground">Corridas e Fretes</p>
      <p className="text-2xs text-muted-foreground">Cotação por localização, despacho e OTP de embarque.</p>
     </div>
     <div className="p-3 rounded-lg bg-muted border border-border space-y-1">
      <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">Viagens e Lojas</span>
      <p className="text-xs font-semibold text-foreground">Aéreo e Catálogo</p>
      <p className="text-2xs text-muted-foreground">Cotações de voos e roteamento para lojas locais.</p>
     </div>
    </div>
   </div>

   <div className="p-6 rounded-lg bg-card border border-border space-y-4">
    <div>
     <h3 className="text-sm font-bold">Instâncias WhatsApp</h3>
     <p className="text-xs text-muted-foreground mt-1">Operação por loja, provedor e estado da conexão.</p>
    </div>
    <div className="space-y-2">
     {instances.map((instance) => (
      <div key={instance.id} className="rounded-lg border border-border p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
       <div>
        <div className="flex items-center gap-2">
         <span className="text-xs font-semibold">{instance.display_name}</span>
         <Badge variant={instance.is_active ? "default" : "secondary"}>{instance.status}</Badge>
         <Badge variant="outline">{instance.connection_mode === "official" ? "Oficial" : "Não oficial"}</Badge>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
         Loja: {instance.store_id} · {instance.provider} · {instance.display_phone_number || instance.phone_number_id || instance.external_instance_id || "sem identificador"}
        </p>
       </div>
       <div className="flex items-center gap-2 self-end md:self-center">
        <Button
         size="sm"
         variant={instance.is_active ? "outline" : "default"}
         disabled={busyId === instance.id || isDeleting}
         onClick={async () => {
          setBusyId(instance.id);
          try {
           await toggleMasterWhatsAppInstance({ data: { id: instance.id, storeId: instance.store_id, active: !instance.is_active } });
           toast.success("Status da instância atualizado.");
           onChanged();
          } catch (error) {
           toast.error(error instanceof Error ? error.message : "Erro ao atualizar instância.");
          } finally {
           setBusyId(null);
          }
         }}
         className="text-xs h-11 min-h-11 focus-visible:ring-2 focus-visible:ring-ring"
        >
         {instance.is_active ? "Desativar" : "Ativar"}
        </Button>
        <Button
         size="sm"
         variant="ghost"
         disabled={busyId === instance.id || isDeleting}
         onClick={() => setInstanceToDelete(instance)}
         className="text-xs h-11 min-h-11 text-destructive hover:text-destructive hover:bg-destructive/10 gap-1 focus-visible:ring-2 focus-visible:ring-ring"
        >
         <Trash2 className="size-4" />
         <span>Excluir</span>
        </Button>
       </div>
      </div>
     ))}
     {instances.length === 0 && (
      <p className="text-xs text-muted-foreground border border-dashed rounded-lg p-4">Nenhuma instância registrada.</p>
     )}
    </div>
   </div>

   <WhatsAppQrConnectModal
    open={isQrModalOpen}
    onOpenChange={setIsQrModalOpen}
    instances={instances}
    onInstancesUpdated={onChanged}
    canManageConnection={true}
    isPlatformMaster={true}
   />

   <AlertDialog
    open={Boolean(instanceToDelete)}
    onOpenChange={(open) => {
     if (!open && !isDeleting) setInstanceToDelete(null);
    }}
   >
    <AlertDialogContent className="rounded-lg p-6 sm:max-w-md pt-safe-modal">
     <AlertDialogHeader className="text-left space-y-2">
      <AlertDialogTitle className="text-base font-bold text-foreground">
       Excluir Conexão WhatsApp Globalmente?
      </AlertDialogTitle>
      <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
       A conexão <strong>{instanceToDelete?.display_name}</strong> ({instanceToDelete?.display_phone_number || instanceToDelete?.instance_key}) será desconectada no gateway e removida da operação da loja. Atendentes e setores vinculados ficarão sem canal padrão até novo vínculo.
      </AlertDialogDescription>
     </AlertDialogHeader>
     <AlertDialogFooter className="pt-4 gap-2">
      <AlertDialogCancel disabled={isDeleting} className="h-11 min-h-11 rounded-lg text-xs">
       Cancelar
      </AlertDialogCancel>
      <AlertDialogAction
       onClick={handleConfirmDelete}
       disabled={isDeleting}
       className="h-11 min-h-11 rounded-lg text-xs font-bold bg-destructive text-destructive-foreground hover:bg-destructive/90"
      >
       {isDeleting ? "Excluindo..." : "Excluir Conexão"}
      </AlertDialogAction>
     </AlertDialogFooter>
    </AlertDialogContent>
   </AlertDialog>
  </div>
 );
}

function AdminMasterIntegracoesPage() {
 const { integrations: initialData, pools: initialPools, prompts: initialPrompts, gov: initialGov, linkedInCreds: initialLinkedIn, whatsappInstances = [], waesyCloudStatus: initialWaesyCloud } = ((Route.useLoaderData?.() as any) || {});
 const router = useRouter();

 const [activeTab, setActiveTab] = useState<TabType>("pools");
 const [isSubmitting, setIsSubmitting] = useState(false);
 const [visibleKeys, setVisibleKeys] = useState<Record<string, boolean>>({});

 // Form states
 const [formData, setFormData] = useState<PlatformApiIntegrationsDTO>(initialData);
 const [pools, setPools] = useState<ApiKeyPoolDTO[]>(initialPools);
 const [prompts, setPrompts] = useState<MasterPromptDTO[]>(initialPrompts);

 // LinkedIn Omni-Bridge State
 const [liClientId, setLiClientId] = useState(initialLinkedIn?.clientId || "");
 const [liClientSecret, setLiClientSecret] = useState(initialLinkedIn?.clientSecretMasked || "");
 const [liRedirectUri, setLiRedirectUri] = useState(initialLinkedIn?.redirectUri || "https://waesy.com.br/api/auth/linkedin/callback");
 const [liCompanyId, setLiCompanyId] = useState(initialLinkedIn?.defaultCompanyId || "");
 const [liIsActive, setLiIsActive] = useState(initialLinkedIn?.isActive ?? true);
 const [isSavingLinkedIn, setIsSavingLinkedIn] = useState(false);

 // Modal: Nova Chave na Pool
 const [isNewKeyModalOpen, setIsNewKeyModalOpen] = useState(false);
 const [newKeyProvider, setNewKeyProvider] = useState<ApiProvider>("firecrawl");
 const [newKeyLabel, setNewKeyLabel] = useState("");
 const [newKeySecret, setNewKeySecret] = useState("");
 const [newKeyPriority, setNewKeyPriority] = useState(1);
 const [newKeyRateLimit, setNewKeyRateLimit] = useState(60);

 // Modal: Editar Prompt Master
 const [isPromptModalOpen, setIsPromptModalOpen] = useState(false);
 const [editingPrompt, setEditingPrompt] = useState<MasterPromptDTO | null>(null);
 const [promptSlug, setPromptSlug] = useState("");
 const [promptTitle, setPromptTitle] = useState("");
 const [promptDescription, setPromptDescription] = useState("");
 const [promptSystemInstruction, setPromptSystemInstruction] = useState("");
 const [promptTemplate, setPromptTemplate] = useState("");
 const [promptModel, setPromptModel] = useState("gemini-2.5-flash");
 const [promptTemperature, setPromptTemperature] = useState(0.2);

  // Governança de Mapas & APIs Públicas
  const [govSettings, setGovSettings] = useState<PublicApiGovernanceDTO>(initialGov || DEFAULT_PUBLIC_API_GOVERNANCE);
  const [isSavingGov, setIsSavingGov] = useState(false);
  const handleSaveGov = async () => {
    setIsSavingGov(true);
    try {
      await savePublicApiGovernanceSettings({ data: { settings: govSettings } });
      toast.success("Configurações de governança salvas com sucesso!");
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar governança.");
    } finally {
      setIsSavingGov(false);
    }
  };

  const [isPinging, setIsPinging] = useState(false);
  const [pingResults, setPingResults] = useState<ApiPingResult[]>([]);
  const handleRunPingTest = async () => {
    setIsPinging(true);
    try {
      const res = await pingPublicApis();
      setPingResults(res);
      toast.success("Conectividade dos endpoints testada com sucesso!");
    } catch (err: any) {
      toast.error(err.message || "Erro ao testar conectividade.");
    } finally {
      setIsPinging(false);
    }
  };

  // Testadores Sandbox
  const [sandboxCep, setSandboxCep] = useState("");
  const [isSearchingCep, setIsSearchingCep] = useState(false);
  const [cepResult, setCepResult] = useState<ResolvedAddressDTO | null>(null);
  const handleTestCepLookup = async () => {
    if (!sandboxCep.trim()) return;
    setIsSearchingCep(true);
    try {
      const res = await lookupCep({ data: { cep: sandboxCep } });
      setCepResult(res);
      toast.success("CEP consultado com sucesso!");
    } catch (err: any) {
      toast.error(err.message || "Erro ao consultar CEP.");
    } finally {
      setIsSearchingCep(false);
    }
  };

  const [sandboxCnpj, setSandboxCnpj] = useState("");
  const [isSearchingCnpj, setIsSearchingCnpj] = useState(false);
  const [cnpjResult, setCnpjResult] = useState<CnpjCompanyDTO | null>(null);
  const handleTestCnpjLookup = async () => {
    if (!sandboxCnpj.trim()) return;
    setIsSearchingCnpj(true);
    try {
      const res = await lookupCnpj({ data: { cnpj: sandboxCnpj } });
      setCnpjResult(res);
      toast.success("CNPJ consultado com sucesso!");
    } catch (err: any) {
      toast.error(err.message || "Erro ao consultar CNPJ.");
    } finally {
      setIsSearchingCnpj(false);
    }
  };

  const [sandboxNlp, setSandboxNlp] = useState("");
  const [isParsingNlp, setIsParsingNlp] = useState(false);
  const [nlpResult, setNlpResult] = useState<any>(null);
  const handleTestNlpLookup = async () => {
    if (!sandboxNlp.trim()) return;
    setIsParsingNlp(true);
    try {
      const res = await parseAddressWithAI({ data: { rawText: sandboxNlp } });
      setNlpResult(res);
      toast.success("Endereço decomposto com IA!");
    } catch (err: any) {
      toast.error(err.message || "Erro no processamento de linguagem natural.");
    } finally {
      setIsParsingNlp(false);
    }
  };

 const toggleVisibility = (key: string) => {
 setVisibleKeys((prev) => ({ ...prev, [key]: !prev[key] }));
 };

 const handleInputChange = (key: keyof PlatformApiIntegrationsDTO, value: string) => {
 setFormData((prev) => ({ ...prev, [key]: value }));
 };

 const handleSave = async (e: React.FormEvent) => {
 e.preventDefault();
 setIsSubmitting(true);

 try {
 await updatePlatformApiIntegrations({
 data: {
 mapbox_token: formData.mapbox_token,
 stripe_public_key: formData.stripe_public_key,
 stripe_secret_key: formData.stripe_secret_key,
 asaas_api_key: formData.asaas_api_key,
 resend_api_key: formData.resend_api_key,
 sendgrid_api_key: formData.sendgrid_api_key,
 twilio_account_sid: formData.twilio_account_sid,
 twilio_auth_token: formData.twilio_auth_token,
 melhor_envio_token: formData.melhor_envio_token,
 google_maps_api_key: formData.google_maps_api_key,
 openai_api_key: formData.openai_api_key,
 webhook_secret: formData.webhook_secret,
 meta_app_id: formData.meta_app_id,
 meta_app_secret: formData.meta_app_secret,
 google_client_id: formData.google_client_id,
 google_client_secret: formData.google_client_secret,
 mercadolivre_app_id: formData.mercadolivre_app_id,
 mercadolivre_client_secret: formData.mercadolivre_client_secret,
 ifood_client_id: formData.ifood_client_id,
 ifood_client_secret: formData.ifood_client_secret,
 shopee_partner_id: formData.shopee_partner_id,
 shopee_partner_key: formData.shopee_partner_key,
 abacatepay_api_key: formData.abacatepay_api_key,
 mercadopago_access_token: formData.mercadopago_access_token,
 paypal_client_id: formData.paypal_client_id,
 paypal_client_secret: formData.paypal_client_secret,
 },
 });

 toast.success("Credenciais e integrações atualizadas com sucesso!");
 await router.invalidate();
 } catch (err: any) {
 toast.error(err.message || "Erro ao salvar integrações.");
 } finally {
 setIsSubmitting(false);
 }
 };

 // Ações da Pool de Chaves (Suporte a Chave Única ou Lote Multi-Key para Groq / OpenRouter / Gemini)
 const [isResettingCooldowns, setIsResettingCooldowns] = useState(false);

 const handleResetPoolCooldowns = async (provider?: ApiProvider) => {
 setIsResettingCooldowns(true);
 try {
 await resetProviderPoolCooldowns({ data: { provider } });
 const refreshed = await listApiKeyPools().catch(() => pools);
 setPools(refreshed);
 toast.success(provider ? `Cooldowns de ${provider} resetados!` : "Cooldowns 429 de todas as pools resetados!");
 router.invalidate();
 } catch (e: any) {
 toast.error(e.message || "Erro ao resetar cooldowns.");
 } finally {
 setIsResettingCooldowns(false);
 }
 };

 const handleSaveKeyToPool = async () => {
 if (!newKeySecret.trim()) {
 toast.error("Informe pelo menos uma chave de API.");
 return;
 }

 const parsedKeys = newKeySecret
 .split(/[\r\n,;]+/)
 .map((k) => k.trim().replace(/^[\(\[\{"'`\s]+|[\)\]\}"'`\s,;]+$/g, "").replace(/^bearer\s+/i, ""))
 .filter((k) => k.length >= 4);

 if (parsedKeys.length === 0) {
 toast.error("Nenhuma chave válida informada.");
 return;
 }

 const baseLabel = newKeyLabel.trim() || `${newKeyProvider.toUpperCase()} Pool Key`;

 try {
 if (parsedKeys.length > 1) {
 const batchRes = await batchSaveApiKeysToPool({
 data: {
 provider: newKeyProvider,
 labelPrefix: baseLabel,
 rawKeysText: parsedKeys.join("\n"),
 priority: newKeyPriority,
 rateLimitPerMinute: newKeyRateLimit,
 },
 });
 toast.success(
 `${batchRes.count} chave(s) adicionada(s) ao pool de ${newKeyProvider.toUpperCase()}.`
 );
 const refreshed = await listApiKeyPools().catch(() => pools);
 setPools(refreshed);
 } else {
 const created = await saveApiKeyToPool({
 data: {
 provider: newKeyProvider,
 label: baseLabel,
 apiKey: parsedKeys[0],
 priority: newKeyPriority,
 rateLimitPerMinute: newKeyRateLimit,
 },
 });
 toast.success("Chave adicionada ao pool com sucesso!");
 setPools((prev) => [created as any, ...prev]);
 }

 setIsNewKeyModalOpen(false);
 setNewKeyLabel("");
 setNewKeySecret("");
 router.invalidate();
 } catch (e: any) {
 toast.error(e.message || "Erro ao cadastrar chave(s) no pool.");
 }
 };

 const handleToggleKey = async (id: string, currentStatus: boolean) => {
 try {
 await toggleApiKeyStatus({ data: { id, isActive: !currentStatus } });
 setPools((prev) =>
 prev.map((k) => (k.id === id ? { ...k, is_active: !currentStatus } : k)),
 );
 toast.success(`Chave ${!currentStatus ? "ativada" : "desativada"} na rotação.`);
 } catch (e: any) {
 toast.error(e.message || "Erro ao alternar chave.");
 }
 };

 const handleDeleteKey = (id: string) => {
 confirmActionToast("Deseja remover esta chave da pool?", async () => {
    try {
      await deleteApiKeyFromPool({ data: { id } });
      setPools((prev) => prev.filter((k) => k.id !== id));
      toast.success("Chave removida da pool.");
    } catch (e: any) {
      toast.error(e.message || "Erro ao excluir chave.");
    }
 });
  };

  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [testedKeyStatus, setTestedKeyStatus] = useState<
    Record<string, { success: boolean; latencyMs?: number; error?: string }>
  >({});

  const handleTestPoolKey = async (id: string) => {
    setTestingKeyId(id);
    try {
      const res = await testPoolKeyConnection({ data: { id } });
      setTestedKeyStatus((prev) => ({ ...prev, [id]: res }));
      if (res.success) {
        toast.success(`Conexão confirmada com sucesso (${res.latencyMs}ms)!`);
      } else {
        toast.error(`Falha no teste: ${res.error || "Erro de conexão"}`);
      }
    } catch (e: any) {
      setTestedKeyStatus((prev) => ({
        ...prev,
        [id]: { success: false, latencyMs: 0, error: e.message },
      }));
      toast.error(e.message || "Erro ao testar conexão da chave.");
    } finally {
      setTestingKeyId(null);
    }
  };

 // Ações de Prompts Master
 const handleOpenEditPrompt = (prompt?: MasterPromptDTO) => {
 if (prompt) {
 setEditingPrompt(prompt);
 setPromptSlug(prompt.slug);
 setPromptTitle(prompt.title);
 setPromptDescription(prompt.description || "");
 setPromptSystemInstruction(prompt.system_instruction);
 setPromptTemplate(prompt.prompt_template);
 setPromptModel(prompt.target_model);
 setPromptTemperature(prompt.temperature);
 } else {
 setEditingPrompt(null);
 setPromptSlug("");
 setPromptTitle("");
 setPromptDescription("");
 setPromptSystemInstruction("Você é um assistente de catálogo de alto padrão...");
 setPromptTemplate("Analise o conteúdo:\n{{raw_content}}\n\nRetorne JSON...");
 setPromptModel("gemini-2.5-flash");
 setPromptTemperature(0.2);
 }
 setIsPromptModalOpen(true);
 };

 const handleSavePrompt = async () => {
 if (!promptSlug.trim() || !promptTitle.trim() || !promptSystemInstruction.trim()) {
 toast.error("Preencha todos os campos obrigatórios do prompt.");
 return;
 }

 try {
 const saved = await saveMasterPrompt({
 data: {
 id: editingPrompt?.id,
 slug: promptSlug,
 title: promptTitle,
 description: promptDescription,
 systemInstruction: promptSystemInstruction,
 promptTemplate: promptTemplate,
 targetProvider: "gemini",
 targetModel: promptModel,
 temperature: promptTemperature,
 isDefault: editingPrompt ? editingPrompt.is_default : false,
 },
 });

 toast.success("Prompt Master salvo com sucesso!");
 setIsPromptModalOpen(false);
 if (editingPrompt) {
 setPrompts((prev) => prev.map((p) => (p.id === saved.id ? (saved as any) : p)));
 } else {
 setPrompts((prev) => [saved as any, ...prev]);
 }
 router.invalidate();
 } catch (e: any) {
 toast.error(e.message || "Erro ao salvar Prompt Master.");
 }
 };

 return (
 <div className="space-y-6 max-w-5xl">
 {/* Header com indicador de autoridade master */}
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/40">
 <div>
 <div className="flex items-center gap-2">
 <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
 <Zap className="size-5" />
 </div>
 <h1 className="text-2xl font-black tracking-tight text-foreground">
 Integrações
 </h1>
 </div>
 <p className="text-xs text-muted-foreground mt-1">
 Gerenciamento central com rotação automática, failover server-side, prompts master e limites anti-abuso.
 </p>
 </div>

 <div className="flex items-center gap-2">
 <Badge variant="outline" className="gap-2 px-3 py-1 font-mono text-2xs">
 <ShieldCheck className="size-3.5 text-emerald-500" />
 <span>Vault Seguro Server-Side</span>
 </Badge>
 </div>
 </div>

 {/* Navegação por Abas */}
 <div className="flex flex-nowrap overflow-x-auto scroll-area-carousel no-scrollbar snap-x gap-2 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
 <button
 type="button"
 onClick={() => setActiveTab("database")}
 className={`flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold transition-colors duration-200 shrink-0 cursor-pointer ${
 activeTab === "database"
 ? "bg-foreground text-background shadow-xs"
 : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 <Database className="size-4" />
 <span>Waesy Cloud & Banco</span>
 <Badge variant="outline" className="text-3xs px-2 py-0 border-primary/40 text-primary bg-primary/10">BaaS</Badge>
 </button>

 <button
 type="button"
 onClick={() => setActiveTab("pools")}
 className={`flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold transition-colors duration-200 shrink-0 cursor-pointer ${
 activeTab === "pools"
 ? "bg-foreground text-background shadow-xs"
 : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 <Layers className="size-4" />
 <span>Pool de Chaves e Rotação</span>
 </button>

 <button
 type="button"
 onClick={() => setActiveTab("prompts")}
 className={`flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold transition-colors duration-200 shrink-0 cursor-pointer ${
 activeTab === "prompts"
 ? "bg-foreground text-background shadow-xs"
 : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 <Terminal className="size-4" />
 <span>Prompts Master (IA)</span>
 </button>

 <button
 type="button"
 onClick={() => setActiveTab("maps")}
 className={`flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold transition-colors duration-200 shrink-0 cursor-pointer ${
 activeTab === "maps"
 ? "bg-foreground text-background shadow-xs"
 : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 <MapPin className="size-4" />
 <span>Serviços de Mapas</span>
 </button>

 <button
 type="button"
 onClick={() => setActiveTab("payments")}
 className={`flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold transition-colors duration-200 shrink-0 cursor-pointer ${
 activeTab === "payments"
 ? "bg-foreground text-background shadow-xs"
 : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 <CreditCard className="size-4" />
 <span>Gateways de Pagamento</span>
 </button>

 <button
 type="button"
 onClick={() => setActiveTab("comms")}
 className={`flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold transition-colors duration-200 shrink-0 cursor-pointer ${
 activeTab === "comms"
 ? "bg-foreground text-background shadow-xs"
 : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 <Mail className="size-4" />
 <span>Mensageria</span>
 </button>

 <button
 type="button"
 onClick={() => setActiveTab("webhooks")}
 className={`flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold transition-colors duration-200 shrink-0 cursor-pointer ${
 activeTab === "webhooks"
 ? "bg-foreground text-background shadow-xs"
 : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 <Radio className="size-4" />
 <span>Webhooks</span>
  </button>

  <button
    type="button"
    onClick={() => setActiveTab("linkedin")}
    className={`flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold transition-colors duration-200 shrink-0 cursor-pointer ${
      activeTab === "linkedin"
        ? "bg-foreground text-background shadow-xs"
        : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
    } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
  >
    <Linkedin className="size-4 text-primary" />
    <span>LinkedIn Omni-Bridge</span>
    <Badge variant="outline" className="text-3xs px-2 py-0 border-blue-500/40 text-blue-500 bg-blue-500/10">OAuth 2.0</Badge>
  </button>

  <button
    type="button"
    onClick={() => setActiveTab("gmaps")}
    className={`flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold transition-colors duration-200 shrink-0 cursor-pointer ${
      activeTab === "gmaps"
        ? "bg-foreground text-background shadow-xs"
        : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
    } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
  >
    <MapPin className="size-4" />
    <span>Extrator Google Maps</span>
  </button>

  <button
    type="button"
    onClick={() => setActiveTab("webagent")}
    className={`flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold transition-colors duration-200 shrink-0 cursor-pointer ${
      activeTab === "webagent"
        ? "bg-foreground text-background shadow-xs"
        : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
    } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
  >
    <Globe2 className="size-4" />
    <span>Agente Web</span>
  </button>

  <button
    type="button"
    onClick={() => setActiveTab("infotravel")}
    className={`flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold transition-colors duration-200 shrink-0 cursor-pointer ${
      activeTab === "infotravel"
        ? "bg-foreground text-background shadow-xs"
        : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
    } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
  >
    <Plane className="size-4" />
    <span>Infotravel e Operadoras</span>
    <Badge variant="outline" className="text-3xs px-2 py-0 border-sky-500/40 text-sky-500 bg-sky-500/10">Sync</Badge>
  </button>
 </div>

 {/* ── ABA: WAESY CLOUD & BANCO DE DADOS SOBERANO ── */}
 {activeTab === "database" && (
 <WaesyCloudIntegrationPanel
 initialStatus={initialWaesyCloud}
 onRefresh={() => router.invalidate()}
 />
 )}

 {/* ── ABA 1: POOL DE CHAVES & ROTAÇÃO ── */}
 {activeTab === "pools" && (
 <div className="space-y-5">
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
 <div>
 <h2 className="text-base font-bold text-foreground">Pool Multi-Chaves de APIs</h2>
 <p className="text-xs text-muted-foreground">
 Cadastre múltiplas chaves para Groq, OpenRouter, Gemini Flash, Firecrawl e Steel.dev com rotação Round-Robin e failover automático intra-provedor contra erro 429.
 </p>
 </div>
 <div className="flex flex-wrap items-center gap-2">
 <Button
 variant="outline"
 onClick={() => handleResetPoolCooldowns()}
 disabled={isResettingCooldowns}
 className="rounded-lg font-bold text-xs h-11 min-h-11 gap-2"
 >
 <RefreshCw className={`size-3.5 ${isResettingCooldowns ? "animate-spin motion-reduce:animate-none" : ""}`} />
 <span>Limpar Cooldowns 429</span>
 </Button>
 <Button
 onClick={() => setIsNewKeyModalOpen(true)}
 className="rounded-lg font-bold text-xs h-11 min-h-11 gap-2"
 >
 <Plus className="size-3.5" />
 <span>Adicionar Chave(s) à Pool</span>
 </Button>
 </div>
 </div>

 {pools.length === 0 ? (
 <div className="p-12 text-center border border-dashed border-border rounded-lg space-y-3 bg-muted/10">
 <Zap className="size-8 text-muted-foreground mx-auto" />
 <p className="text-sm font-bold text-foreground">Nenhuma chave cadastrada na pool</p>
 <p className="text-xs text-muted-foreground max-w-sm mx-auto">
 Adicione suas chaves corporativas para habilitar a importação inteligente de produtos e processamento de IA.
 </p>
 </div>
 ) : (
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 {pools.map((key) => (
 <div
 key={key.id}
 className="p-5 rounded-lg bg-card border border-border/70 space-y-3 shadow-2xs group"
 >
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-2">
 <Badge className="font-mono uppercase text-2xs font-bold">
 {key.provider}
 </Badge>
 <span className="font-bold text-sm text-foreground">{key.label}</span>
 </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={testingKeyId === key.id}
                  onClick={() => handleTestPoolKey(key.id)}
                  className="h-11 min-h-11 sm:h-8 px-2 text-2xs rounded-lg gap-1 border-border/80"
                >
                  {testingKeyId === key.id ? (
                    <RefreshCw className="size-3 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Zap className="size-3 text-warning-strong" />
                  )}
                  <span>Testar</span>
                </Button>
                <Switch
                  checked={key.is_active}
                  onCheckedChange={() => handleToggleKey(key.id, key.is_active)}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 text-destructive hover:bg-destructive/10"
                  onClick={() => handleDeleteKey(key.id)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs font-mono bg-muted/40 p-3 rounded-lg">
              <span className="text-muted-foreground">{key.masked_key}</span>
              <span className="text-2xs text-foreground font-bold">
                {key.daily_request_count} reqs hoje
              </span>
            </div>

            {testedKeyStatus[key.id] && (
              <div
                className={`text-2xs p-2 rounded-lg flex items-center justify-between ${
                  testedKeyStatus[key.id].success
                    ? "text-emerald-500 bg-emerald-500/10"
                    : "text-rose-500 bg-rose-500/10"
                }`}
              >
                <div className="flex items-center gap-2">
                  {testedKeyStatus[key.id].success ? (
                    <CheckCircle2 className="size-3 shrink-0" />
                  ) : (
                    <AlertCircle className="size-3 shrink-0" />
                  )}
                  <span>
                    {testedKeyStatus[key.id].success
                      ? `Conexão ativa (${testedKeyStatus[key.id].latencyMs}ms)`
                      : testedKeyStatus[key.id].error || "Falha na conexão"}
                  </span>
                </div>
              </div>
            )}

            {key.last_error_message && !testedKeyStatus[key.id] && (
              <div className="text-2xs text-rose-500 bg-rose-500/10 p-2 rounded-lg flex items-center gap-2">
                <AlertCircle className="size-3 shrink-0" />
                <span className="truncate">{key.last_error_message}</span>
              </div>
            )}
 </div>
 ))}
 </div>
 )}
 </div>
 )}

 {/* ── ABA 2: PROMPTS MASTER (IA) ── */}
 {activeTab === "prompts" && (
 <div className="space-y-5">
 <div className="flex items-center justify-between">
 <div>
 <h2 className="text-base font-bold text-foreground">Prompts Master da Plataforma</h2>
 <p className="text-xs text-muted-foreground">
 Governança central dos templates e diretrizes de sistema que orientam a extração e refinamento de dados.
 </p>
 </div>
 <Button
 onClick={() => handleOpenEditPrompt()}
 className="rounded-lg font-bold text-xs h-11 min-h-11 sm:h-9 gap-2"
 >
 <Plus className="size-3.5" />
 <span>Novo Prompt Master</span>
 </Button>
 </div>

 <div className="grid grid-cols-1 gap-4">
 {prompts.map((prompt) => (
 <div
 key={prompt.id}
 className="p-5 rounded-lg bg-card border border-border/70 space-y-3 shadow-2xs"
 >
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-2">
 <span className="font-bold text-base text-foreground">{prompt.title}</span>
 {prompt.is_default && (
 <Badge className="bg-primary text-primary-foreground font-bold text-2xs">
 Padrão da Plataforma
 </Badge>
 )}
 </div>
 <Button
 variant="outline"
 size="sm"
 className="rounded-lg font-bold text-xs h-11 min-h-11 sm:h-8"
 onClick={() => handleOpenEditPrompt(prompt)}
 >
 Editar Prompt
 </Button>
 </div>

 <p className="text-xs text-muted-foreground leading-relaxed">
 {prompt.description || "Sem descrição"}
 </p>

 <div className="p-3 bg-muted/40 rounded-lg font-mono text-2xs space-y-1 text-muted-foreground">
 <div className="font-bold text-foreground">Instrução de Sistema:</div>
 <div className="line-clamp-2">{prompt.system_instruction}</div>
 </div>
 </div>
 ))}
 </div>
 </div>
 )}

 {/* ── ABA 3: MAPAS (OSM vs GOOGLE) ── */}
 {activeTab === "maps" && (
        <div className="space-y-6">
          {/* Header & Status Canônico */}
          <div className="p-6 rounded-lg bg-card border border-border/70 space-y-4 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/40">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-foreground">
                    Serviços de Mapas
                  </h2>
                  <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 gap-1 font-bold text-2xs">
                    <CheckCircle2 className="size-3" /> MapLibre Ativo (Zero Key)
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground max-w-2xl">
                  A Waesy utiliza cartografia real OpenStreetMap com renderização em Retina 2x via CARTO Voyager e Dark Matter.
                  Nenhuma chave paga é obrigatória. Suporte a autopreenchimento de endereços via BrasilAPI v2, ViaCEP, consulta oficial de CNPJ e inteligência geográfica.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Badge variant="outline" className="text-2xs font-mono text-muted-foreground gap-1">
                  <Globe2 className="size-3 text-primary" /> Tiles Globais HTTPS
                </Badge>
                <Badge variant="outline" className="text-2xs font-mono text-muted-foreground gap-1">
                  <ShieldCheck className="size-3 text-emerald-500" /> RLS Protegido
                </Badge>
              </div>
            </div>

            {/* Seleção do Estilo Visual Canônico */}
            <div className="space-y-3">
              <Label className="text-xs font-bold text-foreground block">
                Tema / Camada de Mapa Padrão
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    id: "osm_standard",
                    name: "OpenStreetMap Standard (Recomendado)",
                    desc: "Camada oficial OpenStreetMap 100% aberta, livre de marcas d'água e sem restrição de chaves.",
                    badge: "100% Livre & Oficial",
                  },
                  {
                    id: "carto_voyager",
                    name: "CARTO Voyager (Retina 2x)",
                    desc: "Estilo claro de alto contraste. Requer chave comercial para omitir marca d'água.",
                    badge: "Estilo Alternativo",
                  },
                  {
                    id: "carto_dark",
                    name: "CARTO Dark Matter (Retina 2x)",
                    desc: "Estilo escuro moderno para visualização noturna. Requer chave comercial.",
                    badge: "Estilo Alternativo",
                  },
                ].map((style) => {
                  const isSelected = govSettings.defaultMapProvider === style.id;
                  return (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() =>
                        setGovSettings((prev) => ({
                          ...prev,
                          defaultMapProvider: style.id as any,
                        }))
                      }
                      className={`p-4 rounded-lg border text-left transition-colors duration-200 cursor-pointer select-none space-y-2 ${
                        isSelected
                          ? "bg-primary/5 border-primary ring-1 ring-primary shadow-2xs"
                          : "bg-muted/20 border-border/70 hover:border-foreground/30 hover:bg-muted/40"
                      } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-foreground leading-tight">
                          {style.name}
                        </span>
                        <Badge variant="secondary" className="text-2xs font-semibold">
                          {style.badge}
                        </Badge>
                      </div>
                      <p className="text-2xs text-muted-foreground leading-relaxed">
                        {style.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Chaves Opcionais de Terceiros */}
            <div className="pt-2 border-t border-border/40 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="google_maps_api_key" className="text-xs font-bold text-foreground">
                  Chave Google Maps API (Opcional)
                </Label>
                <div className="relative">
                  <Input
                    id="google_maps_api_key"
                    type={visibleKeys["google_maps"] ? "text" : "password"}
                    value={formData.google_maps_api_key || ""}
                    onChange={(e) => handleInputChange("google_maps_api_key", e.target.value)}
                    placeholder="AIzaSy..."
                    className="h-10 text-xs font-mono pr-10 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => toggleVisibility("google_maps")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {visibleKeys["google_maps"] ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                <span className="text-2xs text-muted-foreground">
                  Se preenchida, permite ativar serviços proprietários da Google como fallback secundário.
                </span>
              </div>

              <div className="space-y-2">
                <Label htmlFor="mapbox_token" className="text-xs font-bold text-foreground">
                  Token Mapbox GL (Opcional)
                </Label>
                <div className="relative">
                  <Input
                    id="mapbox_token"
                    type={visibleKeys["mapbox"] ? "text" : "password"}
                    value={formData.mapbox_token || ""}
                    onChange={(e) => handleInputChange("mapbox_token", e.target.value)}
                    placeholder="pk.eyJ1..."
                    className="h-10 text-xs font-mono pr-10 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => toggleVisibility("mapbox")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {visibleKeys["mapbox"] ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                <span className="text-2xs text-muted-foreground">
                  Opcional. Permite usar estilos vetoriais customizados do Mapbox Studio.
                </span>
              </div>
            </div>
          </div>

          {/* ── SEÇÃO 2: MATRIZ DE GOVERNANÇA (TOGGLES LIGA/DESLIGA) ── */}
          <div className="p-6 rounded-lg bg-card border border-border/70 space-y-5 shadow-2xs">
            <div className="flex items-center justify-between pb-3 border-b border-border/40">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Governança de IA
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Ative ou desative cada integração individualmente de acordo com a política da sua rede.
                </p>
              </div>
              <Button
                type="button"
                onClick={handleSaveGov}
                disabled={isSavingGov}
                className="rounded-lg font-bold text-xs h-11 min-h-11 sm:h-9 gap-2"
              >
                {isSavingGov ? <RefreshCw className="size-3.5 animate-spin motion-reduce:animate-none" /> : <Save className="size-3.5" />}
                <span>Salvar Governança</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                {
                  id: "isMapServiceActive",
                  title: "Serviço de Mapas Ativo (Global)",
                  desc: "Renderiza mapas interativos reais em mobilidade, vitrines e onboarding.",
                  checked: govSettings.isMapServiceActive,
                  onChange: (checked: boolean) =>
                    setGovSettings((prev) => ({ ...prev, isMapServiceActive: checked })),
                },
                {
                  id: "isCepAutoFillActive",
                  title: "Autopreenchimento de Endereço por CEP",
                  desc: "Consulta BrasilAPI v2 com coordenadas geográficas e fallback para ViaCEP.",
                  checked: govSettings.isCepAutoFillActive,
                  onChange: (checked: boolean) =>
                    setGovSettings((prev) => ({ ...prev, isCepAutoFillActive: checked })),
                },
                {
                  id: "isCnpjLookupActive",
                  title: "Consulta Oficial de CNPJ (Receita Federal)",
                  desc: "Busca em tempo real de Razão Social, Nome Fantasia, CNAE e Endereço da empresa.",
                  checked: govSettings.isCnpjLookupActive,
                  onChange: (checked: boolean) =>
                    setGovSettings((prev) => ({ ...prev, isCnpjLookupActive: checked })),
                },
                {
                  id: "isCpfValidationActive",
                  title: "Validação Rigorosa de CPF (Módulo 11)",
                  desc: "Verificação algorítmica matemática oficial contra dígitos incorretos e fraudes.",
                  checked: govSettings.isCpfValidationActive,
                  onChange: (checked: boolean) =>
                    setGovSettings((prev) => ({ ...prev, isCpfValidationActive: checked })),
                },
                {
                  id: "isBirthDateValidationActive",
                  title: "Validação de Maioridade (18+ Anos)",
                  desc: "Checagem de idade mínima para cadastro de motoristas, entregadores e lojas.",
                  checked: govSettings.isBirthDateValidationActive,
                  onChange: (checked: boolean) =>
                    setGovSettings((prev) => ({ ...prev, isBirthDateValidationActive: checked })),
                },
                {
                  id: "isAiAddressParserActive",
                  title: "Autopreenchimento Inteligente com IA / NLP",
                  desc: "Permite colar endereços livres e decompõe com precisão cirúrgica no mapa.",
                  checked: govSettings.isAiAddressParserActive,
                  onChange: (checked: boolean) =>
                    setGovSettings((prev) => ({ ...prev, isAiAddressParserActive: checked })),
                },
                {
                  id: "isSimLabsClassifiedTelemetryActive",
                  title: "Métricas e Simulador na Vitrine de Anúncios",
                  desc: "Exibe score de atratividade comercial, viabilidade, payback e auditoria cadastral de CNPJ nos anúncios de negócios e pontos comerciais. (Desativado por padrão)",
                  checked: govSettings.isSimLabsClassifiedTelemetryActive ?? false,
                  onChange: (checked: boolean) =>
                    setGovSettings((prev) => ({
                      ...prev,
                      isSimLabsClassifiedTelemetryActive: checked,
                    })),
                },
              ].map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-lg bg-muted/20 border border-border/70 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <span className="text-xs font-bold text-foreground block">
                      {item.title}
                    </span>
                    <p className="text-2xs text-muted-foreground leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                  <Switch checked={item.checked} onCheckedChange={item.onChange} className="shrink-0 mt-1" />
                </div>
              ))}
            </div>
          </div>

          {/* ── SEÇÃO 3: MONITOR DE LATÊNCIA & PING TEST EM TEMPO REAL ── */}
          <div className="p-6 rounded-lg bg-card border border-border/70 space-y-4 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/40">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Activity className="size-4 text-primary" />
                  Monitor de Latência em Tempo Real (Ping Test)
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Mede a disponibilidade e o tempo de resposta das APIs públicas em milissegundos.
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={handleRunPingTest}
                disabled={isPinging}
                className="rounded-lg font-bold text-xs h-11 min-h-11 sm:h-9 gap-2 shrink-0"
              >
                <RefreshCw className={`size-3.5 ${isPinging ? "animate-spin motion-reduce:animate-none" : ""}`} />
                <span>{isPinging ? "Testando Endpoints..." : "Testar Conectividade Agora"}</span>
              </Button>
            </div>

            {pingResults.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-border rounded-lg bg-muted/10 space-y-2">
                <Clock className="size-6 text-muted-foreground mx-auto" />
                <p className="text-xs font-semibold text-foreground">Nenhum teste executado nesta sessão</p>
                <p className="text-2xs text-muted-foreground max-w-md mx-auto">
                  Clique no botão acima para enviar requisições de teste em paralelo para a BrasilAPI, ViaCEP, Carto CDN e Nominatim.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {pingResults.map((ping: any) => (
                  <div
                    key={ping.id}
                    className="p-4 rounded-lg bg-muted/30 border border-border/70 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground truncate pr-2">
                        {ping.name}
                      </span>
                      <Badge
                        className={`text-2xs font-mono uppercase font-bold ${
                          ping.status === "online"
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                            : ping.status === "degraded"
                            ? "bg-warning/15 text-warning-strong  border-warning/30"
                            : "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30"
                        }`}
                      >
                        {ping.status}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between text-xs font-mono text-muted-foreground pt-1 border-t border-border/40">
                      <span>HTTP {ping.httpStatus}</span>
                      <span className="font-bold text-foreground">{ping.latencyMs} ms</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── SEÇÃO 4: SANDBOX & LABORATÓRIO INTERATIVO AO VIVO ── */}
          <div className="p-6 rounded-lg bg-card border border-border/70 space-y-6 shadow-2xs">
            <div>
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Cpu className="size-4 text-primary" />
                Laboratório de Teste Interativo (Live Sandbox)
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Simule consultas ao vivo de CEP, CNPJ e decomposição inteligente de endereço com retorno em tempo real.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Testador 1: CEP com visualização no mapa */}
              <div className="p-4 rounded-lg bg-muted/20 border border-border/70 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground flex items-center gap-2">
                    <MapPin className="size-3.5 text-primary" />
                    Teste de Autopreenchimento de CEP
                  </span>
                  {cepResult && (
                    <Badge variant="outline" className="text-2xs font-mono">
                      {cepResult.provider}
                    </Badge>
                  )}
                </div>

                <div className="flex gap-2">
                  <Input
                    value={sandboxCep}
                    onChange={(e) => setSandboxCep(e.target.value)}
                    placeholder="89800000"
                    maxLength={9}
                    className="h-9 text-xs font-mono bg-card rounded-lg"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleTestCepLookup}
                    disabled={isSearchingCep}
                    className="h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs shrink-0"
                  >
                    {isSearchingCep ? <RefreshCw className="size-3.5 animate-spin motion-reduce:animate-none" /> : <Search className="size-3.5" />}
                    <span>Consultar</span>
                  </Button>
                </div>

                {cepResult && (
                  <div className="space-y-3 pt-2">
                    <div className="p-3 bg-card rounded-lg border border-border/70 text-xs space-y-1 font-mono">
                      <div className="font-bold text-foreground">{cepResult.street || "(Logradouro Geral)"}</div>
                      <div className="text-muted-foreground">
                        {cepResult.neighborhood && `${cepResult.neighborhood}, `}
                        {cepResult.city} - {cepResult.state}
                      </div>
                      {cepResult.latitude && cepResult.longitude && (
                        <div className="text-primary text-2xs pt-1">
                           Coordenadas: {cepResult.latitude}, {cepResult.longitude}
                        </div>
                      )}
                    </div>

                    {cepResult.latitude && cepResult.longitude && (
                      <div className="h-44 w-full rounded-lg overflow-hidden border border-border/70">
                        <MapLibreCanvas
                          provider={govSettings.defaultMapProvider}
                          center={{ lat: cepResult.latitude, lng: cepResult.longitude }}
                          zoom={15}
                          markers={[
                            {
                              id: "cep-marker",
                              lat: cepResult.latitude,
                              lng: cepResult.longitude,
                              title: cepResult.fullAddress,
                            },
                          ]}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Testador 2: CNPJ Oficial da Receita */}
              <div className="p-4 rounded-lg bg-muted/20 border border-border/70 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground flex items-center gap-2">
                    <Building2 className="size-3.5 text-primary" />
                    Teste de Consulta Oficial de CNPJ
                  </span>
                  {cnpjResult && (
                    <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 text-2xs font-bold">
                      {cnpjResult.registrationStatus}
                    </Badge>
                  )}
                </div>

                <div className="flex gap-2">
                  <Input
                    value={sandboxCnpj}
                    onChange={(e) => setSandboxCnpj(e.target.value)}
                    placeholder="00000000000191"
                    maxLength={18}
                    className="h-9 text-xs font-mono bg-card rounded-lg"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleTestCnpjLookup}
                    disabled={isSearchingCnpj}
                    className="h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs shrink-0"
                  >
                    {isSearchingCnpj ? <RefreshCw className="size-3.5 animate-spin motion-reduce:animate-none" /> : <Search className="size-3.5" />}
                    <span>Consultar</span>
                  </Button>
                </div>

                {cnpjResult && (
                  <div className="p-3 bg-card rounded-lg border border-border/70 text-xs space-y-2 font-mono">
                    <div className="font-bold text-foreground">{cnpjResult.corporateName}</div>
                    {cnpjResult.tradeName && cnpjResult.tradeName !== cnpjResult.corporateName && (
                      <div className="text-2xs text-muted-foreground">Fantasia: {cnpjResult.tradeName}</div>
                    )}
                    <div className="text-2xs text-muted-foreground">
                      CNAE: {cnpjResult.mainCnae.code} — {cnpjResult.mainCnae.description}
                    </div>
                    <div className="text-2xs text-foreground pt-1 border-t border-border/40">
                       {cnpjResult.address.street}, {cnpjResult.address.number} - {cnpjResult.address.neighborhood}, {cnpjResult.address.city} - {cnpjResult.address.state}
                    </div>
                    {cnpjResult.phone && <div className="text-2xs text-muted-foreground"> {cnpjResult.phone}</div>}
                  </div>
                )}
              </div>
            </div>

            {/* Testador 3: Parser de Endereço Livre com IA / NLP */}
            <div className="p-4 rounded-lg bg-muted/20 border border-border/70 space-y-3">
              <span className="text-xs font-bold text-foreground flex items-center gap-2">
                <Cpu className="size-3.5 text-primary" />
                Teste de Parser de Endereço Inteligente (Colar Texto Livre)
              </span>

              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  value={sandboxNlp}
                  onChange={(e) => setSandboxNlp(e.target.value)}
                  placeholder="Cole um endereço completo..."
                  className="h-9 text-xs bg-card rounded-lg flex-1"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={handleTestNlpLookup}
                  disabled={isParsingNlp}
                  className="h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs shrink-0"
                >
                  {isParsingNlp ? <RefreshCw className="size-3.5 animate-spin motion-reduce:animate-none" /> : <Cpu className="size-3.5" />}
                  <span>Decompor com Precisão</span>
                </Button>
              </div>

              {nlpResult && (
                <div className="p-3 bg-card rounded-lg border border-border/70 text-xs grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
                  <div>
                    <span className="text-2xs text-muted-foreground block">Rua:</span>
                    <span className="font-bold text-foreground truncate block">{nlpResult.street || "-"}</span>
                  </div>
                  <div>
                    <span className="text-2xs text-muted-foreground block">Número:</span>
                    <span className="font-bold text-foreground truncate block">{nlpResult.number || "S/N"}</span>
                  </div>
                  <div>
                    <span className="text-2xs text-muted-foreground block">Cidade / UF:</span>
                    <span className="font-bold text-foreground truncate block">{nlpResult.city} - {nlpResult.state}</span>
                  </div>
                  <div>
                    <span className="text-2xs text-muted-foreground block">CEP:</span>
                    <span className="font-bold text-foreground truncate block">{nlpResult.cep ? formatCep(nlpResult.cep) : "-"}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── ABA 4: PAGAMENTOS (ASAAS, STRIPE, ABACATEPAY, MERCADO PAGO) ── */}
 {activeTab === "payments" && (
 <form onSubmit={handleSave} className="space-y-6">
 <div className="p-6 rounded-lg bg-card border border-border/70 space-y-6">
 <div>
 <h3 className="text-sm font-bold text-foreground">Gateways de Pagamento</h3>
 <p className="text-xs text-muted-foreground mt-1">
   Configure as credenciais de liquidação central dos gateways de pagamento. Taxas da plataforma sempre usam as chaves Master.
 </p>
 </div>

 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <div className="space-y-2">
 <Label htmlFor="asaas_api_key" className="text-xs font-bold">Asaas API Key (PIX Nacional)</Label>
 <Input
 id="asaas_api_key"
 type={visibleKeys["asaas"] ? "text" : "password"}
 value={formData.asaas_api_key || ""}
 onChange={(e) => handleInputChange("asaas_api_key", e.target.value)}
 placeholder="$aact_..."
 className="h-10 text-xs font-mono rounded-lg"
 />
 </div>

 <div className="space-y-2">
 <Label htmlFor="stripe_secret_key" className="text-xs font-bold">Stripe Secret Key</Label>
 <Input
 id="stripe_secret_key"
 type={visibleKeys["stripe"] ? "text" : "password"}
 value={formData.stripe_secret_key || ""}
 onChange={(e) => handleInputChange("stripe_secret_key", e.target.value)}
 placeholder="sk_live_..."
 className="h-10 text-xs font-mono rounded-lg"
 />
 </div>

 {/* AbacatePay */}
 <div className="space-y-2">
   <div className="flex items-center justify-between">
     <Label htmlFor="abacatepay_api_key" className="text-xs font-bold flex items-center gap-2">
       <span>AbacatePay API Key</span>
       <Badge variant="outline" className="text-3xs font-bold uppercase tracking-wider border-green-500/40 text-green-700 dark:text-green-400 bg-green-500/10 px-2">PIX</Badge>
     </Label>
     {formData.abacatepay_api_key ? (
       <Badge variant="outline" className="text-3xs font-bold border-green-500/40 text-green-600 bg-green-500/10"> Ativo</Badge>
     ) : (
       <Badge variant="outline" className="text-3xs font-bold border-muted-foreground/30 text-muted-foreground">Não Configurado</Badge>
     )}
   </div>
   <div className="relative">
     <Input
       id="abacatepay_api_key"
       type={visibleKeys["abacatepay"] ? "text" : "password"}
       value={formData.abacatepay_api_key || ""}
       onChange={(e) => handleInputChange("abacatepay_api_key", e.target.value)}
       placeholder="sk_live_abct_..."
       className="h-10 text-xs font-mono rounded-lg pr-10"
     />
     <button
       type="button"
       onClick={() => setVisibleKeys(v => ({ ...v, abacatepay: !v.abacatepay }))}
       className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
     >
       {visibleKeys["abacatepay"] ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
     </button>
   </div>
   <p className="text-2xs text-muted-foreground">Gere sua chave em <span className="font-mono">app.abacatepay.com</span> → Integrações → API Keys.</p>
 </div>

 {/* Mercado Pago */}
 <div className="space-y-2">
   <div className="flex items-center justify-between">
     <Label htmlFor="mercadopago_access_token" className="text-xs font-bold flex items-center gap-2">
       <span>Mercado Pago Access Token</span>
       <Badge variant="outline" className="text-3xs font-bold uppercase tracking-wider border-blue-500/40 text-blue-700 dark:text-blue-400 bg-blue-500/10 px-2">PIX+Cartão</Badge>
     </Label>
     {formData.mercadopago_access_token ? (
       <Badge variant="outline" className="text-3xs font-bold border-green-500/40 text-green-600 bg-green-500/10"> Ativo</Badge>
     ) : (
       <Badge variant="outline" className="text-3xs font-bold border-muted-foreground/30 text-muted-foreground">Não Configurado</Badge>
     )}
   </div>
   <div className="relative">
     <Input
       id="mercadopago_access_token"
       type={visibleKeys["mercadopago"] ? "text" : "password"}
       value={formData.mercadopago_access_token || ""}
       onChange={(e) => handleInputChange("mercadopago_access_token", e.target.value)}
       placeholder="APP_USR-..."
       className="h-10 text-xs font-mono rounded-lg pr-10"
     />
     <button
       type="button"
       onClick={() => setVisibleKeys(v => ({ ...v, mercadopago: !v.mercadopago }))}
       className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
     >
       {visibleKeys["mercadopago"] ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
     </button>
   </div>
   <p className="text-2xs text-muted-foreground">Access token de produção em <span className="font-mono">mercadopago.com.br</span> → Suas integrações → Credenciais.</p>
 </div>

 {/* PayPal */}
 <div className="space-y-2">
   <div className="flex items-center justify-between">
     <Label htmlFor="paypal_client_id" className="text-xs font-bold flex items-center gap-2">
       <span>PayPal Client ID</span>
       <Badge variant="outline" className="text-3xs font-bold uppercase tracking-wider border-sky-500/40 text-sky-700 dark:text-sky-400 bg-sky-500/10 px-2">Global</Badge>
     </Label>
     {formData.paypal_client_id ? (
       <Badge variant="outline" className="text-3xs font-bold border-green-500/40 text-green-600 bg-green-500/10"> Ativo</Badge>
     ) : (
       <Badge variant="outline" className="text-3xs font-bold border-muted-foreground/30 text-muted-foreground">Não Configurado</Badge>
     )}
   </div>
   <Input
     id="paypal_client_id"
     value={formData.paypal_client_id || ""}
     onChange={(e) => handleInputChange("paypal_client_id", e.target.value)}
     placeholder="Client ID do PayPal Developer"
     className="h-10 text-xs font-mono rounded-lg"
   />
   <p className="text-2xs text-muted-foreground">Obtenha em <span className="font-mono">developer.paypal.com</span> → Apps & Credentials.</p>
 </div>

 <div className="space-y-2">
   <Label htmlFor="paypal_client_secret" className="text-xs font-bold">PayPal Client Secret</Label>
   <div className="relative">
     <Input
       id="paypal_client_secret"
       type={visibleKeys["paypal"] ? "text" : "password"}
       value={formData.paypal_client_secret || ""}
       onChange={(e) => handleInputChange("paypal_client_secret", e.target.value)}
       placeholder="Secret Key do PayPal"
       className="h-10 text-xs font-mono rounded-lg pr-10"
     />
     <button
       type="button"
       onClick={() => setVisibleKeys(v => ({ ...v, paypal: !v.paypal }))}
       className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
     >
       {visibleKeys["paypal"] ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
     </button>
   </div>
 </div>
 </div>

 <div className="flex justify-end pt-4">
 <Button type="submit" disabled={isSubmitting} className="rounded-lg font-bold text-xs h-11 min-h-11 sm:h-9 gap-2">
 <Save className="size-3.5" />
 <span>Salvar Gateways de Pagamento</span>
 </Button>
 </div>
 </div>
 </form>
 )}


 {/* ── ABA 5: E-MAIL & WHATSAPP ── */}
 {activeTab === "comms" && (
 <div className="space-y-6">
 <MasterWhatsAppInstancesPanel instances={whatsappInstances} onChanged={() => router.invalidate()} />
 <form onSubmit={handleSave} className="space-y-6">
 <div className="p-6 rounded-lg bg-card border border-border/70 space-y-6">
 <div>
 <h3 className="text-sm font-bold text-foreground">Mensageria</h3>
 <p className="text-xs text-muted-foreground mt-1">
 Envio transacional de comprovantes e alertas por E-mail (Resend) e WhatsApp.
 </p>
 </div>

 <div className="space-y-2">
 <Label htmlFor="resend_api_key" className="text-xs font-bold">Resend API Key (E-mail Transacional)</Label>
 <Input
 id="resend_api_key"
 type={visibleKeys["resend"] ? "text" : "password"}
 value={formData.resend_api_key || ""}
 onChange={(e) => handleInputChange("resend_api_key", e.target.value)}
 placeholder="re_..."
 className="h-10 text-xs font-mono rounded-lg"
 />
 </div>

 <div className="flex justify-end pt-4">
 <Button type="submit" disabled={isSubmitting} className="rounded-lg font-bold text-xs h-11 min-h-11 sm:h-9 gap-2">
 <Save className="size-3.5" />
 <span>Salvar Mensageria</span>
 </Button>
 </div>
 </div>
 </form>
 </div>
 )}

 {/* ── ABA 6: WEBHOOKS & CREDENCIAIS DE PLATAFORMA (META / GOOGLE) ── */}
 {activeTab === "webhooks" && (
 <form onSubmit={handleSave} className="space-y-6">
 {/* Bloco 1: Meta Developers & Lead Ads Webhook */}
 <div className="p-6 rounded-lg bg-card border border-border space-y-6">
 <div className="flex items-start justify-between gap-4">
 <div>
 <div className="flex items-center gap-2">
 <ShieldCheck className="size-4 text-primary" />
 <h3 className="text-sm font-bold text-foreground">Meta Webhooks</h3>
 </div>
 <p className="text-xs text-muted-foreground mt-1 max-w-2xl">
 Credenciais globais do aplicativo Meta da Waesy. Utilizadas para validar a assinatura criptográfica HMAC-SHA256 (<code>x-hub-signature-256</code>) dos webhooks de Lead Ads em <code>/api/webhooks/meta-ads</code> e autenticar chamadas a nível de app na Graph API v22.0+. Armazenadas com criptografia AES-256-GCM e sincronizadas automaticamente com a Rede de Anúncios Global.
 </p>
 </div>
 <Badge variant="outline" className="font-mono text-2xs uppercase tracking-wider shrink-0 border-border text-foreground bg-muted">
 Cofre Seguro AES-256
 </Badge>
 </div>

 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <div className="space-y-2">
 <Label htmlFor="meta_app_id" className="text-xs font-bold">Meta App ID (Global)</Label>
 <Input
 id="meta_app_id"
 type="text"
 value={formData.meta_app_id || ""}
 onChange={(e) => handleInputChange("meta_app_id", e.target.value)}
 placeholder="Ex: 1049284729104829"
 className="h-10 text-xs font-mono rounded-lg"
 />
 <p className="text-3xs text-muted-foreground">
 Identificador numérico do aplicativo cadastrado no painel Meta for Developers.
 </p>
 </div>

 <div className="space-y-2">
 <Label htmlFor="meta_app_secret" className="text-xs font-bold">Meta App Secret (Chave Secreta Global)</Label>
 <div className="relative">
 <Input
 id="meta_app_secret"
 type={visibleKeys["meta_secret"] ? "text" : "password"}
 value={formData.meta_app_secret || ""}
 onChange={(e) => handleInputChange("meta_app_secret", e.target.value)}
 placeholder="Ex: 8f9a2b7c6d1e4..."
 className="h-10 text-xs font-mono rounded-lg pr-10"
 />
 <button
 type="button"
 onClick={() => toggleVisibility("meta_secret")}
 className="absolute right-2 top-1/2 -translate-y-1/2 size-11 sm:size-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 {visibleKeys["meta_secret"] ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
 </button>
 </div>
 <p className="text-3xs text-muted-foreground">
 Chave privada do app Meta para cálculo de HMAC e autenticação segura server-side.
 </p>
 </div>
 </div>

 <div className="space-y-2 pt-2 border-t border-border/40">
 <Label htmlFor="webhook_secret" className="text-xs font-bold">Webhook Verify Token (hub.verify_token)</Label>
 <div className="relative">
 <Input
 id="webhook_secret"
 type={visibleKeys["webhook"] ? "text" : "password"}
 value={formData.webhook_secret || ""}
 onChange={(e) => handleInputChange("webhook_secret", e.target.value)}
 placeholder="Ex: waesy_live_verify_secret_..."
 className="h-10 text-xs font-mono rounded-lg pr-10"
 />
 <button
 type="button"
 onClick={() => toggleVisibility("webhook")}
 className="absolute right-2 top-1/2 -translate-y-1/2 size-11 sm:size-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 {visibleKeys["webhook"] ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
 </button>
 </div>
 <p className="text-3xs text-muted-foreground">
 Token de verificação exigido pela Meta no handshake inicial (GET <code>/api/webhooks/meta-ads?hub.verify_token=...</code>) e por gateways parceiros.
 </p>
 </div>
 </div>

 {/* Bloco 2: Google Cloud Platform & OAuth Global */}
 <div className="p-6 rounded-lg bg-card border border-border space-y-6">
 <div>
 <div className="flex items-center gap-2">
 <Globe2 className="size-4 text-foreground" />
 <h3 className="text-sm font-bold text-foreground">Google Cloud e OAuth Global</h3>
 </div>
 <p className="text-xs text-muted-foreground mt-1 max-w-2xl">
 Credenciais do projeto Google Cloud para login unificado, Google Ads e serviços da plataforma.
 </p>
 </div>

 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <div className="space-y-2">
 <Label htmlFor="google_client_id" className="text-xs font-bold">Google Client ID</Label>
 <Input
 id="google_client_id"
 type="text"
 value={formData.google_client_id || ""}
 onChange={(e) => handleInputChange("google_client_id", e.target.value)}
 placeholder="Ex: 123456789-abc.apps.googleusercontent.com"
 className="h-10 text-xs font-mono rounded-lg"
 />
 </div>

 <div className="space-y-2">
 <Label htmlFor="google_client_secret" className="text-xs font-bold">Google Client Secret</Label>
 <div className="relative">
 <Input
 id="google_client_secret"
 type={visibleKeys["google_secret"] ? "text" : "password"}
 value={formData.google_client_secret || ""}
 onChange={(e) => handleInputChange("google_client_secret", e.target.value)}
 placeholder="GOCSPX-..."
 className="h-10 text-xs font-mono rounded-lg pr-10"
 />
 <button
 type="button"
 onClick={() => toggleVisibility("google_secret")}
 className="absolute right-2 top-1/2 -translate-y-1/2 size-11 sm:size-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 {visibleKeys["google_secret"] ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
 </button>
 </div>
 </div>
 </div>
 </div>

 {/* Bloco 3: Apps OAuth Master de Marketplaces (Mercado Livre, iFood & Shopee) */}
 <div className="p-6 rounded-lg bg-card border border-border/70 space-y-6">
 <div>
 <div className="flex items-center gap-2">
 <Plug className="size-4 text-primary" />
 <h3 className="text-sm font-bold text-foreground">Apps OAuth Master de Marketplaces</h3>
 </div>
 <p className="text-xs text-muted-foreground mt-1 max-w-2xl">
 Credenciais centralizadas da Waesy utilizadas como fallback automático quando lojistas clicam em Login Rápido OAuth 2.0 (Mercado Livre, iFood e Shopee v2) e para validação de assinaturas HMAC em webhooks globais.
 </p>
 </div>

 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <div className="space-y-2">
 <Label htmlFor="mercadolivre_app_id" className="text-xs font-bold">Mercado Livre App ID (Master)</Label>
 <Input
 id="mercadolivre_app_id"
 type="text"
 value={formData.mercadolivre_app_id || ""}
 onChange={(e) => handleInputChange("mercadolivre_app_id", e.target.value)}
 placeholder="Ex: 68192049182041"
 className="h-11 min-h-11 text-xs font-mono rounded-lg"
 />
 </div>

 <div className="space-y-2">
 <Label htmlFor="mercadolivre_client_secret" className="text-xs font-bold">Mercado Livre Client Secret (Master)</Label>
 <div className="relative">
 <Input
 id="mercadolivre_client_secret"
 type={visibleKeys["ml_master_secret"] ? "text" : "password"}
 value={formData.mercadolivre_client_secret || ""}
 onChange={(e) => handleInputChange("mercadolivre_client_secret", e.target.value)}
 placeholder="Secret Key do App Mercado Livre"
 className="h-11 min-h-11 text-xs font-mono rounded-lg pr-10"
 />
 <button
 type="button"
 onClick={() => toggleVisibility("ml_master_secret")}
 className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 {visibleKeys["ml_master_secret"] ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
 </button>
 </div>
 </div>

 <div className="space-y-2">
 <Label htmlFor="ifood_client_id" className="text-xs font-bold">iFood Partner Client ID (Master)</Label>
 <Input
 id="ifood_client_id"
 type="text"
 value={formData.ifood_client_id || ""}
 onChange={(e) => handleInputChange("ifood_client_id", e.target.value)}
 placeholder="Client ID Portal do Parceiro iFood"
 className="h-11 min-h-11 text-xs font-mono rounded-lg"
 />
 </div>

 <div className="space-y-2">
 <Label htmlFor="ifood_client_secret" className="text-xs font-bold">iFood Partner Client Secret (Master)</Label>
 <div className="relative">
 <Input
 id="ifood_client_secret"
 type={visibleKeys["ifood_master_secret"] ? "text" : "password"}
 value={formData.ifood_client_secret || ""}
 onChange={(e) => handleInputChange("ifood_client_secret", e.target.value)}
 placeholder="Client Secret Portal do Parceiro iFood"
 className="h-11 min-h-11 text-xs font-mono rounded-lg pr-10"
 />
 <button
 type="button"
 onClick={() => toggleVisibility("ifood_master_secret")}
 className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 {visibleKeys["ifood_master_secret"] ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
 </button>
 </div>
 </div>

 <div className="space-y-2">
 <Label htmlFor="shopee_partner_id" className="text-xs font-bold">Shopee v2 Partner ID (Master)</Label>
 <Input
 id="shopee_partner_id"
 type="text"
 value={formData.shopee_partner_id || ""}
 onChange={(e) => handleInputChange("shopee_partner_id", e.target.value)}
 placeholder="Ex: 2004918"
 className="h-11 min-h-11 text-xs font-mono rounded-lg"
 />
 </div>

 <div className="space-y-2">
 <Label htmlFor="shopee_partner_key" className="text-xs font-bold">Shopee v2 Partner Key (Master)</Label>
 <div className="relative">
 <Input
 id="shopee_partner_key"
 type={visibleKeys["shopee_master_key"] ? "text" : "password"}
 value={formData.shopee_partner_key || ""}
 onChange={(e) => handleInputChange("shopee_partner_key", e.target.value)}
 placeholder="shpk..."
 className="h-11 min-h-11 text-xs font-mono rounded-lg pr-10"
 />
 <button
 type="button"
 onClick={() => toggleVisibility("shopee_master_key")}
 className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 {visibleKeys["shopee_master_key"] ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
 </button>
 </div>
 </div>
 </div>
 </div>

 <div className="flex justify-end pt-2">
 <Button
 type="submit"
 disabled={isSubmitting}
 className="rounded-lg font-bold text-xs h-11 min-h-11 px-6 gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
 >
 <Save className="size-4" />
 <span>Salvar Credenciais Globais de Plataforma</span>
 </Button>
 </div>
 </form>
  )}

  {/* ── ABA 7: LINKEDIN OMNI-BRIDGE (ROOT CREDENTIALS) ── */}

  {activeTab === "linkedin" && (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="p-6 rounded-lg bg-card border border-border space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="size-11 rounded-lg bg-muted text-primary flex items-center justify-center border border-border">
              <Linkedin className="size-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-foreground">LinkedIn Omni-Bridge</h3>
                <Badge variant="outline" className="text-2xs font-bold border-border text-foreground bg-muted">
                  OAuth 2.0 Master
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Chaves mestres do App LinkedIn Developer. Habilita importação de currículos para candidatos e sindicação B2B de vagas para empresas.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 text-emerald-600 text-xs font-semibold">
              <ShieldCheck className="size-4" />
              <span>AES-256-GCM Server Vault</span>
            </div>
          </div>
        </div>

        {/* Informações de Arquitetura & Diretrizes */}
        <div className="p-4 rounded-lg bg-muted/30 border border-border/40 text-xs text-muted-foreground flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="size-4 text-primary shrink-0" />
            <span>O Client Secret é armazenado com criptografia simétrica de 256 bits (NIST SP 800-38D). Nunca exposto no front-end.</span>
          </div>
          <a
            href="https://www.linkedin.com/developers/apps"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-xs font-semibold text-primary hover:underline shrink-0"
          >
            <span>LinkedIn Developer Portal</span>
            <ExternalLink className="size-3" />
          </a>
        </div>
      </div>

      {/* Formulário Frosted de Credenciais */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!liClientId.trim()) {
            toast.error("Preencha o Client ID do LinkedIn.");
            return;
          }
          setIsSavingLinkedIn(true);
          try {
            const res = await saveLinkedInMasterCredentials({
              data: {
                clientId: liClientId.trim(),
                clientSecret: liClientSecret,
                redirectUri: liRedirectUri.trim(),
                defaultCompanyId: liCompanyId.trim() || undefined,
                isActive: liIsActive,
              },
            });
            toast.success(res.message || "Credenciais salvas com sucesso no cofre!");
            if (res.maskedSecret) setLiClientSecret(res.maskedSecret);
            router.invalidate();
          } catch (err: any) {
            toast.error(err.message || "Erro ao salvar credenciais do LinkedIn.");
          } finally {
            setIsSavingLinkedIn(false);
          }
        }}
        className="space-y-6"
      >
        <div className="p-6 rounded-lg bg-card border border-border/70 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Client ID */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="li_client_id" className="text-xs font-bold text-foreground">
                  LinkedIn Client ID
                </Label>
                <Badge variant="outline" className="text-2xs font-mono">App Client ID</Badge>
              </div>
              <Input
                id="li_client_id"
                value={liClientId}
                onChange={(e) => setLiClientId(e.target.value)}
                placeholder="Ex: 77a0bcde123456"
                className="h-10 text-xs font-mono rounded-lg bg-background"
                required
              />
              <p className="text-2xs text-muted-foreground">
                Encontrado em LinkedIn Developers → Auth → Application credentials.
              </p>
            </div>

            {/* Client Secret */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="li_client_secret" className="text-xs font-bold text-foreground">
                  LinkedIn Client Secret (AES-256-GCM)
                </Label>
                <Badge variant="outline" className="text-2xs font-mono text-emerald-600 border-emerald-500/30">
                  Criptografado
                </Badge>
              </div>
              <div className="relative">
                <Input
                  id="li_client_secret"
                  type={visibleKeys["linkedin_secret"] ? "text" : "password"}
                  value={liClientSecret}
                  onChange={(e) => setLiClientSecret(e.target.value)}
                  placeholder="••••••••••••••••"
                  className="h-10 text-xs font-mono rounded-lg pr-10 bg-background"
                />
                <button
                  type="button"
                  onClick={() => setVisibleKeys((v) => ({ ...v, linkedin_secret: !v.linkedin_secret }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {visibleKeys["linkedin_secret"] ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </button>
              </div>
              <p className="text-2xs text-muted-foreground">
                Deixe com as bolinhas para manter o segredo atual ou insira a nova chave para atualizar.
              </p>
            </div>

            {/* Redirect URI */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="li_redirect_uri" className="text-xs font-bold text-foreground">
                  Authorized Redirect URL
                </Label>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(liRedirectUri);
                    toast.success("Redirect URI copiada para a área de transferência!");
                  }}
                  className="text-2xs font-semibold text-primary flex items-center gap-1 hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Copy className="size-3" />
                  <span>Copiar</span>
                </button>
              </div>
              <Input
                id="li_redirect_uri"
                value={liRedirectUri}
                onChange={(e) => setLiRedirectUri(e.target.value)}
                placeholder="https://waesy.com.br/api/auth/linkedin/callback"
                className="h-10 text-xs font-mono rounded-lg bg-background"
                required
              />
              <p className="text-2xs text-muted-foreground">
                Cadastre exatamente este endereço no campo <span className="font-semibold">Authorized redirect URLs</span> no portal de desenvolvedores.
              </p>
            </div>

            {/* Default Company URN / ID */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="li_company_id" className="text-xs font-bold text-foreground">
                  Default Organization URN / ID (Opcional)
                </Label>
                <Badge variant="outline" className="text-2xs">Página Padrão</Badge>
              </div>
              <Input
                id="li_company_id"
                value={liCompanyId}
                onChange={(e) => setLiCompanyId(e.target.value)}
                placeholder="Ex: 104523912 ou waesy-brasil"
                className="h-10 text-xs font-mono rounded-lg bg-background"
              />
              <p className="text-2xs text-muted-foreground">
                ID da Company Page do Waesy para postagens institucionais de vagas sindicadas.
              </p>
            </div>
          </div>

          {/* Escopos Configurados */}
          <div className="space-y-3 pt-4 border-t border-border/50">
            <Label className="text-xs font-bold text-foreground">Escopos de Permissão OAuth 2.0 Ativos</Label>
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline" className="px-3 py-1 text-xs font-mono bg-muted/40 border-border/60">
                openid (Autenticação OIDC)
              </Badge>
              <Badge variant="outline" className="px-3 py-1 text-xs font-mono bg-muted/40 border-border/60">
                profile (Nome, foto, headline do candidato)
              </Badge>
              <Badge variant="outline" className="px-3 py-1 text-xs font-mono bg-muted/40 border-border/60">
                email (Validação cadastral segura)
              </Badge>
              <Badge variant="outline" className="px-3 py-1 text-xs font-mono bg-muted/40 border-border/60">
                w_member_social (Publicação de vagas pelo membro)
              </Badge>
              <Badge variant="outline" className="px-3 py-1 text-xs font-mono bg-muted/40 border-border/60">
                w_organization_social (Sindicação de vagas na Company Page)
              </Badge>
            </div>
          </div>

          {/* Toggle de Ativação Geral */}
          <div className="flex items-center justify-between pt-4 border-t border-border/50">
            <div>
              <p className="text-xs font-bold text-foreground">Status do LinkedIn Omni-Bridge</p>
              <p className="text-2xs text-muted-foreground">
                Quando ativado, os botões de importação e publicação no LinkedIn ficam disponíveis na plataforma.
              </p>
            </div>
            <Switch
              checked={liIsActive}
              onCheckedChange={setLiIsActive}
            />
          </div>

          {/* Ações */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border/50">
            <Button
              type="submit"
              disabled={isSavingLinkedIn}
              className="rounded-lg font-bold text-xs h-11 min-h-11 gap-2 bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              <Save className="size-3.5" />
              <span>{isSavingLinkedIn ? "Criptografando..." : "Salvar Credenciais no Cofre"}</span>
            </Button>
          </div>
        </div>
      </form>
    </div>
  )}

  {/* ── ABA: GOOGLE MAPS SCRAPER ── */}
  {activeTab === "gmaps" && <GmapsScraperPanel />}

  {/* ── ABA: INFOTRAVEL & OPERADORAS ── */}
  {/* ── ABA: AGENTE WEB & NAVEGAÇÃO ── */}
  {activeTab === "webagent" && <WebAgentPanel />}

  {activeTab === "infotravel" && <InfotravelIntegrationPanel />}

   {/* Modal: Adicionar Chave(s) à Pool */}
 <Dialog open={isNewKeyModalOpen} onOpenChange={setIsNewKeyModalOpen}>
 <DialogContent className="sm:max-w-md sm:rounded-lg">
 <DialogHeader>
 <DialogTitle className="text-lg font-bold">Adicionar Chave(s) à Pool</DialogTitle>
 <DialogDescription className="text-xs">
 Cole uma ou várias chaves (uma por linha) para Groq, OpenRouter ou Gemini. Todas serão criptografadas e balanceadas em Round-Robin.
 </DialogDescription>
 </DialogHeader>

 <div className="space-y-4 py-2">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Provedor do Serviço</Label>
 <Select value={newKeyProvider} onValueChange={(v: any) => setNewKeyProvider(v)}>
 <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
 <SelectValue placeholder="Selecione o provedor" />
 </SelectTrigger>
 <SelectContent className="rounded-lg">
 <SelectItem value="openrouter">OpenRouter (Multi-Modelo: Llama 3.3, Qwen3, DeepSeek)</SelectItem>
 <SelectItem value="groq">Groq LPU (Inferência Ultra-rápida Qwen3 / Llama 3.3)</SelectItem>
 <SelectItem value="gemini">Google Gemini (Flash e Pro)</SelectItem>
 <SelectItem value="openai">OpenAI (GPT-4o e Embeddings)</SelectItem>
 <SelectItem value="anthropic">Anthropic Claude (Sonnet e Opus)</SelectItem>
 <SelectItem value="firecrawl">Firecrawl (Web Scraping e Markdown)</SelectItem>
 <SelectItem value="steel">Steel.dev (Browser Automation Headless)</SelectItem>
 <SelectItem value="google_maps">Google Maps API</SelectItem>
 <SelectItem value="resend">Resend (E-mail Transacional)</SelectItem>
 <SelectItem value="asaas">Asaas Pagamentos (PIX e Boletos)</SelectItem>
 </SelectContent>
 </Select>
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold">Rótulo Base / Identificação</Label>
 <Input
 value={newKeyLabel}
 onChange={(e) => setNewKeyLabel(e.target.value)}
 placeholder="Ex: Groq LPU Cluster ou OpenRouter Pool"
 className="h-11 min-h-11 text-xs rounded-lg"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold">Chave(s) Secreta(s) de API (1 por linha para lote)</Label>
 <Textarea
 rows={4}
 value={newKeySecret}
 onChange={(e) => setNewKeySecret(e.target.value)}
 placeholder={"gsk_chave1...\ngsk_chave2...\nou sk-or-v1-..."}
 className="text-xs font-mono rounded-lg"
 />
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Prioridade (1 = Alta)</Label>
 <Input
 type="number"
 min={1}
 max={10}
 value={newKeyPriority}
 onChange={(e) => setNewKeyPriority(Number(e.target.value))}
 className="h-11 min-h-11 text-xs rounded-lg"
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Limite / Minuto (por chave)</Label>
 <Input
 type="number"
 min={1}
 value={newKeyRateLimit}
 onChange={(e) => setNewKeyRateLimit(Number(e.target.value))}
 className="h-11 min-h-11 text-xs rounded-lg"
 />
 </div>
 </div>
 </div>

 <DialogFooter className="gap-2">
 <Button variant="outline" onClick={() => setIsNewKeyModalOpen(false)} className="rounded-lg text-xs h-11 min-h-11">
 Cancelar
 </Button>
 <Button onClick={handleSaveKeyToPool} className="rounded-lg font-bold text-xs h-11 min-h-11">
 Salvar Chave(s) no Pool
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>

 {/* Modal: Editar Prompt Master */}
 <Dialog open={isPromptModalOpen} onOpenChange={setIsPromptModalOpen}>
 <DialogContent className="sm:max-w-2xl sm:rounded-lg max-h-screen overflow-y-auto no-scrollbar">
 <DialogHeader>
 <DialogTitle className="text-lg font-bold">
 {editingPrompt ? "Editar Prompt" : "Novo Prompt"}
 </DialogTitle>
 <DialogDescription className="text-xs">
 Defina as instruções de sistema e o template de extração de dados.
 </DialogDescription>
 </DialogHeader>

 <div className="space-y-4 py-2">
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Slug Identificador</Label>
 <Input
 value={promptSlug}
 onChange={(e) => setPromptSlug(e.target.value)}
 placeholder="product_importer_custom"
 className="h-9 text-xs font-mono rounded-lg"
 disabled={editingPrompt?.is_default}
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Título do Prompt</Label>
 <Input
 value={promptTitle}
 onChange={(e) => setPromptTitle(e.target.value)}
 placeholder="Importador Gastronômico"
 className="h-9 text-xs rounded-lg font-bold"
 />
 </div>
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold">Descrição</Label>
 <Input
 value={promptDescription}
 onChange={(e) => setPromptDescription(e.target.value)}
 placeholder="Explique o propósito deste prompt..."
 className="h-9 text-xs rounded-lg"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold">Instruções de Sistema (System Prompt)</Label>
 <Textarea
 value={promptSystemInstruction}
 onChange={(e) => setPromptSystemInstruction(e.target.value)}
 placeholder="Você é um assistente sênior..."
 className="text-xs h-24 rounded-lg leading-relaxed"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold">Template com Variáveis ({`{{raw_content}}`})</Label>
 <Textarea
 value={promptTemplate}
 onChange={(e) => setPromptTemplate(e.target.value)}
 placeholder="Analise o conteúdo abaixo: {{raw_content}}..."
 className="text-xs font-mono h-32 rounded-lg leading-relaxed"
 />
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Modelo de IA</Label>
 <Input
 value={promptModel}
 onChange={(e) => setPromptModel(e.target.value)}
 placeholder="gemini-2.5-flash ou llama-3.1-70b"
 className="h-9 text-xs font-mono rounded-lg"
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Temperatura (Criatividade: 0.0 - 1.0)</Label>
 <Input
 type="number"
 step="0.1"
 min={0}
 max={1}
 value={promptTemperature}
 onChange={(e) => setPromptTemperature(Number(e.target.value))}
 className="h-9 text-xs rounded-lg font-mono"
 />
 </div>
 </div>
 </div>

 <DialogFooter>
 <Button variant="outline" onClick={() => setIsPromptModalOpen(false)} className="rounded-lg text-xs">
 Cancelar
 </Button>
 <Button onClick={handleSavePrompt} className="rounded-lg font-bold text-xs">
 Salvar Prompt Master
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 </div>
 );
}
