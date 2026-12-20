import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { getStoreSettings } from "@/services/store.functions";
import { getRealtimeChannel } from "@/services/realtime-channel";
import {
  Bot,
  Megaphone,
  Plus,
  Save,
  Send,
  Pause,
  Play,
  Workflow,
  ShieldCheck,
  ChevronRight,
  FileText,
  Car,
  Plane,
  ShoppingBag,
  Smartphone,
  GitBranch,
  MessageSquare,
  CheckCheck,
  Pencil,
  Trash2,
  Upload,
  Loader2,
  ExternalLink,
  Phone,
  Copy,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { AtendimentoSubmoduleHeader } from "@/components/atendimento/AtendimentoSubmoduleHeader";
import { RouteErrorFallback } from "@/components/state/route-error-fallback";
import { ProspectingCsvCampaignPanel } from "@/components/atendimento/ProspectingCsvCampaignPanel";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { listWorkspaceWhatsAppInstances, type WhatsAppChannelInstanceDTO } from "@/services/whatsapp-channel-instances.functions";
import { createWhatsAppCampaign, launchWhatsAppCampaign, listWhatsAppCampaigns, listWhatsAppFlows, createWhatsAppFlow, publishWhatsAppFlow, updateWhatsAppFlow, pauseWhatsAppCampaign, getAgencyWhatsAppAutoQuoteSettings, updateAgencyWhatsAppAutoQuoteSettings } from "@/services/whatsapp-automation.functions";
import { listStoreQuickAnswers, createStoreQuickAnswer, deleteStoreQuickAnswer, syncStoreMetaTemplates } from "@/services/chat-operations.functions";
import { getSignedUploadUrl } from "@/services/storage.functions";
import {
  extractTemplateVariables,
  formatMetaSyncStatusLabel,
  interpolateDynamicTemplateText,
} from "@/lib/whatsapp-hybrid-templates";
import {
  getUnifiedNicheSpec,
  getWhatsAppNicheCatalog,
  isStoreMobilityContext,
  type UnifiedNicheId,
  type WhatsAppNicheBlock,
  type WhatsAppTypedButton,
  type WhatsAppTypedButtonKind,
} from "@/lib/niches/niche-ssot";

interface NicheWhatsAppAutomationPreset {
  tabLabel: string;
  defaultTemplate: {
    shortcut: string;
    header: string;
    category: string;
    body: string;
    footer: string;
    buttons: string[];
  };
  variables: string[];
  flowVariablesHint: string;
  conciergeCards: WhatsAppNicheBlock[];
}

export function getWhatsAppAutomationPresetForNiche(
  nicheId: UnifiedNicheId,
  storeName?: string | null,
  options?: { isMobilityContext?: boolean },
): NicheWhatsAppAutomationPreset {
  const catalog = getWhatsAppNicheCatalog(nicheId, storeName, options);
  const first = catalog.templates[0] || {
    shortcut: "boas_vindas",
    header: "Atendimento",
    category: "geral",
    body: "Oi {{nome_cliente}}! Me conta o que você procura para eu já agilizar seu atendimento.",
    buttons: [{ type: "quick_reply" as const, label: "Falar com Consultor" }],
  };
  return {
    tabLabel: catalog.tabLabel,
    defaultTemplate: {
      shortcut: first.shortcut,
      header: first.header,
      category: first.category,
      body: first.body,
      footer: catalog.defaultFooter,
      buttons: first.buttons.map((b) => b.label),
    },
    variables: catalog.variables,
    flowVariablesHint: catalog.flowVariablesHint,
    conciergeCards: catalog.blocks,
  };
}

function getFlowTriggerOptionsForNiche(nicheId: UnifiedNicheId) {
  const isTourism = nicheId === "tourism";
  const isAppointment = [
    "beauty_salon",
    "barbershop",
    "aesthetics_clinic",
    "healthcare",
    "dental",
    "psychology",
    "vet_petshop",
  ].includes(nicheId);
  return [
    { value: "whatsapp_inbound", label: "Mensagem / Palavra-chave" },
    { value: "lead_created", label: "Novo Lead (Meta Lead Ads / Form / WhatsApp)" },
    { value: "funnel_stage_changed", label: "Mudança de Etapa no Kanban CRM" },
    { value: "quote_followup_24h", label: "Orçamento / Proposta Enviada (Retorno em 24h)" },
    { value: "cart_abandoned", label: "Carrinho Abandonado (30+ min)" },
    { value: "lead_won", label: "Lead Convertido / Negócio Ganho" },
    { value: "lead_lost", label: "Lead Perdido / Reativação" },
    { value: "post_purchase", label: isTourism ? "Pós-Viagem (D+2)" : isAppointment ? "Pós-Atendimento" : "Pós-Compra" },
    {
      value: "pre_boarding_d2",
      label: isTourism ? "Lembrete D-2 (Pré-Embarque)" : isAppointment ? "Lembrete D-1 (Agendamento)" : "Lembrete Programado",
    },
    { value: "ticket_event", label: "Ticket Criado ou Resolvido" },
    { value: "rfv_inactive", label: "Inatividade RFV (Ex-Cliente)" },
  ];
}

function getFlowActionOptionsForNiche(nicheId: UnifiedNicheId) {
  const base = [
    { value: "send_text", label: "Enviar Template / Texto" },
    { value: "send_buttons", label: "Enviar Botões Interativos" },
    { value: "send_list", label: "Menu Lista" },
    { value: "ai_sdr_reply", label: "Acionar Assistente IA" },
    ...(nicheId === "tourism" ? [{ value: "send_proposal_png", label: "Gerar e Enviar Proposta PNG" }] : []),
    { value: "assign_agent", label: "Atribuir Setor (Round-Robin)" },
    { value: "create_support_ticket", label: "Criar Ticket no Suporte" },
    { value: "create_pipe_task", label: "Criar Tarefa no Pipe" },
    { value: "apply_tag", label: "Aplicar Tag" },
    { value: "smart_delay", label: "Aguardar Delay Inteligente" },
  ];
  return base;
}

const FLOW_CONDITION_OPTIONS = [
  { value: "within_schedule", label: "Dentro/Fora do Expediente" },
  { value: "agent_online", label: "Atendente Online Disponível" },
  { value: "rfv_stage", label: "Estágio RFV (Lead / Recorrente / Ex-Cliente)" },
  { value: "customer_tag", label: "Tag do Cliente" },
  { value: "branch_condition", label: "Palavra-chave / Intenção" },
];

const TEMPLATE_CATEGORIES = [
  { value: "boas_vindas", label: "Boas-vindas" },
  { value: "cobranca", label: "Cobrança" },
  { value: "confirmacao", label: "Confirmação" },
  { value: "pos_venda", label: "Pós-venda" },
  { value: "orcamento", label: "Orçamento" },
  { value: "geral", label: "Geral" },
];

export const Route = createFileRoute("/workspace/whatsapp/automacoes")({
  head: () => ({ meta: [{ title: "WhatsApp · Automações | Waesy" }] }),
  loader: async () => {
    try {
      const store = await getStoreSettings().catch(() => null);
      const [flows, campaigns, instances, templates, autoQuoteSettings] = await Promise.all([
        listWhatsAppFlows().catch(() => []),
        listWhatsAppCampaigns().catch(() => []),
        listWorkspaceWhatsAppInstances({ data: { store_id: store?.id } }).catch(() => []),
        listStoreQuickAnswers({ data: { storeId: store?.id } }).catch(() => []),
        getAgencyWhatsAppAutoQuoteSettings().catch(() => null),
      ]);
      return { store, flows, campaigns, instances, templates, autoQuoteSettings };
    } catch (error) {
      console.error("[loader:/workspace/whatsapp/automacoes]", error);
      throw error;
    }
  },
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      error={error}
      reset={reset}
      title="Falha ao carregar automações"
      description="Não foi possível carregar as configurações de automação do WhatsApp."
    />
  ),
  component: WhatsAppAutomationPage,
});

type FlowNode = { id: string; type: "trigger" | "condition" | "action"; title: string; config: Record<string, any> };
function newFlowNodes(): FlowNode[] { return [{ id: "trigger-inbound", type: "trigger", title: "Mensagem recebida", config: { event: "whatsapp_inbound" } }, { id: "action-handoff", type: "action", title: "Transferir para atendimento", config: { action: "assign_agent" } }]; }

function WhatsAppAutomationPage() {
  const router = useRouter();
  const data = Route.useLoaderData();
  const [flows, setFlows] = useState<any[]>(data.flows || []);
  const [campaigns, setCampaigns] = useState<any[]>(data.campaigns || []);
  const [instances, setInstances] = useState<WhatsAppChannelInstanceDTO[]>(data.instances || []);
  const [templates, setTemplates] = useState<any[]>(data.templates || []);
  const [autoQuote, setAutoQuote] = useState({
    enabled: data.autoQuoteSettings?.enabled ?? false,
    autoQuoteGds: data.autoQuoteSettings?.autoQuoteGds ?? true,
    sendCarousel: data.autoQuoteSettings?.sendCarousel ?? true,
    sendWebProposalLink: data.autoQuoteSettings?.sendWebProposalLink ?? true,
    templateShortcut: data.autoQuoteSettings?.templateShortcut || "carrossel_pacote_viagem",
    customMessage: data.autoQuoteSettings?.customMessage || "",
    gdsProviders: (data.autoQuoteSettings?.gdsProviders || ["infotravel", "wooba"]) as Array<"infotravel" | "wooba">,
  });
  const [savingAutoQuote, setSavingAutoQuote] = useState(false);

  useEffect(() => {
    setFlows(data.flows || []);
    setCampaigns(data.campaigns || []);
    setInstances(data.instances || []);
    setTemplates(data.templates || []);
  }, [data.flows, data.campaigns, data.instances, data.templates]);

  const effectiveStoreId =
    data.store?.id ||
    instances[0]?.store_id ||
    flows[0]?.store_id ||
    campaigns[0]?.store_id ||
    undefined;

  useEffect(() => {
    if (!effectiveStoreId) return;
    let debounceTimer: number | null = null;
    const refreshLive = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void router.invalidate();
      }, 800);
    };
    const filter = `store_id=eq.${effectiveStoreId}`;
    const { channel, unsubscribe } = getRealtimeChannel(`whatsapp-automacoes:${effectiveStoreId}`);
    channel
      ?.on("postgres_changes", { event: "*", schema: "public", table: "store_workflows", filter }, refreshLive)
      .on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_campaigns", filter }, refreshLive)
      .on("postgres_changes", { event: "*", schema: "public", table: "store_quick_answers", filter }, refreshLive)
      .on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_channel_live_state", filter }, refreshLive)
      .subscribe();
    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      unsubscribe();
    };
  }, [effectiveStoreId, router]);
  const nicheSpec = getUnifiedNicheSpec(data.store);
  const isMobilityContext = useMemo(() => isStoreMobilityContext(data.store as any), [data.store]);
  const nicheCatalog = useMemo(
    () => getWhatsAppNicheCatalog(nicheSpec.id, data.store?.name, { isMobilityContext }),
    [nicheSpec.id, data.store?.name, isMobilityContext],
  );
  const nichePreset = useMemo(
    () => getWhatsAppAutomationPresetForNiche(nicheSpec.id, data.store?.name, { isMobilityContext }),
    [nicheSpec.id, data.store?.name, isMobilityContext],
  );
  const flowTriggerOptions = useMemo(() => getFlowTriggerOptionsForNiche(nicheSpec.id), [nicheSpec.id]);
  const flowActionOptions = useMemo(() => getFlowActionOptionsForNiche(nicheSpec.id), [nicheSpec.id]);
  const hasMetaInstance = instances.some((i) => i.provider === "meta_cloud_api" && i.is_active);
  const initialFirstFlow = flows[0] || null;
  const initialFirstNodes = ((initialFirstFlow?.nodes || []) as FlowNode[]);
  const initialFirstTrigger =
    initialFirstNodes.find((n) => n.type === "trigger")?.config?.event || "whatsapp_inbound";
  const [selectedFlow, setSelectedFlow] = useState<any>(initialFirstFlow);
  const [flowTitle, setFlowTitle] = useState<string>(initialFirstFlow?.title || "");
  const [flowDescription, setFlowDescription] = useState<string>(
    initialFirstFlow?.description || "",
  );
  const [flowNodes, setFlowNodes] = useState<FlowNode[]>(initialFirstNodes);
  const [selectedTriggerEvent, setSelectedTriggerEvent] = useState<string>(initialFirstTrigger);
  const [campaignName, setCampaignName] = useState("");
  const [campaignTemplate, setCampaignTemplate] = useState("");
  const [campaignLanguage, setCampaignLanguage] = useState("pt_BR");
  const [campaignInstance, setCampaignInstance] = useState("");
  const [campaignRfvSegment, setCampaignRfvSegment] = useState("all");
  const [campaignTagFilter, setCampaignTagFilter] = useState("");
  const [campaignSourceFilter, setCampaignSourceFilter] = useState("all");
  const [campaignLastPurchaseDays, setCampaignLastPurchaseDays] = useState("all");
  const [campaignRatePerMin, setCampaignRatePerMin] = useState("15");
  const [campaignBusinessHoursOnly, setCampaignBusinessHoursOnly] = useState(true);
  const [busy, setBusy] = useState(false);
  const [syncingMeta, setSyncingMeta] = useState(false);
  const [uploadingHeader, setUploadingHeader] = useState(false);
  const [previewImgError, setPreviewImgError] = useState(false);
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [tplName, setTplName] = useState(nichePreset.defaultTemplate.shortcut);
  const [tplHeaderType, setTplHeaderType] = useState<"none" | "text" | "image" | "video" | "document">("text");
  const [tplHeader, setTplHeader] = useState(nichePreset.defaultTemplate.header);
  const [tplCategory, setTplCategory] = useState(nichePreset.defaultTemplate.category);
  const [tplCategoryFilter, setTplCategoryFilter] = useState("all");
  const [tplBody, setTplBody] = useState(nichePreset.defaultTemplate.body);
  const [tplFooter, setTplFooter] = useState(nicheCatalog.defaultFooter);
  const [tplButtons, setTplButtons] = useState<WhatsAppTypedButton[]>(
    nicheCatalog.templates[0]?.buttons || [{ type: "quick_reply", label: "Falar com Atendente" }],
  );
  const [sampleVars, setSampleVars] = useState<Record<string, string>>(nicheCatalog.sampleValues);

  useEffect(() => {
    setPreviewImgError(false);
  }, [tplHeader, tplHeaderType]);

  useEffect(() => {
    if (!editingTplId) {
      const first = nicheCatalog.templates[0];
      if (first) {
        setTplName(first.shortcut);
        setTplHeaderType("text");
        setTplHeader(first.header);
        setTplCategory(first.category);
        setTplBody(first.body);
        setTplButtons(first.buttons);
      }
      setTplFooter(nicheCatalog.defaultFooter);
      setSampleVars({
        ...nicheCatalog.sampleValues,
        ...(data.store?.name ? { loja: data.store.name } : {}),
      });
    }
  }, [effectiveStoreId, nicheSpec.id, isMobilityContext, data.store?.name, nicheCatalog, editingTplId]);

  const activeTemplateVarKeys = useMemo(() => {
    const detected = extractTemplateVariables(
      tplHeaderType === "text" ? tplHeader : null,
      tplBody,
      tplFooter,
      ...tplButtons.map((b) => b.value),
    );
    const baseKeys = Object.keys(nicheCatalog.sampleValues);
    return Array.from(new Set([...detected, ...baseKeys])).slice(0, 8);
  }, [tplHeaderType, tplHeader, tplBody, tplFooter, tplButtons, nicheCatalog.sampleValues]);

  const previewSampleContext = useMemo(
    () => ({
      ...nicheCatalog.sampleValues,
      ...sampleVars,
      loja: data.store?.name || nicheCatalog.defaultFooter,
      empresa: data.store?.name || nicheCatalog.defaultFooter,
    }),
    [nicheCatalog.sampleValues, nicheCatalog.defaultFooter, sampleVars, data.store?.name],
  );

  const renderedPreviewHeader = useMemo(
    () =>
      tplHeaderType === "text"
        ? interpolateDynamicTemplateText(tplHeader, previewSampleContext, nicheCatalog.sampleValues, true)
        : tplHeader,
    [tplHeaderType, tplHeader, previewSampleContext, nicheCatalog.sampleValues],
  );

  const renderedPreviewBody = useMemo(
    () => interpolateDynamicTemplateText(tplBody, previewSampleContext, nicheCatalog.sampleValues, true),
    [tplBody, previewSampleContext, nicheCatalog.sampleValues],
  );

  const renderedPreviewFooter = useMemo(
    () => interpolateDynamicTemplateText(tplFooter, previewSampleContext, nicheCatalog.sampleValues, true),
    [tplFooter, previewSampleContext, nicheCatalog.sampleValues],
  );

  async function handleUploadHeaderMedia(file: File) {
    if (!effectiveStoreId) {
      toast.error("Empresa ativa não identificada.");
      return;
    }
    setUploadingHeader(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const signed = await getSignedUploadUrl({
        data: {
          bucket: "store-assets",
          fileName: safeName,
          contentType: file.type || "application/octet-stream",
        },
      });
      if (!signed?.signedUrl) throw new Error("Falha ao gerar URL de upload.");
      const putRes = await fetch(signed.signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!putRes.ok) throw new Error("Falha ao enviar arquivo.");
      setTplHeader(signed.publicUrl || "");
      toast.success("Mídia do cabeçalho enviada.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar mídia.");
    } finally {
      setUploadingHeader(false);
    }
  }

  async function handleSaveTemplate(submitMeta?: boolean) {
    if (!tplName.trim() || !tplBody.trim()) {
      toast.error("Informe o identificador do atalho e o corpo da mensagem.");
      return;
    }
    setBusy(true);
    try {
      const cleanButtons = tplButtons
        .filter((b) => b.label.trim().length > 0)
        .slice(0, 3)
        .map((b) => ({
          type: b.type,
          label: b.label.trim(),
          ...(b.value?.trim() ? { value: b.value.trim() } : {}),
        }));
      const saved = await createStoreQuickAnswer({
        data: {
          id: editingTplId || undefined,
          storeId: effectiveStoreId,
          shortcut: tplName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_"),
          title: (tplHeaderType === "text" ? tplHeader.trim() : tplName.trim()) || tplName.trim(),
          message: tplBody.trim(),
          category: tplCategory,
          media_url:
            tplHeaderType !== "none" && tplHeaderType !== "text" && tplHeader.startsWith("http")
              ? tplHeader.trim()
              : null,
          header_type: tplHeaderType,
          header_value: tplHeaderType === "none" ? null : tplHeader.trim() || null,
          footer_text: tplFooter.trim() || null,
          buttons_json: cleanButtons,
          sample_values_json: sampleVars,
          meta_sync_status: submitMeta && hasMetaInstance ? "pending" : "local",
          submit_to_meta: Boolean(submitMeta && hasMetaInstance),
          niche_id: nicheSpec.id,
        },
      });
      setTemplates((prev) => {
        const exists = prev.some((item) => item.id === saved.id || item.shortcut === saved.shortcut);
        if (exists) {
          return prev.map((item) => (item.id === saved.id || item.shortcut === saved.shortcut ? saved : item));
        }
        return [saved, ...prev];
      });
      setCampaignTemplate(saved.shortcut);
      setEditingTplId(null);
      if (submitMeta && hasMetaInstance && saved?.meta_submit_message) {
        toast.warning(`Template salvo localmente (${formatMetaSyncStatusLabel(saved.meta_sync_status)}): ${saved.meta_submit_message}`);
      } else {
        toast.success(
          submitMeta && hasMetaInstance
            ? `Template enviado para a Meta (${formatMetaSyncStatusLabel(saved.meta_sync_status)}).`
            : "Template salvo e liberado para uso imediato no /atalho do Chat.",
        );
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao salvar template.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncMetaTemplates() {
    if (!hasMetaInstance) return;
    setSyncingMeta(true);
    try {
      const res = await syncStoreMetaTemplates({ data: { storeId: effectiveStoreId } });
      if (!res.synced) {
        toast.error(res.errorMessage || "Não foi possível sincronizar com a Meta.");
        return;
      }
      const fresh = await listStoreQuickAnswers({ data: { storeId: effectiveStoreId } });
      setTemplates(fresh || []);
      toast.success(`Sincronização Meta concluída (${res.updatedCount} atualizados).`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao sincronizar templates Meta.");
    } finally {
      setSyncingMeta(false);
    }
  }

  async function handleDeleteTemplate(id: string) {
    setBusy(true);
    try {
      await deleteStoreQuickAnswer({ data: { id, storeId: effectiveStoreId } });
      setTemplates((prev) => prev.filter((item) => item.id !== id));
      if (editingTplId === id) setEditingTplId(null);
      toast.success("Template removido.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao excluir template.");
    } finally {
      setBusy(false);
    }
  }

  function handleEditTemplate(tpl: any) {
    setEditingTplId(tpl.id);
    setTplName(tpl.shortcut || "");
    setTplHeaderType(tpl.header_type || (tpl.media_url ? "image" : "text"));
    setTplHeader(tpl.header_value || tpl.media_url || tpl.title || "");
    setTplBody(tpl.message || "");
    setTplFooter(tpl.footer_text || nicheCatalog.defaultFooter);
    setTplCategory(tpl.category || "geral");
    if (Array.isArray(tpl.buttons_json) && tpl.buttons_json.length > 0) {
      setTplButtons(tpl.buttons_json);
    }
    if (tpl.sample_values_json && typeof tpl.sample_values_json === "object") {
      setSampleVars((prev) => ({ ...prev, ...tpl.sample_values_json }));
    }
  }

  function applyNichePresetTemplate(preset: (typeof nicheCatalog.templates)[number]) {
    setEditingTplId(null);
    setTplName(preset.shortcut);
    setTplHeaderType("text");
    setTplHeader(preset.header);
    setTplCategory(preset.category);
    setTplBody(preset.body);
    setTplFooter(nicheCatalog.defaultFooter);
    setTplButtons(preset.buttons);
  }

  function addNodeType(type: FlowNode["type"], title: string, action: string) {
    setFlowNodes((current) => [
      ...current,
      { id: `${type}-${Date.now()}`, type, title, config: { action, text: "" } },
    ]);
  }

  function selectFlow(flow: any) {
    setSelectedFlow(flow);
    setFlowTitle(flow.title);
    setFlowDescription(flow.description || "");
    const nodes = (flow.nodes || []) as FlowNode[];
    setFlowNodes(nodes);
    const trig = nodes.find((n) => n.type === "trigger");
    setSelectedTriggerEvent(trig?.config?.event || "whatsapp_inbound");
  }

  async function createFlow() {
    setBusy(true);
    try {
      const created = await createWhatsAppFlow({
        data: {
          title: "Novo fluxo WhatsApp",
          description: null,
          nodes: newFlowNodes(),
          edges: [{ id: "edge-trigger-action", source: "trigger-inbound", target: "action-handoff" }],
          entryConditions: {},
          channelInstanceId: null,
        },
      });
      setFlows((current) => [created, ...current]);
      selectFlow(created);
      toast.success("Fluxo criado como rascunho.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar o fluxo.");
    } finally {
      setBusy(false);
    }
  }

  async function saveFlow() {
    if (!selectedFlow) return;
    setBusy(true);
    try {
      const updatedNodes = flowNodes.map((n) =>
        n.type === "trigger"
          ? {
              ...n,
              title: flowTriggerOptions.find((t) => t.value === selectedTriggerEvent)?.label || n.title,
              config: { ...n.config, event: selectedTriggerEvent },
            }
          : n,
      );
      const updated = await updateWhatsAppFlow({
        data: {
          id: selectedFlow.id,
          title: flowTitle,
          description: flowDescription || null,
          nodes: updatedNodes,
          edges: selectedFlow.edges || [],
        },
      });
      setFlows((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setSelectedFlow(updated);
      toast.success("Fluxo salvo.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o fluxo.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleFlow() {
    if (!selectedFlow) return;
    setBusy(true);
    try {
      const updated = await publishWhatsAppFlow({
        data: { id: selectedFlow.id, active: selectedFlow.status !== "active" },
      });
      setSelectedFlow((current: any) => ({ ...current, ...updated }));
      setFlows((current) =>
        current.map((item) => (item.id === selectedFlow.id ? { ...item, ...updated } : item)),
      );
      toast.success(updated.status === "active" ? "Fluxo publicado." : "Fluxo pausado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar o fluxo.");
    } finally {
      setBusy(false);
    }
  }

  async function createCampaign() {
    if (!campaignInstance) return toast.error("Selecione uma instância ativa.");
    setBusy(true);
    try {
      const campaign = await createWhatsAppCampaign({
        data: {
          name: campaignName || "Nova campanha WhatsApp",
          description: tplBody.slice(0, 480) || null,
          channelInstanceId: campaignInstance,
          messageType: "template",
          templateName: campaignTemplate,
          templateLanguage: campaignLanguage,
          templateParameters: [],
          audienceFilter: {
            consent_status: "opted_in",
            ...(campaignRfvSegment && campaignRfvSegment !== "all" ? { rfv_segment: campaignRfvSegment } : {}),
            ...(campaignTagFilter.trim() ? { tag: campaignTagFilter.trim() } : {}),
            ...(campaignSourceFilter && campaignSourceFilter !== "all" ? { source: campaignSourceFilter } : {}),
            ...(campaignLastPurchaseDays && campaignLastPurchaseDays !== "all"
              ? { last_purchase_days: Number(campaignLastPurchaseDays) }
              : {}),
            rate_limit_per_min: Math.max(1, Math.min(60, Number(campaignRatePerMin) || 15)),
            respect_business_hours: campaignBusinessHoursOnly,
            opt_out_keyword: "SAIR",
          },
          scheduledAt: null,
        },
      });
      setCampaigns((current) => [campaign, ...current]);
      setCampaignName("");
      setCampaignTemplate("");
      toast.success("Campanha criada com opt-in, cadência anti-ban e opt-out SAIR.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar a campanha.");
    } finally {
      setBusy(false);
    }
  }

  async function launchCampaign(id: string) {
    setBusy(true);
    try {
      const result = await launchWhatsAppCampaign({ data: { id } });
      setCampaigns((current) =>
        current.map((item) =>
          item.id === id ? { ...item, status: result.queued ? "running" : "completed" } : item,
        ),
      );
      toast.success(`${result.queued} mensagens enfileiradas.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível iniciar a campanha.");
    } finally {
      setBusy(false);
    }
  }

  async function pauseCampaign(id: string) {
    setBusy(true);
    try {
      await pauseWhatsAppCampaign({ data: { id } });
      setCampaigns((current) =>
        current.map((item) => (item.id === id ? { ...item, status: "paused" } : item)),
      );
      toast.success("Campanha pausada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível pausar a campanha.");
    } finally {
      setBusy(false);
    }
  }

  const newFlowButton = (
    <Button
      variant="outline"
      onClick={createFlow}
      disabled={busy}
      className="h-11 min-h-11 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus className="mr-2 size-4" />
      Novo fluxo
    </Button>
  );

  return (
    <div className="flex w-full flex-col gap-6 px-0 sm:px-4 pb-32 pb-safe">
      <AtendimentoSubmoduleHeader
        activeKey="automacoes"
        title="Automações"
        showPrimaryChatCta={false}
        rightSlot={newFlowButton}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 border-y border-border/60 divide-y sm:divide-y-0 sm:divide-x divide-border/60">
        <div className="flex items-center gap-3 py-3 sm:px-4">
          <Workflow className="size-4 text-muted-foreground" />
          <div>
            <p className="text-xs text-muted-foreground">Fluxos</p>
            <p className="text-lg font-semibold tabular-nums">{flows.length}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 py-3 sm:px-4">
          <Megaphone className="size-4 text-muted-foreground" />
          <div>
            <p className="text-xs text-muted-foreground">Campanhas</p>
            <p className="text-lg font-semibold tabular-nums">{campaigns.length}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 py-3 sm:px-4">
          <ShieldCheck className="size-4 text-success" />
          <div>
            <p className="text-xs text-muted-foreground">Proteção Anti-Ban</p>
            <p className="text-sm font-semibold">Opt-in + Descadastro SAIR</p>
          </div>
        </div>
      </div>

      <Tabs defaultValue="flows" className="w-full">
        <TabsList className="flex flex-wrap h-auto gap-1 p-1 rounded-lg">
          <TabsTrigger value="flows" className="h-11 min-h-11 rounded-lg">
            <Bot className="mr-2 size-4" />
            Fluxos
          </TabsTrigger>
          <TabsTrigger value="templates" className="h-11 min-h-11 rounded-lg">
            <FileText className="mr-2 size-4" />
            Templates
          </TabsTrigger>
          <TabsTrigger value="concierge" className="h-11 min-h-11 rounded-lg">
            <Workflow className="mr-2 size-4" />
            {nicheCatalog.tabLabel}
          </TabsTrigger>
          <TabsTrigger value="campaigns" className="h-11 min-h-11 rounded-lg">
            <Megaphone className="mr-2 size-4" />
            Campanhas
          </TabsTrigger>
          <TabsTrigger value="auto_quote" className="h-11 min-h-11 rounded-lg">
            <Plane className="mr-2 size-4" />
            Auto-Cotação
          </TabsTrigger>
          <TabsTrigger value="prospeccao_csv" className="h-11 min-h-11 rounded-lg">
            <Upload className="mr-2 size-4" />
            Prospecção CSV
          </TabsTrigger>
        </TabsList>

        <TabsContent value="flows" className="mt-4 grid gap-4 lg:grid-cols-12">
          <section className="h-fit lg:col-span-4 rounded-lg border border-border bg-card p-4 space-y-3">
            <h2 className="text-sm font-semibold text-foreground">Fluxos</h2>
            <div className="space-y-2">
              {flows.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum fluxo criado.</p>
              ) : (
                flows.map((flow) => (
                  <Button
                    key={flow.id}
                    type="button"
                    variant="ghost"
                    onClick={() => selectFlow(flow)}
                    className={`flex w-full h-auto min-h-11 items-center justify-between rounded-lg border p-3 text-left font-normal ${
                      selectedFlow?.id === flow.id
                        ? "border-primary bg-primary/5 hover:bg-primary/10"
                        : "border-border hover:bg-muted/50"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-foreground">{flow.title}</span>
                      <span className="text-xs text-muted-foreground">
                        v{flow.workflow_version || 1} · {flow.status}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                  </Button>
                ))
              )}
            </div>
          </section>

          <section className="lg:col-span-8 rounded-lg border border-border bg-card p-4 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-foreground">Editor de Fluxo</h2>
              {selectedFlow && (
                <Badge variant={selectedFlow.status === "active" ? "default" : "secondary"}>
                  {selectedFlow.status}
                </Badge>
              )}
            </div>

            {!selectedFlow ? (
              <div className="rounded-lg border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
                Crie um fluxo para começar.
              </div>
            ) : (
              <>
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="space-y-2">
                    <Label className="text-xs">Nome</Label>
                    <Input value={flowTitle} onChange={(e) => setFlowTitle(e.target.value)} className="h-11" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Gatilho</Label>
                    <Select value={selectedTriggerEvent} onValueChange={setSelectedTriggerEvent}>
                      <SelectTrigger aria-label="Gatilho do fluxo" className="h-11 min-h-11 rounded-lg text-xs">
                        <SelectValue placeholder="Selecione o gatilho" />
                      </SelectTrigger>
                      <SelectContent>
                        {flowTriggerOptions.map((t) => (
                          <SelectItem key={t.value} value={t.value} className="text-xs">
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Descrição</Label>
                    <Input value={flowDescription} onChange={(e) => setFlowDescription(e.target.value)} placeholder="Objetivo do fluxo" className="h-11" />
                  </div>
                </div>

                <div className="space-y-3 border-t border-border/60 pt-4">
                  <p className="text-xs font-semibold text-muted-foreground">Condições</p>
                  <div className="flex flex-wrap gap-2">
                    {FLOW_CONDITION_OPTIONS.map((cond) => (
                      <Button
                        key={cond.value}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-11 sm:h-9 rounded-lg text-xs gap-2"
                        onClick={() => addNodeType("condition", cond.label, cond.value)}
                      >
                        <GitBranch className="size-3.5" />
                        <span>{cond.label}</span>
                      </Button>
                    ))}
                  </div>

                  <p className="text-xs font-semibold text-muted-foreground pt-2">Ações</p>
                  <div className="flex flex-wrap gap-2">
                    {flowActionOptions.map((act) => (
                      <Button
                        key={act.value}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-11 sm:h-9 rounded-lg text-xs gap-2"
                        onClick={() => addNodeType("action", act.label, act.value)}
                      >
                        <MessageSquare className="size-3.5" />
                        <span>{act.label}</span>
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 border-t border-border/60 pt-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-foreground">
                      Nós do Fluxo ({flowNodes.length})
                    </p>
                    <span className="text-xs text-muted-foreground font-mono">
                      {nicheCatalog.flowVariablesHint}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {flowNodes.map((node, index) => (
                      <div key={node.id} className="flex flex-wrap sm:flex-nowrap items-center gap-3 rounded-lg border border-border/70 p-3">
                        <Badge variant={node.type === "trigger" ? "default" : node.type === "condition" ? "outline" : "secondary"}>
                          {index + 1}
                        </Badge>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold">{node.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {node.type} · {node.config?.action || node.config?.event || "regra"}
                          </p>
                        </div>
                        {node.type !== "trigger" && (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label="Atraso da etapa na cadência"
                              value={String(node.config?.delay || "0m")}
                              onChange={(event) =>
                                setFlowNodes((current) =>
                                  current.map((item) =>
                                    item.id === node.id
                                      ? { ...item, config: { ...item.config, delay: event.target.value } }
                                      : item,
                                  ),
                                )
                              }
                              className="h-11 sm:h-9 rounded-lg border border-border/70 bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <option value="0m">Imediato (D+0)</option>
                              <option value="1h">Após 1h</option>
                              <option value="24h">Após 24h (D+1)</option>
                              <option value="72h">Após 72h (D+3)</option>
                              <option value="7d">Após 7 dias (D+7)</option>
                            </select>
                            <Input
                              className="max-w-xs h-11 sm:h-9 text-xs"
                              value={node.config?.text || ""}
                              placeholder="Mensagem ({{nome_cliente}}, {{link_recuperacao}})..."
                              onChange={(event) =>
                                setFlowNodes((current) =>
                                  current.map((item) =>
                                    item.id === node.id
                                      ? { ...item, config: { ...item.config, text: event.target.value } }
                                      : item,
                                  ),
                                )
                              }
                            />
                          </div>
                        )}
                        {node.type !== "trigger" && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Remover nó"
                            onClick={() => setFlowNodes((prev) => prev.filter((n) => n.id !== node.id))}
                            className="size-11 min-h-11 text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-4">
                  <Button variant="outline" className="h-11 min-h-11 rounded-lg" onClick={toggleFlow} disabled={busy}>
                    {selectedFlow.status === "active" ? (
                      <><Pause className="mr-2 size-4" />Pausar</>
                    ) : (
                      <><Play className="mr-2 size-4" />Publicar</>
                    )}
                  </Button>
                  <Button className="h-11 min-h-11 rounded-lg" onClick={saveFlow} disabled={busy}>
                    <Save className="mr-2 size-4" />
                    Salvar versão
                  </Button>
                </div>
              </>
            )}
          </section>
        </TabsContent>

        <TabsContent value="campaigns" className="mt-4 space-y-4">
          <section className="rounded-lg border border-border bg-card p-4 space-y-4">
            <h2 className="text-sm font-semibold text-foreground">Nova Campanha</h2>
            <div className="grid gap-4 md:grid-cols-4">
              <div className="space-y-2">
                <Label className="text-xs">Nome</Label>
                <Input value={campaignName} onChange={(e) => setCampaignName(e.target.value)} placeholder="Ex.: Promoção Férias" className="h-11" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Template</Label>
                {templates.length > 0 ? (
                  <Select value={campaignTemplate || undefined} onValueChange={setCampaignTemplate}>
                    <SelectTrigger aria-label="Template da campanha" className="h-11 min-h-11 rounded-lg text-xs">
                      <SelectValue placeholder="Selecione um template" />
                    </SelectTrigger>
                    <SelectContent>
                      {templates.map((tpl) => (
                        <SelectItem key={tpl.id || tpl.shortcut} value={tpl.shortcut} className="text-xs">
                          /{tpl.shortcut} · {tpl.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input value={campaignTemplate} onChange={(e) => setCampaignTemplate(e.target.value)} placeholder="atalho_ou_template" className="h-11" />
                )}
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Idioma</Label>
                <Input value={campaignLanguage} onChange={(e) => setCampaignLanguage(e.target.value)} className="h-11" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Instância WhatsApp</Label>
                <Select value={campaignInstance || undefined} onValueChange={setCampaignInstance}>
                  <SelectTrigger aria-label="Instância WhatsApp da campanha" className="h-11 min-h-11 rounded-lg text-xs">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {instances.filter((item) => item.is_active).map((item) => (
                      <SelectItem key={item.id} value={item.id} className="text-xs">
                        {item.display_name} ({item.provider === "meta_cloud_api" ? "Meta Oficial" : item.provider})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Segmento RFV</Label>
                <Select value={campaignRfvSegment} onValueChange={setCampaignRfvSegment}>
                  <SelectTrigger aria-label="Segmento RFV" className="h-11 min-h-11 rounded-lg text-xs">
                    <SelectValue placeholder="Todos Opt-in" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs">Todos Opt-in</SelectItem>
                    <SelectItem value="lead" className="text-xs">Leads Ativos</SelectItem>
                    <SelectItem value="recorrente" className="text-xs">Clientes Recorrentes</SelectItem>
                    <SelectItem value="ex_cliente" className="text-xs">Ex-Clientes (Reativação)</SelectItem>
                    <SelectItem value="vip" className="text-xs">VIP</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Tag CRM</Label>
                <Input value={campaignTagFilter} onChange={(e) => setCampaignTagFilter(e.target.value)} placeholder="Ex.: europa, vip" className="h-11" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Origem</Label>
                <Select value={campaignSourceFilter} onValueChange={setCampaignSourceFilter}>
                  <SelectTrigger aria-label="Origem do contato" className="h-11 min-h-11 rounded-lg text-xs">
                    <SelectValue placeholder="Todas origens" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs">Todas origens</SelectItem>
                    <SelectItem value="omnipage" className="text-xs">OmniPage</SelectItem>
                    <SelectItem value="meta" className="text-xs">Anúncio Meta (WhatsApp)</SelectItem>
                    <SelectItem value="whatsapp" className="text-xs">WhatsApp Direto</SelectItem>
                    <SelectItem value="indicacao" className="text-xs">Indicação</SelectItem>
                    <SelectItem value="csv" className="text-xs">Importação CSV</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Última Compra</Label>
                <Select value={campaignLastPurchaseDays} onValueChange={setCampaignLastPurchaseDays}>
                  <SelectTrigger aria-label="Janela de última compra" className="h-11 min-h-11 rounded-lg text-xs">
                    <SelectValue placeholder="Qualquer período" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs">Qualquer período</SelectItem>
                    <SelectItem value="30" className="text-xs">Últimos 30 dias</SelectItem>
                    <SelectItem value="90" className="text-xs">Últimos 90 dias</SelectItem>
                    <SelectItem value="180" className="text-xs">Últimos 180 dias</SelectItem>
                    <SelectItem value="365" className="text-xs">Últimos 365 dias</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Cadência Anti-Ban (msgs/min)</Label>
                <Input type="number" min={1} max={60} value={campaignRatePerMin} onChange={(e) => setCampaignRatePerMin(e.target.value)} className="h-11" />
              </div>
              <div className="flex items-end md:col-span-3">
                <div className="flex items-center gap-3 h-11">
                  <Switch
                    id="campaign-business-hours"
                    checked={campaignBusinessHoursOnly}
                    onCheckedChange={setCampaignBusinessHoursOnly}
                  />
                  <Label htmlFor="campaign-business-hours" className="text-xs cursor-pointer">
                    Respeitar expediente comercial
                  </Label>
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <Button className="h-11 min-h-11 rounded-lg" onClick={createCampaign} disabled={busy || !campaignTemplate}>
                <Plus className="mr-2 size-4" />
                Criar campanha
              </Button>
            </div>
          </section>

          <div className="divide-y divide-border/60 border-y border-border/60">
            {campaigns.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">Nenhuma campanha criada.</p>
            ) : (
              campaigns.map((campaign) => {
                const m = campaign.metrics || { sent: 0, delivered: 0, read: 0, replied: 0, conversions: 0 };
                return (
                  <div key={campaign.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold">{campaign.name}</p>
                        <Badge variant={campaign.status === "running" ? "default" : "secondary"}>{campaign.status}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Template: {campaign.template_name} · Criada em {new Date(campaign.created_at).toLocaleDateString("pt-BR")}
                      </p>
                      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground tabular-nums">
                        <span>Enviados: <strong className="text-foreground">{m.sent}</strong></span>
                        <span>Entregues: <strong className="text-foreground">{m.delivered}</strong></span>
                        <span>Lidos: <strong className="text-foreground">{m.read}</strong></span>
                        <span>Respondidos: <strong className="text-foreground">{m.replied}</strong></span>
                        <span>Conversões: <strong className="text-foreground">{m.conversions ?? 0}</strong></span>
                      </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      {campaign.status === "running" ? (
                        <Button size="sm" variant="outline" className="h-11 min-h-11 rounded-lg" onClick={() => pauseCampaign(campaign.id)} disabled={busy}>
                          <Pause className="mr-2 size-4" />
                          Pausar
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" className="h-11 min-h-11 rounded-lg" onClick={() => launchCampaign(campaign.id)} disabled={busy || campaign.status === "completed"}>
                          <Send className="mr-2 size-4" />
                          Disparar
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </TabsContent>

        <TabsContent value="templates" className="mt-4 grid gap-6 lg:grid-cols-12">
          <section className="lg:col-span-7 rounded-lg border border-border bg-card p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-foreground">
                {editingTplId ? "Editar Template" : "Novo Template"}
              </h2>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-xs">
                  {hasMetaInstance ? "Meta Cloud API + /atalho" : "Evolution / WaSender (/atalho)"}
                </Badge>
                {hasMetaInstance && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={syncingMeta}
                    onClick={() => void handleSyncMetaTemplates()}
                    className="h-11 sm:h-9 rounded-lg text-xs gap-1"
                  >
                    <RefreshCw className={`size-3.5 ${syncingMeta ? "animate-spin motion-reduce:animate-none" : ""}`} />
                    <span>Sincronizar Meta</span>
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Modelos do Segmento</Label>
              <div className="flex flex-wrap gap-2">
                {nicheCatalog.templates.map((preset) => (
                  <Button
                    key={preset.shortcut}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => applyNichePresetTemplate(preset)}
                    className="h-11 sm:h-9 rounded-lg text-xs font-mono"
                  >
                    /{preset.shortcut}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-2">
                <Label className="text-xs">Atalho (/slug)</Label>
                <Input value={tplName} onChange={(e) => setTplName(e.target.value)} className="h-11 text-xs font-mono" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Cabeçalho</Label>
                <Select value={tplHeaderType} onValueChange={(v) => setTplHeaderType(v as any)}>
                  <SelectTrigger aria-label="Tipo de cabeçalho do template" className="h-11 min-h-11 rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs">Nenhum</SelectItem>
                    <SelectItem value="text" className="text-xs">Texto</SelectItem>
                    <SelectItem value="image" className="text-xs">Imagem</SelectItem>
                    <SelectItem value="video" className="text-xs">Vídeo</SelectItem>
                    <SelectItem value="document" className="text-xs">Documento PDF</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Categoria</Label>
                <Select value={tplCategory} onValueChange={setTplCategory}>
                  <SelectTrigger aria-label="Categoria do template" className="h-11 min-h-11 rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TEMPLATE_CATEGORIES.map((cat) => (
                      <SelectItem key={cat.value} value={cat.value} className="text-xs">
                        {cat.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {tplHeaderType !== "none" && (
              <div className="space-y-2">
                <Label className="text-xs">
                  {tplHeaderType === "text" ? "Texto do Cabeçalho" : "Mídia do Cabeçalho (URL ou Upload)"}
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    value={tplHeader}
                    onChange={(e) => setTplHeader(e.target.value)}
                    placeholder={tplHeaderType === "text" ? "Título do cabeçalho" : "https://... ou envie o arquivo"}
                    className="h-11 text-xs flex-1"
                  />
                  {tplHeaderType !== "text" && (
                    <label className="inline-flex h-11 min-h-11 px-3 items-center gap-1 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs font-semibold cursor-pointer shrink-0 focus-within:ring-2 focus-within:ring-ring">
                      {uploadingHeader ? (
                        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <Upload className="size-4" />
                      )}
                      <span>Upload</span>
                      <input
                        type="file"
                        accept={
                          tplHeaderType === "image"
                            ? "image/*"
                            : tplHeaderType === "video"
                              ? "video/*"
                              : "application/pdf,.pdf"
                        }
                        className="sr-only"
                        disabled={uploadingHeader}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleUploadHeaderMedia(file);
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <Label className="text-xs">Corpo da Mensagem</Label>
                <div className="flex flex-wrap gap-2">
                  {nicheCatalog.variables.map((token) => (
                    <Button
                      key={token}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setTplBody((prev) => `${prev}${prev.endsWith(" ") || !prev ? "" : " "}${token}`)}
                      className="h-11 sm:h-8 px-2 rounded-lg text-xs font-mono"
                    >
                      {token}
                    </Button>
                  ))}
                </div>
              </div>
              <Textarea value={tplBody} onChange={(e) => setTplBody(e.target.value)} rows={4} className="text-xs" />
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Rodapé</Label>
              <Input value={tplFooter} onChange={(e) => setTplFooter(e.target.value)} className="h-11 text-xs" />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Botões Tipados (Máx. 3)</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-11 sm:h-9 rounded-lg text-xs"
                  disabled={tplButtons.length >= 3}
                  onClick={() =>
                    setTplButtons([...tplButtons, { type: "quick_reply", label: `Opção ${tplButtons.length + 1}` }])
                  }
                >
                  <Plus className="mr-1 size-3.5" />
                  Botão
                </Button>
              </div>
              <div className="space-y-2">
                {tplButtons.map((btn, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <div className="sm:col-span-4">
                      <Select
                        value={btn.type}
                        onValueChange={(val) =>
                          setTplButtons(
                            tplButtons.map((b, i) =>
                              i === idx ? { ...b, type: val as WhatsAppTypedButtonKind } : b,
                            ),
                          )
                        }
                      >
                        <SelectTrigger aria-label={`Tipo botão ${idx + 1}`} className="h-11 sm:h-9 rounded-lg text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="quick_reply" className="text-xs">Resposta Rápida</SelectItem>
                          <SelectItem value="url" className="text-xs">Abrir Link (URL)</SelectItem>
                          <SelectItem value="phone" className="text-xs">Ligar</SelectItem>
                          <SelectItem value="pix_copy" className="text-xs">Copiar Chave Pix</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <Input
                      value={btn.label}
                      onChange={(e) =>
                        setTplButtons(tplButtons.map((b, i) => (i === idx ? { ...b, label: e.target.value } : b)))
                      }
                      placeholder="Rótulo do botão"
                      className="sm:col-span-4 h-11 sm:h-9 text-xs"
                    />
                    <Input
                      value={btn.value || ""}
                      onChange={(e) =>
                        setTplButtons(tplButtons.map((b, i) => (i === idx ? { ...b, value: e.target.value } : b)))
                      }
                      placeholder={btn.type === "url" ? "https://..." : btn.type === "phone" ? "+55..." : btn.type === "pix_copy" ? "Chave Pix" : "Payload opcional"}
                      className="sm:col-span-3 h-11 sm:h-9 text-xs"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remover botão"
                      onClick={() => setTplButtons(tplButtons.filter((_, i) => i !== idx))}
                      className="sm:col-span-1 size-11 min-h-11 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {editingTplId && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 min-h-11 rounded-lg text-xs"
                  onClick={() => {
                    setEditingTplId(null);
                    setTplName("");
                    setTplHeader("");
                    setTplBody("");
                  }}
                >
                  Cancelar
                </Button>
              )}
              {hasMetaInstance && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold"
                  onClick={() => void handleSaveTemplate(true)}
                >
                  Enviar para Meta
                </Button>
              )}
              <Button
                type="button"
                disabled={busy}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold"
                onClick={() => void handleSaveTemplate(false)}
              >
                <Save className="mr-2 size-4" />
                {editingTplId ? "Atualizar Template" : "Salvar Template"}
              </Button>
            </div>

            <div className="border-t border-border pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-sm font-semibold">Biblioteca ({templates.length})</p>
                <div className="flex flex-wrap gap-2">
                  {[{ value: "all", label: "Todas" }, ...TEMPLATE_CATEGORIES].map((cat) => (
                    <Button
                      key={cat.value}
                      type="button"
                      size="sm"
                      variant={tplCategoryFilter === cat.value ? "secondary" : "outline"}
                      onClick={() => setTplCategoryFilter(cat.value)}
                      className="h-11 sm:h-8 px-3 rounded-lg text-xs font-medium"
                    >
                      {cat.label}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="divide-y divide-border/60 max-h-64 overflow-y-auto">
                {templates.filter((t) => tplCategoryFilter === "all" || t.category === tplCategoryFilter).length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">Nenhum template salvo.</p>
                ) : (
                  templates
                    .filter((t) => tplCategoryFilter === "all" || t.category === tplCategoryFilter)
                    .map((tpl) => (
                      <div key={tpl.id} className="flex items-start justify-between gap-3 py-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className="font-mono text-xs">/{tpl.shortcut}</Badge>
                            <span className="text-xs font-semibold">{tpl.title}</span>
                            <Badge variant={tpl.meta_sync_status === "approved" ? "default" : tpl.meta_sync_status === "rejected" ? "destructive" : "secondary"} className="text-xs">
                              {formatMetaSyncStatusLabel(tpl.meta_sync_status)}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground line-clamp-2">{tpl.message}</p>
                          {tpl.meta_rejection_reason && (
                            <p className="text-xs text-destructive">{tpl.meta_rejection_reason}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button type="button" variant="ghost" size="icon" aria-label="Editar template" className="size-11 min-h-11" onClick={() => handleEditTemplate(tpl)} title="Editar template">
                            <Pencil className="size-4" />
                          </Button>
                          <Button type="button" variant="ghost" size="icon" aria-label="Excluir template" className="size-11 min-h-11 text-destructive" onClick={() => handleDeleteTemplate(tpl.id)} title="Excluir template">
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>
                    ))
                )}
              </div>
            </div>
          </section>

          <section className="lg:col-span-5 rounded-lg border border-border bg-card p-4 space-y-4 h-fit">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Smartphone className="size-4 text-success" />
              <span>Preview WhatsApp</span>
            </h2>

            <div className="mx-auto max-w-xs rounded-2xl bg-muted/40 p-4 space-y-2">
              <div className="rounded-xl bg-background p-3 border border-border/60 space-y-2">
                {tplHeaderType === "text" && renderedPreviewHeader && (
                  <p className="text-xs font-bold text-foreground">{renderedPreviewHeader}</p>
                )}
                {tplHeaderType === "image" && tplHeader && !previewImgError && (
                  <img
                    src={tplHeader}
                    alt="Cabeçalho"
                    onError={() => setPreviewImgError(true)}
                    className="w-full h-32 object-cover rounded-lg border border-border/50"
                  />
                )}
                {tplHeaderType === "image" && (!tplHeader || previewImgError) && (
                  <div className="h-24 rounded-lg bg-muted flex items-center justify-center text-xs text-muted-foreground">
                    Imagem do cabeçalho
                  </div>
                )}
                {tplHeaderType === "video" && (
                  tplHeader && /^https?:\/\//i.test(tplHeader) ? (
                    <video src={tplHeader} controls className="w-full h-32 rounded-lg bg-muted object-cover" />
                  ) : (
                    <div className="h-24 rounded-lg bg-muted flex items-center justify-center text-xs text-muted-foreground">
                      Vídeo anexado
                    </div>
                  )
                )}
                {tplHeaderType === "document" && (
                  <div className="p-2 rounded-lg bg-muted flex items-center gap-2 text-xs text-foreground">
                    <FileText className="size-4 text-primary shrink-0" />
                    <span className="truncate">{tplHeader || "documento.pdf"}</span>
                  </div>
                )}
                <p className="text-xs text-foreground/90 whitespace-pre-line leading-relaxed">
                  {renderedPreviewBody}
                </p>
                {renderedPreviewFooter && <p className="text-xs text-muted-foreground pt-1">{renderedPreviewFooter}</p>}
                <p className="text-right text-xs text-muted-foreground flex items-center justify-end gap-1">
                  14:32 <CheckCheck className="size-3.5 text-info" />
                </p>
              </div>
              <div className="space-y-2">
                {tplButtons.filter((b) => b.label.trim()).map((btn, idx) => {
                  const previewVal = btn.value
                    ? interpolateDynamicTemplateText(btn.value, previewSampleContext, nicheCatalog.sampleValues, true)
                    : "";
                  return (
                    <div
                      key={idx}
                      title={previewVal || btn.label}
                      className="flex min-h-11 px-3 py-2 flex-col items-center justify-center rounded-lg bg-background border border-border/60 text-xs font-semibold text-primary"
                    >
                      <span className="flex items-center gap-2">
                        {btn.type === "url" && <ExternalLink className="size-3.5" />}
                        {btn.type === "phone" && <Phone className="size-3.5" />}
                        {btn.type === "pix_copy" && <Copy className="size-3.5" />}
                        <span>{btn.label}</span>
                      </span>
                      {previewVal && btn.type !== "quick_reply" && (
                        <span className="text-xs font-normal text-muted-foreground truncate max-w-full">
                          {previewVal}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-border/60 pt-3 space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">Dados de Exemplo</p>
              <div className="grid grid-cols-2 gap-2">
                {activeTemplateVarKeys.map((key) => (
                  <div key={key} className="space-y-1">
                    <Label className="text-xs font-mono text-muted-foreground">{`{{${key}}}`}</Label>
                    <Input
                      value={sampleVars[key] ?? nicheCatalog.sampleValues[key] ?? ""}
                      onChange={(e) => setSampleVars((prev) => ({ ...prev, [key]: e.target.value }))}
                      className="h-11 sm:h-9 text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>
        </TabsContent>

        <TabsContent value="concierge" className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(() => {
            const hasConnectedChannel = instances.some((i) => i.is_active && (i.status === "connected" || i.status === "pending"));
            const renderCardIcon = (icon: WhatsAppNicheBlock["icon"]) => {
              if (icon === "plane") return <Plane className="size-5" />;
              if (icon === "car") return <Car className="size-5" />;
              if (icon === "bot") return <Bot className="size-5" />;
              if (icon === "file") return <FileText className="size-5" />;
              return <ShoppingBag className="size-5" />;
            };
            return nicheCatalog.blocks.map((card) => (
              <Card key={card.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex size-10 items-center justify-center rounded-xl bg-muted text-foreground">
                      {renderCardIcon(card.icon)}
                    </div>
                    <Badge variant={hasConnectedChannel ? "outline" : "secondary"} className={hasConnectedChannel ? "border-border bg-muted text-success" : ""}>
                      {hasConnectedChannel ? "Canal Ativo" : "Sem Canal Ativo"}
                    </Badge>
                  </div>
                  <CardTitle className="text-base pt-2">{card.title}</CardTitle>
                  <CardDescription>{card.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-muted-foreground">
                  {card.steps.map((stepLine) => (
                    <p key={stepLine}>{stepLine}</p>
                  ))}
                  <Button
                    variant="outline"
                    className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold"
                    onClick={() => {
                      addNodeType("action", card.actionTitle, card.actionKey);
                      toast.success("Bloco adicionado ao fluxo.");
                    }}
                  >
                    Inserir Bloco
                  </Button>
                </CardContent>
              </Card>
            ));
          })()}
        </TabsContent>

        <TabsContent value="auto_quote" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Cotação Automática e Carrossel WhatsApp</CardTitle>
              <CardDescription>
                Ative ou personalize o envio automático via WhatsApp quando um cliente solicitar cotação ou se cadastrar em um roteiro.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
                  <div className="space-y-1">
                    <Label htmlFor="aq-enabled" className="text-sm font-medium">Ativar envio automático no novo lead</Label>
                    <p className="text-xs text-muted-foreground">Dispara confirmação ou cotação no WhatsApp assim que o formulário for enviado.</p>
                  </div>
                  <Switch
                    id="aq-enabled"
                    checked={autoQuote.enabled}
                    onCheckedChange={(checked) => setAutoQuote((prev) => ({ ...prev, enabled: checked }))}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
                  <div className="space-y-1">
                    <Label htmlFor="aq-gds" className="text-sm font-medium">Cotar automaticamente via InfoTravel / Wooba</Label>
                    <p className="text-xs text-muted-foreground">Consulta tarifas reais quando o cliente informar destino e datas e houver credencial ativa.</p>
                  </div>
                  <Switch
                    id="aq-gds"
                    checked={autoQuote.autoQuoteGds}
                    onCheckedChange={(checked) => setAutoQuote((prev) => ({ ...prev, autoQuoteGds: checked }))}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
                  <div className="space-y-1">
                    <Label htmlFor="aq-carousel" className="text-sm font-medium">Enviar carrossel com imagens do pacote</Label>
                    <p className="text-xs text-muted-foreground">Usa as imagens do roteiro geradas no Builder/Editor para montar os cards no WhatsApp.</p>
                  </div>
                  <Switch
                    id="aq-carousel"
                    checked={autoQuote.sendCarousel}
                    onCheckedChange={(checked) => setAutoQuote((prev) => ({ ...prev, sendCarousel: checked }))}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
                  <div className="space-y-1">
                    <Label htmlFor="aq-web" className="text-sm font-medium">Gerar página web da proposta</Label>
                    <p className="text-xs text-muted-foreground">Cria link interativo (/proposta/:token) para visualização e aprovação online.</p>
                  </div>
                  <Switch
                    id="aq-web"
                    checked={autoQuote.sendWebProposalLink}
                    onCheckedChange={(checked) => setAutoQuote((prev) => ({ ...prev, sendWebProposalLink: checked }))}
                  />
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="aq-template">Template Base</Label>
                  <Select
                    value={autoQuote.templateShortcut}
                    onValueChange={(value) => {
                      const preset = nicheCatalog.templates.find((t) => t.shortcut === value);
                      setAutoQuote((prev) => ({
                        ...prev,
                        templateShortcut: value,
                        customMessage: prev.customMessage || preset?.body || "",
                      }));
                    }}
                  >
                    <SelectTrigger id="aq-template" className="h-11 min-h-11">
                      <SelectValue placeholder="Selecione um template" />
                    </SelectTrigger>
                    <SelectContent>
                      {nicheCatalog.templates.map((tpl) => (
                        <SelectItem key={tpl.shortcut} value={tpl.shortcut}>
                          {tpl.header} ({tpl.shortcut})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Variáveis disponíveis</Label>
                  <p className="rounded-lg border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
                    {nicheCatalog.flowVariablesHint}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="aq-message">Mensagem Personalizada (opcional)</Label>
                <Textarea
                  id="aq-message"
                  rows={4}
                  value={autoQuote.customMessage}
                  onChange={(e) => setAutoQuote((prev) => ({ ...prev, customMessage: e.target.value }))}
                  placeholder={nicheCatalog.templates.find((t) => t.shortcut === autoQuote.templateShortcut)?.body || ""}
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  disabled={savingAutoQuote}
                  className="h-11 min-h-11 rounded-lg px-6"
                  onClick={async () => {
                    setSavingAutoQuote(true);
                    try {
                      const saved = await updateAgencyWhatsAppAutoQuoteSettings({ data: autoQuote });
                      setAutoQuote(saved);
                      toast.success("Configuração de auto-cotação salva.");
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Erro ao salvar configuração.");
                    } finally {
                      setSavingAutoQuote(false);
                    }
                  }}
                >
                  {savingAutoQuote ? <Loader2 className="mr-2 size-4 animate-spin motion-reduce:animate-none" /> : <Save className="mr-2 size-4" />}
                  Salvar Configuração
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* REG-17: Prospecção CSV WhatsApp */}
        <TabsContent value="prospeccao_csv" className="mt-4">
          <ProspectingCsvCampaignPanel storeId={data?.store?.id} instances={instances} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
