/**
 * types.ts — Contratos e utilitários puros do módulo de Formulários de Captura (Onda 1)
 */

export type LeadFormTabId = "formularios" | "builder" | "vinculos" | "crm";

export type LeadFormFieldType =
  | "text"
  | "phone"
  | "email"
  | "select"
  | "radio"
  | "checkbox"
  | "currency"
  | "date"
  | "number"
  | "textarea"
  | "cpf"
  | "cep"
  | "address";

export type LeadFormAfterSubmitAction =
  | "start_sdr_chat"
  | "whatsapp_redirect"
  | "show_success_message"
  | "external_redirect";

export type LeadFormRoutingTarget = "crm_lead" | "task_inbox" | "both";

export type LeadFormTriggerMode =
  | "button_click"
  | "scroll_50"
  | "exit_intent"
  | "bottom_bar";

export type LeadFormStatus = "active" | "paused" | "archived";

import type {
  ConsentConfig,
  DisplayMode,
  FormSectionConfig,
  MetaSyncConfig,
  RoutingConfig,
  SubmissionIntentMode,
  VisibilityRule,
} from "./schemas";

export interface BuilderFieldOptionDraft {
  clientId: string;
  label: string;
  value: string;
  score?: number | null;
  skip_to_step?: number | null;
  submit_on_select?: boolean;
}

export interface BuilderFieldDraft {
  clientId: string;
  id?: string;
  field_key: string;
  field_type: LeadFormFieldType;
  label: string;
  placeholder?: string;
  helper_text?: string;
  is_required: boolean;
  step_index: number;
  skip_to_step?: number | null;
  section_id?: string | null;
  media_url?: string | null;
  media_type?: "image" | "video" | null;
  visibility_rules?: VisibilityRule[];
  options: BuilderFieldOptionDraft[];
}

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

export interface LeadFormsKpisDTO {
  totalForms: number;
  activeForms: number;
  totalViews: number;
  totalSubmissions: number;
  conversionRate: number;
  newLeadsCount: number;
  contactedCount: number;
  qualifiedCount: number;
  wonCount: number;
  lostCount: number;
}

let clientIdSeq = 0;

export function createClientId(prefix = "item"): string {
  clientIdSeq += 1;
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${clientIdSeq}`;
}

export function slugifyKey(raw: string, fallback = "campo"): string {
  const cleaned = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

export function normalizeWhatsAppDigits(rawPhone: string): string {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("55") && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function buildWhatsAppUrl(rawPhone: string, message: string): string {
  const phone = normalizeWhatsAppDigits(rawPhone);
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
