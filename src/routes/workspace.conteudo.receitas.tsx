import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState, useTransition } from "react";
import { ChefHat, Eye, EyeOff, Edit2, Copy, Trash2, ExternalLink, Plus, Search, Clock, Users, CheckCircle2, AlertCircle, Star, Save, X, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { listAdminMinedRecipesFn, updateMinedRecipeFn, toggleMinedRecipeVisibilityFn, duplicateMinedRecipeFn, deleteMinedRecipeFn, createMinedRecipeFn, type MinedRecipeDTO } from "@/services/mining.functions";
import { toast } from "sonner";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { MediaUploader } from "@/components/ui/media-uploader";
import { cn } from "@/lib/utils";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

export const Route = createFileRoute("/workspace/conteudo/receitas")({
  head: () => ({ meta: [{ title: "Curadoria de Receitas | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const res = await listAdminMinedRecipesFn({ data: { limit: 100 } });
      return { recipes: res?.recipes || [] };
    } catch (err) {
      console.error("[loader:workspace.conteudo.receitas] Error:", err);
      return { recipes: [] };
    }
  },
  component: () => (
    <NicheOperationalGuard
      targetNiche="gastronomy"
      toolTitle="Curadoria de Receitas Culinárias"
      toolDescription="O módulo de receitas culinárias e ficha de ingredientes é exclusivo para negócios de gastronomia e alimentação."
    >
      <WorkspaceRecipesManagementPage />
    </NicheOperationalGuard>
  ),
});

function WorkspaceRecipesManagementPage() {
  const router = useRouter();
  const { recipes: initialRecipes } = Route.useLoaderData();
  const [recipes, setRecipes] = useState<MinedRecipeDTO[]>(initialRecipes || []);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "hidden">("all");
  const [isPending, startTransition] = useTransition();

  // Recipe Modal State (Create & Edit)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<MinedRecipeDTO | null>(null);
  const [editForm, setEditForm] = useState({
    title: "",
    category: "Pratos Principais",
    cuisine: "",
    prep_time: "",
    cook_time: "",
    recipe_yield: "",
    cover_image_url: "",
    ingredientsText: "",
    instructionsText: "",
  });

  const openCreateModal = () => {
    setEditingRecipe(null);
    setEditForm({
      title: "",
      category: "Pratos Principais",
      cuisine: "",
      prep_time: "15 min",
      cook_time: "30 min",
      recipe_yield: "4 porções",
      cover_image_url: "",
      ingredientsText: "",
      instructionsText: "",
    });
    setIsModalOpen(true);
  };

  const openEditModal = (rec: MinedRecipeDTO) => {
    setEditingRecipe(rec);
    setEditForm({
      title: rec.title,
      category: rec.category || "Geral",
      cuisine: rec.cuisine || "",
      prep_time: rec.prep_time || "",
      cook_time: rec.cook_time || "",
      recipe_yield: rec.recipe_yield || "",
      cover_image_url: rec.cover_image_url || "",
      ingredientsText: rec.ingredients.join("\n"),
      instructionsText: rec.instructions.join("\n"),
    });
    setIsModalOpen(true);
  };

  const handleSaveRecipe = async () => {
    if (!editForm.title.trim()) {
      toast.error("Informe o título da receita.");
      return;
    }

    try {
      startTransition(async () => {
        const ingredients = editForm.ingredientsText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean);

        const instructions = editForm.instructionsText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean);

        if (editingRecipe) {
          await updateMinedRecipeFn({
            data: {
              id: editingRecipe.id,
              title: editForm.title.trim(),
              category: editForm.category.trim(),
              cuisine: editForm.cuisine.trim() || undefined,
              prep_time: editForm.prep_time.trim() || undefined,
              cook_time: editForm.cook_time.trim() || undefined,
              recipe_yield: editForm.recipe_yield.trim() || undefined,
              cover_image_url: editForm.cover_image_url.trim() || undefined,
              ingredients,
              instructions,
            },
          });

          setRecipes((prev) =>
            prev.map((r) =>
              r.id === editingRecipe.id
                ? {
                    ...r,
                    title: editForm.title.trim(),
                    category: editForm.category.trim(),
                    cuisine: editForm.cuisine.trim() || null,
                    prep_time: editForm.prep_time.trim() || null,
                    cook_time: editForm.cook_time.trim() || null,
                    recipe_yield: editForm.recipe_yield.trim() || null,
                    cover_image_url: editForm.cover_image_url.trim() || null,
                    ingredients,
                    instructions,
                  }
                : r
            )
          );

          toast.success("Receita atualizada com sucesso!");
        } else {
          const res = await createMinedRecipeFn({
            data: {
              title: editForm.title.trim(),
              category: editForm.category.trim(),
              cuisine: editForm.cuisine.trim() || undefined,
              prep_time: editForm.prep_time.trim() || undefined,
              cook_time: editForm.cook_time.trim() || undefined,
              recipe_yield: editForm.recipe_yield.trim() || undefined,
              cover_image_url: editForm.cover_image_url.trim() || undefined,
              ingredients,
              instructions,
            },
          });

          const newRecipe: MinedRecipeDTO = {
            id: res.id,
            title: editForm.title.trim(),
            description: "",
            category: editForm.category.trim(),
            cuisine: editForm.cuisine.trim() || null,
            prep_time: editForm.prep_time.trim() || null,
            cook_time: editForm.cook_time.trim() || null,
            total_time: null,
            recipe_yield: editForm.recipe_yield.trim() || null,
            cover_image_url: editForm.cover_image_url.trim() || null,
            ingredients,
            instructions,
            source_url: "",
            source_domain: "manual_curation",
            source_name: "Manual",
            status: "active",
            created_at: new Date().toISOString(),
          };

          setRecipes((prev) => [newRecipe, ...prev]);
          toast.success("Nova receita cadastrada e disponível na vitrine!");
        }

        setIsModalOpen(false);
        setEditingRecipe(null);
        router.invalidate();
      });
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar receita.");
    }
  };

  const handleToggleVisibility = async (rec: MinedRecipeDTO) => {
    const nextStatus = rec.status === "hidden" ? "active" : "hidden";
    try {
      setRecipes((prev) =>
        prev.map((r) => (r.id === rec.id ? { ...r, status: nextStatus } : r))
      );

      await toggleMinedRecipeVisibilityFn({
        data: { id: rec.id, status: nextStatus },
      });

      toast.success(
        nextStatus === "hidden"
          ? "Receita ocultada da vitrine pública."
          : "Receita visível na vitrine pública!"
      );
      router.invalidate();
    } catch (err: any) {
      setRecipes((prev) =>
        prev.map((r) => (r.id === rec.id ? { ...r, status: rec.status } : r))
      );
      toast.error(err.message || "Erro ao alterar visibilidade.");
    }
  };

  const handleDuplicate = async (rec: MinedRecipeDTO) => {
    try {
      toast.info("Duplicando receita...");
      const duplicated = await duplicateMinedRecipeFn({
        data: { id: rec.id },
      });

      const clonedRecipe: MinedRecipeDTO = {
        ...rec,
        id: duplicated.newId,
        title: `${rec.title} (Cópia)`,
        status: "active",
        created_at: new Date().toISOString(),
      };

      setRecipes((prev) => [clonedRecipe, ...prev]);
      toast.success("Receita duplicada! Edite os detalhes para variações sazonais.");
      router.invalidate();
    } catch (err: any) {
      toast.error(err.message || "Erro ao duplicar receita.");
    }
  };

    const handleDelete = async (rec: MinedRecipeDTO) => {

    try {
      setRecipes((prev) => prev.filter((r) => r.id !== rec.id));
      await deleteMinedRecipeFn({ data: { id: rec.id } });
      toast.success("Receita excluída permanentemente.");
      router.invalidate();
    } catch (err: any) {
      toast.error(err.message || "Erro ao excluir receita.");
    }
  };

  // Filter recipes
  const filtered = recipes.filter((rec) => {
    const matchesSearch =
      rec.title.toLowerCase().includes(search.toLowerCase()) ||
      rec.category.toLowerCase().includes(search.toLowerCase()) ||
      rec.ingredients.some((ing) => ing.toLowerCase().includes(search.toLowerCase()));

    if (!matchesSearch) return false;

    if (filterStatus === "active") return rec.status !== "hidden";
    if (filterStatus === "hidden") return rec.status === "hidden";
    return true;
  });

  const activeCount = recipes.filter((r) => r.status !== "hidden").length;
  const hiddenCount = recipes.filter((r) => r.status === "hidden").length;

  return (
    <div className="w-full space-y-6 px-0 sm:px-6 py-4">
      {/* ── 1. Header & Actions ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/40 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <ChefHat className="size-4" />
            </div>
            <h1 className="text-xl font-bold text-foreground tracking-tight">
              Curadoria e Gestão de Receitas
            </h1>
            <Badge variant="outline" className="text-xs font-mono py-0 px-2">
              {recipes.length} extrações
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Modere receitas extraídas, altere status de visibilidade, edite ingredientes e crie variações sazonais.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm" className="rounded-lg text-xs h-9 gap-2 min-h-11 sm:min-h-0">
            <Link to="/receitas" target="_blank" rel="noopener noreferrer">
              <Eye className="size-3.5" />
              <span>Ver Vitrine Pública</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* ── 2. Quick KPIs ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-lg border border-border/50 bg-card space-y-1">
          <span className="text-xs font-mono uppercase text-muted-foreground">Total Extraídas</span>
          <p className="text-xl font-bold text-foreground">{recipes.length}</p>
        </div>
        <div className="p-4 rounded-lg border border-border/50 bg-card space-y-1">
          <span className="text-xs font-mono uppercase text-emerald-600">Ativas na Vitrine</span>
          <p className="text-xl font-bold text-emerald-600">{activeCount}</p>
        </div>
        <div className="p-4 rounded-lg border border-border/50 bg-card space-y-1">
          <span className="text-xs font-mono uppercase text-warning-strong">Ocultas / Moderação</span>
          <p className="text-xl font-bold text-warning-strong">{hiddenCount}</p>
        </div>
        <div className="p-4 rounded-lg border border-border/50 bg-card space-y-1">
          <span className="text-xs font-mono uppercase text-muted-foreground">Categorias Ativas</span>
          <p className="text-xl font-bold text-foreground">
            {new Set(recipes.map((r) => r.category)).size}
          </p>
        </div>
      </div>

      {/* ── 3. Filters & Search Control Bar ── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por título, ingrediente ou categoria..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs rounded-lg bg-card border-border/60"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar">
          <Button
            size="sm"
            variant={filterStatus === "all" ? "default" : "outline"}
            onClick={() => setFilterStatus("all")}
            className="rounded-lg text-xs h-8 px-3 min-h-11 sm:min-h-0"
          >
            Todas ({recipes.length})
          </Button>
          <Button
            size="sm"
            variant={filterStatus === "active" ? "default" : "outline"}
            onClick={() => setFilterStatus("active")}
            className="rounded-lg text-xs h-8 px-3 min-h-11 sm:min-h-0"
          >
            Ativas ({activeCount})
          </Button>
          <Button
            size="sm"
            variant={filterStatus === "hidden" ? "default" : "outline"}
            onClick={() => setFilterStatus("hidden")}
            className="rounded-lg text-xs h-8 px-3 min-h-11 sm:min-h-0"
          >
            Ocultas ({hiddenCount})
          </Button>
        </div>
      </div>

      {/* ── 4. Recipes Table (WhatsApp List / Depth Table Pattern) ── */}
      {filtered.length === 0 ? (
        <div className="p-12 text-center rounded-lg border border-border/60 bg-card space-y-3">
          <ChefHat className="size-10 text-muted-foreground/30 mx-auto" />
          <h3 className="text-sm font-bold text-foreground">Nenhuma receita encontrada</h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Ajuste os filtros de busca ou verifique se a extração foi concluída no módulo de Mineração.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-border/50 bg-card divide-y divide-border/30 overflow-hidden">
          {filtered.map((rec) => {
            const isHidden = rec.status === "hidden";
            return (
              <div
                key={rec.id}
                className={cn(
                  "p-4 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/20 transition-colors",
                  isHidden && "opacity-60 bg-muted/10"
                )}
              >
                {/* Visual Thumbnail & Metadata */}
                <div className="flex items-center gap-4 min-w-0">
                  <div className="size-12 rounded-lg bg-muted overflow-hidden shrink-0 border border-border/40 relative flex items-center justify-center">
                    {rec.cover_image_url ? (
                      <img
                        src={rec.cover_image_url}
                        alt={rec.title}
                        className="size-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <ChefHat className="size-5 text-muted-foreground/60" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-bold uppercase text-primary">
                        {rec.category || "Geral"}
                      </span>
                      {rec.total_time && (
                        <span className="text-xs font-mono text-muted-foreground flex items-center gap-1">
                          <Clock className="size-3" />
                          {rec.total_time}
                        </span>
                      )}
                      <Badge
                        variant={isHidden ? "secondary" : "outline"}
                        className={cn(
                          "text-xs uppercase font-mono py-0 px-2",
                          isHidden
                            ? "bg-zinc-800 text-zinc-300"
                            : "border-emerald-500/40 text-emerald-600"
                        )}
                      >
                        {isHidden ? "Oculta" : "Visível"}
                      </Badge>
                    </div>

                    <h4 className="text-xs sm:text-sm font-bold text-foreground truncate">
                      {rec.title}
                    </h4>

                    <p className="text-xs text-muted-foreground truncate">
                      {rec.ingredients.length} ingredientes • {rec.instructions.length} passos de preparo
                      {rec.source_name && ` • Fonte: ${rec.source_name}`}
                    </p>
                  </div>
                </div>

                {/* Operations Bar */}
                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                  {/* Visibilidade */}
                  <Button
                    onClick={() => handleToggleVisibility(rec)}
                    variant="ghost"
                    size="sm"
                    className="rounded-lg h-8 px-2 text-xs text-muted-foreground hover:text-foreground gap-1 min-h-11 sm:min-h-0"
                    title={isHidden ? "Publicar na vitrine" : "Ocultar da vitrine"}
                  >
                    {isHidden ? (
                      <>
                        <Eye className="size-3.5 text-emerald-500" />
                        <span className="hidden md:inline">Publicar</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="size-3.5 text-warning-strong" />
                        <span className="hidden md:inline">Ocultar</span>
                      </>
                    )}
                  </Button>

                  {/* Editar */}
                  <Button
                    onClick={() => openEditModal(rec)}
                    variant="outline"
                    size="sm"
                    className="rounded-lg h-8 px-3 text-xs gap-1 min-h-11 sm:min-h-0"
                    title="Editar dados da receita"
                  >
                    <Edit2 className="size-3.5" />
                    <span className="hidden sm:inline">Editar</span>
                  </Button>

                  {/* Ações Avançadas Canônicas */}
                  <CrudActionsMenu
                    entityName="Receita"
                    onEdit={() => openEditModal(rec)}
                    viewUrl={`/receitas/${rec.id}`}
                    onDuplicate={() => handleDuplicate(rec)}
                    onDelete={() => handleDelete(rec)}
                    deleteConfirmTitle={`Excluir receita "${rec.title}"?`}
                    deleteConfirmDescription="Esta ação removerá permanentemente a receita da vitrine pública e da lista de curadoria."
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── 5. Modal de Edição Completa da Receita ── */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-2xl max-h-(--spacing-screen-90,90vh) overflow-y-auto rounded-lg bg-card border border-border/60 p-5 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <ChefHat className="size-4 text-primary" />
              {editingRecipe ? "Editar Receita" : "Nova Receita Curada"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 text-xs">
            {/* Título */}
            <div className="space-y-1">
              <label className="font-semibold text-foreground">Título da Receita</label>
              <Input
                value={editForm.title}
                onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                className="h-9 text-xs rounded-lg bg-background"
              />
            </div>

            {/* Categoria & Culinária */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Categoria</label>
                <Input
                  value={editForm.category}
                  onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}
                  placeholder="Doces, Carnes, Massas..."
                  className="h-9 text-xs rounded-lg bg-background"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Culinária / Origem</label>
                <Input
                  value={editForm.cuisine}
                  onChange={(e) => setEditForm((p) => ({ ...p, cuisine: e.target.value }))}
                  placeholder="Italiana, Regional, Alemã..."
                  className="h-9 text-xs rounded-lg bg-background"
                />
              </div>
            </div>

            {/* Tempos & Rendimento */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Tempo Preparo</label>
                <Input
                  value={editForm.prep_time}
                  onChange={(e) => setEditForm((p) => ({ ...p, prep_time: e.target.value }))}
                  placeholder="ex: 20 min"
                  className="h-9 text-xs rounded-lg bg-background"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Tempo Cozimento</label>
                <Input
                  value={editForm.cook_time}
                  onChange={(e) => setEditForm((p) => ({ ...p, cook_time: e.target.value }))}
                  placeholder="ex: 45 min"
                  className="h-9 text-xs rounded-lg bg-background"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Rendimento</label>
                <Input
                  value={editForm.recipe_yield}
                  onChange={(e) => setEditForm((p) => ({ ...p, recipe_yield: e.target.value }))}
                  placeholder="ex: 8 porções"
                  className="h-9 text-xs rounded-lg bg-background"
                />
              </div>
            </div>

            {/* Imagem de Capa via Upload Direto no Bucket */}
            <div className="space-y-1">
              <label className="font-semibold text-foreground">Imagem de Capa da Receita</label>
              <MediaUploader
                value={editForm.cover_image_url ? [editForm.cover_image_url] : []}
                onChange={(urls) => setEditForm((p) => ({ ...p, cover_image_url: urls[0] || "" }))}
                maxFiles={1}
                bucket="recipes"
                folder="covers"
                aspect={16 / 9}
                accept="image"
                label="Capa da Receita (16:9)"
              />
            </div>

            {/* Ingredientes */}
            <div className="space-y-1">
              <label className="font-semibold text-foreground flex items-center justify-between">
                <span>Ingredientes (um por linha)</span>
                <span className="text-xs text-muted-foreground font-mono">
                  {editForm.ingredientsText.split("\n").filter(Boolean).length} itens
                </span>
              </label>
              <textarea
                value={editForm.ingredientsText}
                onChange={(e) => setEditForm((p) => ({ ...p, ingredientsText: e.target.value }))}
                rows={5}
                className="w-full rounded-lg border border-border/60 bg-background p-3 text-xs focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </div>

            {/* Modo de Preparo */}
            <div className="space-y-1">
              <label className="font-semibold text-foreground flex items-center justify-between">
                <span>Modo de Preparo (um passo por linha)</span>
                <span className="text-xs text-muted-foreground font-mono">
                  {editForm.instructionsText.split("\n").filter(Boolean).length} passos
                </span>
              </label>
              <textarea
                value={editForm.instructionsText}
                onChange={(e) => setEditForm((p) => ({ ...p, instructionsText: e.target.value }))}
                rows={5}
                className="w-full rounded-lg border border-border/60 bg-background p-3 text-xs focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </div>
          </div>

          <DialogFooter className="pt-2 border-t border-border/40 flex items-center justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsModalOpen(false)}
              className="rounded-lg text-xs h-9 min-h-11 sm:min-h-0"
            >
              Cancelar
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={handleSaveRecipe}
              disabled={isPending}
              className="rounded-lg text-xs h-9 gap-2 font-semibold min-h-11 sm:min-h-0"
            >
              <Save className="size-3.5" />
              {isPending ? "Salvando..." : editingRecipe ? "Salvar Alterações" : "Publicar Receita"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
