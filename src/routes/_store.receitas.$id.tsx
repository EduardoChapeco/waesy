import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { Clock, Users, ChevronLeft, Share2, Printer, Star, ShoppingBag, ExternalLink, CheckCircle2, Circle, ChefHat, Bookmark, ArrowRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getPublicRecipeByIdFn, type MinedRecipeDTO } from "@/services/mining.functions";
import { recordUserBehavior } from "@/services/telemetry-affinity.functions";
import { getIdentity } from "@/services/identity.functions";
import { RecipeStoryModal } from "@/components/recipes/recipe-story-modal";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_store/receitas/$id")({
  head: ({ loaderData }: any) => {
    const recipe = loaderData?.recipe as MinedRecipeDTO | null | undefined;
    const title = recipe
      ? `${recipe.title} — Receita Completa | Waesy Local Marketplace`
      : "Receita | Waesy Local Marketplace";
    const description =
      recipe?.description || "Veja ingredientes, tempo de preparo e modo de fazer completo no Waesy Local Marketplace.";
    const imageUrl = recipe?.cover_image_url || "https://waesy.com.br/pwa-512x512.png";
    const canonicalUrl = `https://waesy.com.br/receitas/${recipe?.id || "receita"}`;
    const jsonLd = recipe
      ? {
          "@context": "https://schema.org",
          "@type": "Recipe",
          name: recipe.title,
          description,
          image: [imageUrl],
          author: {
            "@type": "Organization",
            name: "Waesy Gastronomia",
          },
          recipeCategory: recipe.category || "Gastronomia",
          recipeIngredient: Array.isArray((recipe as any).ingredients)
            ? (recipe as any).ingredients.map((i: any) => (typeof i === "string" ? i : i.item || i.name || ""))
            : [],
        }
      : null;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:image", content: imageUrl },
        { property: "og:type", content: "article" },
        { property: "og:url", content: canonicalUrl },
      ],
      links: [{ rel: "canonical", href: canonicalUrl }],
      scripts: jsonLd ? [{ type: "application/ld+json", children: JSON.stringify(jsonLd) }] : [],
    };
  },
  loader: async ({ params }) => {
    try {
      const [recipe, identity] = await Promise.all([
        getPublicRecipeByIdFn({ data: { id: params.id } }),
        getIdentity().catch(() => null),
      ]);
      const isOwner = Boolean(
        identity?.id &&
          (identity.role === "admin" || identity.role === "staff" || identity.role === "owner")
      );
      return { recipe, isOwner };
    } catch (err) {
      console.error("[loader:_store.receitas.$id] Error:", err);
      return { recipe: null, isOwner: false };
    }
  },
  component: RecipeDetailPage,
});

function RecipeDetailPage() {
  const { recipe, isOwner } = (Route.useLoaderData() as any) || {};
  const [checkedIngredients, setCheckedIngredients] = useState<Record<number, boolean>>({});
  const [completedSteps, setCompletedSteps] = useState<Record<number, boolean>>({});
  const [isStoryModalOpen, setIsStoryModalOpen] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (recipe?.id) {
      recordUserBehavior({
        data: {
          eventType: "view_item",
          entityType: "recipe",
          entityId: recipe.id,
          niche: "gastronomia",
          categorySlug: recipe.category,
          metadata: { title: recipe.title },
        },
      }).catch(() => {});
    }
  }, [recipe?.id]);

  if (!recipe) {
    return (
      <div className="max-w-3xl mx-auto px-0 sm:px-4 py-16 text-center space-y-4">
        <ChefHat className="size-12 text-muted-foreground/40 mx-auto" />
        <h2 className="text-lg font-bold text-foreground">Receita não encontrada</h2>
        <p className="text-xs text-muted-foreground">
          Esta receita pode ter sido removida ou não está disponível no momento.
        </p>
        <Button asChild variant="outline" className="rounded-lg text-xs h-9 min-h-11 sm:min-h-0">
          <Link to="/receitas">Voltar para Receitas</Link>
        </Button>
      </div>
    );
  }

  const toggleIngredient = (idx: number) => {
    setCheckedIngredients((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const toggleStep = (idx: number) => {
    setCompletedSteps((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const handlePrint = () => {
    if (recipe?.id) {
      recordUserBehavior({
        data: {
          eventType: "download_pdf",
          entityType: "recipe",
          entityId: recipe.id,
          niche: "gastronomia",
          metadata: { action: "print_pdf" },
        },
      }).catch(() => {});
    }
    window.print();
  };

  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: recipe.title,
          text: `Confira esta receita: ${recipe.title}`,
          url,
        });
      } catch {}
    } else {
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Link copiado para a área de transferência!");
      } catch {
        toast.error("Erro ao copiar link.");
      }
    }
  };

  // Schema.org Recipe JSON-LD
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: recipe.title,
    image: recipe.cover_image_url ? [recipe.cover_image_url] : [],
    description: recipe.description,
    recipeCategory: recipe.category,
    recipeCuisine: recipe.cuisine || undefined,
    recipeYield: recipe.recipe_yield || undefined,
    prepTime: recipe.prep_time || undefined,
    cookTime: recipe.cook_time || undefined,
    totalTime: recipe.total_time || undefined,
    recipeIngredient: recipe.ingredients,
    recipeInstructions: (recipe.instructions || []).map((step: string) => ({
      "@type": "HowToStep",
      text: step,
    })),
    publisher: {
      "@type": "Organization",
      name: "Waesy",
      url: "https://usewaesy.com",
    },
  };

  return (
    <>
      {/* Schema.org Injection */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026") }}
      />

      <div className="w-full max-w-4xl mx-auto px-0 sm:px-6 py-4 sm:py-8 space-y-6">
        {/* ── 1. Top Navigation & Silent Actions ── */}
        <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-4 print:hidden">
          <Link
            to="/receitas"
            className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors group"
          >
            <ChevronLeft className="size-4 group-hover:-translate-x-0.5 transition-transform" />
            <span>Voltar para Receitas</span>
          </Link>

          {/* Silent Ghost Buttons */}
          <div className="flex items-center gap-1 sm:gap-2">
            <Button
              onClick={() => {
                if (recipe?.id) {
                  recordUserBehavior({
                    data: {
                      eventType: "share_item",
                      entityType: "recipe",
                      entityId: recipe.id,
                      niche: "gastronomia",
                      metadata: { action: "story_generator" },
                    },
                  }).catch(() => {});
                }
                setIsStoryModalOpen(true);
              }}
              variant="ghost"
              size="sm"
              className="rounded-lg h-8 px-3 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/50 gap-2 min-h-11 sm:min-h-0"
              title="Gerar Story para Instagram (9:16)"
            >
              <Star className="size-3.5 text-primary" />
              <span className="hidden sm:inline">Gerar Story</span>
            </Button>

            <Button
              onClick={handlePrint}
              variant="ghost"
              size="sm"
              className="rounded-lg h-8 px-3 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/50 gap-2 min-h-11 sm:min-h-0"
              title="Imprimir ou Salvar PDF"
            >
              <Printer className="size-3.5" />
              <span className="hidden sm:inline">Baixar PDF</span>
            </Button>

            {/* Owner Edit Action */}
            {isOwner && (
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="rounded-lg h-8 px-3 text-xs text-warning-strong hover:text-warning-strong hover:bg-warning/10 gap-2 min-h-11 sm:min-h-0"
                title="Editar Receita no Painel de Curadoria"
              >
                <Link to="/workspace/conteudo/receitas">
                  <Pencil className="size-3.5" />
                  <span className="hidden sm:inline">Editar</span>
                </Link>
              </Button>
            )}

            <Button
              onClick={handleShare}
              variant="ghost"
              size="sm"
              className="rounded-lg h-8 px-3 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/50 gap-2 min-h-11 sm:min-h-0"
              title="Compartilhar"
            >
              <Share2 className="size-3.5" />
              <span className="hidden sm:inline">Compartilhar</span>
            </Button>
          </div>
        </div>

        {/* ── 1.1 Banner de Modo Proprietário / Curador (Regra 23) ── */}
        {isOwner && (
          <div className="rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-warning-strong  print:hidden">
            <div className="flex items-center gap-2">
              <Star className="size-4 text-warning-strong shrink-0" />
              <span>
                <strong>Modo de Curadoria:</strong> Você tem autoridade para moderar, editar ingredientes e alterar a visibilidade desta receita.
              </span>
            </div>
            <Button
              asChild
              size="sm"
              variant="outline"
              className="h-7 text-2xs rounded-lg border-warning/40 text-warning-strong  hover:bg-warning/20 shrink-0 min-h-11 sm:min-h-0"
            >
              <Link to="/workspace/conteudo/receitas">
                Abrir Curadoria
              </Link>
            </Button>
          </div>
        )}

        {/* ── 2. Imersão Visual: Imagem Destaque Clean (Apple HIG) ── */}
        <div className="relative w-full aspect-video sm:aspect-21/9 rounded-lg overflow-hidden bg-muted border border-border/50 flex items-center justify-center">
          {recipe.cover_image_url ? (
            <img
              src={recipe.cover_image_url}
              alt={recipe.title}
              className="size-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground/60 p-6">
              <ChefHat className="size-16" />
              <span className="text-xs font-mono">Gastronomia Autêntica Local</span>
            </div>
          )}
          <div className="absolute inset-0 bg-neutral-950/50 pointer-events-none" />

          {/* Badges Flutuantes sobre a Imagem */}
          <div className="absolute bottom-3 left-3 sm:bottom-4 sm:left-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-lg bg-card border border-border px-3 py-1 text-xs font-mono font-bold text-foreground">
              {recipe.category || "Receita"}
            </span>
            {recipe.cuisine && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-card border border-border px-3 py-1 text-xs font-mono text-muted-foreground">
                {recipe.cuisine}
              </span>
            )}
          </div>
        </div>

        {/* ── 3. Cabeçalho Editorial & Metadados ── */}
        <div className="space-y-3">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight leading-tight">
            {recipe.title}
          </h1>

          {recipe.description && (
            <p className="text-sm text-muted-foreground leading-relaxed">
              {recipe.description}
            </p>
          )}

          {/* Quick Metrics Bar */}
          <div className="flex flex-wrap items-center gap-4 sm:gap-6 pt-2 border-y border-border/40 py-3 text-xs font-mono">
            {recipe.prep_time && (
              <div className="flex items-center gap-2 text-foreground">
                <Clock className="size-3.5 text-muted-foreground" />
                <span className="text-muted-foreground">Preparo:</span>
                <span className="font-bold">{recipe.prep_time}</span>
              </div>
            )}
            {recipe.cook_time && (
              <div className="flex items-center gap-2 text-foreground">
                <Clock className="size-3.5 text-muted-foreground" />
                <span className="text-muted-foreground">Cozimento:</span>
                <span className="font-bold">{recipe.cook_time}</span>
              </div>
            )}
            {recipe.total_time && (
              <div className="flex items-center gap-2 text-foreground">
                <Clock className="size-3.5 text-primary" />
                <span className="text-muted-foreground">Total:</span>
                <span className="font-bold text-primary">{recipe.total_time}</span>
              </div>
            )}
            {recipe.recipe_yield && (
              <div className="flex items-center gap-2 text-foreground">
                <Users className="size-3.5 text-muted-foreground" />
                <span className="text-muted-foreground">Rendimento:</span>
                <span className="font-bold">{recipe.recipe_yield}</span>
              </div>
            )}
            {recipe.source_name && (
              <div className="text-2xs text-muted-foreground ml-auto hidden sm:block">
                Fonte: <span className="font-semibold text-foreground">{recipe.source_name}</span>
              </div>
            )}
          </div>
        </div>

        {/* ── 4. Grade de Conteúdo Principal (2 Colunas no Desktop) ── */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pt-2">
          {/* Coluna Esquerda: Ingredientes (WhatsApp Minimalist List com Checkboxes) */}
          <div className="md:col-span-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border/50">
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                Ingredientes
              </h2>
              <span className="text-2xs font-mono text-muted-foreground">
                {Object.values(checkedIngredients).filter(Boolean).length} / {recipe.ingredients.length}
              </span>
            </div>

            <div className="rounded-lg border border-border/50 bg-card divide-y divide-border/30 overflow-hidden">
              {recipe.ingredients.map((ing: any, idx: number) => {
                const isChecked = !!checkedIngredients[idx];
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => toggleIngredient(idx)}
                    className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                      "w-full text-left p-3 flex items-start gap-3 transition-colors cursor-pointer select-none",
                      isChecked ? "bg-muted/30" : "hover:bg-muted/20"
                    )}
                  >
                    <div className="mt-1 shrink-0">
                      {isChecked ? (
                        <CheckCircle2 className="size-4 text-emerald-500 fill-emerald-500/10" />
                      ) : (
                        <Circle className="size-4 text-muted-foreground/50" />
                      )}
                    </div>
                    <span
                      className={cn(
                        "text-xs leading-relaxed transition-colors duration-200",
                        isChecked ? "line-through text-muted-foreground/60" : "text-foreground"
                      )}
                    >
                      {ing}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Ação Direta: Comprar Ingredientes no Comércio Local */}
            <div className="p-4 rounded-lg border border-border/50 bg-muted/20 space-y-2 print:hidden">
              <div className="flex items-center gap-2">
                <ShoppingBag className="size-4 text-primary" />
                <span className="text-xs font-bold text-foreground">Comércio Local</span>
              </div>
              <p className="text-2xs text-muted-foreground leading-snug">
                Encontre estes ingredientes nos supermercados, hortifrutis e açougues da cidade.
              </p>
              <Button asChild variant="outline" size="sm" className="w-full rounded-lg text-xs h-8 gap-2 min-h-11 sm:min-h-0">
                <Link to="/mercado">
                  <span>Ver Mercados Locais</span>
                  <ArrowRight className="size-3" />
                </Link>
              </Button>
            </div>
          </div>

          {/* Coluna Direita: Modo de Preparo (Passo a Passo Minimalista) */}
          <div className="md:col-span-7 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border/50">
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                Modo de Preparo
              </h2>
              <span className="text-2xs font-mono text-muted-foreground">
                {Object.values(completedSteps).filter(Boolean).length} / {recipe.instructions.length} passos
              </span>
            </div>

            <div className="space-y-3">
              {recipe.instructions.map((step: any, idx: number) => {
                const isStepCompleted = !!completedSteps[idx];
                return (
                  <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}
                    key={idx}
                    onClick={() => toggleStep(idx)}
                    className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                      "p-4 rounded-lg border transition-colors duration-200 cursor-pointer select-none space-y-2",
                      isStepCompleted
                        ? "border-emerald-500/30 bg-emerald-500/5 text-muted-foreground"
                        : "border-border/50 bg-card hover:border-primary/40 text-foreground"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={cn(
                          "text-2xs font-mono font-bold px-2 py-1 rounded-md",
                          isStepCompleted
                            ? "bg-emerald-500/20 text-emerald-600"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        Passo {idx + 1}
                      </span>
                      {isStepCompleted && (
                        <span className="text-2xs font-bold text-emerald-600 flex items-center gap-1">
                          <CheckCircle2 className="size-3" />
                          Concluído
                        </span>
                      )}
                    </div>
                    <p
                      className={cn(
                        "text-xs leading-relaxed",
                        isStepCompleted && "line-through text-muted-foreground/70"
                      )}
                    >
                      {step}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ── 5. Fonte e Autoria Silenciosa ── */}
        {recipe.source_url && (
          <div className="pt-6 border-t border-border/40 text-center">
            <a
              href={recipe.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors font-mono"
            >
              <span>Receita original publicada por {recipe.source_name}</span>
              <ExternalLink className="size-3" />
            </a>
          </div>
        )}
      </div>

      {/* Story 9:16 Modal */}
      <RecipeStoryModal
        recipe={recipe}
        isOpen={isStoryModalOpen}
        onClose={() => setIsStoryModalOpen(false)}
      />
    </>
  );
}
