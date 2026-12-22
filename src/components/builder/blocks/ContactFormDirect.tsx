import React, { useState } from "react";
import { ContactFormBlockData, OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";
import { Send, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { submitOmniPageLeadFn } from "@/services/builder.functions";
import { collectClientAttribution } from "@/lib/attribution-collector";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";

export interface ContactFormDirectProps {
  id: string;
  data: ContactFormBlockData;
  styling?: OmniBlockStyling;
  className?: string;
  storeData?: any;
  pageSlug?: string;
  activeSubstate?: string | null;
  onLeadSubmit?: (payload: {
    name: string;
    phone?: string;
    email?: string;
    message?: string;
  }) => Promise<unknown>;
}

export const ContactFormDirect: React.FC<ContactFormDirectProps> = ({
  id,
  data,
  styling,
  className = "",
  storeData,
  pageSlug,
  activeSubstate,
  onLeadSubmit,
}) => {
  const { isMobile } = useEffectiveViewport();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [createdTicket, setCreatedTicket] = useState<{ code: string; path: string | null } | null>(null);
  const effectiveSubmitted = isSubmitted || activeSubstate === "submitted" || activeSubstate === "success";
  const whatsappDigits = (
    data.whatsappNumber ||
    storeData?.whatsapp ||
    storeData?.phone ||
    ""
  ).replace(/\D/g, "");
  const hasValidWhatsApp = /^\d{10,15}$/.test(whatsappDigits);

  const paddingYClasses = {
    none: "py-0",
    sm: "py-8",
    md: "py-16",
    lg: "py-24",
    xl: "py-32",
  }[styling?.paddingY || "md"];

  const radiusClass = {
    none: "rounded-none",
    sm: "rounded-sm",
    md: "rounded-md",
    lg: "rounded-lg",
    xl: "rounded-lg",
    "2xl": "rounded-lg",
    full: "rounded-lg",
  }[styling?.borderRadius || "xl"];

  const customStyle = getSectionStyle(styling).style;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Por favor, informe seu nome.");
      return;
    }
    if (!phone.trim() && !email.trim()) {
      toast.error("Por favor, informe ao menos um telefone ou e-mail de contato.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (onLeadSubmit) {
        await onLeadSubmit({
          name: name.trim(),
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          message: message.trim() || undefined,
        });
      } else {
        const res = await submitOmniPageLeadFn({
          data: {
            storeId: storeData?.id || null,
            storeSlug: storeData?.slug || null,
            pageSlug: pageSlug || null,
            blockId: id,
            blockType: "contact_form_direct",
            name: name.trim(),
            phone: phone.trim() || null,
            email: email.trim() || null,
            message: message.trim() || null,
            metadata: {
              ...collectClientAttribution(),
              createSupportTicket:
                data.createSupportTicket === true || data.captureChannel === "support",
            },
          },
        });
        if (res?.ticketCode) {
          setCreatedTicket({ code: res.ticketCode, path: res.trackingPath || null });
        }
      }

      if (hasValidWhatsApp) {
        const text = encodeURIComponent(
          `Olá! Mensagem iniciada pelo site:\n*Nome:* ${name}\n*Contato:* ${phone || email}\n*Mensagem:* ${message || "Tenho interesse nos serviços."}`
        );
        const openedWindow = window.open(`https://wa.me/${whatsappDigits}?text=${text}`, "_blank");
        if (openedWindow) {
          openedWindow.opener = null;
        }
      }

      setIsSubmitted(true);
      toast.success(
        hasValidWhatsApp
          ? "Contato registrado no CRM e WhatsApp aberto!"
          : "Mensagem recebida! Nossa equipe entrará em contato em breve."
      );
    } catch {
      toast.error("Não foi possível registrar seu contato agora. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      id={id}
      style={customStyle}
      className={`relative w-full ${paddingYClasses} border-b border-border/40 ${className}`}
    >
      <div className={isMobile ? "max-w-4xl mx-auto px-3" : "max-w-4xl mx-auto px-6 lg:px-8"}>
        <div className={`${isMobile ? "p-5" : "p-10"} bg-card border border-border/70 ${radiusClass}`}>
          {/* Cabeçalho */}
          <div className="text-center max-w-xl mx-auto mb-8">
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground mb-2">
              {data.title || "Entre em Contato"}
            </h2>
            {data.subtitle && (
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                {data.subtitle}
              </p>
            )}
          </div>

          {effectiveSubmitted ? (
            <div className="text-center py-12 flex flex-col items-center">
              <div className="size-16 rounded-full bg-success/10 text-success flex items-center justify-center mb-4">
                <CheckCircle2 className="size-8" />
              </div>
              <h3 className="text-xl font-bold text-foreground mb-2">
                {hasValidWhatsApp ? "Contato Registrado & WhatsApp Aberto" : "Solicitação Enviada com Sucesso"}
              </h3>
              <p className="text-sm text-muted-foreground max-w-md mb-4">
                {createdTicket
                  ? `Chamado aberto com protocolo ${createdTicket.code}. Nossa equipe retornará em breve.`
                  : hasValidWhatsApp
                    ? "Seus dados já foram salvos no atendimento da loja e o WhatsApp foi aberto com a mensagem preenchida."
                    : "Seus dados foram salvos diretamente na central de atendimento da loja. Retornaremos em breve."}
              </p>
              {createdTicket?.path && (
                <a
                  href={createdTicket.path}
                  className="text-xs font-semibold text-primary underline underline-offset-2 mb-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  Acompanhar chamado
                </a>
              )}
              <Button
                variant="outline"
                className="h-11 min-h-11"
                onClick={() => {
                  setIsSubmitted(false);
                  setName("");
                  setPhone("");
                  setEmail("");
                  setMessage("");
                }}
              >
                Enviar Outra Mensagem
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 max-w-xl mx-auto">
              <div>
                <label htmlFor={`${id}-name`} className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-2">
                  Nome Completo *
                </label>
                <Input
                  id={`${id}-name`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Seu nome ou razão social"
                  required
                  className="h-11 rounded-lg"
                />
              </div>

              <div className={isMobile ? "grid grid-cols-1 gap-4" : "grid grid-cols-2 gap-4"}>
                {data.showPhoneField !== false && (
                  <div>
                    <label htmlFor={`${id}-phone`} className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-2">
                      Telefone / WhatsApp *
                    </label>
                    <Input
                      id={`${id}-phone`}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(00) 00000-0000"
                      className="h-11 rounded-lg"
                    />
                  </div>
                )}
                <div>
                  <label htmlFor={`${id}-email`} className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-2">
                    E-mail
                  </label>
                  <Input
                    id={`${id}-email`}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu@email.com"
                    className="h-11 rounded-lg"
                  />
                </div>
              </div>

              {data.showMessageField !== false && (
                <div>
                  <label htmlFor={`${id}-message`} className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-2">
                    Mensagem ou Dúvida
                  </label>
                  <Textarea
                    id={`${id}-message`}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Como podemos te ajudar?"
                    rows={4}
                    className="rounded-lg resize-none"
                  />
                </div>
              )}

              <Button
                type="submit"
                disabled={isSubmitting}
                size="lg"
                className="w-full h-12 min-h-11 text-base font-semibold rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors motion-reduce:transition-none mt-2"
              >
                <span className="flex items-center justify-center gap-2">
                  {isSubmitting ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Send className="size-4" />}
                  {data.submitButtonText || (hasValidWhatsApp ? "Enviar e Abrir WhatsApp" : "Enviar Mensagem")}
                </span>
              </Button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
