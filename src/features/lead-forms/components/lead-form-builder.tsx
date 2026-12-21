/**
 * lead-form-builder.tsx — Construtor modular dividido em 4 painéis lógicos
 * (Geral & Visual, Campos & Fluxo, Automação & Destino, Gatilhos & Publicação)
 */

import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MediaUploader } from "@/components/ui/media-uploader";
import { SegmentedControl } from "@/design-system/components";
import { LEAD_FORM_PRESETS } from "../presets";
import type {
  BuilderFieldDraft,
  LeadFormAfterSubmitAction,
  LeadFormRoutingTarget,
  LeadFormStatus,
  LeadFormTriggerMode,
} from "../types";
import {
  DEFAULT_CONSENT_CONFIG,
  DEFAULT_META_SYNC_CONFIG,
  DEFAULT_ROUTING_CONFIG,
  type ConsentConfig,
  type DisplayMode,
  type FormSectionConfig,
  type MetaSyncConfig,
  type RoutingConfig,
  type SubmissionIntentMode,
} from "../schemas";
import { LeadFormFieldsEditor } from "./lead-form-fields-editor";
import { LeadFormAutomationPanel } from "./lead-form-automation-panel";
import { FormRoutingPanel } from "./form-routing-panel";
import { FormMetaAdsPanel } from "./form-meta-ads-panel";
import { FormLivePreview } from "./form-live-preview";

type BuilderSectionId = "geral" | "campos" | "roteamento" | "meta" | "gatilhos" | "preview";

export interface LeadFormBuilderState {
  id: string | null;
  title: string;
  slug: string;
  description: string;
  headline: string;
  subheadline: string;
  niche: string;
  status: LeadFormStatus;
  themeColor: string;
  coverImageUrl: string;
  backgroundImageUrl: string;
  submitButtonText: string;
  afterSubmitAction: LeadFormAfterSubmitAction;
  routingTarget: LeadFormRoutingTarget;
  whatsappPhone: string;
  whatsappTemplate: string;
  successMessage: string;
  redirectUrl: string;
  triggerMode: LeadFormTriggerMode;
  scrollTriggerPct: number;
  quickSignupEnabled: boolean;
  displayMode: DisplayMode;
  sectionsConfig: FormSectionConfig[];
  routingConfig: RoutingConfig;
  submissionIntentMode: SubmissionIntentMode;
  consentConfig: ConsentConfig;
  metaSyncConfig: MetaSyncConfig;
  isTemplate: boolean;
  templateCategory: string;
  fields: BuilderFieldDraft[];
}

interface LeadFormBuilderProps {
  state: LeadFormBuilderState;
  storeName?: string | null;
  onPatch: (patch: Partial<LeadFormBuilderState>) => void;
  onApplyPreset: (niche: string) => void;
  onSave: () => void;
  onCancel: () => void;
  isSaving: boolean;
}

export function LeadFormBuilder({
  state,
  storeName,
  onPatch,
  onApplyPreset,
  onSave,
  onCancel,
  isSaving,
}: LeadFormBuilderProps) {
  const [section, setSection] = useState<BuilderSectionId>("geral");

  return (
    <div className="bg-card rounded-xl border border-border/60 p-4 sm:p-6 space-y-6">
      {/* Cabeçalho do Builder + Modelos */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border/40">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            {state.id ? "Editar Formulário" : "Novo Formulário de Captura"}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {state.fields.length} campo(s) configurado(s) • Status: {state.status === "active" ? "Ativo" : state.status === "paused" ? "Pausado" : "Arquivado"}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground">Modelos:</span>
          {LEAD_FORM_PRESETS.map((preset) => (
            <Button
              key={preset.niche}
              type="button"
              variant={state.niche === preset.niche ? "secondary" : "outline"}
              size="sm"
              onClick={() => onApplyPreset(preset.niche)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {preset.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Sub-abas lógicas do Form Studio */}
      <div className="overflow-x-auto pb-1">
        <SegmentedControl
          size="sm"
          value={section}
          onChange={(val) => setSection(val as BuilderSectionId)}
          options={[
            { id: "geral", label: "Geral & Visual" },
            { id: "campos", label: `Campos (${state.fields.length})` },
            { id: "roteamento", label: "Destinos & Automação" },
            { id: "meta", label: "Meta Ads & LGPD" },
            { id: "gatilhos", label: "Gatilhos & URL" },
            { id: "preview", label: "Preview ao Vivo" },
          ]}
        />
      </div>

      {/* Painel 1: Geral & Visual */}
      {section === "geral" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="builder-title" className="text-xs font-medium">
                Título Interno do Formulário
              </Label>
              <Input
                id="builder-title"
                value={state.title}
                onChange={(e) => onPatch({ title: e.target.value })}
                placeholder="Ex: Cotação Viagem Cancun 2026"
                className="h-11 min-h-11 rounded-lg text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="builder-headline" className="text-xs font-medium">
                Headline da Landing Page (Título Público)
              </Label>
              <Input
                id="builder-headline"
                value={state.headline}
                onChange={(e) => onPatch({ headline: e.target.value })}
                placeholder="Ex: Solicite sua Cotação Exclusiva"
                className="h-11 min-h-11 rounded-lg text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="builder-subheadline" className="text-xs font-medium">
                Subheadline / Descrição Pública
              </Label>
              <Textarea
                id="builder-subheadline"
                value={state.subheadline}
                onChange={(e) => onPatch({ subheadline: e.target.value })}
                placeholder="Ex: Preencha as informações para receber o melhor roteiro."
                className="rounded-lg text-sm min-h-20 resize-none"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="builder-description" className="text-xs font-medium">
                Descrição Interna (opcional)
              </Label>
              <Textarea
                id="builder-description"
                value={state.description}
                onChange={(e) => onPatch({ description: e.target.value })}
                placeholder="Notas internas sobre o objetivo desta campanha."
                className="rounded-lg text-sm min-h-16 resize-none"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="builder-submit-text" className="text-xs font-medium">
                Texto do Botão de Envio
              </Label>
              <Input
                id="builder-submit-text"
                value={state.submitButtonText}
                onChange={(e) => onPatch({ submitButtonText: e.target.value })}
                placeholder="Ex: Receber Proposta Grátis"
                className="h-11 min-h-11 rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <Label className="text-xs font-semibold text-foreground mb-1 block">
                Imagem de Capa (Banner da Landing Page)
              </Label>
              <p className="text-xs text-muted-foreground mb-2">
                Upload via bucket de mídia. Cole com Ctrl+V ou selecione um arquivo.
              </p>
              <MediaUploader
                value={state.coverImageUrl ? [state.coverImageUrl] : []}
                onChange={(urls) => onPatch({ coverImageUrl: urls[0] || "" })}
                maxFiles={1}
                bucket="post-media"
                folder="forms"
                aspect={21 / 9}
                cropShape="rect"
                className="max-w-md"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold text-foreground mb-1 block">
                Imagem de Fundo (Opcional)
              </Label>
              <p className="text-xs text-muted-foreground mb-2">
                Fundo sutil com contraste protegido na Landing Page pública.
              </p>
              <MediaUploader
                value={state.backgroundImageUrl ? [state.backgroundImageUrl] : []}
                onChange={(urls) => onPatch({ backgroundImageUrl: urls[0] || "" })}
                maxFiles={1}
                bucket="post-media"
                folder="forms"
                aspect={16 / 9}
                cropShape="rect"
                className="max-w-md"
              />
            </div>
          </div>
        </div>
      )}

      {/* Painel 2: Campos & Fluxo */}
      {section === "campos" && (
        <LeadFormFieldsEditor
          fields={state.fields}
          onChange={(fields) => onPatch({ fields })}
        />
      )}

      {/* Painel 3: Multi-Roteamento & Automação Pós-Envio */}
      {section === "roteamento" && (
        <div className="space-y-8">
          <FormRoutingPanel
            routing={state.routingConfig || DEFAULT_ROUTING_CONFIG}
            onChange={(routingConfig) => onPatch({ routingConfig })}
          />
          <div className="pt-6 border-t border-border/40">
            <LeadFormAutomationPanel
              routingTarget={state.routingTarget}
              onRoutingTargetChange={(routingTarget) => onPatch({ routingTarget })}
              afterSubmitAction={state.afterSubmitAction}
              onAfterSubmitActionChange={(afterSubmitAction) => onPatch({ afterSubmitAction })}
              whatsappPhone={state.whatsappPhone}
              onWhatsappPhoneChange={(whatsappPhone) => onPatch({ whatsappPhone })}
              whatsappTemplate={state.whatsappTemplate}
              onWhatsappTemplateChange={(whatsappTemplate) => onPatch({ whatsappTemplate })}
              successMessage={state.successMessage}
              onSuccessMessageChange={(successMessage) => onPatch({ successMessage })}
              redirectUrl={state.redirectUrl}
              onRedirectUrlChange={(redirectUrl) => onPatch({ redirectUrl })}
            />
          </div>
        </div>
      )}

      {/* Painel 4: Meta Instant Forms, LGPD & Template */}
      {section === "meta" && (
        <FormMetaAdsPanel
          displayMode={state.displayMode || "step_wizard"}
          onDisplayModeChange={(displayMode) => onPatch({ displayMode })}
          intentMode={state.submissionIntentMode || "more_volume"}
          onIntentModeChange={(submissionIntentMode) => onPatch({ submissionIntentMode })}
          consent={state.consentConfig || DEFAULT_CONSENT_CONFIG}
          onConsentChange={(consentConfig) => onPatch({ consentConfig })}
          metaSync={state.metaSyncConfig || DEFAULT_META_SYNC_CONFIG}
          onMetaSyncChange={(metaSyncConfig) => onPatch({ metaSyncConfig })}
          isTemplate={Boolean(state.isTemplate)}
          onIsTemplateChange={(isTemplate) => onPatch({ isTemplate })}
          templateCategory={state.templateCategory || ""}
          onTemplateCategoryChange={(templateCategory) => onPatch({ templateCategory })}
        />
      )}

      {/* Painel 5: Preview ao Vivo */}
      {section === "preview" && (
        <FormLivePreview state={state} storeName={storeName} />
      )}

      {/* Painel 4: Gatilhos & Publicação */}
      {section === "gatilhos" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl">
          <div className="space-y-1">
            <Label htmlFor="builder-slug" className="text-xs font-medium">
              Slug da URL Pública (/f/...)
            </Label>
            <Input
              id="builder-slug"
              value={state.slug}
              onChange={(e) =>
                onPatch({
                  slug: e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9-]+/g, "-")
                    .replace(/^-+|-+$/g, ""),
                })
              }
              placeholder="gerado-automaticamente"
              className="h-11 min-h-11 rounded-lg text-sm font-mono"
            />
            <p className="text-xs text-muted-foreground">
              Deixe em branco para gerar automaticamente a partir do título.
            </p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="builder-status" className="text-xs font-medium">
              Status de Publicação
            </Label>
            <select
              id="builder-status"
              value={state.status}
              onChange={(e) => onPatch({ status: e.target.value as LeadFormStatus })}
              className="w-full h-11 min-h-11 px-3 rounded-lg border border-input bg-background text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="active">Ativo (recebendo leads)</option>
              <option value="paused">Pausado (indisponível)</option>
              <option value="archived">Arquivado</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="builder-trigger-mode" className="text-xs font-medium">
              Modo de Abertura (Gatilho)
            </Label>
            <select
              id="builder-trigger-mode"
              value={state.triggerMode}
              onChange={(e) => onPatch({ triggerMode: e.target.value as LeadFormTriggerMode })}
              className="w-full h-11 min-h-11 px-3 rounded-lg border border-input bg-background text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="button_click">Clique em botão</option>
              <option value="scroll_50">Ao rolar a página</option>
              <option value="exit_intent">Intenção de saída</option>
              <option value="bottom_bar">Barra fixa inferior</option>
            </select>
          </div>

          {state.triggerMode === "scroll_50" && (
            <div className="space-y-1">
              <Label htmlFor="builder-scroll-pct" className="text-xs font-medium">
                Percentual de Rolagem (%)
              </Label>
              <Input
                id="builder-scroll-pct"
                type="number"
                min={10}
                max={95}
                value={state.scrollTriggerPct}
                onChange={(e) =>
                  onPatch({ scrollTriggerPct: Math.min(95, Math.max(10, Number(e.target.value) || 50)) })
                }
                className="h-11 min-h-11 rounded-lg text-sm"
              />
            </div>
          )}

          <label className="md:col-span-2 flex items-center gap-3 min-h-11 p-3 rounded-lg bg-muted/30 cursor-pointer">
            <input
              type="checkbox"
              checked={state.quickSignupEnabled}
              onChange={(e) => onPatch({ quickSignupEnabled: e.target.checked })}
              className="size-4 accent-primary rounded"
            />
            <div>
              <span className="text-xs font-semibold text-foreground block">
                Registro rápido sem fricção
              </span>
              <span className="text-xs text-muted-foreground">
                Cria vínculo provisório com o perfil do visitante ao enviar o formulário.
              </span>
            </div>
          </label>
        </div>
      )}

      {/* Rodapé de Ações */}
      <div className="flex items-center justify-end gap-3 pt-4 border-t border-border/40">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          className="rounded-lg h-11 min-h-11 px-5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Cancelar
        </Button>
        <Button
          type="button"
          disabled={isSaving}
          onClick={onSave}
          className="rounded-lg h-11 min-h-11 px-6 bg-primary text-primary-foreground font-medium gap-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {isSaving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" />
              <span>Salvando...</span>
            </>
          ) : (
            <>
              <Check className="w-4 h-4" />
              <span>Salvar Formulário</span>
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
