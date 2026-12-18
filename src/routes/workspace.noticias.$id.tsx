import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  AlignLeft,
  BookOpen,
  CheckCircle2,
  Heading,
  Image as ImageIcon,
  Loader2,
  Lock,
  Quote,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/commerce/page-header";
import { ImageUpload } from "@/components/ui/image-upload";
import { EmptyState } from "@/components/state/states";
import { RouteErrorFallback } from "@/components/state/route-error-fallback";
import {
  getWorkspaceArticleById,
  updateArticle,
  type NewsSectionDTO,
} from "@/services/news.functions";
import {
  listWorkspaceMagazineIssues,
  upsertMagazineIssueArticle,
  type MagazineIssueDTO,
  type MagazineLayoutVariant,
} from "@/services/magazine.functions";
import { toast } from "sonner";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

export const Route = createFileRoute("/workspace/noticias/$id")({
  head: () => ({ meta: [{ title: "Editar Matéria | Redação Waesy" }] }),
  loader: async ({ params }) => {
    try {
      const [article, magazineIssues] = await Promise.all([
        getWorkspaceArticleById({ data: { id: params.id } }),
        listWorkspaceMagazineIssues().catch(() => []),
      ]);
      return { article, magazineIssues };
    } catch (error) {
      console.error("[loader:/workspace/noticias/$id]", error);
      throw error;
    }
  },
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      error={error}
      reset={reset}
      title="Falha ao carregar matéria"
      description="Não foi possível carregar os dados desta matéria no momento."
    />
  ),
  component: () => (
    <NicheOperationalGuard
      requiredNiches={["news", "creator"]}
      toolTitle="Edição de Matéria"
      toolDescription="O editor de matérias e revistas digitais é exclusivo para portais de notícias e criadores editoriais."
    >
      <WorkspaceEditarMateriaPage />
    </NicheOperationalGuard>
  ),
});

function WorkspaceEditarMateriaPage() {
  const navigate = useNavigate();
  const { article, magazineIssues } = Route.useLoaderData() as {
    article: any;
    magazineIssues: MagazineIssueDTO[];
  };

  if (!article) {
    return (
      <div className="space-y-4">
        <NativeBackButton fallbackHref="/workspace/noticias" />
        <EmptyState
          title="Matéria não encontrada"
          description="Não foi possível localizar esta matéria no seu portal."
        />
      </div>
    );
  }

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [title, setTitle] = useState<string>(article.title || "");
  const [slug, setSlug] = useState<string>(article.slug || "");
  const [kicker, setKicker] = useState<string>(article.kicker || "");
  const [subtitle, setSubtitle] = useState<string>(article.subtitle || "");
  const [category, setCategory] = useState<string>(article.category || "cidade");
  const [editorialStage, setEditorialStage] = useState<
    "em_apuracao" | "apurado" | "publicado" | "oculto"
  >(article.editorial_stage || "publicado");
  const [isMembersOnly, setIsMembersOnly] = useState<boolean>(
    Boolean(article.is_members_only),
  );
  const [coverMediaUrl, setCoverMediaUrl] = useState<string>(
    article.cover_media_url || "",
  );
  const [readingTime, setReadingTime] = useState<number>(
    article.reading_time_minutes || 3,
  );
  const [tagsInput, setTagsInput] = useState<string>(
    Array.isArray(article.tags) ? article.tags.join(", ") : "",
  );
  const [sections, setSections] = useState<NewsSectionDTO[]>(
    Array.isArray(article.content_sections) && article.content_sections.length > 0
      ? article.content_sections
      : [{ type: "paragraph", content: "" }],
  );

  // Vínculo opcional na revista mensal
  const [selectedIssueId, setSelectedIssueId] = useState<string>("");
  const [magazineSection, setMagazineSection] = useState<string>("Reportagem");
  const [magazineLayout, setMagazineLayout] =
    useState<MagazineLayoutVariant>("double_spread");

  const addSection = (type: "paragraph" | "heading" | "quote" | "gallery" | "video") => {
    setSections([...sections, { type, content: "" }]);
  };

  const updateSectionContent = (
    index: number,
    content: string | string[],
    caption?: string,
  ) => {
    const updated = [...sections];
    updated[index] = { ...updated[index], content, caption };
    setSections(updated);
  };

  const removeSection = (index: number) => {
    if (sections.length <= 1) return;
    setSections(sections.filter((_, i) => i !== index));
  };

  const handleSave = async (status: "published" | "draft") => {
    if (!title.trim() || title.length < 3) {
      toast.error("Informe um título com pelo menos 3 caracteres.");
      return;
    }
    const validSections = sections.filter(
      (s) => String(s.content).trim().length > 0,
    );
    const tags = tagsInput
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    setIsSubmitting(true);
    try {
      await updateArticle({
        data: {
          id: article.id,
          title: title.trim(),
          slug: slug.trim(),
          kicker: kicker.trim() || null,
          subtitle: subtitle.trim() || null,
          content_sections: validSections,
          cover_media_url: coverMediaUrl.trim() || null,
          category,
          tags,
          reading_time_minutes: readingTime,
          status,
          editorial_stage: editorialStage,
          is_members_only: isMembersOnly,
        },
      });

      if (selectedIssueId) {
        await upsertMagazineIssueArticle({
          data: {
            issue_id: selectedIssueId,
            article_id: article.id,
            section_name: magazineSection.trim() || "Reportagem",
            sort_order: 0,
            layout_variant: magazineLayout,
          },
        });
      }

      toast.success("Matéria atualizada com sucesso!");
      navigate({ to: "/workspace/noticias" });
    } catch (err: any) {
      toast.error(err.message || "Erro ao atualizar matéria.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full space-y-6 pb-20">
      <PageHeader /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
        eyebrow="Redação"
        title="Editar Matéria"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <NativeBackButton fallbackHref="/workspace/noticias" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={() => handleSave("draft")}
              className="h-11 min-h-11 rounded-lg font-bold text-xs"
            >
              Salvar Rascunho
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSubmitting}
              onClick={() => handleSave("published")}
              className="h-11 min-h-11 gap-2 rounded-lg font-bold text-xs"
            >
              {isSubmitting ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <CheckCircle2 className="size-4" />
              )}
              Atualizar e Publicar
            </Button>
          </div>
        }
      />

      <div className="space-y-6 rounded-2xl border border-border bg-card p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="edit-title">Título</Label>
            <Input
              id="edit-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-slug">Slug</Label>
            <Input
              id="edit-slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="h-11"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="edit-kicker">Chapéu / Kicker</Label>
            <Input
              id="edit-kicker"
              value={kicker}
              onChange={(e) => setKicker(e.target.value)}
              className="h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-category">Editoria</Label>
            <Input
              id="edit-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-reading">Leitura (min)</Label>
            <Input
              id="edit-reading"
              type="number"
              min={1}
              value={readingTime}
              onChange={(e) => setReadingTime(Number(e.target.value) || 1)}
              className="h-11"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="edit-subtitle">Subtítulo / Linha Fina</Label>
          <Input
            id="edit-subtitle"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            className="h-11"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="edit-tags">Tags (separadas por vírgula)</Label>
          <Input
            id="edit-tags"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            className="h-11"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="edit-stage">Estágio Editorial</Label>
            <select
              id="edit-stage"
              value={editorialStage}
              onChange={(e) => setEditorialStage(e.target.value as any)}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              <option value="publicado">Publicado</option>
              <option value="apurado">Apurado</option>
              <option value="em_apuracao">Em Apuração</option>
              <option value="oculto">Oculto</option>
            </select>
          </div>
          <div className="flex items-end">
            <label className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm">
              <input
                type="checkbox"
                checked={isMembersOnly}
                onChange={(e) => setIsMembersOnly(e.target.checked)}
                className="size-4"
              />
              <Lock className="size-4 text-primary" />
              <span>Exclusivo para Assinantes (Paywall)</span>
            </label>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Imagem de Capa</Label>
          <ImageUpload
            value={coverMediaUrl}
            onChange={(url) => setCoverMediaUrl(url || "")}
            aspectPreset="widescreen"
            bucket="cms-media"
          />
        </div>

        <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <BookOpen className="size-4 text-primary" />
            Incluir ou Atualizar na Revista Digital Mensal
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              aria-label="Edição da Revista"
              value={selectedIssueId}
              onChange={(e) => setSelectedIssueId(e.target.value)}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              <option value="">Selecionar edição (opcional)</option>
              {magazineIssues.map((iss) => (
                <option key={iss.id} value={iss.id}>
                  Ed. #{iss.edition_number} ({iss.month}/{iss.year}) - {iss.title}
                </option>
              ))}
            </select>
            <Input
              placeholder="Editoria (ex: Capa)"
              value={magazineSection}
              onChange={(e) => setMagazineSection(e.target.value)}
              disabled={!selectedIssueId}
              className="h-11"
            />
            <select
              aria-label="Layout na Revista"
              value={magazineLayout}
              onChange={(e) => setMagazineLayout(e.target.value as MagazineLayoutVariant)}
              disabled={!selectedIssueId}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              <option value="cover_story">Matéria de Capa</option>
              <option value="double_spread">Página Dupla</option>
              <option value="column">Coluna Editorial</option>
              <option value="brief">Nota Rápida</option>
              <option value="photo_essay">Ensaio Fotográfico</option>
            </select>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-bold text-foreground">
              Seções do Conteúdo ({sections.length})
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 min-h-11 gap-1"
                onClick={() => addSection("paragraph")}
              >
                <AlignLeft className="size-3.5" /> Parágrafo
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 min-h-11 gap-1"
                onClick={() => addSection("heading")}
              >
                <Heading className="size-3.5" /> Subtítulo
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 min-h-11 gap-1"
                onClick={() => addSection("quote")}
              >
                <Quote className="size-3.5" /> Citação
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 min-h-11 gap-1"
                onClick={() => addSection("gallery")}
              >
                <ImageIcon className="size-3.5" /> Imagem
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 min-h-11 gap-1"
                onClick={() => addSection("video")}
              >
                <span>Vídeo</span>
              </Button>
            </div>
          </div>

          {sections.map((section, idx) => (
            <div
              key={idx}
              className="space-y-2 rounded-xl border border-border bg-background p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase text-muted-foreground">
                  {section.type}
                </span>
                {sections.length > 1 && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Remover seção"
                    className="h-11 min-h-11 w-11 text-destructive"
                    onClick={() => removeSection(idx)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>

              {section.type === "heading" ? (
                <Input
                  value={typeof section.content === "string" ? section.content : ""}
                  onChange={(e) => updateSectionContent(idx, e.target.value)}
                  className="h-11 font-bold"
                />
              ) : section.type === "video" ? (
                <div className="space-y-2">
                  <Input
                    placeholder="URL do vídeo (MP4, WebM, YouTube ou Vimeo)"
                    value={typeof section.content === "string" ? section.content : ""}
                    onChange={(e) => updateSectionContent(idx, e.target.value, section.caption)}
                    className="h-11"
                  />
                  <Input
                    placeholder="Legenda do vídeo (opcional)"
                    value={section.caption || ""}
                    onChange={(e) => updateSectionContent(idx, section.content, e.target.value)}
                    className="h-11"
                  />
                </div>
              ) : section.type === "gallery" ? (
                <div className="space-y-2">
                  <ImageUpload
                    value={typeof section.content === "string" ? section.content : ""}
                    onChange={(url) =>
                      updateSectionContent(idx, url || "", section.caption)
                    }
                    aspectPreset="widescreen"
                    bucket="cms-media"
                  />
                  <Input
                    placeholder="Legenda da imagem"
                    value={section.caption || ""}
                    onChange={(e) =>
                      updateSectionContent(idx, section.content, e.target.value)
                    }
                    className="h-10"
                  />
                </div>
              ) : (
                <textarea
                  rows={4}
                  value={typeof section.content === "string" ? section.content : ""}
                  onChange={(e) =>
                    updateSectionContent(idx, e.target.value, section.caption)
                  }
                  className="w-full rounded-md border border-input bg-card p-3 text-sm text-foreground"
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
