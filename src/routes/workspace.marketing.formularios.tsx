/**
 * workspace.marketing.formularios.tsx — Central de Formulários de Captura, Landing Pages e CRM de Leads
 * Padrão BigTech Clean / Apple HIG | 100% Supabase Real | Zero Mocks
 */

import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Download, Plus } from "lucide-react";
import { PageHeader } from "@/components/commerce/page-header";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/design-system/components";
import {
  listStoreLeadForms,
  getLeadFormDetail,
  upsertLeadForm,
  deleteLeadForm,
  listLeadSubmissions,
  updateLeadSubmissionStatus,
  getLeadFormsKpis,
  type LeadFormDTO,
  type LeadFormSubmissionDTO,
} from "@/services/lead-forms.functions";
import { getStoreSettings } from "@/services/store.functions";
import { WorkspaceEntityFormBindingsPanel } from "@/components/leads/workspace-entity-form-bindings-panel";
import { LeadFormsListTab } from "@/features/lead-forms/components/lead-forms-list-tab";
import {
  LeadFormBuilder,
  type LeadFormBuilderState,
} from "@/features/lead-forms/components/lead-form-builder";
import { LeadSubmissionsInboxTab } from "@/features/lead-forms/components/lead-submissions-inbox-tab";
import { getPresetByNiche } from "@/features/lead-forms/presets";
import { DEFAULT_CONSENT_CONFIG, DEFAULT_META_SYNC_CONFIG, DEFAULT_ROUTING_CONFIG } from "@/features/lead-forms/schemas";
import {
  createClientId,
  type LeadFormTabId,
  type LeadFormsKpisDTO,
} from "@/features/lead-forms/types";

const EMPTY_KPIS: LeadFormsKpisDTO = {
  totalForms: 0,
  activeForms: 0,
  totalViews: 0,
  totalSubmissions: 0,
  conversionRate: 0,
  newLeadsCount: 0,
  contactedCount: 0,
  qualifiedCount: 0,
  wonCount: 0,
  lostCount: 0,
};

function createInitialBuilderState(defaultPhone = ""): LeadFormBuilderState {
  const preset = getPresetByNiche("turismo");
  return {
    id: null,
    title: "",
    slug: "",
    description: "",
    headline: preset.headline,
    subheadline: preset.subheadline,
    niche: preset.niche,
    status: "active",
    themeColor: "primary",
    coverImageUrl: "",
    backgroundImageUrl: "",
    submitButtonText: preset.submitButtonText,
    afterSubmitAction: preset.afterSubmitAction,
    routingTarget: preset.routingTarget,
    whatsappPhone: defaultPhone,
    whatsappTemplate: preset.whatsappTemplate,
    successMessage: preset.successMessage,
    redirectUrl: "",
    triggerMode: "button_click",
    scrollTriggerPct: 50,
    quickSignupEnabled: true,
    displayMode: "step_wizard",
    sectionsConfig: [],
    routingConfig: { ...DEFAULT_ROUTING_CONFIG },
    submissionIntentMode: "more_volume",
    consentConfig: { ...DEFAULT_CONSENT_CONFIG },
    metaSyncConfig: { ...DEFAULT_META_SYNC_CONFIG },
    isTemplate: false,
    templateCategory: "",
    fields: preset.buildFields(),
  };
}

export const Route = createFileRoute("/workspace/marketing/formularios")({
  head: () => ({ meta: [{ title: "Formulários de Captura e CRM de Leads | Workspace" }] }),
  loader: async () => {
    try {
      const [forms, kpis, store] = await Promise.all([
        listStoreLeadForms().catch(() => []),
        getLeadFormsKpis().catch(() => EMPTY_KPIS),
        getStoreSettings().catch(() => null),
      ]);
      const submissionsRes = await listLeadSubmissions({ data: { crmStatus: "all", limit: 100 } }).catch(() => ({
        submissions: [],
        total: 0,
      }));

      return {
        forms: forms as LeadFormDTO[],
        kpis: kpis as LeadFormsKpisDTO,
        store,
        submissions: submissionsRes.submissions as LeadFormSubmissionDTO[],
      };
    } catch (err) {
      console.error("[loader:workspace.marketing.formularios] Erro no loader:", err);
      return {
        forms: [] as LeadFormDTO[],
        kpis: EMPTY_KPIS,
        store: null,
        submissions: [] as LeadFormSubmissionDTO[],
      };
    }
  },
  component: WorkspaceLeadFormsPage,
});


function WorkspaceLeadFormsPage() {
  const router = useRouter();
  const {
    forms: initialForms,
    kpis: initialKpis,
    store,
    submissions: initialSubmissions,
  } = Route.useLoaderData();

  const [activeTab, setActiveTab] = useState<LeadFormTabId>("formularios");
  const [forms, setForms] = useState<LeadFormDTO[]>(initialForms);
  const [submissions, setSubmissions] = useState<LeadFormSubmissionDTO[]>(initialSubmissions);
  const [kpis, setKpis] = useState<LeadFormsKpisDTO>(initialKpis);
  const [builderState, setBuilderState] = useState<LeadFormBuilderState>(() =>
    createInitialBuilderState(store?.phone || ""),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [loadingEditId, setLoadingEditId] = useState<string | null>(null);

  const refreshData = async () => {
    try {
      const [newForms, newKpis, subsRes] = await Promise.all([
        listStoreLeadForms(),
        getLeadFormsKpis(),
        listLeadSubmissions({ data: { crmStatus: "all", limit: 100 } }),
      ]);
      setForms(newForms as LeadFormDTO[]);
      setKpis(newKpis as LeadFormsKpisDTO);
      setSubmissions(subsRes.submissions as LeadFormSubmissionDTO[]);
      router.invalidate();
    } catch (err) {
      console.error("[workspace.marketing.formularios] Erro ao atualizar dados:", err);
    }
  };

  const handleOpenNewForm = () => {
    setBuilderState(createInitialBuilderState(store?.phone || ""));
    setActiveTab("builder");
  };

  // BUG-01 fix: busca o detalhe completo no servidor antes de abrir o editor
  const handleEditForm = async (formId: string) => {
    setLoadingEditId(formId);
    try {
      const detail = await getLeadFormDetail({ data: { formId } });
      setBuilderState({
        id: detail.id,
        title: detail.title,
        slug: detail.slug,
        description: detail.description || "",
        headline: detail.headline || "",
        subheadline: detail.subheadline || "",
        niche: detail.niche_id || "geral",
        status: detail.status || "active",
        themeColor: detail.theme_color || "primary",
        coverImageUrl: detail.cover_image_url || "",
        backgroundImageUrl: detail.background_image_url || "",
        submitButtonText: detail.submit_button_text || "Enviar Solicitação",
        afterSubmitAction: detail.after_submit_action || "start_sdr_chat",
        routingTarget: detail.routing_target || "crm_lead",
        whatsappPhone: detail.whatsapp_target_phone || store?.phone || "",
        whatsappTemplate: detail.whatsapp_message_template || "",
        successMessage:
          detail.success_message ||
          "Recebemos seus dados! Nossa equipe entrará em contato em instantes.",
        redirectUrl: detail.redirect_url || "",
        triggerMode: detail.trigger_mode || "button_click",
        scrollTriggerPct: detail.scroll_trigger_pct ?? 50,
        quickSignupEnabled: detail.quick_signup_enabled ?? true,
        displayMode: (detail as any).display_mode || "step_wizard",
        sectionsConfig: Array.isArray((detail as any).sections_config) ? (detail as any).sections_config : [],
        routingConfig: (detail as any).routing_config || { ...DEFAULT_ROUTING_CONFIG },
        submissionIntentMode: (detail as any).submission_intent_mode || "more_volume",
        consentConfig: (detail as any).consent_config || { ...DEFAULT_CONSENT_CONFIG },
        metaSyncConfig: (detail as any).meta_sync_config || { ...DEFAULT_META_SYNC_CONFIG },
        isTemplate: Boolean((detail as any).is_template),
        templateCategory: (detail as any).template_category || "",
        fields: (detail.fields || []).map((f) => ({
          clientId: createClientId("fld"),
          id: f.id,
          field_key: f.field_key,
          field_type: f.field_type,
          label: f.label,
          placeholder: f.placeholder || "",
          helper_text: f.helper_text || "",
          is_required: Boolean(f.is_required),
          step_index: f.step_index || 1,
          skip_to_step: f.skip_to_step ?? null,
          options: (f.options || []).map((opt) => ({
            clientId: createClientId("opt"),
            label: opt.label,
            value: opt.value,
            skip_to_step: opt.skip_to_step ?? null,
            submit_on_select: Boolean(opt.submit_on_select),
          })),
        })),
      });
      setActiveTab("builder");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao carregar dados do formulário");
    } finally {
      setLoadingEditId(null);
    }
  };

  const handleApplyPreset = (niche: string) => {
    const preset = getPresetByNiche(niche);
    setBuilderState((prev) => ({
      ...prev,
      niche: preset.niche,
      title: prev.id ? prev.title : preset.title,
      headline: preset.headline,
      subheadline: preset.subheadline,
      submitButtonText: preset.submitButtonText,
      afterSubmitAction: preset.afterSubmitAction,
      routingTarget: preset.routingTarget,
      whatsappTemplate: preset.whatsappTemplate,
      successMessage: preset.successMessage,
      fields: preset.buildFields(),
    }));
    toast.success(`Modelo de ${preset.label} aplicado!`);
  };

  const handleSaveForm = async () => {
    if (!builderState.title.trim()) {
      toast.error("Informe o título do formulário");
      return;
    }

    setIsSaving(true);
    try {
      await upsertLeadForm({
        data: {
          id: builderState.id || undefined,
          title: builderState.title.trim(),
          slug: builderState.slug.trim() || undefined,
          description: builderState.description.trim() || null,
          headline: builderState.headline.trim() || null,
          subheadline: builderState.subheadline.trim() || null,
          niche_id: builderState.niche,
          status: builderState.status,
          theme_color: builderState.themeColor || "primary",
          cover_image_url: builderState.coverImageUrl.trim() || null,
          background_image_url: builderState.backgroundImageUrl.trim() || null,
          submit_button_text: builderState.submitButtonText.trim() || "Enviar Solicitação",
          after_submit_action: builderState.afterSubmitAction,
          routing_target: builderState.routingTarget,
          whatsapp_target_phone: builderState.whatsappPhone.trim() || null,
          whatsapp_message_template: builderState.whatsappTemplate.trim() || null,
          success_message: builderState.successMessage.trim() || null,
          redirect_url: builderState.redirectUrl.trim() || null,
          trigger_mode: builderState.triggerMode,
          scroll_trigger_pct: builderState.scrollTriggerPct,
          quick_signup_enabled: builderState.quickSignupEnabled,
          display_mode: builderState.displayMode,
          sections_config: builderState.sectionsConfig,
          routing_config: builderState.routingConfig,
          submission_intent_mode: builderState.submissionIntentMode,
          consent_config: builderState.consentConfig,
          meta_sync_config: builderState.metaSyncConfig,
          is_template: builderState.isTemplate,
          template_category: builderState.templateCategory.trim() || null,
          fields: builderState.fields.map((f, idx) => ({
            id: f.id,
            field_key: f.field_key.trim(),
            field_type: f.field_type,
            label: f.label.trim(),
            placeholder: f.placeholder?.trim() || null,
            helper_text: f.helper_text?.trim() || null,
            is_required: f.is_required,
            sort_order: idx,
            step_index: f.step_index || 1,
            skip_to_step: f.skip_to_step ?? null,
            options: f.options.map((o) => ({
              label: o.label,
              value: o.value,
              skip_to_step: o.skip_to_step ?? null,
              submit_on_select: Boolean(o.submit_on_select),
            })),
          })),
        },
      });

      toast.success(
        builderState.id
          ? "Formulário atualizado com sucesso!"
          : "Formulário criado com sucesso!",
      );
      await refreshData();
      setActiveTab("formularios");
    } catch (err: any) {
      console.error("[workspace.marketing.formularios] Erro ao salvar formulário:", err);
      toast.error(err?.message || "Erro ao salvar formulário");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteForm = async (formId: string) => {
    try {
      await deleteLeadForm({ data: { formId } });
      toast.success("Formulário removido!");
      await refreshData();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao excluir formulário");
    }
  };

  const handleCopyLink = (slug: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    navigator.clipboard.writeText(`${origin}/f/${slug}`);
    toast.success("Link da Landing Page copiado!");
  };

  const handleStatusChange = async (
    submissionId: string,
    newStatus: LeadFormSubmissionDTO["crm_status"],
    operatorNotes?: string | null,
  ) => {
    try {
      await updateLeadSubmissionStatus({
        data: {
          submissionId,
          crmStatus: newStatus,
          ...(operatorNotes !== undefined ? { operatorNotes } : {}),
        },
      });
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === submissionId
            ? {
                ...s,
                crm_status: newStatus,
                ...(operatorNotes !== undefined ? { operator_notes: operatorNotes } : {}),
              }
            : s,
        ),
      );
      toast.success(operatorNotes !== undefined ? "Nota salva!" : "Status atualizado!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar lead");
    }
  };

  const handleExportCsv = () => {
    if (submissions.length === 0) {
      toast.error("Nenhum lead para exportar");
      return;
    }

    const escapeCsv = (val: unknown) =>
      `"${String(val ?? "").replace(/"/g, '""')}"`;

    const headers = [
      "Data",
      "Nome",
      "WhatsApp",
      "E-mail",
      "Formulário",
      "Status CRM",
      "Origem UTM",
      "Novo Usuário",
    ];
    const rows = submissions.map((s) => [
      escapeCsv(new Date(s.created_at).toLocaleDateString("pt-BR")),
      escapeCsv(s.contact_name),
      escapeCsv(s.contact_phone),
      escapeCsv(s.contact_email || ""),
      escapeCsv(s.form?.title || ""),
      escapeCsv(s.crm_status),
      escapeCsv(s.utm_source || "direto"),
      escapeCsv(s.is_new_registered_user ? "Sim" : "Não"),
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `leads_waesy_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("CSV exportado com sucesso!");
  };

  return (
    <div className="w-full space-y-6 pb-12">
      {/* BUG-02 & BUG-03 fix: usar actions={...} e remover WorkspaceEntityFormBindingsPanel duplicado */}
      <PageHeader
        eyebrow="Marketing"
        title="Formulários de Leads"
        actions={
          <div className="flex items-center gap-2">
            {activeTab === "crm" && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                className="rounded-lg h-11 min-h-11 sm:h-9 sm:min-h-0 gap-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <Download className="w-4 h-4" />
                <span>Exportar CSV</span>
              </Button>
            )}
            <Button
              size="sm"
              onClick={handleOpenNewForm}
              className="rounded-lg h-11 min-h-11 sm:h-9 sm:min-h-0 gap-2 bg-primary text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Plus className="w-4 h-4" />
              <span>Criar Formulário</span>
            </Button>
          </div>
        }
      />

      {/* KPI Strip (BUG-05 fix: exibe activeForms real) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-card border border-border/60">
          <span className="text-xs text-muted-foreground">Formulários Ativos</span>
          <div className="text-2xl font-bold tabular-nums tracking-tight text-foreground mt-1">
            {kpis.activeForms}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-card border border-border/60">
          <span className="text-xs text-muted-foreground">Visualizações Totais</span>
          <div className="text-2xl font-bold tabular-nums tracking-tight text-foreground mt-1">
            {kpis.totalViews}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-card border border-border/60">
          <span className="text-xs text-muted-foreground">Leads Capturados</span>
          <div className="text-2xl font-bold tabular-nums tracking-tight text-primary mt-1">
            {kpis.totalSubmissions}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-card border border-border/60">
          <span className="text-xs text-muted-foreground">Taxa de Conversão</span>
          <div className="text-2xl font-bold tabular-nums tracking-tight text-emerald-700 mt-1">
            {kpis.conversionRate}%
          </div>
        </div>
      </div>

      {/* Navegação de Abas Unificadas */}
      <div className="overflow-x-auto pb-1"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
        <SegmentedControl
          size="default"
          value={activeTab}
          onChange={(val) => setActiveTab(val as LeadFormTabId)}
          options={[
            { id: "formularios", label: `Formulários (${forms.length})` },
            {
              id: "builder",
              label: builderState.id ? "Editar Formulário" : "Novo Formulário",
            },
            { id: "vinculos", label: "Vínculos em Páginas" },
            {
              id: "crm",
              label:
                kpis.newLeadsCount > 0
                  ? `Caixa de Entrada (${kpis.newLeadsCount})`
                  : "Caixa de Entrada (CRM)",
            },
          ]}
        />
      </div>

      {activeTab === "formularios" && (
        <LeadFormsListTab
          forms={forms}
          loadingEditId={loadingEditId}
          onCreateNew={handleOpenNewForm}
          onEdit={handleEditForm}
          onDelete={handleDeleteForm}
          onCopyLink={handleCopyLink}
        />
      )}

      {activeTab === "builder" && (
        <LeadFormBuilder
          state={builderState}
          storeName={store?.name || null}
          onPatch={(patch) => setBuilderState((prev) => ({ ...prev, ...patch }))}
          onApplyPreset={handleApplyPreset}
          onSave={handleSaveForm}
          onCancel={() => setActiveTab("formularios")}
          isSaving={isSaving}
        />
      )}

      {activeTab === "vinculos" && (
        <WorkspaceEntityFormBindingsPanel
          forms={forms}
          storeId={store?.id || null}
        />
      )}

      {activeTab === "crm" && (
        <LeadSubmissionsInboxTab
          forms={forms}
          submissions={submissions}
          onStatusChange={handleStatusChange}
        />
      )}
    </div>
  );
}
