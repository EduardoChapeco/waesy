import type { StudioCanvasFormat, StudioDocumentKind } from "@/components/studio/WaesyStudioShell";
import { sanitizeDocumentHtml } from "@/components/studio/WaesyDocumentEditor";
import {
  addBlockToPage,
  createEmptyOmniPage,
  OmniPageDocumentSchema,
  type OmniPageDocument,
} from "@/types/omni-builder";

export type BuilderArtifactEngine = "omni_editor" | "document_studio";

export type BuilderArtifactFilterTab =
  | "all"
  | "sites"
  | "biolink"
  | "documents"
  | "presentations";

export type BuilderArtifactPreviewKind =
  | "site"
  | "biolink"
  | "a4"
  | "slides"
  | "table"
  | "social";

export interface BuilderArtifactRef {
  id: string;
  source?: string | null;
  docType?: string | null;
  subType?: string | null;
}

const OMNI_SITE_DOC_TYPES = new Set([
  "storefront",
  "biolink",
  "landing_page",
  "website",
  "pwa",
  "campaign",
  "seller_showcase",
  "institutional",
  "custom",
]);

function normalizeDocType(docType?: string | null): string {
  return String(docType || "document").trim().toLowerCase();
}

export function isOmniSiteArtifact(doc: Pick<BuilderArtifactRef, "source" | "docType">): boolean {
  if (doc.source === "experience_page") return true;
  return OMNI_SITE_DOC_TYPES.has(normalizeDocType(doc.docType));
}

export function resolveBuilderArtifactDestination(doc: BuilderArtifactRef): {
  engine: BuilderArtifactEngine;
  href: string;
  defaultCanvasFormat: StudioCanvasFormat;
  studioKind: StudioDocumentKind;
} {
  const normalized = normalizeDocType(doc.docType);
  if (isOmniSiteArtifact(doc)) {
    return {
      engine: "omni_editor",
      href: `/workspace/builder/${encodeURIComponent(doc.id)}/editor?from=builder`,
      defaultCanvasFormat: "web",
      studioKind: "documento",
    };
  }

  const isPresentation = normalized === "presentation";
  return {
    engine: "document_studio",
    href: `/workspace/builder?doc=${encodeURIComponent(doc.id)}`,
    defaultCanvasFormat: isPresentation ? "slides_16_9" : "a4",
    studioKind: isPresentation ? "apresentacao" : "documento",
  };
}

export function resolveArtifactFilterCategory(
  doc: Pick<BuilderArtifactRef, "source" | "docType">,
): Exclude<BuilderArtifactFilterTab, "all"> {
  const normalized = normalizeDocType(doc.docType);
  if (normalized === "biolink") return "biolink";
  if (isOmniSiteArtifact(doc)) return "sites";
  if (normalized === "presentation") return "presentations";
  return "documents";
}

export function resolveArtifactDisplayMeta(
  doc: Pick<BuilderArtifactRef, "source" | "docType" | "subType">,
): {
  typeLabel: string;
  actionLabel: string;
  previewKind: BuilderArtifactPreviewKind;
  formatTag: string;
} {
  const normalized = normalizeDocType(doc.docType);
  const sub = String(doc.subType || "").trim().toLowerCase();

  if (normalized === "biolink") {
    return {
      typeLabel: "Link na Bio",
      actionLabel: "Editar no OmniBuilder",
      previewKind: "biolink",
      formatTag: "Mobile",
    };
  }
  if (normalized === "storefront") {
    return {
      typeLabel: "Vitrine",
      actionLabel: "Editar no OmniBuilder",
      previewKind: "site",
      formatTag: "Site",
    };
  }
  if (normalized === "landing_page" || normalized === "campaign") {
    return {
      typeLabel: "Landing Page",
      actionLabel: "Editar no OmniBuilder",
      previewKind: "site",
      formatTag: "Site",
    };
  }
  if (isOmniSiteArtifact(doc)) {
    return {
      typeLabel: "Página Web",
      actionLabel: "Editar no OmniBuilder",
      previewKind: "site",
      formatTag: "Site",
    };
  }
  if (normalized === "presentation") {
    return {
      typeLabel: "Apresentação",
      actionLabel: "Abrir no Studio",
      previewKind: "slides",
      formatTag: "16:9",
    };
  }
  if (normalized === "briefing" || sub === "briefing") {
    return {
      typeLabel: "Briefing",
      actionLabel: "Abrir no Studio",
      previewKind: "a4",
      formatTag: "A4",
    };
  }
  if (normalized === "report" || sub === "report") {
    return {
      typeLabel: "Relatório",
      actionLabel: "Abrir no Studio",
      previewKind: "a4",
      formatTag: "A4",
    };
  }
  if (normalized === "spreadsheet") {
    return {
      typeLabel: "Planilha",
      actionLabel: "Abrir no Studio",
      previewKind: "table",
      formatTag: "A4",
    };
  }
  if (normalized === "social_post") {
    return {
      typeLabel: "Criativo Social",
      actionLabel: "Abrir no Studio",
      previewKind: "social",
      formatTag: "Post",
    };
  }
  return {
    typeLabel: "Documento",
    actionLabel: "Abrir no Studio",
    previewKind: "a4",
    formatTag: "A4",
  };
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Converte qualquer contentSchema estruturado (documento, apresentação 16:9, briefing,
 * relatório ou artefato do Copilot) em HTML WYSIWYG sanitizado para edição direta no TipTap.
 */
export function contentSchemaToStudioHtml(
  schema: Record<string, any> | null | undefined,
  fallbackTitle: string,
  docType?: string | null,
): string {
  const safeFallback = escapeHtml(fallbackTitle || "Documento");
  if (!schema || typeof schema !== "object") {
    return `<h1>${safeFallback}</h1><p></p>`;
  }

  if (typeof schema.html === "string" && schema.html.trim().length > 0) {
    return sanitizeDocumentHtml(schema.html);
  }

  const normalizedType = normalizeDocType(docType);

  if (normalizedType === "presentation" || (Array.isArray(schema.slides) && schema.slides.length > 0)) {
    const slides = Array.isArray(schema.slides) ? schema.slides : [];
    if (slides.length > 0) {
      return slides
        .map((slide: any, idx: number) => {
          const slideHeading = `<h1>${escapeHtml(slide?.title || `Slide ${idx + 1}`)}</h1>`;
          const slideSubtitle = slide?.subtitle ? `<p><em>${escapeHtml(slide.subtitle)}</em></p>` : "";
          const bullets = Array.isArray(slide?.bullets) && slide.bullets.length > 0
            ? `<ul>${slide.bullets.map((b: any) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`
            : "";
          const body = slide?.body ? `<p>${escapeHtml(slide.body)}</p>` : "";
          return `${slideHeading}${slideSubtitle}${body}${bullets}`;
        })
        .join('<hr data-page-break="true" class="waesy-page-break" />');
    }
  }

  const parts: string[] = [];
  if (typeof schema.executiveSummary === "string" && schema.executiveSummary.trim().length > 0) {
    parts.push(`<h1>${safeFallback}</h1>`);
    parts.push(`<blockquote><p>${escapeHtml(schema.executiveSummary)}</p></blockquote>`);
  }

  if (Array.isArray(schema.sections) && schema.sections.length > 0) {
    for (const sec of schema.sections) {
      if (sec?.heading) {
        parts.push(`<h2>${escapeHtml(sec.heading)}</h2>`);
      }
      if (Array.isArray(sec?.paragraphs)) {
        for (const p of sec.paragraphs) {
          parts.push(`<p>${escapeHtml(p)}</p>`);
        }
      } else if (sec?.body) {
        parts.push(`<p>${escapeHtml(sec.body)}</p>`);
      }
      if (Array.isArray(sec?.bullets) && sec.bullets.length > 0) {
        parts.push(`<ul>${sec.bullets.map((b: any) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`);
      }
      if (sec?.callout) {
        parts.push(`<blockquote><p>${escapeHtml(sec.callout)}</p></blockquote>`);
      }
    }
    return parts.join("");
  }

  if (typeof schema.body === "string" && schema.body.trim().length > 0) {
    return sanitizeDocumentHtml(schema.body);
  }

  if (typeof schema.caption === "string" || typeof schema.copyFeed === "string") {
    const headline = schema.headline ? `<h2>${escapeHtml(schema.headline)}</h2>` : "";
    const text = schema.copyFeed || schema.caption || "";
    return `${headline}<p>${escapeHtml(text)}</p>`;
  }

  if (parts.length > 0) {
    return parts.join("");
  }

  return `<h1>${safeFallback}</h1><p></p>`;
}

export function formatBuilderUpdatedAt(isoDate?: string | null): string {
  if (!isoDate) return "Sem data";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "Sem data";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export function slugifyBuilderTitle(title: string): string {
  const base = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || "pagina"}-${suffix}`;
}

/**
 * Hidrata um OmniPageDocument válido a partir de artefato legado `website`
 * salvo em `workspace_builder_documents` (preservando seções hero/features/cta geradas pelo Copilot).
 */
export function hydrateOmniPageFromLegacySchema(doc: {
  id: string;
  storeId?: string | null;
  slug?: string | null;
  title?: string | null;
  contentSchema?: Record<string, any> | null;
}): OmniPageDocument {
  const parsed = OmniPageDocumentSchema.safeParse(doc.contentSchema?.omniPage);
  if (parsed.success) {
    return {
      ...parsed.data,
      id: doc.id,
      store_id: doc.storeId || parsed.data.store_id,
    };
  }

  let page: OmniPageDocument = {
    ...createEmptyOmniPage(doc.slug || "pagina", doc.title || "Página", "general"),
    id: doc.id,
    store_id: doc.storeId || undefined,
  };

  const legacySections = Array.isArray(doc.contentSchema?.sections)
    ? doc.contentSchema.sections
    : [];

  for (const sec of legacySections) {
    const secType = String(sec?.type || "").toLowerCase();
    const content = (sec?.content && typeof sec.content === "object" ? sec.content : {}) as Record<string, any>;
    if (secType === "hero") {
      page = addBlockToPage(page, "hero_minimal_split", {
        headline: String(sec?.title || doc.title || "Página Oficial"),
        subheadline: String(sec?.subtitle || ""),
        ctaText: String(content.ctaPrimaryText || "Saiba Mais"),
        ctaUrl: String(content.ctaPrimaryUrl || "#catalogo"),
      });
    } else if (secType === "features") {
      const items = Array.isArray(content.items) ? content.items : [];
      page = addBlockToPage(page, "software_feature_tabs", {
        title: String(sec?.title || "Diferenciais"),
        features: items.map((it: any, idx: number) => ({
          id: `feat-${idx + 1}`,
          title: String(it?.title || `Recurso ${idx + 1}`),
          description: String(it?.description || ""),
        })),
      });
    } else if (secType === "cta") {
      page = addBlockToPage(page, "contact_form_direct", {
        title: String(sec?.title || "Fale com nossa equipe"),
        ctaText: String(content.buttonText || "Solicitar Atendimento"),
      });
    }
  }

  return page;
}
