/**
 * comanda-numbering.ts — Regras Puras de Numeração, Impressão e Emissão Fiscal de Comandas
 *
 * SSOT usado pelo BFF (`pdv.functions.ts`, `booking.functions.ts`) e pelas telas de
 * configuração/operação (`PdvSettingsSheet`, `SalonComandasBoard`, `AppointmentCheckoutModal`).
 */

export type ComandaNumberingMode = "sequential" | "random" | "manual";
export type FiscalEmissionMode = "disabled" | "manual" | "auto_on_checkout";
export type FiscalDefaultDocType = "none" | "receipt_non_fiscal" | "nfce" | "nfse" | "nfe";
export type PrintPaperWidth = "80mm" | "58mm" | "a4";

export interface NormalizedPosComandaSettings {
  max_discount_without_pin: number;
  require_pin_for_discount: boolean;
  require_pin_for_refund: boolean;
  require_pin_for_void: boolean;
  comanda_numbering_enabled: boolean;
  comanda_numbering_mode: ComandaNumberingMode;
  comanda_number_min: number;
  comanda_number_max: number;
  comanda_number_prefix: string;
  comanda_number_padding: number;
  comanda_next_seq: number;
  auto_open_comanda_on_checkin: boolean;
  allow_manual_walkin_comanda: boolean;
  require_open_cash_register: boolean;
  fiscal_emission_mode: FiscalEmissionMode;
  fiscal_default_doc_type: FiscalDefaultDocType;
  fiscal_auto_emit_services_nfse: boolean;
  fiscal_auto_emit_products_nfce: boolean;
  fiscal_lc116_default: string;
  fiscal_cnae_default: string;
  fiscal_prompt_cpf_on_checkout: boolean;
  print_paper_width: PrintPaperWidth;
  print_auto_on_checkout: boolean;
  print_auto_conference_on_open: boolean;
  print_professional_copy: boolean;
  print_default_copies: number;
  print_show_store_cnpj: boolean;
  print_show_return_reminder: boolean;
  print_footer_message: string;
}

export const DEFAULT_POS_COMANDA_SETTINGS: NormalizedPosComandaSettings = {
  max_discount_without_pin: 5,
  require_pin_for_discount: true,
  require_pin_for_refund: true,
  require_pin_for_void: true,
  comanda_numbering_enabled: true,
  comanda_numbering_mode: "sequential",
  comanda_number_min: 1,
  comanda_number_max: 999,
  comanda_number_prefix: "#",
  comanda_number_padding: 2,
  comanda_next_seq: 1,
  auto_open_comanda_on_checkin: true,
  allow_manual_walkin_comanda: true,
  require_open_cash_register: false,
  fiscal_emission_mode: "manual",
  fiscal_default_doc_type: "receipt_non_fiscal",
  fiscal_auto_emit_services_nfse: false,
  fiscal_auto_emit_products_nfce: false,
  fiscal_lc116_default: "06.01",
  fiscal_cnae_default: "9602-5/01",
  fiscal_prompt_cpf_on_checkout: true,
  print_paper_width: "80mm",
  print_auto_on_checkout: false,
  print_auto_conference_on_open: false,
  print_professional_copy: false,
  print_default_copies: 1,
  print_show_store_cnpj: true,
  print_show_return_reminder: true,
  print_footer_message: "",
};

export function normalizePosComandaSettings(raw?: Record<string, any> | null): NormalizedPosComandaSettings {
  const s = raw || {};
  const min = Math.max(1, Math.round(Number(s.comanda_number_min ?? DEFAULT_POS_COMANDA_SETTINGS.comanda_number_min)));
  const max = Math.max(min, Math.round(Number(s.comanda_number_max ?? DEFAULT_POS_COMANDA_SETTINGS.comanda_number_max)));
  const padding = Math.min(
    5,
    Math.max(1, Math.round(Number(s.comanda_number_padding ?? DEFAULT_POS_COMANDA_SETTINGS.comanda_number_padding))),
  );
  const mode: ComandaNumberingMode =
    s.comanda_numbering_mode === "random" || s.comanda_numbering_mode === "manual"
      ? s.comanda_numbering_mode
      : "sequential";
  const fiscalMode: FiscalEmissionMode =
    s.fiscal_emission_mode === "disabled" || s.fiscal_emission_mode === "auto_on_checkout"
      ? s.fiscal_emission_mode
      : "manual";
  const fiscalDoc: FiscalDefaultDocType =
    s.fiscal_default_doc_type === "none" ||
    s.fiscal_default_doc_type === "nfce" ||
    s.fiscal_default_doc_type === "nfse" ||
    s.fiscal_default_doc_type === "nfe"
      ? s.fiscal_default_doc_type
      : "receipt_non_fiscal";
  const paperWidth: PrintPaperWidth =
    s.print_paper_width === "58mm" || s.print_paper_width === "a4"
      ? s.print_paper_width
      : "80mm";

  return {
    max_discount_without_pin: Math.min(
      100,
      Math.max(0, Number(s.max_discount_without_pin ?? DEFAULT_POS_COMANDA_SETTINGS.max_discount_without_pin)),
    ),
    require_pin_for_discount: Boolean(
      s.require_pin_for_discount ?? DEFAULT_POS_COMANDA_SETTINGS.require_pin_for_discount,
    ),
    require_pin_for_refund: Boolean(
      s.require_pin_for_refund ?? DEFAULT_POS_COMANDA_SETTINGS.require_pin_for_refund,
    ),
    require_pin_for_void: Boolean(
      s.require_pin_for_void ?? DEFAULT_POS_COMANDA_SETTINGS.require_pin_for_void,
    ),
    comanda_numbering_enabled: Boolean(
      s.comanda_numbering_enabled ?? DEFAULT_POS_COMANDA_SETTINGS.comanda_numbering_enabled,
    ),
    comanda_numbering_mode: mode,
    comanda_number_min: min,
    comanda_number_max: max,
    comanda_number_prefix:
      typeof s.comanda_number_prefix === "string"
        ? s.comanda_number_prefix.slice(0, 6)
        : DEFAULT_POS_COMANDA_SETTINGS.comanda_number_prefix,
    comanda_number_padding: padding,
    comanda_next_seq: Math.max(
      min,
      Math.min(max, Math.round(Number(s.comanda_next_seq ?? min))),
    ),
    auto_open_comanda_on_checkin: Boolean(
      s.auto_open_comanda_on_checkin ?? DEFAULT_POS_COMANDA_SETTINGS.auto_open_comanda_on_checkin,
    ),
    allow_manual_walkin_comanda: Boolean(
      s.allow_manual_walkin_comanda ?? DEFAULT_POS_COMANDA_SETTINGS.allow_manual_walkin_comanda,
    ),
    require_open_cash_register: Boolean(
      s.require_open_cash_register ?? DEFAULT_POS_COMANDA_SETTINGS.require_open_cash_register,
    ),
    fiscal_emission_mode: fiscalMode,
    fiscal_default_doc_type: fiscalDoc,
    fiscal_auto_emit_services_nfse: Boolean(
      s.fiscal_auto_emit_services_nfse ?? DEFAULT_POS_COMANDA_SETTINGS.fiscal_auto_emit_services_nfse,
    ),
    fiscal_auto_emit_products_nfce: Boolean(
      s.fiscal_auto_emit_products_nfce ?? DEFAULT_POS_COMANDA_SETTINGS.fiscal_auto_emit_products_nfce,
    ),
    fiscal_lc116_default:
      typeof s.fiscal_lc116_default === "string" && s.fiscal_lc116_default.trim()
        ? s.fiscal_lc116_default.trim()
        : DEFAULT_POS_COMANDA_SETTINGS.fiscal_lc116_default,
    fiscal_cnae_default:
      typeof s.fiscal_cnae_default === "string" && s.fiscal_cnae_default.trim()
        ? s.fiscal_cnae_default.trim()
        : DEFAULT_POS_COMANDA_SETTINGS.fiscal_cnae_default,
    fiscal_prompt_cpf_on_checkout: Boolean(
      s.fiscal_prompt_cpf_on_checkout ?? DEFAULT_POS_COMANDA_SETTINGS.fiscal_prompt_cpf_on_checkout,
    ),
    print_paper_width: paperWidth,
    print_auto_on_checkout: Boolean(
      s.print_auto_on_checkout ?? DEFAULT_POS_COMANDA_SETTINGS.print_auto_on_checkout,
    ),
    print_auto_conference_on_open: Boolean(
      s.print_auto_conference_on_open ?? DEFAULT_POS_COMANDA_SETTINGS.print_auto_conference_on_open,
    ),
    print_professional_copy: Boolean(
      s.print_professional_copy ?? DEFAULT_POS_COMANDA_SETTINGS.print_professional_copy,
    ),
    print_default_copies: Math.min(
      3,
      Math.max(1, Math.round(Number(s.print_default_copies ?? DEFAULT_POS_COMANDA_SETTINGS.print_default_copies))),
    ),
    print_show_store_cnpj: Boolean(
      s.print_show_store_cnpj ?? DEFAULT_POS_COMANDA_SETTINGS.print_show_store_cnpj,
    ),
    print_show_return_reminder: Boolean(
      s.print_show_return_reminder ?? DEFAULT_POS_COMANDA_SETTINGS.print_show_return_reminder,
    ),
    print_footer_message:
      typeof s.print_footer_message === "string" ? s.print_footer_message.slice(0, 240) : "",
  };
}

export function formatComandaNumber(
  num: number | string,
  options?: { prefix?: string; padding?: number },
): string {
  const raw = String(num ?? "").trim();
  if (!raw) return "";
  const prefix = options?.prefix ?? "#";
  const padding = Math.min(5, Math.max(1, options?.padding ?? 2));
  const digits = raw.replace(/\D/g, "");
  if (!digits) return `${prefix}${raw}`;
  return `${prefix}${digits.padStart(padding, "0")}`;
}

/**
 * Sorteia um número aleatório livre dentro de [min, max] evitando colisão com comandas abertas.
 */
export function pickNextRandomComandaNumber(params: {
  min: number;
  max: number;
  activeLabels: string[];
  prefix?: string;
  padding?: number;
  rng?: () => number;
}): number | null {
  const min = Math.max(1, Math.round(params.min));
  const max = Math.max(min, Math.round(params.max));
  const usedNumbers = new Set<number>();
  for (const label of params.activeLabels || []) {
    const digits = String(label || "").replace(/\D/g, "");
    if (digits) usedNumbers.add(Number(digits));
  }

  const totalRange = max - min + 1;
  if (usedNumbers.size >= totalRange) {
    // Verifica se realmente todos dentro do range estão ocupados
    let hasFree = false;
    for (let n = min; n <= max; n++) {
      if (!usedNumbers.has(n)) {
        hasFree = true;
        break;
      }
    }
    if (!hasFree) return null;
  }

  const rng = params.rng || Math.random;
  // Tenta amostragem rápida até 40 vezes
  for (let i = 0; i < 40; i++) {
    const candidate = min + Math.floor(rng() * totalRange);
    if (!usedNumbers.has(candidate)) return candidate;
  }

  // Fallback determinístico garantindo que retorna número livre se existir
  for (let n = min; n <= max; n++) {
    if (!usedNumbers.has(n)) return n;
  }
  return null;
}

/**
 * Decide quais documentos fiscais devem ser enfileirados automaticamente no fechamento.
 */
export function resolveFiscalEmissionPlan(params: {
  settings: Pick<
    NormalizedPosComandaSettings,
    | "fiscal_emission_mode"
    | "fiscal_default_doc_type"
    | "fiscal_auto_emit_services_nfse"
    | "fiscal_auto_emit_products_nfce"
  >;
  hasServices: boolean;
  hasProducts: boolean;
}): Array<"NFSe" | "NFCe" | "NFe"> {
  if (params.settings.fiscal_emission_mode !== "auto_on_checkout") {
    return [];
  }

  const docs: Array<"NFSe" | "NFCe" | "NFe"> = [];
  if (params.hasServices && params.settings.fiscal_auto_emit_services_nfse) {
    docs.push("NFSe");
  }
  if (params.hasProducts && params.settings.fiscal_auto_emit_products_nfce) {
    docs.push("NFCe");
  }

  // Fallback para o documento padrão configurado caso nenhum toggle específico esteja marcado
  if (docs.length === 0) {
    if (params.settings.fiscal_default_doc_type === "nfse" && params.hasServices) {
      docs.push("NFSe");
    } else if (params.settings.fiscal_default_doc_type === "nfce" && params.hasProducts) {
      docs.push("NFCe");
    } else if (params.settings.fiscal_default_doc_type === "nfe" && params.hasProducts) {
      docs.push("NFe");
    }
  }

  return docs;
}
