import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Calendar as CalendarIcon,
  Plus,
  Clock,
  ImageIcon,
  Tag,
  Megaphone,
  Layers,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Pencil,
  LayoutGrid,
  List,
  Palette,
  MessageSquare,
  CalendarRange,
  Kanban,
  Sparkles,
  Link2,
  ClipboardList,
  CheckCircle2,
  Bookmark,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  listScheduledPosts,
  getEditorialWorkspaceContext,
  reschedulePost,
  updateEditorialPostStage,
  deleteScheduledPost,
  type EditorialWorkspaceContextDTO,
  type ScheduledPost,
} from "@/services/editorial.functions";
import { getUserSession } from "@/services/auth.functions";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import {
  EDITORIAL_DESTINATION_MAP,
  EDITORIAL_STATUS_META,
  getSeasonalOpportunitiesForMonth,
  getUpcomingSeasonalOpportunities,
  type EditorialPostType,
  type EditorialStage,
  type EditorialStatus,
  type SeasonalOpportunity,
} from "@/lib/editorial/editorial-domain";
import { EditorialKanbanBoard } from "@/components/editorial/editorial-kanban-board";
import {
  EditorialComposerDialog,
  type EditorialComposerPrefill,
} from "@/components/editorial/editorial-composer-dialog";
import { formatDate } from "@/lib/datetime";
import { cn } from "@/lib/utils";

function CalendarioEditorialSkeleton() {
  return (
    <div className="space-y-6 w-full pb-32 pb-safe">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-border/60">
        <Skeleton className="h-8 w-52 rounded-lg" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-11 w-56 rounded-lg" />
          <Skeleton className="h-11 w-36 rounded-lg" />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-7 gap-2">
        {Array.from({ length: 14 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/workspace/cms/calendario")({
  head: () => ({ meta: [{ title: "Calendário Editorial | Waesy" }] }),
  pendingComponent: CalendarioEditorialSkeleton,
  loader: async () => {
    try {
      const [postsResult, sessionResult, workspaceContextResult] = await Promise.allSettled([
        listScheduledPosts(),
        getUserSession(),
        getEditorialWorkspaceContext(),
      ]);
      if (postsResult.status === "rejected") {
        throw postsResult.reason;
      }
      const posts = postsResult.value;
      const session = sessionResult.status === "fulfilled" ? sessionResult.value : null;
      const workspaceContext =
        workspaceContextResult.status === "fulfilled" ? workspaceContextResult.value : null;
      const activeStoreId =
        workspaceContext?.store?.id ||
        session?.store_id ||
        session?.memberships?.[0]?.store_id ||
        "";
      const activeMembership = (session?.memberships || []).find(
        (m: any) => m.store_id === activeStoreId,
      ) as any;
      const storeContext = activeMembership?.store || activeMembership || {};
      const storeNiche = resolveUnifiedNicheId(storeContext);
      return {
        posts: posts || [],
        storeId: activeStoreId,
        storeNiche,
        workspaceContext,
        loadError: null as string | null,
      };
    } catch (err: any) {
      console.error("[loader:workspace.cms.calendario] Unhandled loader error:", err);
      return {
        posts: [] as ScheduledPost[],
        storeId: "",
        storeNiche: "retail",
        workspaceContext: null as EditorialWorkspaceContextDTO | null,
        loadError: err?.message || "Não foi possível carregar o calendário editorial.",
      };
    }
  },
  component: CalendarioEditorialPage,
});

function getTypeConfigForNiche(niche: string): Record<
  EditorialPostType,
  { label: string; icon: any; colorClass: string; borderClass: string }
> {
  const isTourism = niche === "tourism" || /turis|viag|agenc|hotel/.test(niche);
  const isGastro = niche === "gastronomy" || /gastro|restaur|food|delivery/.test(niche);
  const isHealthBeauty =
    ["healthcare", "dental", "psychology", "aesthetics_clinic", "beauty_salon", "barbershop"].includes(
      niche,
    ) || /saud|clin|belez|barbe|estet/.test(niche);
  const isRealEstate = niche === "real_estate";
  const isEvents = niche === "events";

  return {
    story: {
      label: isTourism
        ? "Story de Destino"
        : isGastro
          ? "Story do Cardápio"
          : isRealEstate
            ? "Tour de Imóvel"
            : "Story / Reels",
      icon: ImageIcon,
      colorClass: "bg-primary/10 text-primary",
      borderClass: "border-primary/30",
    },
    flyer: {
      label: isTourism
        ? "Embarque / Grupo"
        : isHealthBeauty
          ? "Aviso / Agenda"
          : isGastro
            ? "Combo / Cardápio"
            : isEvents
              ? "Lote / Atração"
              : isRealEstate
                ? "Lançamento"
                : "Encarte / Evento",
      icon: Layers,
      colorClass: "bg-info/10 text-info",
      borderClass: "border-info/30",
    },
    product_drop: {
      label: isTourism
        ? "Oferta de Pacote"
        : isHealthBeauty
          ? "Tratamento / Pacote"
          : isGastro
            ? "Prato em Destaque"
            : isRealEstate
              ? "Imóvel em Destaque"
              : "Oferta / Catálogo",
      icon: Tag,
      colorClass: "bg-success/10 text-success",
      borderClass: "border-success/30",
    },
    ad_campaign: {
      label: "Campanha / Anúncio",
      icon: Megaphone,
      colorClass: "bg-warning text-warning-strong",
      borderClass: "border-warning",
    },
  };
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function CalendarioEditorialPage() {
  const router = useRouter();
  const loaderData = Route.useLoaderData() as any;
  const initialPosts = Array.isArray(loaderData) ? loaderData : loaderData?.posts || [];
  const storeId: string = !Array.isArray(loaderData) ? loaderData?.storeId || "" : "";
  const storeNiche: string = !Array.isArray(loaderData) ? loaderData?.storeNiche || "retail" : "retail";
  const workspaceContext: EditorialWorkspaceContextDTO | null = !Array.isArray(loaderData)
    ? loaderData?.workspaceContext || null
    : null;
  const loadError = !Array.isArray(loaderData) ? loaderData?.loadError : null;
  const TYPE_CONFIG = useMemo(() => getTypeConfigForNiche(storeNiche), [storeNiche]);

  const [posts, setPosts] = useState<ScheduledPost[]>(Array.isArray(initialPosts) ? initialPosts : []);
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<ScheduledPost | null>(null);
  const [composerPrefill, setComposerPrefill] = useState<EditorialComposerPrefill | null>(null);

  const [viewMode, setViewMode] = useState<"month" | "week" | "kanban" | "list">("month");
  const [calendarAnchor, setCalendarAnchor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  });
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [channelGroupFilter, setChannelGroupFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Drag & Drop state para reagendamento no calendário
  const [draggedPostId, setDraggedPostId] = useState<string | null>(null);
  const [dragOverDateKey, setDragOverDateKey] = useState<string | null>(null);

  const openCreateModal = (prefill?: EditorialComposerPrefill) => {
    setEditingPost(null);
    setComposerPrefill(prefill || null);
    setComposerOpen(true);
  };

  const openEditModal = (post: ScheduledPost) => {
    setEditingPost(post);
    setComposerPrefill(null);
    setComposerOpen(true);
  };

  const handleSavedPost = (saved: ScheduledPost, isEdit: boolean) => {
    setPosts((prev) => {
      const next = isEdit ? prev.map((p) => (p.id === saved.id ? saved : p)) : [...prev, saved];
      return next.sort(
        (a, b) => new Date(a.scheduled_for).getTime() - new Date(b.scheduled_for).getTime(),
      );
    });
  };

  const handleMoveToDateKey = async (postId: string, targetDateKey: string) => {
    const post = posts.find((p) => p.id === postId);
    if (!post) return;
    const oldTime = String(post.scheduled_for || "").slice(11, 16) || "18:00";
    const newScheduledFor = `${targetDateKey}T${oldTime}:00.000Z`;
    const previous = posts;
    setPosts((prev) =>
      prev
        .map((p) => (p.id === postId ? { ...p, scheduled_for: newScheduledFor } : p))
        .sort((a, b) => new Date(a.scheduled_for).getTime() - new Date(b.scheduled_for).getTime()),
    );
    try {
      await reschedulePost({ data: { postId, newScheduledFor } });
      toast.success(`Reagendado para ${targetDateKey}.`);
    } catch (e: unknown) {
      setPosts(previous);
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao reagendar.");
    }
  };

  const handleMoveDay = async (postId: string, deltaDays: number) => {
    const post = posts.find((p) => p.id === postId);
    if (!post) return;

    const currentD = new Date(post.scheduled_for);
    currentD.setDate(currentD.getDate() + deltaDays);
    const newScheduledFor = currentD.toISOString();
    const previous = posts;

    setPosts((prev) =>
      prev
        .map((p) => (p.id === postId ? { ...p, scheduled_for: newScheduledFor } : p))
        .sort((a, b) => new Date(a.scheduled_for).getTime() - new Date(b.scheduled_for).getTime()),
    );

    try {
      await reschedulePost({ data: { postId, newScheduledFor } });
      toast.success(
        deltaDays > 0 ? "Adiantado em 1 dia no calendário." : "Retrocedido 1 dia no calendário.",
      );
    } catch (e: unknown) {
      setPosts(previous);
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao reagendar.");
    }
  };

  const handleMoveStage = async (postId: string, editorialStage: EditorialStage) => {
    const previous = posts;
    try {
      const updated = await updateEditorialPostStage({
        data: { postId, editorialStage },
      });
      setPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
      toast.success("Etapa editorial atualizada.");
    } catch (e: unknown) {
      setPosts(previous);
      toast.error(e instanceof Error ? e.message : "Erro ao mover etapa.");
    }
  };

  const handleReviewPost = async (
    postId: string,
    action: "approve" | "request_changes",
    comment?: string,
  ) => {
    const previous = posts;
    try {
      const updated = await updateEditorialPostStage({
        data: { postId, reviewAction: action, comment },
      });
      setPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
      toast.success(action === "approve" ? "Publicação aprovada." : "Ajuste solicitado.");
    } catch (e: unknown) {
      setPosts(previous);
      toast.error(e instanceof Error ? e.message : "Erro ao revisar publicação.");
    }
  };

  const handleDeletePost = async (postId: string) => {
    const previous = posts;
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    try {
      await deleteScheduledPost({ data: { postId } });
      toast.success("Publicação removida do calendário.");
    } catch (e: unknown) {
      setPosts(previous);
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao excluir publicação.");
    }
  };

  const visiblePosts = useMemo(() => {
    return posts.filter((p) => {
      if (typeFilter !== "all" && p.type !== typeFilter) return false;
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (channelGroupFilter !== "all") {
        const hasGroup = (p.channels || []).some(
          (ch) => EDITORIAL_DESTINATION_MAP[ch]?.group === channelGroupFilter,
        );
        if (!hasGroup) return false;
      }
      return true;
    });
  }, [posts, typeFilter, statusFilter, channelGroupFilter]);

  const seasonalOpportunities = useMemo(
    () =>
      getSeasonalOpportunitiesForMonth(
        calendarAnchor.getFullYear(),
        calendarAnchor.getMonth(),
        storeNiche,
      ),
    [calendarAnchor, storeNiche],
  );

  const upcomingSeasonalOpportunities = useMemo(
    () => getUpcomingSeasonalOpportunities(calendarAnchor, storeNiche, 5),
    [calendarAnchor, storeNiche],
  );

  const seasonalByDateKey = useMemo(() => {
    const map = new Map<string, SeasonalOpportunity[]>();
    for (const ev of seasonalOpportunities) {
      const existing = map.get(ev.dateKey) || [];
      existing.push(ev);
      map.set(ev.dateKey, existing);
    }
    return map;
  }, [seasonalOpportunities]);

  const monthDays = useMemo(() => {
    const y = calendarAnchor.getFullYear();
    const m = calendarAnchor.getMonth();
    const firstDay = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const cells: Array<{ dateKey: string | null; day: number | null }> = [];
    for (let i = 0; i < firstDay; i += 1) cells.push({ dateKey: null, day: null });
    for (let d = 1; d <= daysInMonth; d += 1) {
      const key = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ dateKey: key, day: d });
    }
    return cells;
  }, [calendarAnchor]);

  const weekDays = useMemo(() => {
    const start = new Date(calendarAnchor);
    start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return {
        dateKey: toDateKey(d),
        day: d.getDate(),
        weekdayLabel: d.toLocaleDateString("pt-BR", { weekday: "short" }),
        monthLabel: d.toLocaleDateString("pt-BR", { month: "short" }),
      };
    });
  }, [calendarAnchor]);

  const periodHeaderLabel = useMemo(() => {
    if (viewMode === "week" && weekDays.length === 7) {
      return `${weekDays[0].day} ${weekDays[0].monthLabel} – ${weekDays[6].day} ${weekDays[6].monthLabel}`;
    }
    return calendarAnchor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  }, [viewMode, weekDays, calendarAnchor]);

  const shiftCalendarPeriod = (direction: -1 | 1) => {
    setCalendarAnchor((prev) => {
      if (viewMode === "week") {
        const next = new Date(prev);
        next.setDate(prev.getDate() + direction * 7);
        return next;
      }
      return new Date(prev.getFullYear(), prev.getMonth() + direction, 1);
    });
  };

  if (loadError) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <ErrorState
          title="Erro ao carregar calendário editorial"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  const todayKey = toDateKey(new Date());

  return (
    <div className="space-y-5 w-full pb-32 pb-safe">
      {/* Cabeçalho Silencioso */}
      <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4 pb-4 border-b border-border/60">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold text-foreground">Calendário Editorial</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm" className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2">
              <Link to="/workspace/estudio" search={{ projectId: undefined, productId: undefined, mode: "graphic" }}>
                <Palette className="size-3.5" />
                <span>Estúdio</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2">
              <Link to="/workspace/marketing/brand-kit">
                <Sparkles className="size-3.5" />
                <span>Brand DNA</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2">
              <Link to="/workspace/marketing/publicacoes">
                <Megaphone className="size-3.5" />
                <span>Social</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2">
              <Link to="/workspace/whatsapp/automacoes">
                <MessageSquare className="size-3.5" />
                <span>WhatsApp</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2">
              <Link to="/workspace/tarefas">
                <ClipboardList className="size-3.5" />
                <span>Pipe</span>
              </Link>
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center rounded-lg border border-border bg-muted/40 p-1 gap-1">
            <Button
              type="button"
              variant={viewMode === "month" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setViewMode("month")}
              className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2"
            >
              <LayoutGrid className="size-3.5" />
              <span>Mensal</span>
            </Button>
            <Button
              type="button"
              variant={viewMode === "week" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setViewMode("week")}
              className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2"
            >
              <CalendarRange className="size-3.5" />
              <span>Semanal</span>
            </Button>
            <Button
              type="button"
              variant={viewMode === "kanban" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setViewMode("kanban")}
              className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2"
            >
              <Kanban className="size-3.5" />
              <span>Kanban</span>
            </Button>
            <Button
              type="button"
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setViewMode("list")}
              className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2"
            >
              <List className="size-3.5" />
              <span>Lista</span>
            </Button>
          </div>

          <Button
            type="button"
            variant="default"
            onClick={() => openCreateModal()}
            className="h-11 px-4 rounded-lg font-semibold text-xs gap-2"
          >
            <Plus className="size-4" />
            <span>Nova Publicação</span>
          </Button>
        </div>
      </div>

      {/* Oportunidades Sazonais do Mês & Próximas Datas */}
      {upcomingSeasonalOpportunities.length > 0 && (
        <div className="rounded-xl bg-muted/40 p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <Bookmark className="size-4 text-primary shrink-0" />
            <span className="text-xs font-semibold text-foreground">Datas Sazonais</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 flex-1">
            {upcomingSeasonalOpportunities.map((ev) => (
              <div
                key={ev.key}
                className="inline-flex items-center gap-2 rounded-lg bg-background border border-border/70 pl-3 pr-2 py-1"
              >
                <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                  {String(ev.day).padStart(2, "0")}/{String(ev.month).padStart(2, "0")}
                </span>
                <span className="text-xs font-medium text-foreground">{ev.title}</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => openCreateModal({ seasonal: ev })}
                  className="h-11 sm:h-8 px-3 rounded-md text-xs font-semibold"
                >
                  Criar Campanha
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Barra de Filtros (Tipo, Canal, Status) */}
      {posts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "all", label: `Todos (${posts.length})` },
              ...Object.entries(TYPE_CONFIG).map(([id, cfg]) => ({
                id,
                label: `${cfg.label} (${posts.filter((p) => p.type === id).length})`,
              })),
            ].map((chip) => (
              <Button
                key={chip.id}
                type="button"
                variant={typeFilter === chip.id ? "secondary" : "outline"}
                size="sm"
                onClick={() => setTypeFilter(chip.id)}
                className={cn(
                  "h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold",
                  typeFilter === chip.id && "border-primary bg-primary/10 text-primary",
                )}
              >
                {chip.label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const editorialFilterCount =
                (channelGroupFilter !== "all" ? 1 : 0) + (statusFilter !== "all" ? 1 : 0);
              const channelLabels: Record<string, string> = {
                instagram: "Instagram",
                whatsapp: "WhatsApp",
                app: "App & Vitrine",
                google: "Google Meu Negócio",
                email: "E-mail Marketing",
              };
              const statusLabel =
                statusFilter !== "all"
                  ? EDITORIAL_STATUS_META[statusFilter as EditorialStatus]?.label || statusFilter
                  : null;
              return (
                <>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant={editorialFilterCount > 0 ? "secondary" : "outline"}
                        size="sm"
                        className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium border-border/70 gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <SlidersHorizontal className="size-3.5 text-muted-foreground" />
                        <span>Filtros</span>
                        {editorialFilterCount > 0 && (
                          <span className="px-1 h-5 min-w-5 inline-flex items-center justify-center rounded-md bg-primary text-primary-foreground text-3xs font-mono font-bold tabular-nums">
                            {editorialFilterCount}
                          </span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-72 p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-border/60 pb-2">
                        <span className="text-xs font-semibold text-foreground">Filtros</span>
                        {editorialFilterCount > 0 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setChannelGroupFilter("all");
                              setStatusFilter("all");
                            }}
                            className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            Limpar
                          </Button>
                        )}
                      </div>

                      <div className="space-y-3">
                        <div className="space-y-1">
                          <span className="text-2xs font-medium text-muted-foreground">Canal</span>
                          <Select value={channelGroupFilter} onValueChange={setChannelGroupFilter}>
                            <SelectTrigger
                              aria-label="Filtrar por canal"
                              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs rounded-lg bg-card border-border/70 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <SelectValue placeholder="Todos os canais" />
                            </SelectTrigger>
                            <SelectContent className="rounded-lg">
                              <SelectItem value="all" className="text-xs">Todos os canais</SelectItem>
                              <SelectItem value="instagram" className="text-xs">Instagram</SelectItem>
                              <SelectItem value="whatsapp" className="text-xs">WhatsApp</SelectItem>
                              <SelectItem value="app" className="text-xs">App & Vitrine</SelectItem>
                              <SelectItem value="google" className="text-xs">Google Meu Negócio</SelectItem>
                              <SelectItem value="email" className="text-xs">E-mail Marketing</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <span className="text-2xs font-medium text-muted-foreground">Status</span>
                          <Select value={statusFilter} onValueChange={setStatusFilter}>
                            <SelectTrigger
                              aria-label="Filtrar por status"
                              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs rounded-lg bg-card border-border/70 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <SelectValue placeholder="Todos os status" />
                            </SelectTrigger>
                            <SelectContent className="rounded-lg">
                              <SelectItem value="all" className="text-xs">Todos os status</SelectItem>
                              {(Object.entries(EDITORIAL_STATUS_META) as Array<[EditorialStatus, { label: string }]>).map(
                                ([stKey, meta]) => (
                                  <SelectItem key={stKey} value={stKey} className="text-xs">
                                    {meta.label}
                                  </SelectItem>
                                ),
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>

                  {channelGroupFilter !== "all" && (
                    <button
                      type="button"
                      onClick={() => setChannelGroupFilter("all")}
                      aria-label={`Remover filtro Canal: ${channelLabels[channelGroupFilter] || channelGroupFilter}`}
                      className="inline-flex items-center gap-1 h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-full border border-border/80 bg-muted/50 hover:bg-muted text-xs font-medium text-foreground transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>Canal: {channelLabels[channelGroupFilter] || channelGroupFilter}</span>
                      <X className="size-3 text-muted-foreground" />
                    </button>
                  )}

                  {statusLabel && (
                    <button
                      type="button"
                      onClick={() => setStatusFilter("all")}
                      aria-label={`Remover filtro Status: ${statusLabel}`}
                      className="inline-flex items-center gap-1 h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-full border border-border/80 bg-muted/50 hover:bg-muted text-xs font-medium text-foreground transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>Status: {statusLabel}</span>
                      <X className="size-3 text-muted-foreground" />
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* VISÃO 1 & 2: GRADE MENSAL E SEMANAL INTERATIVA (Drag & Drop + Datas Sazonais) */}
      {(viewMode === "month" || viewMode === "week") && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground capitalize">
              {periodHeaderLabel}
            </h2>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const now = new Date();
                  setCalendarAnchor(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
                }}
                className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold"
              >
                Hoje
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => shiftCalendarPeriod(-1)}
                className="size-11 min-h-11 p-0 rounded-lg"
                aria-label={viewMode === "week" ? "Semana anterior" : "Mês anterior"}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => shiftCalendarPeriod(1)}
                className="size-11 min-h-11 p-0 rounded-lg"
                aria-label={viewMode === "week" ? "Próxima semana" : "Próximo mês"}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>

          {viewMode === "month" ? (
            <div className="grid grid-cols-1 sm:grid-cols-7 border-t border-l border-border rounded-xl overflow-hidden">
              {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((wd) => (
                <div
                  key={wd}
                  className="px-2 py-2 text-xs font-semibold text-muted-foreground bg-muted/40 border-r border-b border-border text-center"
                >
                  {wd}
                </div>
              ))}
              {monthDays.map((cell, idx) => {
                const dayPosts = cell.dateKey
                  ? visiblePosts.filter(
                      (p) => String(p.scheduled_for || "").slice(0, 10) === cell.dateKey,
                    )
                  : [];
                const daySeasonal = cell.dateKey ? seasonalByDateKey.get(cell.dateKey) || [] : [];
                const isDropTarget = Boolean(cell.dateKey && dragOverDateKey === cell.dateKey);
                const isToday = cell.dateKey === todayKey;

                return (
                  <div
                    key={cell.dateKey || `blank-${idx}`}
                    onDragOver={(e) => {
                      if (!cell.dateKey) return;
                      e.preventDefault();
                      if (dragOverDateKey !== cell.dateKey) setDragOverDateKey(cell.dateKey);
                    }}
                    onDragLeave={() => {
                      if (dragOverDateKey === cell.dateKey) setDragOverDateKey(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const droppedId = draggedPostId || e.dataTransfer.getData("text/plain");
                      setDraggedPostId(null);
                      setDragOverDateKey(null);
                      if (cell.dateKey && droppedId) {
                        void handleMoveToDateKey(droppedId, cell.dateKey);
                      }
                    }}
                    className={cn(
                      "min-h-28 p-2 border-r border-b border-border flex flex-col gap-2 transition-colors duration-150 motion-reduce:transition-none",
                      cell.day ? "bg-background" : "bg-muted/20",
                      isDropTarget && "bg-primary/5 ring-2 ring-inset ring-primary",
                    )}
                  >
                    {cell.day && cell.dateKey && (
                      <div className="flex items-center justify-between gap-1">
                        <Button
                          type="button"
                          variant={isToday ? "secondary" : "ghost"}
                          size="sm"
                          onClick={() => openCreateModal({ dateKey: cell.dateKey || undefined })}
                          className={cn(
                            "h-11 sm:h-8 min-w-11 sm:min-w-8 px-2 rounded-md text-xs font-semibold tabular-nums",
                            isToday
                              ? "bg-primary text-primary-foreground hover:bg-primary/90"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                          aria-label={`Criar publicação em ${cell.dateKey}`}
                        >
                          {cell.day}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openCreateModal({ dateKey: cell.dateKey || undefined })}
                          className="size-11 min-h-11 p-0 rounded-md text-muted-foreground hover:text-foreground"
                          aria-label={`Agendar em ${cell.dateKey}`}
                        >
                          <Plus className="size-3.5" />
                        </Button>
                      </div>
                    )}

                    {/* Datas Sazonais dentro do dia */}
                    {daySeasonal.map((ev) => (
                      <Button
                        key={ev.key}
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => openCreateModal({ seasonal: ev })}
                        className="w-full h-auto min-h-11 sm:min-h-8 justify-start px-2 py-1 rounded-md text-xs font-medium bg-warning text-warning-strong hover:opacity-90"
                        title={`Criar campanha para ${ev.title}`}
                      >
                        <Bookmark className="size-3 shrink-0 mr-1" />
                        <span className="truncate">{ev.title}</span>
                      </Button>
                    ))}

                    {/* Publicações agendadas (Arrastáveis) */}
                    {dayPosts.map((p) => {
                      const statusMeta = EDITORIAL_STATUS_META[p.status] || EDITORIAL_STATUS_META.scheduled;
                      const primaryCh = p.channels?.[0]
                        ? EDITORIAL_DESTINATION_MAP[p.channels[0]]
                        : null;
                      return (
                        <Button
                          key={p.id}
                          type="button"
                          variant="ghost"
                          size="sm"
                          draggable
                          onDragStart={(e) => {
                            setDraggedPostId(p.id);
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", p.id);
                          }}
                          onDragEnd={() => {
                            setDraggedPostId(null);
                            setDragOverDateKey(null);
                          }}
                          onClick={() => openEditModal(p)}
                          className={cn(
                            "w-full h-auto min-h-11 sm:min-h-8 justify-start px-2 py-1 rounded-md text-xs font-medium cursor-grab active:cursor-grabbing",
                            statusMeta.badgeClass,
                          )}
                          title={`${p.title} (${statusMeta.label})`}
                        >
                          <span className="truncate flex-1 text-left">{p.title}</span>
                          {primaryCh && (
                            <span className="text-xs opacity-75 shrink-0 ml-1">
                              {p.channels.length > 1 ? `+${p.channels.length}` : primaryCh.shortLabel}
                            </span>
                          )}
                        </Button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-7 border-t border-l border-border rounded-xl overflow-hidden">
              {weekDays.map((dayCell) => {
                const dayPosts = visiblePosts.filter(
                  (p) => String(p.scheduled_for || "").slice(0, 10) === dayCell.dateKey,
                );
                const daySeasonal = seasonalByDateKey.get(dayCell.dateKey) || [];
                const isDropTarget = dragOverDateKey === dayCell.dateKey;
                const isToday = dayCell.dateKey === todayKey;

                return (
                  <div
                    key={dayCell.dateKey}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverDateKey !== dayCell.dateKey) setDragOverDateKey(dayCell.dateKey);
                    }}
                    onDragLeave={() => {
                      if (dragOverDateKey === dayCell.dateKey) setDragOverDateKey(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const droppedId = draggedPostId || e.dataTransfer.getData("text/plain");
                      setDraggedPostId(null);
                      setDragOverDateKey(null);
                      if (droppedId) void handleMoveToDateKey(droppedId, dayCell.dateKey);
                    }}
                    className={cn(
                      "min-h-56 p-3 border-r border-b border-border bg-background flex flex-col gap-2 transition-colors duration-150 motion-reduce:transition-none",
                      isDropTarget && "bg-primary/5 ring-2 ring-inset ring-primary",
                    )}
                  >
                    <div className="flex items-center justify-between border-b border-border/50 pb-2">
                      <div>
                        <span className="text-xs uppercase font-semibold text-muted-foreground block">
                          {dayCell.weekdayLabel}
                        </span>
                        <span
                          className={cn(
                            "text-sm font-bold tabular-nums",
                            isToday ? "text-primary" : "text-foreground",
                          )}
                        >
                          {dayCell.day} {dayCell.monthLabel}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => openCreateModal({ dateKey: dayCell.dateKey })}
                        className="size-11 min-h-11 p-0 rounded-lg"
                        aria-label={`Agendar em ${dayCell.dateKey}`}
                      >
                        <Plus className="size-3.5" />
                      </Button>
                    </div>

                    {daySeasonal.map((ev) => (
                      <Button
                        key={ev.key}
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => openCreateModal({ seasonal: ev })}
                        className="w-full h-auto min-h-11 justify-start px-2 py-2 rounded-lg text-xs font-medium bg-warning text-warning-strong"
                      >
                        <Bookmark className="size-3 shrink-0 mr-2" />
                        <span className="truncate">{ev.title}</span>
                      </Button>
                    ))}

                    {dayPosts.length === 0 ? (
                      <span className="text-xs text-muted-foreground/60 py-2">Livre</span>
                    ) : (
                      dayPosts.map((p) => {
                        const statusMeta = EDITORIAL_STATUS_META[p.status] || EDITORIAL_STATUS_META.scheduled;
                        const postDate = new Date(p.scheduled_for);
                        return (
                          <Button
                            key={p.id}
                            type="button"
                            variant="ghost"
                            size="sm"
                            draggable
                            onDragStart={(e) => {
                              setDraggedPostId(p.id);
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", p.id);
                            }}
                            onDragEnd={() => {
                              setDraggedPostId(null);
                              setDragOverDateKey(null);
                            }}
                            onClick={() => openEditModal(p)}
                            className={cn(
                              "w-full h-auto min-h-11 flex-col items-start px-3 py-2 rounded-lg text-left gap-1 cursor-grab active:cursor-grabbing",
                              statusMeta.badgeClass,
                            )}
                          >
                            <span className="text-xs font-semibold truncate w-full">{p.title}</span>
                            <span className="text-xs opacity-80 tabular-nums">
                              {Number.isNaN(postDate.getTime())
                                ? "--:--"
                                : postDate.toLocaleTimeString("pt-BR", {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}{" "}
                              · {statusMeta.label}
                            </span>
                          </Button>
                        );
                      })
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VISÃO 3: PIPELINE EDITORIAL (KANBAN) */}
      {viewMode === "kanban" && (
        <EditorialKanbanBoard
          posts={visiblePosts}
          canApprove={Boolean(workspaceContext?.canApprove)}
          onEdit={openEditModal}
          onDelete={(id) => void handleDeletePost(id)}
          onCreateInStage={(stage) => openCreateModal({ stage })}
          onMoveStage={handleMoveStage}
          onReviewPost={handleReviewPost}
        />
      )}

      {/* ESTADO VAZIO HONESTO OU VISÃO 4: LISTA / FILA DE DISPAROS */}
      {visiblePosts.length === 0 && viewMode !== "kanban" ? (
        <EmptyState
          icon={CalendarIcon}
          title="Nenhuma publicação agendada"
          description="Crie publicações multicanal, vincule artes do Estúdio e agende campanhas reais para a sua operação."
          action={
            <Button
              type="button"
              variant="outline"
              onClick={() => openCreateModal()}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2"
            >
              <Plus className="size-4" />
              <span>Agendar Publicação</span>
            </Button>
          }
        />
      ) : viewMode === "list" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visiblePosts.map((post) => {
            const config = TYPE_CONFIG[post.type] || TYPE_CONFIG.story;
            const Icon = config.icon;
            const postDate = new Date(post.scheduled_for);
            const statusMeta = EDITORIAL_STATUS_META[post.status] || EDITORIAL_STATUS_META.scheduled;
            const cover = post.media_items?.[0]?.url || post.image_url;

            return (
              <div
                key={post.id}
                className="rounded-xl border border-border/70 bg-card p-4 space-y-3 transition-colors duration-200 motion-reduce:transition-none hover:border-primary/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-2",
                      config.colorClass,
                    )}
                  >
                    <Icon className="size-3.5" />
                    <span>{config.label}</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn("px-2 py-1 rounded-md text-xs font-semibold", statusMeta.badgeClass)}>
                      {statusMeta.label}
                    </span>
                    {post.campaign_name && (
                      <Badge variant="outline" className="text-xs rounded-md gap-1">
                        <Link2 className="size-3" />
                        <span>{post.campaign_name}</span>
                      </Badge>
                    )}
                    {((post.utm_metrics?.clicks || 0) > 0 || (post.utm_metrics?.leads || 0) > 0) && (
                      <Badge variant="secondary" className="text-xs rounded-md tabular-nums">
                        {post.utm_metrics?.clicks ?? 0} cliques · {post.utm_metrics?.leads ?? 0} leads
                      </Badge>
                    )}
                  </div>
                </div>

                {cover && (
                  <div className="aspect-video w-full overflow-hidden rounded-lg bg-muted/40">
                    <img
                      src={cover}
                      alt={post.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-foreground leading-snug break-words">
                    {post.title}
                  </h3>
                  {post.content && (
                    <p className="text-xs text-muted-foreground line-clamp-2 whitespace-pre-line break-words">
                      {post.content}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {(post.channels || []).map((ch) => {
                      const meta = EDITORIAL_DESTINATION_MAP[ch];
                      if (!meta) return null;
                      return (
                        <span
                          key={ch}
                          className={cn("px-2 py-1 rounded text-xs font-medium", meta.badgeClass)}
                        >
                          {meta.shortLabel}
                        </span>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground flex items-center gap-2 pt-1 tabular-nums">
                    <Clock className="size-3.5 text-primary" />
                    <span>
                      {formatDate(post.scheduled_for)} às{" "}
                      {Number.isNaN(postDate.getTime())
                        ? "--:--"
                        : postDate.toLocaleTimeString("pt-BR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                    </span>
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40">
                  <div className="flex items-center gap-2">
                    {post.status === "pending_approval" && workspaceContext?.canApprove && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleReviewPost(post.id, "approve")}
                        className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-1 bg-success/10 text-success hover:bg-success/20"
                      >
                        <CheckCircle2 className="size-3.5" />
                        <span>Aprovar</span>
                      </Button>
                    )}
                    {post.linked_task_id && (
                      <Button asChild variant="ghost" size="sm" className="h-11 sm:h-9 px-3 rounded-lg text-xs gap-1">
                        <Link to="/workspace/tarefas">
                          <ClipboardList className="size-3.5" />
                          <span>Tarefa</span>
                        </Link>
                      </Button>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditModal(post)}
                      className="size-11 min-h-11 p-0 rounded-lg"
                      title="Editar publicação"
                      aria-label={`Editar ${post.title}`}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleMoveDay(post.id, -1)}
                      className="size-11 min-h-11 p-0 rounded-lg"
                      title="Voltar 1 dia"
                      aria-label="Voltar 1 dia"
                    >
                      <ChevronLeft className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleMoveDay(post.id, 1)}
                      className="size-11 min-h-11 p-0 rounded-lg"
                      title="Avançar 1 dia"
                      aria-label="Avançar 1 dia"
                    >
                      <ChevronRight className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleDeletePost(post.id)}
                      className="size-11 min-h-11 p-0 rounded-lg text-muted-foreground hover:text-destructive"
                      title="Remover agendamento"
                      aria-label={`Remover ${post.title}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Editor Completo de Conteúdo Multicanal */}
      <EditorialComposerDialog
        open={composerOpen}
        onOpenChange={setComposerOpen}
        editingPost={editingPost}
        prefill={composerPrefill}
        storeId={storeId}
        storeNiche={storeNiche}
        typeConfig={TYPE_CONFIG}
        workspaceContext={workspaceContext}
        onSaved={handleSavedPost}
      />
    </div>
  );
}
