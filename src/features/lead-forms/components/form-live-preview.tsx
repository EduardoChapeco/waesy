/**
 * form-live-preview.tsx — Preview interativo Desktop / Mobile usando o próprio
 * LeadFormRenderer em modo isPreview (sem gravar no banco nem disparar pixels).
 */

import { useState } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { SegmentedControl } from "@/design-system/components";
import { LeadFormRenderer } from "@/components/leads/lead-form-renderer";
import type { LeadFormDTO, LeadFormFieldDTO } from "@/services/lead-forms.functions";
import type { LeadFormBuilderState } from "./lead-form-builder";

interface FormLivePreviewProps {
  state: LeadFormBuilderState;
  storeName?: string | null;
}

export function FormLivePreview({ state, storeName }: FormLivePreviewProps) {
  const [device, setDevice] = useState<"mobile" | "desktop">("mobile");

  const previewForm: LeadFormDTO = {
    id: state.id || "preview-form",
    store_id: "preview",
    title: state.title || "Novo Formulário",
    slug: state.slug || "preview",
    description: state.description || null,
    niche_id: state.niche,
    theme_color: state.themeColor,
    cover_image_url: state.coverImageUrl || null,
    background_image_url: state.backgroundImageUrl || null,
    headline: state.headline || state.title || "Solicite uma Cotação",
    subheadline: state.subheadline || null,
    submit_button_text: state.submitButtonText || "Enviar Solicitação",
    after_submit_action: state.afterSubmitAction,
    whatsapp_target_phone: state.whatsappPhone || null,
    whatsapp_message_template: state.whatsappTemplate || null,
    success_message: state.successMessage || null,
    redirect_url: state.redirectUrl || null,
    trigger_mode: state.triggerMode,
    scroll_trigger_pct: state.scrollTriggerPct,
    quick_signup_enabled: state.quickSignupEnabled,
    routing_target: state.routingTarget,
    status: state.status,
    views_count: 0,
    submissions_count: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    display_mode: state.displayMode,
    sections_config: state.sectionsConfig,
    submission_intent_mode: state.submissionIntentMode,
    consent_config: state.consentConfig,
  } as LeadFormDTO;

  const previewFields: LeadFormFieldDTO[] = state.fields.map((f, idx) => ({
    id: f.id || f.clientId,
    form_id: previewForm.id,
    field_key: f.field_key,
    field_type: f.field_type,
    label: f.label || "Pergunta",
    placeholder: f.placeholder || null,
    helper_text: f.helper_text || null,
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
    media_url: f.media_url || null,
    media_type: f.media_type || null,
    visibility_rules: f.visibility_rules || [],
  }));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">
          Preview ao Vivo
        </span>
        <SegmentedControl
          size="sm"
          value={device}
          onChange={(val) => setDevice(val as "mobile" | "desktop")}
          options={[
            { id: "mobile", label: "Mobile", icon: <Smartphone className="w-3.5 h-3.5" /> },
            { id: "desktop", label: "Desktop", icon: <Monitor className="w-3.5 h-3.5" /> },
          ]}
        />
      </div>

      <div className="p-4 rounded-xl bg-muted/30 flex justify-center">
        <div
          className={`w-full bg-background rounded-2xl border border-border/60 p-4 sm:p-5 space-y-4 transition-all ${
            device === "mobile" ? "max-w-sm" : "max-w-2xl"
          }`}
        >
          <div className="text-xs font-semibold text-muted-foreground pb-2 border-b border-border/40">
            {storeName || "Sua Empresa"} • Visualização
          </div>

          {state.coverImageUrl && (
            <div className="w-full aspect-21/9 rounded-lg overflow-hidden bg-muted/40">
              <img
                src={state.coverImageUrl}
                alt="Capa do formulário"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="space-y-1">
            <h4 className="text-lg font-bold tracking-tight text-foreground break-words">
              {state.headline || state.title || "Título do Formulário"}
            </h4>
            {state.subheadline && (
              <p className="text-xs text-muted-foreground leading-relaxed break-words">
                {state.subheadline}
              </p>
            )}
          </div>

          <LeadFormRenderer
            form={previewForm}
            fields={previewFields}
            isStandalone={true}
            isPreview={true}
          />
        </div>
      </div>
    </div>
  );
}
