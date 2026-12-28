import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { useEffect, useState, useRef } from "react";
import { Clock, Calendar, Share2, Quote, Newspaper, ChevronRight, Ticket, MapPin, Users, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { decodeHtmlEntities } from "@/lib/utils";
import { WAESY_CANONICAL_ORIGIN } from "@/lib/seo/universal-seo-head";
import { getArticleDetail, type NewsArticleDTO, type SponsorDTO } from "@/services/news.functions";
import { NewsSponsorBanner } from "@/components/news/news-sponsor-banner";
import { NewsCommentsSection } from "@/components/news/news-comments-section";
import { NewsPaywallCard } from "@/components/news/news-paywall-card";
import { MediaLightboxModal } from "@/components/community/media-lightbox-modal";
import { NativeMobileHeader } from "@/components/navigation/native-mobile-header";
import { recordAdTelemetry } from "@/services/telemetry.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/_store/noticias/$slug")({
  head: ({ loaderData }: any) => {
    const art = loaderData?.article;
    const title = art ? `${decodeHtmlEntities(art.title)} | Waesy Notícias` : "Notícia | Waesy Local Marketplace";
    const description = decodeHtmlEntities(art?.subtitle) || decodeHtmlEntities(art?.ai_summary) || "Notícia apurada e verificada no ecossistema Waesy Local Marketplace.";
    const canonicalUrl = art?.slug ? `${WAESY_CANONICAL_ORIGIN}/noticias/${art.slug}` : `${WAESY_CANONICAL_ORIGIN}/noticias`;
    const coverUrl = art?.cover_media_url || `${WAESY_CANONICAL_ORIGIN}/pwa-512x512.png`;
    const publishedAt = art?.published_at || new Date().toISOString();

    const jsonLd = art ? {
      "@context": "https://schema.org",
      "@type": "NewsArticle",
      headline: decodeHtmlEntities(art.title),
      description,
      image: [coverUrl],
      datePublished: publishedAt,
      dateModified: art.updated_at || publishedAt,
      author: [{
        "@type": "Organization",
        name: art.author_name || "Redação Waesy",
        url: WAESY_CANONICAL_ORIGIN
      }],
      publisher: {
        "@type": "Organization",
        name: "Waesy Local Marketplace",
        logo: {
          "@type": "ImageObject",
          url: `${WAESY_CANONICAL_ORIGIN}/pwa-512x512.png`
        }
      },
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": canonicalUrl
      }
    } : null;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { name: "keywords", content: (art?.tags || ["noticias", "local"]).join(", ") },
        { property: "og:type", content: "article" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: canonicalUrl },
        { property: "og:image", content: coverUrl },
        { property: "og:site_name", content: "Waesy Notícias" },
        { property: "article:published_time", content: publishedAt },
        { property: "article:section", content: art?.category || "Geral" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: coverUrl },
        { name: "geo.region", content: "BR-SC" },
        { name: "geo.placename", content: art?.city || "Chapecó e Região" },
        { name: "webmcp-endpoint", content: "/api/webmcp.json" },
        { name: "webmcp-type", content: "news_article" }
      ],
      links: [{ rel: "canonical", href: canonicalUrl }],
      scripts: jsonLd ? [
        {
          type: "application/ld+json",
          children: JSON.stringify(jsonLd).replace(/</g, "\\u003c")
        }
      ] : []
    };
  },
  loader: async ({ params }) => {
    let data: any = null;
    try {
      data = await getArticleDetail({ data: { slug: params.slug } });
    } catch (err) {
      console.error("[loader:_store.noticias.$slug] Unhandled error:", err);
      return { article: null, sponsors: [], related: [], linkedEvent: null } as any;
    }
    if (!data || !data.article) {
      throw notFound();
    }
    return data;
  },
  component: NoticiaDetailPage,
});

/**
 * Catálogo normativo de termos estruturais internos que NUNCA devem ser
 * renderizados como subtítulos/cabeçalhos editoriais na matéria pública.
 */
function isSafeExternalHref(raw?: string | null): boolean {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function getSafeVideoEmbedUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host.includes("youtube.com")) {
      const v = parsed.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) return `https://www.youtube-nocookie.com/embed/${v}`;
      const match = parsed.pathname.match(/\/(?:embed|shorts)\/([a-zA-Z0-9_-]{6,20})/);
      if (match) return `https://www.youtube-nocookie.com/embed/${match[1]}`;
    }
    if (host === "youtu.be") {
      const id = parsed.pathname.replace(/^\//, "").split("/")[0];
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
    }
    if (host.includes("vimeo.com")) {
      const match = parsed.pathname.match(/\/(?:video\/)?(\d{5,15})/);
      if (match) return `https://player.vimeo.com/video/${match[1]}`;
    }
  } catch {
    return null;
  }
  return null;
}

function renderArticleVideoEmbed(rawUrl: string, title: string, isCover: boolean) {
  const embedUrl = getSafeVideoEmbedUrl(rawUrl);
  if (embedUrl) {
    return (
      <iframe
        src={embedUrl}
        title={title}
        className="size-full border-0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        sandbox="allow-scripts allow-same-origin allow-presentation"
        allowFullScreen
        loading="lazy"
      />
    );
  }
  if (!isSafeExternalHref(rawUrl)) return null;
  if (/\.(mp3|wav|ogg|m4a)(\?|$)/i.test(rawUrl)) {
    return (
      <div className="size-full flex items-center justify-center p-6 bg-muted/40">
        <audio controls preload="metadata" src={rawUrl} className="w-full max-w-md" />
      </div>
    );
  }
  return (
    <video
      src={rawUrl}
      controls
      preload="metadata"
      playsInline
      autoPlay={isCover}
      muted={isCover}
      className="size-full object-cover"
    />
  );
}

const FORBIDDEN_HEADER_KEYWORDS = [
  "síntese", "sintese",
  "resumo",
  "desenrolar",
  "desenvolvimento",
  "introdução", "introducao",
  "notícia", "noticia",
  "conclusão", "conclusao",
  "contexto",
  "contexto e apuração", "contexto e apuracao",
  "apuração", "apuracao",
  "desdobramentos", "desdobramento",
  "análise", "analise",
  "panorama",
  "visão geral", "visao geral",
  "fato", "fatos", "fatos principais",
  "detalhe", "detalhes",
  "lead", "subtítulo", "subtitulo",
  "destaque", "destaques",
  "takeaway", "takeaways", "key takeaways",
];

function isForbiddenHeader(text?: string | null): boolean {
  if (!text) return true;
  const clean = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
  if (clean.length < 3) return true;
  return FORBIDDEN_HEADER_KEYWORDS.some((kw) => {
    const normKw = kw
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();
    return (
      clean === normKw ||
      clean.includes(normKw) ||
      clean.startsWith(normKw) ||
      clean.endsWith(normKw)
    );
  });
}

function NoticiaDetailPage() {
  const router = useRouter();
  const {
    article,
    sponsors = [],
    related = [],
    linkedEvent,
    paywall_locked = false,
    subscription_plans = [],
  } = ((Route.useLoaderData?.() as any) || {});
  const [scrollProgress, setScrollProgress] = useState(0);
  const [lightboxState, setLightboxState] = useState<{
    urls: string[];
    index: number;
    caption?: string;
  } | null>(null);
  const scrollTrackedRefs = useRef<Set<number>>(new Set());

  // Rastreamento de progresso de scroll da página (25%, 50%, 75%, 100%)
  useEffect(() => {
    if (!article?.id) return;

    // 1. Grava telemetria de visualização única do artigo
    recordAdTelemetry({
      data: {
        store_id: article.store_id,
        article_id: article.id,
        event_type: "view_unique",
      },
    }).catch(() => {});

    // 2. Listener de Scroll
    const handleScroll = () => {
      const totalHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (totalHeight <= 0) return;
      const progress = Math.min(100, Math.max(0, (window.scrollY / totalHeight) * 100));
      setScrollProgress(progress);

      // Marco de telemetria antifraude
      [25, 50, 75, 100].forEach((milestone) => {
        if (progress >= milestone && !scrollTrackedRefs.current.has(milestone)) {
          scrollTrackedRefs.current.add(milestone);
          recordAdTelemetry({
            data: {
              store_id: article.store_id,
              article_id: article.id,
              event_type: "scroll_depth",
              scroll_percentage: milestone,
            },
          }).catch(() => {});
        }
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [article?.id, article?.store_id]);

  if (!article) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <h2 className="text-xl font-bold text-foreground">Matéria não encontrada</h2>
        <Button asChild variant="outline" className="rounded-lg font-bold min-h-11">
          <Link to="/noticias">
            Voltar para Notícias
          </Link>
        </Button>
      </div>
    );
  }

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Link da notícia copiado!");
    }
  };

  const formattedDate = article.published_at
    ? new Date(article.published_at).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
    : "Recente";

  const primarySponsor = sponsors[0];
  const secondarySponsor = sponsors[1] || sponsors[0];
  const footerSponsor = sponsors[2] || null;

  // Normalização de seções: prioriza mobile_sections se existir, senão content_sections
  const rawSections: any[] =
    (article as any).mobile_sections && Array.isArray((article as any).mobile_sections) && (article as any).mobile_sections.length > 0
      ? (article as any).mobile_sections
      : article.content_sections || [];

  return (
    <div className="w-full relative">
      {/* Barra de Progresso de Leitura Fixa no Topo */}
      <div className="fixed top-0 left-0 right-0 z-50 h-1 bg-muted/40 pointer-events-none">
        <div
          className="h-full bg-primary transition-colors motion-reduce:transition-none duration-150"
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      {/* Header Padronizado Canônico com Botão de Retorno e Ações Minimalistas */}
      <NativeMobileHeader
        title="Notícia"
        showBack={true}
        fallbackHref="/noticias"
        mobileOnly={false}
        rightActions={
          <button
            type="button"
            onClick={handleShare}
            aria-label="Compartilhar notícia"
            className="size-11 min-h-11 min-w-11 rounded-lg flex items-center justify-center text-foreground/80 hover:text-foreground hover:bg-muted/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Share2 className="size-5" />
          </button>
        }
      />

      <article className="max-w-3xl mx-auto px-1 sm:px-6 space-y-6 pb-20 pt-3">
        {/* Breadcrumb Apple HIG */}
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Link to="/noticias" className="hover:text-foreground transition-colors min-h-11 inline-flex items-center">
            Notícias
          </Link>
          <ChevronRight className="size-3" />
          <span className="capitalize text-foreground font-semibold">{article.category}</span>
        </div>

        {/* ── Hierarquia Editorial Canônica (Padrão Imprensa & Apple HIG) ── */}
        <header className="space-y-4">
          {/* Chapéu / Editoria */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-primary">
              {article.kicker || article.category}
            </span>
          </div>

          {/* Headline Principal */}
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-foreground leading-snug">
            {decodeHtmlEntities(article.title)}
          </h1>

          {/* Linha Fina (Dek) */}
          {article.subtitle && (
            <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
              {decodeHtmlEntities(article.subtitle)}
            </p>
          )}

          {/* Linha Única de Metadados Editoriais */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border/50 text-xs text-muted-foreground">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <div className="size-6 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary overflow-hidden">
                  {article.store_avatar ? (
                    <img
                      src={article.store_avatar}
                      alt={article.store_name}
                      className="size-full rounded-full object-cover"
                    />
                  ) : (
                    <Newspaper className="size-3" />
                  )}
                </div>
                <span className="font-semibold text-foreground">
                  {article.author_name || article.store_name || "Redação Waesy"}
                </span>
              </div>

              <span>•</span>

              <span className="inline-flex items-center gap-1 font-mono">
                <Calendar className="size-4" />
                {formattedDate}
              </span>

              <span>•</span>

              <span className="inline-flex items-center gap-1 font-mono">
                <Clock className="size-3.5" />
                {article.reading_time_minutes} min de leitura
              </span>

              {isSafeExternalHref((article as any).source_url) && (
                <>
                  <span>•</span>
                  <a
                    href={String((article as any).source_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline min-h-11"
                  >
                    <span>Fonte Verificada</span>
                    <ArrowRight className="size-3" />
                  </a>
                </>
              )}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleShare}
              className="rounded-lg font-bold text-xs gap-2 h-11 px-3 min-h-11"
            >
              <Share2 className="size-3.5" />
              <span>Compartilhar</span>
            </Button>
          </div>
        </header>

        {/* ── Imagem de Capa 16:9 Contida com Legenda e Atribuição ── */}
        {article.cover_media_url && (
          <figure className="space-y-2">
            <div className="relative aspect-16/9 rounded-lg overflow-hidden bg-muted">
              {article.cover_media_type === "video" ? (
                renderArticleVideoEmbed(article.cover_media_url, article.title, true)
              ) : (
                <img
                  src={article.cover_media_url}
                  alt={article.title}
                  className="size-full object-cover"
                />
              )}
            </div>
            <figcaption className="text-xs text-muted-foreground text-right italic font-sans pr-1">
              Foto: {article.author_name || article.store_name || "Arquivo / Divulgação"}
            </figcaption>
          </figure>
        )}

        {/* ── Patrocinador Topo ── */}
        {primarySponsor && (
          <NewsSponsorBanner
            sponsor={primarySponsor}
            articleId={article.id}
            placementType="news_top"
          />
        )}

        {/* ── Corpo Editorial Fluido e Contínuo (Sem Cards Conversacionais) ── */}
        <div className="space-y-6 text-base sm:text-lg leading-relaxed text-foreground/90 max-w-2xl sm:max-w-3xl">
          {rawSections && rawSections.length > 0 ? (
            rawSections.map((section: any, idx: number) => {
              const showMidSponsor = idx === 2 && secondarySponsor;
              const rawHeading = section.heading ? decodeHtmlEntities(section.heading).trim() : "";
              const hasHeading = rawHeading.length > 0 && !isForbiddenHeader(rawHeading);
              const isHeadingType = section.type === "heading" && section.content && !isForbiddenHeader(decodeHtmlEntities(section.content));
              const isParagraph = (!section.type || section.type === "paragraph") && section.content && String(section.content).trim().length > 0;
              const paragraphText = isParagraph ? decodeHtmlEntities(String(section.content)).trim() : "";

              // Oculta blocos que não possuam conteúdo editorial visível real
              const hasVisibleContent =
                hasHeading ||
                isHeadingType ||
                (isParagraph && paragraphText.length > 0) ||
                section.type === "quote" ||
                section.type === "gallery" ||
                section.type === "video";
              if (!hasVisibleContent) return null;

              return (
                <div key={idx} className="space-y-4">
                  {hasHeading && (
                    <h2 className="text-xl sm:text-2xl font-bold text-foreground pt-4 tracking-tight">
                      {rawHeading}
                    </h2>
                  )}

                  {isHeadingType && (
                    <h2 className="text-xl sm:text-2xl font-bold text-foreground pt-4 tracking-tight">
                      {decodeHtmlEntities(String(section.content))}
                    </h2>
                  )}

                  {isParagraph && paragraphText.length > 0 && (
                    <p className="leading-relaxed whitespace-pre-line text-foreground/90">
                      {paragraphText}
                    </p>
                  )}

                  {section.type === "quote" && (
                    <blockquote className="my-6 p-5 rounded-lg bg-muted/30 border-l-4 border-primary text-foreground font-serif italic text-base sm:text-lg flex items-start gap-3">
                      <Quote className="size-6 text-primary shrink-0 opacity-40" />
                      <div>
                        <p>{decodeHtmlEntities(String(section.content))}</p>
                        {section.caption && (
                          <cite className="block mt-2 text-xs font-sans font-bold text-muted-foreground not-italic">
                            — {decodeHtmlEntities(section.caption)}
                          </cite>
                        )}
                      </div>
                    </blockquote>
                  )}

                  {section.type === "gallery" && (
                    <figure className="my-6 space-y-2">
                      {Array.isArray(section.content) ? (
                        <div className={`grid gap-3 ${section.content.length > 1 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                          {section.content.map((imgUrl: string, i: number) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() =>
                                setLightboxState({
                                  urls: section.content as string[],
                                  index: i,
                                  caption: section.caption,
                                })
                              }
                              aria-label={section.caption || `Ampliar foto ${i + 1}`}
                              className="aspect-16/9 rounded-lg overflow-hidden bg-muted border border-border/40 block w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <img
                                src={imgUrl}
                                alt={section.caption || "Foto da matéria"}
                                className="size-full object-cover hover:scale-102 transition-transform"
                              />
                            </button>
                          ))}
                        </div>
                      ) : section.content ? (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({
                              urls: [String(section.content)],
                              index: 0,
                              caption: section.caption,
                            })
                          }
                          aria-label={section.caption || "Ampliar foto da matéria"}
                          className="aspect-16/9 rounded-lg overflow-hidden bg-muted border border-border/40 block w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <img
                            src={String(section.content)}
                            alt={section.caption || "Foto da matéria"}
                            className="size-full object-cover"
                          />
                        </button>
                      ) : null}
                      {section.caption && (
                        <figcaption className="text-xs text-muted-foreground italic text-center font-sans">
                          {decodeHtmlEntities(section.caption)}
                        </figcaption>
                      )}
                    </figure>
                  )}

                  {section.type === "video" && section.content && (
                    <figure className="my-6 space-y-2">
                      <div className="w-full aspect-16/9 rounded-lg overflow-hidden bg-foreground/5 border border-border/40">
                        {renderArticleVideoEmbed(
                          Array.isArray(section.content) ? section.content[0] : String(section.content),
                          section.caption || article.title,
                          false,
                        )}
                      </div>
                      {section.caption && (
                        <figcaption className="text-xs text-muted-foreground italic text-center font-sans">
                          {decodeHtmlEntities(section.caption)}
                        </figcaption>
                      )}
                    </figure>
                  )}

                  {showMidSponsor && (
                    <NewsSponsorBanner
                      sponsor={secondarySponsor}
                      articleId={article.id}
                      placementType="news_in_article"
                    />
                  )}
                </div>
              );
            })
          ) : (
            <p className="leading-relaxed">
              {decodeHtmlEntities(article.subtitle) || "Matéria completa publicada no portal de notícias."}
            </p>
          )}
        </div>

        {(paywall_locked || article.paywall_locked) && (
          <NewsPaywallCard
            storeId={article.store_id}
            storeName={article.store_name}
            plans={subscription_plans}
            onSubscribed={() => {
              void router.invalidate();
            }}
          />
        )}

        {/* ── Fonte Original Verificada ── */}
        {(article as any).source_url && (
          <div className="pt-4 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
            <span>Fonte original: {article.author_name || article.store_name || "Imprensa Regional"}</span>
            <a
              href={(article as any).source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-foreground hover:underline inline-flex items-center gap-1 min-h-11"
            >
              <span>Ver notícia na íntegra</span>
              <ArrowRight className="size-3.5" />
            </a>
          </div>
        )}

        {/* ── Evento Vinculado (Cross-Indexação Notícia ↔ Evento) ── */}
        {linkedEvent && (
          <div className="p-5 rounded-lg border border-primary/20 bg-primary/5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
              <Ticket className="size-4" />
              <span>Agenda Relacionada</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
              <div className="space-y-1">
                <h4 className="font-extrabold text-base text-foreground">
                  {linkedEvent.title}
                </h4>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {linkedEvent.event_date && (
                    <span className="flex items-center gap-1">
                      <Calendar className="size-3.5 text-primary" />
                      {new Date(linkedEvent.event_date).toLocaleString("pt-BR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                  )}
                  {(linkedEvent.venue || linkedEvent.location) && (
                    <span className="flex items-center gap-1">
                      <MapPin className="size-3.5 text-primary" />
                      {linkedEvent.venue || linkedEvent.location}
                    </span>
                  )}
                  {linkedEvent.rsvp_going_count > 0 && (
                    <span className="flex items-center gap-1 font-semibold text-foreground">
                      <Users className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                      {linkedEvent.rsvp_going_count} confirmados
                    </span>
                  )}
                </div>
              </div>

              <Button asChild className="rounded-lg font-bold text-xs h-11 px-4 shrink-0">
                <Link to="/evento/$id" params={{ id: linkedEvent.id }}>
                  <span>Ver Ingressos</span>
                  <ArrowRight className="size-3.5 ml-2" />
                </Link>
              </Button>
            </div>
          </div>
        )}

        {article.tags && article.tags.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-4">
            {article.tags.map((tag: string) => (
              <span
                key={tag}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-muted text-muted-foreground"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}

        {/* ── Patrocinador de Rodapé ── */}
        {footerSponsor && (
          <NewsSponsorBanner
            sponsor={footerSponsor}
            articleId={article.id}
            placementType="news_footer"
          />
        )}

        {/* ── Comentários Reais & Likes Únicos ── */}
        <NewsCommentsSection articleId={article.id} />

        {/* ── Matérias Relacionadas ── */}
        {related && related.length > 0 && (
          <div className="mt-12 pt-8 space-y-4">
            <h3 className="text-lg font-bold text-foreground">Leia Também</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {related.map((rel: any) => (
                <Link
                  key={rel.id}
                  to="/noticias/$slug"
                  params={{ slug: rel.slug }}
                  className="flex gap-3 p-3 rounded-lg bg-card hover-elevate transition-colors motion-reduce:transition-none group"
                >
                  {rel.cover_media_url && (
                    <div className="size-20 rounded-lg overflow-hidden bg-muted shrink-0">
                      <img
                        src={rel.cover_media_url}
                        alt={rel.title}
                        className="size-full object-cover"
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <span className="text-xs font-bold uppercase text-primary">
                      {rel.kicker || rel.category}
                    </span>
                    <h4 className="text-xs font-bold text-foreground group-hover:text-primary transition-colors line-clamp-2">
                      {rel.title}
                    </h4>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </article>
      {lightboxState && (
        <MediaLightboxModal
          isOpen={true}
          onClose={() => setLightboxState(null)}
          mediaUrls={lightboxState.urls}
          initialMediaIndex={lightboxState.index}
          postContext={{
            authorName: article.author_name || "Redação",
            caption: lightboxState.caption || article.title,
            createdAt: article.published_at || article.created_at,
          }}
        />
      )}
    </div>
  );
}
