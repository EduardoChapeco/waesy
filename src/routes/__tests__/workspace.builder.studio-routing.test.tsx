import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  contentSchemaToStudioHtml,
  hydrateOmniPageFromLegacySchema,
  isOmniSiteArtifact,
  resolveArtifactDisplayMeta,
  resolveBuilderArtifactDestination,
} from "@/lib/builder/builder-artifact-router";
import { OmniPageDocumentSchema } from "@/types/omni-builder";

const {
  mockSearch,
  mockNavigate,
  mockQueryState,
} = vi.hoisted(() => ({
  mockSearch: vi.fn<() => { doc?: string }>(() => ({ doc: undefined })),
  mockNavigate: vi.fn(),
  mockQueryState: {
    docs: [] as any[],
    activeDoc: null as any,
    isListLoading: false,
    isDocLoading: false,
  },
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: (_routePath: string) => (config: any) => ({
    ...config,
    options: config,
    useSearch: () => mockSearch(),
  }),
  useNavigate: () => mockNavigate,
  Link: ({ children, to, params, search, ...rest }: any) => {
    let href = String(to || "");
    if (params && typeof params === "object") {
      for (const [key, val] of Object.entries(params)) {
        href = href.replace(`$${key}`, encodeURIComponent(String(val)));
      }
    }
    if (search && typeof search === "object") {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(search)) {
        if (v !== undefined && v !== null) qs.set(k, String(v));
      }
      const encoded = qs.toString();
      if (encoded) href = `${href}?${encoded}`;
    }
    return React.createElement("a", { href, ...rest }, children);
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: { queryKey: unknown[]; enabled?: boolean }) => {
    const key = String(opts.queryKey?.[0] || "");
    if (key === "unified-builder-documents") {
      return {
        data: mockQueryState.docs,
        isLoading: mockQueryState.isListLoading,
        isError: false,
        refetch: vi.fn(),
      };
    }
    if (key === "workspace-builder-doc") {
      if (opts.enabled === false) {
        return { data: undefined, isLoading: false, isError: false, refetch: vi.fn() };
      }
      return {
        data: mockQueryState.activeDoc,
        isLoading: mockQueryState.isDocLoading,
        isError: false,
        refetch: vi.fn(),
      };
    }
    return { data: null, isLoading: false, isError: false, refetch: vi.fn() };
  },
}));

vi.mock("@/components/studio/WaesyDocumentEditor", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/studio/WaesyDocumentEditor")>();
  return {
    ...actual,
    WaesyDocumentEditor: ({
      value,
      placeholder,
      paperId,
      canvasMode,
    }: {
      value: string;
      placeholder?: string;
      paperId?: string;
      canvasMode?: string;
    }) =>
      React.createElement(
        "div",
        {
          id: paperId,
          "data-testid": "waesy-tiptap-editor",
          "data-placeholder": placeholder || "",
          "data-canvas-mode": canvasMode || "a4",
        },
        value,
      ),
  };
});

vi.mock("@/services/builder-copilot-bridge", () => ({
  listUnifiedBuilderDocumentsFn: vi.fn(async () => []),
  getBuilderDocumentFn: vi.fn(async () => null),
  updateBuilderDocumentFn: vi.fn(async () => null),
  createBuilderDocumentFn: vi.fn(async () => null),
}));

vi.mock("@/services/builder.functions", () => ({
  createExperienceDocument: vi.fn(async () => ({ data: { id: "new-site-id" } })),
}));

vi.mock("@/services/brand-kit.functions", () => ({
  getStoreBrandKit: vi.fn(async () => null),
}));

vi.mock("@/lib/pdf-export", () => ({
  exportElementAsImage: vi.fn(async () => undefined),
  exportElementAsPdf: vi.fn(async () => undefined),
}));

import { WorkspaceBuilderIndexPage } from "@/routes/workspace.builder.index";

const DOC_UUID = "c24ffd60-d486-4c3b-8cae-50045063310a";
const PRES_UUID = "d35ffe71-e597-4d4c-9dbf-61156174421b";
const SITE_UUID = "a11aab10-1234-4c3b-8cae-50045063310a";
const BIO_UUID = "b22bbc20-5678-4c3b-8cae-50045063310a";

describe("Workspace Builder — Zero JSON Cru, Roteamento Inteligente & Catálogo Limpo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearch.mockReturnValue({ doc: undefined });
    mockQueryState.isListLoading = false;
    mockQueryState.isDocLoading = false;
    mockQueryState.activeDoc = null;
    mockQueryState.docs = [
      {
        id: DOC_UUID,
        source: "workspace_builder",
        docType: "document",
        title: "Novo Documento Executivo",
        slug: "novo-documento-executivo",
        updatedAt: "2026-11-23T12:00:00.000Z",
        editorHref: `/workspace/builder?doc=${DOC_UUID}`,
      },
      {
        id: PRES_UUID,
        source: "workspace_builder",
        docType: "presentation",
        title: "Deck Comercial 2026",
        slug: "deck-comercial-2026",
        updatedAt: "2026-11-23T11:30:00.000Z",
        editorHref: `/workspace/builder?doc=${PRES_UUID}`,
      },
      {
        id: BIO_UUID,
        source: "experience_page",
        docType: "biolink",
        title: "Link da Bio Oficial",
        slug: "link-da-bio-oficial",
        updatedAt: "2026-11-23T10:00:00.000Z",
        editorHref: `/workspace/builder/${BIO_UUID}/editor`,
      },
      {
        id: SITE_UUID,
        source: "experience_page",
        docType: "storefront",
        title: "Vitrine Principal da Loja",
        slug: "vitrine-principal",
        updatedAt: "2026-11-23T09:00:00.000Z",
        editorHref: `/workspace/builder/${SITE_UUID}/editor`,
      },
    ];
  });

  it("classifica e roteia corretamente storefronts/biolinks/landing_pages para OmniEditor e documentos/apresentações/briefings/relatórios para Waesy Studio", () => {
    expect(isOmniSiteArtifact({ source: "experience_page", docType: "storefront" })).toBe(true);
    expect(isOmniSiteArtifact({ source: "experience_page", docType: "biolink" })).toBe(true);
    expect(isOmniSiteArtifact({ source: "workspace_builder", docType: "landing_page" })).toBe(true);
    expect(isOmniSiteArtifact({ source: "workspace_builder", docType: "document" })).toBe(false);
    expect(isOmniSiteArtifact({ source: "workspace_builder", docType: "presentation" })).toBe(false);
    expect(isOmniSiteArtifact({ source: "workspace_builder", docType: "briefing" })).toBe(false);
    expect(isOmniSiteArtifact({ source: "workspace_builder", docType: "report" })).toBe(false);

    const storefrontDest = resolveBuilderArtifactDestination({
      id: SITE_UUID,
      source: "experience_page",
      docType: "storefront",
    });
    expect(storefrontDest.engine).toBe("omni_editor");
    expect(storefrontDest.href).toBe(`/workspace/builder/${SITE_UUID}/editor?from=builder`);

    const biolinkDest = resolveBuilderArtifactDestination({
      id: BIO_UUID,
      source: "experience_page",
      docType: "biolink",
    });
    expect(biolinkDest.engine).toBe("omni_editor");
    expect(biolinkDest.href).toBe(`/workspace/builder/${BIO_UUID}/editor?from=builder`);

    const docDest = resolveBuilderArtifactDestination({
      id: DOC_UUID,
      source: "workspace_builder",
      docType: "document",
    });
    expect(docDest.engine).toBe("document_studio");
    expect(docDest.defaultCanvasFormat).toBe("a4");
    expect(docDest.studioKind).toBe("documento");

    const presDest = resolveBuilderArtifactDestination({
      id: PRES_UUID,
      source: "workspace_builder",
      docType: "presentation",
    });
    expect(presDest.engine).toBe("document_studio");
    expect(presDest.defaultCanvasFormat).toBe("slides_16_9");
    expect(presDest.studioKind).toBe("apresentacao");

    expect(resolveArtifactDisplayMeta({ docType: "briefing" }).typeLabel).toBe("Briefing");
    expect(resolveArtifactDisplayMeta({ docType: "report" }).typeLabel).toBe("Relatório");
  });

  it("converte contentSchema estruturado (seções e slides 16:9) em HTML WYSIWYG sanitizado sem vazar XSS ou JSON cru", () => {
    const docHtml = contentSchemaToStudioHtml(
      {
        sections: [
          {
            heading: "1. Objetivo",
            paragraphs: ["Descreva aqui os objetivos e entregas."],
            bullets: ["Entrega A", "Entrega B"],
          },
        ],
      },
      "Plano",
      "document",
    );
    expect(docHtml).toContain("<h2>1. Objetivo</h2>");
    expect(docHtml).toContain("<li>Entrega A</li>");
    expect(docHtml).not.toContain('"sections"');

    const slidesHtml = contentSchemaToStudioHtml(
      {
        slides: [
          { title: "Capa Executiva", subtitle: "Q4 2026", bullets: ["Receita", "Margem"] },
          { title: "Próximos Passos", bullets: ["Ativar canal"] },
        ],
      },
      "Deck",
      "presentation",
    );
    expect(slidesHtml).toContain("<h1>Capa Executiva</h1>");
    expect(slidesHtml).toContain('data-page-break="true"');
    expect(slidesHtml).toContain("<h1>Próximos Passos</h1>");

    const sanitized = contentSchemaToStudioHtml(
      { html: "<p>Seguro</p><script>alert(1)</script>" },
      "Doc",
      "document",
    );
    expect(sanitized).toBe("<p>Seguro</p>");
  });

  it("renderiza o catálogo de /workspace/builder sem JSON textarea, sem 'WORKSPACE BUILDERS', sem 'Copilot' solto e com apenas 1 CTA primário", () => {
    const html = renderToStaticMarkup(React.createElement(WorkspaceBuilderIndexPage));

    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Estrutura Editável (JSON)");
    expect(html).not.toContain("WORKSPACE BUILDERS");
    expect(html).not.toContain("Copilot");

    // Cabeçalho limpo, busca e filtros por tipo
    expect(html).toContain("Projetos e Documentos");
    expect(html).toContain("Novo Projeto");
    expect(html).toContain("Sites e Páginas");
    expect(html).toContain("Bio Links");
    expect(html).toContain("Documentos");
    expect(html).toContain("Apresentações");

    // Links delegam storefront/biolink para OmniEditor e document/presentation para Waesy Studio
    expect(html).toContain(`/workspace/builder/${SITE_UUID}/editor?from=builder`);
    expect(html).toContain(`/workspace/builder/${BIO_UUID}/editor?from=builder`);
    expect(html).toContain(`/workspace/builder?doc=${DOC_UUID}`);
    expect(html).toContain(`/workspace/builder?doc=${PRES_UUID}`);

    // No máximo 1 botão primário (bg-primary text-primary-foreground) na tela
    const primaryButtonMatches = html.match(/bg-primary text-primary-foreground/g) || [];
    expect(primaryButtonMatches.length).toBe(1);
  });

  it("renderiza documento no Waesy Studio Full-Page (WaesyStudioShell + TipTap A4) sem nenhum <textarea> de JSON cru", () => {
    mockSearch.mockReturnValue({ doc: DOC_UUID });
    mockQueryState.activeDoc = {
      id: DOC_UUID,
      docType: "document",
      title: "Novo Documento Executivo",
      contentSchema: {
        sections: [
          {
            heading: "1. Objetivo",
            paragraphs: ["Descreva aqui os objetivos e entregas deste documento."],
          },
        ],
      },
    };

    const html = renderToStaticMarkup(React.createElement(WorkspaceBuilderIndexPage));

    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Estrutura Editável (JSON)");
    expect(html).toContain('data-studio-format="a4"');
    expect(html).toContain('data-testid="waesy-tiptap-editor"');
    expect(html).toContain("PNG");
    expect(html).toContain("PDF");
    expect(html).toContain("Salvar");
  });

  it("renderiza apresentação no Waesy Studio Full-Page iniciando em formato 16:9 sem <textarea>", () => {
    mockSearch.mockReturnValue({ doc: PRES_UUID });
    mockQueryState.activeDoc = {
      id: PRES_UUID,
      docType: "presentation",
      title: "Deck Comercial 2026",
      contentSchema: {
        slides: [{ title: "Slide 1", bullets: ["Resumo executivo"] }],
      },
    };

    const html = renderToStaticMarkup(React.createElement(WorkspaceBuilderIndexPage));

    expect(html).not.toContain("<textarea");
    expect(html).toContain('data-studio-format="slides_16_9"');
    expect(html).toContain("Apresentação");
    expect(html).toContain('data-testid="waesy-tiptap-editor"');
  });

  it("delega storefront/biolink abertos via ?doc=<id> diretamente para o OmniEditor em vez de abrir editor de documento/JSON", () => {
    mockSearch.mockReturnValue({ doc: SITE_UUID });

    const html = renderToStaticMarkup(React.createElement(WorkspaceBuilderIndexPage));

    expect(html).not.toContain("<textarea");
    expect(html).not.toContain('data-testid="waesy-tiptap-editor"');
    expect(html).toContain("Abrindo Construtor de Páginas");
  });

  it("delega experiência Omni resolvida via fallback de experience_documents mesmo fora dos 50 primeiros itens do catálogo", () => {
    const deepSiteUuid = "f99ffe99-9999-4c3b-8cae-50045063310a";
    mockSearch.mockReturnValue({ doc: deepSiteUuid });
    mockQueryState.docs = [];
    mockQueryState.activeDoc = {
      id: deepSiteUuid,
      source: "experience_page",
      docType: "landing_page",
      title: "Landing Page Sazonal",
      contentSchema: {},
    };

    const html = renderToStaticMarkup(React.createElement(WorkspaceBuilderIndexPage));

    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Projeto não encontrado");
    expect(html).toContain("Abrindo Construtor de Páginas");
  });

  it("hidrata artefato legado website do Copilot em blocos reais do OmniPageDocumentSchema sem descartar seções", () => {
    const hydrated = hydrateOmniPageFromLegacySchema({
      id: SITE_UUID,
      storeId: "11111111-1111-4111-8111-111111111111",
      slug: "landing-viagens",
      title: "Agência Exemplo",
      contentSchema: {
        sections: [
          {
            type: "hero",
            title: "Viaje com Tranquilidade",
            subtitle: "Roteiros personalizados",
            content: { ctaPrimaryText: "Solicitar Cotação", ctaPrimaryUrl: "#cotacao" },
          },
          {
            type: "features",
            title: "Diferenciais",
            content: { items: [{ title: "Suporte 24h", description: "WhatsApp dedicado" }] },
          },
          {
            type: "cta",
            title: "Fale Conosco",
            content: { buttonText: "Abrir Atendimento" },
          },
        ],
      },
    });

    const parsed = OmniPageDocumentSchema.safeParse(hydrated);
    expect(parsed.success).toBe(true);
    expect(hydrated.blocks.map((b) => b.type)).toEqual([
      "hero_minimal_split",
      "software_feature_tabs",
      "contact_form_direct",
    ]);
  });

  it("direciona exportação PDF/PNG exclusivamente para a folha interna do editor (paperId) sem capturar toolbar nem competir CTAs primários", () => {
    mockSearch.mockReturnValue({ doc: DOC_UUID });
    mockQueryState.activeDoc = {
      id: DOC_UUID,
      docType: "document",
      title: "Relatório Trimestral",
      contentSchema: { html: "<h1>Relatório Trimestral</h1><p>Conteúdo limpo.</p>" },
    };

    const html = renderToStaticMarkup(React.createElement(WorkspaceBuilderIndexPage));
    expect(html).toContain('id="unified-builder-preview"');
    expect(html).toContain('data-canvas-mode="a4"');

    const editorSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/studio/WaesyDocumentEditor.tsx"),
      "utf8",
    );
    expect(editorSource).toContain("paperId?: string;");
    expect(editorSource).toContain("id={paperId}");
    expect(editorSource).not.toContain('variant={isPreview ? "default"');
  });

  it("mantém código-fonte livre de textarea de JSON cru, garante modo imersivo full-page e acesso multi-usuário seguro por loja no bridge", () => {
    const builderSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.builder.index.tsx"),
      "utf8",
    );
    expect(builderSource).not.toContain("<textarea");
    expect(builderSource).not.toContain("Estrutura Editável (JSON)");
    expect(builderSource).not.toContain("WORKSPACE BUILDERS");
    expect(builderSource).toContain("<WaesyStudioShell");
    expect(builderSource).toContain("<WaesyDocumentEditor");
    expect(builderSource).toContain("<OmniEditor");
    expect(builderSource).toContain('paperId={isVisualArtifact ? undefined : "unified-builder-preview"}');

    const workspaceShellSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.tsx"),
      "utf8",
    );
    expect(workspaceShellSource).toContain("isBuilderStudioDoc");
    expect(workspaceShellSource).toContain('routeSearchParams.get("doc")');

    const universalStudioSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/documents/UniversalDocumentStudio.tsx"),
      "utf8",
    );
    expect(universalStudioSource).not.toContain("HTMLTextAreaElement");
    expect(universalStudioSource).toContain("<WaesyDocumentEditor");

    const bridgeSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/builder-copilot-bridge.ts"),
      "utf8",
    );
    expect(bridgeSource).toContain('source: "experience_page" as const');
    expect(bridgeSource).toContain("author_profile_id.eq.");
    expect(bridgeSource).toContain("assertStoreAccess(identity, STAFF_ROLES, existing.store_id)");
  });
});
