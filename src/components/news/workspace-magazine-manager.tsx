import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Eye,
  Lock,
  CheckCircle2,
  Loader2,
  LayoutTemplate,
  Pencil,
  CalendarClock,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ImageUpload } from "@/components/ui/image-upload";
import { EmptyState } from "@/components/state/states";
import { DigitalMagazineReader } from "@/components/news/digital-magazine-reader";
import {
  createMagazineIssue,
  updateMagazineIssue,
  deleteMagazineIssue,
  getWorkspaceMagazineIssueDetail,
  upsertMagazineIssueArticle,
  removeMagazineIssueArticle,
  type MagazineIssueDTO,
  type MagazineIssueArticleDTO,
  type MagazineLayoutVariant,
  type MagazineThemePreset,
} from "@/services/magazine.functions";
import type { NewsArticleDTO } from "@/services/news.functions";
import { toast } from "sonner";

const MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const LAYOUT_VARIANT_LABELS: Record<MagazineLayoutVariant, string> = {
  cover_story: "Matéria de Capa",
  double_spread: "Página Dupla (Spread)",
  column: "Coluna Editorial",
  brief: "Nota Rápida",
  photo_essay: "Ensaio Fotográfico",
  video_feature: "Vídeo-Reportagem",
  full_bleed_editorial: "Editorial Sangrado",
  sponsored_full_page: "Página Patrocinada",
};

const THEME_PRESET_LABELS: Record<MagazineThemePreset, string> = {
  classic_paper: "Papel Editorial Clássico",
  coated_gloss: "Papel Couché (Revista Brilhante)",
  warm_cream: "Papel Pólen / Creme Literário",
  newsprint: "Papel Jornal (Fibra Clássica)",
  modern_editorial: "Editorial Moderno",
  dark_ink: "Edição Noturna (Alto Contraste)",
};

interface WorkspaceMagazineManagerProps {
  initialIssues: MagazineIssueDTO[];
  articles: NewsArticleDTO[];
  storeSlug?: string;
}

export function WorkspaceMagazineManager({
  initialIssues,
  articles,
  storeSlug,
}: WorkspaceMagazineManagerProps) {
  const [issues, setIssues] = useState<MagazineIssueDTO[]>(initialIssues);
  const [selectedIssue, setSelectedIssue] = useState<MagazineIssueDTO | null>(null);
  const [issueItems, setIssueItems] = useState<MagazineIssueArticleDTO[]>([]);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  // Form nova / edição completa
  const now = new Date();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingIssueId, setEditingIssueId] = useState<string | null>(null);
  const [editionNumber, setEditionNumber] = useState((initialIssues[0]?.edition_number || 0) + 1);
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [slug, setSlug] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [backCoverImageUrl, setBackCoverImageUrl] = useState("");
  const [editorialLetter, setEditorialLetter] = useState("");
  const [themePreset, setThemePreset] = useState<MagazineThemePreset>("classic_paper");
  const [isSubscribersOnly, setIsSubscribersOnly] = useState(false);
  const [isNextIssuePromo, setIsNextIssuePromo] = useState(false);
  const [scheduledPublishAt, setScheduledPublishAt] = useState("");
  const [teaserHeadline, setTeaserHeadline] = useState("");
  const [teaserDescription, setTeaserDescription] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Adicionar matéria à edição selecionada
  const [articleToAddId, setArticleToAddId] = useState("");
  const [sectionName, setSectionName] = useState("Reportagem");
  const [layoutVariant, setLayoutVariant] = useState<MagazineLayoutVariant>("double_spread");
  const [articleVideoUrl, setArticleVideoUrl] = useState("");
  const [isAddingArticle, setIsAddingArticle] = useState(false);

  // Prévia interativa e páginas customizadas (encartes)
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [customPageTitle, setCustomPageTitle] = useState("");
  const [customPageBody, setCustomPageBody] = useState("");
  const [customPageImage, setCustomPageImage] = useState("");
  const [isSavingCustomPage, setIsSavingCustomPage] = useState(false);

  const openIssueDetail = async (issue: MagazineIssueDTO) => {
    setSelectedIssue(issue);
    setIsLoadingDetail(true);
    try {
      const detail = await getWorkspaceMagazineIssueDetail({ data: { issueId: issue.id } });
      if (detail.issue) setSelectedIssue(detail.issue);
      setIssueItems(detail.items || []);
    } catch (err: any) {
      toast.error(err.message || "Erro ao carregar diagramação da edição.");
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleTitleChange = (val: string) => {
    setTitle(val);
    const autoSlug = val
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");
    setSlug(autoSlug);
  };

  const startNewIssueForm = () => {
    setEditingIssueId(null);
    setEditionNumber((issues[0]?.edition_number || 0) + 1);
    setMonth(now.getMonth() + 1);
    setYear(now.getFullYear());
    setTitle("");
    setSubtitle("");
    setSlug("");
    setCoverImageUrl("");
    setBackCoverImageUrl("");
    setEditorialLetter("");
    setThemePreset("classic_paper");
    setIsSubscribersOnly(false);
    setIsNextIssuePromo(false);
    setScheduledPublishAt("");
    setTeaserHeadline("");
    setTeaserDescription("");
    setShowCreateForm(true);
  };

  const startEditIssueForm = (issue: MagazineIssueDTO) => {
    setEditingIssueId(issue.id);
    setEditionNumber(issue.edition_number || 1);
    setMonth(issue.month || now.getMonth() + 1);
    setYear(issue.year || now.getFullYear());
    setTitle(issue.title || "");
    setSubtitle(issue.subtitle || "");
    setSlug(issue.slug || "");
    setCoverImageUrl(issue.cover_image_url || "");
    setBackCoverImageUrl(issue.back_cover_image_url || "");
    setEditorialLetter(issue.editorial_letter || "");
    setThemePreset(issue.theme_preset || "classic_paper");
    setIsSubscribersOnly(Boolean(issue.is_subscribers_only));
    setIsNextIssuePromo(Boolean(issue.is_next_issue_promo));
    setScheduledPublishAt(
      issue.scheduled_publish_at
        ? new Date(issue.scheduled_publish_at).toISOString().slice(0, 16)
        : "",
    );
    setTeaserHeadline(issue.teaser_headline || "");
    setTeaserDescription(issue.teaser_description || "");
    setShowCreateForm(true);
  };

  const handleCreateIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !slug.trim()) {
      toast.error("Informe o título e o slug da edição.");
      return;
    }
    setIsSaving(true);
    try {
      const scheduledIso = scheduledPublishAt
        ? new Date(scheduledPublishAt).toISOString()
        : null;
      if (editingIssueId) {
        const updated = await updateMagazineIssue({
          data: {
            id: editingIssueId,
            edition_number: editionNumber,
            month,
            year,
            title: title.trim(),
            subtitle: subtitle.trim() || null,
            slug: slug.trim(),
            cover_image_url: coverImageUrl || null,
            back_cover_image_url: backCoverImageUrl || null,
            editorial_letter: editorialLetter.trim() || null,
            theme_preset: themePreset,
            is_subscribers_only: isSubscribersOnly,
            is_next_issue_promo: isNextIssuePromo,
            scheduled_publish_at: scheduledIso,
            teaser_headline: teaserHeadline.trim() || null,
            teaser_description: teaserDescription.trim() || null,
          },
        });
        setIssues(issues.map((i) => (i.id === updated.id ? { ...i, ...updated } : i)));
        if (selectedIssue?.id === updated.id) {
          setSelectedIssue({ ...selectedIssue, ...updated });
        }
        setShowCreateForm(false);
        setEditingIssueId(null);
        toast.success("Edição atualizada com sucesso!");
      } else {
        const created = await createMagazineIssue({
          data: {
            edition_number: editionNumber,
            month,
            year,
            title: title.trim(),
            subtitle: subtitle.trim() || null,
            slug: slug.trim(),
            cover_image_url: coverImageUrl || null,
            back_cover_image_url: backCoverImageUrl || null,
            editorial_letter: editorialLetter.trim() || null,
            theme_preset: themePreset,
            is_subscribers_only: isSubscribersOnly,
            is_next_issue_promo: isNextIssuePromo,
            scheduled_publish_at: scheduledIso,
            teaser_headline: teaserHeadline.trim() || null,
            teaser_description: teaserDescription.trim() || null,
            status: "draft",
          },
        });
        setIssues([created, ...issues]);
        setShowCreateForm(false);
        toast.success("Edição criada em rascunho. Agora adicione as matérias!");
        await openIssueDetail(created);
      }
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar edição.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateItemInline = async (
    item: MagazineIssueArticleDTO,
    patch: Partial<Pick<MagazineIssueArticleDTO, "section_name" | "layout_variant" | "show_ad_after">>,
  ) => {
    if (!selectedIssue) return;
    const nextItem = { ...item, ...patch };
    setIssueItems(issueItems.map((i) => (i.id === item.id ? nextItem : i)));
    try {
      await upsertMagazineIssueArticle({
        data: {
          issue_id: selectedIssue.id,
          article_id: item.article_id,
          section_name: nextItem.section_name,
          sort_order: nextItem.sort_order,
          layout_variant: nextItem.layout_variant,
          custom_excerpt: nextItem.custom_excerpt ?? null,
          page_badge: nextItem.page_badge ?? null,
          show_ad_after: Boolean(nextItem.show_ad_after),
        },
      });
      toast.success("Página atualizada.");
    } catch (err: any) {
      toast.error(err.message || "Erro ao atualizar página.");
    }
  };

  const handleToggleStatus = async (issue: MagazineIssueDTO, nextStatus: "published" | "draft" | "archived") => {
    try {
      const updated = await updateMagazineIssue({
        data: { id: issue.id, status: nextStatus },
      });
      setIssues(issues.map((i) => (i.id === issue.id ? { ...i, ...updated } : i)));
      if (selectedIssue?.id === issue.id) {
        setSelectedIssue({ ...selectedIssue, ...updated });
      }
      toast.success(
        nextStatus === "published"
          ? "Edição publicada na banca digital e no App!"
          : "Status da edição atualizado.",
      );
    } catch (err: any) {
      toast.error(err.message || "Erro ao atualizar status.");
    }
  };

  const handleDeleteIssue = async (issueId: string) => {
    try {
      await deleteMagazineIssue({ data: { id: issueId } });
      setIssues(issues.filter((i) => i.id !== issueId));
      if (selectedIssue?.id === issueId) {
        setSelectedIssue(null);
        setIssueItems([]);
      }
      toast.success("Edição removida.");
    } catch (err: any) {
      toast.error(err.message || "Erro ao remover edição.");
    }
  };

  const handleAddArticleToIssue = async () => {
    if (!selectedIssue || !articleToAddId) {
      toast.error("Selecione uma matéria publicada ou rascunho.");
      return;
    }
    setIsAddingArticle(true);
    try {
      await upsertMagazineIssueArticle({
        data: {
          issue_id: selectedIssue.id,
          article_id: articleToAddId,
          section_name: sectionName.trim() || "Reportagem",
          sort_order: issueItems.length,
          layout_variant: layoutVariant,
          video_url: articleVideoUrl.trim() || null,
        },
      });
      await openIssueDetail(selectedIssue);
      setArticleToAddId("");
      setArticleVideoUrl("");
      toast.success("Matéria diagramada na edição.");
    } catch (err: any) {
      toast.error(err.message || "Erro ao vincular matéria.");
    } finally {
      setIsAddingArticle(false);
    }
  };

  const handleMoveItem = async (index: number, direction: -1 | 1) => {
    if (!selectedIssue) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= issueItems.length) return;

    const copy = [...issueItems];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    setIssueItems(copy);

    try {
      await Promise.all(
        copy.map((item, idx) =>
          upsertMagazineIssueArticle({
            data: {
              issue_id: selectedIssue.id,
              article_id: item.article_id,
              section_name: item.section_name,
              sort_order: idx,
              layout_variant: item.layout_variant,
              custom_excerpt: item.custom_excerpt ?? null,
            },
          }),
        ),
      );
    } catch {
      toast.error("Erro ao reordenar páginas.");
    }
  };

  const handleAddCustomPage = async () => {
    if (!selectedIssue || !customPageTitle.trim()) {
      toast.error("Informe o título da página/encarte.");
      return;
    }
    setIsSavingCustomPage(true);
    try {
      const currentPages = Array.isArray(selectedIssue.custom_pages)
        ? selectedIssue.custom_pages
        : [];
      const nextPages = [
        ...currentPages,
        {
          id: `cp-${Date.now()}`,
          title: customPageTitle.trim(),
          body: customPageBody.trim() || null,
          image_url: customPageImage || null,
          position: "before_back_cover" as const,
        },
      ];
      const updated = await updateMagazineIssue({
        data: { id: selectedIssue.id, custom_pages: nextPages },
      });
      setSelectedIssue({ ...selectedIssue, ...updated });
      setIssues(issues.map((i) => (i.id === updated.id ? { ...i, ...updated } : i)));
      setCustomPageTitle("");
      setCustomPageBody("");
      setCustomPageImage("");
      toast.success("Página extra / encarte adicionada à edição.");
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar página extra.");
    } finally {
      setIsSavingCustomPage(false);
    }
  };

  const handleRemoveCustomPage = async (pageId: string) => {
    if (!selectedIssue) return;
    const currentPages = Array.isArray(selectedIssue.custom_pages)
      ? selectedIssue.custom_pages
      : [];
    const nextPages = currentPages.filter((p) => p.id !== pageId);
    try {
      const updated = await updateMagazineIssue({
        data: { id: selectedIssue.id, custom_pages: nextPages },
      });
      setSelectedIssue({ ...selectedIssue, ...updated });
      setIssues(issues.map((i) => (i.id === updated.id ? { ...i, ...updated } : i)));
      toast.success("Página extra removida.");
    } catch (err: any) {
      toast.error(err.message || "Erro ao remover página extra.");
    }
  };

  const handleRemoveItem = async (articleId: string) => {
    if (!selectedIssue) return;
    try {
      await removeMagazineIssueArticle({
        data: { issue_id: selectedIssue.id, article_id: articleId },
      });
      setIssueItems(issueItems.filter((i) => i.article_id !== articleId));
      toast.success("Matéria removida desta edição.");
    } catch (err: any) {
      toast.error(err.message || "Erro ao remover matéria.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-foreground">
            Revista Digital Mensal
          </h2>
          <p className="text-sm text-muted-foreground">
            Monte edições mensais com capa, carta editorial, diagramação de páginas e textura de papel a partir das matérias do portal.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" className="h-11 min-h-11 gap-2 rounded-xl">
            <Link to="/workspace/configuracoes/pwa">
              <Smartphone className="size-4" />
              <span>App & Site da Revista</span>
            </Link>
          </Button>
          <Button
            type="button"
            className="h-11 min-h-11 gap-2 rounded-xl"
            onClick={() => (showCreateForm ? setShowCreateForm(false) : startNewIssueForm())}
          >
            <Plus className="size-4" />
            <span>Nova Edição Mensal</span>
          </Button>
        </div>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleCreateIssue}
          className="space-y-4 rounded-2xl border border-border bg-card p-6"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="mag-edition-num">Nº da Edição</Label>
              <Input
                id="mag-edition-num"
                type="number"
                min={1}
                value={editionNumber}
                onChange={(e) => setEditionNumber(Number(e.target.value) || 1)}
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mag-month">Mês</Label>
              <select
                id="mag-month"
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
              >
                {MONTH_NAMES.map((name, idx) => (
                  <option key={name} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="mag-year">Ano</Label>
              <Input
                id="mag-year"
                type="number"
                min={2020}
                max={2100}
                value={year}
                onChange={(e) => setYear(Number(e.target.value) || now.getFullYear())}
                className="h-11"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="mag-title">Título da Edição</Label>
              <Input
                id="mag-title"
                placeholder="Ex: Edição Especial de Verão"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mag-slug">Slug da Edição</Label>
              <Input
                id="mag-slug"
                placeholder="edicao-especial-verao"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="h-11"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="mag-subtitle">Chamada de Capa</Label>
              <Input
                id="mag-subtitle"
                placeholder="Os principais destaques do mês na cidade"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mag-theme">Textura / Papel da Edição</Label>
              <select
                id="mag-theme"
                value={themePreset}
                onChange={(e) => setThemePreset(e.target.value as MagazineThemePreset)}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
              >
                {Object.entries(THEME_PRESET_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Capa da Revista (Proporção Editorial)</Label>
              <ImageUpload
                value={coverImageUrl}
                onChange={(url) => setCoverImageUrl(url || "")}
              />
            </div>
            <div className="space-y-2">
              <Label>Contracapa (Opcional)</Label>
              <ImageUpload
                value={backCoverImageUrl}
                onChange={(url) => setBackCoverImageUrl(url || "")}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="mag-letter">Carta ao Leitor / Editorial</Label>
            <textarea
              id="mag-letter"
              rows={3}
              value={editorialLetter}
              onChange={(e) => setEditorialLetter(e.target.value)}
              placeholder="Mensagem de abertura da redação para esta edição mensal..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-muted/40 px-4 py-2 text-sm">
              <input
                type="checkbox"
                checked={isSubscribersOnly}
                onChange={(e) => setIsSubscribersOnly(e.target.checked)}
                className="size-4"
              />
              <Lock className="size-4 text-primary" />
              <span>Edição exclusiva para assinantes (Paywall)</span>
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-muted/40 px-4 py-2 text-sm">
              <input
                type="checkbox"
                checked={isNextIssuePromo}
                onChange={(e) => setIsNextIssuePromo(e.target.checked)}
                className="size-4"
              />
              <CalendarClock className="size-4 text-primary" />
              <span>Destacar como Próxima Edição no App/Site</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-muted/20 p-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="mag-scheduled">Data Prevista de Lançamento</Label>
              <Input
                id="mag-scheduled"
                type="datetime-local"
                value={scheduledPublishAt}
                onChange={(e) => setScheduledPublishAt(e.target.value)}
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mag-teaser-head">Chamada de Pré-lançamento</Label>
              <Input
                id="mag-teaser-head"
                placeholder="Ex: Especial Gastronomia & Turismo"
                value={teaserHeadline}
                onChange={(e) => setTeaserHeadline(e.target.value)}
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mag-teaser-desc">Resumo da Próxima Edição</Label>
              <Input
                id="mag-teaser-desc"
                placeholder="Confira os destaques que chegam dia 01"
                value={teaserDescription}
                onChange={(e) => setTeaserDescription(e.target.value)}
                className="h-11"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-11 min-h-11"
              onClick={() => {
                setShowCreateForm(false);
                setEditingIssueId(null);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" className="h-11 min-h-11 gap-2" disabled={isSaving}>
              {isSaving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />}
              {editingIssueId ? "Salvar Alterações" : "Criar Edição"}
            </Button>
          </div>
        </form>
      )}

      {issues.length === 0 ? (
        <EmptyState
          title="Nenhuma edição de revista criada"
          description="Crie a primeira edição mensal para diagramar matérias do portal em formato de revista digital."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            {issues.map((issue) => {
              const isSelected = selectedIssue?.id === issue.id;
              return (
                <div
                  key={issue.id}
                  className={`rounded-2xl border p-4 transition-colors ${
                    isSelected
                      ? "border-primary bg-primary/5"
                      : "border-border bg-card hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openIssueDetail(issue)}
                      className="min-h-11 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">
                          Edição #{issue.edition_number} · {MONTH_NAMES[(issue.month || 1) - 1]}/{issue.year}
                        </Badge>
                        <Badge variant={issue.status === "published" ? "default" : "secondary"}>
                          {issue.status === "published"
                            ? "Publicada"
                            : issue.status === "archived"
                              ? "Arquivada"
                              : "Rascunho"}
                        </Badge>
                        {issue.is_subscribers_only && (
                          <Badge variant="outline" className="gap-1">
                            <Lock className="size-3" />
                            Assinantes
                          </Badge>
                        )}
                      </div>
                      <h3 className="mt-2 font-semibold text-foreground">{issue.title}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {THEME_PRESET_LABELS[issue.theme_preset]} · {issue.articles_count ?? 0} matéria(s)
                      </p>
                    </button>

                    <div className="flex flex-col gap-2">
                      {issue.status !== "published" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-11 min-h-11"
                          onClick={() => handleToggleStatus(issue, "published")}
                        >
                          Publicar
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-11 min-h-11"
                          onClick={() => handleToggleStatus(issue, "archived")}
                        >
                          Arquivar
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Excluir edição"
                        className="h-11 min-h-11 w-11 text-destructive"
                        onClick={() => handleDeleteIssue(issue.id)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {!selectedIssue ? (
              <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/50 p-8 text-center">
                <BookOpen className="mb-3 size-8 text-muted-foreground" />
                <p className="font-medium text-foreground">
                  Selecione uma edição ao lado para diagramar
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Vincule matérias do portal, defina o layout de página e ordene o sumário da revista.
                </p>
              </div>
            ) : (
              <div className="space-y-5 rounded-2xl border border-border bg-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                      <LayoutTemplate className="size-4" />
                      Diagramação da Edição #{selectedIssue.edition_number}
                    </div>
                    <h3 className="text-lg font-bold text-foreground">{selectedIssue.title}</h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant={showLivePreview ? "default" : "outline"}
                      className="h-11 min-h-11 gap-2"
                      onClick={() => setShowLivePreview((v) => !v)}
                    >
                      <Eye className="size-4" />
                      <span>{showLivePreview ? "Fechar Prévia" : "Prévia da Revista"}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 min-h-11 gap-2"
                      onClick={() => startEditIssueForm(selectedIssue)}
                    >
                      <Pencil className="size-4" />
                      <span>Editar Capa e Dados</span>
                    </Button>
                    {storeSlug && selectedIssue.status === "published" && (
                      <Button asChild variant="outline" className="h-11 min-h-11 gap-2">
                        <a href={`/app/${storeSlug}`} target="_blank" rel="noreferrer">
                          <Eye className="size-4" />
                          <span>Ver no App / Revista</span>
                        </a>
                      </Button>
                    )}
                  </div>
                </div>

                {showLivePreview && (
                  <div className="rounded-2xl border border-border bg-muted/20 p-4">
                    <DigitalMagazineReader
                      storeId={selectedIssue.store_id}
                      issues={[selectedIssue]}
                      initialIssueId={selectedIssue.id}
                    />
                  </div>
                )}

                {/* Vincular matéria */}
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-muted/30 p-4 sm:grid-cols-12">
                  <div className="space-y-1 sm:col-span-5">
                    <Label htmlFor="add-mag-article" className="text-xs">
                      Matéria do Portal
                    </Label>
                    <select
                      id="add-mag-article"
                      value={articleToAddId}
                      onChange={(e) => setArticleToAddId(e.target.value)}
                      className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                    >
                      <option value="">Selecionar matéria...</option>
                      {articles.map((art) => (
                        <option key={art.id} value={art.id}>
                          {art.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1 sm:col-span-3">
                    <Label htmlFor="add-mag-section" className="text-xs">
                      Editoria / Seção
                    </Label>
                    <Input
                      id="add-mag-section"
                      value={sectionName}
                      onChange={(e) => setSectionName(e.target.value)}
                      placeholder="Capa, Cidade..."
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="add-mag-layout" className="text-xs">
                      Layout
                    </Label>
                    <select
                      id="add-mag-layout"
                      value={layoutVariant}
                      onChange={(e) => setLayoutVariant(e.target.value as MagazineLayoutVariant)}
                      className="h-11 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground"
                    >
                      {Object.entries(LAYOUT_VARIANT_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end sm:col-span-2">
                    <Button
                      type="button"
                      className="h-11 min-h-11 w-full gap-1"
                      disabled={isAddingArticle || !articleToAddId}
                      onClick={handleAddArticleToIssue}
                    >
                      {isAddingArticle ? (
                        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <Plus className="size-4" />
                      )}
                      Incluir
                    </Button>
                  </div>
                  <div className="space-y-1 sm:col-span-12">
                    <Label htmlFor="add-mag-video" className="text-xs">
                      URL de Vídeo da Página (Opcional — MP4, WebM, YouTube ou Vimeo para Vídeo-Reportagem)
                    </Label>
                    <Input
                      id="add-mag-video"
                      value={articleVideoUrl}
                      onChange={(e) => setArticleVideoUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=... ou https://.../video.mp4"
                      className="h-11"
                    />
                  </div>
                </div>

                {isLoadingDetail ? (
                  <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                    <Loader2 className="mr-2 size-4 animate-spin motion-reduce:animate-none" />
                    Carregando páginas da edição...
                  </div>
                ) : issueItems.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Nenhuma matéria incluída nesta edição ainda. Selecione acima para diagramar.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {issueItems.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3"
                      >
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-muted-foreground">
                              Pág. {idx + 2}
                            </span>
                            <Badge variant="outline">{item.section_name}</Badge>
                            <select
                              aria-label="Alterar layout da página"
                              value={item.layout_variant}
                              onChange={(e) =>
                                handleUpdateItemInline(item, {
                                  layout_variant: e.target.value as MagazineLayoutVariant,
                                })
                              }
                              className="h-11 rounded-md border border-input bg-card px-2 text-xs text-foreground"
                            >
                              {Object.entries(LAYOUT_VARIANT_LABELS).map(([k, label]) => (
                                <option key={k} value={k}>
                                  {label}
                                </option>
                              ))}
                            </select>
                            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-muted/30 px-3 text-xs">
                              <input
                                type="checkbox"
                                checked={Boolean(item.show_ad_after)}
                                onChange={(e) =>
                                  handleUpdateItemInline(item, {
                                    show_ad_after: e.target.checked,
                                  })
                                }
                                className="size-4"
                              />
                              <span>Anúncio após</span>
                            </label>
                          </div>
                          <p className="font-medium text-foreground">
                            {item.article?.title || "Matéria vinculada"}
                          </p>
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label="Mover para cima"
                            className="h-11 min-h-11 w-11"
                            disabled={idx === 0}
                            onClick={() => handleMoveItem(idx, -1)}
                          >
                            <ArrowUp className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label="Mover para baixo"
                            className="h-11 min-h-11 w-11"
                            disabled={idx === issueItems.length - 1}
                            onClick={() => handleMoveItem(idx, 1)}
                          >
                            <ArrowDown className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label="Remover da edição"
                            className="h-11 min-h-11 w-11 text-destructive"
                            onClick={() => handleRemoveItem(item.article_id)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Páginas Extras / Encartes / Anúncios de Página Inteira */}
                <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Páginas Extras & Encartes ({Array.isArray(selectedIssue.custom_pages) ? selectedIssue.custom_pages.length : 0})
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                      placeholder="Título da página extra / encarte"
                      value={customPageTitle}
                      onChange={(e) => setCustomPageTitle(e.target.value)}
                      className="h-11"
                    />
                    <Input
                      placeholder="Texto ou legenda (opcional)"
                      value={customPageBody}
                      onChange={(e) => setCustomPageBody(e.target.value)}
                      className="h-11"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <ImageUpload
                        value={customPageImage}
                        onChange={(url) => setCustomPageImage(url || "")}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 min-h-11 gap-2"
                      disabled={isSavingCustomPage || !customPageTitle.trim()}
                      onClick={handleAddCustomPage}
                    >
                      {isSavingCustomPage && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />}
                      <Plus className="size-4" />
                      <span>Adicionar Página Extra</span>
                    </Button>
                  </div>
                  {Array.isArray(selectedIssue.custom_pages) && selectedIssue.custom_pages.length > 0 && (
                    <div className="space-y-2 pt-2">
                      {selectedIssue.custom_pages.map((cp) => (
                        <div
                          key={cp.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2"
                        >
                          <span className="text-sm font-medium text-foreground">{cp.title}</span>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label="Remover página extra"
                            className="h-11 min-h-11 w-11 text-destructive"
                            onClick={() => handleRemoveCustomPage(cp.id)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {selectedIssue.status === "draft" && issueItems.length > 0 && (
                  <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 p-4">
                    <div className="flex items-center gap-2 text-sm text-foreground">
                      <CheckCircle2 className="size-4 text-primary" />
                      Edição pronta para publicação na banca e no App Próprio.
                    </div>
                    <Button
                      type="button"
                      className="h-11 min-h-11 gap-2"
                      onClick={() => handleToggleStatus(selectedIssue, "published")}
                    >
                      <CheckCircle2 className="size-4" />
                      Publicar Edição
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
