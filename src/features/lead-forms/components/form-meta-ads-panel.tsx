/**
 * form-meta-ads-panel.tsx — Paridade com Meta Instant Forms (Intenção, Consentimento LGPD,
 * Sincronização Meta Lead Ads e Eventos CAPI).
 */

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  ConsentConfig,
  DisplayMode,
  MetaSyncConfig,
  SubmissionIntentMode,
} from "../schemas";

interface FormMetaAdsPanelProps {
  displayMode: DisplayMode;
  onDisplayModeChange: (val: DisplayMode) => void;
  intentMode: SubmissionIntentMode;
  onIntentModeChange: (val: SubmissionIntentMode) => void;
  consent: ConsentConfig;
  onConsentChange: (next: ConsentConfig) => void;
  metaSync: MetaSyncConfig;
  onMetaSyncChange: (next: MetaSyncConfig) => void;
  isTemplate: boolean;
  onIsTemplateChange: (val: boolean) => void;
  templateCategory: string;
  onTemplateCategoryChange: (val: string) => void;
}

export function FormMetaAdsPanel({
  displayMode,
  onDisplayModeChange,
  intentMode,
  onIntentModeChange,
  consent,
  onConsentChange,
  metaSync,
  onMetaSyncChange,
  isTemplate,
  onIsTemplateChange,
  templateCategory,
  onTemplateCategoryChange,
}: FormMetaAdsPanelProps) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="builder-display-mode" className="text-xs font-semibold text-foreground">
            Modo de Exibição
          </Label>
          <select
            id="builder-display-mode"
            value={displayMode}
            onChange={(e) => onDisplayModeChange(e.target.value as DisplayMode)}
            className="w-full h-11 min-h-11 px-3 rounded-lg border border-input bg-background text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="single_page">Página Única (Estilo Google Forms)</option>
            <option value="step_wizard">Etapas / Assistente (Wizard)</option>
            <option value="conversational">Uma Pergunta por Tela (Alta Conversão)</option>
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="builder-intent-mode" className="text-xs font-semibold text-foreground">
            Modo de Intenção (Meta Instant Forms)
          </Label>
          <select
            id="builder-intent-mode"
            value={intentMode}
            onChange={(e) => onIntentModeChange(e.target.value as SubmissionIntentMode)}
            className="w-full h-11 min-h-11 px-3 rounded-lg border border-input bg-background text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="more_volume">Mais Volume (envio direto em 1 clique)</option>
            <option value="higher_intent">Maior Intenção (tela de revisão antes de enviar)</option>
          </select>
        </div>
      </div>

      {/* Sincronização Meta Lead Ads & CAPI */}
      <div className="p-4 rounded-xl bg-muted/30 space-y-4">
        <div>
          <h4 className="text-xs font-semibold text-foreground">
            Sincronização Meta Lead Ads & CAPI
          </h4>
          <p className="text-xs text-muted-foreground">
            Vincule um formulário instantâneo do Instagram/Facebook para unificar todas as respostas.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Meta Form ID</Label>
            <Input
              value={metaSync.meta_form_id || ""}
              onChange={(e) => onMetaSyncChange({ ...metaSync, meta_form_id: e.target.value || null })}
              placeholder="Ex: 123456789012345"
              className="h-11 sm:h-9 text-xs font-mono rounded-lg bg-background"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Evento de Conversão (CAPI)</Label>
            <select
              value={metaSync.capi_event_name || "Lead"}
              onChange={(e) =>
                onMetaSyncChange({
                  ...metaSync,
                  capi_event_name: e.target.value as MetaSyncConfig["capi_event_name"],
                })
              }
              className="w-full h-11 sm:h-9 px-3 text-xs rounded-lg border border-input bg-background text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <option value="Lead">Lead</option>
              <option value="CompleteRegistration">CompleteRegistration</option>
              <option value="Schedule">Schedule</option>
              <option value="SubmitApplication">SubmitApplication</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Tag automática Meta</Label>
            <Input
              value={metaSync.auto_tag || ""}
              onChange={(e) => onMetaSyncChange({ ...metaSync, auto_tag: e.target.value || null })}
              placeholder="Ex: ig-lead-ads"
              className="h-11 sm:h-9 text-xs rounded-lg bg-background"
            />
          </div>
        </div>

        <label className="flex items-center gap-3 cursor-pointer min-h-11">
          <input
            type="checkbox"
            checked={metaSync.prefill_enabled}
            onChange={(e) => onMetaSyncChange({ ...metaSync, prefill_enabled: e.target.checked })}
            className="size-4 accent-primary rounded"
          />
          <span className="text-xs font-medium text-foreground">
            Ativar autopreenchimento com perfil logado e parâmetros da URL
          </span>
        </label>
      </div>

      {/* Consentimento LGPD */}
      <div className="p-4 rounded-xl bg-muted/30 space-y-3">
        <label className="flex items-center gap-3 cursor-pointer min-h-11">
          <input
            type="checkbox"
            checked={consent.enabled}
            onChange={(e) => onConsentChange({ ...consent, enabled: e.target.checked })}
            className="size-4 accent-primary rounded"
          />
          <div>
            <span className="text-xs font-semibold text-foreground block">
              Exibir termo de consentimento LGPD personalizado
            </span>
            <span className="text-xs text-muted-foreground">
              Registra a versão aceita e data/hora junto à resposta do lead.
            </span>
          </div>
        </label>

        {consent.enabled && (
          <div className="space-y-3 pl-7">
            <Textarea
              value={consent.text}
              onChange={(e) => onConsentChange({ ...consent, text: e.target.value })}
              className="rounded-lg text-xs min-h-16 resize-none bg-background"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Link da Política de Privacidade</Label>
                <Input
                  type="url"
                  value={consent.privacy_url || ""}
                  onChange={(e) =>
                    onConsentChange({ ...consent, privacy_url: e.target.value || null })
                  }
                  placeholder="https://seusite.com.br/privacidade"
                  className="h-11 sm:h-9 text-xs rounded-lg bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Versão do termo</Label>
                <Input
                  value={consent.version}
                  onChange={(e) => onConsentChange({ ...consent, version: e.target.value || "v1" })}
                  className="h-11 sm:h-9 text-xs rounded-lg bg-background font-mono"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Template reutilizável da loja */}
      <div className="p-4 rounded-xl bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <label className="flex items-center gap-3 cursor-pointer min-h-11">
          <input
            type="checkbox"
            checked={isTemplate}
            onChange={(e) => onIsTemplateChange(e.target.checked)}
            className="size-4 accent-primary rounded"
          />
          <div>
            <span className="text-xs font-semibold text-foreground block">
              Salvar como template reutilizável da loja
            </span>
            <span className="text-xs text-muted-foreground">
              Permite clonar este formulário em novas campanhas rapidamente.
            </span>
          </div>
        </label>
        {isTemplate && (
          <Input
            value={templateCategory}
            onChange={(e) => onTemplateCategoryChange(e.target.value)}
            placeholder="Categoria (ex: Captação)"
            className="h-11 sm:h-9 text-xs rounded-lg bg-background max-w-xs"
          />
        )}
      </div>
    </div>
  );
}
