import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Eye,
  Film,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  MessageSquare,
  MessageSquareWarning,
  Package,
  Palette,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  buildEditorialUtmUrl,
  EDITORIAL_DESTINATIONS,
  EDITORIAL_KANBAN_COLUMNS,
  EDITORIAL_STATUS_META,
  getEditorialFormatSpec,
  resolveDefaultFormatForChannels,
  slugifyCampaignParam,
  type EditorialDestinationChannel,
  type EditorialFormatId,
  type EditorialMediaItem,
  type EditorialPostType,
  type EditorialStage,
  type EditorialStatus,
  type ScheduledPost,
  type SeasonalOpportunity,
} from "@/lib/editorial/editorial-domain";
import {
  createEditorialPipeTask,
  generateEditorialCopyWithBrandDna,
  schedulePost,
  syncEditorialPostToWhatsAppCampaign,
  updateEditorialPostStage,
  updateScheduledPost,
  type EditorialCatalogItemOption,
  type EditorialStudioAssetOption,
  type EditorialWorkspaceContextDTO,
} from "@/services/editorial.functions";
import { getSignedUploadUrl } from "@/services/storage.functions";
import { uploadClassifiedMedia } from "@/lib/classifieds/upload-classified-media";
import { DEFAULT_BRAND_PROFILE } from "@/lib/builder/studio-machine-constants";
import type { EscamasCarouselProject } from "@/types/studio-machine";
import { EditorialChannelPreview } from "./editorial-channel-preview";
import { EditorialArtPanel, EditorialTemplatesPanel } from "./editorial-studio-dock";
import { cn, formatDateKeyLocal } from "@/lib/utils";

const LazyTravelPromoFlyerModal = lazy(() =>
  import("@/components/tourism/promotional-flyer/travel-promo-flyer-modal").then((m) => ({
    default: m.TravelPromoFlyerModal,
  })),
);

const LazyCarouselStudioEditor = lazy(() =>
  import("@/components/studio/carousel-studio-editor").then((m) => ({
    default: m.CarouselStudioEditor,
  })),
);

const LazyVideoStudioEditor = lazy(() =>
  import("@/components/studio/video-studio-editor").then((m) => ({
    default: m.VideoStudioEditor,
  })),
);

const LazyStudioCanvas = lazy(() =>
  import("@/components/studio/studio-canvas").then((m) => ({
    default: m.StudioCanvas,
  })),
);

export interface EditorialComposerPrefill {
  dateKey?: string;
  stage?: EditorialStage;
  seasonal?: SeasonalOpportunity;
}

interface EditorialComposerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingPost: ScheduledPost | null;
  prefill?: EditorialComposerPrefill | null;
  storeId: string;
  storeNiche: string;
  typeConfig: Record<EditorialPostType, { label: string; icon: any; colorClass: string }>;
  workspaceContext: EditorialWorkspaceContextDTO | null;
  onSaved: (post: ScheduledPost, isEdit: boolean) => void;
}

type EditorTabId = "content" | "media" | "templates" | "art" | "campaign" | "approval";

function parseHashtagsInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,]+/)
        .map((t) => t.replace(/^#/, "").trim())
        .filter((t) => t.length >= 2),
    ),
  ).slice(0, 15);
}

export function EditorialComposerDialog({
  open,
  onOpenChange,
  editingPost,
  prefill,
  storeId,
  storeNiche,
  typeConfig,
  workspaceContext,
  onSaved,
}: EditorialComposerDialogProps) {
  const [activeTab, setActiveTab] = useState<EditorTabId>("content");
  const [showMobilePreview, setShowMobilePreview] = useState(false);

  // Core fields
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [firstComment, setFirstComment] = useState("");
  const [hashtagsRaw, setHashtagsRaw] = useState("");
  const [postType, setPostType] = useState<EditorialPostType>("story");
  const [channels, setChannels] = useState<EditorialDestinationChannel[]>(["instagram_feed"]);
  const [editorialStage, setEditorialStage] = useState<EditorialStage>("scheduled");
  const [status, setStatus] = useState<EditorialStatus>("scheduled");
  const [dateStr, setDateStr] = useState("");
  const [timeStr, setTimeStr] = useState("18:00");

  // Media & integrations
  const [mediaItems, setMediaItems] = useState<EditorialMediaItem[]>([]);
  const [manualMediaUrl, setManualMediaUrl] = useState("");
  const [linkedCatalogId, setLinkedCatalogId] = useState<string | null>(null);
  const [linkedCatalogTitle, setLinkedCatalogTitle] = useState<string | null>(null);
  const [linkedCatalogPriceCents, setLinkedCatalogPriceCents] = useState<number | null>(null);
  const [linkedStudioProjectId, setLinkedStudioProjectId] = useState<string | null>(null);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [linkedWaCampaignId, setLinkedWaCampaignId] = useState<string | null>(null);
  const [selectedWaInstanceId, setSelectedWaInstanceId] = useState<string>("");

  // Seasonal & UTM
  const [seasonalKey, setSeasonalKey] = useState<string | undefined>(undefined);
  const [seasonalLabel, setSeasonalLabel] = useState<string | undefined>(undefined);
  const [campaignName, setCampaignName] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [utmSource, setUtmSource] = useState("instagram");
  const [utmMedium, setUtmMedium] = useState("editorial");
  const [utmCampaign, setUtmCampaign] = useState("");
  const [utmContent, setUtmContent] = useState("");
  const [brandDnaApplied, setBrandDnaApplied] = useState(false);
  const [selectedPillar, setSelectedPillar] = useState("");

  // Approval & Tasks
  const [reviewComment, setReviewComment] = useState("");
  const [taskAssigneeRole, setTaskAssigneeRole] = useState<"designer" | "social_media" | "copywriter">("designer");
  const [createTaskOnSave, setCreateTaskOnSave] = useState(false);

  // Loading states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isGeneratingCopy, setIsGeneratingCopy] = useState(false);
  const [isCreatingTask, setIsCreatingTask] = useState(false);
  const [isSyncingWa, setIsSyncingWa] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const [isFlyerOpen, setIsFlyerOpen] = useState(false);
  const [isVideoStudioOpen, setIsVideoStudioOpen] = useState(false);
  const [isLayersCanvasOpen, setIsLayersCanvasOpen] = useState(false);
  const [activeFormatId, setActiveFormatId] = useState<EditorialFormatId>("ig_feed_4_5");
  const [carouselProjectDraft, setCarouselProjectDraft] = useState<EscamasCarouselProject | null>(
    null,
  );
  const [copiedUtm, setCopiedUtm] = useState(false);

  // Hydrate form on open
  useEffect(() => {
    if (!open) return;
    setActiveTab("content");
    setShowMobilePreview(false);
    setManualMediaUrl("");
    setCreateTaskOnSave(false);

    const firstWa = workspaceContext?.whatsappInstances?.[0]?.id || "";
    setSelectedWaInstanceId(firstWa);

    if (editingPost) {
      setTitle(editingPost.title || "");
      setCaption(editingPost.content || "");
      setFirstComment(editingPost.first_comment || "");
      setHashtagsRaw((editingPost.hashtags || []).map((h) => `#${h.replace(/^#/, "")}`).join(" "));
      const nextPostType = editingPost.type || "story";
      const nextChannels =
        editingPost.channels && editingPost.channels.length > 0
          ? editingPost.channels
          : (["instagram_feed"] as EditorialDestinationChannel[]);
      setPostType(nextPostType);
      setChannels(nextChannels);
      setActiveFormatId(resolveDefaultFormatForChannels(nextChannels, nextPostType));
      setEditorialStage(editingPost.editorial_stage || "scheduled");
      setStatus(editingPost.status || "scheduled");
      const d = new Date(editingPost.scheduled_for);
      if (!Number.isNaN(d.getTime())) {
        setDateStr(d.toISOString().split("T")[0]);
        setTimeStr(d.toISOString().slice(11, 16));
      } else {
        setDateStr(formatDateKeyLocal(new Date()));
        setTimeStr("18:00");
      }
      setMediaItems(
        editingPost.media_items && editingPost.media_items.length > 0
          ? editingPost.media_items
          : editingPost.image_url
            ? [
                {
                  id: "media-0",
                  url: editingPost.image_url,
                  kind: /\.(mp4|webm|mov)(\?|$)/i.test(editingPost.image_url) ? "video" : "image",
                  order: 0,
                  source: "upload",
                },
              ]
            : [],
      );
      setLinkedCatalogId(editingPost.linked_catalog_item_id || null);
      setLinkedCatalogTitle(editingPost.linked_catalog_item_title || null);
      setLinkedCatalogPriceCents(null);
      setLinkedStudioProjectId(editingPost.linked_studio_project_id || null);
      setLinkedTaskId(editingPost.linked_task_id || null);
      setLinkedWaCampaignId(editingPost.linked_whatsapp_campaign_id || null);
      setSeasonalKey(editingPost.seasonal_key);
      setSeasonalLabel(editingPost.seasonal_label);
      setCampaignName(editingPost.campaign_name || "");
      setTargetUrl(editingPost.target_url || "");
      setUtmSource(editingPost.utm_source || "instagram");
      setUtmMedium(editingPost.utm_medium || "editorial");
      setUtmCampaign(editingPost.utm_campaign || "");
      setUtmContent(editingPost.utm_content || "");
      setBrandDnaApplied(Boolean(editingPost.brand_dna_applied));
      setReviewComment(editingPost.approval_comment || "");
    } else {
      const seasonal = prefill?.seasonal;
      const defaultDate = new Date();
      defaultDate.setDate(defaultDate.getDate() + 2);
      setTitle(seasonal ? seasonal.title : "");
      setCaption("");
      setFirstComment("");
      setHashtagsRaw("");
      const nextPostType = seasonal ? seasonal.suggestedType : "story";
      const nextChannels = seasonal
        ? seasonal.suggestedChannels
        : (["instagram_feed", "whatsapp_campaign"] as EditorialDestinationChannel[]);
      setPostType(nextPostType);
      setChannels(nextChannels);
      setActiveFormatId(resolveDefaultFormatForChannels(nextChannels, nextPostType));
      const initStage = prefill?.stage || "scheduled";
      setEditorialStage(initStage);
      setStatus(
        initStage === "idea" || initStage === "in_production"
          ? "draft"
          : initStage === "pending_approval"
            ? "pending_approval"
            : initStage === "published"
              ? "published"
              : "scheduled",
      );
      setDateStr(seasonal?.dateKey || prefill?.dateKey || formatDateKeyLocal(defaultDate));
      setTimeStr("18:00");
      setMediaItems([]);
      setLinkedCatalogId(null);
      setLinkedCatalogTitle(null);
      setLinkedCatalogPriceCents(null);
      setLinkedStudioProjectId(null);
      setLinkedTaskId(null);
      setLinkedWaCampaignId(null);
      setSeasonalKey(seasonal?.key);
      setSeasonalLabel(seasonal?.title);
      setCampaignName(seasonal ? seasonal.title : "");
      setTargetUrl(
        workspaceContext?.store?.slug ? `https://waesy.com.br/app/${workspaceContext.store.slug}` : "",
      );
      setUtmSource("instagram");
      setUtmMedium("editorial");
      setUtmCampaign(seasonal ? seasonal.suggestedCampaign : "");
      setUtmContent("");
      setBrandDnaApplied(false);
      setReviewComment("");
    }
  }, [open, editingPost, prefill, workspaceContext]);

  const generatedUtmUrl = useMemo(
    () =>
      buildEditorialUtmUrl({
        target_url: targetUrl,
        campaign_name: campaignName,
        utm_source: utmSource,
        utm_medium: utmMedium,
        utm_campaign: utmCampaign || slugifyCampaignParam(campaignName || title),
        utm_content: utmContent,
      }),
    [targetUrl, campaignName, utmSource, utmMedium, utmCampaign, utmContent, title],
  );

  const toggleChannel = (ch: EditorialDestinationChannel) => {
    setChannels((prev) => {
      let next: EditorialDestinationChannel[];
      if (prev.includes(ch)) {
        if (prev.length === 1) return prev;
        next = prev.filter((item) => item !== ch);
      } else {
        next = [...prev, ch];
      }
      if (getEditorialFormatSpec(activeFormatId).category !== "print") {
        setActiveFormatId(resolveDefaultFormatForChannels(next, postType));
      }
      return next;
    });
  };

  const appendMediaItem = (
    url: string,
    source: EditorialMediaItem["source"] = "upload",
    explicitKind?: "image" | "video",
  ) => {
    const clean = url.trim();
    if (!clean) return;
    setMediaItems((prev) => {
      if (prev.some((m) => m.url === clean)) return prev;
      const kind =
        explicitKind || (/\.(mp4|webm|mov)(\?|$)/i.test(clean) ? "video" : "image");
      return [
        ...prev,
        {
          id: `media-${Date.now()}-${prev.length}`,
          url: clean,
          kind,
          source,
          order: prev.length,
        },
      ];
    });
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!storeId) {
      toast.error("Empresa ativa não identificada para upload.");
      return;
    }
    setIsUploading(true);
    try {
      const list = Array.from(files).slice(0, 10);
      for (const file of list) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const signed = await getSignedUploadUrl({
          data: {
            bucket: "store-assets",
            fileName: safeName,
            contentType: file.type || "image/jpeg",
          },
        });
        if (!signed?.signedUrl) throw new Error("Falha ao gerar URL de upload.");
        const putRes = await fetch(signed.signedUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!putRes.ok) throw new Error(`Falha ao enviar ${file.name}.`);
        const kind = file.type.startsWith("video/") ? "video" : "image";
        appendMediaItem(signed.publicUrl || "", "upload", kind);
      }
      toast.success(list.length > 1 ? `${list.length} mídias anexadas.` : "Mídia anexada.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar mídia.");
    } finally {
      setIsUploading(false);
    }
  };

  const moveMedia = (idx: number, delta: -1 | 1) => {
    setMediaItems((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy.map((m, i) => ({ ...m, order: i }));
    });
  };

  const removeMedia = (id: string) => {
    setMediaItems((prev) =>
      prev.filter((m) => m.id !== id).map((m, i) => ({ ...m, order: i })),
    );
  };

  const handleImportStudioProject = (project: EditorialStudioAssetOption) => {
    setLinkedStudioProjectId(project.id);
    if (!title.trim()) setTitle(project.title);
    if (project.slideUrls.length > 0) {
      project.slideUrls.forEach((u) => appendMediaItem(u, "studio", "image"));
      toast.success(`Projeto "${project.title}" importado (${project.slideUrls.length} mídia(s)).`);
    } else {
      toast.info(`Projeto "${project.title}" vinculado. Exporte as lâminas no Estúdio se precisar das imagens.`);
    }
  };

  const handleBindCatalogItem = (item: EditorialCatalogItemOption) => {
    setLinkedCatalogId(item.id);
    setLinkedCatalogTitle(item.title);
    setLinkedCatalogPriceCents(item.priceCents);
    if (!title.trim()) setTitle(item.title);
    if (item.imageUrl) appendMediaItem(item.imageUrl, "catalog", "image");
    if (item.publicUrl) {
      setTargetUrl(`https://waesy.com.br${item.publicUrl}`);
    }
    toast.success(`Oferta "${item.title}" vinculada.`);
  };

  const handleGenerateCopyWithBrandDna = async () => {
    const topic = title.trim() || linkedCatalogTitle || seasonalLabel || "";
    if (topic.length < 2) {
      toast.error("Informe um título, oferta ou tema antes de gerar a copy.");
      return;
    }
    setIsGeneratingCopy(true);
    try {
      const res = await generateEditorialCopyWithBrandDna({
        data: {
          topic,
          channels,
          postType,
          offerTitle: linkedCatalogTitle || undefined,
          offerPriceCents: linkedCatalogPriceCents,
          seasonalLabel,
          selectedPillar: selectedPillar || undefined,
          targetUrl: targetUrl || undefined,
          campaignName: campaignName || undefined,
        },
      });
      if (!title.trim() && res.title) setTitle(res.title);
      setCaption(res.caption);
      if (res.firstComment) setFirstComment(res.firstComment);
      if (res.hashtags.length > 0) {
        setHashtagsRaw(res.hashtags.map((h: string) => `#${h}`).join(" "));
      }
      setBrandDnaApplied(true);
      toast.success(
        res.generationMode === "ai"
          ? "Texto gerado com o Perfil da Marca."
          : "Rascunho estruturado com o Perfil da Marca.",
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar copy.");
    } finally {
      setIsGeneratingCopy(false);
    }
  };

  const handleCreatePipeTaskNow = async (postId: string, postTitle: string, scheduledFor: string) => {
    setIsCreatingTask(true);
    try {
      const task = await createEditorialPipeTask({
        data: {
          postId,
          title: postTitle,
          channels,
          scheduledFor,
          briefing: caption.trim() || undefined,
          assigneeRole: taskAssigneeRole,
        },
      });
      setLinkedTaskId(task.taskId);
      toast.success(`Tarefa ${task.taskCode} criada no Pipe.`);
      return task.taskId;
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar tarefa no Pipe.");
      return null;
    } finally {
      setIsCreatingTask(false);
    }
  };

  const handleSyncWhatsAppNow = async () => {
    if (!editingPost?.id) {
      toast.info("Salve a publicação primeiro para sincronizar a campanha no WhatsApp.");
      return;
    }
    if (!selectedWaInstanceId) {
      toast.error("Nenhuma instância WhatsApp ativa encontrada.");
      return;
    }
    setIsSyncingWa(true);
    try {
      const msg = [title.trim(), caption.trim(), generatedUtmUrl].filter(Boolean).join("\n\n");
      const res = await syncEditorialPostToWhatsAppCampaign({
        data: {
          postId: editingPost.id,
          channelInstanceId: selectedWaInstanceId,
          name: campaignName.trim() || title.trim(),
          messageText: msg,
          scheduledFor: dateStr && timeStr ? `${dateStr}T${timeStr}:00.000Z` : null,
        },
      });
      setLinkedWaCampaignId(res.campaignId);
      toast.success(`Campanha WhatsApp "${res.name}" criada.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao sincronizar WhatsApp.");
    } finally {
      setIsSyncingWa(false);
    }
  };

  const handleReviewAction = async (
    reviewAction: "submit_approval" | "approve" | "request_changes" | "mark_published",
  ) => {
    if (!editingPost?.id) {
      if (reviewAction === "submit_approval") {
        setEditorialStage("pending_approval");
        setStatus("pending_approval");
        toast.info("Status definido para Aguardando Aprovação. Salve para confirmar.");
      }
      return;
    }
    if (reviewAction === "request_changes" && !reviewComment.trim()) {
      toast.error("Informe um comentário descrevendo o ajuste solicitado.");
      return;
    }
    setIsReviewing(true);
    try {
      const updated = await updateEditorialPostStage({
        data: {
          postId: editingPost.id,
          reviewAction,
          comment: reviewComment.trim() || undefined,
        },
      });
      setEditorialStage(updated.editorial_stage);
      setStatus(updated.status);
      onSaved(updated, true);
      toast.success(
        reviewAction === "approve"
          ? "Publicação aprovada e agendada."
          : reviewAction === "request_changes"
            ? "Ajuste solicitado."
            : reviewAction === "mark_published"
              ? "Marcada como publicada."
              : "Enviada para aprovação.",
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar aprovação.");
    } finally {
      setIsReviewing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dateStr || !timeStr) {
      toast.error("Preencha título, data e horário.");
      return;
    }
    setIsSubmitting(true);
    try {
      const scheduledFor = `${dateStr}T${timeStr}:00.000Z`;
      const hashtags = parseHashtagsInput(hashtagsRaw);
      const payload = {
        title: title.trim(),
        content: caption.trim() || undefined,
        firstComment: firstComment.trim() || undefined,
        hashtags,
        type: postType,
        channels,
        mediaItems,
        imageUrl: mediaItems[0]?.url || undefined,
        editorialStage,
        status,
        scheduledFor,
        seasonalKey,
        seasonalLabel,
        campaignName: campaignName.trim() || undefined,
        targetUrl: targetUrl.trim() || undefined,
        utmSource: utmSource.trim() || undefined,
        utmMedium: utmMedium.trim() || undefined,
        utmCampaign: (utmCampaign.trim() || slugifyCampaignParam(campaignName || title)) || undefined,
        utmContent: utmContent.trim() || undefined,
        linkedCatalogItemId: linkedCatalogId,
        linkedCatalogItemTitle: linkedCatalogTitle,
        linkedStudioProjectId,
        linkedTaskId,
        linkedWhatsappCampaignId: linkedWaCampaignId,
        approvalComment: reviewComment.trim() || null,
        brandDnaApplied,
      };

      let savedPost: ScheduledPost;
      if (editingPost?.id) {
        savedPost = await updateScheduledPost({
          data: { postId: editingPost.id, ...payload },
        });
        toast.success("Publicação atualizada.");
      } else {
        savedPost = await schedulePost({ data: payload });
        if (createTaskOnSave && savedPost.id) {
          const createdTaskId = await handleCreatePipeTaskNow(
            savedPost.id,
            savedPost.title,
            scheduledFor,
          );
          if (createdTaskId) {
            savedPost = { ...savedPost, linked_task_id: createdTaskId };
          }
        }
        toast.success("Publicação salva no calendário.");
      }

      onSaved(savedPost, Boolean(editingPost?.id));
      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar publicação.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const brandDna = workspaceContext?.brandDna;
  const canApprove = Boolean(workspaceContext?.canApprove);
  const statusMeta = EDITORIAL_STATUS_META[status] || EDITORIAL_STATUS_META.scheduled;

  const openCarouselStudio = (existing?: EditorialStudioAssetOption) => {
    const storeName = workspaceContext?.store?.name || "Empresa";
    const slugHandle = storeName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");

    if (existing?.canvasData && Array.isArray((existing.canvasData as any).slides)) {
      setCarouselProjectDraft(existing.canvasData as EscamasCarouselProject);
      return;
    }

    const brandProfile = {
      ...DEFAULT_BRAND_PROFILE,
      id: storeId || "store-brand",
      name: storeName,
      niche: storeNiche,
      primaryColor: brandDna?.primaryColor || DEFAULT_BRAND_PROFILE.primaryColor,
      secondaryColor: brandDna?.secondaryColor || DEFAULT_BRAND_PROFILE.secondaryColor,
      accentColor: brandDna?.accentColor || DEFAULT_BRAND_PROFILE.accentColor,
      handle: `@${slugHandle || "marca"}`,
      logoLetter: storeName.charAt(0).toUpperCase(),
      logoUrl: brandDna?.logoUrl || workspaceContext?.store?.logoUrl || undefined,
    };

    const slideUrls = mediaItems.filter((m) => m.kind === "image").map((m) => m.url);
    const draft: EscamasCarouselProject = {
      id: existing?.id || `editorial-${Date.now()}`,
      topic: title.trim() || seasonalLabel || "Campanha Editorial",
      title: title.trim() || seasonalLabel || "Carrossel Editorial",
      goal: "leads",
      brand: brandProfile,
      createdAt: Date.now(),
      visualStyle: "editorial_impact",
      generationMode: "escamas",
      aspectRatio: channels.includes("instagram_stories") ? "story_9_16" : "portrait_4_5",
      slides: [
        {
          id: "slide-1",
          slide_number: 1,
          layout_type: "escamas_layered",
          role_in_narrative: "hook",
          text_content: {
            badge: seasonalLabel || storeName,
            headline: title.trim() || "Destaque da Semana",
            body: caption.trim().slice(0, 180) || "Detalhes da oferta selecionada.",
          },
          background_url: slideUrls[0] || "",
          background_opacity: 0.45,
          layers: [],
        },
        {
          id: "slide-2",
          slide_number: 2,
          layout_type: "analista_craft",
          role_in_narrative: "cta",
          text_content: {
            kicker: brandDna?.archetype || storeName,
            headline: linkedCatalogTitle || "Garanta sua condição",
            body: firstComment.trim() || "Fale com nossa equipe pelo WhatsApp ou App Oficial.",
            cta_text: "Ver Oferta",
          },
          background_url: slideUrls[1] || slideUrls[0] || "",
          background_opacity: 0.45,
          layers: [],
        },
      ],
    };
    setCarouselProjectDraft(draft);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-7xl w-full h-dvh max-h-dvh overflow-hidden flex flex-col p-0 pt-safe-modal">
          <DialogHeader className="px-5 pt-5 pb-3 border-b border-border/60 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
              <div className="flex items-center gap-2 min-w-0">
                <DialogTitle className="text-lg font-bold text-foreground">
                  {editingPost ? "Editar Publicação" : "Nova Publicação"}
                </DialogTitle>
                <span className={cn("px-2 py-1 rounded-md text-xs font-semibold", statusMeta.badgeClass)}>
                  {statusMeta.label}
                </span>
                {seasonalLabel && (
                  <Badge variant="outline" className="text-xs rounded-md">
                    {seasonalLabel}
                  </Badge>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowMobilePreview((v) => !v)}
                className="lg:hidden h-11 px-3 rounded-lg text-xs font-semibold gap-2"
              >
                <Eye className="size-3.5" />
                <span>{showMobilePreview ? "Editor" : "Preview"}</span>
              </Button>
            </div>
            <DialogDescription className="sr-only">
              Editor multicanal de publicação e campanha editorial
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
              {/* Painel Esquerdo: Editor & Engines */}
              <div
                className={cn(
                  "lg:col-span-5 overflow-y-auto p-5 space-y-5 border-r border-border/60",
                  showMobilePreview && "hidden lg:block",
                )}
              >
                {/* Canais de Destino (Multi-seleção) */}
                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-foreground">
                    Canais de Destino ({channels.length})
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    {EDITORIAL_DESTINATIONS.map((dest) => {
                      const active = channels.includes(dest.id);
                      return (
                        <Button
                          key={dest.id}
                          type="button"
                          variant={active ? "secondary" : "outline"}
                          size="sm"
                          onClick={() => toggleChannel(dest.id)}
                          className={cn(
                            "h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2",
                            active && "border-primary bg-primary/10 text-primary",
                          )}
                        >
                          {active && <Check className="size-3.5 shrink-0" />}
                          <span>{dest.shortLabel}</span>
                        </Button>
                      );
                    })}
                  </div>
                </div>

                {/* Navegação interna do editor */}
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/40 p-1">
                  {(
                    [
                      { id: "content", label: "Conteúdo" },
                      { id: "media", label: `Mídia (${mediaItems.length})` },
                      { id: "templates", label: "Templates" },
                      { id: "art", label: "Arte" },
                      { id: "campaign", label: "Campanha" },
                      { id: "approval", label: "Aprovação" },
                    ] as Array<{ id: EditorTabId; label: string }>
                  ).map((t) => (
                    <Button
                      key={t.id}
                      type="button"
                      variant={activeTab === t.id ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => setActiveTab(t.id)}
                      className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold"
                    >
                      {t.label}
                    </Button>
                  ))}
                </div>

                {/* ABA 1: CONTEÚDO & BRAND DNA */}
                {activeTab === "content" && (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold">Título / Campanha *</Label>
                      <Input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Ex: Lançamento Férias de Julho"
                        className="h-11 text-sm rounded-lg"
                        required
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Data *</Label>
                        <Input
                          type="date"
                          value={dateStr}
                          onChange={(e) => setDateStr(e.target.value)}
                          className="h-11 text-xs rounded-lg"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Horário *</Label>
                        <Input
                          type="time"
                          value={timeStr}
                          onChange={(e) => setTimeStr(e.target.value)}
                          className="h-11 text-xs rounded-lg"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Etapa Kanban</Label>
                        <select
                          value={editorialStage}
                          onChange={(e) => {
                            const next = e.target.value as EditorialStage;
                            setEditorialStage(next);
                            const col = EDITORIAL_KANBAN_COLUMNS.find((c) => c.id === next);
                            if (col) setStatus(col.defaultStatus);
                          }}
                          className="w-full h-11 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {EDITORIAL_KANBAN_COLUMNS.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-semibold">Formato</Label>
                      <div className="grid grid-cols-2 gap-2">
                        {(Object.entries(typeConfig) as Array<[EditorialPostType, { label: string; icon: any }]>).map(
                          ([key, cfg]) => {
                            const Icon = cfg.icon;
                            return (
                              <Button
                                key={key}
                                type="button"
                                variant={postType === key ? "secondary" : "outline"}
                                onClick={() => {
                                  setPostType(key);
                                  if (getEditorialFormatSpec(activeFormatId).category !== "print") {
                                    setActiveFormatId(resolveDefaultFormatForChannels(channels, key));
                                  }
                                }}
                                className={cn(
                                  "h-11 px-3 rounded-lg justify-start gap-2 text-xs font-semibold",
                                  postType === key && "border-primary bg-primary/10 text-primary",
                                )}
                              >
                                <Icon className="size-4 shrink-0" />
                                <span className="truncate">{cfg.label}</span>
                              </Button>
                            );
                          },
                        )}
                      </div>
                    </div>

                    {/* Barra Brand DNA */}
                    <div className="rounded-xl bg-muted/40 p-3 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
                            <SlidersHorizontal className="size-3.5 text-primary shrink-0" />
                            <span>Perfil da Marca</span>
                            {brandDna?.configured && brandDna.archetype && (
                              <Badge variant="secondary" className="text-xs rounded-md">
                                {brandDna.archetype}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground truncate">
                            {brandDna?.configured
                              ? brandDna.toneOfVoice || "Tom de voz configurado"
                              : "Configure sua Identidade Visual para personalizar tom e vocabulário"}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {!brandDna?.configured && (
                            <Button asChild variant="ghost" size="sm" className="h-11 sm:h-9 px-3 rounded-lg text-xs">
                              <Link to="/workspace/marketing/brand-kit">Configurar</Link>
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleGenerateCopyWithBrandDna()}
                            disabled={isGeneratingCopy}
                            className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2"
                          >
                            {isGeneratingCopy ? (
                              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                            ) : (
                              <SlidersHorizontal className="size-3.5 text-primary" />
                            )}
                            <span>Gerar Copy</span>
                          </Button>
                        </div>
                      </div>

                      {brandDna?.configured &&
                        ((brandDna.contentPillars?.length || 0) > 0 ||
                          (brandDna.doWords?.length || 0) > 0 ||
                          (brandDna.dontWords?.length || 0) > 0) && (
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50">
                            {(brandDna.contentPillars || []).length > 0 && (
                              <select
                                value={selectedPillar}
                                onChange={(e) => setSelectedPillar(e.target.value)}
                                aria-label="Pilar de conteúdo"
                                className="h-11 sm:h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <option value="">Pilar automático</option>
                                {(brandDna.contentPillars || []).map((pillar) => (
                                  <option key={pillar} value={pillar}>
                                    {pillar}
                                  </option>
                                ))}
                              </select>
                            )}
                            {(brandDna.doWords || []).slice(0, 3).map((w) => (
                              <Badge key={w} variant="outline" className="text-xs rounded-md text-success">
                                + {w}
                              </Badge>
                            ))}
                            {(brandDna.dontWords || []).slice(0, 2).map((w) => (
                              <Badge key={w} variant="outline" className="text-xs rounded-md text-destructive">
                                - {w}
                              </Badge>
                            ))}
                          </div>
                        )}
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-semibold">Legenda / Mensagem</Label>
                      <Textarea
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        rows={5}
                        placeholder="Escreva o texto principal ou gere com o Perfil da Marca"
                        className="text-sm rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Primeiro Comentário</Label>
                        <Input
                          value={firstComment}
                          onChange={(e) => setFirstComment(e.target.value)}
                          placeholder="CTA complementar ou link na bio"
                          className="h-11 text-xs rounded-lg"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Hashtags</Label>
                        <Input
                          value={hashtagsRaw}
                          onChange={(e) => setHashtagsRaw(e.target.value)}
                          placeholder="#viagem #oferta #ferias"
                          className="h-11 text-xs rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ABA 2: MÍDIA, ESTÚDIO CRIATIVO & CATÁLOGO */}
                {activeTab === "media" && (
                  <div className="space-y-5">
                    {/* Upload multi-arquivo + URL */}
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold">
                        Upload (Imagem, Carrossel ou Vídeo/Reel)
                      </Label>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex h-11 min-h-11 px-4 items-center gap-2 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs font-semibold cursor-pointer focus-within:ring-2 focus-within:ring-ring">
                          {isUploading ? (
                            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                          ) : (
                            <Upload className="size-4" />
                          )}
                          <span>Enviar Arquivos</span>
                          <input
                            type="file"
                            accept="image/*,video/mp4,video/webm,video/quicktime"
                            multiple
                            className="sr-only"
                            disabled={isUploading}
                            onChange={(e) => void handleUploadFiles(e.target.files)}
                          />
                        </label>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openCarouselStudio()}
                          className="h-11 px-3 rounded-lg text-xs font-semibold gap-2"
                        >
                          <Layers className="size-4 text-primary" />
                          <span>Criar Carrossel</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setIsFlyerOpen(true)}
                          className="h-11 px-3 rounded-lg text-xs font-semibold gap-2"
                        >
                          <ImagePlus className="size-4 text-primary" />
                          <span>Criar Flyer</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setIsLayersCanvasOpen(true)}
                          className="h-11 px-3 rounded-lg text-xs font-semibold gap-2"
                        >
                          <Palette className="size-4 text-primary" />
                          <span>Camadas</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setIsVideoStudioOpen(true)}
                          className="h-11 px-3 rounded-lg text-xs font-semibold gap-2"
                        >
                          <Film className="size-4 text-primary" />
                          <span>Vídeo / Reels</span>
                        </Button>
                        <Button asChild variant="outline" className="h-11 px-3 rounded-lg text-xs font-semibold gap-2">
                          <Link
                            to="/workspace/estudio"
                            search={{ projectId: undefined, productId: undefined, mode: "graphic" }}
                          >
                            <Palette className="size-4 text-primary" />
                            <span>Estúdio Completo</span>
                          </Link>
                        </Button>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <Input
                          value={manualMediaUrl}
                          onChange={(e) => setManualMediaUrl(e.target.value)}
                          placeholder="Ou cole a URL direta de uma imagem/vídeo"
                          className="h-11 text-xs rounded-lg flex-1"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            appendMediaItem(manualMediaUrl, "upload");
                            setManualMediaUrl("");
                          }}
                          disabled={!manualMediaUrl.trim()}
                          className="h-11 px-3 rounded-lg text-xs font-semibold"
                        >
                          Anexar
                        </Button>
                      </div>
                    </div>

                    {/* Carrossel ordenável */}
                    {mediaItems.length > 0 && (
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">
                          Ordem da Mídia ({mediaItems.length})
                        </Label>
                        <div className="space-y-2">
                          {mediaItems.map((m, idx) => (
                            <div
                              key={m.id}
                              className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background p-2"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                {m.kind === "video" ? (
                                  <div className="size-12 rounded-md bg-muted flex items-center justify-center shrink-0">
                                    <Film className="size-5 text-primary" />
                                  </div>
                                ) : (
                                  <img
                                    src={m.url}
                                    alt={`Mídia ${idx + 1}`}
                                    className="size-12 rounded-md object-cover border border-border/50 shrink-0"
                                  />
                                )}
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-foreground">
                                    Slide {idx + 1} · {m.kind === "video" ? "Vídeo" : "Imagem"}
                                  </p>
                                  <p className="text-xs text-muted-foreground truncate">{m.url}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={idx === 0}
                                  onClick={() => moveMedia(idx, -1)}
                                  className="size-11 min-h-11 p-0 rounded-lg"
                                  aria-label={`Subir slide ${idx + 1}`}
                                >
                                  <ArrowUp className="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={idx === mediaItems.length - 1}
                                  onClick={() => moveMedia(idx, 1)}
                                  className="size-11 min-h-11 p-0 rounded-lg"
                                  aria-label={`Descer slide ${idx + 1}`}
                                >
                                  <ArrowDown className="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => removeMedia(m.id)}
                                  className="size-11 min-h-11 p-0 rounded-lg text-muted-foreground hover:text-destructive"
                                  aria-label={`Remover slide ${idx + 1}`}
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Projetos salvos do Estúdio Criativo */}
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold flex items-center gap-2">
                        <Layers className="size-3.5 text-primary" />
                        <span>Puxar do Estúdio Criativo</span>
                      </Label>
                      {(workspaceContext?.studioProjects || []).length === 0 ? (
                        <p className="text-xs text-muted-foreground rounded-lg bg-muted/40 p-3">
                          Nenhum projeto salvo no Estúdio ainda.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {(workspaceContext?.studioProjects || []).slice(0, 6).map((proj) => (
                            <Button
                              key={proj.id}
                              type="button"
                              variant={linkedStudioProjectId === proj.id ? "secondary" : "outline"}
                              onClick={() => handleImportStudioProject(proj)}
                              className="h-auto min-h-11 p-3 rounded-lg justify-start gap-3 text-left"
                            >
                              {proj.thumbnailUrl ? (
                                <img
                                  src={proj.thumbnailUrl}
                                  alt={proj.title}
                                  className="size-10 rounded-md object-cover shrink-0"
                                />
                              ) : (
                                <div className="size-10 rounded-md bg-muted flex items-center justify-center shrink-0">
                                  <Palette className="size-4 text-muted-foreground" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <span className="text-xs font-semibold text-foreground block truncate">
                                  {proj.title}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  {proj.slideUrls.length} mídia(s) · {proj.aspectRatio}
                                </span>
                              </div>
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Itens do Catálogo (Pacotes, Produtos, Eventos) */}
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold flex items-center gap-2">
                        <Package className="size-3.5 text-primary" />
                        <span>Vincular Item do Catálogo</span>
                      </Label>
                      {(workspaceContext?.catalogItems || []).length === 0 ? (
                        <p className="text-xs text-muted-foreground rounded-lg bg-muted/40 p-3">
                          Nenhum item publicado no catálogo desta empresa.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {(workspaceContext?.catalogItems || []).slice(0, 6).map((item) => (
                            <Button
                              key={`${item.source}-${item.id}`}
                              type="button"
                              variant={linkedCatalogId === item.id ? "secondary" : "outline"}
                              onClick={() => handleBindCatalogItem(item)}
                              className="h-auto min-h-11 p-3 rounded-lg justify-start gap-3 text-left"
                            >
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.title}
                                  className="size-10 rounded-md object-cover shrink-0"
                                />
                              ) : (
                                <div className="size-10 rounded-md bg-muted flex items-center justify-center shrink-0">
                                  <Package className="size-4 text-muted-foreground" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <span className="text-xs font-semibold text-foreground block truncate">
                                  {item.title}
                                </span>
                                {typeof item.priceCents === "number" && item.priceCents > 0 && (
                                  <span className="text-xs text-muted-foreground tabular-nums">
                                    {new Intl.NumberFormat("pt-BR", {
                                      style: "currency",
                                      currency: "BRL",
                                    }).format(item.priceCents / 100)}
                                  </span>
                                )}
                              </div>
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ABA 3: CAMPANHA, UTM, TAREFA PIPE & WHATSAPP */}
                {activeTab === "campaign" && (
                  <div className="space-y-5">
                    <div className="space-y-3">
                      <Label className="text-xs font-semibold flex items-center gap-2">
                        <Link2 className="size-3.5 text-primary" />
                        <span>Rastreamento de Campanha & UTM</span>
                      </Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-2">
                          <Label className="text-xs text-muted-foreground">Nome da Campanha</Label>
                          <Input
                            value={campaignName}
                            onChange={(e) => {
                              setCampaignName(e.target.value);
                              if (!utmCampaign) setUtmCampaign(slugifyCampaignParam(e.target.value));
                            }}
                            placeholder="Ex: Férias de Julho"
                            className="h-11 text-xs rounded-lg"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-xs text-muted-foreground">URL de Destino</Label>
                          <Input
                            value={targetUrl}
                            onChange={(e) => setTargetUrl(e.target.value)}
                            placeholder="https://waesy.com.br/app/..."
                            className="h-11 text-xs rounded-lg"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <Input
                          value={utmSource}
                          onChange={(e) => setUtmSource(e.target.value)}
                          placeholder="utm_source"
                          className="h-11 text-xs rounded-lg"
                          aria-label="UTM Source"
                        />
                        <Input
                          value={utmMedium}
                          onChange={(e) => setUtmMedium(e.target.value)}
                          placeholder="utm_medium"
                          className="h-11 text-xs rounded-lg"
                          aria-label="UTM Medium"
                        />
                        <Input
                          value={utmCampaign}
                          onChange={(e) => setUtmCampaign(e.target.value)}
                          placeholder="utm_campaign"
                          className="h-11 text-xs rounded-lg"
                          aria-label="UTM Campaign"
                        />
                        <Input
                          value={utmContent}
                          onChange={(e) => setUtmContent(e.target.value)}
                          placeholder="utm_content"
                          className="h-11 text-xs rounded-lg"
                          aria-label="UTM Content"
                        />
                      </div>
                      {generatedUtmUrl && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
                          <span className="text-xs text-info truncate">{generatedUtmUrl}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              void navigator.clipboard?.writeText(generatedUtmUrl);
                              setCopiedUtm(true);
                              setTimeout(() => setCopiedUtm(false), 1800);
                              toast.success("Link UTM copiado.");
                            }}
                            className="h-11 sm:h-9 px-3 rounded-lg text-xs gap-1 shrink-0"
                          >
                            {copiedUtm ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                            <span>Copiar</span>
                          </Button>
                        </div>
                      )}

                      {editingPost && (
                        <div className="grid grid-cols-2 gap-3 pt-1">
                          <div className="rounded-lg bg-muted/40 p-3">
                            <span className="text-xs text-muted-foreground block">Cliques UTM</span>
                            <span className="text-base font-bold text-foreground tabular-nums">
                              {editingPost.utm_metrics?.clicks ?? 0}
                            </span>
                          </div>
                          <div className="rounded-lg bg-muted/40 p-3">
                            <span className="text-xs text-muted-foreground block">Leads Gerados</span>
                            <span className="text-base font-bold text-foreground tabular-nums">
                              {editingPost.utm_metrics?.leads ?? 0}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Tarefa no Pipe */}
                    <div className="rounded-xl bg-muted/40 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ClipboardList className="size-4 text-primary" />
                          <span className="text-xs font-semibold text-foreground">
                            Tarefa de Produção (Pipe)
                          </span>
                        </div>
                        {linkedTaskId && (
                          <Button asChild variant="outline" size="sm" className="h-11 sm:h-9 px-3 rounded-lg text-xs">
                            <Link to="/workspace/tarefas">Abrir Tarefas</Link>
                          </Button>
                        )}
                      </div>

                      {!linkedTaskId && (
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={taskAssigneeRole}
                            onChange={(e) => setTaskAssigneeRole(e.target.value as any)}
                            aria-label="Responsável pela produção"
                            className="h-11 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <option value="designer">Designer / Arte</option>
                            <option value="social_media">Social Media</option>
                            <option value="copywriter">Copywriter</option>
                          </select>
                          {editingPost?.id ? (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() =>
                                void handleCreatePipeTaskNow(
                                  editingPost.id,
                                  title || editingPost.title,
                                  `${dateStr}T${timeStr}:00.000Z`,
                                )
                              }
                              disabled={isCreatingTask}
                              className="h-11 px-3 rounded-lg text-xs font-semibold gap-2"
                            >
                              {isCreatingTask && (
                                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                              )}
                              <span>Criar Tarefa</span>
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant={createTaskOnSave ? "secondary" : "outline"}
                              onClick={() => setCreateTaskOnSave((v) => !v)}
                              className={cn(
                                "h-11 px-3 rounded-lg text-xs font-semibold gap-2",
                                createTaskOnSave && "border-primary bg-primary/10 text-primary",
                              )}
                            >
                              {createTaskOnSave && <Check className="size-3.5" />}
                              <span>Criar ao Salvar</span>
                            </Button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Sincronização com Campanha WhatsApp */}
                    {(channels.includes("whatsapp_campaign") || channels.includes("whatsapp_status")) && (
                      <div className="rounded-xl bg-muted/40 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <MessageSquare className="size-4 text-success" />
                            <span className="text-xs font-semibold text-foreground">
                              Disparo WhatsApp
                            </span>
                          </div>
                          <Button asChild variant="ghost" size="sm" className="h-11 sm:h-9 px-3 rounded-lg text-xs">
                            <Link to="/workspace/whatsapp/automacoes">Automações</Link>
                          </Button>
                        </div>

                        {linkedWaCampaignId ? (
                          <Badge variant="secondary" className="text-xs">
                            Campanha WhatsApp vinculada
                          </Badge>
                        ) : (workspaceContext?.whatsappInstances || []).length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            Conecte uma instância WhatsApp em Atendimento para criar campanhas direto daqui.
                          </p>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={selectedWaInstanceId}
                              onChange={(e) => setSelectedWaInstanceId(e.target.value)}
                              aria-label="Instância WhatsApp"
                              className="h-11 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {(workspaceContext?.whatsappInstances || []).map((inst) => (
                                <option key={inst.id} value={inst.id}>
                                  {inst.label}
                                </option>
                              ))}
                            </select>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => void handleSyncWhatsAppNow()}
                              disabled={isSyncingWa}
                              className="h-11 px-3 rounded-lg text-xs font-semibold gap-2"
                            >
                              {isSyncingWa && (
                                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                              )}
                              <span>Criar Campanha</span>
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* ABA 4: APROVAÇÃO & HISTÓRICO */}
                {activeTab === "approval" && (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold">Comentário de Aprovação / Ajuste</Label>
                      <Textarea
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        rows={3}
                        placeholder="Deixe uma observação para o social media ou gestor"
                        className="text-xs rounded-lg"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isReviewing}
                        onClick={() => void handleReviewAction("submit_approval")}
                        className="h-11 px-3 rounded-lg text-xs font-semibold gap-2"
                      >
                        <Send className="size-3.5" />
                        <span>Pedir Aprovação</span>
                      </Button>

                      {canApprove && editingPost?.id && (
                        <>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={isReviewing}
                            onClick={() => void handleReviewAction("approve")}
                            className="h-11 px-3 rounded-lg text-xs font-semibold gap-2 bg-success/10 text-success hover:bg-success/20"
                          >
                            <CheckCircle2 className="size-3.5" />
                            <span>Aprovar</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isReviewing}
                            onClick={() => void handleReviewAction("request_changes")}
                            className="h-11 px-3 rounded-lg text-xs font-semibold gap-2"
                          >
                            <MessageSquareWarning className="size-3.5" />
                            <span>Pedir Ajuste</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isReviewing}
                            onClick={() => void handleReviewAction("mark_published")}
                            className="h-11 px-3 rounded-lg text-xs font-semibold gap-2"
                          >
                            <Check className="size-3.5" />
                            <span>Marcar Publicado</span>
                          </Button>
                        </>
                      )}
                    </div>

                    {/* Histórico de Aprovação */}
                    {(editingPost?.approval_history || []).length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-border/60">
                        <Label className="text-xs font-semibold">Histórico de Revisão</Label>
                        <div className="space-y-2">
                          {(editingPost?.approval_history || []).map((entry, idx) => (
                            <div
                              key={`${entry.at}-${idx}`}
                              className="rounded-lg bg-muted/40 p-3 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-foreground">
                                  {entry.actor_name || "Equipe"} ·{" "}
                                  {entry.action === "approved"
                                    ? "Aprovado"
                                    : entry.action === "changes_requested"
                                      ? "Ajuste solicitado"
                                      : entry.action === "published"
                                        ? "Publicado"
                                        : "Enviado para aprovação"}
                                </span>
                                <span className="text-muted-foreground tabular-nums">
                                  {new Date(entry.at).toLocaleDateString("pt-BR")}
                                </span>
                              </div>
                              {entry.comment && (
                                <p className="text-muted-foreground break-words">{entry.comment}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ABA: TEMPLATES & ENGINES */}
                {activeTab === "templates" && (
                  <EditorialTemplatesPanel
                    storeName={workspaceContext?.store?.name || "Empresa"}
                    storeNiche={storeNiche}
                    title={title}
                    caption={caption}
                    imageUrl={mediaItems[0]?.url || null}
                    formatSpec={getEditorialFormatSpec(activeFormatId)}
                    onAttachRenderedImage={(url, source) => {
                      appendMediaItem(url, source, "image");
                    }}
                    onOpenFlyerPro={() => setIsFlyerOpen(true)}
                    onOpenLayersCanvas={() => setIsLayersCanvasOpen(true)}
                    onOpenCarouselStudio={() => openCarouselStudio()}
                    onOpenVideoStudio={() => setIsVideoStudioOpen(true)}
                  />
                )}

                {/* ABA: ARTE & TEMAS */}
                {activeTab === "art" && (
                  <EditorialArtPanel
                    storeName={workspaceContext?.store?.name || "Empresa"}
                    title={title}
                    caption={caption}
                    utmUrl={generatedUtmUrl || undefined}
                    imageUrl={mediaItems[0]?.url || null}
                    formatSpec={getEditorialFormatSpec(activeFormatId)}
                    onAttachRenderedImage={(url, source) => {
                      appendMediaItem(url, source, "image");
                    }}
                  />
                )}
              </div>

              {/* Painel Direito: Palco Real em Proporção Exata */}
              <div
                className={cn(
                  "lg:col-span-7 flex flex-col min-h-0 overflow-hidden p-5 bg-muted/20",
                  !showMobilePreview && "hidden lg:flex",
                )}
              >
                <EditorialChannelPreview
                  storeName={workspaceContext?.store?.name || "Empresa"}
                  storeLogoUrl={workspaceContext?.store?.logoUrl}
                  title={title}
                  caption={caption}
                  firstComment={firstComment}
                  hashtags={parseHashtagsInput(hashtagsRaw)}
                  channels={channels}
                  postType={postType}
                  mediaItems={mediaItems}
                  utmUrl={generatedUtmUrl || undefined}
                  scheduledLabel={dateStr && timeStr ? `${dateStr} · ${timeStr}` : undefined}
                  activeFormatId={activeFormatId}
                  onFormatChange={setActiveFormatId}
                />
              </div>
            </div>

            {/* Rodapé fixo do modal */}
            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border/60 bg-background shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="h-11 px-4 rounded-lg text-xs font-semibold"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting || isUploading}
                className="h-11 px-5 rounded-lg text-xs font-semibold gap-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <>
                    <CalendarIcon className="size-4" />
                    <span>{editingPost ? "Salvar" : "Agendar"}</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal de Flyer Promocional carregado sob demanda (anti-chunks) */}
      {isFlyerOpen && (
        <Suspense fallback={null}>
          <LazyTravelPromoFlyerModal
            open={isFlyerOpen}
            onOpenChange={setIsFlyerOpen}
            niche={storeNiche}
            storeName={workspaceContext?.store?.name || "Empresa"}
            destinationTitle={title || linkedCatalogTitle || undefined}
            priceCents={linkedCatalogPriceCents}
            backgroundImageUrl={mediaItems[0]?.url || null}
            publicOfferUrl={generatedUtmUrl || undefined}
            onAttachToClassified={(url) => {
              appendMediaItem(url, "flyer", "image");
              setIsFlyerOpen(false);
              toast.success("Flyer anexado à publicação.");
            }}
          />
        </Suspense>
      )}

      {/* Editor de Carrossel do Estúdio carregado sob demanda */}
      {carouselProjectDraft && (
        <Suspense fallback={null}>
          <LazyCarouselStudioEditor
            project={carouselProjectDraft}
            isOpen={Boolean(carouselProjectDraft)}
            onClose={() => setCarouselProjectDraft(null)}
            onScheduleToCalendar={(payload) => {
              if (!title.trim() && payload.title) setTitle(payload.title);
              if (!caption.trim() && payload.caption) setCaption(payload.caption);
              payload.slideUrls.forEach((u) => appendMediaItem(u, "studio", "image"));
              if (
                payload.projectId &&
                /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                  payload.projectId,
                )
              ) {
                setLinkedStudioProjectId(payload.projectId);
              }
              setCarouselProjectDraft(null);
            }}
          />
        </Suspense>
      )}

      {/* Estúdio de Vídeo / Reels carregado sob demanda */}
      {isVideoStudioOpen && (
        <Suspense fallback={null}>
          <LazyVideoStudioEditor
            isOpen={isVideoStudioOpen}
            onClose={() => setIsVideoStudioOpen(false)}
            initialTitle={title || "Vídeo Editorial"}
            initialAspect={
              getEditorialFormatSpec(activeFormatId).widthPx >=
              getEditorialFormatSpec(activeFormatId).heightPx
                ? "16:9"
                : "9:16"
            }
            onExportToStore={(videoUrl) => {
              appendMediaItem(videoUrl, "studio", "video");
              setIsVideoStudioOpen(false);
              toast.success("Vídeo anexado à publicação.");
            }}
          />
        </Suspense>
      )}

      {/* Editor de Camadas & Elementos (StudioCanvas) carregado sob demanda */}
      {isLayersCanvasOpen && (
        <Dialog open={isLayersCanvasOpen} onOpenChange={setIsLayersCanvasOpen}>
          <DialogContent className="sm:max-w-6xl h-dvh max-h-dvh flex flex-col p-4 pt-safe-modal">
            <DialogHeader className="shrink-0">
              <DialogTitle className="text-base font-bold">Camadas & Elementos</DialogTitle>
              <DialogDescription className="text-xs">
                Edite camadas, stickers, formas e QR Code em proporção real.
              </DialogDescription>
            </DialogHeader>
            <div className="flex-1 min-h-0 overflow-auto">
              <Suspense fallback={null}>
                <LazyStudioCanvas
                  exportLabel="Anexar à Publicação"
                  aspectRatio={
                    getEditorialFormatSpec(activeFormatId).studioRatio === "4:5"
                      ? "1:1"
                      : getEditorialFormatSpec(activeFormatId).studioRatio
                  }
                  onExportToHero={async (imageUrl) => {
                    try {
                      let finalUrl = imageUrl;
                      if (imageUrl.startsWith("data:")) {
                        const res = await fetch(imageUrl);
                        const blob = await res.blob();
                        const file = new File([blob], `camadas-${Date.now()}.png`, {
                          type: blob.type || "image/png",
                        });
                        finalUrl = await uploadClassifiedMedia(file);
                      }
                      appendMediaItem(finalUrl, "studio", "image");
                      setIsLayersCanvasOpen(false);
                      toast.success("Arte de camadas anexada à publicação.");
                    } catch (err) {
                      console.error("[EditorialComposer] Failed to upload canvas art:", err);
                      toast.error("Não foi possível salvar a arte de camadas.");
                    }
                  }}
                />
              </Suspense>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
