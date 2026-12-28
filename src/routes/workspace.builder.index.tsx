import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Clock,
  Download,
  FileText,
  Globe,
  Link2,
  Loader2,
  Plus,
  Presentation,
  Search,
  SlidersHorizontal,
  Table2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/commerce/page-header";
import { EmptyState, ErrorState } from "@/components/state/states";
import { LoadingState } from "@/components/state/loading";
import {
  WaesyStudioShell,
  type StudioCanvasFormat,
} from "@/components/studio/WaesyStudioShell";
import {
  WaesyDocumentEditor,
  type DocumentPageSetup,
} from "@/components/studio/WaesyDocumentEditor";
import type { OmniPageDocument } from "@/components/builder/types";
import {
  createBuilderDocumentFn,
  getBuilderDocumentFn,
  listUnifiedBuilderDocumentsFn,
  updateBuilderDocumentFn,
} from "@/services/builder-copilot-bridge";
import { createExperienceDocument } from "@/services/builder.functions";
import { getStoreBrandKit } from "@/services/brand-kit.functions";
import { ArtifactCreativePost } from "@/components/chat/artifacts/ArtifactCreativePost";
import { ArtifactInteractiveTable } from "@/components/chat/artifacts/ArtifactInteractiveTable";
import { ArtifactTravelDossier } from "@/components/chat/artifacts/ArtifactTravelDossier";
import {
  contentSchemaToStudioHtml,
  formatBuilderUpdatedAt,
  hydrateOmniPageFromLegacySchema,
  isOmniSiteArtifact,
  resolveArtifactDisplayMeta,
  resolveArtifactFilterCategory,
  resolveBuilderArtifactDestination,
  slugifyBuilderTitle,
  type BuilderArtifactFilterTab,
  type BuilderArtifactPreviewKind,
} from "@/lib/builder/builder-artifact-router";
import { exportElementAsImage, exportElementAsPdf } from "@/lib/pdf-export";
import { cn, isUuid } from "@/lib/utils";

const OmniEditor = React.lazy(() =>
  import("@/components/builder/OmniEditor").then((m) => ({ default: m.OmniEditor })),
);

type NewProjectPresetId =
  | "document"
  | "presentation"
  | "briefing"
  | "landing_page"
  | "biolink";

const NEW_PROJECT_PRESETS: ReadonlyArray<{
  id: NewProjectPresetId;
  label: string;
  formatTag: string;
  defaultTitle: string;
}> = [
  { id: "document", label: "Documento", formatTag: "A4", defaultTitle: "Novo Documento" },
  { id: "presentation", label: "Apresentação", formatTag: "16:9", defaultTitle: "Nova Apresentação" },
  { id: "briefing", label: "Briefing / Relatório", formatTag: "A4", defaultTitle: "Novo Briefing" },
  { id: "landing_page", label: "Site / Landing Page", formatTag: "Site", defaultTitle: "Nova Página" },
  { id: "biolink", label: "Link na Bio", formatTag: "Mobile", defaultTitle: "Link na Bio" },
];

const FILTER_TABS: ReadonlyArray<{ id: BuilderArtifactFilterTab; label: string }> = [
  { id: "all", label: "Todos" },
  { id: "sites", label: "Sites e Páginas" },
  { id: "biolink", label: "Bio Links" },
  { id: "documents", label: "Documentos" },
  { id: "presentations", label: "Apresentações" },
];

function renderPresetIcon(id: NewProjectPresetId, className = "size-4") {
  switch (id) {
    case "presentation":
      return <Presentation className={className} />;
    case "landing_page":
      return <Globe className={className} />;
    case "biolink":
      return <Link2 className={className} />;
    default:
      return <FileText className={className} />;
  }
}

function ArtifactFormatThumbnail({
  previewKind,
  thumbnailUrl,
  title,
  formatTag,
}: {
  previewKind: BuilderArtifactPreviewKind;
  thumbnailUrl?: string | null;
  title: string;
  formatTag: string;
}) {
  if (thumbnailUrl) {
    return (
      <div className="relative h-28 w-full bg-muted/35 border-b border-border/60 overflow-hidden">
        <img
          src={thumbnailUrl}
          alt={title}
          className="h-full w-full object-cover"
          loading="lazy"
        />
        <span className="absolute top-3 right-3 rounded-md bg-background/90 px-2 py-1 text-2xs font-semibold text-foreground">
          {formatTag}
        </span>
      </div>
    );
  }

  return (
    <div className="relative h-28 w-full bg-muted/35 border-b border-border/60 px-4 py-3 flex items-center justify-center">
      {previewKind === "biolink" ? (
        <div className="w-16 h-20 rounded-xl bg-background/95 p-2 flex flex-col items-center gap-1">
          <div className="size-4 rounded-full bg-primary/20" />
          <div className="w-full h-1 rounded-full bg-muted" />
          <div className="w-full h-2 rounded-sm bg-muted/80" />
          <div className="w-full h-2 rounded-sm bg-muted/80" />
        </div>
      ) : previewKind === "site" ? (
        <div className="w-36 h-20 rounded-lg bg-background/95 p-2 flex flex-col gap-1">
          <div className="flex items-center gap-1">
            <span className="size-1 rounded-full bg-muted-foreground/30" />
            <span className="size-1 rounded-full bg-muted-foreground/30" />
            <span className="size-1 rounded-full bg-muted-foreground/30" />
          </div>
          <div className="w-full h-6 rounded-sm bg-primary/15" />
          <div className="flex gap-1 flex-1">
            <div className="flex-1 rounded-sm bg-muted/80" />
            <div className="flex-1 rounded-sm bg-muted/80" />
          </div>
        </div>
      ) : previewKind === "slides" ? (
        <div className="w-36 h-20 rounded-lg bg-background/95 p-2 flex flex-col justify-between">
          <div className="w-2/3 h-2 rounded-full bg-primary/25" />
          <div className="space-y-1">
            <div className="w-full h-1 rounded-full bg-muted" />
            <div className="w-4/5 h-1 rounded-full bg-muted" />
          </div>
          <div className="w-1/3 h-1 rounded-full bg-muted/70" />
        </div>
      ) : (
        <div className="w-20 h-20 rounded-md bg-background/95 p-2 flex flex-col gap-1">
          <div className="w-3/4 h-2 rounded-full bg-primary/25" />
          <div className="w-full h-1 rounded-full bg-muted" />
          <div className="w-full h-1 rounded-full bg-muted" />
          <div className="w-2/3 h-1 rounded-full bg-muted" />
        </div>
      )}

      <span className="absolute top-3 right-3 rounded-md bg-background/90 px-2 py-1 text-2xs font-semibold text-muted-foreground">
        {formatTag}
      </span>
    </div>
  );
}

function renderKindIcon(previewKind: BuilderArtifactPreviewKind) {
  switch (previewKind) {
    case "biolink":
      return <Link2 className="size-4 text-primary shrink-0" />;
    case "site":
      return <Globe className="size-4 text-primary shrink-0" />;
    case "slides":
      return <Presentation className="size-4 text-primary shrink-0" />;
    case "table":
      return <Table2 className="size-4 text-primary shrink-0" />;
    case "social":
      return <SlidersHorizontal className="size-4 text-primary shrink-0" />;
    default:
      return <FileText className="size-4 text-primary shrink-0" />;
  }
}

export const Route = createFileRoute("/workspace/builder/")({
  head: () => ({ meta: [{ title: "Projetos e Documentos | Workspace Waesy" }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    doc: typeof search.doc === "string" ? search.doc : undefined,
  }),
  component: WorkspaceBuilderIndexPage,
});

export function WorkspaceBuilderIndexPage() {
  const { doc: selectedDocId } = Route.useSearch();
  const navigate = useNavigate();

  const {
    data: docs = [],
    isLoading: isListLoading,
    isError: isListError,
    refetch: refetchDocs,
  } = useQuery({
    queryKey: ["unified-builder-documents"],
    queryFn: () => listUnifiedBuilderDocumentsFn(),
  });

  const matchingExperienceDoc = useMemo(
    () =>
      selectedDocId
        ? docs.find((d) => d.id === selectedDocId && isOmniSiteArtifact(d))
        : undefined,
    [docs, selectedDocId],
  );

  const hasValidDocUuid = isUuid(selectedDocId);

  const {
    data: activeDoc,
    isLoading: isDocLoading,
    isError: isDocError,
    refetch: refetchActiveDoc,
  } = useQuery({
    queryKey: ["workspace-builder-doc", selectedDocId],
    enabled: Boolean(hasValidDocUuid && !isListLoading && !matchingExperienceDoc),
    queryFn: () => getBuilderDocumentFn({ data: { documentId: selectedDocId! } }),
  });

  const resolvedExperienceRedirectId =
    matchingExperienceDoc?.id ||
    ((activeDoc as any)?.source === "experience_page" ? activeDoc?.id : undefined);

  // Redireciona automaticamente sites/vitrines/biolinks (da lista ou via fallback de experience_documents) para o OmniEditor Full-Page
  useEffect(() => {
    if (!resolvedExperienceRedirectId) return;
    navigate({
      to: "/workspace/builder/$documentId/editor",
      params: { documentId: resolvedExperienceRedirectId },
      search: { from: "builder" },
      replace: true,
    });
  }, [resolvedExperienceRedirectId, navigate]);

  const { data: brandKit } = useQuery({
    queryKey: ["builder-studio-brand-kit"],
    enabled: Boolean(hasValidDocUuid && !isListLoading && !resolvedExperienceRedirectId),
    queryFn: async () => {
      try {
        return await getStoreBrandKit();
      } catch {
        return null;
      }
    },
    staleTime: 300_000,
  });

  // Estado do Catálogo (busca, filtro, modal Novo Projeto)
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<BuilderArtifactFilterTab>("all");
  const [isNewDialogOpen, setIsNewDialogOpen] = useState(false);
  const [newPreset, setNewPreset] = useState<NewProjectPresetId>("document");
  const [newProjectTitle, setNewProjectTitle] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  // Estado do Studio Full-Page (WYSIWYG TipTap — derivado no primeiro render sem flash SSR)
  const initialDocDraft = useMemo(() => {
    if (!activeDoc) return null;
    const schema = (activeDoc.contentSchema || {}) as Record<string, any>;
    const dest = resolveBuilderArtifactDestination({
      id: activeDoc.id,
      source: "workspace_builder",
      docType: activeDoc.docType,
    });
    const savedFormat = schema?.studioMeta?.canvasFormat as StudioCanvasFormat | undefined;
    const savedPageSetup = schema?.studioMeta?.pageSetup as Partial<DocumentPageSetup> | undefined;
    return {
      docId: activeDoc.id,
      title: activeDoc.title || "",
      html: contentSchemaToStudioHtml(schema, activeDoc.title || "", activeDoc.docType),
      canvasFormat: (
        savedFormat === "a4" || savedFormat === "slides_16_9" || savedFormat === "web"
          ? savedFormat
          : dest.defaultCanvasFormat
      ) as StudioCanvasFormat,
      pageSetup: {
        margins: savedPageSetup?.margins || "normal",
        orientation: savedPageSetup?.orientation || "portrait",
        showHeaderFooter: Boolean(savedPageSetup?.showHeaderFooter),
        headerText: savedPageSetup?.headerText || "",
        footerText: savedPageSetup?.footerText || "",
      } as DocumentPageSetup,
    };
  }, [activeDoc]);

  const [draftOverride, setDraftOverride] = useState<{
    docId: string;
    title: string;
    html: string;
    canvasFormat: StudioCanvasFormat;
    pageSetup: DocumentPageSetup;
    dirty: boolean;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const activeDraft =
    draftOverride && initialDocDraft && draftOverride.docId === initialDocDraft.docId
      ? draftOverride
      : initialDocDraft
        ? { ...initialDocDraft, dirty: false }
        : null;

  const editTitle = activeDraft?.title ?? "";
  const editHtml = activeDraft?.html ?? "";
  const canvasFormat: StudioCanvasFormat = activeDraft?.canvasFormat ?? "a4";
  const pageSetup: DocumentPageSetup = activeDraft?.pageSetup ?? {
    margins: "normal",
    orientation: "portrait",
    showHeaderFooter: false,
    headerText: "",
    footerText: "",
  };
  const hasUnsavedChanges = Boolean(activeDraft?.dirty);

  const patchActiveDraft = useCallback(
    (patch: Partial<{ title: string; html: string; canvasFormat: StudioCanvasFormat; pageSetup: DocumentPageSetup }>) => {
      if (!initialDocDraft) return;
      setDraftOverride((prev) => {
        const base =
          prev && prev.docId === initialDocDraft.docId
            ? prev
            : { ...initialDocDraft, dirty: false };
        return { ...base, ...patch, dirty: true };
      });
    },
    [initialDocDraft],
  );

  const handleSaveChanges = useCallback(async () => {
    if (!activeDoc || isSaving) return;
    try {
      setIsSaving(true);
      const currentSchema =
        activeDoc.contentSchema && typeof activeDoc.contentSchema === "object"
          ? (activeDoc.contentSchema as Record<string, any>)
          : {};
      const nextSchema: Record<string, any> = {
        ...currentSchema,
        html: editHtml,
        studioMeta: {
          ...(currentSchema.studioMeta || {}),
          canvasFormat,
          pageSetup,
        },
      };
      if (activeDoc.docType === "social_post" || currentSchema.headline) {
        const plainText = editHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        nextSchema.headline = editTitle || currentSchema.headline || activeDoc.title;
        nextSchema.copyFeed = plainText;
        nextSchema.caption = plainText;
      }

      await updateBuilderDocumentFn({
        data: {
          documentId: activeDoc.id,
          title: editTitle.trim() || activeDoc.title,
          contentSchema: nextSchema,
        },
      });
      setDraftOverride((prev) => (prev ? { ...prev, dirty: false } : null));
      await Promise.all([refetchActiveDoc(), refetchDocs()]);
      toast.success("Documento salvo.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível salvar o documento.");
    } finally {
      setIsSaving(false);
    }
  }, [activeDoc, canvasFormat, editHtml, editTitle, isSaving, pageSetup, refetchActiveDoc, refetchDocs]);

  useEffect(() => {
    if (!activeDoc || isOmniSiteArtifact({ source: "workspace_builder", docType: activeDoc.docType })) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSaveChanges();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeDoc, handleSaveChanges]);

  const handleCreateProject = async () => {
    const presetConfig =
      NEW_PROJECT_PRESETS.find((p) => p.id === newPreset) || NEW_PROJECT_PRESETS[0];
    const resolvedTitle = newProjectTitle.trim() || presetConfig.defaultTitle;

    try {
      setIsCreating(true);
      if (newPreset === "landing_page" || newPreset === "biolink") {
        const res = await createExperienceDocument({
          data: {
            title: resolvedTitle,
            slug: slugifyBuilderTitle(resolvedTitle),
            document_type: newPreset,
          },
        });
        const createdId =
          (res as any)?.data?.document?.id || (res as any)?.data?.id || (res as any)?.id;
        if (!createdId) {
          throw new Error((res as any)?.error || "Não foi possível criar a página.");
        }
        setIsNewDialogOpen(false);
        setNewProjectTitle("");
        await refetchDocs();
        navigate({
          to: "/workspace/builder/$documentId/editor",
          params: { documentId: createdId },
          search: { from: "builder" },
        });
        toast.success("Página criada.");
        return;
      }

      const isPresentation = newPreset === "presentation";
      const isBriefing = newPreset === "briefing";
      const initialHtml = isPresentation
        ? `<h1>${resolvedTitle}</h1><p><em>Apresentação Executiva</em></p><ul><li>Contexto e objetivos</li><li>Principais entregas</li></ul><hr data-page-break="true" class="waesy-page-break" /><h1>Plano de Ação</h1><ul><li>Etapa 1</li><li>Etapa 2</li></ul>`
        : isBriefing
          ? `<h1>${resolvedTitle}</h1><h2>1. Contexto e Objetivo</h2><p>Descreva o objetivo principal e o público-alvo.</p><h2>2. Escopo e Entregáveis</h2><ul><li>Entregável principal</li><li>Prazo e responsáveis</li></ul>`
          : `<h1>${resolvedTitle}</h1><h2>1. Objetivo</h2><p>Comece a redigir este documento diretamente na folha A4.</p>`;

      const created = await createBuilderDocumentFn({
        data: {
          docType: isPresentation ? "presentation" : "document",
          title: resolvedTitle,
          contentSchema: {
            html: initialHtml,
            ...(isBriefing ? { subType: "briefing" } : {}),
            studioMeta: {
              canvasFormat: isPresentation ? "slides_16_9" : "a4",
            },
          },
          metadata: isBriefing ? { subType: "briefing" } : {},
          isPublic: false,
        },
      });

      setIsNewDialogOpen(false);
      setNewProjectTitle("");
      await refetchDocs();
      if (created?.id) {
        navigate({ to: "/workspace/builder", search: { doc: created.id } });
      }
      toast.success(isPresentation ? "Apresentação criada." : "Documento criado.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível criar o projeto.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleExportPdf = async () => {
    try {
      setIsExporting(true);
      const slug = (editTitle || activeDoc?.title || "documento-waesy")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 32);
      const orientation = canvasFormat === "slides_16_9" || pageSetup.orientation === "landscape" ? "l" : "p";
      await exportElementAsPdf("unified-builder-preview", `${slug}.pdf`, orientation);
      toast.success("PDF gerado.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao gerar PDF.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPng = async () => {
    try {
      setIsExporting(true);
      const slug = (editTitle || activeDoc?.title || "documento-waesy")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 32);
      await exportElementAsImage("unified-builder-preview", {
        filename: `${slug}.png`,
        scale: 2,
      });
      toast.success("Imagem PNG gerada.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao gerar PNG.");
    } finally {
      setIsExporting(false);
    }
  };

  const filterCounts = useMemo(() => {
    const counts: Record<BuilderArtifactFilterTab, number> = {
      all: docs.length,
      sites: 0,
      biolink: 0,
      documents: 0,
      presentations: 0,
    };
    for (const item of docs) {
      const cat = resolveArtifactFilterCategory(item);
      counts[cat] += 1;
    }
    return counts;
  }, [docs]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docs.filter((item) => {
      if (activeFilter !== "all" && resolveArtifactFilterCategory(item) !== activeFilter) {
        return false;
      }
      if (!q) return true;
      const meta = resolveArtifactDisplayMeta(item);
      return (
        item.title.toLowerCase().includes(q) ||
        (item.slug || "").toLowerCase().includes(q) ||
        meta.typeLabel.toLowerCase().includes(q)
      );
    });
  }, [activeFilter, docs, searchQuery]);

  // ---------------------------------------------------------------------------
  // MODO 1: Roteamento Direto de Site/BioLink para o OmniEditor Full-Page
  // ---------------------------------------------------------------------------
  if (resolvedExperienceRedirectId) {
    return <LoadingState label="Abrindo Construtor de Páginas…" />;
  }

  // ---------------------------------------------------------------------------
  // MODO 2: Edição Full-Page de Artefato Selecionado (?doc=<uuid>)
  // ---------------------------------------------------------------------------
  if (hasValidDocUuid) {
    if (isListLoading || isDocLoading) {
      return <LoadingState label="Abrindo Studio…" />;
    }

    if (isDocError || !activeDoc) {
      return (
        <div className="min-h-dvh flex flex-col items-center justify-center p-6 bg-background">
          <div className="max-w-md w-full space-y-4">
            <ErrorState
              title="Projeto não encontrado"
              description="O documento selecionado não está disponível ou você não possui permissão de acesso."
            />
            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate({ to: "/workspace/builder", search: { doc: undefined } })}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold"
              >
                Voltar aos Projetos
              </Button>
            </div>
          </div>
        </div>
      );
    }

    // Artefato web legado em workspace_builder_documents -> abre diretamente no OmniEditor Full-Page
    if (isOmniSiteArtifact({ source: "workspace_builder", docType: activeDoc.docType })) {
      const initialOmni: OmniPageDocument = hydrateOmniPageFromLegacySchema({
        id: activeDoc.id,
        storeId: activeDoc.storeId,
        slug: activeDoc.slug,
        title: activeDoc.title,
        contentSchema: activeDoc.contentSchema,
      });

      const handleSaveInlineOmni = async (omniDoc: OmniPageDocument) => {
        await updateBuilderDocumentFn({
          data: {
            documentId: activeDoc.id,
            title: omniDoc.title || activeDoc.title,
            contentSchema: {
              ...(activeDoc.contentSchema || {}),
              omniPage: omniDoc,
            },
          },
        });
        await Promise.all([refetchActiveDoc(), refetchDocs()]);
      };

      return (
        <div className="relative w-full h-screen overflow-hidden bg-background">
          <React.Suspense fallback={<LoadingState label="Abrindo Construtor de Páginas…" />}>
            <OmniEditor
              key={activeDoc.id}
              initialDocument={initialOmni}
              onSave={handleSaveInlineOmni}
              onPublish={handleSaveInlineOmni}
              onBack={() => navigate({ to: "/workspace/builder", search: { doc: undefined } })}
            />
          </React.Suspense>
        </div>
      );
    }

    // Documento / Apresentação / Briefing / Relatório -> Waesy Studio Full-Page (TipTap WYSIWYG)
    const destination = resolveBuilderArtifactDestination({
      id: activeDoc.id,
      source: "workspace_builder",
      docType: activeDoc.docType,
    });
    const schema: any = activeDoc.contentSchema || {};
    const isVisualArtifact =
      activeDoc.docType === "social_post" ||
      Boolean(schema.headline) ||
      (activeDoc.docType === "spreadsheet" && Array.isArray(schema.columns)) ||
      activeDoc.docType === "travel_itinerary";
    const resolvedBrandFont =
      (brandKit as any)?.typography?.bodyFont ||
      (brandKit as any)?.typography?.headingFont ||
      undefined;

    return (
      <WaesyStudioShell
        kind={destination.studioKind}
        title={editTitle}
        onTitleChange={(next) => patchActiveDraft({ title: next })}
        onBack={() => navigate({ to: "/workspace/builder", search: { doc: undefined } })}
        onSave={handleSaveChanges}
        isSaving={isSaving}
        hasUnsavedChanges={hasUnsavedChanges}
        canvasFormat={canvasFormat}
        onCanvasFormatChange={(nextFormat) => patchActiveDraft({ canvasFormat: nextFormat })}
        fullBleedCanvas={!isVisualArtifact}
        extraActions={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={isExporting}
              onClick={handleExportPng}
              className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2"
            >
              <Download className="size-4" />
              <span>PNG</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isExporting}
              onClick={handleExportPdf}
              className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2"
            >
              <FileText className="size-4" />
              <span>PDF</span>
            </Button>
          </>
        }
      >
        {isVisualArtifact && (
          <div id="unified-builder-preview" className="space-y-4">
            {activeDoc.docType === "social_post" || schema.headline ? (
              <ArtifactCreativePost
                title={editTitle || activeDoc.title}
                headline={schema.headline || activeDoc.title}
                subheadline={schema.copyFeed || schema.subheadline}
                ctaText={schema.callToAction || schema.ctaText}
                hashtags={schema.hashtags}
                caption={schema.copyFeed || schema.caption}
                imageUrl={schema.imageUrl}
              />
            ) : activeDoc.docType === "spreadsheet" && Array.isArray(schema.columns) ? (
              <ArtifactInteractiveTable
                title={editTitle || activeDoc.title}
                headers={schema.columns}
                rows={schema.rows || []}
                summary={schema.summary}
              />
            ) : (
              <ArtifactTravelDossier
                destination={schema.destination || activeDoc.title}
                daysCount={schema.days?.length || 3}
                estimatedBudgetCents={schema.estimatedBudgetCents}
                days={schema.days || []}
                pixCode={schema.pixCode}
              />
            )}
          </div>
        )}

        <WaesyDocumentEditor
          layoutMode={isVisualArtifact ? "card" : "word_header"}
          documentTitleHeader={isVisualArtifact ? undefined : editTitle || "Documento"}
          value={editHtml}
          onChange={(nextHtml) => patchActiveDraft({ html: nextHtml })}
          pageSetup={pageSetup}
          onPageSetupChange={(nextSetup) => patchActiveDraft({ pageSetup: nextSetup })}
          brandFontFamily={resolvedBrandFont}
          paperId={isVisualArtifact ? undefined : "unified-builder-preview"}
          canvasMode={canvasFormat}
          minHeightClass={isVisualArtifact ? "min-h-96" : "min-h-140"}
          placeholder={
            canvasFormat === "slides_16_9"
              ? "Edite seus slides diretamente no canvas 16:9..."
              : "Edite o conteúdo do documento diretamente nesta folha A4..."
          }
        />
      </WaesyStudioShell>
    );
  }

  // ---------------------------------------------------------------------------
  // MODO 3: Catálogo Limpo de Projetos e Documentos (1 CTA Primário)
  // ---------------------------------------------------------------------------
  if (isListLoading) {
    return <LoadingState label="Carregando projetos…" />;
  }

  if (isListError) {
    return (
      <ErrorState
        title="Não foi possível carregar os projetos"
        description="Tente recarregar a página para sincronizar seus sites e documentos."
      />
    );
  }

  return (
    <div className="space-y-6 pb-20 w-full px-0 sm:px-4 md:px-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <PageHeader title="Projetos e Documentos" />

        <Button
          type="button"
          onClick={() => setIsNewDialogOpen(true)}
          className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2"
        >
          <Plus className="size-4" />
          <span>Novo Projeto</span>
        </Button>
      </div>

      {/* Busca e Filtros por Tipo */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Buscar projetos e documentos"
            placeholder="Buscar projetos, sites ou documentos..."
            className="h-11 min-h-11 pl-10 rounded-lg text-xs"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filtrar por tipo">
          {FILTER_TABS.map((tab) => {
            const isSelected = activeFilter === tab.id;
            return (
              <Button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                variant={isSelected ? "secondary" : "outline"}
                onClick={() => setActiveFilter(tab.id)}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold shrink-0 gap-2"
              >
                <span>{tab.label}</span>
                <span className="text-muted-foreground tabular-nums">{filterCounts[tab.id]}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {/* Galeria Visual de Projetos */}
      {docs.length === 0 ? (
        <EmptyState
          title="Nenhum projeto salvo"
          description="Crie um documento, apresentação, site ou link na bio pelo botão Novo Projeto."
        />
      ) : filteredDocs.length === 0 ? (
        <div className="space-y-4">
          <EmptyState
            title="Nenhum projeto encontrado"
            description="Ajuste os termos da busca ou troque o filtro de formato."
          />
          <div className="flex justify-center">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSearchQuery("");
                setActiveFilter("all");
              }}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold"
            >
              Limpar filtros
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map((item) => {
            const meta = resolveArtifactDisplayMeta(item);
            const isSite = isOmniSiteArtifact(item);

            return (
              <article
                key={item.id}
                className="rounded-xl border border-border bg-card hover:border-primary/40 transition-colors motion-reduce:transition-none flex flex-col justify-between overflow-hidden"
              >
                <div>
                  <ArtifactFormatThumbnail
                    previewKind={meta.previewKind}
                    thumbnailUrl={item.thumbnailUrl}
                    title={item.title}
                    formatTag={meta.formatTag}
                  />

                  <div className="p-4 space-y-2">
                    <div className="flex items-start gap-2">
                      {renderKindIcon(meta.previewKind)}
                      <h2 className="text-sm font-semibold text-foreground break-words leading-snug">
                        {item.title}
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <Badge variant="outline" className="text-2xs font-medium">
                        {meta.typeLabel}
                      </Badge>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="size-3 shrink-0" />
                        <span>{formatBuilderUpdatedAt(item.updatedAt)}</span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-1">
                  {isSite ? (
                    <Button
                      asChild
                      variant="outline"
                      className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold"
                    >
                      <Link
                        to="/workspace/builder/$documentId/editor"
                        params={{ documentId: item.id }}
                        search={{ from: "builder" }}
                      >
                        {meta.actionLabel}
                      </Link>
                    </Button>
                  ) : (
                    <Button
                      asChild
                      variant="outline"
                      className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold"
                    >
                      <Link to="/workspace/builder" search={{ doc: item.id }}>
                        {meta.actionLabel}
                      </Link>
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Novo Projeto */}
      <Dialog open={isNewDialogOpen} onOpenChange={setIsNewDialogOpen}>
        <DialogContent className="sm:max-w-lg pt-safe-modal">
          <DialogHeader>
            <DialogTitle>Novo Projeto</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="new-builder-project-title" className="text-xs font-semibold">
                Nome do projeto
              </Label>
              <Input
                id="new-builder-project-title"
                value={newProjectTitle}
                onChange={(e) => setNewProjectTitle(e.target.value)}
                placeholder="Ex.: Proposta Comercial 2026 ou Vitrine Principal"
                className="h-11 min-h-11 rounded-lg text-sm"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Formato</Label>
              <div className="space-y-2" role="radiogroup" aria-label="Formato do projeto">
                {NEW_PROJECT_PRESETS.map((preset) => {
                  const selected = newPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setNewPreset(preset.id)}
                      className={cn(
                        "w-full h-11 min-h-11 px-3 rounded-lg border flex items-center justify-between gap-3 text-left transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected
                          ? "border-primary bg-primary/5 text-foreground"
                          : "border-border bg-background text-foreground hover:bg-muted/40",
                      )}
                    >
                      <span className="inline-flex items-center gap-2 text-xs font-semibold">
                        {renderPresetIcon(preset.id, "size-4 text-primary shrink-0")}
                        <span>{preset.label}</span>
                      </span>
                      <Badge variant="secondary" className="text-2xs">
                        {preset.formatTag}
                      </Badge>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isCreating}
              onClick={() => setIsNewDialogOpen(false)}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isCreating}
              onClick={handleCreateProject}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2"
            >
              {isCreating && (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              )}
              <span>Criar e Abrir</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
