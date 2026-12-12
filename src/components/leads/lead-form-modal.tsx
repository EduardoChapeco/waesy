/**
 * lead-form-modal.tsx — Modal / Bottom-Sheet para Captura de Leads Vinculada a Anúncios e Viagens
 * Ativação por Clique ou Rolagem (Scroll Trigger 50%)
 */

import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { LeadFormDTO, getPublicLeadFormBySlug } from "@/services/lead-forms.functions";
import { CivilInquiryConfig } from "@/types/unified-ad-engine";
import { LeadFormRenderer } from "./lead-form-renderer";
import { Loader2 } from "lucide-react";
import { getNicheDefaultInquiryConfig } from "@/lib/classifieds/semantics";

interface LeadFormModalProps {
  formSlug?: string | null;
  formId?: string | null;
  initialForm?: LeadFormDTO | null;
  civilInquiryConfig?: CivilInquiryConfig | null;
  nicheId?: string | null;
  currentProfile?: { full_name?: string | null; phone?: string | null; email?: string | null } | null;
  classifiedId?: string | null;
  classifiedTitle?: string | null;
  prefillContext?: {
    title?: string | null;
    destination?: string | null;
    departureDate?: string | null;
    returnDate?: string | null;
  } | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  triggerScrollPct?: number | null; // e.g. 50%
  onStartSdrChat?: (payload: { answers: Record<string, any>; name: string; phone: string }) => void;
}

export function LeadFormModal({
  formSlug,
  initialForm,
  civilInquiryConfig,
  nicheId,
  currentProfile,
  classifiedId,
  classifiedTitle,
  prefillContext,
  isOpen,
  onOpenChange,
  triggerScrollPct,
  onStartSdrChat,
}: LeadFormModalProps) {
  const [form, setForm] = useState<LeadFormDTO | null>(initialForm || null);
  const [loading, setLoading] = useState(false);
  const [hasAutoOpened, setHasAutoOpened] = useState(false);

  // Inicializa a partir de configuração civil quando habilitado
  useEffect(() => {
    if (civilInquiryConfig?.enabled) {
      const nicheDefaults = getNicheDefaultInquiryConfig(nicheId || "goods");
      
      // Detecção de vazamento de template genérico antigo:
      // Se o anúncio for de nicho não-automotivo/não-imóvel mas possuir a pergunta genérica sobre veículo/permuta,
      // higienizamos automaticamente para as perguntas semânticas do nicho correspondente.
      const isMismatchNiche = nicheId && !["vehicle", "veiculo", "real_estate_sale", "imovel"].includes(nicheId.toLowerCase());
      const hasGenericTradeQuestion = (civilInquiryConfig.questions || []).some((q) =>
        q.label.toLowerCase().includes("veículo para entrada") || q.label.toLowerCase().includes("permuta")
      );

      const effectiveTitle = (isMismatchNiche && civilInquiryConfig.title === "Tenho Interesse neste Anúncio")
        ? nicheDefaults.title
        : (civilInquiryConfig.title || nicheDefaults.title);

      const effectiveSubtitle = (civilInquiryConfig as any).subtitle || nicheDefaults.subtitle;

      const effectiveQuestions = (hasGenericTradeQuestion && isMismatchNiche)
        ? nicheDefaults.questions
        : (civilInquiryConfig.questions && civilInquiryConfig.questions.length > 0
          ? civilInquiryConfig.questions
          : nicheDefaults.questions);

      const virtualForm: LeadFormDTO = {
        id: "civil-form",
        store_id: "",
        niche_id: nicheId || "geral",
        title: effectiveTitle,
        slug: `civil-${classifiedId || "direct"}`,
        headline: effectiveTitle,
        subheadline: effectiveSubtitle,
        submit_button_text: "Enviar Mensagem",
        after_submit_action: (civilInquiryConfig as any).activate_sdr_ai ? "start_sdr_chat" : "show_success_message",
        whatsapp_target_phone: null,
        success_message: "Seus dados foram enviados diretamente para o vendedor!",
        status: "active",
        trigger_mode: "button_click",
        quick_signup_enabled: true,
        views_count: 0,
        submissions_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        fields: effectiveQuestions.map((q, idx) => ({
          id: q.id,
          form_id: "civil-form",
          field_key: `civil_q_${idx}_${q.id}`,
          label: q.label,
          field_type: ((q.type as string) === "currency" ? "currency" : q.type === "select" ? "select" : q.type === "textarea" ? "textarea" : "text") as any,
          placeholder: (q as any).placeholder || "",
          is_required: q.required ?? true,
          sort_order: idx,
          options: (q.options || []).map((opt) => (typeof opt === "string" ? { label: opt, value: opt } : opt)),
        })),
      };
      setForm(virtualForm);
    }
  }, [civilInquiryConfig, classifiedId, nicheId]);

  // Busca o formulário se apenas o slug tiver sido fornecido
  useEffect(() => {
    if (isOpen && formSlug && !form) {
      setLoading(true);
      getPublicLeadFormBySlug({ data: { slug: formSlug } })
        .then((res) => {
          if (res) setForm(res);
        })
        .catch((err) => {
          console.error("[LeadFormModal] Erro ao carregar form:", err);
        })
        .finally(() => setLoading(false));
    }
  }, [isOpen, formSlug, form]);

  // Listener para gatilho de rolagem (Scroll Trigger) se configurado
  useEffect(() => {
    if (!triggerScrollPct || hasAutoOpened || isOpen) return;

    const handleScroll = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) return;

      const currentPct = (scrollTop / docHeight) * 100;
      if (currentPct >= triggerScrollPct) {
        setHasAutoOpened(true);
        onOpenChange(true);
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [triggerScrollPct, hasAutoOpened, isOpen, onOpenChange]);

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-6 sm:p-7 rounded-lg border border-border/60 bg-card overflow-y-auto max-h-(--spacing-screen-90,90vh)">
        <DialogHeader className="text-left space-y-2 pb-2 border-b border-border/40">
          <DialogTitle className="text-lg font-semibold tracking-tight text-foreground">
            {form?.headline || form?.title || "Falar com o Anunciante"}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {form?.subheadline ||
              (classifiedTitle
                ? `Referente a: ${classifiedTitle}`
                : "Preencha seus dados para receber atendimento imediato.")}
          </DialogDescription>
        </DialogHeader>

        <div className="pt-2">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
              <Loader2 className="w-6 h-6 animate-spin motion-reduce:animate-none text-primary" />
              <p className="text-xs">Carregando formulário...</p>
            </div>
          ) : form ? (
            <LeadFormRenderer
              form={form}
              classifiedId={classifiedId}
              initialProfile={currentProfile}
              prefillContext={prefillContext || (classifiedTitle ? { title: classifiedTitle } : null)}
              onStartSdrChat={(payload) => {
                onOpenChange(false);
                onStartSdrChat?.(payload);
              }}
              onSuccess={() => {
                // Mantém aberto para o usuário ver o botão de WhatsApp ou fechar quando quiser
              }}
            />
          ) : (
            <div className="py-8 text-center text-xs text-muted-foreground">
              Formulário indisponível no momento.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
