/**
 * lead-form-renderer.tsx — Renderizador Universal de Formulários de Captura e Registro Rápido
 * Design System Clean / Apple HIG | 100% Bilateral | Zero Mocks
 */

import React, { useState, useEffect } from "react";
import { LeadFormDTO, LeadFormFieldDTO, submitPublicLeadForm, submitCivilInquiryLead } from "@/services/lead-forms.functions";
import { formatPhone, formatCpf } from "@/lib/document-validator";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Check, Loader2, ArrowRight, MessageSquare, AlertCircle, ShieldCheck, Bot } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { collectClientAttribution } from "@/lib/attribution-collector";
import { sanitizeBrandedAppHref } from "@/lib/branded-app-links";
import { useBrandedAppScope } from "@/lib/branded-app-scope-context";

interface LeadFormRendererProps {
  form: LeadFormDTO;
  fields?: LeadFormFieldDTO[];
  classifiedId?: string | null;
  onSuccess?: (res: any) => void;
  onStartSdrChat?: (payload: { answers: Record<string, any>; name: string; phone: string }) => void;
  initialProfile?: { full_name?: string | null; phone?: string | null; email?: string | null } | null;
  isStandalone?: boolean;
  initialLeadId?: string | null;
  initialName?: string | null;
  initialPhone?: string | null;
  initialEmail?: string | null;
  prefillContext?: {
    title?: string | null;
    destination?: string | null;
    departureDate?: string | null;
    returnDate?: string | null;
  } | null;
}

export function LeadFormRenderer({
  form,
  fields = form.fields || [],
  classifiedId,
  onSuccess,
  onStartSdrChat,
  initialProfile,
  isStandalone = false,
  initialLeadId,
  initialName,
  initialPhone,
  initialEmail,
  prefillContext,
}: LeadFormRendererProps) {
  const brandScope = useBrandedAppScope();
  // Estados de identificação básica com preenchimento opcional de perfil
  const [name, setName] = useState(initialName || initialProfile?.full_name || "");
  const [phone, setPhone] = useState(initialPhone || (initialProfile?.phone ? formatPhone(initialProfile.phone) : ""));
  const [email, setEmail] = useState(initialEmail || initialProfile?.email || "");

  useEffect(() => {
    if (initialProfile) {
      if (initialProfile.full_name && !name) setName(initialProfile.full_name);
      if (initialProfile.phone && !phone) setPhone(formatPhone(initialProfile.phone));
      if (initialProfile.email && !email) setEmail(initialProfile.email);
    }
  }, [initialProfile]);

  // Respostas dinâmicas mapeadas por field_key
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<{
    submissionId: string;
    afterSubmitAction: string;
    whatsappUrl?: string | null;
    redirectUrl?: string | null;
    successMessage: string;
    isNewRegisteredUser: boolean;
  } | null>(null);

  // Inicializa respostas padrão e pré-preenche contexto da viagem/anúncio quando aplicável
  useEffect(() => {
    const initial: Record<string, any> = {};
    fields.forEach((f) => {
      const hint = `${f.field_key || ""} ${f.label || ""}`.toLowerCase();
      if (f.field_type === "checkbox") {
        initial[f.field_key] = false;
      } else if (prefillContext) {
        if (prefillContext.destination && /(destino|destination|cidade_destino)/i.test(hint)) {
          initial[f.field_key] = prefillContext.destination;
        } else if (prefillContext.title && /(pacote|roteiro|viagem|produto|anuncio|interesse)/i.test(hint)) {
          initial[f.field_key] = prefillContext.title;
        } else if (prefillContext.departureDate && /(ida|embarque|departure|check_in|data_inicio)/i.test(hint)) {
          initial[f.field_key] = prefillContext.departureDate;
        } else if (prefillContext.returnDate && /(volta|retorno|return|check_out|data_fim)/i.test(hint)) {
          initial[f.field_key] = prefillContext.returnDate;
        }
      }
    });
    setAnswers((prev) => ({ ...initial, ...prev }));
  }, [fields, prefillContext]);

  const handleFieldChange = (key: string, value: any) => {
    setAnswers((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const formatted = formatPhone(raw);
    setPhone(formatted);
    if (errors.phone) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.phone;
        return next;
      });
    }
  };

  const formatCurrencyInput = (val: string) => {
    const digits = val.replace(/\D/g, "");
    if (!digits) return "";
    const cents = parseInt(digits, 10);
    return (cents / 100).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  };

  const validate = () => {
    const newErrors: Record<string, string> = {};

    if (!name.trim() || name.trim().length < 2) {
      newErrors.name = "Informe seu nome completo";
    }

    const cleanPhone = phone.replace(/\D/g, "");
    if (!cleanPhone || cleanPhone.length < 10) {
      newErrors.phone = "Informe um WhatsApp válido com DDD";
    }

    if (email && email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      newErrors.email = "E-mail inválido";
    }

    // Valida campos dinâmicos obrigatórios
    fields.forEach((field) => {
      if (field.is_required) {
        const val = answers[field.field_key];
        if (val === undefined || val === null || val === "" || (Array.isArray(val) && val.length === 0)) {
          newErrors[field.field_key] = `${field.label} é obrigatório`;
        }
      }
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) {
      toast.error("Por favor, preencha os campos obrigatórios");
      return;
    }

    setIsSubmitting(true);
    try {
      const attr = collectClientAttribution();
      const sourceUrl = typeof window !== "undefined" ? window.location.href : null;

      let deviceFingerprint: string | null = null;
      if (typeof window !== "undefined") {
        try {
          const rawFp = `${window.navigator.userAgent}-${window.screen.width}x${window.screen.height}-${window.navigator.language}-${window.navigator.hardwareConcurrency || 2}`;
          deviceFingerprint = "fp_client_" + btoa(rawFp).replace(/[^a-zA-Z0-9]/g, "").slice(0, 32);
        } catch {}
      }

      const sharedAttribution = {
        utmSource: attr.utmSource || null,
        utmMedium: attr.utmMedium || null,
        utmCampaign: attr.utmCampaign || null,
        utmContent: attr.utmContent || null,
        utmTerm: attr.utmTerm || null,
        fbclid: attr.fbclid || null,
        fbp: attr.fbp || null,
        fbc: attr.fbc || null,
        gclid: attr.gclid || null,
        ttclid: attr.ttclid || null,
        ctwaClid: attr.ctwaClid || null,
        adId: attr.adId || null,
        adsetId: attr.adsetId || null,
        campaignId: attr.campaignId || null,
        creativeId: attr.creativeId || null,
        landingUrl: attr.landingUrl || null,
        sourceUrl,
        referrer: attr.referrer || null,
        deviceId: attr.deviceId || null,
        visitorId: attr.deviceId || null,
      };

      let res;
      if (form.id === "civil-form" && classifiedId) {
        res = await submitCivilInquiryLead({
          data: {
            classifiedId,
            contactName: name.trim(),
            contactPhone: phone.trim(),
            contactEmail: email.trim() || null,
            answers,
            ...sharedAttribution,
            deviceType: typeof window !== "undefined" && window.innerWidth < 768 ? "mobile" : "desktop",
            deviceFingerprint,
          },
        });
      } else {
        const urlParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
        const leadIdToPass = initialLeadId || urlParams?.get("leadId") || null;

        res = await submitPublicLeadForm({
          data: {
            formSlug: form.slug,
            leadId: leadIdToPass,
            classifiedId: classifiedId || null,
            contactName: name.trim(),
            contactPhone: phone.trim(),
            contactEmail: email.trim() || null,
            answers,
            ...sharedAttribution,
            deviceType: typeof window !== "undefined" && window.innerWidth < 768 ? "mobile" : "desktop",
            deviceFingerprint,
          },
        });
      }

      if (typeof window !== "undefined" && typeof (window as any).fbq === "function") {
        (window as any).fbq(
          "track",
          "Lead",
          {
            content_name: form.title || form.slug,
            content_category: classifiedId ? "classified_form" : "lead_form",
          },
          (res as any)?.eventId ? { eventID: (res as any).eventId } : undefined,
        );
      }

      if (typeof window !== "undefined" && typeof (window as any).gtag === "function") {
        (window as any).gtag("event", "generate_lead", {
          event_category: classifiedId ? "classified_form" : "lead_form",
          event_label: form.title || form.slug,
          transaction_id: (res as any)?.eventId || undefined,
        });
        const adsSendTo = (window as any).__WAESY_GOOGLE_ADS_SEND_TO__;
        if (adsSendTo) {
          (window as any).gtag("event", "conversion", {
            send_to: adsSendTo,
            transaction_id: (res as any)?.eventId || undefined,
          });
        }
      }

      if (typeof window !== "undefined" && typeof (window as any).ttq?.track === "function") {
        (window as any).ttq.track("SubmitForm", {
          content_name: form.title || form.slug,
        });
      }

      setSubmissionResult(res);
      toast.success("Solicitação enviada com sucesso!");
      onSuccess?.(res);

      // Se for ação de WhatsApp, abre automaticamente em nova aba após breve delay
      if (res.afterSubmitAction === "whatsapp_redirect" && res.whatsappUrl) {
        setTimeout(() => {
          window.open(res.whatsappUrl!, "_blank", "noopener,noreferrer");
        }, 800);
      } else if (res.afterSubmitAction === "external_redirect" && (res as any).redirectUrl) {
        const rawRedirectUrl = String((res as any).redirectUrl);
        const safeRedirectUrl = brandScope.isBrandedApp
          ? sanitizeBrandedAppHref(rawRedirectUrl, { storeSlug: brandScope.storeSlug })
          : rawRedirectUrl;
        if (safeRedirectUrl) {
          setTimeout(() => {
            window.location.href = safeRedirectUrl;
          }, 1200);
        }
      }
    } catch (err: any) {
      console.error("[LeadFormRenderer] Erro ao submeter formulário:", err);
      toast.error(err.message || "Erro ao enviar solicitação. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ─── TELA DE SUCESSO PÓS-ENVIO ───────────────────────────────────────────────
  if (submissionResult) {
    return (
      <div className="flex flex-col items-center justify-center p-6 text-center bg-card rounded-lg border border-border/60  animate-in fade-in-50 duration-300">
        <div className="w-14 h-14 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center mb-4">
          <Check className="w-7 h-7 stroke-bold" />
        </div>

        <h3 className="text-xl font-semibold tracking-tight text-foreground mb-2">
          Solicitação Recebida!
        </h3>

        <p className="text-sm text-muted-foreground max-w-md mb-6 leading-relaxed">
          {submissionResult.successMessage}
        </p>

        {/* Ativação SDR IA Imediata */}
        {(onStartSdrChat || submissionResult.afterSubmitAction === "start_sdr_chat") && (
          <div className="w-full max-w-sm flex flex-col gap-2 mb-4">
            <Button
              type="button"
              onClick={() => onStartSdrChat?.({ answers, name: name.trim(), phone: phone.trim() })}
              className="w-full h-12 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-base gap-2 "
            >
              <Bot className="w-5 h-5" />
              Conversar com o SDR IA Agora
            </Button>
            <p className="text-xs text-muted-foreground">
              O assistente inteligente foi preparado com suas respostas para atendimento imediato.
            </p>
          </div>
        )}

        {submissionResult.afterSubmitAction === "whatsapp_redirect" && submissionResult.whatsappUrl && (
          <div className="w-full max-w-sm flex flex-col gap-3">
            <Button
              asChild
              className="w-full h-12 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-foreground font-medium text-base gap-2 "
            >
              <a
                href={submissionResult.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageSquare className="w-5 h-5 fill-current" />
                Continuar no WhatsApp
              </a>
            </Button>
            <p className="text-xs text-muted-foreground">
              Caso não tenha aberto automaticamente, clique no botão acima para falar com a equipe.
            </p>
          </div>
        )}

        {submissionResult.isNewRegisteredUser && (
          <div className="mt-6 pt-4 border-t border-border/40 flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="w-4 h-4 text-primary" />
            <span>Perfil rápido vinculado com segurança no ecossistema Waesy.</span>
          </div>
        )}
      </div>
    );
  }

  // ─── FORMULÁRIO DE ENTRADA (DESIGN CLEAN) ──────────────────────────────────
  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Dados de Contato e Registro Rápido */}
      <div className="space-y-3">
        <div>
          <Label htmlFor="lead-name" className="text-xs font-medium text-foreground">
            Seu Nome <span className="text-destructive">*</span>
          </Label>
          <Input
            id="lead-name"
            type="text"
            placeholder="Como podemos te chamar?"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.name;
                  return next;
                });
              }
            }}
            className={`h-11 rounded-lg text-sm ${errors.name ? "border-destructive focus-visible:ring-destructive" : ""}`}
            autoComplete="name"
          />
          {errors.name && (
            <p className="text-xs text-destructive mt-1 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" />
              {errors.name}
            </p>
          )}
        </div>

        <div>
          <Label htmlFor="lead-phone" className="text-xs font-medium text-foreground">
            WhatsApp / Celular <span className="text-destructive">*</span>
          </Label>
          <Input
            id="lead-phone"
            type="tel"
            placeholder="(00) 00000-0000"
            value={phone}
            onChange={handlePhoneChange}
            className={`h-11 rounded-lg text-sm ${errors.phone ? "border-destructive focus-visible:ring-destructive" : ""}`}
            autoComplete="tel"
          />
          {errors.phone && (
            <p className="text-xs text-destructive mt-1 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" />
              {errors.phone}
            </p>
          )}
        </div>

        <div>
          <Label htmlFor="lead-email" className="text-xs font-medium text-foreground">
            E-mail <span className="text-xs text-muted-foreground font-normal">(opcional)</span>
          </Label>
          <Input
            id="lead-email"
            type="email"
            placeholder="seu@email.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errors.email) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.email;
                  return next;
                });
              }
            }}
            className={`h-11 rounded-lg text-sm ${errors.email ? "border-destructive focus-visible:ring-destructive" : ""}`}
            autoComplete="email"
          />
          {errors.email && (
            <p className="text-xs text-destructive mt-1 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" />
              {errors.email}
            </p>
          )}
        </div>
      </div>

      {/* Campos Dinâmicos Customizados */}
      {fields.length > 0 && (
        <div className="pt-2 border-t border-border/50 space-y-4">
          {fields.map((field) => {
            const hasError = !!errors[field.field_key];

            return (
              <div key={field.id || field.field_key}>
                <Label htmlFor={`field-${field.field_key}`} className="text-xs font-medium text-foreground">
                  {field.label} {field.is_required && <span className="text-destructive">*</span>}
                </Label>

                {field.field_type === "textarea" ? (
                  <Textarea
                    id={`field-${field.field_key}`}
                    placeholder={field.placeholder || ""}
                    value={answers[field.field_key] || ""}
                    onChange={(e) => handleFieldChange(field.field_key, e.target.value)}
                    className={`rounded-lg text-sm resize-none min-h-20 ${hasError ? "border-destructive" : ""}`}
                  />
                ) : field.field_type === "select" ? (
                  <select
                    id={`field-${field.field_key}`}
                    value={answers[field.field_key] || ""}
                    onChange={(e) => handleFieldChange(field.field_key, e.target.value)}
                    className={`w-full h-11 px-3 rounded-lg border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring ${hasError ? "border-destructive" : "border-input"}`}
                  >
                    <option value="">{field.placeholder || "Selecione uma opção..."}</option>
                    {(field.options || []).map((opt, idx) => (
                      <option key={idx} value={typeof opt === "string" ? opt : opt.value}>
                        {typeof opt === "string" ? opt : opt.label}
                      </option>
                    ))}
                  </select>
                ) : field.field_type === "radio" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {(field.options || []).map((opt, idx) => {
                      const val = typeof opt === "string" ? opt : opt.value;
                      const lbl = typeof opt === "string" ? opt : opt.label;
                      const selected = answers[field.field_key] === val;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleFieldChange(field.field_key, val)}
                          className={`min-h-11 px-3 py-2 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            selected ? "border-primary bg-primary/10 text-foreground" : "border-input bg-background text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                ) : field.field_type === "checkbox" ? (
                  <label className="flex items-center gap-2 min-h-11 px-3 rounded-lg border border-input bg-background cursor-pointer">
                    <input
                      id={`field-${field.field_key}`}
                      type="checkbox"
                      checked={answers[field.field_key] === "true" || answers[field.field_key] === "Sim"}
                      onChange={(e) => handleFieldChange(field.field_key, e.target.checked ? "Sim" : "Não")}
                      className="size-4 rounded border-input"
                    />
                    <span className="text-xs text-foreground">{field.placeholder || field.label}</span>
                  </label>
                ) : field.field_type === "currency" ? (
                  <Input
                    id={`field-${field.field_key}`}
                    type="text"
                    placeholder={field.placeholder || "R$ 0,00"}
                    value={answers[field.field_key] || ""}
                    onChange={(e) => handleFieldChange(field.field_key, formatCurrencyInput(e.target.value))}
                    className={`h-11 rounded-lg text-sm ${hasError ? "border-destructive" : ""}`}
                  />
                ) : field.field_type === "date" ? (
                  <Input
                    id={`field-${field.field_key}`}
                    type="date"
                    value={answers[field.field_key] || ""}
                    onChange={(e) => handleFieldChange(field.field_key, e.target.value)}
                    className={`h-11 rounded-lg text-sm ${hasError ? "border-destructive" : ""}`}
                  />
                ) : field.field_type === "cpf" ? (
                  <Input
                    id={`field-${field.field_key}`}
                    type="text"
                    placeholder={field.placeholder || "000.000.000-00"}
                    value={answers[field.field_key] || ""}
                    onChange={(e) => handleFieldChange(field.field_key, formatCpf(e.target.value))}
                    className={`h-11 rounded-lg text-sm ${hasError ? "border-destructive" : ""}`}
                  />
                ) : field.field_type === "cep" ? (
                  <Input
                    id={`field-${field.field_key}`}
                    type="text"
                    placeholder={field.placeholder || "00000-000"}
                    value={answers[field.field_key] || ""}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
                      const formatted = digits.replace(/^(\d{5})(\d)/, "$1-$2");
                      handleFieldChange(field.field_key, formatted);
                    }}
                    className={`h-11 rounded-lg text-sm ${hasError ? "border-destructive" : ""}`}
                  />
                ) : field.field_type === "address" ? (
                  <Input
                    id={`field-${field.field_key}`}
                    type="text"
                    placeholder={field.placeholder || "Rua, número, bairro, cidade"}
                    value={answers[field.field_key] || ""}
                    onChange={(e) => handleFieldChange(field.field_key, e.target.value)}
                    className={`h-11 rounded-lg text-sm ${hasError ? "border-destructive" : ""}`}
                  />
                ) : field.field_type === "number" ? (
                  <Input
                    id={`field-${field.field_key}`}
                    type="number"
                    placeholder={field.placeholder || ""}
                    value={answers[field.field_key] || ""}
                    onChange={(e) => handleFieldChange(field.field_key, e.target.value)}
                    className={`h-11 rounded-lg text-sm ${hasError ? "border-destructive" : ""}`}
                  />
                ) : (
                  <Input
                    id={`field-${field.field_key}`}
                    type="text"
                    placeholder={field.placeholder || ""}
                    value={answers[field.field_key] || ""}
                    onChange={(e) => handleFieldChange(field.field_key, e.target.value)}
                    className={`h-11 rounded-lg text-sm ${hasError ? "border-destructive" : ""}`}
                  />
                )}

                {field.helper_text && !hasError && (
                  <p className="text-2xs text-muted-foreground mt-1">{field.helper_text}</p>
                )}

                {hasError && (
                  <p className="text-xs text-destructive mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {errors[field.field_key]}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Botão de Envio Principal (Thumb Zone) */}
      <div className="pt-2">
        <Button
          type="submit"
          disabled={isSubmitting}
          className="w-full h-12 rounded-lg bg-primary text-primary-foreground font-medium text-base gap-2  transition-transform duration-200 active:scale-99"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" />
              <span>Enviando...</span>
            </>
          ) : (
            <>
              <span>{form.submit_button_text || "Enviar Solicitação"}</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </Button>
      </div>

      <div className="flex items-center justify-center gap-2 text-2xs text-muted-foreground pt-1">
        <ShieldCheck className="w-3.5 h-3.5 text-muted-foreground/80" />
        <span>Seus dados estão protegidos de acordo com a LGPD.</span>
      </div>
    </form>
  );
}
