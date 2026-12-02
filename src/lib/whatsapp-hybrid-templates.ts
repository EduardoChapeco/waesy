/**
 * whatsapp-hybrid-templates.ts — Biblioteca Única de Templates Híbridos (Waesy Core + Meta HSM Oficial)
 *
 * - Quando o canal for `meta_cloud_api`: gera payload oficial de Template HSM (Header + Body + Footer + Buttons)
 *   para envio e aprovação na Meta Graph API (`/{waba_id}/message_templates` e `/{phone_number_id}/messages`).
 * - Quando o canal for `evolution_api` / `wasender_api`: renderiza nativamente mídia de cabeçalho, corpo
 *   interpolado com variáveis reais, rodapé com nome da empresa e botões interativos/CTA (Link, Telefone, Pix).
 */

export type HybridTemplateHeaderType = "none" | "text" | "image" | "video" | "document";
export type HybridTemplateButtonKind = "quick_reply" | "url" | "phone" | "pix_copy";
export type HybridTemplateMetaStatus = "local" | "draft" | "pending" | "approved" | "rejected";

export interface HybridTemplateButton {
  type: HybridTemplateButtonKind;
  label: string;
  value?: string;
}

export interface HybridTemplateDefinition {
  slug: string;
  name: string;
  category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  metaTemplateName: string;
  metaLanguage: string;
  variables: string[];
  bodyTemplate: string;
  headerType?: HybridTemplateHeaderType;
  headerValue?: string | null;
  footerText?: string | null;
  buttons?: HybridTemplateButton[];
  sampleValues?: Record<string, string>;
  nicheId?: string | null;
}

export const CORE_HYBRID_TEMPLATES: HybridTemplateDefinition[] = [
  {
    slug: "welcome_triage",
    name: "Boas-vindas e Triagem Inicial",
    category: "UTILITY",
    metaTemplateName: "waesy_welcome_triage",
    metaLanguage: "pt_BR",
    variables: ["nome", "empresa"],
    bodyTemplate: "Olá, {{nome}}! Aqui é da {{empresa}}. Como posso te ajudar hoje?",
  },
  {
    slug: "proposal_ready",
    name: "Proposta Comercial Pronta",
    category: "UTILITY",
    metaTemplateName: "waesy_proposal_ready",
    metaLanguage: "pt_BR",
    variables: ["nome", "titulo", "link"],
    bodyTemplate:
      "Olá, {{nome}}! Sua proposta *{{titulo}}* está pronta. Confira os detalhes e aprove online: {{link}}",
  },
  {
    slug: "payment_reminder",
    name: "Lembrete de Pagamento",
    category: "UTILITY",
    metaTemplateName: "waesy_payment_reminder",
    metaLanguage: "pt_BR",
    variables: ["nome", "valor", "vencimento"],
    bodyTemplate:
      "Olá, {{nome}}. Lembramos que o pagamento de {{valor}} tem vencimento em {{vencimento}}.",
  },
  {
    slug: "breakup_followup",
    name: "Follow-up Anti-Vácuo",
    category: "UTILITY",
    metaTemplateName: "waesy_breakup_followup",
    metaLanguage: "pt_BR",
    variables: ["nome", "assunto"],
    bodyTemplate:
      "Oi, {{nome}}! Como não tivemos retorno sobre {{assunto}}, vou encerrar este atendimento por aqui para não incomodar. Quando quiser retomar, é só responder esta mensagem.",
  },
  {
    slug: "review_booster_invite",
    name: "Convite de Avaliação Pós-Experiência",
    category: "UTILITY",
    metaTemplateName: "waesy_review_booster",
    metaLanguage: "pt_BR",
    variables: ["nome", "empresa", "link"],
    bodyTemplate:
      "Olá, {{nome}}! Como foi sua experiência com a {{empresa}}? Sua opinião em 30 segundos ajuda muito: {{link}}",
  },
];

export function extractTemplateVariables(...texts: Array<string | null | undefined>): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  for (const raw of texts) {
    if (!raw) continue;
    let match: RegExpExecArray | null;
    while ((match = re.exec(raw)) !== null) {
      const key = match[1].toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        found.push(key);
      }
    }
  }
  return found;
}

export function interpolateDynamicTemplateText(
  rawText: string,
  variables: Record<string, string | number | null | undefined>,
  fallbackValues?: Record<string, string>,
  keepUnmatchedTokens = false,
): string {
  if (!rawText) return "";
  return rawText.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, rawKey: string) => {
    const key = rawKey.toLowerCase();
    const direct = variables[rawKey] ?? variables[key];
    if (direct !== undefined && direct !== null && String(direct).trim().length > 0) {
      return String(direct).trim();
    }
    const fallback = fallbackValues?.[rawKey] ?? fallbackValues?.[key];
    if (fallback !== undefined && String(fallback).trim().length > 0) {
      return String(fallback).trim();
    }
    return keepUnmatchedTokens ? full : "";
  });
}

export function mapLocalCategoryToMetaCategory(category?: string | null): "UTILITY" | "MARKETING" | "AUTHENTICATION" {
  const c = String(category || "").toLowerCase().trim();
  if (c === "authentication" || c === "autenticacao" || c === "otp") return "AUTHENTICATION";
  if (c === "marketing" || c === "promocao" || c === "pos_venda" || c === "orcamento") return "MARKETING";
  return "UTILITY";
}

export function mapMetaGraphStatusToLocal(rawStatus?: string | null): HybridTemplateMetaStatus {
  const normalized = String(rawStatus || "").toUpperCase().trim();
  if (normalized === "APPROVED") return "approved";
  if (normalized === "PENDING" || normalized === "IN_APPEAL") return "pending";
  if (normalized === "REJECTED" || normalized === "DISABLED" || normalized === "PAUSED") return "rejected";
  if (normalized === "DRAFT") return "draft";
  return "local";
}

export function formatMetaSyncStatusLabel(status?: string | null): string {
  const s = String(status || "local").toLowerCase().trim();
  if (s === "approved") return "Aprovado";
  if (s === "pending") return "Em Análise";
  if (s === "rejected") return "Rejeitado";
  if (s === "draft") return "Rascunho";
  return "Pronto no /atalho";
}

export function sanitizeMetaTemplateSlug(raw: string): string {
  const cleaned = String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 512);
  return cleaned || "template_atendimento";
}

export function resolveHybridTemplateBySlug(slug: string): HybridTemplateDefinition | null {
  return CORE_HYBRID_TEMPLATES.find((t) => t.slug === slug) || null;
}

export function buildHybridTemplateFromQuickAnswer(
  row: {
    shortcut: string;
    title?: string | null;
    message: string;
    category?: string | null;
    media_url?: string | null;
    header_type?: string | null;
    header_value?: string | null;
    footer_text?: string | null;
    buttons_json?: unknown;
    sample_values_json?: unknown;
    meta_template_name?: string | null;
    meta_language?: string | null;
    niche_id?: string | null;
  },
  storeName?: string | null,
): HybridTemplateDefinition {
  const headerType = (["none", "text", "image", "video", "document"].includes(String(row.header_type || ""))
    ? row.header_type
    : row.media_url
      ? "image"
      : row.title
        ? "text"
        : "none") as HybridTemplateHeaderType;
  const headerValue = row.header_value || row.media_url || (headerType === "text" ? row.title || null : null);
  const buttons: HybridTemplateButton[] = Array.isArray(row.buttons_json)
    ? (row.buttons_json as any[])
        .filter((b) => b && typeof b.label === "string" && b.label.trim().length > 0)
        .slice(0, 3)
        .map((b) => ({
          type: (["quick_reply", "url", "phone", "pix_copy"].includes(String(b.type))
            ? b.type
            : "quick_reply") as HybridTemplateButtonKind,
          label: String(b.label).trim(),
          ...(typeof b.value === "string" && b.value.trim() ? { value: b.value.trim() } : {}),
        }))
    : [];
  const sampleValues =
    row.sample_values_json && typeof row.sample_values_json === "object"
      ? (row.sample_values_json as Record<string, string>)
      : undefined;
  const safeFooter =
    row.footer_text && !/waesy/i.test(row.footer_text)
      ? row.footer_text.trim()
      : String(storeName || "").trim() || null;
  const variables = extractTemplateVariables(
    headerType === "text" ? headerValue : null,
    row.message,
    safeFooter,
    ...buttons.map((b) => b.value),
  );

  return {
    slug: row.shortcut,
    name: row.title || row.shortcut,
    category: mapLocalCategoryToMetaCategory(row.category),
    metaTemplateName: sanitizeMetaTemplateSlug(row.meta_template_name || row.shortcut),
    metaLanguage: row.meta_language || "pt_BR",
    variables,
    bodyTemplate: row.message,
    headerType,
    headerValue,
    footerText: safeFooter,
    buttons,
    sampleValues,
    nicheId: row.niche_id || null,
  };
}

/**
 * Gera payload oficial da Meta Graph API v20.0 (`POST /{waba_id}/message_templates`)
 * convertendo variáveis nomeadas `{{nome_cliente}}` em placeholders posicionais `{{1}}..{{n}}` + exemplos.
 */
export function buildMetaTemplateSubmissionPayload(params: {
  template: HybridTemplateDefinition;
  sampleValues?: Record<string, string>;
  storeName?: string | null;
}) {
  const { template } = params;
  const samples: Record<string, string> = {
    ...(template.sampleValues || {}),
    ...(params.sampleValues || {}),
    ...(params.storeName ? { loja: params.storeName, empresa: params.storeName } : {}),
  };

  const components: Array<Record<string, unknown>> = [];

  if (template.headerType === "text" && template.headerValue?.trim()) {
    const headerVars = extractTemplateVariables(template.headerValue);
    let headerText = template.headerValue.trim();
    const headerExamples: string[] = [];
    headerVars.forEach((vKey, i) => {
      headerText = headerText.replace(new RegExp(`\\{\\{\\s*${vKey}\\s*\\}\\}`, "gi"), `{{${i + 1}}}`);
      headerExamples.push(samples[vKey] || `exemplo_${vKey}`);
    });
    components.push({
      type: "HEADER",
      format: "TEXT",
      text: headerText.slice(0, 60),
      ...(headerExamples.length > 0 ? { example: { header_text: headerExamples } } : {}),
    });
  } else if (
    (template.headerType === "image" || template.headerType === "video" || template.headerType === "document") &&
    template.headerValue?.trim()
  ) {
    components.push({
      type: "HEADER",
      format: template.headerType.toUpperCase(),
      example: { header_handle: [template.headerValue.trim()] },
    });
  }

  const bodyVars = extractTemplateVariables(template.bodyTemplate);
  let numberedBody = template.bodyTemplate;
  const bodyExamples: string[] = [];
  bodyVars.forEach((vKey, idx) => {
    numberedBody = numberedBody.replace(new RegExp(`\\{\\{\\s*${vKey}\\s*\\}\\}`, "gi"), `{{${idx + 1}}}`);
    bodyExamples.push(samples[vKey] || `exemplo_${vKey}`);
  });
  components.push({
    type: "BODY",
    text: numberedBody.slice(0, 1024),
    ...(bodyExamples.length > 0 ? { example: { body_text: [bodyExamples] } } : {}),
  });

  if (template.footerText?.trim()) {
    components.push({
      type: "FOOTER",
      text: template.footerText.trim().slice(0, 60),
    });
  }

  if (Array.isArray(template.buttons) && template.buttons.length > 0) {
    const metaButtons = template.buttons.slice(0, 3).map((btn) => {
      if (btn.type === "url") {
        const rawUrl = (btn.value || "").trim() || "https://app.empresa.com";
        const urlVars = extractTemplateVariables(rawUrl);
        let urlPattern = rawUrl;
        const exampleUrl = interpolateDynamicTemplateText(rawUrl, samples, undefined, false) || "https://app.empresa.com";
        urlVars.forEach((vKey, i) => {
          urlPattern = urlPattern.replace(new RegExp(`\\{\\{\\s*${vKey}\\s*\\}\\}`, "gi"), `{{${i + 1}}}`);
        });
        return {
          type: "URL",
          text: btn.label.slice(0, 25),
          url: urlPattern,
          ...(urlVars.length > 0 ? { example: [exampleUrl] } : {}),
        };
      }
      if (btn.type === "phone") {
        return {
          type: "PHONE_NUMBER",
          text: btn.label.slice(0, 25),
          phone_number: (btn.value || "+5500000000000").replace(/[^\d+]/g, ""),
        };
      }
      if (btn.type === "pix_copy") {
        return {
          type: "COPY_CODE",
          example: (btn.value || "00020126360014BR.GOV.BCB.PIX").slice(0, 15),
        };
      }
      return {
        type: "QUICK_REPLY",
        text: btn.label.slice(0, 25),
      };
    });
    components.push({ type: "BUTTONS", buttons: metaButtons });
  }

  return {
    name: sanitizeMetaTemplateSlug(template.metaTemplateName || template.slug),
    language: template.metaLanguage || "pt_BR",
    category: template.category,
    components,
  };
}

export function renderHybridTemplateText(
  template: HybridTemplateDefinition,
  variables: Record<string, string | number | null | undefined>,
): string {
  const varsObj: Record<string, string | number | null | undefined> = { ...variables };
  template.variables.forEach((key, idx) => {
    if (varsObj[key] === undefined && variables[String(idx + 1)] !== undefined) {
      varsObj[key] = variables[String(idx + 1)];
    }
  });
  let rendered = interpolateDynamicTemplateText(template.bodyTemplate, varsObj, undefined, false);
  template.variables.forEach((key, idx) => {
    const val = String(varsObj[key] ?? "").trim();
    rendered = rendered.replaceAll(`{{${idx + 1}}}`, val);
  });
  return rendered.replace(/\{\{[^}]+\}\}/g, "").trim();
}

export type HybridTemplateRenderResult =
  | {
      mode: "meta_template";
      renderedText: string;
      template: {
        name: string;
        language: { code: string };
        components: Array<Record<string, unknown>>;
      };
    }
  | {
      mode: "media";
      mediaType: "image" | "video" | "document";
      mediaUrl: string;
      renderedText: string;
      footerText?: string | null;
      buttons?: HybridTemplateButton[];
    }
  | {
      mode: "text";
      renderedText: string;
      footerText?: string | null;
      buttons?: HybridTemplateButton[];
    };

export function renderHybridTemplateForProvider(params: {
  template: HybridTemplateDefinition;
  provider: string;
  variables: Record<string, string | number | null | undefined>;
}): HybridTemplateRenderResult {
  const renderedBody = renderHybridTemplateText(params.template, params.variables);
  const renderedHeaderText =
    params.template.headerType === "text" && params.template.headerValue
      ? interpolateDynamicTemplateText(params.template.headerValue, params.variables, undefined, false).trim()
      : "";
  const renderedFooter = params.template.footerText
    ? interpolateDynamicTemplateText(params.template.footerText, params.variables, undefined, false).trim()
    : "";
  const resolvedButtons: HybridTemplateButton[] = (params.template.buttons || []).slice(0, 3).map((b) => ({
    type: b.type,
    label: interpolateDynamicTemplateText(b.label, params.variables, undefined, false).trim() || b.label,
    ...(b.value
      ? { value: interpolateDynamicTemplateText(b.value, params.variables, undefined, false).trim() }
      : {}),
  }));

  if (params.provider === "meta_cloud_api") {
    const components: Array<Record<string, unknown>> = [];

    if (
      (params.template.headerType === "image" ||
        params.template.headerType === "video" ||
        params.template.headerType === "document") &&
      params.template.headerValue?.trim()
    ) {
      const mediaKind = params.template.headerType;
      components.push({
        type: "header",
        parameters: [{ type: mediaKind, [mediaKind]: { link: params.template.headerValue.trim() } }],
      });
    } else if (params.template.headerType === "text" && params.template.headerValue) {
      const hVars = extractTemplateVariables(params.template.headerValue);
      if (hVars.length > 0) {
        components.push({
          type: "header",
          parameters: hVars.map((k) => ({
            type: "text",
            text: String(params.variables[k] ?? "-").trim() || "-",
          })),
        });
      }
    }

    const bodyKeys =
      params.template.variables.length > 0
        ? params.template.variables
        : extractTemplateVariables(params.template.bodyTemplate);
    const orderedParams = bodyKeys.map((key, idx) => ({
      type: "text" as const,
      text: String(params.variables[key] ?? params.variables[String(idx + 1)] ?? "-").trim() || "-",
    }));
    if (orderedParams.length > 0) {
      components.push({ type: "body", parameters: orderedParams });
    }

    resolvedButtons.forEach((btn, idx) => {
      if (btn.type === "url" && btn.value && extractTemplateVariables(params.template.buttons?.[idx]?.value).length > 0) {
        components.push({
          type: "button",
          sub_type: "url",
          index: String(idx),
          parameters: [{ type: "text", text: btn.value }],
        });
      } else if (btn.type === "pix_copy" && btn.value) {
        components.push({
          type: "button",
          sub_type: "copy_code",
          index: String(idx),
          parameters: [{ type: "coupon_code", coupon_code: btn.value }],
        });
      }
    });

    return {
      mode: "meta_template",
      renderedText: renderedBody,
      template: {
        name: params.template.metaTemplateName,
        language: { code: params.template.metaLanguage },
        components,
      },
    };
  }

  // Evolution API / WaSender / Canal direto: renderização nativa com cabeçalho, corpo, rodapé e CTAs
  const textParts: string[] = [];
  if (renderedHeaderText) textParts.push(`*${renderedHeaderText}*`);
  if (renderedBody) textParts.push(renderedBody);
  const ctaLines: string[] = [];
  for (const btn of resolvedButtons) {
    if (btn.type === "url" && btn.value) ctaLines.push(`• ${btn.label}: ${btn.value}`);
    else if (btn.type === "phone" && btn.value) ctaLines.push(`• ${btn.label}: ${btn.value}`);
    else if (btn.type === "pix_copy" && btn.value) ctaLines.push(`• ${btn.label} (Pix): ${btn.value}`);
  }
  if (ctaLines.length > 0) textParts.push(ctaLines.join("\n"));
  if (renderedFooter) textParts.push(`_${renderedFooter}_`);

  const composedText = textParts.join("\n\n").trim() || renderedBody;

  if (
    (params.template.headerType === "image" ||
      params.template.headerType === "video" ||
      params.template.headerType === "document") &&
    params.template.headerValue &&
    /^https?:\/\//i.test(params.template.headerValue.trim())
  ) {
    return {
      mode: "media",
      mediaType: params.template.headerType,
      mediaUrl: params.template.headerValue.trim(),
      renderedText: composedText,
      footerText: renderedFooter || null,
      buttons: resolvedButtons,
    };
  }

  return {
    mode: "text",
    renderedText: composedText,
    footerText: renderedFooter || null,
    buttons: resolvedButtons,
  };
}
