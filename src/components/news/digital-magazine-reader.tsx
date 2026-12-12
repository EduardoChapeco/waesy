import { useEffect, useState, useCallback, useMemo } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Lock,
  WifiOff,
  CheckCircle2,
  Loader2,
  List,
  Library,
  Type,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/state/states";
import { EditorialAdSlot } from "@/components/news/editorial-ad-slot";
import { NewsPaywallCard } from "@/components/news/news-paywall-card";
import {
  getPublicMagazineIssueDetail,
  type MagazineIssueDTO,
  type MagazineIssueArticleDTO,
  type MagazineThemePreset,
  type NewsSubscriptionPlanDTO,
} from "@/services/magazine.functions";
import { toast } from "sonner";

function renderMagazineVideo(url?: string | null, title = "Vídeo da reportagem") {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  const ytMatch = trimmed.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/,
  );
  if (ytMatch) {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-2xl bg-muted">
        <iframe
          src={`https://www.youtube.com/embed/${ytMatch[1]}`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="size-full border-0"
        />
      </div>
    );
  }

  const vimeoMatch = trimmed.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch) {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-2xl bg-muted">
        <iframe
          src={`https://player.vimeo.com/video/${vimeoMatch[1]}`}
          title={title}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          className="size-full border-0"
        />
      </div>
    );
  }

  return (
    <div className="aspect-video w-full overflow-hidden rounded-2xl bg-muted">
      <video
        src={trimmed}
        controls
        playsInline
        preload="metadata"
        className="size-full object-cover"
      />
    </div>
  );
}

const TEXTURE_OPTIONS: Array<{ id: MagazineThemePreset; label: string }> = [
  { id: "classic_paper", label: "Clássico" },
  { id: "coated_gloss", label: "Couché" },
  { id: "warm_cream", label: "Pólen" },
  { id: "newsprint", label: "Jornal" },
  { id: "dark_ink", label: "Noturno" },
];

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

interface DigitalMagazineReaderProps {
  storeId: string;
  storeName?: string;
  issues: MagazineIssueDTO[];
  initialIssueId?: string;
  plans?: NewsSubscriptionPlanDTO[];
  onInstallApp?: () => void;
}

export function DigitalMagazineReader({
  storeId,
  storeName,
  issues,
  initialIssueId,
  plans: fallbackPlans = [],
  onInstallApp,
}: DigitalMagazineReaderProps) {
  const [selectedIssueId, setSelectedIssueId] = useState<string>(
    initialIssueId || issues[0]?.id || "",
  );
  const [activeIssue, setActiveIssue] = useState<MagazineIssueDTO | null>(
    issues.find((i) => i.id === (initialIssueId || issues[0]?.id)) || null,
  );
  const [items, setItems] = useState<MagazineIssueArticleDTO[]>([]);
  const [paywallLocked, setPaywallLocked] = useState(false);
  const [plans, setPlans] = useState<NewsSubscriptionPlanDTO[]>(fallbackPlans);
  const [isLoading, setIsLoading] = useState(false);

  // Page 0 = Capa, Page 1 = Editorial & Sumário, Pages 2..N+1 = Matérias, depois Páginas Extras e Contracapa
  const [currentPage, setCurrentPage] = useState(0);
  const [activeTexture, setActiveTexture] = useState<MagazineThemePreset>(
    activeIssue?.theme_preset || "classic_paper",
  );
  const [fontScale, setFontScale] = useState<"sm" | "base" | "lg">("base");
  const [showArchive, setShowArchive] = useState(false);
  const [archiveSearch, setArchiveSearch] = useState("");
  const [archiveYear, setArchiveYear] = useState<string>("all");
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [isSavedOffline, setIsSavedOffline] = useState(false);

  const archiveYears = useMemo(() => {
    const years = Array.from(new Set(issues.map((i) => String(i.year)))).sort(
      (a, b) => Number(b) - Number(a),
    );
    return years;
  }, [issues]);

  const filteredArchiveIssues = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    return issues.filter((iss) => {
      if (archiveYear !== "all" && String(iss.year) !== archiveYear) return false;
      if (!q) return true;
      return (
        iss.title.toLowerCase().includes(q) ||
        (iss.subtitle || "").toLowerCase().includes(q) ||
        String(iss.edition_number).includes(q)
      );
    });
  }, [issues, archiveSearch, archiveYear]);

  const loadIssueDetail = useCallback(
    async (issueId: string) => {
      if (!issueId) return;
      setIsLoading(true);
      try {
        const res = await getPublicMagazineIssueDetail({ data: { issueId } });
        if (res.issue) {
          setActiveIssue(res.issue);
          setActiveTexture(res.issue.theme_preset || "classic_paper");
          setItems(res.items || []);
          setPaywallLocked(Boolean(res.paywall_locked));
          setPlans(res.plans && res.plans.length > 0 ? res.plans : fallbackPlans);
          setCurrentPage(0);
          if (typeof window !== "undefined") {
            const cached = window.localStorage.getItem(`waesy_mag_offline_${issueId}`);
            setIsSavedOffline(Boolean(cached));
          }
        }
      } catch {
        // Fallback offline se já salvo no dispositivo
        if (typeof window !== "undefined") {
          const cached = window.localStorage.getItem(`waesy_mag_offline_${issueId}`);
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              setActiveIssue(parsed.issue);
              setItems(parsed.items || []);
              setPaywallLocked(false);
            } catch {
              // ignore
            }
          }
        }
      } finally {
        setIsLoading(false);
      }
    },
    [fallbackPlans],
  );

  useEffect(() => {
    if (selectedIssueId) {
      void loadIssueDetail(selectedIssueId);
    }
  }, [selectedIssueId, loadIssueDetail]);

  const customPages = Array.isArray(activeIssue?.custom_pages)
    ? activeIssue.custom_pages
    : [];
  const hasBackCover = Boolean(activeIssue?.back_cover_image_url);
  const totalPages = 2 + items.length + customPages.length + (hasBackCover ? 1 : 0);

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0]?.clientX ?? null);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX;
    const delta = touchStartX - endX;
    if (Math.abs(delta) > 50) {
      if (delta > 0) goNext();
      else goPrev();
    }
    setTouchStartX(null);
  };

  const goPrev = useCallback(() => {
    setCurrentPage((p) => Math.max(0, p - 1));
  }, []);

  const goNext = useCallback(() => {
    setCurrentPage((p) => Math.min(totalPages - 1, p + 1));
  }, [totalPages]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") goPrev();
      if (e.key === "ArrowRight") goNext();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goPrev, goNext]);

  const handleSaveOffline = () => {
    if (!activeIssue) return;
    try {
      const payload = {
        issue: activeIssue,
        items,
        savedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(
        `waesy_mag_offline_${activeIssue.id}`,
        JSON.stringify(payload),
      );
      if (navigator.serviceWorker?.controller) {
        const urls = [
          activeIssue.cover_image_url,
          ...items.map((i) => i.article?.cover_media_url),
        ].filter(Boolean) as string[];
        navigator.serviceWorker.controller.postMessage({
          type: "CACHE_MAGAZINE_ISSUE",
          issueId: activeIssue.id,
          urls,
        });
      }
      setIsSavedOffline(true);
      toast.success("Edição salva para leitura offline neste dispositivo.");
    } catch {
      toast.error("Não foi possível salvar a edição offline.");
    }
  };

  if (issues.length === 0) {
    return (
      <EmptyState
        title="Nenhuma edição da revista publicada"
        description="As edições mensais diagramadas pelo portal aparecerão nesta banca digital."
      />
    );
  }

  const currentItem = currentPage >= 2 && currentPage < 2 + items.length ? items[currentPage - 2] : null;
  const currentCustomPage =
    currentPage >= 2 + items.length && currentPage < 2 + items.length + customPages.length
      ? customPages[currentPage - 2 - items.length]
      : null;

  const fontSizeClass =
    fontScale === "lg" ? "text-lg" : fontScale === "sm" ? "text-sm" : "text-base";

  const surfaceTextureClass =
    activeTexture === "coated_gloss"
      ? "bg-card text-foreground magazine-paper-coated"
      : activeTexture === "warm_cream"
        ? "magazine-paper-warm text-foreground magazine-paper-surface"
        : activeTexture === "newsprint"
          ? "magazine-paper-newsprint text-foreground"
          : activeTexture === "dark_ink"
            ? "bg-foreground text-background"
            : "bg-card text-foreground magazine-paper-surface";

  return (
    <div className="space-y-5">
      {/* Banca de Edições */}
      {issues.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 pb-1">
          {issues.map((iss) => {
            const active = iss.id === selectedIssueId;
            return (
              <button
                key={iss.id}
                type="button"
                onClick={() => setSelectedIssueId(iss.id)}
                className={`h-11 min-h-11 shrink-0 rounded-xl border px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted"
                }`}
              >
                Ed. #{iss.edition_number} · {MONTH_NAMES[(iss.month || 1) - 1]}/{iss.year}
              </button>
            );
          })}
        </div>
      )}

      {/* Barra Superior do Leitor */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card px-4 py-3">
        <div className="flex items-center gap-2">
          <BookOpen className="size-4 text-primary" />
          <span className="text-sm font-bold text-foreground">
            {activeIssue?.title || "Revista Digital"}
          </span>
          {activeIssue?.is_subscribers_only && (
            <Badge variant="outline" className="gap-1 text-xs">
              <Lock className="size-3" />
              Assinantes
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={showArchive ? "default" : "outline"}
            size="sm"
            className="h-11 min-h-11 gap-2 rounded-xl text-xs"
            onClick={() => setShowArchive((v) => !v)}
          >
            <Library className="size-4" />
            <span>Acervo ({issues.length})</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-11 min-h-11 gap-2 rounded-xl text-xs"
            onClick={() => {
              setShowArchive(false);
              setCurrentPage(1);
            }}
          >
            <List className="size-4" />
            <span>Sumário</span>
          </Button>
          <select
            aria-label="Textura do Papel"
            value={activeTexture}
            onChange={(e) => setActiveTexture(e.target.value as MagazineThemePreset)}
            className="h-11 min-h-11 rounded-xl border border-input bg-background px-3 text-xs font-semibold text-foreground"
          >
            {TEXTURE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Papel: {opt.label}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Alternar tamanho da fonte"
            className="h-11 min-h-11 gap-2 rounded-xl text-xs"
            onClick={() =>
              setFontScale((prev) => (prev === "sm" ? "base" : prev === "base" ? "lg" : "sm"))
            }
          >
            <Type className="size-4" />
            <span>{fontScale === "lg" ? "A+" : fontScale === "sm" ? "A-" : "A"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-11 min-h-11 gap-2 rounded-xl text-xs"
            onClick={handleSaveOffline}
          >
            {isSavedOffline ? (
              <CheckCircle2 className="size-4 text-primary" />
            ) : (
              <WifiOff className="size-4" />
            )}
            <span>{isSavedOffline ? "Salvo Offline" : "Ler Offline"}</span>
          </Button>
          {onInstallApp && (
            <Button
              type="button"
              size="sm"
              className="h-11 min-h-11 gap-2 rounded-xl text-xs"
              onClick={onInstallApp}
            >
              <Download className="size-4" />
              <span>Baixar App</span>
            </Button>
          )}
        </div>
      </div>

      {/* Acervo Digital de Edições Anteriores */}
      {showArchive && (
        <div className="space-y-4 rounded-3xl border border-border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-foreground">Acervo Digital de Edições</h2>
              <p className="text-xs text-muted-foreground">
                Busque e leia qualquer edição mensal publicada neste portal.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" />
                <Input
                  value={archiveSearch}
                  onChange={(e) => setArchiveSearch(e.target.value)}
                  placeholder="Buscar edição..."
                  className="h-11 pl-9 text-xs"
                />
              </div>
              <select
                aria-label="Filtrar por ano"
                value={archiveYear}
                onChange={(e) => setArchiveYear(e.target.value)}
                className="h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground"
              >
                <option value="all">Todos os anos</option>
                {archiveYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {filteredArchiveIssues.map((iss) => (
              <button
                key={iss.id}
                type="button"
                onClick={() => {
                  setSelectedIssueId(iss.id);
                  setShowArchive(false);
                }}
                className="flex flex-col overflow-hidden rounded-2xl border border-border bg-background text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="aspect-3/4 w-full bg-muted overflow-hidden">
                  {iss.cover_image_url ? (
                    <img
                      src={iss.cover_image_url}
                      alt={iss.title}
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center p-4 text-center">
                      <BookOpen className="size-8 text-muted-foreground" />
                    </div>
                  )}
                </div>
                <div className="space-y-1 p-3">
                  <Badge variant="outline" className="text-xs">
                    Ed. #{iss.edition_number} · {MONTH_NAMES[(iss.month || 1) - 1]}/{iss.year}
                  </Badge>
                  <p className="text-xs font-bold text-foreground">{iss.title}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Superfície da Revista (Swipe Mobile + Spread Desktop) */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`relative overflow-hidden rounded-3xl border border-border transition-colors duration-200 motion-reduce:transition-none ${surfaceTextureClass}`}
      >
        {isLoading ? (
          <div className="flex min-h-96 flex-col items-center justify-center gap-3 p-12">
            <Loader2 className="size-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Diagramando páginas da edição...</p>
          </div>
        ) : currentPage === 0 && activeIssue ? (
          /* PÁGINA 0: CAPA DA REVISTA */
          <div className="grid grid-cols-1 lg:grid-cols-2">
            <div className="relative aspect-3/4 w-full overflow-hidden bg-muted">
              {activeIssue.cover_image_url ? (
                <img
                  src={activeIssue.cover_image_url}
                  alt={activeIssue.title}
                  className="size-full object-cover"
                />
              ) : (
                <div className="flex size-full flex-col items-center justify-center p-8 text-center">
                  <BookOpen className="mb-3 size-12 text-muted-foreground" />
                  <span className="font-serif text-2xl font-bold">{activeIssue.title}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between p-6 sm:p-10">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="default">
                    Edição #{activeIssue.edition_number}
                  </Badge>
                  <span className="text-xs font-semibold uppercase tracking-widest opacity-75">
                    {MONTH_NAMES[(activeIssue.month || 1) - 1]} de {activeIssue.year}
                  </span>
                </div>

                <h1 className="font-serif text-3xl font-black leading-tight tracking-tight sm:text-4xl">
                  {activeIssue.title}
                </h1>
                {activeIssue.subtitle && (
                  <p className="text-base leading-relaxed opacity-85">
                    {activeIssue.subtitle}
                  </p>
                )}

                {items.length > 0 && (
                  <div className="space-y-2 border-t border-border/60 pt-4">
                    <span className="text-xs font-bold uppercase tracking-wider opacity-70">
                      Nesta Edição
                    </span>
                    <ul className="space-y-2">
                      {items.slice(0, 4).map((it, idx) => (
                        <li key={it.id} className="text-sm font-medium">
                          <button
                            type="button"
                            onClick={() => setCurrentPage(idx + 2)}
                            className="min-h-11 text-left underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className="mr-2 font-bold text-primary">
                              {it.section_name}
                            </span>
                            {it.article?.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                <Button
                  type="button"
                  size="lg"
                  className="h-12 min-h-11 gap-2 rounded-xl px-6 font-bold"
                  onClick={() => setCurrentPage(1)}
                >
                  <span>Abrir Edição</span>
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          </div>
        ) : currentPage === 1 && activeIssue ? (
          /* PÁGINA 1: CARTA AO LEITOR & SUMÁRIO (SPREAD DUPLO) */
          <div className="relative grid grid-cols-1 lg:grid-cols-2">
            <div className="magazine-spine-shadow pointer-events-none absolute inset-y-0 left-1/2 hidden w-8 -translate-x-1/2 lg:block" />

            <div className="space-y-4 border-b border-border/50 p-6 sm:p-10 lg:border-b-0 lg:border-r">
              <span className="text-xs font-bold uppercase tracking-widest text-primary">
                Carta ao Leitor
              </span>
              <h2 className="font-serif text-2xl font-bold">
                Editorial · {MONTH_NAMES[(activeIssue.month || 1) - 1]} {activeIssue.year}
              </h2>
              <p className="magazine-drop-cap whitespace-pre-line font-serif text-base leading-relaxed opacity-90">
                {activeIssue.editorial_letter ||
                  `Bem-vindo à edição #${activeIssue.edition_number} da revista digital ${storeName || "do nosso portal"}. Reunimos as reportagens mais relevantes do mês em um formato pensado para leitura tranquila e aprofundada.`}
              </p>
            </div>

            <div className="space-y-4 p-6 sm:p-10">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-widest text-primary">
                  Sumário da Edição
                </span>
                <span className="text-xs opacity-70">{items.length} reportagens</span>
              </div>

              <div className="divide-y divide-border/50">
                {items.map((it, idx) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => setCurrentPage(idx + 2)}
                    className="flex min-h-11 w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="min-w-0">
                      <span className="text-xs font-bold uppercase tracking-wider text-primary">
                        {it.section_name}
                      </span>
                      <p className="font-serif text-base font-semibold">
                        {it.article?.title}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-bold opacity-70">
                      Pág. {idx + 2}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : currentItem?.article ? (
          /* PÁGINAS 2..N: MATÉRIA DIAGRAMADA */
          <article className="relative p-6 sm:p-10">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-4">
              <div className="flex items-center gap-2">
                <Badge variant="outline">{currentItem.section_name}</Badge>
                <span className="text-xs opacity-70">
                  {currentItem.article.reading_time_minutes || 3} min de leitura
                </span>
              </div>
              <span className="font-mono text-xs opacity-70">
                Página {currentPage} de {totalPages - 1}
              </span>
            </div>

            {currentItem.video_url && (
              <div className="mb-6">
                {renderMagazineVideo(currentItem.video_url, currentItem.article.title)}
              </div>
            )}

            {currentItem.layout_variant === "double_spread" ? (
              <div className="relative grid grid-cols-1 gap-8 lg:grid-cols-2">
                <div className="magazine-spine-shadow pointer-events-none absolute inset-y-0 left-1/2 hidden w-8 -translate-x-1/2 lg:block" />
                <div className="space-y-4">
                  {currentItem.article.cover_media_url && (
                    currentItem.article.cover_media_type === "video" ? (
                      renderMagazineVideo(currentItem.article.cover_media_url, currentItem.article.title)
                    ) : (
                      <div className="aspect-video overflow-hidden rounded-2xl bg-muted">
                        <img
                          src={currentItem.article.cover_media_url}
                          alt={currentItem.article.title}
                          className="size-full object-cover"
                        />
                      </div>
                    )
                  )}
                  <h2 className="font-serif text-2xl font-black leading-tight sm:text-3xl">
                    {currentItem.article.title}
                  </h2>
                  {currentItem.article.subtitle && (
                    <p className="text-base leading-relaxed opacity-85">
                      {currentItem.article.subtitle}
                    </p>
                  )}
                  <p className="text-xs font-semibold uppercase tracking-wider opacity-70">
                    Por {currentItem.article.author_name || storeName || "Redação"}
                  </p>
                </div>

                <div className={`space-y-4 font-serif leading-relaxed ${fontSizeClass}`}>
                  {(currentItem.article.content_sections || []).map((sec, idx) => (
                    <div key={idx}>
                      {sec.type === "heading" ? (
                        <h3 className="mt-4 font-sans text-lg font-bold">
                          {String(sec.content)}
                        </h3>
                      ) : sec.type === "quote" ? (
                        <blockquote className="my-4 border-l-4 border-primary pl-4 italic opacity-90">
                          {String(sec.content)}
                        </blockquote>
                      ) : sec.type === "video" ? (
                        renderMagazineVideo(String(sec.content), sec.caption || currentItem.article?.title)
                      ) : (
                        <p className={idx === 0 ? "magazine-drop-cap" : ""}>
                          {String(sec.content)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl space-y-5">
                {currentItem.article.cover_media_url && (
                  currentItem.article.cover_media_type === "video" ? (
                    renderMagazineVideo(currentItem.article.cover_media_url, currentItem.article.title)
                  ) : (
                    <div className="aspect-video overflow-hidden rounded-2xl bg-muted">
                      <img
                        src={currentItem.article.cover_media_url}
                        alt={currentItem.article.title}
                        className="size-full object-cover"
                      />
                    </div>
                  )
                )}
                <h2 className="font-serif text-3xl font-black leading-tight">
                  {currentItem.article.title}
                </h2>
                {currentItem.article.subtitle && (
                  <p className="text-lg leading-relaxed opacity-85">
                    {currentItem.article.subtitle}
                  </p>
                )}
                <div className={`space-y-4 font-serif leading-relaxed ${fontSizeClass}`}>
                  {(currentItem.article.content_sections || []).map((sec, idx) => (
                    sec.type === "video" ? (
                      <div key={idx}>
                        {renderMagazineVideo(String(sec.content), sec.caption || currentItem.article?.title)}
                      </div>
                    ) : (
                      <p key={idx} className={idx === 0 ? "magazine-drop-cap" : ""}>
                        {String(sec.content)}
                      </p>
                    )
                  ))}
                </div>
              </div>
            )}

            {/* Paywall dentro da revista se bloqueado */}
            {(paywallLocked || currentItem.article.paywall_locked) && (
              <NewsPaywallCard
                storeId={storeId}
                storeName={storeName}
                plans={plans}
                title="Continue lendo esta edição"
                description="Esta edição mensal faz parte do clube de assinantes. Assine para desbloquear todas as páginas e ler offline."
                onSubscribed={() => {
                  if (activeIssue) void loadIssueDetail(activeIssue.id);
                }}
              />
            )}

            {/* Página Patrocinada integrada ao Ad Server */}
            <div className="mt-8 border-t border-border/60 pt-6">
              <EditorialAdSlot
                placementZone="article_inline_mid"
                storeId={storeId}
                articleId={currentItem.article.id}
                category={currentItem.article.category}
              />
            </div>
          </article>
        ) : currentCustomPage ? (
          /* PÁGINA EXTRA / ENCARTE EDITORIAL */
          <div className="p-6 sm:p-10 space-y-5">
            <Badge variant="outline">Encarte Especial</Badge>
            <h2 className="font-serif text-3xl font-black leading-tight">
              {currentCustomPage.title}
            </h2>
            {currentCustomPage.image_url && (
              <div className="mx-auto max-w-3xl overflow-hidden rounded-2xl bg-muted">
                <img
                  src={currentCustomPage.image_url}
                  alt={currentCustomPage.title}
                  className="w-full object-cover"
                />
              </div>
            )}
            {currentCustomPage.body && (
              <p className={`whitespace-pre-line font-serif leading-relaxed ${fontSizeClass}`}>
                {currentCustomPage.body}
              </p>
            )}
          </div>
        ) : hasBackCover && currentPage === totalPages - 1 && activeIssue?.back_cover_image_url ? (
          /* CONTRACAPA DA REVISTA */
          <div className="p-6 sm:p-10 space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <Badge variant="outline">Contracapa · Edição #{activeIssue.edition_number}</Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 min-h-11 rounded-xl text-xs"
                onClick={() => setCurrentPage(0)}
              >
                Voltar à Capa
              </Button>
            </div>
            <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl bg-muted">
              <img
                src={activeIssue.back_cover_image_url}
                alt={`Contracapa ${activeIssue.title}`}
                className="w-full object-cover"
              />
            </div>
          </div>
        ) : (
          <div className="flex min-h-64 flex-col items-center justify-center p-8 text-center">
            <FileText className="mb-2 size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Página não encontrada.</p>
          </div>
        )}

        {/* Rodapé de Paginação da Revista */}
        <div className="flex items-center justify-between border-t border-border/60 bg-background/80 px-4 py-3 backdrop-blur-sm">
          <Button
            type="button"
            variant="outline"
            disabled={currentPage === 0}
            onClick={goPrev}
            className="h-11 min-h-11 gap-2 rounded-xl px-4"
          >
            <ChevronLeft className="size-4" />
            <span>Anterior</span>
          </Button>

          <span className="font-mono text-xs font-semibold text-muted-foreground">
            {currentPage === 0
              ? "Capa"
              : currentPage === 1
                ? "Sumário"
                : hasBackCover && currentPage === totalPages - 1
                  ? "Contracapa"
                  : `Pág. ${currentPage} / ${totalPages - 1}`}
          </span>

          <Button
            type="button"
            variant="outline"
            disabled={currentPage >= totalPages - 1}
            onClick={goNext}
            className="h-11 min-h-11 gap-2 rounded-xl px-4"
          >
            <span>Próxima</span>
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
