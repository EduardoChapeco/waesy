/**
 * lead-form-automation-panel.tsx — Configuração de destino das respostas e automação pós-envio
 */

import { Bot, CheckCircle2, ExternalLink, Phone } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatPhone } from "@/lib/document-validator";
import type {
  LeadFormAfterSubmitAction,
  LeadFormRoutingTarget,
} from "../types";

interface LeadFormAutomationPanelProps {
  routingTarget: LeadFormRoutingTarget;
  onRoutingTargetChange: (val: LeadFormRoutingTarget) => void;
  afterSubmitAction: LeadFormAfterSubmitAction;
  onAfterSubmitActionChange: (val: LeadFormAfterSubmitAction) => void;
  whatsappPhone: string;
  onWhatsappPhoneChange: (val: string) => void;
  whatsappTemplate: string;
  onWhatsappTemplateChange: (val: string) => void;
  successMessage: string;
  onSuccessMessageChange: (val: string) => void;
  redirectUrl: string;
  onRedirectUrlChange: (val: string) => void;
}

const AFTER_SUBMIT_OPTIONS: Array<{
  id: LeadFormAfterSubmitAction;
  title: string;
  subtitle: string;
  icon: typeof Bot;
}> = [
  {
    id: "start_sdr_chat",
    title: "Assistente IA",
    subtitle: "Qualificação & chat direto",
    icon: Bot,
  },
  {
    id: "whatsapp_redirect",
    title: "WhatsApp",
    subtitle: "Abrir conversa pronta",
    icon: Phone,
  },
  {
    id: "show_success_message",
    title: "Mensagem",
    subtitle: "Confirmação na tela",
    icon: CheckCircle2,
  },
  {
    id: "external_redirect",
    title: "Link Externo",
    subtitle: "Redirecionar para URL",
    icon: ExternalLink,
  },
];

const TEMPLATE_TAGS = ["{nome}", "{telefone}", "{formulario}"];

export function LeadFormAutomationPanel({
  routingTarget,
  onRoutingTargetChange,
  afterSubmitAction,
  onAfterSubmitActionChange,
  whatsappPhone,
  onWhatsappPhoneChange,
  whatsappTemplate,
  onWhatsappTemplateChange,
  successMessage,
  onSuccessMessageChange,
  redirectUrl,
  onRedirectUrlChange,
}: LeadFormAutomationPanelProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-2 max-w-md">
        <Label htmlFor="lead-form-routing-target" className="text-xs font-semibold text-foreground">
          Destino das Respostas
        </Label>
        <select
          id="lead-form-routing-target"
          value={routingTarget}
          onChange={(e) => onRoutingTargetChange(e.target.value as LeadFormRoutingTarget)}
          className="w-full h-11 min-h-11 px-3 rounded-lg border border-input bg-background text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="crm_lead">Lead no CRM</option>
          <option value="task_inbox">Inbox de Tarefas</option>
          <option value="both">CRM + Inbox de Tarefas</option>
        </select>
        <p className="text-xs text-muted-foreground">
          Todas as respostas também ficam salvas na aba Caixa de Entrada.
        </p>
      </div>

      <div className="space-y-3 pt-4 border-t border-border/40">
        <Label className="text-xs font-semibold text-foreground block">
          Ação Pós-Envio
        </Label>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {AFTER_SUBMIT_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = afterSubmitAction === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onAfterSubmitActionChange(opt.id)}
                className={`p-3 rounded-lg border text-left transition-colors min-h-11 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border/60 bg-background text-muted-foreground hover:bg-muted/40"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-xs text-foreground">
                  <Icon className="w-4 h-4 text-primary shrink-0" />
                  <span>{opt.title}</span>
                </div>
                <span className="block text-xs text-muted-foreground mt-1">
                  {opt.subtitle}
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-4 pt-2 max-w-2xl">
          <div className="space-y-1">
            <Label htmlFor="lead-form-success-msg" className="text-xs font-medium text-foreground">
              Mensagem de Confirmação
            </Label>
            <Textarea
              id="lead-form-success-msg"
              value={successMessage}
              onChange={(e) => onSuccessMessageChange(e.target.value)}
              placeholder="Recebemos seus dados! Entraremos em contato em instantes."
              className="rounded-lg text-sm min-h-20 resize-none"
            />
          </div>

          {afterSubmitAction === "whatsapp_redirect" && (
            <div className="p-4 rounded-lg bg-muted/30 space-y-3">
              <div className="space-y-1">
                <Label htmlFor="lead-form-wa-phone" className="text-xs font-medium text-foreground">
                  WhatsApp de Atendimento
                </Label>
                <Input
                  id="lead-form-wa-phone"
                  value={whatsappPhone}
                  onChange={(e) => onWhatsappPhoneChange(formatPhone(e.target.value))}
                  placeholder="(00) 00000-0000"
                  className="h-11 min-h-11 rounded-lg text-sm bg-background"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lead-form-wa-template" className="text-xs font-medium text-foreground">
                  Template da Mensagem Inicial
                </Label>
                <Textarea
                  id="lead-form-wa-template"
                  value={whatsappTemplate}
                  onChange={(e) => onWhatsappTemplateChange(e.target.value)}
                  className="rounded-lg text-sm min-h-20 resize-none bg-background"
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-muted-foreground">Inserir variável:</span>
                  {TEMPLATE_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => onWhatsappTemplateChange(`${whatsappTemplate} ${tag}`.trim())}
                      className="px-2 py-1 text-xs font-mono rounded-md bg-background border border-border/60 text-foreground hover:bg-muted cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {afterSubmitAction === "external_redirect" && (
            <div className="p-4 rounded-lg bg-muted/30 space-y-2">
              <Label htmlFor="lead-form-redirect-url" className="text-xs font-medium text-foreground">
                URL de Redirecionamento
              </Label>
              <Input
                id="lead-form-redirect-url"
                type="url"
                value={redirectUrl}
                onChange={(e) => onRedirectUrlChange(e.target.value)}
                placeholder="https://seusite.com.br/obrigado"
                className="h-11 min-h-11 rounded-lg text-sm bg-background"
              />
            </div>
          )}

          {afterSubmitAction === "start_sdr_chat" && (
            <div className="p-4 rounded-lg bg-primary/5 text-xs text-muted-foreground">
              <p className="font-semibold text-foreground mb-1">
                Assistente de Vendas IA Ativado
              </p>
              Após enviar o formulário, o cliente recebe o botão para conversar com o Assistente IA já contextualizado com todas as respostas.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
